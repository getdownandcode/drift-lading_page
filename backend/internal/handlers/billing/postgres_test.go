package billing

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"drift-backend/internal/auth"
	"drift-backend/internal/config"
	"drift-backend/internal/razorpay"

	"github.com/jackc/pgx/v5/pgxpool"
)

type billingVerifier struct{ claims *auth.Claims }

func (v billingVerifier) Verify(context.Context, string) (*auth.Claims, error) { return v.claims, nil }

func TestWebhookAtomicallyConvertsTrialAndDeduplicatesPayment(t *testing.T) {
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set DRIFT_TEST_DATABASE_URL to run billing integration tests")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("open integration database: %v", err)
	}
	defer pool.Close()

	userID := fmt.Sprintf("billing-test-%d", time.Now().UnixNano())
	orderID := fmt.Sprintf("order-integration-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `INSERT INTO "user" (id,name,email) VALUES ($1,'Billing Test',$2)`, userID, userID+"@example.test"); err != nil {
		t.Fatalf("insert integration user: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM subscription_transitions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM trial_users WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM "user" WHERE id=$1`, userID)
	})

	var trialID string
	if err := pool.QueryRow(context.Background(), `INSERT INTO trial_users(user_id,source,status,trial_ends_at) VALUES($1,'web','active',now()+interval '14 days') RETURNING id::text`, userID).Scan(&trialID); err != nil {
		t.Fatalf("insert trial: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `INSERT INTO pro_subscriptions(user_id,plan_tier,currency,amount_minor,status,razorpay_order_id,converted_from_trial_id) VALUES($1,'lifetime','INR',349900,'created',$3,$2)`, userID, trialID, orderID); err != nil {
		t.Fatalf("insert pending subscription: %v", err)
	}

	secret := "integration-webhook-secret"
	service := New(&config.Config{RazorpayWebhookSecret: secret}, pool, nil, nil)
	raw := []byte(fmt.Sprintf(`{"event":"payment.captured","payload":{"payment":{"entity":{"id":%q,"order_id":%q}}}}`, "payment-"+userID, orderID))
	request := func() *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/v1/webhooks/razorpay", strings.NewReader(string(raw)))
		r.Header.Set("X-Razorpay-Signature", sign(raw, secret))
		recorder := httptest.NewRecorder()
		service.Webhook(recorder, r)
		return recorder
	}

	if response := request(); response.Code != http.StatusNoContent {
		t.Fatalf("expected webhook 204, got %d: %s", response.Code, response.Body.String())
	}
	var trialStatus, subscriptionStatus string
	if err := pool.QueryRow(context.Background(), `SELECT status FROM trial_users WHERE id=$1::uuid`, trialID).Scan(&trialStatus); err != nil {
		t.Fatalf("read trial state: %v", err)
	}
	if err := pool.QueryRow(context.Background(), `SELECT status FROM pro_subscriptions WHERE user_id=$1`, userID).Scan(&subscriptionStatus); err != nil {
		t.Fatalf("read subscription state: %v", err)
	}
	if trialStatus != "converted" || subscriptionStatus != "active" {
		t.Fatalf("expected separate converted trial and active Pro states, got %q / %q", trialStatus, subscriptionStatus)
	}

	if response := request(); response.Code != http.StatusNoContent {
		t.Fatalf("expected duplicate webhook 204, got %d: %s", response.Code, response.Body.String())
	}
	var transitions int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM subscription_transitions WHERE user_id=$1 AND trigger_source='razorpay_webhook'`, userID).Scan(&transitions); err != nil {
		t.Fatalf("count webhook transitions: %v", err)
	}
	if transitions != 1 {
		t.Fatalf("duplicate webhook created %d transitions; want 1", transitions)
	}
}

func TestDiscountValidationUsesActiveUnexpiredCoupon(t *testing.T) {
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set DRIFT_TEST_DATABASE_URL to run billing integration tests")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("open integration database: %v", err)
	}
	defer pool.Close()
	code := fmt.Sprintf("TEST-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `INSERT INTO discounts(code,description,discount_type,percent_off) VALUES($1,'Integration test','percent',20)`, code); err != nil {
		t.Fatalf("insert test discount: %v", err)
	}
	t.Cleanup(func() { _, _ = pool.Exec(context.Background(), `DELETE FROM discounts WHERE code=$1`, code) })

	service := New(&config.Config{}, pool, nil, nil)
	claims := &auth.Claims{UserID: "billing-test-user", Email: "billing-test@example.test", Role: "user"}
	request := httptest.NewRequest(http.MethodPost, "/v1/discounts/validate", strings.NewReader(fmt.Sprintf(`{"code":%q,"plan_tier":"monthly","currency":"INR"}`, code)))
	request.Header.Set("Authorization", "Bearer test-token")
	recorder := httptest.NewRecorder()
	auth.RequireUser(billingVerifier{claims: claims})(http.HandlerFunc(service.ValidateDiscount)).ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d: %s", recorder.Code, recorder.Body.String())
	}
	if !strings.Contains(recorder.Body.String(), `"amount_saved_minor":3980`) {
		t.Fatalf("expected 20 percent monthly INR discount, got %s", recorder.Body.String())
	}
}

type stubRazorpayClient struct {
	configured bool
	orderID    string
	cancelled  []string
}

func (s *stubRazorpayClient) IsConfigured() bool { return s.configured }
func (s *stubRazorpayClient) CreateSubscription(context.Context, razorpay.CreateSubscriptionRequest) (*razorpay.SubscriptionResponse, error) {
	return &razorpay.SubscriptionResponse{ID: "sub_stub"}, nil
}
func (s *stubRazorpayClient) CreateOrder(_ context.Context, req razorpay.CreateOrderRequest) (*razorpay.OrderResponse, error) {
	return &razorpay.OrderResponse{ID: s.orderID, Amount: req.Amount, Currency: req.Currency, Status: "created"}, nil
}
func (s *stubRazorpayClient) CancelSubscription(_ context.Context, id string, _ bool) (*razorpay.SubscriptionResponse, error) {
	s.cancelled = append(s.cancelled, id)
	return &razorpay.SubscriptionResponse{ID: id, Status: "cancelled"}, nil
}

func TestCheckoutUnconfiguredIncludesConfiguredFalse(t *testing.T) {
	service := New(&config.Config{}, nil, &stubRazorpayClient{configured: false}, nil)
	claims := &auth.Claims{UserID: "u-unconf", Email: "u@example.test", Role: "user"}
	req := httptest.NewRequest(http.MethodPost, "/v1/billing/checkout", strings.NewReader(`{"plan_tier":"lifetime","currency":"USD"}`))
	req.Header.Set("Authorization", "Bearer tok")
	rec := httptest.NewRecorder()
	auth.RequireUser(billingVerifier{claims: claims})(http.HandlerFunc(service.Checkout)).ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when database/razorpay unconfigured, got %d", rec.Code)
	}
	serviceWithDB := New(&config.Config{}, &pgxpool.Pool{}, &stubRazorpayClient{configured: false}, nil)
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/v1/billing/checkout", strings.NewReader(`{"plan_tier":"lifetime","currency":"USD"}`))
	req.Header.Set("Authorization", "Bearer tok")
	auth.RequireUser(billingVerifier{claims: claims})(http.HandlerFunc(serviceWithDB.Checkout)).ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable || !strings.Contains(rec.Body.String(), `"configured":false`) {
		t.Fatalf("expected 503 with configured:false, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestUpgradeMonthlyToLifetimeCheckoutAndWebhook(t *testing.T) {
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set DRIFT_TEST_DATABASE_URL to run billing integration tests")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("open integration database: %v", err)
	}
	defer pool.Close()

	ts := time.Now().UnixNano()
	userID := fmt.Sprintf("upgrade-test-%d", ts)
	oldSubID := fmt.Sprintf("sub-old-%d", ts)
	orderID := fmt.Sprintf("order-up-%d", ts)
	payID := fmt.Sprintf("pay-up-%d", ts)
	if _, err := pool.Exec(context.Background(), `INSERT INTO "user" (id,name,email) VALUES ($1,'Upgrade Test',$2)`, userID, userID+"@example.test"); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM subscription_transitions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM pro_subscriptions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM "user" WHERE id=$1`, userID)
	})
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO pro_subscriptions(user_id,plan_tier,currency,amount_minor,status,razorpay_subscription_id,current_period_start,current_period_end)
		VALUES($1,'monthly','USD',399,'active',$2,now(),now()+interval '30 days')
	`, userID, oldSubID); err != nil {
		t.Fatalf("insert active monthly subscription: %v", err)
	}

	payments := &stubRazorpayClient{configured: true, orderID: orderID}
	cfg := &config.Config{RazorpayKeyID: "rzp_test_123", RazorpayKeySecret: "rzp_secret_123", RazorpayWebhookSecret: "whsec_upgrade"}
	service := New(cfg, pool, payments, nil)
	claims := &auth.Claims{UserID: userID, Email: userID + "@example.test", Role: "user"}

	// 1. Checkout lifetime upgrade while keeping existing monthly active
	req := httptest.NewRequest(http.MethodPost, "/v1/billing/checkout", strings.NewReader(`{"plan_tier":"lifetime","currency":"USD"}`))
	req.Header.Set("Authorization", "Bearer tok")
	rec := httptest.NewRecorder()
	auth.RequireUser(billingVerifier{claims: claims})(http.HandlerFunc(service.Checkout)).ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated || !strings.Contains(rec.Body.String(), orderID) {
		t.Fatalf("expected 201 upgrade checkout, got %d: %s", rec.Code, rec.Body.String())
	}
	var midPlan, midStatus string
	_ = pool.QueryRow(context.Background(), `SELECT plan_tier,status FROM pro_subscriptions WHERE user_id=$1`, userID).Scan(&midPlan, &midStatus)
	if midPlan != "monthly" || midStatus != "active" {
		t.Fatalf("expected monthly active preserved before payment, got %s/%s", midPlan, midStatus)
	}

	// 2. Verify checkout signature -> 202 upgrading
	sig := sign([]byte(orderID+"|"+payID), cfg.RazorpayKeySecret)
	verifyReq := httptest.NewRequest(http.MethodPost, "/v1/billing/verify", strings.NewReader(fmt.Sprintf(`{"razorpay_order_id":%q,"razorpay_payment_id":%q,"razorpay_signature":%q}`, orderID, payID, sig)))
	verifyReq.Header.Set("Authorization", "Bearer tok")
	rec = httptest.NewRecorder()
	auth.RequireUser(billingVerifier{claims: claims})(http.HandlerFunc(service.Verify)).ServeHTTP(rec, verifyReq)
	if rec.Code != http.StatusAccepted {
		t.Fatalf("expected 202 on upgrade verify, got %d: %s", rec.Code, rec.Body.String())
	}

	// 3. Authoritative webhook -> upgrades to lifetime, clears period_end, cancels old sub
	raw := []byte(fmt.Sprintf(`{"event":"order.paid","payload":{"order":{"entity":{"id":%q,"amount":4900,"currency":"USD"}},"payment":{"entity":{"id":%q,"order_id":%q,"amount":4900,"currency":"USD"}}}}`, orderID, payID, orderID))
	whReq := httptest.NewRequest(http.MethodPost, "/v1/webhooks/razorpay", strings.NewReader(string(raw)))
	whReq.Header.Set("X-Razorpay-Signature", sign(raw, cfg.RazorpayWebhookSecret))
	rec = httptest.NewRecorder()
	service.Webhook(rec, whReq)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected 204 on upgrade webhook, got %d: %s", rec.Code, rec.Body.String())
	}

	var finalPlan, finalStatus string
	var periodEnd *time.Time
	if err := pool.QueryRow(context.Background(), `SELECT plan_tier,status,current_period_end FROM pro_subscriptions WHERE user_id=$1`, userID).Scan(&finalPlan, &finalStatus, &periodEnd); err != nil {
		t.Fatalf("read upgraded subscription: %v", err)
	}
	if finalPlan != "lifetime" || finalStatus != "active" || periodEnd != nil {
		t.Fatalf("expected active lifetime with null period_end, got %s/%s/%v", finalPlan, finalStatus, periodEnd)
	}
	if len(payments.cancelled) != 1 || payments.cancelled[0] != oldSubID {
		t.Fatalf("expected old subscription %q to be cancelled, got %v", oldSubID, payments.cancelled)
	}
}

func TestWebhookLifecycleCancelledAndHalted(t *testing.T) {
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set DRIFT_TEST_DATABASE_URL to run billing integration tests")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("open integration database: %v", err)
	}
	defer pool.Close()

	ts := time.Now().UnixNano()
	userID := fmt.Sprintf("lifecycle-test-%d", ts)
	subID := fmt.Sprintf("sub-life-%d", ts)
	if _, err := pool.Exec(context.Background(), `INSERT INTO "user" (id,name,email) VALUES ($1,'Life Test',$2)`, userID, userID+"@example.test"); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM subscription_transitions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM pro_subscriptions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM "user" WHERE id=$1`, userID)
	})
	if _, err := pool.Exec(context.Background(), `INSERT INTO pro_subscriptions(user_id,plan_tier,currency,status,razorpay_subscription_id) VALUES($1,'monthly','USD','active',$2)`, userID, subID); err != nil {
		t.Fatalf("insert subscription: %v", err)
	}

	secret := "whsec_life"
	service := New(&config.Config{RazorpayWebhookSecret: secret}, pool, nil, nil)
	send := func(ev string) {
		raw := []byte(fmt.Sprintf(`{"event":%q,"payload":{"subscription":{"entity":{"id":%q}}}}`, ev, subID))
		req := httptest.NewRequest(http.MethodPost, "/v1/webhooks/razorpay", strings.NewReader(string(raw)))
		req.Header.Set("X-Razorpay-Signature", sign(raw, secret))
		rec := httptest.NewRecorder()
		service.Webhook(rec, req)
		if rec.Code != http.StatusNoContent {
			t.Fatalf("expected 204 for %s, got %d: %s", ev, rec.Code, rec.Body.String())
		}
	}

	send("subscription.halted")
	var status string
	_ = pool.QueryRow(context.Background(), `SELECT status FROM pro_subscriptions WHERE user_id=$1`, userID).Scan(&status)
	if status != "past_due" {
		t.Fatalf("expected past_due after subscription.halted, got %q", status)
	}

	send("subscription.cancelled")
	_ = pool.QueryRow(context.Background(), `SELECT status FROM pro_subscriptions WHERE user_id=$1`, userID).Scan(&status)
	if status != "cancelled" {
		t.Fatalf("expected cancelled after subscription.cancelled, got %q", status)
	}
}

