package identity

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"drift-backend/internal/auth"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	maxRequestBytes = 32 << 10
	trialDuration   = 14 * 24 * time.Hour
	maxDevices      = 3
)

// Handler implements trial, device, license, and account API operations.
type Handler struct {
	pool *pgxpool.Pool
}

// New creates an identity handler backed by PostgreSQL.
func New(pool *pgxpool.Pool) *Handler { return &Handler{pool: pool} }

type trialRegistration struct {
	DeviceFingerprint string `json:"device_fingerprint"`
	AppVersion        string `json:"app_version"`
}

type deviceCodeRequest struct {
	MachineID  string `json:"machine_id"`
	DeviceName string `json:"device_name"`
}

type exchangeRequest struct {
	Code       string `json:"code"`
	MachineID  string `json:"machine_id"`
	DeviceName string `json:"device_name"`
	AppVersion string `json:"app_version"`
}

type redeemRequest struct {
	KeyCode string `json:"key_code"`
}

// RegisterTrial is idempotent per opaque device fingerprint and never creates paid state.
func (h *Handler) RegisterTrial(w http.ResponseWriter, r *http.Request) {
	var input trialRegistration
	if !decodeJSON(w, r, &input) {
		return
	}
	fingerprint := strings.TrimSpace(input.DeviceFingerprint)
	if len(fingerprint) < 16 || len(fingerprint) > 128 {
		writeError(w, http.StatusBadRequest, "invalid device_fingerprint")
		return
	}
	var id, status string
	var started, ends time.Time
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO trial_users (device_fingerprint, source, status, trial_ends_at)
		VALUES ($1, 'mac_app', 'active', now() + interval '14 days')
		ON CONFLICT (device_fingerprint) DO UPDATE SET updated_at = now()
		RETURNING id::text, status, trial_started_at, trial_ends_at
	`, fingerprint).Scan(&id, &status, &started, &ends)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not register trial")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"trial_id": id, "status": status, "trial_started_at": started,
		"trial_ends_at": ends, "app_version": strings.TrimSpace(input.AppVersion),
	})
}

// CreateDeviceCode mints a five-minute single-use code for a signed-in user.
func (h *Handler) CreateDeviceCode(w http.ResponseWriter, r *http.Request) {
	claims := auth.ClaimsFromContext(r)
	if claims == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var input deviceCodeRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	input.MachineID = strings.TrimSpace(input.MachineID)
	input.DeviceName = strings.TrimSpace(input.DeviceName)
	if input.MachineID == "" || len(input.MachineID) > 128 {
		writeError(w, http.StatusBadRequest, "invalid machine_id")
		return
	}
	if input.DeviceName == "" {
		input.DeviceName = "Mac"
	}
	code, err := auth.GenerateSecureCode()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create device code")
		return
	}
	expires := time.Now().UTC().Add(5 * time.Minute)
	_, err = h.pool.Exec(r.Context(), `
		INSERT INTO mac_auth_codes (user_id, code_hash, machine_id, device_name, expires_at)
		VALUES ($1, $2, $3, $4, $5)
	`, claims.UserID, hashSecret(code), input.MachineID, input.DeviceName, expires)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create device code")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"code": code, "expires_at": expires})
}

// ExchangeDevice consumes a one-time web auth code and creates a revocable device token.
func (h *Handler) ExchangeDevice(w http.ResponseWriter, r *http.Request) {
	var input exchangeRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	input.Code = strings.TrimSpace(input.Code)
	input.MachineID = strings.TrimSpace(input.MachineID)
	input.DeviceName = strings.TrimSpace(input.DeviceName)
	if input.Code == "" || input.MachineID == "" {
		writeError(w, http.StatusBadRequest, "code and machine_id are required")
		return
	}

	deviceToken, err := auth.GenerateSecureToken()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create device token")
		return
	}
	entitlement, userID, err := h.exchange(r.Context(), input, deviceToken)
	if err != nil {
		if errors.Is(err, errCodeInvalid) {
			writeError(w, http.StatusUnauthorized, "device code is invalid or expired")
			return
		}
		if errors.Is(err, errDeviceLimit) {
			writeError(w, http.StatusConflict, "three active Macs are already connected")
			return
		}
		writeError(w, http.StatusInternalServerError, "could not connect device")
		return
	}
	_ = userID
	writeJSON(w, http.StatusOK, map[string]any{"device_token": deviceToken, "entitlement": entitlement})
}

var (
	errCodeInvalid = errors.New("invalid device code")
	errDeviceLimit = errors.New("device limit reached")
)

func (h *Handler) exchange(ctx context.Context, input exchangeRequest, token string) (map[string]any, string, error) {
	tx, err := h.pool.Begin(ctx)
	if err != nil {
		return nil, "", err
	}
	defer tx.Rollback(ctx)

	var userID, expectedMachine, deviceName string
	err = tx.QueryRow(ctx, `
		SELECT user_id, machine_id, device_name
		FROM mac_auth_codes
		WHERE code_hash = $1 AND consumed_at IS NULL AND expires_at > now()
		FOR UPDATE
	`, hashSecret(input.Code)).Scan(&userID, &expectedMachine, &deviceName)
	if err != nil || expectedMachine != input.MachineID {
		return nil, "", errCodeInvalid
	}
	// Serialize exchanges for one user so simultaneous requests cannot exceed the device cap.
	if _, err := tx.Exec(ctx, `SELECT id FROM "user" WHERE id=$1 FOR UPDATE`, userID); err != nil {
		return nil, "", err
	}
	if strings.TrimSpace(input.DeviceName) == "" {
		input.DeviceName = deviceName
	}

	var limit int
	err = tx.QueryRow(ctx, `SELECT max_devices FROM pro_subscriptions WHERE user_id = $1 AND status = 'active'`, userID).Scan(&limit)
	if errors.Is(err, pgx.ErrNoRows) {
		limit, err = maxDevices, nil
	}
	if err != nil {
		return nil, "", err
	}
	var activeCount int
	err = tx.QueryRow(ctx, `
		SELECT count(*) FROM devices
		WHERE user_id = $1 AND revoked_at IS NULL AND machine_id <> $2
	`, userID, input.MachineID).Scan(&activeCount)
	if err != nil {
		return nil, "", err
	}
	var existing bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM devices WHERE user_id=$1 AND machine_id=$2 AND revoked_at IS NULL)`, userID, input.MachineID).Scan(&existing)
	if err != nil {
		return nil, "", err
	}
	if activeCount >= limit && !existing {
		return nil, "", errDeviceLimit
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO devices (user_id, machine_id, device_name, app_version, token_hash, revoked_at, last_seen_at)
		VALUES ($1, $2, $3, $4, $5, NULL, now())
		ON CONFLICT (user_id, machine_id) DO UPDATE SET
			device_name = EXCLUDED.device_name,
			app_version = EXCLUDED.app_version,
			token_hash = EXCLUDED.token_hash,
			revoked_at = NULL,
			last_seen_at = now()
	`, userID, input.MachineID, input.DeviceName, strings.TrimSpace(input.AppVersion), auth.HashDeviceToken(token))
	if err != nil {
		return nil, "", err
	}
	_, err = tx.Exec(ctx, `UPDATE mac_auth_codes SET consumed_at = now() WHERE code_hash = $1`, hashSecret(input.Code))
	if err != nil {
		return nil, "", err
	}
	// The Mac app starts a trial before web sign-in using the same hashed machine ID.
	// Attach only an anonymous matching trial, and never replace another trial already
	// linked to this account.
	_, err = tx.Exec(ctx, `
		UPDATE trial_users AS candidate
		SET user_id = $1, email = account.email, updated_at = now()
		FROM "user" AS account
		WHERE account.id = $1 AND candidate.device_fingerprint = $2
		  AND candidate.user_id IS NULL
		  AND NOT EXISTS (SELECT 1 FROM trial_users existing WHERE existing.user_id = $1)
	`, userID, input.MachineID)
	if err != nil {
		return nil, "", err
	}
	entitlement, err := readEntitlement(ctx, tx, userID)
	if err != nil {
		return nil, "", err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, "", err
	}
	return entitlement, userID, nil
}
