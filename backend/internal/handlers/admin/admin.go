package admin

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"

	"drift-backend/internal/github"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Handler serves the admin API. The parent router must wrap Routes with
// auth.RequireUser and auth.RequireAdmin; this package intentionally does not
// implement a second, divergent authorization policy.
type Handler struct {
	pool     *pgxpool.Pool
	releases *github.Client
}

// New constructs database-backed admin handlers.
func New(pool *pgxpool.Pool, releases *github.Client) *Handler {
	return &Handler{pool: pool, releases: releases}
}

// Routes registers all admin endpoints on a router already protected by the
// Better Auth role and ADMIN_EMAILS allowlist middleware.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/overview", h.overview)
	r.Get("/trials", h.listTrials)
	r.Post("/trials/{id}/convert", h.convertTrial)
	r.Post("/trials/{id}/extend", h.extendTrial)
	r.Get("/subscriptions", h.listSubscriptions)
	r.Post("/subscriptions/grant", h.grantSubscription)
	r.Post("/subscriptions/{id}/revoke", h.revokeSubscription)
	r.Get("/licenses", h.listLicenses)
	r.Post("/licenses", h.createLicenses)
	r.Patch("/licenses/{id}", h.toggleLicense)
	r.Get("/discounts", h.listDiscounts)
	r.Post("/discounts", h.createDiscount)
	r.Patch("/discounts/{id}", h.toggleDiscount)
	r.Get("/releases", h.listReleases)
	r.Post("/releases/refresh", h.refreshRelease)
}

func parseLimit(r *http.Request) int {
	limit, err := strconv.Atoi(r.URL.Query().Get("limit"))
	if err != nil || limit < 1 {
		return 50
	}
	if limit > 100 {
		return 100
	}
	return limit
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func decodeJSON(w http.ResponseWriter, r *http.Request, target any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	defer r.Body.Close()
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return false
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "request must contain one JSON object"})
		return false
	}
	return true
}

func pathID(r *http.Request) string { return strings.TrimSpace(chi.URLParam(r, "id")) }

func isAllowedPlanTier(tier string) bool {
	switch tier {
	case "solo_pro", "founders_pack", "lifetime", "admin_grant", "monthly", "yearly":
		return true
	default:
		return false
	}
}

func isOneTimePlanTier(tier string) bool {
	return tier == "solo_pro" || tier == "founders_pack" || tier == "lifetime"
}

func defaultAddons(tier string) []string {
	if tier == "founders_pack" {
		return []string{"founders_skins"}
	}
	return []string{}
}

func generateKeyCode() (string, error) {
	bytes := make([]byte, 12)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	encoded := strings.ToUpper(hex.EncodeToString(bytes))
	return "DRIFT-" + encoded[:8] + "-" + encoded[8:16] + "-" + encoded[16:], nil
}