func TestCheckoutAndUpgradeSoloProToFoundersPackWithAddons(t *testing.T) {
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set DRIFT_TEST_DATABASE_URL to run billing integration tests")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("open integration database: %v", err)
	}
	defer pool.Close()

	ts := time.Now().UnixNano()
	userID := fmt.Sprintf("solo-upgrade-test-%d", ts)
	soloOrderID := fmt.Sprintf("order-solo-%d", ts)
	founderOrderID := fmt.Sprintf("order-founder-%d", ts)
	if _, err := pool.Exec(context.Background(), `INSERT INTO "user" (id,name,email) VALUES ($1,'Solo Test',$2)`, userID, userID+"@example.test"); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM subscription_transitions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM pro_subscriptions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM "user" WHERE id=$1`, userID)
	})

	payments := &stubRazorpayClient{configured: true, orderID: soloOrderID}
	cfg := &config.Config{RazorpayKeyID: "rzp_test_solo", RazorpayKeySecret: "rzp_sec_solo", RazorpayWebhookSecret: "whsec_solo"}
	service := New(cfg, pool, payments, nil)
	claims := &auth.Claims{UserID: userID, Email: userID + "@example.test", Role: "user"}

	// Recurring checkout is disabled for local Drift features.
	badReq := httptest.NewRequest(http.MethodPost, "/v1/billing/checkout", strings.NewReader(`{"plan_tier":"monthly","currency":"USD"}`))
	badReq.Header.Set("Authorization", "Bearer tok")
	badRec := httptest.NewRecorder()
	auth.RequireUser(billingVerifier{claims: claims})(http.HandlerFunc(service.Checkout)).ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 rejecting recurring monthly checkout, got %d: %s", badRec.Code, badRec.Body.String())
	}

	// Solo Pro checkout -> webhook activates solo_pro with no expiration.
	req := httptest.NewRequest(http.MethodPost, "/v1/billing/checkout", strings.NewReader(`{"plan_tier":"solo_pro","currency":"USD"}`))
	req.Header.Set("Authorization", "Bearer tok")
	rec := httptest.NewRecorder()
	auth.RequireUser(billingVerifier{claims: claims})(http.HandlerFunc(service.Checkout)).ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated || !strings.Contains(rec.Body.String(), `"amount":1499`) {
		t.Fatalf("expected 201 solo_pro USD 1499 checkout, got %d: %s", rec.Code, rec.Body.String())
	}
	soloRaw := []byte(fmt.Sprintf(`{"event":"order.paid","payload":{"order":{"entity":{"id":%q,"amount":1499,"currency":"USD"}},"payment":{"entity":{"id":%q,"order_id":%q,"amount":1499,"currency":"USD"}}}}`, soloOrderID, "pay-solo-"+userID, soloOrderID))
	soloWH := httptest.NewRequest(http.MethodPost, "/v1/webhooks/razorpay", strings.NewReader(string(soloRaw)))
	soloWH.Header.Set("X-Razorpay-Signature", sign(soloRaw, cfg.RazorpayWebhookSecret))
	rec = httptest.NewRecorder()
	service.Webhook(rec, soloWH)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected 204 on solo_pro webhook, got %d: %s", rec.Code, rec.Body.String())
	}

	// Upgrade solo_pro -> founders_pack unlocks founders_skins addon cleanly.
	payments.orderID = founderOrderID
	upReq := httptest.NewRequest(http.MethodPost, "/v1/billing/checkout", strings.NewReader(`{"plan_tier":"founders_pack","currency":"INR"}`))
	upReq.Header.Set("Authorization", "Bearer tok")
	rec = httptest.NewRecorder()
	auth.RequireUser(billingVerifier{claims: claims})(http.HandlerFunc(service.Checkout)).ServeHTTP(rec, upReq)
	if rec.Code != http.StatusCreated || !strings.Contains(rec.Body.String(), `"amount":169900`) {
		t.Fatalf("expected 201 founders_pack upgrade, got %d: %s", rec.Code, rec.Body.String())
	}
	upRaw := []byte(fmt.Sprintf(`{"event":"order.paid","payload":{"order":{"entity":{"id":%q,"amount":169900,"currency":"INR"}},"payment":{"entity":{"id":%q,"order_id":%q,"amount":169900,"currency":"INR"}}}}`, founderOrderID, "pay-founder-"+userID, founderOrderID))
	upWH := httptest.NewRequest(http.MethodPost, "/v1/webhooks/razorpay", strings.NewReader(string(upRaw)))
	upWH.Header.Set("X-Razorpay-Signature", sign(upRaw, cfg.RazorpayWebhookSecret))
	rec = httptest.NewRecorder()
	service.Webhook(rec, upWH)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected 204 on founders_pack upgrade webhook, got %d: %s", rec.Code, rec.Body.String())
	}
	var plan, status string
	var addons []string
	if err := pool.QueryRow(context.Background(), `SELECT plan_tier,status,unlocked_addons FROM pro_subscriptions WHERE user_id=$1`, userID).Scan(&plan, &status, &addons); err != nil {
		t.Fatal(err)
	}
	if plan != "founders_pack" || status != "active" || len(addons) != 1 || addons[0] != "founders_skins" {
		t.Fatalf("expected active founders_pack with founders_skins addon, got %s/%s addons=%v", plan, status, addons)
	}
}
