package auth

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// mockVerifier is a TokenVerifier for unit tests.
type mockVerifier struct {
	claims *Claims
	err    error
}

func (m *mockVerifier) Verify(_ context.Context, _ string) (*Claims, error) {
	return m.claims, m.err
}

// mockAdminChecker implements AdminEmailChecker.
type mockAdminChecker struct {
	adminEmails map[string]struct{}
}

func (m *mockAdminChecker) IsAdminEmail(email string) bool {
	norm := strings.ToLower(strings.TrimSpace(email))
	_, ok := m.adminEmails[norm]
	return ok
}

func newAdminChecker(emails ...string) *mockAdminChecker {
	set := make(map[string]struct{})
	for _, e := range emails {
		set[strings.ToLower(strings.TrimSpace(e))] = struct{}{}
	}
	return &mockAdminChecker{adminEmails: set}
}

func TestRequireUserAllowsValidToken(t *testing.T) {
	verifier := &mockVerifier{claims: &Claims{UserID: "u1", Email: "user@drift.dev", Role: "user"}}
	mw := RequireUser(verifier)

	handler := mw(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		claims := ClaimsFromContext(r)
		if claims == nil || claims.UserID != "u1" {
			t.Errorf("expected claims with userID=u1 in context")
		}
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest(http.MethodGet, "/v1/account/summary", nil)
	req.Header.Set("Authorization", "Bearer somevalidtoken")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", w.Code)
	}
}

func TestRequireUserRejects401OnBadToken(t *testing.T) {
	verifier := &mockVerifier{err: errUnauthorized}
	mw := RequireUser(verifier)

	handler := mw(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatal("should not reach handler")
	}))

	req := httptest.NewRequest(http.MethodGet, "/v1/account/summary", nil)
	req.Header.Set("Authorization", "Bearer badtoken")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)

	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", w.Code)
	}
}

func TestRequireUserRejects401OnMissingHeader(t *testing.T) {
	verifier := &mockVerifier{claims: &Claims{UserID: "u1"}}
	mw := RequireUser(verifier)
	handler := mw(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatal("should not reach handler")
	}))

	req := httptest.NewRequest(http.MethodGet, "/v1/account/summary", nil)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)

	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", w.Code)
	}
}

func TestRequireAdminAllowsAdminEmail(t *testing.T) {
	verifier := &mockVerifier{claims: &Claims{UserID: "a1", Email: "admin@drift.dev", Role: "admin"}}
	checker := newAdminChecker("admin@drift.dev")

	handler := RequireUser(verifier)(RequireAdmin(checker)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})))

	req := httptest.NewRequest(http.MethodGet, "/v1/admin/overview", nil)
	req.Header.Set("Authorization", "Bearer admintoken")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 for admin, got %d", w.Code)
	}
}

func TestRequireAdminBlocks403ForUserRole(t *testing.T) {
	verifier := &mockVerifier{claims: &Claims{UserID: "u1", Email: "admin@drift.dev", Role: "user"}}
	checker := newAdminChecker("admin@drift.dev")

	handler := RequireUser(verifier)(RequireAdmin(checker)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		t.Fatal("should not reach admin handler")
	})))

	req := httptest.NewRequest(http.MethodGet, "/v1/admin/overview", nil)
	req.Header.Set("Authorization", "Bearer sometoken")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)

	if w.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d", w.Code)
	}
}

func TestParseClaimsSupportsClerkMetadataRoles(t *testing.T) {
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
		"sub":             "user_clerk_123",
		"public_metadata": map[string]any{"role": "admin"},
	})
	claims, err := ParseClaims(tok)
	if err != nil {
		t.Fatalf("ParseClaims error: %v", err)
	}
	if claims.UserID != "user_clerk_123" || claims.Role != "admin" || claims.Email != "" {
		t.Fatalf("unexpected parsed claims: %+v", claims)
	}

	tokMeta := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
		"sub":      "user_clerk_456",
		"metadata": map[string]any{"role": "admin"},
	})
	claimsMeta, err := ParseClaims(tokMeta)
	if err != nil || claimsMeta.Role != "admin" {
		t.Fatalf("expected metadata.role=admin, got %+v (err=%v)", claimsMeta, err)
	}
}

func TestJWKSVerifierValidatesClerkRS256Token(t *testing.T) {
	privKey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate rsa key: %v", err)
	}
	const kid = "clerk-test-kid-1"
	jwksPayload := map[string]any{
		"keys": []map[string]any{{
			"kty": "RSA",
			"alg": "RS256",
			"use": "sig",
			"kid": kid,
			"n":   base64.RawURLEncoding.EncodeToString(privKey.PublicKey.N.Bytes()),
			"e":   base64.RawURLEncoding.EncodeToString(big.NewInt(int64(privKey.PublicKey.E)).Bytes()),
		}},
	}
	jwksSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(jwksPayload)
	}))
	defer jwksSrv.Close()

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	verifier, err := NewJWKSVerifier(ctx, jwksSrv.URL, "https://example.clerk.accounts.dev", "drift-api")
	if err != nil {
		t.Fatalf("NewJWKSVerifier error: %v", err)
	}
	defer verifier.Close()

	now := time.Now()
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
		"sub": "user_2abc",
		"iss": "https://example.clerk.accounts.dev",
		"aud": "drift-api",
		"iat": now.Unix(),
		"exp": now.Add(5 * time.Minute).Unix(),
	})
	token.Header["kid"] = kid
	signed, err := token.SignedString(privKey)
	if err != nil {
		t.Fatalf("sign jwt: %v", err)
	}

	claims, err := verifier.Verify(ctx, signed)
	if err != nil {
		t.Fatalf("Verify RS256 token failed: %v", err)
	}
	if claims.UserID != "user_2abc" || claims.Role != "user" {
		t.Fatalf("unexpected verified claims: %+v", claims)
	}

	wrongIss := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
		"sub": "user_2abc",
		"iss": "https://wrong.example",
		"aud": "drift-api",
		"iat": now.Unix(),
		"exp": now.Add(5 * time.Minute).Unix(),
	})
	wrongIss.Header["kid"] = kid
	badSigned, _ := wrongIss.SignedString(privKey)
	if _, err := verifier.Verify(ctx, badSigned); err == nil {
		t.Fatalf("expected wrong issuer token to fail verification")
	}
}

