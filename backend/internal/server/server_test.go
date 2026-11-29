package server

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

func testServer() *Server {
	return New(&config.Config{AllowedOrigins: []string{"https://drift.example"}}, nil, nil, nil)
}

type staticVerifier struct{ claims *auth.Claims }

func (v staticVerifier) Verify(context.Context, string) (*auth.Claims, error) { return v.claims, nil }

func TestHealthReportsDatabaseUnavailable(t *testing.T) {
	recorder := httptest.NewRecorder()
	testServer().Handler().ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/v1/health", nil))
	if recorder.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected status 503, got %d", recorder.Code)
	}
	if !strings.Contains(recorder.Body.String(), `"postgres":false`) {
		t.Fatalf("expected postgres=false response, got %s", recorder.Body.String())
	}
}

func TestTrackEventRejectsUnsupportedEvent(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/v1/events/track", strings.NewReader(`{"event_name":"arbitrary"}`))
	testServer().Handler().ServeHTTP(recorder, request)
	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("expected status 400, got %d", recorder.Code)
	}
}

func TestTrackEventRejectsTrailingJSON(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/v1/events/track", strings.NewReader(`{"event_name":"chapter_viewed"} {}`))
	testServer().Handler().ServeHTTP(recorder, request)
	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("expected status 400, got %d", recorder.Code)
	}
}

func TestTrackEventRejectsUnknownFields(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/v1/events/track", strings.NewReader(`{"event_name":"chapter_viewed","email":"private@example.com"}`))
	testServer().Handler().ServeHTTP(recorder, request)
	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("expected status 400, got %d", recorder.Code)
	}
}

func TestAdminRoutesRequireAuthentication(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/v1/admin/overview", nil)
	testServer().Handler().ServeHTTP(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("expected status 401, got %d", recorder.Code)
	}
}

func TestAdminRoutesRequireAdminRoleAndAllowlistedEmail(t *testing.T) {
	tests := []struct {
		name   string
		claims *auth.Claims
	}{
		{name: "user role", claims: &auth.Claims{UserID: "u1", Email: "admin@example.test", Role: "user"}},
		{name: "email not allowlisted", claims: &auth.Claims{UserID: "u2", Email: "other@example.test", Role: "admin"}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			cfg := &config.Config{AdminEmails: map[string]struct{}{"admin@example.test": {}}}
			handler := New(cfg, nil, staticVerifier{claims: test.claims}, nil).Handler()
			request := httptest.NewRequest(http.MethodGet, "/v1/admin/overview", nil)
			request.Header.Set("Authorization", "Bearer test-token")
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, request)
			if recorder.Code != http.StatusForbidden {
				t.Fatalf("expected status 403, got %d", recorder.Code)
			}
		})
	}
}

func TestCorsAllowsConfiguredOrigin(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/v1/health", nil)
	request.Header.Set("Origin", "https://drift.example")
	testServer().Handler().ServeHTTP(recorder, request)
	if got := recorder.Header().Get("Access-Control-Allow-Origin"); got != "https://drift.example" {
		t.Fatalf("expected configured CORS origin, got %q", got)
	}
}

func TestHealthReportsReadyDatabase(t *testing.T) {
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("DRIFT_TEST_DATABASE_URL is not set")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("open integration database: %v", err)
	}
	defer pool.Close()

	recorder := httptest.NewRecorder()
	New(&config.Config{}, pool, nil, nil).Handler().ServeHTTP(
		recorder,
		httptest.NewRequest(http.MethodGet, "/v1/health", nil),
	)
	if recorder.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d: %s", recorder.Code, recorder.Body.String())
	}
	if !strings.Contains(recorder.Body.String(), `"postgres":true`) {
		t.Fatalf("expected postgres=true response, got %s", recorder.Body.String())
	}
}

