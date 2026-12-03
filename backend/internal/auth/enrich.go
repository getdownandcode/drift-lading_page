package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const defaultClerkAPIBase = "https://api.clerk.com"

// ClerkEnricher populates missing Email/Role claims from PostgreSQL and, if the
// user row does not exist yet, syncs the user from Clerk's Backend API.
type ClerkEnricher struct {
	pool           *pgxpool.Pool
	clerkSecretKey string
	apiBaseURL     string
	httpClient     *http.Client
}

// NewClerkEnricher creates a ClaimsEnricher backed by Postgres and optionally Clerk's Backend API.
func NewClerkEnricher(pool *pgxpool.Pool, clerkSecretKey string) *ClerkEnricher {
	return &ClerkEnricher{
		pool:           pool,
		clerkSecretKey: strings.TrimSpace(clerkSecretKey),
		apiBaseURL:     defaultClerkAPIBase,
		httpClient:     &http.Client{Timeout: 5 * time.Second},
	}
}

// WithAPIBaseURL overrides the Clerk Backend API base URL (used in tests).
func (e *ClerkEnricher) WithAPIBaseURL(baseURL string) *ClerkEnricher {
	e.apiBaseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	return e
}

// Enrich resolves Email and Role from Postgres `"user"` (or Clerk Backend API if missing).
func (e *ClerkEnricher) Enrich(ctx context.Context, claims *Claims) (*Claims, error) {
	if e == nil || e.pool == nil || claims == nil || claims.UserID == "" {
		return claims, nil
	}
	if claims.Email != "" && claims.Role != "" && claims.Role != "user" {
		return claims, nil
	}

	out := *claims
	var dbEmail, dbRole string
	err := e.pool.QueryRow(ctx, `
		SELECT COALESCE(email, ''), COALESCE(role, 'user')
		FROM "user" WHERE id = $1
	`, claims.UserID).Scan(&dbEmail, &dbRole)
	if err == nil {
		if out.Email == "" {
			out.Email = strings.TrimSpace(dbEmail)
		}
		if dbRole == "admin" || out.Role == "" || out.Role == "user" {
			if strings.TrimSpace(dbRole) != "" {
				out.Role = strings.TrimSpace(dbRole)
			}
		}
		return &out, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		slog.Warn("lookup user claims in postgres", "user_id", claims.UserID, "err", err)
		return claims, nil
	}

	if e.clerkSecretKey == "" {
		return claims, nil
	}

	syncedEmail, syncedRole, syncErr := e.syncUserFromClerk(ctx, claims.UserID, claims.Role)
	if syncErr != nil {
		slog.Warn("sync missing user from Clerk", "user_id", claims.UserID, "err", syncErr)
		return claims, nil
	}
	if out.Email == "" {
		out.Email = syncedEmail
	}
	if syncedRole == "admin" || out.Role == "" || out.Role == "user" {
		if syncedRole != "" {
			out.Role = syncedRole
		}
	}
	return &out, nil
}

type clerkUserResponse struct {
	ID                    string `json:"id"`
	FirstName             string `json:"first_name"`
	LastName              string `json:"last_name"`
	Username              string `json:"username"`
	ImageURL              string `json:"image_url"`
	PrimaryEmailAddressID string `json:"primary_email_address_id"`
	PrimaryPhoneNumberID  string `json:"primary_phone_number_id"`
	EmailAddresses        []struct {
		ID           string `json:"id"`
		EmailAddress string `json:"email_address"`
		Verification *struct {
			Status string `json:"status"`
		} `json:"verification"`
	} `json:"email_addresses"`
	PhoneNumbers []struct {
		ID          string `json:"id"`
		PhoneNumber string `json:"phone_number"`
	} `json:"phone_numbers"`
	PublicMetadata map[string]any `json:"public_metadata"`
}

