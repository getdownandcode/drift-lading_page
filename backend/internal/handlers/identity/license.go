package identity

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"drift-backend/internal/auth"

	"github.com/jackc/pgx/v5"
)

// RedeemLicense grants Pro to an authenticated user or the calling device token.
func (h *Handler) RedeemLicense(w http.ResponseWriter, r *http.Request) {
	var input redeemRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	keyCode := strings.ToUpper(strings.TrimSpace(input.KeyCode))
	if keyCode == "" || len(keyCode) > 64 {
		writeError(w, http.StatusBadRequest, "invalid key_code")
		return
	}
	userID := ""
	machineID := strings.TrimSpace(input.MachineID)
	if claims := auth.ClaimsFromContext(r); claims != nil {
		userID = claims.UserID
	}
	if device := auth.DeviceClaimsFromContext(r); device != nil {
		if machineID != "" && machineID != device.MachineID {
			writeError(w, http.StatusForbidden, "machine_id does not match calling device")
			return
		}
		userID = device.UserID
		machineID = device.MachineID
	}
	if userID == "" {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	result, err := h.redeem(r, userID, machineID, keyCode)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "license key is invalid, expired, disabled, or fully redeemed")
		return
	}
	if err != nil {
		if strings.HasPrefix(err.Error(), "active subscription:") {
			writeError(w, http.StatusConflict, "an active Pro subscription already exists")
			return
		}
		writeError(w, http.StatusInternalServerError, "could not redeem license")
		return
	}
	writeJSON(w, http.StatusOK, result)
}

type licenseKey struct {
	id          string
	planTier    string
	durationDay *int
}

func (h *Handler) redeem(r *http.Request, userID, machineID, code string) (map[string]any, error) {
	ctx := r.Context()
	tx, err := h.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	// Serialize grants for the same account so two simultaneous redemptions cannot
	// both pass the active-subscription check and replace each other's entitlement.
	var lockedUser string
	if err := tx.QueryRow(ctx, `SELECT id FROM "user" WHERE id=$1 FOR UPDATE`, userID).Scan(&lockedUser); err != nil {
		return nil, err
	}

	var active bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pro_subscriptions WHERE user_id=$1 AND status='active' AND (current_period_end IS NULL OR current_period_end>now()))`, userID).Scan(&active); err != nil {
		return nil, err
	}
	if active {
		return nil, errors.New("active subscription: already active")
	}

	var key licenseKey
	err = tx.QueryRow(ctx, `
		SELECT id::text, plan_tier, duration_days FROM license_keys
		WHERE key_code=$1 AND is_active AND (expires_at IS NULL OR expires_at>now())
		 AND redemptions_count < max_redemptions
		FOR UPDATE
	`, code).Scan(&key.id, &key.planTier, &key.durationDay)
	if err != nil {
		return nil, err
	}
	var trialID *string
	var fromState string
	err = tx.QueryRow(ctx, `SELECT id::text, status FROM trial_users WHERE user_id=$1 FOR UPDATE`, userID).Scan(&trialID, &fromState)
	if errors.Is(err, pgx.ErrNoRows) {
		trialID = nil
		fromState = "none"
	} else if err != nil {
		return nil, err
	}

	var periodEnd *time.Time
	isPermanent := key.planTier == "solo_pro" || key.planTier == "founders_pack" || key.planTier == "lifetime"
	if key.durationDay != nil && !isPermanent {
		end := time.Now().UTC().Add(time.Duration(*key.durationDay) * 24 * time.Hour)
		periodEnd = &end
	}
	addons := mergeAddonsForTier(key.planTier, nil)
	var proID string
	err = tx.QueryRow(ctx, `
		INSERT INTO pro_subscriptions (user_id, plan_tier, currency, amount_minor, status, current_period_start, current_period_end, converted_from_trial_id, unlocked_addons)
		VALUES ($1, $2, 'INR', 0, 'active', now(), $3, $4::uuid, $5)
		ON CONFLICT (user_id) DO UPDATE SET
			plan_tier=EXCLUDED.plan_tier, currency=EXCLUDED.currency, amount_minor=0, status='active',
			current_period_start=EXCLUDED.current_period_start, current_period_end=EXCLUDED.current_period_end,
			converted_from_trial_id=EXCLUDED.converted_from_trial_id,
			unlocked_addons=ARRAY(SELECT DISTINCT unnest(pro_subscriptions.unlocked_addons || EXCLUDED.unlocked_addons)),
			updated_at=now()
		RETURNING id::text
	`, userID, key.planTier, periodEnd, trialID, addons).Scan(&proID)
	if err != nil {
		return nil, err
	}
	if trialID != nil {
		_, err = tx.Exec(ctx, `UPDATE trial_users SET status='converted', converted_at=now(), updated_at=now() WHERE id=$1::uuid`, *trialID)
		if err != nil {
			return nil, err
		}
	}
	_, err = tx.Exec(ctx, `UPDATE license_keys SET redemptions_count=redemptions_count+1 WHERE id=$1::uuid`, key.id)
	if err != nil {
		return nil, err
	}
	_, err = tx.Exec(ctx, `INSERT INTO license_redemptions (license_key_id,user_id,machine_id) VALUES ($1::uuid,$2,$3)`, key.id, userID, nullIfBlank(machineID))
	if err != nil {
		return nil, err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO subscription_transitions (user_id,trial_user_id,pro_subscription_id,from_state,to_state,trigger_source,metadata)
		VALUES ($1,$2::uuid,$3::uuid,$4,'pro','license_redemption',jsonb_build_object('plan_tier',$5::text))
	`, userID, trialID, proID, fromState, key.planTier)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return map[string]any{"status": "licensed", "plan_tier": key.planTier, "current_period_end": periodEnd, "unlocked_addons": addons}, nil
}

func nullIfBlank(value string) any {
	if strings.TrimSpace(value) == "" {
		return nil
	}
	return value
}
