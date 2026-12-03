package billing

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"drift-backend/internal/auth"
	"drift-backend/internal/razorpay"

	"github.com/jackc/pgx/v5"
)

const maxRequestBytes = 64 << 10

type discount struct {
	ID            string
	Code          string
	Type          string
	PercentOff    *int
	AmountMinor   *int
	Currency      string
	RazorpayOffer string
}

type discountRequest struct {
	Code     string `json:"code"`
	PlanTier string `json:"plan_tier"`
	Currency string `json:"currency"`
}

// ValidateDiscount handles POST /v1/discounts/validate.
func (s *Service) ValidateDiscount(w http.ResponseWriter, r *http.Request) {
	claims := auth.ClaimsFromContext(r)
	if claims == nil || claims.UserID == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	var input discountRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	base, err := razorpay.BaseAmountMinor(input.PlanTier, input.Currency)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "unsupported plan or currency"})
		return
	}
	d, err := s.findDiscount(r, input.Code, input.Currency)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "discount is invalid or unavailable"})
			return
		}
		serverError(w, "look up discount", err)
		return
	}
	saved, final, err := razorpay.ComputeDiscount(base, d.Type, d.PercentOff, d.AmountMinor)
	if err != nil {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "discount is invalid for this plan"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"code": d.Code, "plan_tier": strings.ToLower(strings.TrimSpace(input.PlanTier)),
		"currency": strings.ToUpper(strings.TrimSpace(input.Currency)), "amount_minor": base,
		"amount_saved_minor": saved, "final_amount_minor": final,
	})
}

type checkoutRequest struct {
	PlanTier     string `json:"plan_tier"`
	Currency     string `json:"currency"`
	DiscountCode string `json:"discount_code"`
}

