package admin

import (
	"encoding/json"
	"net/http"
	"time"

	"drift-backend/internal/auth"

	"github.com/jackc/pgx/v5"
)

func (h *Handler) listSubscriptions(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT p.id, p.user_id, COALESCE(u.email, ''), p.plan_tier, p.currency, p.amount_minor,
		       p.status, p.current_period_start, p.current_period_end,
		       p.converted_from_trial_id, p.created_at,
		       COALESCE((SELECT jsonb_agg(jsonb_build_object('id',d.id,'machine_id',d.machine_id,'device_name',d.device_name,'last_seen_at',d.last_seen_at) ORDER BY d.last_seen_at DESC)
		                 FROM devices d WHERE d.user_id=p.user_id AND d.revoked_at IS NULL), '[]'::jsonb),
		       COALESCE((SELECT jsonb_agg(jsonb_build_object('id',st.id,'from_state',st.from_state,'to_state',st.to_state,'trigger_source',st.trigger_source,'created_at',st.created_at) ORDER BY st.created_at DESC)
		                 FROM subscription_transitions st WHERE st.pro_subscription_id=p.id), '[]'::jsonb)
		FROM pro_subscriptions p JOIN "user" u ON u.id=p.user_id
		ORDER BY p.created_at DESC LIMIT $1
	`, parseLimit(r))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list subscriptions"})
		return
	}
	defer rows.Close()
	type item struct {
		ID            string          `json:"id"`
		UserID        string          `json:"user_id"`
		Email         string          `json:"email"`
		PlanTier      string          `json:"plan_tier"`
		Currency      string          `json:"currency"`
		AmountMinor   int             `json:"amount_minor"`
		Status        string          `json:"status"`
		PeriodStart   *time.Time      `json:"current_period_start"`
		PeriodEnd     *time.Time      `json:"current_period_end"`
		TrialID       *string         `json:"converted_from_trial_id"`
		CreatedAt     time.Time       `json:"created_at"`
		ActiveDevices json.RawMessage `json:"active_devices"`
		Transitions   json.RawMessage `json:"transitions"`
	}
	items := make([]item, 0)
	for rows.Next() {
		var value item
		if err := rows.Scan(&value.ID, &value.UserID, &value.Email, &value.PlanTier, &value.Currency, &value.AmountMinor, &value.Status, &value.PeriodStart, &value.PeriodEnd, &value.TrialID, &value.CreatedAt, &value.ActiveDevices, &value.Transitions); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list subscriptions"})
			return
		}
		items = append(items, value)
	}
	if err := rows.Err(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list subscriptions"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"subscriptions": items})
}

type grantRequest struct {
	UserID       string `json:"user_id"`
	PlanTier     string `json:"plan_tier"`
	Currency     string `json:"currency"`
	DurationDays int    `json:"duration_days"`
}

func (h *Handler) grantSubscription(w http.ResponseWriter, r *http.Request) {
	var input grantRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.UserID == "" || (input.Currency != "INR" && input.Currency != "USD") || !isAllowedPlanTier(input.PlanTier) || input.DurationDays < 0 || input.DurationDays > 36500 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid subscription grant"})
		return
	}
	actor := adminUserID(r)
	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not begin grant"})
		return
	}
	defer tx.Rollback(r.Context())
	var oldStatus string
	statusErr := tx.QueryRow(r.Context(), `SELECT status FROM pro_subscriptions WHERE user_id=$1 FOR UPDATE`, input.UserID).Scan(&oldStatus)
	if statusErr == nil && (oldStatus == "active" || oldStatus == "past_due") {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "user already has an active Pro subscription"})
		return
	}
	if statusErr != nil && statusErr != pgx.ErrNoRows {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not check existing subscription"})
		return
	}
	var id string
	addons := defaultAddons(input.PlanTier)
	if isOneTimePlanTier(input.PlanTier) || input.DurationDays == 0 {
		err = tx.QueryRow(r.Context(), `INSERT INTO pro_subscriptions(user_id,plan_tier,currency,status,current_period_start,current_period_end,max_devices,unlocked_addons) VALUES($1,$2,$3,'active',now(),NULL,3,$4) ON CONFLICT(user_id) DO UPDATE SET plan_tier=excluded.plan_tier,currency=excluded.currency,amount_minor=0,status='active',current_period_start=now(),current_period_end=NULL,unlocked_addons=ARRAY(SELECT DISTINCT unnest(pro_subscriptions.unlocked_addons || excluded.unlocked_addons)),updated_at=now() RETURNING id`, input.UserID, input.PlanTier, input.Currency, addons).Scan(&id)
	} else {
		err = tx.QueryRow(r.Context(), `INSERT INTO pro_subscriptions(user_id,plan_tier,currency,status,current_period_start,current_period_end,max_devices,unlocked_addons) VALUES($1,$2,$3,'active',now(),now()+make_interval(days => $4),3,$5) ON CONFLICT(user_id) DO UPDATE SET plan_tier=excluded.plan_tier,currency=excluded.currency,amount_minor=0,status='active',current_period_start=now(),current_period_end=excluded.current_period_end,unlocked_addons=ARRAY(SELECT DISTINCT unnest(pro_subscriptions.unlocked_addons || excluded.unlocked_addons)),updated_at=now() RETURNING id`, input.UserID, input.PlanTier, input.Currency, input.DurationDays, addons).Scan(&id)
	}
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "could not grant subscription"})
		return
	}
	from := oldStatus
	if from == "" {
		from = "none"
	}
	_, err = tx.Exec(r.Context(), `INSERT INTO subscription_transitions(user_id,pro_subscription_id,from_state,to_state,trigger_source,actor_user_id) VALUES($1,$2,$3,'pro','admin_grant',$4)`, input.UserID, id, from, actor)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not record grant"})
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not commit grant"})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"subscription_id": id, "status": "active"})
}

func (h *Handler) revokeSubscription(w http.ResponseWriter, r *http.Request) {
	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not begin revoke"})
		return
	}
	defer tx.Rollback(r.Context())
	var userID, oldStatus string
	err = tx.QueryRow(r.Context(), `UPDATE pro_subscriptions SET status='revoked',updated_at=now() WHERE id=$1 AND status <> 'revoked' RETURNING user_id,status`, pathID(r)).Scan(&userID, &oldStatus)
	if err != nil {
		if err == pgx.ErrNoRows {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "active subscription not found"})
		} else {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not revoke subscription"})
		}
		return
	}
	_, err = tx.Exec(r.Context(), `UPDATE devices SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, userID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not revoke devices"})
		return
	}
	_, err = tx.Exec(r.Context(), `INSERT INTO subscription_transitions(user_id,pro_subscription_id,from_state,to_state,trigger_source,actor_user_id) VALUES($1,$2,$3,'revoked','admin_revoke',$4)`, userID, pathID(r), oldStatus, adminUserID(r))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not record revoke"})
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not commit revoke"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "revoked"})
}

func adminUserID(r *http.Request) string {
	if claims := auth.ClaimsFromContext(r); claims != nil {
		return claims.UserID
	}
	return ""
}
