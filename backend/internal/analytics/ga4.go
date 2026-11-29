package analytics

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const defaultGA4Endpoint = "https://www.google-analytics.com/mp/collect"

// PurchaseEvent represents a verified server-side GA4 purchase payload.
type PurchaseEvent struct {
	ClientID      string
	UserID        string
	TransactionID string
	PlanTier      string
	Currency      string
	ValueMajor    float64
	Coupon        string
}

// Client sends server-side GA4 Measurement Protocol events.
type Client struct {
	measurementID string
	apiSecret     string
	endpoint      string
	httpClient    *http.Client
}

// NewClient creates a GA4 Measurement Protocol client. When measurementID or apiSecret
// is empty, SendPurchase becomes a safe no-op.
func NewClient(measurementID, apiSecret string) *Client {
	return &Client{
		measurementID: strings.TrimSpace(measurementID),
		apiSecret:     strings.TrimSpace(apiSecret),
		endpoint:      defaultGA4Endpoint,
		httpClient:    &http.Client{Timeout: 5 * time.Second},
	}
}

// WithEndpoint overrides the GA4 Measurement Protocol endpoint (useful in tests).
func (c *Client) WithEndpoint(endpoint string) *Client {
	c.endpoint = strings.TrimRight(strings.TrimSpace(endpoint), "/")
	return c
}

// Enabled reports whether both measurement ID and API secret are configured.
func (c *Client) Enabled() bool {
	return c != nil && c.measurementID != "" && c.apiSecret != ""
}

// SendPurchase posts a GA4 Measurement Protocol purchase event synchronously.
func (c *Client) SendPurchase(ctx context.Context, evt PurchaseEvent) error {
	if !c.Enabled() {
		return nil
	}
	clientID := strings.TrimSpace(evt.ClientID)
	if clientID == "" {
		clientID = strings.TrimSpace(evt.UserID)
	}
	if clientID == "" {
		clientID = "drift-server"
	}

	params := map[string]any{
		"transaction_id": evt.TransactionID,
		"value":          evt.ValueMajor,
		"currency":       strings.ToUpper(evt.Currency),
		"items": []map[string]any{
			{
				"item_id":   "drift_pro_" + evt.PlanTier,
				"item_name": "Drift Pro " + evt.PlanTier,
				"price":     evt.ValueMajor,
				"quantity":  1,
			},
		},
	}
	if strings.TrimSpace(evt.Coupon) != "" {
		params["coupon"] = strings.TrimSpace(evt.Coupon)
	}

	payload := map[string]any{
		"client_id": clientID,
		"user_id":   evt.UserID,
		"events": []map[string]any{
			{
				"name":   "purchase",
				"params": params,
			},
		},
	}

	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal ga4 payload: %w", err)
	}

	target := fmt.Sprintf("%s?measurement_id=%s&api_secret=%s",
		c.endpoint,
		url.QueryEscape(c.measurementID),
		url.QueryEscape(c.apiSecret),
	)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, target, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("build ga4 request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("send ga4 request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("ga4 returned unexpected status %d", resp.StatusCode)
	}
	return nil
}

// SendPurchaseAsync fires SendPurchase in a detached bounded goroutine so webhook latency is unaffected.
func (c *Client) SendPurchaseAsync(evt PurchaseEvent) {
	if !c.Enabled() {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = c.SendPurchase(ctx, evt)
	}()
}
