# Drift Web Platform — System Architecture

## 1. High-Level Topology

```text
+-----------------------------------+        HTTPS / BFF         +----------------------------------+
|  Browser (Next.js App Router)     | -------------------------> |  Next.js Server (`web/`, :3000)  |
|  - 6 Scroll Chapters + 3D R3F     |                            |  - Clerk Auth (/login, /sign-up) |
|  - GSAP ScrollTrigger + Lenis     |                            |  - /api/v1/* proxy -> Go + JWT   |
|  - GA4 gtag.js funnel events      |                            |  - clerkMiddleware + /admin guard|
|  - /account & isolated /admin     |                            +----------------+-----------------+
+-----------------------------------+                                             |
                                                                                  |
+-----------------------------------+        HTTPS / JSON                         | Clerk JWT (JWKS)
|  Drift Mac App (`nodo`)           | ----------------------------------+         |
|  - Trial register (hashed ID)     |                                   v         v
|  - drift://auth/callback exchange |                            +----------------+-----------------+
|  - Device sync + 14d offline grace|                            |  Go Backend (`backend/`, :8080)  |
|  - GitHub Release + Sparkle check |                            |  - chi + pgx/v5 + keyfunc/v3     |
+-----------------------------------+                            |  - Razorpay Checkout & Webhooks  |
                                                                 |  - Trial -> Pro DB transactions  |
+-----------------------------------+   POST /v1/webhooks/razorpay|  - Licenses, Discounts, Devices  |
|  Razorpay Platform                | -------------------------> |  - GitHub Releases cache         |
|  - Subscriptions & Orders         |   (Raw-body HMAC-SHA256)   |  - GA4 Measurement Protocol      |
+-----------------------------------+                            +----------------+-----------------+
                                                                                  |
                                                                                  v
                                                                 +----------------+-----------------+
                                                                 |  PostgreSQL 16 (shared DB)       |
                                                                 |  - Synced Clerk user table       |
                                                                 |  - trial_users (separated)       |
                                                                 |  - pro_subscriptions (separated) |
                                                                 |  - subscription_transitions      |
                                                                 |  - devices, mac_auth_codes       |
                                                                 |  - license_keys, discounts, etc. |
                                                                 +----------------------------------+
```

---

## 2. Clerk Auth <-> Go Backend Integration

1. **Clerk in Next.js (`web/src/app/layout.tsx`, `web/src/lib/clerk-sync.ts`):**
   - Uses `@clerk/nextjs` (`<ClerkProvider>`, `<SignIn>`, `<SignUp>`, `<UserButton>`, `<Show>`, `clerkMiddleware`).
   - Supports Google, Slack, Notion, email/password, username, and phone/SMS OTP via the configured Clerk application.
   - `ensureClerkUserSynced()` upserts the Postgres `"user"` table (`id`, `name`, nullable `email`, `username`, `phone`, `role`) and idempotently creates the user's initial 14-day `trial_users` row.
2. **Next.js BFF Proxy (`web/src/app/api/v1/[...path]/route.ts`):**
   - Browser components never hold cross-origin secrets or bypass Clerk.
   - `/api/v1/*` checks `await auth()`, syncs `"user"` via `ensureClerkUserSynced()`, obtains a short-lived signed JWT via `await getToken()` when signed in, attaches `Authorization: Bearer <jwt>`, and forwards to `GO_BACKEND_URL` (`http://127.0.0.1:8080/v1/*`).
   - All `/api/v1/admin/*` calls additionally fail closed in Next.js (`401`/`403`) unless `syncedUser.role === "admin"` AND `ADMIN_EMAILS` includes `syncedUser.email`.
3. **Go JWT Middleware (`backend/internal/auth/jwks.go`, `enrich.go`):**
   - Uses `MicahParks/keyfunc/v3` to cache public keys from `CLERK_JWKS_URL` (or derived from `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`).
   - Verifies RS256 token signature, issuer/audience, and expiration using `golang-jwt/jwt/v5`, and enriches `email`/`role` from Postgres `"user"` (or Clerk Backend API fallback).
   - Admin middleware rejects any caller unless `role == "admin"` AND `email` is in `ADMIN_EMAILS`.

---

## 3. Mac App (`nodo`) Keyless Auth & Device Token Flow

