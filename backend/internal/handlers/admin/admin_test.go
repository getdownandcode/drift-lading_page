package admin

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"drift-backend/internal/auth"
	"drift-backend/internal/github"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type stubVerifier struct {
	claims *auth.Claims
	err    error
}

func (s stubVerifier) Verify(context.Context, string) (*auth.Claims, error) {
	return s.claims, s.err
}

type stubAdminChecker struct {
	allowed string
}

func (c stubAdminChecker) IsAdminEmail(email string) bool {
	return strings.EqualFold(strings.TrimSpace(email), c.allowed)
}

func adminRouter(pool *pgxpool.Pool, releases *github.Client, verifier auth.TokenVerifier, checker auth.AdminEmailChecker) http.Handler {
	r := chi.NewRouter()
	r.Route("/v1/admin", func(ar chi.Router) {
		ar.Use(auth.RequireUser(verifier))
		ar.Use(auth.RequireAdmin(checker))
		New(pool, releases).Routes(ar)
	})
	return r
}

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set DRIFT_TEST_DATABASE_URL to run admin integration tests")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		t.Fatalf("ping test database: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestAdminGuardRejectsNonAdmins(t *testing.T) {
	checker := stubAdminChecker{allowed: "boss@drift.local"}

	// Unauthenticated -> 401
	r := adminRouter(nil, nil, stubVerifier{claims: &auth.Claims{UserID: "u1", Email: "boss@drift.local", Role: "admin"}}, checker)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/admin/overview", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without Authorization header, got %d", rec.Code)
	}

	// Non-admin role -> 403
	rUser := adminRouter(nil, nil, stubVerifier{claims: &auth.Claims{UserID: "u1", Email: "boss@drift.local", Role: "user"}}, checker)
	req := httptest.NewRequest(http.MethodGet, "/v1/admin/overview", nil)
	req.Header.Set("Authorization", "Bearer tok")
	rec = httptest.NewRecorder()
	rUser.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for user role, got %d", rec.Code)
	}

	// Admin role but email not allowlisted -> 403
	rWrongEmail := adminRouter(nil, nil, stubVerifier{claims: &auth.Claims{UserID: "u2", Email: "intruder@drift.local", Role: "admin"}}, checker)
	req = httptest.NewRequest(http.MethodGet, "/v1/admin/overview", nil)
	req.Header.Set("Authorization", "Bearer tok")
	rec = httptest.NewRecorder()
	rWrongEmail.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-allowlisted email, got %d", rec.Code)
	}
}

func TestAdminValidationRejectsBadPayloads(t *testing.T) {
	checker := stubAdminChecker{allowed: "admin@drift.local"}
	claims := &auth.Claims{UserID: "admin-1", Email: "admin@drift.local", Role: "admin"}
	r := adminRouter(nil, nil, stubVerifier{claims: claims}, checker)

	cases := []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodGet, "/v1/admin/trials?status=bogus", ""},
		{http.MethodPost, "/v1/admin/trials/00000000-0000-0000-0000-000000000001/extend", `{"days":0}`},
		{http.MethodPost, "/v1/admin/trials/00000000-0000-0000-0000-000000000001/convert", `{"plan_tier":"invalid"}`},
		{http.MethodPost, "/v1/admin/subscriptions/grant", `{"user_id":"","plan_tier":"admin_grant","currency":"USD"}`},
		{http.MethodPost, "/v1/admin/licenses", `{"count":51,"plan_tier":"lifetime","max_redemptions":1}`},
		{http.MethodPost, "/v1/admin/discounts", `{"code":"X","discount_type":"percent","percent_off":20}`},
		{http.MethodPost, "/v1/admin/discounts", `{"code":"BADFIXED","discount_type":"fixed","amount_minor":500,"currency":"EUR"}`},
	}

	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		req.Header.Set("Authorization", "Bearer admin-token")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("%s %s expected 400, got %d (%s)", tc.method, tc.path, rec.Code, rec.Body.String())
		}
	}
}

