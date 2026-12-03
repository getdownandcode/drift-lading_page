package server

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"drift-backend/internal/analytics"
	"drift-backend/internal/auth"
	"drift-backend/internal/config"
	"drift-backend/internal/github"
	"drift-backend/internal/handlers/admin"
	"drift-backend/internal/handlers/billing"
	"drift-backend/internal/handlers/identity"
	"drift-backend/internal/razorpay"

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
	enricher auth.ClaimsEnricher
	releases *github.Client
	identity *identity.Handler
	billing  *billing.Service
	admin    *admin.Handler
}

// New constructs the API server. Dependencies are injected for focused HTTP tests.
func New(cfg *config.Config, pool *pgxpool.Pool, verifier auth.TokenVerifier, releases *github.Client) *Server {
	identityHandler := identity.New(pool)
	payments := razorpay.NewClient(cfg.RazorpayKeyID, cfg.RazorpayKeySecret)
	ga4 := analytics.NewClient(cfg.GAMeasurementID, cfg.GA4APISecret)
	var enricher auth.ClaimsEnricher
	if pool != nil {
		enricher = auth.NewClerkEnricher(pool, cfg.ClerkSecretKey)
	}
	return &Server{
		config: cfg, pool: pool, verifier: verifier, enricher: enricher, releases: releases,
		identity: identityHandler,
		billing:  billing.New(cfg, pool, payments, ga4),
		admin:    admin.New(pool, releases),
	}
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
	r.Post("/v1/webhooks/razorpay", s.billing.Webhook)
	r.Post("/v1/trials/register", s.identity.RegisterTrial)
	r.Post("/v1/auth/device/exchange", s.identity.ExchangeDevice)
	r.With(auth.RequireUserWithEnricher(s.verifier, s.enricher)).Post("/v1/auth/device/code", s.identity.CreateDeviceCode)
	r.With(auth.RequireDevice(s.identity)).Post("/v1/devices/sync", s.identity.SyncDevice)
	r.With(auth.RequireDevice(s.identity)).Post("/v1/devices/deactivate", s.identity.DeactivateDevice)
	r.With(auth.RequireUserWithEnricher(s.verifier, s.enricher)).Get("/v1/account/summary", s.identity.AccountSummary)
	r.With(auth.RequireUserWithEnricher(s.verifier, s.enricher)).Delete("/v1/account/devices/{deviceID}", s.identity.RevokeAccountDevice)
	r.With(s.requireUserOrDevice).Post("/v1/licenses/redeem", s.identity.RedeemLicense)
	r.With(auth.RequireUserWithEnricher(s.verifier, s.enricher)).Post("/v1/discounts/validate", s.billing.ValidateDiscount)
	r.With(auth.RequireUserWithEnricher(s.verifier, s.enricher)).Post("/v1/billing/checkout", s.billing.Checkout)
	r.With(auth.RequireUserWithEnricher(s.verifier, s.enricher)).Post("/v1/billing/verify", s.billing.Verify)
	r.With(auth.RequireUserWithEnricher(s.verifier, s.enricher)).Post("/v1/billing/cancel", s.billing.Cancel)

	// Admin routes are protected even while individual admin handlers are being built.
	r.Route("/v1/admin", func(admin chi.Router) {
		admin.Use(auth.RequireUserWithEnricher(s.verifier, s.enricher))
		admin.Use(auth.RequireAdmin(s.config))
		s.admin.Routes(admin)
		admin.Handle("/*", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			writeJSON(w, http.StatusNotImplemented, map[string]string{"error": "admin endpoint not implemented"})
		}))
	})
	return r
}

func (s *Server) requireUserOrDevice(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := strings.TrimSpace(r.Header.Get("Authorization"))
		token, ok := strings.CutPrefix(header, "Bearer ")
		if !ok || strings.TrimSpace(token) == "" {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		if strings.Count(strings.TrimSpace(token), ".") == 2 {
			auth.RequireUserWithEnricher(s.verifier, s.enricher)(next).ServeHTTP(w, r)
			return
		}
		auth.RequireDevice(s.identity)(next).ServeHTTP(w, r)
	})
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
		if cached, ok := s.loadCachedRelease(r); ok {
			writeJSON(w, http.StatusOK, cached)
			return
		}
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "release service unavailable"})
		return
	}
	release, err := s.releases.Latest(r.Context())
	if err != nil {
		if cached, ok := s.loadCachedRelease(r); ok {
			writeJSON(w, http.StatusOK, cached)
			return
		}
		slog.Warn("fetch latest release", "err", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "latest release unavailable"})
		return
	}
	if s.pool != nil {
		_, _ = s.pool.Exec(r.Context(), `
			INSERT INTO github_releases_cache(id,tag_name,version,name,body,dmg_url,dmg_size_bytes,download_count,published_at,fetched_at)
			VALUES(1,$1,$2,$3,$4,$5,$6,$7,$8,now())
			ON CONFLICT(id) DO UPDATE SET tag_name=excluded.tag_name,version=excluded.version,name=excluded.name,
			  body=excluded.body,dmg_url=excluded.dmg_url,dmg_size_bytes=excluded.dmg_size_bytes,
			  download_count=excluded.download_count,published_at=excluded.published_at,fetched_at=now()
		`, release.TagName, release.Version, release.Name, release.Body, release.DMGURL, release.DMGSizeBytes, release.DownloadCount, release.PublishedAt)
	}
	writeJSON(w, http.StatusOK, release)
}

func (s *Server) loadCachedRelease(r *http.Request) (*github.Release, bool) {
	if s.pool == nil {
		return nil, false
	}
	var rel github.Release
	err := s.pool.QueryRow(r.Context(), `
		SELECT tag_name,version,name,body,dmg_url,dmg_size_bytes,download_count,published_at,fetched_at
		FROM github_releases_cache WHERE id=1
	`).Scan(&rel.TagName, &rel.Version, &rel.Name, &rel.Body, &rel.DMGURL, &rel.DMGSizeBytes, &rel.DownloadCount, &rel.PublishedAt, &rel.FetchedAt)
	if err != nil {
		return nil, false
	}
	return &rel, true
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