// Checkout handles POST /v1/billing/checkout.
func (s *Service) Checkout(w http.ResponseWriter, r *http.Request) {
	claims := auth.ClaimsFromContext(r)
	if claims == nil || claims.UserID == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	if s.pool == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing database unavailable"})
		return
	}
	if s.payments == nil || !s.payments.IsConfigured() || s.config == nil || s.config.RazorpayKeyID == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"configured": false, "error": "billing is not configured"})
		return
	}
	var input checkoutRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	tier := strings.ToLower(strings.TrimSpace(input.PlanTier))
	currency := strings.ToUpper(strings.TrimSpace(input.Currency))
	base, err := razorpay.BaseAmountMinor(tier, currency)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "unsupported plan or currency"})
		return
	}

	var d *discount
	if strings.TrimSpace(input.DiscountCode) != "" {
		d, err = s.findDiscount(r, input.DiscountCode, currency)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "discount is invalid or unavailable"})
				return
			}
			serverError(w, "look up discount", err)
			return
		}
		if (tier == razorpay.TierMonthly || tier == razorpay.TierYearly) && d.RazorpayOffer == "" {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "recurring discounts require a linked Razorpay offer"})
			return
		}
	}
	var currentPlan, currentStatus string
	statusErr := s.pool.QueryRow(r.Context(), `SELECT plan_tier, status FROM pro_subscriptions WHERE user_id = $1`, claims.UserID).Scan(&currentPlan, &currentStatus)
	isUpgradeToLifetime := statusErr == nil && (currentStatus == "active" || currentStatus == "past_due") &&
		tier == razorpay.TierLifetime && (currentPlan == razorpay.TierMonthly || currentPlan == razorpay.TierYearly)
	if statusErr == nil && (currentStatus == "active" || currentStatus == "past_due") && !isUpgradeToLifetime {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "an active Pro subscription already exists"})
		return
	}
	if statusErr != nil && !errors.Is(statusErr, pgx.ErrNoRows) {
		serverError(w, "check existing subscription", statusErr)
		return
	}
	saved, amount, err := 0, base, error(nil)
	if d != nil {
		saved, amount, err = razorpay.ComputeDiscount(base, d.Type, d.PercentOff, d.AmountMinor)
		if err != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "discount is invalid for this plan"})
			return
		}
	}

	var subscriptionID, orderID string
	if tier == razorpay.TierLifetime {
		order, createErr := s.payments.CreateOrder(r.Context(), razorpay.CreateOrderRequest{
			Amount: amount, Currency: currency,
			Receipt: "drift-" + claims.UserID,
			Notes:   checkoutNotes(claims.UserID, tier, currency, d),
		})
		if createErr != nil {
			slog.Error("create Razorpay order", "err", createErr)
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "could not start checkout"})
			return
		}
		orderID = order.ID
	} else {
		planID := s.config.RazorpayPlanID(tier, currency)
		if planID == "" {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Razorpay plan is not configured"})
			return
		}
		createReq := razorpay.CreateSubscriptionRequest{
			PlanID: planID, TotalCount: 120, CustomerNotify: 1,
			Notes: checkoutNotes(claims.UserID, tier, currency, d),
		}
		if d != nil {
			createReq.OfferID = d.RazorpayOffer
		}
		subscription, createErr := s.payments.CreateSubscription(r.Context(), createReq)
		if createErr != nil {
			slog.Error("create Razorpay subscription", "err", createErr)
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "could not start checkout"})
			return
		}
		subscriptionID = subscription.ID
	}

	if isUpgradeToLifetime {
		tag, execErr := s.pool.Exec(r.Context(), `
			UPDATE pro_subscriptions
			SET razorpay_order_id = $2, discount_code_id = COALESCE($3, discount_code_id), updated_at = now()
			WHERE user_id = $1 AND status IN ('active', 'past_due') AND plan_tier IN ('monthly', 'yearly')
		`, claims.UserID, orderID, discountID(d))
		if execErr != nil {
			serverError(w, "save upgrade checkout", execErr)
			return
		}
		if tag.RowsAffected() != 1 {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "subscription changed during checkout"})
			return
		}
	} else {
		tag, execErr := s.pool.Exec(r.Context(), `
			INSERT INTO pro_subscriptions (user_id, plan_tier, currency, amount_minor, status,
			  razorpay_subscription_id, razorpay_order_id, discount_code_id)
			VALUES ($1, $2, $3, $4, 'created', NULLIF($5, ''), NULLIF($6, ''), $7)
			ON CONFLICT (user_id) DO UPDATE SET plan_tier = EXCLUDED.plan_tier,
			  currency = EXCLUDED.currency, amount_minor = EXCLUDED.amount_minor,
			  status = 'created', razorpay_subscription_id = EXCLUDED.razorpay_subscription_id,
			  razorpay_order_id = EXCLUDED.razorpay_order_id, discount_code_id = EXCLUDED.discount_code_id,
			  updated_at = now()
			WHERE pro_subscriptions.status NOT IN ('active', 'past_due')
		`, claims.UserID, tier, currency, amount, subscriptionID, orderID, discountID(d))
		if execErr != nil {
			serverError(w, "save checkout", execErr)
			return
		}
		if tag.RowsAffected() != 1 {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "an active Pro subscription already exists"})
			return
		}
	}
	response := map[string]any{"configured": true, "key_id": s.config.RazorpayKeyID, "plan_tier": tier, "currency": currency, "amount": amount, "amount_saved": saved, "upgrade": isUpgradeToLifetime}
	if subscriptionID != "" {
		response["subscription_id"] = subscriptionID
	} else {
		response["order_id"] = orderID
	}
	writeJSON(w, http.StatusCreated, response)
}

type verifyRequest struct {
	OrderID        string `json:"razorpay_order_id"`
	SubscriptionID string `json:"razorpay_subscription_id"`
	PaymentID      string `json:"razorpay_payment_id"`
	Signature      string `json:"razorpay_signature"`
}

// Verify handles POST /v1/billing/verify and marks a valid checkout as awaiting its webhook.
func (s *Service) Verify(w http.ResponseWriter, r *http.Request) {
	claims := auth.ClaimsFromContext(r)
	if claims == nil || claims.UserID == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	if s.pool == nil || s.config == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing unavailable"})
		return
	}
	var input verifyRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	valid := false
	id, column := "", ""
	if input.OrderID != "" && input.SubscriptionID == "" {
		valid = razorpay.VerifyOrderPaymentSignature(input.OrderID, input.PaymentID, input.Signature, s.config.RazorpayKeySecret)
		id, column = input.OrderID, "razorpay_order_id"
	} else if input.SubscriptionID != "" && input.OrderID == "" {
		valid = razorpay.VerifySubscriptionPaymentSignature(input.PaymentID, input.SubscriptionID, input.Signature, s.config.RazorpayKeySecret)
		id, column = input.SubscriptionID, "razorpay_subscription_id"
	}
	if !valid {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid checkout signature"})
		return
	}
	if input.OrderID != "" {
		var upgradeMatches bool
		checkErr := s.pool.QueryRow(r.Context(), `
			SELECT EXISTS(
				SELECT 1 FROM pro_subscriptions
				WHERE user_id = $1 AND razorpay_order_id = $2
				  AND status IN ('active', 'past_due') AND plan_tier IN ('monthly', 'yearly')
			)
		`, claims.UserID, input.OrderID).Scan(&upgradeMatches)
		if checkErr == nil && upgradeMatches {
			writeJSON(w, http.StatusAccepted, map[string]string{"status": "upgrading", "message": "lifetime upgrade confirmation is being finalized"})
			return
		}
	}
	query := "UPDATE pro_subscriptions SET status = 'authenticated', razorpay_payment_id = $1, updated_at = now() WHERE user_id = $2 AND " + column + " = $3 AND status = 'created'"
	tag, err := s.pool.Exec(r.Context(), query, input.PaymentID, claims.UserID, id)
	if err != nil {
		serverError(w, "verify checkout", err)
		return
	}
	if tag.RowsAffected() != 1 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "checkout not found or already processed"})
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"status": "authenticated", "message": "payment confirmation is being finalized"})
}

