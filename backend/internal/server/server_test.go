package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"drift-backend/internal/config"
)

func testServer() *Server {
	return New(&config.Config{AllowedOrigins: []string{"https://drift.example"}}, nil, nil, nil)
}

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

func TestCorsAllowsConfiguredOrigin(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/v1/health", nil)
	request.Header.Set("Origin", "https://drift.example")
	testServer().Handler().ServeHTTP(recorder, request)
	if got := recorder.Header().Get("Access-Control-Allow-Origin"); got != "https://drift.example" {
		t.Fatalf("expected configured CORS origin, got %q", got)
	}
}
