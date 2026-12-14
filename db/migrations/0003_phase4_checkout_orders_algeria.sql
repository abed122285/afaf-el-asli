-- ============================================================================
-- AFAF EL ASLI — Migration 0003: Phase 4 Checkout, Addresses, Algeria Geo & COD
-- Updates Algeria administrative structure to Law n° 26-06 (69 wilayas,
-- JORADP N° 25 of 2026-04-05 & Presidential Decree 26-206 of 2026-05-25).
-- Never modifies historical migrations 0001/0002.
-- ============================================================================

BEGIN;

-- 1. Authoritative Algeria Wilayas & Communes reference tables
CREATE TABLE algeria_wilayas (
  code CHAR(2) PRIMARY KEY CHECK (code ~ '^(0[1-9]|[1-6][0-9])$'),
  name_ar VARCHAR(120) NOT NULL,
  name_fr VARCHAR(120) NOT NULL,
  is_transition_wilaya BOOLEAN NOT NULL DEFAULT FALSE,
  parent_wilaya_code CHAR(2),
  dataset_source VARCHAR(255) NOT NULL,
  dataset_version VARCHAR(64) NOT NULL,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE algeria_communes (
  code VARCHAR(16) PRIMARY KEY,
  wilaya_code CHAR(2) NOT NULL REFERENCES algeria_wilayas(code) ON DELETE RESTRICT,
  name_ar VARCHAR(120) NOT NULL,
  name_fr VARCHAR(120) NOT NULL,
  dataset_source VARCHAR(255) NOT NULL,
  dataset_version VARCHAR(64) NOT NULL,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_algeria_communes_wilaya ON algeria_communes(wilaya_code);

-- 2. Extend addresses with postal code, neighborhood/landmark, updated_at, and 01-69 wilaya range
ALTER TABLE addresses
  DROP CONSTRAINT IF EXISTS addresses_wilaya_code_check,
  ADD CONSTRAINT addresses_wilaya_code_check CHECK (wilaya_code ~ '^(0[1-9]|[1-6][0-9])$'),
  ADD COLUMN commune_code VARCHAR(16),
  ADD COLUMN postal_code VARCHAR(16),
  ADD COLUMN neighborhood_landmark VARCHAR(200),
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 3. Extend delivery_providers & delivery_zones with versioning, pickup metadata & 01-69 wilaya range
ALTER TABLE delivery_providers
  ADD COLUMN config_version VARCHAR(32) NOT NULL DEFAULT 'v1',
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE delivery_zones
  DROP CONSTRAINT IF EXISTS delivery_zones_wilaya_code_check,
  ADD CONSTRAINT delivery_zones_wilaya_code_check CHECK (wilaya_code ~ '^(0[1-9]|[1-6][0-9])$'),
  ADD COLUMN stop_desk_address TEXT,
  ADD COLUMN config_version VARCHAR(32) NOT NULL DEFAULT 'v1',
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 4. Extend orders with guest access token hash, delivery/address snapshots, privacy consent & cancellation audit
ALTER TABLE orders
  ADD COLUMN is_guest BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN guest_access_token_hash CHAR(64) UNIQUE,
  ADD COLUMN commune_code_snapshot VARCHAR(16),
  ADD COLUMN postal_code_snapshot VARCHAR(16),
  ADD COLUMN neighborhood_snapshot VARCHAR(200),
  ADD COLUMN delivery_notes_snapshot TEXT,
  ADD COLUMN delivery_provider_code_snapshot VARCHAR(48),
  ADD COLUMN delivery_provider_name_snapshot VARCHAR(120),
  ADD COLUMN pickup_point_snapshot TEXT,
  ADD COLUMN delivery_config_version_snapshot VARCHAR(32),
  ADD COLUMN privacy_accepted_version VARCHAR(32),
  ADD COLUMN privacy_accepted_at TIMESTAMPTZ,
  ADD COLUMN cancellation_reason TEXT,
  ADD COLUMN cancelled_by_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  ADD COLUMN cancelled_at TIMESTAMPTZ;

-- 5. Manual COD confirmation attempts ledger
CREATE TABLE order_confirmation_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  channel VARCHAR(24) NOT NULL CHECK (channel IN ('PHONE', 'WHATSAPP', 'SMS', 'OTHER')),
  outcome VARCHAR(32) NOT NULL CHECK (outcome IN ('CONFIRMED', 'NO_ANSWER', 'CALLBACK_REQUESTED', 'CUSTOMER_CANCELLED', 'INVALID_NUMBER')),
  notes TEXT,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_order_conf_attempts_order ON order_confirmation_attempts(order_id, attempted_at DESC);

COMMIT;
