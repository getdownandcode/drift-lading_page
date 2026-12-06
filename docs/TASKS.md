# Drift Platform — Phased Implementation Tasks

Work phase-by-phase and verify every gate before advancing.

---

## Phase A — `nodo` Mac App: Vertical Notch Stacking (First)
- [x] Refactor `SessionManager` (`Drift/Core/SessionManager.swift`, new `SessionBanner.swift`) for independent concurrent banners (`failed` per job with individual `acknowledgeFailure(jobID:)`, `done`, `worried`, `suggestion`).
- [x] Update `MoodMapper` and `NotchViewModel` for primary pill mood + stacked banner list.
- [x] Update `NotchGeometry`, `NotchPanel`, `NotchController`, `NotchHitTestHostingView` to compute disjoint `[CGRect]` hit-test targets (primary pill + each stacked banner card, keeping `8pt` gaps click-through).
- [x] Create `NotchBannerStackView` and update `NotchRootView` & `ExpandedPanelView` (under 300 lines per file, zero `!` / `try!` / `@State` / `#Preview`).
- [x] Add stacked popup preview sample in `GalleryWindow.swift`.
- [x] Expand unit tests in `SessionManagerTests.swift`, `NotchGeometryTests.swift`, `AppEnvironmentTests.swift`.
**Done when:** `make build && make test` pass in `/Users/amarkp/Desktop/nodo` and `--gallery` screenshots confirm zero overlap on mood cards, full-screen sizing, and stacked notch popups.

---

## Phase B1 — Infrastructure, PostgreSQL Schema & Go Backend (`Desktop/landing page`)
- [x] Verify/install Go (`brew install go`) and PostgreSQL 16 (Docker Compose + local `postgresql@16` fallback).
- [x] Create `docker-compose.yml`, `.env.example`, and `db/migrations/001_init.sql` + `002_clerk_identity.sql` + `003_solo_pro_and_addons.sql` with separated `trial_users`, `pro_subscriptions` (`unlocked_addons`, `pending_plan_tier`), `subscription_transitions`, `devices`, `mac_auth_codes`, `license_keys`, `license_redemptions`, `discounts`, `discount_redemptions`, `analytics_events`, `github_releases_cache`.
- [x] Implement Go server (`backend/`): `chi` router, `pgx/v5` repository layer, Clerk JWKS JWT verifier (`keyfunc/v3` + Postgres/Clerk user enrichment), opaque SHA-256 `device_token` auth.
- [x] Implement Go handlers:
  - `/v1/health`, `/v1/releases/latest`, `/v1/events/track`
  - `/v1/trials/register`, `/v1/auth/device/code`, `/v1/auth/device/exchange`, `/v1/devices/sync`, `/v1/devices/deactivate`
  - `/v1/licenses/redeem`
  - `/v1/account/summary`, `/v1/account/devices/{id}`
  - `/v1/discounts/validate`, `/v1/billing/checkout`, `/v1/billing/verify`, `/v1/billing/cancel`, `/v1/webhooks/razorpay` (constant-time raw-body HMAC-SHA256 + atomic `trial_users -> pro_subscriptions` transition + GA4 Measurement Protocol)
  - `/v1/admin/*` (overview analytics, trials, subscriptions, licenses, discounts, releases) gated by `role == "admin"` + `ADMIN_EMAILS`
- [x] Write Go unit & HTTP integration tests (`go test ./...`) covering Razorpay HMAC signature verification, trial-to-pro transition, 3-device limit, coupon validation, license redemption, and admin 403 enforcement.
**Done when:** `cd backend && go test ./... && go vet ./...` pass and live endpoints respond against Postgres.

---

## Phase B2 — Next.js Website, 3D/GSAP Scroll Chapters, Clerk Auth & Isolated Admin (`Desktop/landing page`)
- [x] Scaffold Next.js App Router + TypeScript + Tailwind CSS v4 + Drizzle ORM + Clerk (`@clerk/nextjs`: Google, Slack, Notion, Username, Email, Phone/SMS, Password) + Postgres user sync (`clerk-sync.ts`) + GA4 `gtag.js`.
- [x] Implement `/api/v1/[...path]` BFF proxy forwarding Clerk JWTs (`getToken()`) to Go and Mac `device_token` passthrough.
- [x] Implement `src/proxy.ts` (`clerkMiddleware`) & `/admin/layout.tsx` strict isolation (`ADMIN_HOST` support, `404` for non-admins, `401`/`403` on `/api/v1/admin/*`, zero public links).
- [x] Build the 6-chapter **Hardware Editorial** landing page (`/`): Three.js/R3F interactive 3D MacBook Pro with live Kuro notch + GSAP ScrollTrigger + Lenis + Watch Engine interactive stacked-banner simulator + Claude Code CLI scrollytelling + INR/USD Pricing + FAQ + Razorpay Checkout modal.
- [x] Build `/login/[[...login]]`, `/sign-up/[[...sign-up]]`, `/auth/mac-callback` (`drift://auth/callback?code=...`), and `/account` (Free Core + trial/Pro badge, unlocked add-ons, 3-Mac device list, promo key redemption, Solo Pro / Founder's Pack one-time checkout & legacy cancel).
- [x] Build isolated `/admin` portal: Overview & 30-day Trend/Funnel Analytics, Trial Users, Pro Subscribers & Transitions, License Key Generator & Tracker, Discounts & Coupons, GitHub Releases.
**Done when:** `cd web && npm run lint && npm run build` pass cleanly and browser inspection verifies all 6 scroll chapters, 3D scene, Clerk auth UI (`/login` & `/sign-up`), `/account`, and `/admin` isolation (`404` when non-admin).

---

## Phase C — `nodo` Mac App: Keyless Auth Sync, GitHub Releases CI & "Update Available" Button
- [x] Replace `LemonSqueezyLicenseAPI` with `DriftBackendLicenseAPI` (`DriftAPIBaseURL` in `Info.plist`, `drift://` URL scheme registered).
- [x] Wire `drift://auth/callback?code=...` in `AppDelegate`, anonymous `POST /v1/trials/register`, `POST /v1/devices/sync`, `POST /v1/licenses/redeem`, and `POST /v1/devices/deactivate`.
- [x] Update Settings → License, Expanded Panel Lock/Trial badge, `PRD.md`, `AGENTS.md`, `GEMINI.md`, and `AboutTab` privacy text.
- [x] Add `.github/workflows/release.yml` (Developer ID + Notarization with Apple secrets or ad-hoc fallback, Sparkle `appcast.xml` update, GitHub Release creation on `v*` tag push).
- [x] Implement `GitHubUpdateChecker` and prominent **"Update Available (vX.Y.Z)"** button in Notch Expanded Panel, Menu Bar, and Settings → About.
**Done when:** `make build && make test` pass in `/Users/amarkp/Desktop/nodo` and end-to-end verification across `nodo` + `backend/` + `web/` succeeds.
