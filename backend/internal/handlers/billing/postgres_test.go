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
