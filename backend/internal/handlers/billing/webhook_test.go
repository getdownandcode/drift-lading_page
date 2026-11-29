package billing

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"drift-backend/internal/config"
	"drift-backend/internal/razorpay"
)

func sign(raw []byte, secret string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write(raw)
	return hex.EncodeToString(mac.Sum(nil))
}

func TestWebhookVerifiesExactRawBody(t *testing.T) {
	secret := "development-secret"
	raw := []byte("{ \"event\": \"payment.captured\" }")
	service := New(&config.Config{RazorpayWebhookSecret: secret}, nil, nil, nil)
	request := httptest.NewRequest(http.MethodPost, "/v1/webhooks/razorpay", strings.NewReader(string(raw)))
	request.Header.Set("X-Razorpay-Signature", sign(raw, secret))
	recorder := httptest.NewRecorder()
	service.Webhook(recorder, request)
	if recorder.Code != http.StatusServiceUnavailable {
		t.Fatalf("valid raw-body signature should pass verification then report missing DB, got %d", recorder.Code)
	}
}

func TestWebhookRejectsSignatureForNormalizedBody(t *testing.T) {
	secret := "development-secret"
	raw := []byte("{ \"event\": \"payment.captured\" }")
	normalized := []byte(`{"event":"payment.captured"}`)
	service := New(&config.Config{RazorpayWebhookSecret: secret}, nil, nil, nil)
	request := httptest.NewRequest(http.MethodPost, "/v1/webhooks/razorpay", strings.NewReader(string(raw)))
	request.Header.Set("X-Razorpay-Signature", sign(normalized, secret))
	recorder := httptest.NewRecorder()
	service.Webhook(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("expected normalized-body signature to fail, got %d", recorder.Code)
	}
}

func TestWebhookRejectsMissingSignature(t *testing.T) {
	service := New(&config.Config{RazorpayWebhookSecret: "secret"}, nil, nil, nil)
	request := httptest.NewRequest(http.MethodPost, "/v1/webhooks/razorpay", strings.NewReader(`{"event":"payment.captured"}`))
	recorder := httptest.NewRecorder()
	service.Webhook(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", recorder.Code)
	}
}

func TestPaidEventAllowlist(t *testing.T) {
	for _, name := range []string{"payment.captured", "subscription.charged", "order.paid"} {
		if !paidEvent(name) {
			t.Errorf("expected %q to be treated as paid", name)
		}
	}
	if paidEvent("payment.authorized") {
		t.Fatal("authorization alone must not activate a subscription")
	}
}

func TestWebhookExtractsOrderAndSubscriptionReferences(t *testing.T) {
	var event razorpay.WebhookEvent
	if err := json.Unmarshal([]byte(`{"event":"subscription.charged","payload":{"subscription":{"entity":{"id":"sub_123","current_start":1800000000}},"payment":{"entity":{"id":"pay_123","order_id":"order_456"}}}}`), &event); err != nil {
		t.Fatal(err)
	}
	info := webhookInfo(event)
	if info.subscriptionID != "sub_123" || info.orderID != "order_456" || info.paymentID != "pay_123" {
		t.Fatalf("unexpected webhook identifiers: %+v", info)
	}
	if info.currentStart == nil {
		t.Fatal("expected current period timestamp")
	}
}