type cancelRequest struct {
	SubscriptionID string `json:"subscription_id"`
}

// Cancel handles POST /v1/billing/cancel and schedules recurring cancellation at period end.
func (s *Service) Cancel(w http.ResponseWriter, r *http.Request) {
	claims := auth.ClaimsFromContext(r)
	if claims == nil || claims.UserID == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	if s.pool == nil || s.payments == nil || !s.payments.IsConfigured() {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "billing unavailable"})
		return
	}
	var input cancelRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	var dbSubscriptionID string
	var currentStatus string
	err := s.pool.QueryRow(r.Context(), `SELECT COALESCE(razorpay_subscription_id, ''), status FROM pro_subscriptions WHERE user_id = $1`, claims.UserID).Scan(&dbSubscriptionID, &currentStatus)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && (dbSubscriptionID == "" || dbSubscriptionID != strings.TrimSpace(input.SubscriptionID)) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "subscription not found"})
		return
	}
	if err != nil {
		serverError(w, "load subscription", err)
		return
	}
	if currentStatus != "active" {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "subscription is not active"})
		return
	}
	if _, err := s.payments.CancelSubscription(r.Context(), dbSubscriptionID, true); err != nil {
		slog.Error("cancel Razorpay subscription", "err", err)
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "could not schedule cancellation"})
		return
	}
	_, err = s.pool.Exec(r.Context(), `
		INSERT INTO subscription_transitions (user_id, pro_subscription_id, from_state, to_state, trigger_source, metadata)
		SELECT user_id, id, status, 'cancel_scheduled', 'user_request', '{"cancel_at_cycle_end":true}'::jsonb
		FROM pro_subscriptions WHERE user_id = $1
	`, claims.UserID)
	if err != nil {
		serverError(w, "record cancellation", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "active", "cancel_at_cycle_end": true})
}

func (s *Service) findDiscount(r *http.Request, code, currency string) (*discount, error) {
	if s.pool == nil {
		return nil, errors.New("database unavailable")
	}
	var d discount
	var percent, amount *int
	err := s.pool.QueryRow(r.Context(), `
		SELECT id::text, code, discount_type, percent_off, amount_minor, COALESCE(currency, ''), COALESCE(razorpay_offer_id, '')
		FROM discounts WHERE lower(code) = lower($1) AND is_active
		AND (expires_at IS NULL OR expires_at > now())
		AND (max_redemptions IS NULL OR redemptions_count < max_redemptions)
		AND (currency IS NULL OR currency = $2)
	`, strings.TrimSpace(code), strings.ToUpper(strings.TrimSpace(currency))).Scan(&d.ID, &d.Code, &d.Type, &percent, &amount, &d.Currency, &d.RazorpayOffer)
	if err != nil {
		return nil, err
	}
	d.PercentOff, d.AmountMinor = percent, amount
	return &d, nil
}

func checkoutNotes(userID, tier, currency string, d *discount) map[string]string {
	notes := map[string]string{"user_id": userID, "plan_tier": tier, "currency": currency}
	if d != nil {
		notes["discount_id"] = d.ID
		notes["discount_code"] = d.Code
	}
	return notes
}

func discountID(d *discount) any {
	if d == nil {
		return nil
	}
	return d.ID
}

func decodeJSON(w http.ResponseWriter, r *http.Request, target any) bool {
	defer r.Body.Close()
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxRequestBytes))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
		return false
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "request must contain one JSON object"})
		return false
	}
	return true
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error(action, "err", err)
	writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal server error"})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Error("encode billing response", "err", err)
	}
}
