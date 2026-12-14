-- ============================================================================
-- AFAF EL ASLI (عفاف الأصلي) — Migration 0009: Stateless Serverless Persistence
-- Target Engine: Supabase PostgreSQL 17 (PostgreSQL 16+ compatible)
-- Enables 100% multi-instance Vercel Serverless parity without local process state:
--   1. Allows optional phone_e164 on customers (nullable UNIQUE) for email registration.
--   2. Distributed session revocation table (`revoked_sessions`) for immediate cross-instance logout.
--   3. Distributed actor revocation watermark (`revoked_actors`) for immediate staff role/deactivation enforcement.
--   4. Atomic distributed rate-limit buckets (`rate_limit_buckets`) across all Vercel Serverless instances.
-- ============================================================================

BEGIN;

-- 1. Allow optional phone number on customer registration while preserving UNIQUE for non-null phones
ALTER TABLE customers
  ALTER COLUMN phone_e164 DROP NOT NULL;

-- 2. Distributed session revocation (per-SID logout across all serverless instances)
CREATE TABLE IF NOT EXISTS revoked_sessions (
  session_id VARCHAR(128) PRIMARY KEY,
  actor_type VARCHAR(16) NOT NULL CHECK (actor_type IN ('STAFF', 'CUSTOMER')),
  actor_id UUID,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_revoked_sessions_expires_at
  ON revoked_sessions (expires_at ASC);

-- 3. Distributed actor-level revocation watermark (invalidates all tokens issued before revoked_after)
CREATE TABLE IF NOT EXISTS revoked_actors (
  actor_type VARCHAR(16) NOT NULL CHECK (actor_type IN ('STAFF', 'CUSTOMER')),
  actor_id UUID NOT NULL,
  revoked_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (actor_type, actor_id)
);

-- 4. Atomic distributed rate limiting across Vercel Serverless instances
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key VARCHAR(160) PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  request_count INT NOT NULL DEFAULT 1 CHECK (request_count >= 0),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires_at
  ON rate_limit_buckets (expires_at ASC);

COMMIT;
