package auth

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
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
