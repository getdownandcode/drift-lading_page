package admin

import (
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type trialItem struct {
	ID          string     `json:"id"`
	UserID      *string    `json:"user_id"`
	Fingerprint *string    `json:"device_fingerprint"`
	Email       *string    `json:"email"`
	Source      string     `json:"source"`
	Status      string     `json:"status"`
	StartedAt   time.Time  `json:"trial_started_at"`
	EndsAt      time.Time  `json:"trial_ends_at"`
	ConvertedAt *time.Time `json:"converted_at"`
	CreatedAt   time.Time  `json:"created_at"`
}

func (h *Handler) listTrials(w http.ResponseWriter, r *http.Request) {
	status := strings.TrimSpace(strings.ToLower(r.URL.Query().Get("status")))
	if status != "" && status != "active" && status != "expired" && status != "converted" && status != "revoked" && status != "expiring_soon" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid trial status filter"})
		return
	}
	search := strings.TrimSpace(r.URL.Query().Get("q"))
	rows, err := h.pool.Query(r.Context(), `
		SELECT id, user_id, device_fingerprint, email, source, status,
		       trial_started_at, trial_ends_at, converted_at, created_at
		FROM trial_users
		WHERE ($2 = '' OR status = $2 OR ($2 = 'expiring_soon' AND status = 'active' AND trial_ends_at > now() AND trial_ends_at <= now() + interval '7 days'))
		  AND ($3 = '' OR COALESCE(email,'') ILIKE '%' || $3 || '%' OR COALESCE(user_id,'') ILIKE '%' || $3 || '%' OR COALESCE(device_fingerprint,'') ILIKE '%' || $3 || '%')
		ORDER BY created_at DESC LIMIT $1
	`, parseLimit(r), status, search)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list trials"})
		return
	}
	defer rows.Close()
	items := make([]trialItem, 0)
	for rows.Next() {
		var item trialItem
		if err := rows.Scan(&item.ID, &item.UserID, &item.Fingerprint, &item.Email, &item.Source, &item.Status, &item.StartedAt, &item.EndsAt, &item.ConvertedAt, &item.CreatedAt); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list trials"})
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list trials"})
		return
	}
	var buckets struct {
		Active       int `json:"active"`
		ExpiringSoon int `json:"expiring_soon"`
		Expired      int `json:"expired"`
		Converted    int `json:"converted"`
		Revoked      int `json:"revoked"`
	}
	if err := h.pool.QueryRow(r.Context(), `
		SELECT count(*) FILTER (WHERE status='active'),
		       count(*) FILTER (WHERE status='active' AND trial_ends_at > now() AND trial_ends_at <= now() + interval '7 days'),
		       count(*) FILTER (WHERE status='expired'),
		       count(*) FILTER (WHERE status='converted'),
		       count(*) FILTER (WHERE status='revoked')
		FROM trial_users
	`).Scan(&buckets.Active, &buckets.ExpiringSoon, &buckets.Expired, &buckets.Converted, &buckets.Revoked); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not summarize trials"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"trials": items, "status_buckets": buckets})
}

type convertTrialRequest struct {
	UserID       string `json:"user_id"`
	PlanTier     string `json:"plan_tier"`
	Currency     string `json:"currency"`
	DurationDays int    `json:"duration_days"`
}

