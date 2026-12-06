package identity

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"drift-backend/internal/auth"

	"github.com/jackc/pgx/v5"
)

// LookupActiveDevice resolves a token digest to an active device. It implements auth.DeviceStore.
func (h *Handler) LookupActiveDevice(ctx context.Context, tokenHash string) (*auth.DeviceClaims, error) {
	var claims auth.DeviceClaims
	err := h.pool.QueryRow(ctx, `
		SELECT id::text, user_id, machine_id FROM devices
		WHERE token_hash = $1 AND revoked_at IS NULL
	`, tokenHash).Scan(&claims.DeviceID, &claims.UserID, &claims.MachineID)
	if err != nil {
		return nil, err
	}
	return &claims, nil
}

// UpdateDeviceLastSeen updates device activity for auth.RequireDevice.
func (h *Handler) UpdateDeviceLastSeen(ctx context.Context, deviceID string, at time.Time) error {
	_, err := h.pool.Exec(ctx, `UPDATE devices SET last_seen_at=$2 WHERE id=$1::uuid AND revoked_at IS NULL`, deviceID, at)
	return err
}

// SyncDevice returns the current entitlement for the calling device token.
func (h *Handler) SyncDevice(w http.ResponseWriter, r *http.Request) {
	device := auth.DeviceClaimsFromContext(r)
	if device == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	entitlement, err := readEntitlement(r.Context(), h.pool, device.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not sync device")
		return
	}
	var email string
	_ = h.pool.QueryRow(r.Context(), `SELECT COALESCE(email, '') FROM "user" WHERE id=$1`, device.UserID).Scan(&email)
	entitlement["user_email"] = email
	entitlement["device_id"] = device.DeviceID
	writeJSON(w, http.StatusOK, entitlement)
}

// DeactivateDevice revokes the calling Mac's device token immediately.
func (h *Handler) DeactivateDevice(w http.ResponseWriter, r *http.Request) {
	device := auth.DeviceClaimsFromContext(r)
	if device == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	_, err := h.pool.Exec(r.Context(), `UPDATE devices SET revoked_at=now() WHERE id=$1::uuid AND revoked_at IS NULL`, device.DeviceID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not deactivate device")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// AccountSummary returns separate trial/subscription state and the user's current devices.
func (h *Handler) AccountSummary(w http.ResponseWriter, r *http.Request) {
	claims := auth.ClaimsFromContext(r)
	if claims == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	trial, err := scanOptionalRow(r, h.pool, `
		SELECT json_build_object('id', id, 'status', status, 'trial_started_at', trial_started_at,
		 'trial_ends_at', trial_ends_at, 'converted_at', converted_at)
		FROM trial_users WHERE user_id=$1
	`, claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load account")
		return
	}
	subscription, err := scanOptionalRow(r, h.pool, `
		SELECT json_build_object('id', id, 'plan_tier', plan_tier, 'currency', currency,
		 'amount_minor', amount_minor, 'status', status, 'current_period_end', current_period_end,
		 'razorpay_subscription_id', razorpay_subscription_id,
		 'unlocked_addons', COALESCE(unlocked_addons, '{}'::text[]))
		FROM pro_subscriptions WHERE user_id=$1
	`, claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load account")
		return
	}
	rows, err := h.pool.Query(r.Context(), `
		SELECT id::text, machine_id, device_name, app_version, last_seen_at, created_at
		FROM devices WHERE user_id=$1 AND revoked_at IS NULL ORDER BY last_seen_at DESC LIMIT 3
	`, claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load account")
		return
	}
	defer rows.Close()
	devices := make([]map[string]any, 0, 3)
	for rows.Next() {
		var id, machineID, name, version string
		var lastSeen, created time.Time
		if err := rows.Scan(&id, &machineID, &name, &version, &lastSeen, &created); err != nil {
			writeError(w, http.StatusInternalServerError, "could not load account")
			return
		}
		devices = append(devices, map[string]any{"id": id, "machine_id": machineID, "device_name": name, "app_version": version, "last_seen_at": lastSeen, "created_at": created})
	}
	if rows.Err() != nil {
		writeError(w, http.StatusInternalServerError, "could not load account")
		return
	}
	transitions, err := readTransitions(r, h, claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load account")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"trial": trial, "subscription": subscription, "devices": devices, "transitions": transitions})
}

// RevokeAccountDevice lets an authenticated account owner revoke one of their Macs.
func (h *Handler) RevokeAccountDevice(w http.ResponseWriter, r *http.Request) {
	claims := auth.ClaimsFromContext(r)
	if claims == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	deviceID := strings.TrimSpace(r.PathValue("deviceID"))
	if deviceID == "" {
		writeError(w, http.StatusBadRequest, "device id is required")
		return
	}
	result, err := h.pool.Exec(r.Context(), `UPDATE devices SET revoked_at=now() WHERE id=$1::uuid AND user_id=$2 AND revoked_at IS NULL`, deviceID, claims.UserID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid device id")
		return
	}
	if result.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "device not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func readEntitlement(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, userID string) (map[string]any, error) {
	var tier, status string
	var end *time.Time
	var storedAddons []string
	err := q.QueryRow(ctx, `
		SELECT plan_tier, status, current_period_end, COALESCE(unlocked_addons, '{}'::text[]) FROM pro_subscriptions
		WHERE user_id=$1 AND status IN ('active', 'authenticated') AND (current_period_end IS NULL OR current_period_end > now())
		LIMIT 1
	`, userID).Scan(&tier, &status, &end, &storedAddons)
	if err == nil {
		return map[string]any{
			"status":             "licensed",
			"plan_tier":          tier,
			"current_period_end": end,
			"unlocked_addons":    mergeAddonsForTier(tier, storedAddons),
		}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	var trialEnds *time.Time
	err = q.QueryRow(ctx, `SELECT trial_ends_at FROM trial_users WHERE user_id=$1 AND status='active'`, userID).Scan(&trialEnds)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if trialEnds != nil && trialEnds.After(time.Now()) {
		return map[string]any{"status": "trial", "plan_tier": nil, "trial_ends_at": trialEnds, "current_period_end": nil, "unlocked_addons": []string{}}, nil
	}
	return map[string]any{"status": "expired", "plan_tier": nil, "trial_ends_at": trialEnds, "current_period_end": nil, "unlocked_addons": []string{}}, nil
}

func mergeAddonsForTier(tier string, stored []string) []string {
	seen := make(map[string]struct{}, len(stored)+1)
	out := make([]string, 0, len(stored)+1)
	for _, item := range stored {
		trimmed := strings.TrimSpace(item)
		if trimmed == "" {
			continue
		}
		if _, ok := seen[trimmed]; !ok {
			seen[trimmed] = struct{}{}
			out = append(out, trimmed)
		}
	}
	if strings.ToLower(strings.TrimSpace(tier)) == "founders_pack" {
		if _, ok := seen["founders_skins"]; !ok {
			out = append(out, "founders_skins")
		}
	}
	return out
}
