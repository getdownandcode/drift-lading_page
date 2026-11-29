package billing

import (
	"context"

	"drift-backend/internal/analytics"
	"drift-backend/internal/config"
	"drift-backend/internal/razorpay"

	"github.com/jackc/pgx/v5/pgxpool"
)

// RazorpayClient is the subset of the Razorpay client used by billing handlers.
type RazorpayClient interface {
	IsConfigured() bool
	CreateSubscription(ctx context.Context, req razorpay.CreateSubscriptionRequest) (*razorpay.SubscriptionResponse, error)
	CreateOrder(ctx context.Context, req razorpay.CreateOrderRequest) (*razorpay.OrderResponse, error)
	CancelSubscription(ctx context.Context, id string, cancelAtCycleEnd bool) (*razorpay.SubscriptionResponse, error)
}

// Service implements customer billing HTTP handlers.
type Service struct {
	config   *config.Config
	pool     *pgxpool.Pool
	payments RazorpayClient
	ga4      *analytics.Client
}

// New constructs billing handlers from shared application dependencies.
func New(cfg *config.Config, pool *pgxpool.Pool, payments RazorpayClient, ga4 *analytics.Client) *Service {
	return &Service{config: cfg, pool: pool, payments: payments, ga4: ga4}
}
