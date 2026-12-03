package billing

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"drift-backend/internal/analytics"
	"drift-backend/internal/razorpay"

	"github.com/jackc/pgx/v5"
)

const maxWebhookBytes = 1 << 20

// Webhook handles POST /v1/webhooks/razorpay. Signature verification happens on the exact raw body.
func (s *Service) Webhook(w http.ResponseWriter, r *http.Request) {
	if s.config == nil || strings.TrimSpace(s.config.RazorpayWebhookSecret) == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "webhook verification is not configured"})
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxWebhookBytes))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid webhook body"})
		return
	}
	if !razorpay.VerifyWebhookSignature(body, r.Header.Get("X-Razorpay-Signature"), s.config.RazorpayWebhookSecret) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid webhook signature"})
		return
	}
	var event razorpay.WebhookEvent
	if err := json.Unmarshal(body, &event); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid webhook payload"})
		return
	}
	if !paidEvent(event.Event) {
		if lifecycleEvent(event.Event) {
			if s.pool == nil {
				writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing database unavailable"})
				return
			}
			if err := s.applyLifecycleEvent(r, event.Event, webhookInfo(event)); err != nil && !errors.Is(err, pgx.ErrNoRows) {
				slog.Error("apply Razorpay lifecycle event", "event", event.Event, "err", err)
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not process lifecycle event"})
				return
			}
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if s.pool == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing database unavailable"})
		return
	}
	info := webhookInfo(event)
	if info.subscriptionID == "" && info.orderID == "" {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "payment reference is missing"})
		return
	}
	purchase, err := s.activatePayment(r, info)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "payment does not match a pending checkout"})
			return
		}
		slog.Error("activate Razorpay payment", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not process payment"})
		return
	}
	if purchase != nil && s.ga4 != nil {
		s.ga4.SendPurchaseAsync(*purchase)
	}
	w.WriteHeader(http.StatusNoContent)
}

type webhookPayment struct {
	subscriptionID string
	orderID        string
	paymentID      string
	amountMinor    int
	currency       string
	currentStart   *time.Time
	currentEnd     *time.Time
}

type purchase struct {
	userID         string
	subscriptionID string
	planTier       string
	currency       string
	amountMinor    int
	coupon         string
	paymentID      string
}

func paidEvent(name string) bool {
	switch name {
	case "payment.captured", "subscription.charged", "order.paid":
		return true
	default:
		return false
	}
}

func lifecycleEvent(name string) bool {
	switch name {
	case "subscription.authenticated", "subscription.cancelled", "subscription.halted":
		return true
	default:
		return false
	}
}

func webhookInfo(event razorpay.WebhookEvent) webhookPayment {
	info := webhookPayment{}
	if p := event.Payload.Subscription; p != nil {
		info.subscriptionID = p.Entity.ID
		info.currentStart = unixTime(p.Entity.CurrentStart)
		info.currentEnd = unixTime(p.Entity.CurrentEnd)
	}
	if p := event.Payload.Order; p != nil {
		info.orderID = p.Entity.ID
		if p.Entity.Amount > 0 {
			info.amountMinor = p.Entity.Amount
		}
		if p.Entity.Currency != "" {
			info.currency = strings.ToUpper(p.Entity.Currency)
		}
	}
	if p := event.Payload.Payment; p != nil {
		info.paymentID = p.Entity.ID
		if info.orderID == "" {
			info.orderID = p.Entity.OrderID
		}
		if p.Entity.Amount > 0 {
			info.amountMinor = p.Entity.Amount
		}
		if p.Entity.Currency != "" {
			info.currency = strings.ToUpper(p.Entity.Currency)
		}
	}
	return info
}

func unixTime(seconds int64) *time.Time {
	if seconds <= 0 {
		return nil
	}
	value := time.Unix(seconds, 0).UTC()
	return &value
}

