# Razorpay, Google Analytics (GA4), Better Auth & GitHub Releases Setup Guide

Use this checklist when configuring production accounts after the platform is built.

---

## 1. Environment Variables (`.env` in `Desktop/landing page`)

Never commit `.env`. Copy `.env.example` and fill these values:

```env
# PostgreSQL (Docker local or Neon/Supabase production)
DATABASE_URL=postgresql://drift:drift@localhost:5432/drift

# Better Auth
BETTER_AUTH_SECRET=<random-32+-char-secret>
BETTER_AUTH_URL=http://localhost:3000
NEXT_PUBLIC_BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_JWKS_URL=http://127.0.0.1:3000/api/auth/jwks

# Optional OAuth Providers (leave blank to use Email + Password)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=false
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=

# Admin Access Control (Strict Isolation)
ADMIN_EMAILS=you@yourdomain.com
# Optional in production (e.g. admin.driftapp.dev + .driftapp.dev)
ADMIN_HOST=
COOKIE_DOMAIN=

# Go Backend URL
GO_BACKEND_PORT=8080
GO_BACKEND_URL=http://127.0.0.1:8080
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Razorpay (add once your website is ready to accept money)
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
NEXT_PUBLIC_RAZORPAY_KEY_ID=
RAZORPAY_PLAN_MONTHLY_INR=
RAZORPAY_PLAN_MONTHLY_USD=
RAZORPAY_PLAN_YEARLY_INR=
RAZORPAY_PLAN_YEARLY_USD=

# Google Analytics 4
NEXT_PUBLIC_GA_MEASUREMENT_ID=
GA_API_SECRET=

# GitHub Releases Sync
GITHUB_REPO=getdownandcode/Nodo
GITHUB_TOKEN=
```

To enable Google on the login page, add a Google OAuth web client, set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true`. Use the deployed site URL as an authorized origin and add `<BETTER_AUTH_URL>/api/auth/callback/google` as the redirect URI. Keep the client secret server-only.

---

## 2. Setting Up Razorpay (After Website Review)

1. Create a Razorpay account, complete KYC, and enable **International Payments** if charging `USD` alongside `INR`.
2. In Razorpay Dashboard → **Subscriptions → Plans**, create 4 plans:
   - Monthly INR (`₹199 / month`) → copy `plan_...` to `RAZORPAY_PLAN_MONTHLY_INR`
   - Monthly USD (`$3.99 / month`) → copy `plan_...` to `RAZORPAY_PLAN_MONTHLY_USD`
   - Yearly INR (`₹1,499 / year`) → copy `plan_...` to `RAZORPAY_PLAN_YEARLY_INR`
   - Yearly USD (`$24 / year`) → copy `plan_...` to `RAZORPAY_PLAN_YEARLY_USD`
   *(Lifetime orders use dynamic Razorpay Orders—no Plan ID needed.)*
3. In **Account & Settings → API Keys**, generate **Test** keys first (`rzp_test_...`) and later **Live** keys (`rzp_live_...`). Put them in `RAZORPAY_KEY_ID`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, and `RAZORPAY_KEY_SECRET`.
4. In **Account & Settings → Webhooks**, add webhook URL:
   `https://<your-api-or-domain>/v1/webhooks/razorpay`
   Enable events:
   - `subscription.authenticated`
   - `subscription.charged`
   - `subscription.cancelled`
   - `subscription.halted`
   - `order.paid`
   - `payment.captured`
   Copy the webhook secret into `RAZORPAY_WEBHOOK_SECRET`.
5. For subscription coupons, create Offers inside Razorpay Dashboard and paste the Offer ID (`offer_...`) when creating a discount in `/admin/discounts` (Lifetime discounts work automatically without a Razorpay Offer ID).

---

## 3. Setting Up Google Analytics (GA4)

1. In Google Analytics 4, create a Web Data Stream for your domain and copy the **Measurement ID** (`G-XXXXXXXXXX`) into `NEXT_PUBLIC_GA_MEASUREMENT_ID`.
2. Under **Data Streams → Measurement Protocol API secrets**, create a secret and copy it into `GA_API_SECRET` so the Go backend sends verified server-side `purchase` events directly from Razorpay webhooks.
3. Events tracked automatically:
   - `page_view`, `scroll_chapter_view`
   - `download_trial_dmg`
   - `sign_up`
   - `apply_discount`
   - `begin_checkout`
   - `purchase` (client confirmation + authoritative server-side Measurement Protocol)

---

## 4. Setting Up GitHub Releases & Sparkle Secrets (`getdownandcode/Nodo`)

Add these optional GitHub Repository Secrets in **Settings → Secrets and variables → Actions** for signed & notarized CI builds:
- `SPARKLE_PRIVATE_KEY`: Exported via `.build/artifacts/sparkle/Sparkle/bin/generate_keys --account app.drift -x -`
- `APPLE_DEVELOPER_CERT_P12_BASE64` & `APPLE_DEVELOPER_CERT_PASSWORD`: Developer ID Application certificate (optional; if omitted, CI builds cleanly with ad-hoc signing)
- `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_PASSWORD`: For `notarytool` notarization (optional)

Pushing a tag (`git tag v0.2.0 && git push origin v0.2.0`) triggers `.github/workflows/release.yml`, creates the GitHub Release with the `.dmg` + SHA-256, updates `dist/appcast.xml`, and surfaces **"Update Available (v0.2.0)"** inside every running Drift Mac app.

---

## 5. Bootstrapping Your First Admin Account

1. Sign up normally at `/login` using an email listed in `ADMIN_EMAILS`.
2. Promote that user to `admin` via Postgres / Better Auth CLI:
   ```sql
   UPDATE "user" SET role = 'admin' WHERE email = 'you@yourdomain.com';
   ```
3. Log in at `/admin/login` (or `https://admin.yourdomain.com/login`). Only accounts with both `role = 'admin'` and an email in `ADMIN_EMAILS` can access `/admin`.
