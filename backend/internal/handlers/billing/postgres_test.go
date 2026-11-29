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

	"drift-backend/internal/config"

	"github.com/jackc/pgx/v5/pgxpool"
)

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
	if _, err := pool.Exec(context.Background(), `INSERT INTO "user" (id,name,email) VALUES ($1,'Billing Test',$2)`, userID, userID+"@example.test"); err != nil {
		t.Fatalf("insert integration user: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM subscription_transitions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM "user" WHERE id=$1`, userID)
	})

	var trialID string
	if err := pool.QueryRow(context.Background(), `INSERT INTO trial_users(user_id,source,status,trial_ends_at) VALUES($1,'web','active',now()+interval '14 days') RETURNING id::text`, userID).Scan(&trialID); err != nil {
		t.Fatalf("insert trial: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `INSERT INTO pro_subscriptions(user_id,plan_tier,currency,amount_minor,status,razorpay_order_id,converted_from_trial_id) VALUES($1,'lifetime','INR',349900,'created','order_integration',$2)`, userID, trialID); err != nil {
		t.Fatalf("insert pending subscription: %v", err)
	}

	secret := "integration-webhook-secret"
	service := New(&config.Config{RazorpayWebhookSecret: secret}, pool, nil, nil)
	raw := []byte(`{"event":"payment.captured","payload":{"payment":{"entity":{"id":"payment_integration","order_id":"order_integration"}}}}`)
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
