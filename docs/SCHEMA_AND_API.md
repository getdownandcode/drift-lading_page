# Drift PostgreSQL Schema & Go API Contract

## 1. PostgreSQL Database Schema (`db/migrations/001_init.sql`)

> **Core Invariant:** Normal trial users (`trial_users`) and paid/granted Pro subscribers (`pro_subscriptions`) live in **separate tables**. All state moves are recorded in `subscription_transitions`.

### Better Auth Core Tables (managed/compatible with Better Auth + `admin` + `jwt` plugins)
- `user` (`id TEXT PK`, `name`, `email UNIQUE`, `email_verified`, `image`, `role TEXT DEFAULT 'user'`, `banned BOOLEAN`, `ban_reason`, `ban_expires`, `created_at`, `updated_at`)
- `session` (`id`, `expires_at`, `token UNIQUE`, `ip_address`, `user_agent`, `user_id FK -> user`, `impersonated_by`, `created_at`, `updated_at`)
- `account` (`id`, `account_id`, `provider_id`, `user_id FK -> user`, `access_token`, `refresh_token`, `id_token`, `password`, `created_at`, `updated_at`)
- `verification` (`id`, `identifier`, `value`, `expires_at`, `created_at`, `updated_at`)
- `jwks` (`id`, `public_key`, `private_key`, `created_at`)

### Application Tables (owned by Go backend + read/audited by Admin)

```sql
CREATE TABLE trial_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT UNIQUE REFERENCES "user"(id) ON DELETE SET NULL,
  device_fingerprint TEXT UNIQUE,
  email TEXT,
  source TEXT NOT NULL CHECK (source IN ('web', 'mac_app')),
  status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'converted', 'revoked')),
  trial_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  trial_ends_at TIMESTAMPTZ NOT NULL,
  converted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE discounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
  percent_off INT CHECK (percent_off BETWEEN 1 AND 100),
  amount_minor INT CHECK (amount_minor > 0),
  currency TEXT CHECK (currency IN ('INR', 'USD')),
  razorpay_offer_id TEXT,
  max_redemptions INT,
  redemptions_count INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ,
  created_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE pro_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL UNIQUE REFERENCES "user"(id) ON DELETE CASCADE,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('monthly', 'yearly', 'lifetime', 'admin_grant')),
  currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD')),
  amount_minor INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('created', 'authenticated', 'active', 'past_due', 'cancelled', 'expired', 'revoked')),
  razorpay_customer_id TEXT,
  razorpay_subscription_id TEXT UNIQUE,
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  max_devices INT NOT NULL DEFAULT 3,
  discount_code_id UUID REFERENCES discounts(id) ON DELETE SET NULL,
  converted_from_trial_id UUID REFERENCES trial_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE subscription_transitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  trial_user_id UUID REFERENCES trial_users(id) ON DELETE SET NULL,
  pro_subscription_id UUID REFERENCES pro_subscriptions(id) ON DELETE SET NULL,
  from_state TEXT NOT NULL,
  to_state TEXT NOT NULL,
  trigger_source TEXT NOT NULL,
  actor_user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  machine_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  app_version TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL UNIQUE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, machine_id)
);

CREATE TABLE mac_auth_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  machine_id TEXT NOT NULL,
  device_name TEXT NOT NULL DEFAULT 'Mac',
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE license_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key_code TEXT NOT NULL UNIQUE,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('monthly', 'yearly', 'lifetime', 'admin_grant')),
  duration_days INT,
  max_redemptions INT NOT NULL DEFAULT 1,
  redemptions_count INT NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ,
  created_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE license_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key_id UUID NOT NULL REFERENCES license_keys(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  machine_id TEXT,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE discount_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  discount_id UUID NOT NULL REFERENCES discounts(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  pro_subscription_id UUID REFERENCES pro_subscriptions(id) ON DELETE SET NULL,
  amount_saved_minor INT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD')),
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name TEXT NOT NULL,
  user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  session_key TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE github_releases_cache (
  id INT PRIMARY KEY DEFAULT 1,
  tag_name TEXT NOT NULL,
  version TEXT NOT NULL,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  dmg_url TEXT NOT NULL,
  dmg_size_bytes BIGINT NOT NULL DEFAULT 0,
  download_count INT NOT NULL DEFAULT 0,
  published_at TIMESTAMPTZ NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## 2. Go Backend REST API Contract (`backend/`, base `/v1`)

### Public & Mac App Endpoints
- `GET /v1/health` → `{ ok, postgres, time }`
- `GET /v1/releases/latest` → Cached latest GitHub Release (`tag_name`, `version`, `dmg_url`, `dmg_size_bytes`, `download_count`, `body`, `published_at`)
- `POST /v1/events/track` → Records landing funnel events (`download_trial_dmg`, `pricing_viewed`, `chapter_viewed`) into `analytics_events`
- `POST /v1/trials/register` → `{ device_fingerprint, app_version }` → Idempotently creates/returns anonymous `trial_users` row (`trial_started_at`, `trial_ends_at`, `status`)
- `POST /v1/auth/device/exchange` → `{ code, machine_id, device_name, app_version }` → Validates 5-minute single-use `mac_auth_codes` row, enforces `max_devices`, creates/updates `devices` with SHA-256 hashed `device_token`, merges/links trial if needed, returns `{ device_token, entitlement }`
- `POST /v1/devices/sync` (`Authorization: Bearer <device_token>`) → Validates active device token (not revoked), updates `last_seen_at`, returns `{ status: "trial"|"licensed"|"expired", plan_tier, trial_ends_at, current_period_end, user_email, device_id }`
- `POST /v1/devices/deactivate` (`Authorization: Bearer <device_token>`) → Sets `revoked_at = now()` on the calling Mac
- `POST /v1/licenses/redeem` (requires Better Auth JWT OR `device_token` + `machine_id`) → `{ key_code }` → Atomically redeems `license_keys` row, upgrades/creates `pro_subscriptions` (`converted_from_trial_id` linked), logs `subscription_transitions`

### Authenticated Web User Endpoints (`Authorization: Bearer <BetterAuth JWT>`)
- `GET /v1/account/summary` → Returns user's separated `trial` row (if any), `subscription` row (if any), active `devices` (up to 3), and recent `subscription_transitions`
- `POST /v1/auth/device/code` → `{ machine_id, device_name }` → Mints 5-minute single-use code for `drift://auth/callback?code=...`
- `DELETE /v1/account/devices/{deviceID}` → Remotely revokes a Mac (`revoked_at = now()`)
- `POST /v1/discounts/validate` → `{ code, plan_tier, currency }` → Validates coupon applicability and returns discounted preview price
- `POST /v1/billing/checkout` → `{ plan_tier, currency, discount_code? }` → Creates Razorpay Subscription (`monthly`/`yearly`) or Order (`lifetime`)
- `POST /v1/billing/verify` → Verifies Razorpay checkout signature immediately and marks subscription authenticated/pending-webhook or active
- `POST /v1/billing/cancel` → Cancels recurring Razorpay subscription (`cancel_at_cycle_end: true`) and logs transition

