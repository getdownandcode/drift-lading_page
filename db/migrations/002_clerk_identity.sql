-- Clerk authentication supports users signing up via Phone/SMS or Username without an email address.
ALTER TABLE "user" ALTER COLUMN email DROP NOT NULL;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS phone TEXT;

CREATE INDEX IF NOT EXISTS user_phone_idx ON "user"(phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_username_idx ON "user"(username) WHERE username IS NOT NULL;
