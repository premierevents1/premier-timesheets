-- Columns supporting PIN-login brute-force protection and forgot-PIN throttling.
-- Enforced in the app's API routes (src/app/api/auth/pin, src/app/api/forgot-pin)
-- using the service-role key.

ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_attempts int NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_forgot_pin_at timestamptz;
