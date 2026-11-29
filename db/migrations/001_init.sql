-- Drift initial schema. PostgreSQL 16 provides gen_random_uuid() natively.
-- Better Auth uses its default quoted camelCase column names in these core tables.

CREATE TABLE IF NOT EXISTS "user" (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  "emailVerified" BOOLEAN NOT NULL DEFAULT false,
  image TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  banned BOOLEAN DEFAULT false,
  "banReason" TEXT,
  "banExpires" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "session" (
  id TEXT PRIMARY KEY,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  token TEXT NOT NULL UNIQUE,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  "impersonatedBy" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS session_user_id_idx ON "session"("userId");
CREATE INDEX IF NOT EXISTS session_expires_at_idx ON "session"("expiresAt");

CREATE TABLE IF NOT EXISTS account (
  id TEXT PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  "accessToken" TEXT,
  "refreshToken" TEXT,
  "idToken" TEXT,
  "accessTokenExpiresAt" TIMESTAMPTZ,
  "refreshTokenExpiresAt" TIMESTAMPTZ,
  scope TEXT,
  password TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("providerId", "accountId")
);
CREATE INDEX IF NOT EXISTS account_user_id_idx ON account("userId");

CREATE TABLE IF NOT EXISTS verification (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS verification_identifier_idx ON verification(identifier);
CREATE INDEX IF NOT EXISTS verification_expires_at_idx ON verification("expiresAt");

CREATE TABLE IF NOT EXISTS jwks (
  id TEXT PRIMARY KEY,
  "publicKey" TEXT NOT NULL,
  "privateKey" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "expiresAt" TIMESTAMPTZ,
  alg TEXT,
  crv TEXT
);

-- Trials and paid subscriptions deliberately have separate lifecycle tables.
CREATE TABLE IF NOT EXISTS trial_users (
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT trial_users_dates_check CHECK (trial_ends_at > trial_started_at),
  CONSTRAINT trial_users_converted_at_check CHECK (
    (status = 'converted' AND converted_at IS NOT NULL) OR
    (status <> 'converted' AND converted_at IS NULL)
  ),
  CONSTRAINT trial_users_identity_check CHECK (user_id IS NOT NULL OR device_fingerprint IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS trial_users_status_ends_idx ON trial_users(status, trial_ends_at);
CREATE INDEX IF NOT EXISTS trial_users_created_at_idx ON trial_users(created_at DESC);
CREATE INDEX IF NOT EXISTS trial_users_email_idx ON trial_users(email) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS discounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
  percent_off INT,
  amount_minor INT,
  currency TEXT,
  razorpay_offer_id TEXT,
  max_redemptions INT,
  redemptions_count INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ,
  created_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT discounts_value_check CHECK (
    (discount_type = 'percent' AND percent_off BETWEEN 1 AND 100 AND amount_minor IS NULL AND currency IS NULL) OR
    (discount_type = 'fixed' AND percent_off IS NULL AND amount_minor > 0 AND currency IN ('INR', 'USD'))
  ),
  CONSTRAINT discounts_redemptions_check CHECK (redemptions_count >= 0 AND (max_redemptions IS NULL OR max_redemptions >= 0)),
  CONSTRAINT discounts_expiry_check CHECK (expires_at IS NULL OR expires_at > created_at)
);
CREATE INDEX IF NOT EXISTS discounts_active_expiry_idx ON discounts(is_active, expires_at);
CREATE INDEX IF NOT EXISTS discounts_created_by_idx ON discounts(created_by);
CREATE UNIQUE INDEX IF NOT EXISTS discounts_razorpay_offer_id_idx ON discounts(razorpay_offer_id) WHERE razorpay_offer_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pro_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL UNIQUE REFERENCES "user"(id) ON DELETE CASCADE,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('monthly', 'yearly', 'lifetime', 'admin_grant')),
  currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD')),
  amount_minor INT NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
  status TEXT NOT NULL CHECK (status IN ('created', 'authenticated', 'active', 'past_due', 'cancelled', 'expired', 'revoked')),
  razorpay_customer_id TEXT,
  razorpay_subscription_id TEXT UNIQUE,
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  max_devices INT NOT NULL DEFAULT 3 CHECK (max_devices > 0),
  discount_code_id UUID REFERENCES discounts(id) ON DELETE SET NULL,
  converted_from_trial_id UUID REFERENCES trial_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pro_subscription_period_check CHECK (
    current_period_end IS NULL OR current_period_start IS NULL OR current_period_end > current_period_start
  ),
  CONSTRAINT pro_subscription_lifetime_period_check CHECK (
    plan_tier <> 'lifetime' OR current_period_end IS NULL
  )
);
CREATE INDEX IF NOT EXISTS pro_subscriptions_status_period_idx ON pro_subscriptions(status, current_period_end);
CREATE INDEX IF NOT EXISTS pro_subscriptions_discount_idx ON pro_subscriptions(discount_code_id);
CREATE INDEX IF NOT EXISTS pro_subscriptions_converted_trial_idx ON pro_subscriptions(converted_from_trial_id);
CREATE INDEX IF NOT EXISTS pro_subscriptions_customer_idx ON pro_subscriptions(razorpay_customer_id) WHERE razorpay_customer_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS subscription_transitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  trial_user_id UUID REFERENCES trial_users(id) ON DELETE SET NULL,
  pro_subscription_id UUID REFERENCES pro_subscriptions(id) ON DELETE SET NULL,
  from_state TEXT NOT NULL,
  to_state TEXT NOT NULL,
  trigger_source TEXT NOT NULL,
  actor_user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subscription_transitions_user_created_idx ON subscription_transitions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS subscription_transitions_trial_created_idx ON subscription_transitions(trial_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS subscription_transitions_subscription_created_idx ON subscription_transitions(pro_subscription_id, created_at DESC);

CREATE TABLE IF NOT EXISTS devices (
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
CREATE INDEX IF NOT EXISTS devices_user_active_idx ON devices(user_id, last_seen_at DESC) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS mac_auth_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  machine_id TEXT NOT NULL,
  device_name TEXT NOT NULL DEFAULT 'Mac',
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT mac_auth_codes_expiry_check CHECK (expires_at > created_at),
  CONSTRAINT mac_auth_codes_consumed_check CHECK (consumed_at IS NULL OR consumed_at >= created_at)
);
CREATE INDEX IF NOT EXISTS mac_auth_codes_user_created_idx ON mac_auth_codes(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS mac_auth_codes_expiry_idx ON mac_auth_codes(expires_at) WHERE consumed_at IS NULL;

CREATE TABLE IF NOT EXISTS license_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key_code TEXT NOT NULL UNIQUE,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('monthly', 'yearly', 'lifetime', 'admin_grant')),
  duration_days INT,
  max_redemptions INT NOT NULL DEFAULT 1 CHECK (max_redemptions > 0),
  redemptions_count INT NOT NULL DEFAULT 0 CHECK (redemptions_count >= 0),
  note TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ,
  created_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT license_keys_redemption_limit_check CHECK (redemptions_count <= max_redemptions),
  CONSTRAINT license_keys_duration_check CHECK (duration_days IS NULL OR duration_days > 0),
  CONSTRAINT license_keys_lifetime_duration_check CHECK (plan_tier <> 'lifetime' OR duration_days IS NULL)
);
CREATE INDEX IF NOT EXISTS license_keys_active_expiry_idx ON license_keys(is_active, expires_at);
CREATE INDEX IF NOT EXISTS license_keys_created_by_idx ON license_keys(created_by);

CREATE TABLE IF NOT EXISTS license_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key_id UUID NOT NULL REFERENCES license_keys(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  machine_id TEXT,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS license_redemptions_key_redeemed_idx ON license_redemptions(license_key_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS license_redemptions_user_redeemed_idx ON license_redemptions(user_id, redeemed_at DESC);

CREATE TABLE IF NOT EXISTS discount_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  discount_id UUID NOT NULL REFERENCES discounts(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  pro_subscription_id UUID REFERENCES pro_subscriptions(id) ON DELETE SET NULL,
  amount_saved_minor INT NOT NULL DEFAULT 0 CHECK (amount_saved_minor >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD')),
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT discount_redemptions_subject_check CHECK (user_id IS NOT NULL OR pro_subscription_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS discount_redemptions_discount_redeemed_idx ON discount_redemptions(discount_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS discount_redemptions_user_redeemed_idx ON discount_redemptions(user_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS discount_redemptions_subscription_idx ON discount_redemptions(pro_subscription_id);
CREATE UNIQUE INDEX IF NOT EXISTS discount_redemptions_subscription_unique_idx ON discount_redemptions(pro_subscription_id) WHERE pro_subscription_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name TEXT NOT NULL,
  user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  session_key TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS analytics_events_name_created_idx ON analytics_events(event_name, created_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_created_idx ON analytics_events(created_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_user_created_idx ON analytics_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_session_idx ON analytics_events(session_key) WHERE session_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS github_releases_cache (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  tag_name TEXT NOT NULL,
  version TEXT NOT NULL,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  dmg_url TEXT NOT NULL,
  dmg_size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (dmg_size_bytes >= 0),
  download_count INT NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  published_at TIMESTAMPTZ NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