func TestClerkEnricherPopulatesFromPostgresAndSyncsMissingUsers(t *testing.T) {
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set DRIFT_TEST_DATABASE_URL to run auth enrichment integration tests")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("open test db: %v", err)
	}
	defer pool.Close()

	ts := time.Now().UnixNano()
	adminID := fmt.Sprintf("user_clerk_admin_%d", ts)
	adminEmail := fmt.Sprintf("clerk-admin-%d@drift.local", ts)
	phoneUserID := fmt.Sprintf("user_clerk_phone_%d", ts)

	if _, err := pool.Exec(context.Background(), `INSERT INTO "user" (id, name, email, role) VALUES ($1, 'Clerk Admin', $2, 'admin')`, adminID, adminEmail); err != nil {
		t.Fatalf("insert admin user: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM subscription_transitions WHERE user_id IN ($1,$2)`, adminID, phoneUserID)
		_, _ = pool.Exec(ctx, `DELETE FROM trial_users WHERE user_id IN ($1,$2)`, adminID, phoneUserID)
		_, _ = pool.Exec(ctx, `DELETE FROM "user" WHERE id IN ($1,$2)`, adminID, phoneUserID)
	})

	clerkAPI := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer sk_test_mock" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if r.URL.Path == "/v1/users/"+phoneUserID {
			_ = json.NewEncoder(w).Encode(map[string]any{
				"id":                      phoneUserID,
				"first_name":              "Phone",
				"last_name":               "User",
				"username":                fmt.Sprintf("phone_%d", ts),
				"primary_phone_number_id": "pn_1",
				"phone_numbers":           []map[string]any{{"id": "pn_1", "phone_number": "+919999999999"}},
				"email_addresses":         []any{},
			})
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer clerkAPI.Close()

	enricher := NewClerkEnricher(pool, "sk_test_mock").WithAPIBaseURL(clerkAPI.URL)
	checker := newAdminChecker(adminEmail)

	// 1. Sub-only JWT for existing DB admin passes RequireAdmin after enrichment.
	adminHandler := RequireUserWithEnricher(&mockVerifier{claims: &Claims{UserID: adminID, Role: "user"}}, enricher)(
		RequireAdmin(checker)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			c := ClaimsFromContext(r)
			if c.Email != adminEmail || c.Role != "admin" {
				t.Fatalf("expected enriched admin claims, got %+v", c)
			}
			w.WriteHeader(http.StatusOK)
		})),
	)
	req := httptest.NewRequest(http.MethodGet, "/v1/admin/overview", nil)
	req.Header.Set("Authorization", "Bearer tok")
	rec := httptest.NewRecorder()
	adminHandler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for enriched Clerk admin, got %d", rec.Code)
	}

	// 2. Missing phone-only Clerk user is synced with NULL email + 14-day web trial, and blocked from /v1/admin.
	phoneHandler := RequireUserWithEnricher(&mockVerifier{claims: &Claims{UserID: phoneUserID, Role: "user"}}, enricher)(
		RequireAdmin(checker)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			t.Fatal("phone user must not pass RequireAdmin")
		})),
	)
	req2 := httptest.NewRequest(http.MethodGet, "/v1/admin/overview", nil)
	req2.Header.Set("Authorization", "Bearer tok")
	rec2 := httptest.NewRecorder()
	phoneHandler.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-admin phone user, got %d", rec2.Code)
	}

	var storedEmail *string
	var storedPhone *string
	if err := pool.QueryRow(context.Background(), `SELECT email, phone FROM "user" WHERE id=$1`, phoneUserID).Scan(&storedEmail, &storedPhone); err != nil {
		t.Fatalf("query synced phone user: %v", err)
	}
	if storedEmail != nil || storedPhone == nil || *storedPhone != "+919999999999" {
		t.Fatalf("expected NULL email and +919999999999 phone, got email=%v phone=%v", storedEmail, storedPhone)
	}
	var trialCount int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM trial_users WHERE user_id=$1 AND source='web' AND status='active'`, phoneUserID).Scan(&trialCount); err != nil || trialCount != 1 {
		t.Fatalf("expected initial 14-day web trial created for synced Clerk user, got %d (err=%v)", trialCount, err)
	}
}

func TestRequireAdminBlocks403ForEmailNotInAllowlist(t *testing.T) {
	verifier := &mockVerifier{claims: &Claims{UserID: "u2", Email: "regular@drift.dev", Role: "admin"}}
	checker := newAdminChecker("admin@drift.dev")

	handler := RequireUser(verifier)(RequireAdmin(checker)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		t.Fatal("should not reach admin handler")
	})))

	req := httptest.NewRequest(http.MethodGet, "/v1/admin/overview", nil)
	req.Header.Set("Authorization", "Bearer sometoken")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)

	if w.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d", w.Code)
	}
}
