-- Add One-Time Solo Pro / Founder's Pack SKUs and unlocked_addons support while preserving legacy tiers.

ALTER TABLE pro_subscriptions
  ADD COLUMN IF NOT EXISTS unlocked_addons TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS pending_plan_tier TEXT;

ALTER TABLE pro_subscriptions
  DROP CONSTRAINT IF EXISTS pro_subscriptions_plan_tier_check,
  ADD CONSTRAINT pro_subscriptions_plan_tier_check
    CHECK (plan_tier IN ('solo_pro', 'founders_pack', 'monthly', 'yearly', 'lifetime', 'admin_grant'));

ALTER TABLE pro_subscriptions
  DROP CONSTRAINT IF EXISTS pro_subscription_lifetime_period_check,
  ADD CONSTRAINT pro_subscription_lifetime_period_check
    CHECK (plan_tier NOT IN ('solo_pro', 'founders_pack', 'lifetime') OR current_period_end IS NULL);

ALTER TABLE license_keys
  DROP CONSTRAINT IF EXISTS license_keys_plan_tier_check,
  ADD CONSTRAINT license_keys_plan_tier_check
    CHECK (plan_tier IN ('solo_pro', 'founders_pack', 'monthly', 'yearly', 'lifetime', 'admin_grant'));

ALTER TABLE license_keys
  DROP CONSTRAINT IF EXISTS license_keys_lifetime_duration_check,
  ADD CONSTRAINT license_keys_lifetime_duration_check
    CHECK (plan_tier NOT IN ('solo_pro', 'founders_pack', 'lifetime') OR duration_days IS NULL);
