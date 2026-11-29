package admin

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

func (h *Handler) listLicenses(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT l.id,l.key_code,l.plan_tier,l.duration_days,l.max_redemptions,l.redemptions_count,l.note,l.is_active,l.expires_at,l.created_at,
		       COALESCE((SELECT jsonb_agg(recent.payload ORDER BY recent.redeemed_at DESC) FROM (
		         SELECT jsonb_build_object('user_id',r.user_id,'email',u.email,'machine_id',r.machine_id,'redeemed_at',r.redeemed_at) AS payload, r.redeemed_at
		         FROM license_redemptions r LEFT JOIN "user" u ON u.id=r.user_id
		         WHERE r.license_key_id=l.id ORDER BY r.redeemed_at DESC LIMIT 10
		       ) recent), '[]'::jsonb)
		FROM license_keys l ORDER BY l.created_at DESC LIMIT $1
	`, parseLimit(r))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list licenses"})
		return
	}
	defer rows.Close()
	type item struct {
		ID                string          `json:"id"`
		KeyCode           string          `json:"key_code"`
		PlanTier          string          `json:"plan_tier"`
		DurationDays      *int            `json:"duration_days"`
		MaxRedemptions    int             `json:"max_redemptions"`
		RedemptionsCount  int             `json:"redemptions_count"`
		Note              string          `json:"note"`
		IsActive          bool            `json:"is_active"`
		ExpiresAt         *time.Time      `json:"expires_at"`
		CreatedAt         time.Time       `json:"created_at"`
		RecentRedemptions json.RawMessage `json:"recent_redemptions"`
	}
	items := make([]item, 0)
	for rows.Next() {
		var x item
		if err := rows.Scan(&x.ID, &x.KeyCode, &x.PlanTier, &x.DurationDays, &x.MaxRedemptions, &x.RedemptionsCount, &x.Note, &x.IsActive, &x.ExpiresAt, &x.CreatedAt, &x.RecentRedemptions); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list licenses"})
			return
		}
		items = append(items, x)
	}
	if err := rows.Err(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list licenses"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"licenses": items})
}

type createLicenseRequest struct {
	Count          int        `json:"count"`
	PlanTier       string     `json:"plan_tier"`
	DurationDays   *int       `json:"duration_days"`
	MaxRedemptions int        `json:"max_redemptions"`
	Note           string     `json:"note"`
	ExpiresAt      *time.Time `json:"expires_at"`
}

func (h *Handler) createLicenses(w http.ResponseWriter, r *http.Request) {
	var input createLicenseRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.Count < 1 || input.Count > 50 || (input.PlanTier != "monthly" && input.PlanTier != "yearly" && input.PlanTier != "lifetime" && input.PlanTier != "admin_grant") || input.MaxRedemptions < 1 || input.MaxRedemptions > 10000 || (input.DurationDays != nil && *input.DurationDays < 1) || (input.PlanTier == "lifetime" && input.DurationDays != nil) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid license settings"})
		return
	}
	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not begin key generation"})
		return
	}
	defer tx.Rollback(r.Context())
	keys := make([]string, 0, input.Count)
	for i := 0; i < input.Count; i++ {
		key, err := generateKeyCode()
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not generate license key"})
			return
		}
		_, err = tx.Exec(r.Context(), `INSERT INTO license_keys(key_code,plan_tier,duration_days,max_redemptions,note,expires_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)`, key, input.PlanTier, input.DurationDays, input.MaxRedemptions, strings.TrimSpace(input.Note), input.ExpiresAt, adminUserID(r))
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not save license keys"})
			return
		}
		keys = append(keys, key)
	}
	if err = tx.Commit(r.Context()); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not commit license keys"})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"keys": keys})
}

type activeRequest struct {
	IsActive *bool `json:"is_active"`
}

func (h *Handler) toggleLicense(w http.ResponseWriter, r *http.Request) {
	var input activeRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.IsActive == nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "is_active is required"})
		return
	}
	var id string
	err := h.pool.QueryRow(r.Context(), `UPDATE license_keys SET is_active=$2 WHERE id=$1 RETURNING id`, pathID(r), *input.IsActive).Scan(&id)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "license not found"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "is_active": *input.IsActive})
}
