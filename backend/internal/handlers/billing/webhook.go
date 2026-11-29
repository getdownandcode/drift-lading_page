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

func webhookInfo(event razorpay.WebhookEvent) webhookPayment {
	info := webhookPayment{}
	if p := event.Payload.Subscription; p != nil {
		info.subscriptionID = p.Entity.ID
		info.currentStart = unixTime(p.Entity.CurrentStart)
		info.currentEnd = unixTime(p.Entity.CurrentEnd)
	}
	if p := event.Payload.Order; p != nil {
		info.orderID = p.Entity.ID
	}
	if p := event.Payload.Payment; p != nil {
		info.paymentID = p.Entity.ID
		if info.orderID == "" {
			info.orderID = p.Entity.OrderID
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
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, user_id, plan_tier, currency, amount_minor, converted_from_trial_id::text,
		       discount_code_id::text, status, COALESCE(razorpay_payment_id, '')
		FROM pro_subscriptions
		WHERE ($1 <> '' AND razorpay_subscription_id = $1)
		   OR ($2 <> '' AND razorpay_order_id = $2)
		FOR UPDATE
	`, info.subscriptionID, info.orderID).Scan(&subscriptionRowID, &current.userID, &current.planTier, &current.currency,
		&current.amountMinor, &trialID, &discountID, &currentStatus, &current.paymentID)
	if err != nil {
		return nil, err
	}
	if currentStatus == "active" && info.paymentID != "" && current.paymentID == info.paymentID {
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

	if _, err := tx.Exec(r.Context(), `
		UPDATE pro_subscriptions SET status = 'active', razorpay_payment_id = COALESCE(NULLIF($2, ''), razorpay_payment_id),
		  current_period_start = COALESCE($3, current_period_start), current_period_end = COALESCE($4, current_period_end),
		  updated_at = now()
		WHERE id = $1::uuid
	`, subscriptionRowID, current.paymentID, info.currentStart, info.currentEnd); err != nil {
		return nil, err
	}
	if currentStatus != "active" {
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
	if current.paymentID == "" {
		current.paymentID = info.orderID
	}
	return &analytics.PurchaseEvent{
		UserID: current.userID, TransactionID: current.paymentID, PlanTier: current.planTier,
		Currency: current.currency, ValueMajor: razorpay.MinorToMajor(current.amountMinor), Coupon: current.coupon,
	}, nil
}

func stringOrEmpty(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