### Razorpay Webhook Endpoint
- `POST /v1/webhooks/razorpay` → Verifies raw request body HMAC-SHA256 against `X-Razorpay-Signature` (`RAZORPAY_WEBHOOK_SECRET`), updates `pro_subscriptions`, converts `trial_users -> 'converted'`, inserts `subscription_transitions`, records `discount_redemptions`, and fires GA4 Measurement Protocol `purchase`.

### Admin-Only Endpoints (`Authorization: Bearer <BetterAuth JWT>`, `role == "admin"` AND `ADMIN_EMAILS`)
- `GET /v1/admin/overview` → KPIs (visitors/downloads, total trials, active trials, conversion rate, active Pro subscribers, MRR/ARR in INR & USD, recent transitions, daily trend series)
- `GET /v1/admin/trials` & `POST /v1/admin/trials/{id}/convert` & `POST /v1/admin/trials/{id}/extend`
- `GET /v1/admin/subscriptions` & `POST /v1/admin/subscriptions/grant` & `POST /v1/admin/subscriptions/{id}/revoke`
- `GET /v1/admin/licenses` & `POST /v1/admin/licenses` (generate 1..50 keys) & `PATCH /v1/admin/licenses/{id}` (toggle active)
- `GET /v1/admin/discounts` & `POST /v1/admin/discounts` & `PATCH /v1/admin/discounts/{id}`
- `GET /v1/admin/releases` & `POST /v1/admin/releases/refresh` (force-refresh GitHub Releases cache)
