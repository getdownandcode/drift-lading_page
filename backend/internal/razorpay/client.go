package razorpay

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const defaultBaseURL = "https://api.razorpay.com/v1"

// Client talks to Razorpay's Orders and Subscriptions REST APIs.
type Client struct {
	keyID      string
	keySecret  string
	baseURL    string
	httpClient *http.Client
}

// NewClient constructs a Razorpay API client. Empty credentials are allowed so
// callers can check IsConfigured() and degrade gracefully.
func NewClient(keyID, keySecret string) *Client {
	return &Client{
		keyID:      strings.TrimSpace(keyID),
		keySecret:  strings.TrimSpace(keySecret),
		baseURL:    defaultBaseURL,
		httpClient: &http.Client{Timeout: 10 * time.Second},
	}
}

// WithBaseURL overrides the Razorpay API base URL (used in unit tests).
func (c *Client) WithBaseURL(baseURL string) *Client {
	c.baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	return c
}

// IsConfigured reports whether both keyID and keySecret are present.
func (c *Client) IsConfigured() bool {
	return c != nil && c.keyID != "" && c.keySecret != ""
}

// CreateSubscriptionRequest creates a Razorpay subscription.
type CreateSubscriptionRequest struct {
	PlanID         string            `json:"plan_id"`
	TotalCount     int               `json:"total_count"`
	CustomerNotify int               `json:"customer_notify"`
	OfferID        string            `json:"offer_id,omitempty"`
	Notes          map[string]string `json:"notes,omitempty"`
}

// SubscriptionResponse represents key fields from Razorpay Subscription API.
type SubscriptionResponse struct {
	ID           string            `json:"id"`
	PlanID       string            `json:"plan_id"`
	CustomerID   string            `json:"customer_id"`
	Status       string            `json:"status"`
	CurrentStart int64             `json:"current_start"`
	CurrentEnd   int64             `json:"current_end"`
	OfferID      string            `json:"offer_id"`
	ShortURL     string            `json:"short_url"`
	Notes        map[string]string `json:"notes"`
}

// CreateOrderRequest creates a Razorpay one-time order.
type CreateOrderRequest struct {
	Amount   int               `json:"amount"`
	Currency string            `json:"currency"`
	Receipt  string            `json:"receipt"`
	Notes    map[string]string `json:"notes,omitempty"`
}

// OrderResponse represents key fields from Razorpay Order API.
type OrderResponse struct {
	ID       string            `json:"id"`
	Amount   int               `json:"amount"`
	Currency string            `json:"currency"`
	Receipt  string            `json:"receipt"`
	Status   string            `json:"status"`
	Notes    map[string]string `json:"notes"`
}

// CreateSubscription calls POST /v1/subscriptions.
func (c *Client) CreateSubscription(ctx context.Context, req CreateSubscriptionRequest) (*SubscriptionResponse, error) {
	if !c.IsConfigured() {
		return nil, fmt.Errorf("razorpay is not configured")
	}
	if req.TotalCount <= 0 {
		req.TotalCount = 120
	}
	var out SubscriptionResponse
	if err := c.doJSON(ctx, http.MethodPost, "/subscriptions", req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// CreateOrder calls POST /v1/orders.
func (c *Client) CreateOrder(ctx context.Context, req CreateOrderRequest) (*OrderResponse, error) {
	if !c.IsConfigured() {
		return nil, fmt.Errorf("razorpay is not configured")
	}
	var out OrderResponse
	if err := c.doJSON(ctx, http.MethodPost, "/orders", req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// CancelSubscription calls POST /v1/subscriptions/{id}/cancel.
func (c *Client) CancelSubscription(ctx context.Context, subscriptionID string, cancelAtCycleEnd bool) (*SubscriptionResponse, error) {
	if !c.IsConfigured() {
		return nil, fmt.Errorf("razorpay is not configured")
	}
	flag := 0
	if cancelAtCycleEnd {
		flag = 1
	}
	payload := map[string]int{"cancel_at_cycle_end": flag}
	var out SubscriptionResponse
	if err := c.doJSON(ctx, http.MethodPost, "/subscriptions/"+strings.TrimSpace(subscriptionID)+"/cancel", payload, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) doJSON(ctx context.Context, method, path string, in any, out any) error {
	body, err := json.Marshal(in)
	if err != nil {
		return fmt.Errorf("marshal razorpay request: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("build razorpay request: %w", err)
	}
	req.SetBasicAuth(c.keyID, c.keySecret)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("razorpay request failed: %w", err)
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return fmt.Errorf("read razorpay response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("razorpay API error (%d): %s", resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}
	if out != nil {
		if err := json.Unmarshal(respBytes, out); err != nil {
			return fmt.Errorf("decode razorpay response: %w", err)
		}
	}
	return nil
}

// WebhookEvent represents Razorpay's webhook JSON envelope.
type WebhookEvent struct {
	Entity  string         `json:"entity"`
	Account string         `json:"account_id"`
	Event   string         `json:"event"`
	Payload WebhookPayload `json:"payload"`
}

// WebhookPayload contains optional subscription, order, and payment entities.
type WebhookPayload struct {
	Subscription *struct {
		Entity SubscriptionResponse `json:"entity"`
	} `json:"subscription"`
	Order *struct {
		Entity OrderResponse `json:"entity"`
	} `json:"order"`
	Payment *struct {
		Entity PaymentEntity `json:"entity"`
	} `json:"payment"`
}

// PaymentEntity models Razorpay's payment entity inside webhooks.
type PaymentEntity struct {
	ID       string            `json:"id"`
	OrderID  string            `json:"order_id"`
	Amount   int               `json:"amount"`
	Currency string            `json:"currency"`
	Status   string            `json:"status"`
	Notes    map[string]string `json:"notes"`
}