func TestAdminTrialsSubscriptionsLicensesDiscountsAndReleases(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	ts := time.Now().UnixNano()
	adminID := fmt.Sprintf("admin-actor-%d", ts)
	userID := fmt.Sprintf("admin-target-%d", ts)
	userEmail := fmt.Sprintf("%s@example.test", userID)

	var prevRelease github.Release
	hadPrevRelease := pool.QueryRow(ctx, `
		SELECT tag_name, version, name, body, dmg_url, dmg_size_bytes, download_count, published_at, fetched_at
		FROM github_releases_cache WHERE id=1
	`).Scan(&prevRelease.TagName, &prevRelease.Version, &prevRelease.Name, &prevRelease.Body, &prevRelease.DMGURL, &prevRelease.DMGSizeBytes, &prevRelease.DownloadCount, &prevRelease.PublishedAt, &prevRelease.FetchedAt) == nil

	for _, u := range [][2]string{{adminID, adminID + "@drift.local"}, {userID, userEmail}} {
		if _, err := pool.Exec(ctx, `INSERT INTO "user" (id,name,email,role) VALUES ($1,'Test User',$2,'user')`, u[0], u[1]); err != nil {
			t.Fatalf("insert test user: %v", err)
		}
	}
	t.Cleanup(func() {
		c, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if hadPrevRelease {
			_, _ = pool.Exec(c, `
				INSERT INTO github_releases_cache(id,tag_name,version,name,body,dmg_url,dmg_size_bytes,download_count,published_at,fetched_at)
				VALUES(1,$1,$2,$3,$4,$5,$6,$7,$8,$9)
				ON CONFLICT(id) DO UPDATE SET tag_name=excluded.tag_name,version=excluded.version,name=excluded.name,
				  body=excluded.body,dmg_url=excluded.dmg_url,dmg_size_bytes=excluded.dmg_size_bytes,
				  download_count=excluded.download_count,published_at=excluded.published_at,fetched_at=excluded.fetched_at
			`, prevRelease.TagName, prevRelease.Version, prevRelease.Name, prevRelease.Body, prevRelease.DMGURL, prevRelease.DMGSizeBytes, prevRelease.DownloadCount, prevRelease.PublishedAt, prevRelease.FetchedAt)
		} else {
			_, _ = pool.Exec(c, `DELETE FROM github_releases_cache WHERE id=1`)
		}
		_, _ = pool.Exec(c, `DELETE FROM subscription_transitions WHERE user_id IN ($1,$2) OR actor_user_id=$1`, adminID, userID)
		_, _ = pool.Exec(c, `DELETE FROM devices WHERE user_id=$1`, userID)
		_, _ = pool.Exec(c, `DELETE FROM pro_subscriptions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(c, `DELETE FROM trial_users WHERE user_id=$1`, userID)
		_, _ = pool.Exec(c, `DELETE FROM license_keys WHERE created_by=$1`, adminID)
		_, _ = pool.Exec(c, `DELETE FROM discounts WHERE created_by=$1`, adminID)
		_, _ = pool.Exec(c, `DELETE FROM "user" WHERE id IN ($1,$2)`, adminID, userID)
	})

	// Mock GitHub Releases API
	ghSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"tag_name":     "v0.9.9",
			"name":         "Drift 0.9.9",
			"body":         "Release notes",
			"published_at": time.Now().UTC(),
			"assets": []map[string]any{{
				"name":                 "Drift-0.9.9.dmg",
				"browser_download_url": "https://example.test/Drift-0.9.9.dmg",
				"size":                 1234567,
				"download_count":       42,
			}},
		})
	}))
	defer ghSrv.Close()
	ghClient := github.NewClient("getdownandcode/Nodo", "").WithBaseURL(ghSrv.URL)

	checker := stubAdminChecker{allowed: adminID + "@drift.local"}
	claims := &auth.Claims{UserID: adminID, Email: adminID + "@drift.local", Role: "admin"}
	router := adminRouter(pool, ghClient, stubVerifier{claims: claims}, checker)

	doReq := func(method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer admin-token")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// 1. Insert expiring trial and test /v1/admin/trials + extend + convert
	var trialID string
	if err := pool.QueryRow(ctx, `
		INSERT INTO trial_users(user_id,email,source,status,trial_ends_at)
		VALUES($1,$2,'web','active',now()+interval '2 days') RETURNING id::text
	`, userID, userEmail).Scan(&trialID); err != nil {
		t.Fatalf("insert trial: %v", err)
	}

	rec := doReq(http.MethodGet, "/v1/admin/trials?status=expiring_soon&q="+userID, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), trialID) {
		t.Fatalf("expected expiring trial in search results, got %d: %s", rec.Code, rec.Body.String())
	}

	rec = doReq(http.MethodPost, "/v1/admin/trials/"+trialID+"/extend", `{"days":7}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("extend trial failed: %d %s", rec.Code, rec.Body.String())
	}

	rec = doReq(http.MethodPost, "/v1/admin/trials/"+trialID+"/convert", `{"plan_tier":"lifetime","currency":"USD","duration_days":0}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("convert trial to lifetime failed: %d %s", rec.Code, rec.Body.String())
	}

	// 2. Subscriptions list + revoke (also revokes active device) + grant
	if _, err := pool.Exec(ctx, `INSERT INTO devices(user_id,machine_id,device_name,token_hash) VALUES($1,'mac-1','MacBook',$2)`, userID, fmt.Sprintf("%064x", ts)); err != nil {
		t.Fatalf("insert device: %v", err)
	}
	var subID string
	if err := pool.QueryRow(ctx, `SELECT id::text FROM pro_subscriptions WHERE user_id=$1`, userID).Scan(&subID); err != nil {
		t.Fatalf("read sub id: %v", err)
	}
	rec = doReq(http.MethodGet, "/v1/admin/subscriptions", "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), userEmail) {
		t.Fatalf("list subscriptions failed: %d %s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodPost, "/v1/admin/subscriptions/"+subID+"/revoke", `{}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("revoke subscription failed: %d %s", rec.Code, rec.Body.String())
	}
	var activeDevices int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM devices WHERE user_id=$1 AND revoked_at IS NULL`, userID).Scan(&activeDevices); err != nil || activeDevices != 0 {
		t.Fatalf("expected active devices revoked on subscription revoke, got %d (err=%v)", activeDevices, err)
	}
	rec = doReq(http.MethodPost, "/v1/admin/subscriptions/grant", fmt.Sprintf(`{"user_id":%q,"plan_tier":"admin_grant","currency":"USD","duration_days":30}`, userID))
	if rec.Code != http.StatusCreated {
		t.Fatalf("grant after revoke failed: %d %s", rec.Code, rec.Body.String())
	}

	// 3. Licenses generate + list + toggle
	rec = doReq(http.MethodPost, "/v1/admin/licenses", `{"count":2,"plan_tier":"lifetime","max_redemptions":1,"note":"vip"}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create licenses failed: %d %s", rec.Code, rec.Body.String())
	}
	var licResp struct {
		Keys []string `json:"keys"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &licResp)
	if len(licResp.Keys) != 2 || !strings.HasPrefix(licResp.Keys[0], "DRIFT-") {
		t.Fatalf("unexpected license keys: %+v", licResp.Keys)
	}
	var licID string
	if err := pool.QueryRow(ctx, `SELECT id::text FROM license_keys WHERE key_code=$1`, licResp.Keys[0]).Scan(&licID); err != nil {
		t.Fatalf("lookup created license: %v", err)
	}
	rec = doReq(http.MethodPatch, "/v1/admin/licenses/"+licID, `{"is_active":false}`)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"is_active":false`) {
		t.Fatalf("toggle license failed: %d %s", rec.Code, rec.Body.String())
	}

	// 4. Discounts: creating two discounts with empty razorpay_offer_id must not collide
	code1 := fmt.Sprintf("D1_%d", ts%1000000)
	code2 := fmt.Sprintf("D2_%d", ts%1000000)
	rec = doReq(http.MethodPost, "/v1/admin/discounts", fmt.Sprintf(`{"code":%q,"description":"first","discount_type":"percent","percent_off":20,"razorpay_offer_id":""}`, code1))
	if rec.Code != http.StatusCreated {
		t.Fatalf("create discount 1 failed: %d %s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodPost, "/v1/admin/discounts", fmt.Sprintf(`{"code":%q,"description":"second","discount_type":"fixed","amount_minor":500,"currency":"USD","razorpay_offer_id":""}`, code2))
	if rec.Code != http.StatusCreated {
		t.Fatalf("create discount 2 with empty offer_id failed: %d %s", rec.Code, rec.Body.String())
	}
	var discID string
	if err := pool.QueryRow(ctx, `SELECT id::text FROM discounts WHERE code=$1`, code1).Scan(&discID); err != nil {
		t.Fatalf("lookup discount: %v", err)
	}
	rec = doReq(http.MethodPatch, "/v1/admin/discounts/"+discID, `{"is_active":false}`)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"is_active":false`) {
		t.Fatalf("toggle discount failed: %d %s", rec.Code, rec.Body.String())
	}

	// 5. Releases refresh + list + overview
	rec = doReq(http.MethodPost, "/v1/admin/releases/refresh", `{}`)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"v0.9.9"`) {
		t.Fatalf("refresh releases failed: %d %s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodGet, "/v1/admin/releases", "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"v0.9.9"`) {
		t.Fatalf("list releases failed: %d %s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodGet, "/v1/admin/overview", "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"conversion_rate"`) {
		t.Fatalf("overview failed: %d %s", rec.Code, rec.Body.String())
	}
}
