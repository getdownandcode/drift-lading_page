package razorpay

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func signHex(payload, secret string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(payload))
	return hex.EncodeToString(mac.Sum(nil))
}

func TestVerifyWebhookSignatureConstantTime(t *testing.T) {
	raw := []byte(`{"event":"subscription.charged","payload":{"subscription":{"entity":{"id":"sub_123"}}}}`)
	secret := "whsec_test_secret"
	valid := signHex(string(raw), secret)

	if !VerifyWebhookSignature(raw, valid, secret) {
		t.Fatalf("expected valid webhook signature to verify")
	}
	if VerifyWebhookSignature([]byte(`{"event":"tampered"}`), valid, secret) {
		t.Fatalf("expected modified raw body to fail verification")
	}
	if VerifyWebhookSignature(raw, "deadbeef", secret) {
		t.Fatalf("expected malformed/short signature to fail")
	}
	if VerifyWebhookSignature(raw, valid, "") {
		t.Fatalf("expected empty webhook secret to fail closed")
	}
}

func TestVerifyCheckoutSignatures(t *testing.T) {
	secret := "rzp_secret_123"
	orderSig := signHex("order_111|pay_222", secret)
	if !VerifyOrderPaymentSignature("order_111", "pay_222", orderSig, secret) {
		t.Fatalf("expected valid order signature")
	}
	if VerifyOrderPaymentSignature("order_111", "pay_999", orderSig, secret) {
		t.Fatalf("expected mismatched payment_id to fail")
	}

	subSig := signHex("pay_222|sub_333", secret)
	if !VerifySubscriptionPaymentSignature("pay_222", "sub_333", subSig, secret) {
		t.Fatalf("expected valid subscription signature")
	}
}

func TestPricingAndDiscounts(t *testing.T) {
	soloUSD, err := BaseAmountMinor(TierSoloPro, CurrencyUSD)
	if err != nil || soloUSD != 1499 {
		t.Fatalf("expected solo_pro USD 1499, got %d (err=%v)", soloUSD, err)
	}
	founderINR, err := BaseAmountMinor(TierFoundersPack, CurrencyINR)
	if err != nil || founderINR != 169900 {
		t.Fatalf("expected founders_pack INR 169900, got %d (err=%v)", founderINR, err)
	}
	if !IsOneTimeTier(TierSoloPro) || !IsOneTimeTier(TierFoundersPack) || !IsOneTimeTier(TierLifetime) || IsOneTimeTier(TierMonthly) {
		t.Fatalf("unexpected IsOneTimeTier results")
	}
	if addons := DefaultAddonsForTier(TierFoundersPack); len(addons) != 1 || addons[0] != "founders_skins" {
		t.Fatalf("expected founders_skins addon, got %v", addons)
	}
	amt, err := BaseAmountMinor(TierYearly, CurrencyINR)
	if err != nil || amt != 149900 {
		t.Fatalf("expected 149900, got %d (err=%v)", amt, err)
	}

	p20 := 20
	saved, final, err := ComputeDiscount(4900, "percent", &p20, nil)
	if err != nil {
		t.Fatalf("ComputeDiscount percent error: %v", err)
	}
	if saved != 980 || final != 3920 {
		t.Fatalf("expected saved=980 final=3920, got saved=%d final=%d", saved, final)
	}

	fixed := 10000
	saved, final, err = ComputeDiscount(4900, "fixed", nil, &fixed)
	if err != nil {
		t.Fatalf("ComputeDiscount fixed error: %v", err)
	}
	if saved != 4900 || final != 0 {
		t.Fatalf("expected clamped saved=4900 final=0, got saved=%d final=%d", saved, final)
	}
}

func TestClientCreateOrderAndSubscription(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, pass, ok := r.BasicAuth()
		if !ok || user != "rzp_key" || pass != "rzp_sec" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/orders":
			_ = json.NewEncoder(w).Encode(OrderResponse{ID: "order_test_1", Amount: 4900, Currency: "USD", Status: "created"})
		case "/subscriptions":
			_ = json.NewEncoder(w).Encode(SubscriptionResponse{ID: "sub_test_1", PlanID: "plan_123", Status: "created"})
		case "/subscriptions/sub_test_1/cancel":
			_ = json.NewEncoder(w).Encode(SubscriptionResponse{ID: "sub_test_1", Status: "cancelled"})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	client := NewClient("rzp_key", "rzp_sec").WithBaseURL(srv.URL)
	order, err := client.CreateOrder(context.Background(), CreateOrderRequest{Amount: 4900, Currency: "USD", Receipt: "rcpt_1"})
	if err != nil || order.ID != "order_test_1" {
		t.Fatalf("CreateOrder failed: %v (%+v)", err, order)
	}

	sub, err := client.CreateSubscription(context.Background(), CreateSubscriptionRequest{PlanID: "plan_123"})
	if err != nil || sub.ID != "sub_test_1" {
		t.Fatalf("CreateSubscription failed: %v (%+v)", err, sub)
	}

	cancelled, err := client.CancelSubscription(context.Background(), "sub_test_1", true)
	if err != nil || cancelled.Status != "cancelled" {
		t.Fatalf("CancelSubscription failed: %v (%+v)", err, cancelled)
	}
}