func TestTrackEventPersistsAllowedEvent(t *testing.T) {
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("DRIFT_TEST_DATABASE_URL is not set")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("open integration database: %v", err)
	}
	defer pool.Close()

	sessionKey := fmt.Sprintf("server-test-%d", time.Now().UnixNano())
	payload := fmt.Sprintf(`{"event_name":"chapter_viewed","session_key":%q,"metadata":{"chapter":2}}`, sessionKey)
	request := httptest.NewRequest(http.MethodPost, "/v1/events/track", strings.NewReader(payload))
	recorder := httptest.NewRecorder()
	New(&config.Config{}, pool, nil, nil).Handler().ServeHTTP(recorder, request)
	if recorder.Code != http.StatusNoContent {
		t.Fatalf("expected status 204, got %d: %s", recorder.Code, recorder.Body.String())
	}
	var got string
	if err := pool.QueryRow(context.Background(), `SELECT event_name FROM analytics_events WHERE session_key=$1`, sessionKey).Scan(&got); err != nil {
		t.Fatalf("expected event to be stored: %v", err)
	}
	if got != "chapter_viewed" {
		t.Fatalf("expected chapter_viewed event, got %q", got)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM analytics_events WHERE session_key=$1`, sessionKey)
	})
}

func TestAdminGrantDoesNotOverwriteExistingPaidEntitlement(t *testing.T) {
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("DRIFT_TEST_DATABASE_URL is not set")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("open integration database: %v", err)
	}
	defer pool.Close()
	userID := fmt.Sprintf("admin-grant-test-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `INSERT INTO "user" (id,name,email) VALUES ($1,'Admin Grant Test',$2)`, userID, userID+"@example.test"); err != nil {
		t.Fatalf("insert integration user: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM subscription_transitions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM "user" WHERE id=$1`, userID)
	})
	providerID := "subscription-preserve-" + userID
	if _, err := pool.Exec(context.Background(), `INSERT INTO pro_subscriptions(user_id,plan_tier,currency,status,razorpay_subscription_id) VALUES($1,'monthly','INR','active',$2)`, userID, providerID); err != nil {
		t.Fatalf("insert existing subscription: %v", err)
	}
	claims := &auth.Claims{UserID: "admin-user", Email: "admin@example.test", Role: "admin"}
	cfg := &config.Config{AdminEmails: map[string]struct{}{"admin@example.test": {}}}
	handler := New(cfg, pool, staticVerifier{claims: claims}, nil).Handler()
	request := httptest.NewRequest(http.MethodPost, "/v1/admin/subscriptions/grant", strings.NewReader(fmt.Sprintf(`{"user_id":%q,"plan_tier":"lifetime","currency":"INR"}`, userID)))
	request.Header.Set("Authorization", "Bearer admin-token")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusConflict {
		t.Fatalf("expected status 409, got %d: %s", recorder.Code, recorder.Body.String())
	}
	var plan, status, paymentID string
	if err := pool.QueryRow(context.Background(), `SELECT plan_tier,status,COALESCE(razorpay_subscription_id,'') FROM pro_subscriptions WHERE user_id=$1`, userID).Scan(&plan, &status, &paymentID); err != nil {
		t.Fatalf("read existing subscription: %v", err)
	}
	if plan != "monthly" || status != "active" || paymentID != providerID {
		t.Fatalf("admin grant changed paid subscription: %s %s %s", plan, status, paymentID)
	}
}

func TestAdminReadViewsExecuteAgainstPostgres(t *testing.T) {
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("DRIFT_TEST_DATABASE_URL is not set")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("open integration database: %v", err)
	}
	defer pool.Close()
	cfg := &config.Config{AdminEmails: map[string]struct{}{"admin@example.test": {}}}
	claims := &auth.Claims{UserID: "admin-user", Email: "admin@example.test", Role: "admin"}
	handler := New(cfg, pool, staticVerifier{claims: claims}, nil).Handler()
	for _, route := range []string{
		"/v1/admin/overview",
		"/v1/admin/trials?q=example&status=expiring_soon",
		"/v1/admin/subscriptions",
		"/v1/admin/licenses",
		"/v1/admin/discounts",
		"/v1/admin/releases",
	} {
		t.Run(route, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, route, nil)
			request.Header.Set("Authorization", "Bearer admin-token")
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, request)
			if recorder.Code != http.StatusOK {
				t.Fatalf("expected status 200, got %d: %s", recorder.Code, recorder.Body.String())
			}
		})
	}
}
