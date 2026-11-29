package analytics

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSendPurchasePostsMeasurementProtocolPayload(t *testing.T) {
	var gotQuery string
	var gotBody map[string]any

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotQuery = r.URL.RawQuery
		if err := json.NewDecoder(r.Body).Decode(&gotBody); err != nil {
			t.Fatalf("decode body: %v", err)
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer srv.Close()

	client := NewClient("G-TEST123", "secret_abc").WithEndpoint(srv.URL)
	err := client.SendPurchase(context.Background(), PurchaseEvent{
		UserID:        "user_1",
		TransactionID: "pay_123",
		PlanTier:      "yearly",
		Currency:      "USD",
		ValueMajor:    24.0,
		Coupon:        "LAUNCH20",
	})
	if err != nil {
		t.Fatalf("SendPurchase error: %v", err)
	}

	if gotQuery != "measurement_id=G-TEST123&api_secret=secret_abc" {
		t.Fatalf("unexpected query: %q", gotQuery)
	}
	if gotBody["user_id"] != "user_1" {
		t.Fatalf("unexpected user_id: %v", gotBody["user_id"])
	}
	events, ok := gotBody["events"].([]any)
	if !ok || len(events) != 1 {
		t.Fatalf("expected 1 event, got %v", gotBody["events"])
	}
	ev := events[0].(map[string]any)
	if ev["name"] != "purchase" {
		t.Fatalf("expected purchase event, got %v", ev["name"])
	}
}

func TestSendPurchaseDisabledIsNoop(t *testing.T) {
	client := NewClient("", "")
	if err := client.SendPurchase(context.Background(), PurchaseEvent{TransactionID: "x"}); err != nil {
		t.Fatalf("expected no-op nil error, got %v", err)
	}
}