func (h *Handler) convertTrial(w http.ResponseWriter, r *http.Request) {
	var input convertTrialRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.PlanTier == "" {
		input.PlanTier = "admin_grant"
	}
	if input.Currency == "" {
		input.Currency = "INR"
	}
	if !isAllowedPlanTier(input.PlanTier) || (input.Currency != "INR" && input.Currency != "USD") || input.DurationDays < 0 || input.DurationDays > 36500 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid grant details"})
		return
	}

	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not begin conversion"})
		return
	}
	defer tx.Rollback(r.Context())

	var trialID, userID string
	err = tx.QueryRow(r.Context(), `
		UPDATE trial_users SET status='converted', converted_at=now(), updated_at=now()
		WHERE id=$1 AND user_id IS NOT NULL AND status IN ('active','expired')
		  AND ($2 = '' OR user_id = $2)
		RETURNING id,user_id
	`, pathID(r), input.UserID).Scan(&trialID, &userID)
	if err != nil {
		if err == pgx.ErrNoRows {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "eligible linked trial not found"})
		} else {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not update trial"})
		}
		return
	}
	var existingProStatus string
	proErr := tx.QueryRow(r.Context(), `SELECT status FROM pro_subscriptions WHERE user_id=$1 FOR UPDATE`, userID).Scan(&existingProStatus)
	if proErr == nil && (existingProStatus == "active" || existingProStatus == "past_due") {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "user already has an active Pro subscription"})
		return
	}
	if proErr != nil && proErr != pgx.ErrNoRows {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not check existing subscription"})
		return
	}

	var subscriptionID string
	addons := defaultAddons(input.PlanTier)
	if !isOneTimePlanTier(input.PlanTier) && input.DurationDays > 0 {
		err = tx.QueryRow(r.Context(), `
			INSERT INTO pro_subscriptions(user_id,plan_tier,currency,status,current_period_start,current_period_end,converted_from_trial_id,unlocked_addons)
			VALUES ($1,$2,$3,'active',now(),now()+make_interval(days => $4),$5,$6)
			ON CONFLICT(user_id) DO UPDATE SET plan_tier=excluded.plan_tier,currency=excluded.currency,status='active',
			 current_period_start=now(),current_period_end=excluded.current_period_end,
			 converted_from_trial_id=excluded.converted_from_trial_id,
			 unlocked_addons=ARRAY(SELECT DISTINCT unnest(pro_subscriptions.unlocked_addons || excluded.unlocked_addons)),updated_at=now()
			RETURNING id
		`, userID, input.PlanTier, input.Currency, input.DurationDays, trialID, addons).Scan(&subscriptionID)
	} else {
		err = tx.QueryRow(r.Context(), `
			INSERT INTO pro_subscriptions(user_id,plan_tier,currency,status,current_period_start,current_period_end,converted_from_trial_id,unlocked_addons)
			VALUES ($1,$2,$3,'active',now(),NULL,$4,$5)
			ON CONFLICT(user_id) DO UPDATE SET plan_tier=excluded.plan_tier,currency=excluded.currency,status='active',
			 current_period_start=now(),current_period_end=NULL,
			 converted_from_trial_id=excluded.converted_from_trial_id,
			 unlocked_addons=ARRAY(SELECT DISTINCT unnest(pro_subscriptions.unlocked_addons || excluded.unlocked_addons)),updated_at=now()
			RETURNING id
		`, userID, input.PlanTier, input.Currency, trialID, addons).Scan(&subscriptionID)
	}
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "could not grant subscription"})
		return
	}
	_, err = tx.Exec(r.Context(), `
		INSERT INTO subscription_transitions(user_id,trial_user_id,pro_subscription_id,from_state,to_state,trigger_source,actor_user_id)
		VALUES($1,$2,$3,'trial','pro','admin_convert',$4)
	`, userID, trialID, subscriptionID, adminUserID(r))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not record conversion"})
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not commit conversion"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"trial_id": trialID, "subscription_id": subscriptionID, "status": "active"})
}

type extendTrialRequest struct {
	Days int `json:"days"`
}

func (h *Handler) extendTrial(w http.ResponseWriter, r *http.Request) {
	var input extendTrialRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.Days < 1 || input.Days > 365 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "days must be between 1 and 365"})
		return
	}
	var id, fromState string
	var trialUserID *string
	var ends time.Time
	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not begin trial extension"})
		return
	}
	defer tx.Rollback(r.Context())
	err = tx.QueryRow(r.Context(), `SELECT status, user_id FROM trial_users WHERE id=$1 AND status IN ('active','expired') FOR UPDATE`, pathID(r)).Scan(&fromState, &trialUserID)
	if err == nil {
		err = tx.QueryRow(r.Context(), `
			UPDATE trial_users SET trial_ends_at=GREATEST(trial_ends_at,now())+make_interval(days => $2),status='active',updated_at=now()
			WHERE id=$1 RETURNING id,trial_ends_at
		`, pathID(r), input.Days).Scan(&id, &ends)
	}
	if err != nil {
		if err == pgx.ErrNoRows {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "eligible trial not found"})
		} else {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not extend trial"})
		}
		return
	}
	_, err = tx.Exec(r.Context(), `
		INSERT INTO subscription_transitions(user_id,trial_user_id,from_state,to_state,trigger_source,actor_user_id)
		VALUES($1,$2,$3,'active','admin_extend',$4)
	`, trialUserID, id, fromState, adminUserID(r))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not record trial extension"})
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not commit trial extension"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "trial_ends_at": ends})
}
