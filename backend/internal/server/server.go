package server

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"drift-backend/internal/auth"
	"drift-backend/internal/config"
	"drift-backend/internal/github"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxEventBodyBytes = 64 << 10

// Server owns the dependencies used by the Drift HTTP API.
type Server struct {
	config   *config.Config
	pool     *pgxpool.Pool
	verifier auth.TokenVerifier
	releases *github.Client
}

// New constructs the API server. Dependencies are injected for focused HTTP tests.
func New(cfg *config.Config, pool *pgxpool.Pool, verifier auth.TokenVerifier, releases *github.Client) *Server {
	return &Server{config: cfg, pool: pool, verifier: verifier, releases: releases}
}

// Handler returns the configured HTTP router.
func (s *Server) Handler() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))
	r.Use(s.cors)

	r.Get("/v1/health", s.health)
	r.Get("/v1/releases/latest", s.latestRelease)
	r.Post("/v1/events/track", s.trackEvent)

	// Admin routes are protected even while individual admin handlers are being built.
	r.Route("/v1/admin", func(admin chi.Router) {
		admin.Use(auth.RequireUser(s.verifier))
		admin.Use(auth.RequireAdmin(s.config))
		admin.Handle("/*", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "admin endpoint not implemented"})
		}))
	})
	return r
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	ready := s.pool != nil && s.pool.Ping(r.Context()) == nil
	status := http.StatusOK
	if !ready {
		status = http.StatusServiceUnavailable
	}
	writeJSON(w, status, map[string]any{"ok": ready, "postgres": ready, "time": time.Now().UTC()})
}

func (s *Server) latestRelease(w http.ResponseWriter, r *http.Request) {
	if s.releases == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "release service unavailable"})
		return
	}
	release, err := s.releases.Latest(r.Context())
	if err != nil {
		slog.Warn("fetch latest release", "err", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "latest release unavailable"})
		return
	}
	writeJSON(w, http.StatusOK, release)
}

type trackEventRequest struct {
	EventName  string         `json:"event_name"`
	SessionKey string         `json:"session_key"`
	Metadata   map[string]any `json:"metadata"`
}

var allowedEvents = map[string]struct{}{
	"download_trial_dmg":  {},
	"pricing_viewed":      {},
	"chapter_viewed":      {},
	"page_view":           {},
	"scroll_chapter_view": {},
	"sign_up":             {},
	"apply_discount":      {},
	"begin_checkout":      {},
	"purchase":            {},
}

func (s *Server) trackEvent(w http.ResponseWriter, r *http.Request) {
	body := http.MaxBytesReader(w, r.Body, maxEventBodyBytes)
	defer body.Close()
	var input trackEventRequest
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid event payload"})
		return
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "request must contain one JSON object"})
		return
	}
	input.EventName = strings.TrimSpace(input.EventName)
	if _, ok := allowedEvents[input.EventName]; !ok {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "unsupported event_name"})
		return
	}
	if input.Metadata == nil {
		input.Metadata = map[string]any{}
	}
	if s.pool == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "database unavailable"})
		return
	}
	_, err := s.pool.Exec(r.Context(), `
		INSERT INTO analytics_events (event_name, session_key, metadata)
		VALUES ($1, NULLIF($2, ''), $3)
	`, input.EventName, strings.TrimSpace(input.SessionKey), input.Metadata)
	if err != nil {
		slog.Error("record analytics event", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not record event"})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := strings.TrimSpace(r.Header.Get("Origin"))
		if origin != "" && contains(s.config.AllowedOrigins, origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Razorpay-Signature")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func contains(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Error("encode HTTP response", "err", err)
	}
}