func (s *Service) activatePayment(r *http.Request, info webhookPayment) (*analytics.PurchaseEvent, error) {
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(r.Context())

	var current purchase
	var subscriptionRowID string
	var trialID *string
	var discountID *string
	var currentStatus string
	var previousRzpSubID string
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, user_id, plan_tier, currency, amount_minor, converted_from_trial_id::text,
		       discount_code_id::text, status, COALESCE(razorpay_payment_id, ''), COALESCE(razorpay_subscription_id, '')
		FROM pro_subscriptions
		WHERE ($1 <> '' AND razorpay_subscription_id = $1)
		   OR ($2 <> '' AND razorpay_order_id = $2)
		FOR UPDATE
	`, info.subscriptionID, info.orderID).Scan(&subscriptionRowID, &current.userID, &current.planTier, &current.currency,
		&current.amountMinor, &trialID, &discountID, &currentStatus, &current.paymentID, &previousRzpSubID)
	if err != nil {
		return nil, err
	}
	isUpgrade := info.orderID != "" && (current.planTier == razorpay.TierMonthly || current.planTier == razorpay.TierYearly)
	if !isUpgrade && currentStatus == "active" && info.paymentID != "" && current.paymentID == info.paymentID {
		// Razorpay retries webhook deliveries. The payment ID is the stable event
		// identity; avoid emitting another GA4 purchase for an already-applied payment.
		return nil, nil
	}
	if info.paymentID != "" {
		current.paymentID = info.paymentID
	}
	if info.subscriptionID != "" {
		current.subscriptionID = info.subscriptionID
	}

	if isUpgrade {
		previousPlan := current.planTier
		current.planTier = razorpay.TierLifetime
		if info.amountMinor > 0 {
			current.amountMinor = info.amountMinor
		} else if base, baseErr := razorpay.BaseAmountMinor(razorpay.TierLifetime, current.currency); baseErr == nil {
			current.amountMinor = base
		}
		if info.currency != "" {
			current.currency = info.currency
		}
		if _, err := tx.Exec(r.Context(), `
			UPDATE pro_subscriptions
			SET plan_tier = 'lifetime', currency = $2, amount_minor = $3, status = 'active',
			    razorpay_payment_id = COALESCE(NULLIF($4, ''), razorpay_payment_id),
			    razorpay_subscription_id = NULL, current_period_end = NULL, updated_at = now()
			WHERE id = $1::uuid
		`, subscriptionRowID, current.currency, current.amountMinor, current.paymentID); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO subscription_transitions (user_id, trial_user_id, pro_subscription_id, from_state, to_state, trigger_source, metadata)
			VALUES ($1, NULLIF($2, '')::uuid, $3::uuid, $4, 'lifetime', 'razorpay_upgrade', $5::jsonb)
		`, current.userID, stringOrEmpty(trialID), subscriptionRowID, previousPlan, `{"event":"lifetime_upgrade"}`); err != nil {
			return nil, err
		}
	} else {
		if _, err := tx.Exec(r.Context(), `
			UPDATE pro_subscriptions SET status = 'active', razorpay_payment_id = COALESCE(NULLIF($2, ''), razorpay_payment_id),
			  current_period_start = COALESCE($3, current_period_start), current_period_end = COALESCE($4, current_period_end),
			  updated_at = now()
			WHERE id = $1::uuid
		`, subscriptionRowID, current.paymentID, info.currentStart, info.currentEnd); err != nil {
			return nil, err
		}
	}
	if currentStatus != "active" && !isUpgrade {
		if trialID == nil {
			var found string
			trialErr := tx.QueryRow(r.Context(), `
				SELECT id::text FROM trial_users WHERE user_id = $1 AND status IN ('active', 'expired')
				ORDER BY trial_started_at DESC LIMIT 1 FOR UPDATE
			`, current.userID).Scan(&found)
			if trialErr != nil && !errors.Is(trialErr, pgx.ErrNoRows) {
				return nil, trialErr
			}
			if trialErr == nil {
				trialID = &found
			}
		}
		if trialID != nil {
			if _, err := tx.Exec(r.Context(), `UPDATE trial_users SET status = 'converted', converted_at = now(), updated_at = now() WHERE id = $1::uuid AND status IN ('active', 'expired')`, *trialID); err != nil {
				return nil, err
			}
		}
		fromState := currentStatus
		if fromState == "created" || fromState == "authenticated" {
			// Preserve the exact pending state in the audit trail.
		} else if fromState == "" {
			fromState = "none"
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO subscription_transitions (user_id, trial_user_id, pro_subscription_id, from_state, to_state, trigger_source, metadata)
			VALUES ($1, NULLIF($2, '')::uuid, $3::uuid, $4, 'active', 'razorpay_webhook', $5::jsonb)
		`, current.userID, stringOrEmpty(trialID), subscriptionRowID, fromState,
			`{"event":"payment_confirmed"}`); err != nil {
			return nil, err
		}
	}

	if discountID != nil {
		baseAmount, _ := razorpay.BaseAmountMinor(current.planTier, current.currency)
		_, err = tx.Exec(r.Context(), `
			WITH inserted AS (
			  INSERT INTO discount_redemptions (discount_id, user_id, pro_subscription_id, amount_saved_minor, currency)
			  VALUES ($1::uuid, $2, $3::uuid, GREATEST($4 - $5, 0), $6)
			  ON CONFLICT (pro_subscription_id) WHERE pro_subscription_id IS NOT NULL DO NOTHING
			  RETURNING discount_id
		)
			UPDATE discounts SET redemptions_count = redemptions_count + 1
			WHERE id IN (SELECT discount_id FROM inserted)
		`, *discountID, current.userID, subscriptionRowID, baseAmount, current.amountMinor, current.currency)
		if err != nil {
			return nil, err
		}
		_ = tx.QueryRow(r.Context(), `SELECT code FROM discounts WHERE id = $1::uuid`, *discountID).Scan(&current.coupon)
	}
	if err := tx.Commit(r.Context()); err != nil {
		return nil, err
	}
	if isUpgrade && previousRzpSubID != "" && s.payments != nil && s.payments.IsConfigured() {
		if _, cancelErr := s.payments.CancelSubscription(r.Context(), previousRzpSubID, false); cancelErr != nil {
			slog.Warn("cancel previous recurring subscription after lifetime upgrade", "subscription_id", previousRzpSubID, "err", cancelErr)
		}
	}
	if current.paymentID == "" {
		current.paymentID = info.orderID
	}
	return &analytics.PurchaseEvent{
		UserID: current.userID, TransactionID: current.paymentID, PlanTier: current.planTier,
		Currency: current.currency, ValueMajor: razorpay.MinorToMajor(current.amountMinor), Coupon: current.coupon,
	}, nil
}

func (s *Service) applyLifecycleEvent(r *http.Request, eventName string, info webhookPayment) error {
	if info.subscriptionID == "" {
		return nil
	}
	var targetStatus string
	switch eventName {
	case "subscription.authenticated":
		targetStatus = "authenticated"
	case "subscription.cancelled":
		targetStatus = "cancelled"
	case "subscription.halted":
		targetStatus = "past_due"
	default:
		return nil
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		return err
	}
	defer tx.Rollback(r.Context())

	var id, userID, fromStatus string
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, user_id, status FROM pro_subscriptions
		WHERE razorpay_subscription_id = $1 FOR UPDATE
	`, info.subscriptionID).Scan(&id, &userID, &fromStatus)
	if err != nil {
		return err
	}
	if eventName == "subscription.authenticated" && fromStatus != "created" {
		return nil
	}
	if fromStatus == targetStatus {
		return nil
	}
	if _, err := tx.Exec(r.Context(), `
		UPDATE pro_subscriptions SET status = $2, updated_at = now() WHERE id = $1::uuid
	`, id, targetStatus); err != nil {
		return err
	}
	if _, err := tx.Exec(r.Context(), `
		INSERT INTO subscription_transitions (user_id, pro_subscription_id, from_state, to_state, trigger_source, metadata)
		VALUES ($1, $2::uuid, $3, $4, 'razorpay_webhook', jsonb_build_object('event', $5::text))
	`, userID, id, fromStatus, targetStatus, eventName); err != nil {
		return err
	}
	return tx.Commit(r.Context())
}

func stringOrEmpty(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