func (e *ClerkEnricher) syncUserFromClerk(ctx context.Context, userID, jwtRole string) (string, string, error) {
	reqURL := fmt.Sprintf("%s/v1/users/%s", e.apiBaseURL, url.PathEscape(userID))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return "", "", err
	}
	req.Header.Set("Authorization", "Bearer "+e.clerkSecretKey)
	req.Header.Set("Accept", "application/json")

	resp, err := e.httpClient.Do(req)
	if err != nil {
		return "", "", err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", "", err
	}
	if resp.StatusCode != http.StatusOK {
		return "", "", fmt.Errorf("clerk API returned %d", resp.StatusCode)
	}

	var u clerkUserResponse
	if err := json.Unmarshal(body, &u); err != nil {
		return "", "", err
	}

	email, emailVerified := extractClerkEmail(u)
	phone := extractClerkPhone(u)
	username := strings.TrimSpace(u.Username)
	name := strings.TrimSpace(strings.TrimSpace(u.FirstName) + " " + strings.TrimSpace(u.LastName))
	if name == "" {
		switch {
		case username != "":
			name = username
		case email != "":
			name = email
		case phone != "":
			name = phone
		default:
			name = "Drift User"
		}
	}

	role := "user"
	if r, _ := u.PublicMetadata["role"].(string); strings.TrimSpace(r) == "admin" {
		role = "admin"
	} else if jwtRole == "admin" {
		role = "admin"
	}

	tx, err := e.pool.Begin(ctx)
	if err != nil {
		return "", "", err
	}
	defer tx.Rollback(ctx)

	var effectiveEmail, effectiveRole string
	err = tx.QueryRow(ctx, `
		INSERT INTO "user" (id, name, email, "emailVerified", image, role, username, phone)
		VALUES ($1, $2, NULLIF($3, ''), $4, NULLIF($5, ''), $6, NULLIF($7, ''), NULLIF($8, ''))
		ON CONFLICT (id) DO UPDATE SET
			name = EXCLUDED.name,
			email = COALESCE(EXCLUDED.email, "user".email),
			"emailVerified" = EXCLUDED."emailVerified" OR "user"."emailVerified",
			image = COALESCE(EXCLUDED.image, "user".image),
			username = COALESCE(EXCLUDED.username, "user".username),
			phone = COALESCE(EXCLUDED.phone, "user".phone),
			role = CASE WHEN "user".role = 'admin' THEN 'admin' ELSE EXCLUDED.role END,
			"updatedAt" = now()
		RETURNING COALESCE(email, ''), role
	`, userID, name, email, emailVerified, strings.TrimSpace(u.ImageURL), role, username, phone).Scan(&effectiveEmail, &effectiveRole)
	if err != nil {
		return "", "", err
	}

	var hasEntitlement bool
	err = tx.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM trial_users WHERE user_id = $1)
		    OR EXISTS(SELECT 1 FROM pro_subscriptions WHERE user_id = $1)
	`, userID).Scan(&hasEntitlement)
	if err != nil {
		return "", "", err
	}
	if !hasEntitlement {
		var trialID string
		trialErr := tx.QueryRow(ctx, `
			INSERT INTO trial_users (user_id, email, source, status, trial_ends_at)
			VALUES ($1, NULLIF($2, ''), 'web', 'active', now() + interval '14 days')
			ON CONFLICT (user_id) DO NOTHING
			RETURNING id::text
		`, userID, effectiveEmail).Scan(&trialID)
		if trialErr != nil && !errors.Is(trialErr, pgx.ErrNoRows) {
			return "", "", trialErr
		}
		if trialErr == nil && trialID != "" {
			if _, err := tx.Exec(ctx, `
				INSERT INTO subscription_transitions (user_id, trial_user_id, from_state, to_state, trigger_source)
				VALUES ($1, $2::uuid, 'none', 'trial', 'clerk_user_sync')
			`, userID, trialID); err != nil {
				return "", "", err
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return "", "", err
	}
	return effectiveEmail, effectiveRole, nil
}

func extractClerkEmail(u clerkUserResponse) (string, bool) {
	for _, entry := range u.EmailAddresses {
		if entry.ID == u.PrimaryEmailAddressID && strings.TrimSpace(entry.EmailAddress) != "" {
			verified := entry.Verification != nil && entry.Verification.Status == "verified"
			return strings.TrimSpace(entry.EmailAddress), verified
		}
	}
	for _, entry := range u.EmailAddresses {
		if strings.TrimSpace(entry.EmailAddress) != "" {
			verified := entry.Verification != nil && entry.Verification.Status == "verified"
			return strings.TrimSpace(entry.EmailAddress), verified
		}
	}
	return "", false
}

func extractClerkPhone(u clerkUserResponse) string {
	for _, entry := range u.PhoneNumbers {
		if entry.ID == u.PrimaryPhoneNumberID && strings.TrimSpace(entry.PhoneNumber) != "" {
			return strings.TrimSpace(entry.PhoneNumber)
		}
	}
	for _, entry := range u.PhoneNumbers {
		if strings.TrimSpace(entry.PhoneNumber) != "" {
			return strings.TrimSpace(entry.PhoneNumber)
		}
	}
	return ""
}