1. User clicks **"Sign in with Drift"** in Drift Mac app (Settings → License or Locked banner).
2. Mac app opens `https://<web-origin>/auth/mac-callback?machine_id=<sha256>&device_name=<host>` in the user's default browser.
3. If not logged in, `/login?redirect_url=/auth/mac-callback?...` prompts sign-in/sign-up via Clerk.
4. Once authenticated, Next.js `/auth/mac-callback` requests a **5-minute single-use code** from Go (`POST /v1/auth/device/code` with the user's JWT) and redirects the browser to `drift://auth/callback?code=<one_time_code>`.
5. Mac app catches `drift://auth/callback` in `AppDelegate`, sends `POST /v1/auth/device/exchange` (`code`, `machine_id`, `device_name`, `app_version`) to Go:
   - Go validates & consumes `mac_auth_codes` row, enforces max `3` active non-revoked rows in `devices` for that user (or updates existing `machine_id` row), mints a cryptographically random `device_token`, stores `SHA-256(device_token)` in `devices.token_hash`, and returns `{ device_token, entitlement }`.
6. Mac app saves `device_token` in macOS Keychain (`app.drift.license`) and refreshes status via `POST /v1/devices/sync` every 24h / on launch (14-day offline grace if unreachable; immediate lock if `devices.revoked_at != nil` or subscription expired).

---

## 4. Razorpay Subscription & Trial-to-Pro Transition Flow

1. **Checkout (`POST /v1/billing/checkout`):**
   - Authenticated user picks `plan_tier` (`monthly` | `yearly` | `lifetime`), `currency` (`INR` | `USD`), and optional `discount_code`.
   - Go validates `discount_code` against `discounts` (`active`, within `expires_at`, `redemptions_count < max_redemptions`).
     - `monthly` / `yearly`: creates a Razorpay Subscription using configured Plan ID (`RAZORPAY_PLAN_<TIER>_<CURRENCY>`) + optional `razorpay_offer_id` when discount is linked to a Razorpay offer.
     - `lifetime`: creates a Razorpay Order (`amount_minor` minus validated percentage/fixed discount).
   - Returns checkout payload (`key_id`, `subscription_id` or `order_id`, `amount`, `currency`) to browser Razorpay Checkout modal.
2. **Immediate Frontend Verify (`POST /v1/billing/verify`) & Authoritative Webhook (`POST /v1/webhooks/razorpay`):**
   - `verify` confirms Razorpay signature (`order_id|payment_id` or `payment_id|subscription_id`) for instant UI feedback.
   - `webhooks/razorpay` verifies raw body `X-Razorpay-Signature` HMAC-SHA256 with `hmac.Equal` and runs an **idempotent PostgreSQL transaction**:
     1. Upsert `pro_subscriptions` (`status = 'active'`, Razorpay IDs, billing period, `converted_from_trial_id`).
     2. Update user's `trial_users` row(s) (`status = 'converted'`, `converted_at = now()`).
     3. Insert row in `subscription_transitions` (`from_state = 'trial'`, `to_state = 'pro'`, `reason = 'razorpay_payment'`).
     4. Record `discount_redemptions` row if a discount was applied.
     5. Fire GA4 Measurement Protocol `purchase` event asynchronously.

---

## 5. Admin Separation

- **Zero Public Exposure:** Public header, footer, and `/account` contain zero references or links to `/admin`.
- **Dual-Layer Guard:**
  - Next.js `src/proxy.ts` (`clerkMiddleware`) checks `ADMIN_HOST` (if configured, maps subdomain root `/` -> `/admin` and blocks `/admin` on non-admin host) and fails closed with `404` when `!userId` or `ADMIN_EMAILS` is empty.
  - Next.js `src/app/admin/layout.tsx` runs `requireAdminPage()` (`ensureClerkUserSynced()`) and calls `notFound()` (returns HTTP `404`) unless `user.role === "admin"` and `ADMIN_EMAILS` includes `user.email`.
  - Go `/v1/admin/*` handlers independently verify the Clerk JWT `role === "admin"` AND `ADMIN_EMAILS`.

---

## 6. GitHub Releases & In-App Update Flow

- Tagging `vX.Y.Z` in `/Users/amarkp/Desktop/nodo` triggers `.github/workflows/release.yml`:
  1. Builds universal `Drift.app` + `Drift-<version>.dmg` + SHA-256.
  2. Signs with Developer ID + notarizes if Apple GitHub Secrets exist, else ad-hoc signs cleanly.
  3. Generates/updates `appcast.xml` (signed with Sparkle EdDSA private key secret when present) pointing `<enclosure url>` to the GitHub Release asset URL.
  4. Publishes the GitHub Release (`github.com/getdownandcode/Nodo/releases/tag/vX.Y.Z`).
- Go caches `GET /v1/releases/latest` (TTL 5m) so the website Download CTA and `/admin/releases` always reflect live GitHub Release versions and download metrics without hitting GitHub API rate limits.
- Drift Mac app checks `releases/latest` on launch/manual check and highlights an **"Update Available (vX.Y.Z)"** button across Notch Expanded Panel, Menu Bar, and Settings → About.
