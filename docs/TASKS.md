# Drift Platform — Phased Implementation Tasks

Work phase-by-phase and verify every gate before advancing.

---

## Phase A — `nodo` Mac App: Vertical Notch Stacking (First)
- [ ] Refactor `SessionManager` (`Drift/Core/SessionManager.swift`, new `SessionBanner.swift`) for independent concurrent banners (`failed` per job with individual `acknowledgeFailure(jobID:)`, `done`, `worried`, `suggestion`).
- [ ] Update `MoodMapper` and `NotchViewModel` for primary pill mood + stacked banner list.
- [ ] Update `NotchGeometry`, `NotchPanel`, `NotchController`, `NotchHitTestHostingView` to compute disjoint `[CGRect]` hit-test targets (primary pill + each stacked banner card, keeping `8pt` gaps click-through).
- [ ] Create `NotchBannerStackView` and update `NotchRootView` & `ExpandedPanelView` (under 300 lines per file, zero `!` / `try!` / `@State` / `#Preview`).
- [ ] Add stacked popup preview sample in `GalleryWindow.swift`.
- [ ] Expand unit tests in `SessionManagerTests.swift`, `NotchGeometryTests.swift`, `AppEnvironmentTests.swift`.
**Done when:** `make build && make test` pass in `/Users/amarkp/Desktop/nodo` and `--gallery` screenshots confirm zero overlap on mood cards, full-screen sizing, and stacked notch popups.

---

## Phase B1 — Infrastructure, PostgreSQL Schema & Go Backend (`Desktop/landing page`)
- [ ] Verify/install Go (`brew install go`) and PostgreSQL 16 (Docker Compose + local `postgresql@16` fallback).
- [ ] Create `docker-compose.yml`, `.env.example`, and `db/migrations/001_init.sql` with separated `trial_users`, `pro_subscriptions`, `subscription_transitions`, `devices`, `mac_auth_codes`, `license_keys`, `license_redemptions`, `discounts`, `discount_redemptions`, `analytics_events`, `github_releases_cache`.
- [ ] Implement Go server (`backend/`): `chi` router, `pgx/v5` repository layer, Better Auth JWKS JWT verifier (`keyfunc/v3`), opaque SHA-256 `device_token` auth.
- [ ] Implement Go handlers:
  - `/v1/health`, `/v1/releases/latest`, `/v1/events/track`
  - `/v1/trials/register`, `/v1/auth/device/code`, `/v1/auth/device/exchange`, `/v1/devices/sync`, `/v1/devices/deactivate`
  - `/v1/licenses/redeem`
  - `/v1/account/summary`, `/v1/account/devices/{id}`
  - `/v1/discounts/validate`, `/v1/billing/checkout`, `/v1/billing/verify`, `/v1/billing/cancel`, `/v1/webhooks/razorpay` (constant-time raw-body HMAC-SHA256 + atomic `trial_users -> pro_subscriptions` transition + GA4 Measurement Protocol)
  - `/v1/admin/*` (overview analytics, trials, subscriptions, licenses, discounts, releases) gated by `role == "admin"` + `ADMIN_EMAILS`
- [ ] Write Go unit & HTTP integration tests (`go test ./...`) covering Razorpay HMAC signature verification, trial-to-pro transition, 3-device limit, coupon validation, license redemption, and admin 403 enforcement.
**Done when:** `cd backend && go test ./... && go vet ./...` pass and live endpoints respond against Postgres.

---

## Phase B2 — Next.js Website, 3D/GSAP Scroll Chapters, Better Auth & Isolated Admin (`Desktop/landing page`)
- [ ] Scaffold Next.js App Router + TypeScript + Tailwind CSS v4 + Drizzle ORM + Better Auth (`emailAndPassword`, `admin`, `jwt` + JWKS, optional Google/GitHub OAuth) + GA4 `gtag.js`.
- [ ] Implement `/api/auth/[...all]` and `/api/v1/[...path]` BFF proxy forwarding Better Auth JWTs to Go.
- [ ] Implement `src/middleware.ts` & `/admin/layout.tsx` strict isolation (`ADMIN_HOST` support, `404` for non-admins, zero public links).
- [ ] Build the 6-chapter **Hardware Editorial** landing page (`/`): Three.js/R3F interactive 3D MacBook Pro with live Kuro notch + GSAP ScrollTrigger + Lenis + Watch Engine interactive simulator + Claude Code CLI scrollytelling + INR/USD Pricing + Razorpay Checkout modal.
- [ ] Build `/login`, `/auth/mac-callback` (`drift://auth/callback?code=...`), and `/account` (trial/pro badge, 3-Mac device list, promo key redemption, upgrade/cancel).
- [ ] Build isolated `/admin` portal: Overview & Funnel Analytics, Trial Users, Pro Subscribers & Transitions, License Key Generator & Tracker, Discounts & Coupons, GitHub Releases.
**Done when:** `cd web && npm run lint && npm run build` pass cleanly and browser inspection verifies all 6 scroll chapters, 3D scene, auth flow, `/account`, and `/admin` isolation (`404` when non-admin).

---

## Phase C — `nodo` Mac App: Keyless Auth Sync, GitHub Releases CI & "Update Available" Button
- [ ] Replace `LemonSqueezyLicenseAPI` with `DriftBackendLicenseAPI` (`DriftAPIBaseURL` in `Info.plist`, `drift://` URL scheme registered).
- [ ] Wire `drift://auth/callback?code=...` in `AppDelegate`, anonymous `POST /v1/trials/register`, `POST /v1/devices/sync`, `POST /v1/licenses/redeem`, and `POST /v1/devices/deactivate`.
- [ ] Update Settings → License, Expanded Panel Lock/Trial badge, `PRD.md`, `AGENTS.md`, `GEMINI.md`, and `AboutTab` privacy text.
- [ ] Add `.github/workflows/release.yml` (Developer ID + Notarization with Apple secrets or ad-hoc fallback, Sparkle `appcast.xml` update, GitHub Release creation on `v*` tag push).
- [ ] Implement `GitHubUpdateChecker` and prominent **"Update Available (vX.Y.Z)"** button in Notch Expanded Panel, Menu Bar, and Settings → About.
**Done when:** `make build && make test` pass in `/Users/amarkp/Desktop/nodo` and end-to-end verification across `nodo` + `backend/` + `web/` succeeds.
