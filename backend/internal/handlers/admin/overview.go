package admin

import (
	"net/http"
	"time"
)

func (h *Handler) overview(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var totals struct {
		Visitors     int64 `json:"visitors"`
		Downloads    int64 `json:"downloads"`
		Trials       int64 `json:"total_trials"`
		ActiveTrials int64 `json:"active_trials"`
		ActivePro    int64 `json:"active_pro_subscribers"`
		Converted    int64 `json:"converted_trials"`
	}
	err := h.pool.QueryRow(ctx, `
		SELECT
		  (SELECT count(DISTINCT session_key) FROM analytics_events WHERE session_key IS NOT NULL),
		  (SELECT count(*) FROM analytics_events WHERE event_name = 'download_trial_dmg'),
		  (SELECT count(*) FROM trial_users),
		  (SELECT count(*) FROM trial_users WHERE status = 'active' AND trial_ends_at > now()),
		  (SELECT count(*) FROM pro_subscriptions WHERE status = 'active'),
		  (SELECT count(*) FROM trial_users WHERE status = 'converted')
	`).Scan(&totals.Visitors, &totals.Downloads, &totals.Trials, &totals.ActiveTrials, &totals.ActivePro, &totals.Converted)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not load overview"})
		return
	}

	var mrr struct {
		INR int64 `json:"inr"`
		USD int64 `json:"usd"`
	}
	if err := h.pool.QueryRow(ctx, `
		SELECT
		  COALESCE(sum(CASE WHEN currency = 'INR' THEN
		    CASE plan_tier WHEN 'monthly' THEN amount_minor WHEN 'yearly' THEN amount_minor / 12 ELSE 0 END END), 0)::bigint,
		  COALESCE(sum(CASE WHEN currency = 'USD' THEN
		    CASE plan_tier WHEN 'monthly' THEN amount_minor WHEN 'yearly' THEN amount_minor / 12 ELSE 0 END END), 0)::bigint
		FROM pro_subscriptions WHERE status = 'active'
	`).Scan(&mrr.INR, &mrr.USD); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not load revenue"})
		return
	}

	rows, err := h.pool.Query(ctx, `
		SELECT id, user_id, trial_user_id, pro_subscription_id, from_state, to_state,
		       trigger_source, created_at
		FROM subscription_transitions ORDER BY created_at DESC LIMIT 10
	`)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not load recent transitions"})
		return
	}
	defer rows.Close()
	transitions := make([]map[string]any, 0, 10)
	for rows.Next() {
		var id, from, to, source string
		var userID, trialID, subID *string
		var created time.Time
		if err := rows.Scan(&id, &userID, &trialID, &subID, &from, &to, &source, &created); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not load recent transitions"})
			return
		}
		transitions = append(transitions, map[string]any{"id": id, "user_id": userID, "trial_user_id": trialID, "subscription_id": subID, "from_state": from, "to_state": to, "trigger_source": source, "created_at": created})
	}
	if err := rows.Err(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not load recent transitions"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"visitors": totals.Visitors, "downloads": totals.Downloads,
		"total_trials": totals.Trials, "active_trials": totals.ActiveTrials,
		"converted_trials": totals.Converted, "conversion_rate": conversionRate(totals.Converted, totals.Trials),
		"active_pro_subscribers": totals.ActivePro, "mrr_minor": mrr,
		"arr_minor":          map[string]int64{"inr": mrr.INR * 12, "usd": mrr.USD * 12},
		"recent_transitions": transitions,
	})
}

func conversionRate(converted, total int64) float64 {
	if total == 0 {
		return 0
	}
	return float64(converted) * 100 / float64(total)
}
