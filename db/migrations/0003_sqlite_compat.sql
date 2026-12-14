-- ============================================================================
-- AFAF EL ASLI — SQLite 3.40 Mirror for Migration 0003 (Phase 4)
-- ============================================================================
PRAGMA foreign_keys = ON;

CREATE TABLE algeria_wilayas (
  code TEXT PRIMARY KEY,
  name_ar TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  is_transition_wilaya INTEGER NOT NULL DEFAULT 0,
  parent_wilaya_code TEXT,
  dataset_source TEXT NOT NULL,
  dataset_version TEXT NOT NULL,
  retrieved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE algeria_communes (
  code TEXT PRIMARY KEY,
  wilaya_code TEXT NOT NULL REFERENCES algeria_wilayas(code) ON DELETE RESTRICT,
  name_ar TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  dataset_source TEXT NOT NULL,
  dataset_version TEXT NOT NULL,
  retrieved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_algeria_communes_wilaya ON algeria_communes(wilaya_code);

ALTER TABLE addresses ADD COLUMN commune_code TEXT;
ALTER TABLE addresses ADD COLUMN postal_code TEXT;
ALTER TABLE addresses ADD COLUMN neighborhood_landmark TEXT;
ALTER TABLE addresses ADD COLUMN updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE delivery_providers ADD COLUMN config_version TEXT NOT NULL DEFAULT 'v1';
ALTER TABLE delivery_providers ADD COLUMN updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE delivery_zones ADD COLUMN stop_desk_address TEXT;
ALTER TABLE delivery_zones ADD COLUMN config_version TEXT NOT NULL DEFAULT 'v1';
ALTER TABLE delivery_zones ADD COLUMN updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE orders ADD COLUMN is_guest INTEGER NOT NULL DEFAULT 1;
ALTER TABLE orders ADD COLUMN guest_access_token_hash TEXT;
CREATE UNIQUE INDEX uniq_orders_guest_access_hash ON orders(guest_access_token_hash) WHERE guest_access_token_hash IS NOT NULL;
ALTER TABLE orders ADD COLUMN commune_code_snapshot TEXT;
ALTER TABLE orders ADD COLUMN postal_code_snapshot TEXT;
ALTER TABLE orders ADD COLUMN neighborhood_snapshot TEXT;
ALTER TABLE orders ADD COLUMN delivery_notes_snapshot TEXT;
ALTER TABLE orders ADD COLUMN delivery_provider_code_snapshot TEXT;
ALTER TABLE orders ADD COLUMN delivery_provider_name_snapshot TEXT;
ALTER TABLE orders ADD COLUMN pickup_point_snapshot TEXT;
ALTER TABLE orders ADD COLUMN delivery_config_version_snapshot TEXT;
ALTER TABLE orders ADD COLUMN privacy_accepted_version TEXT;
ALTER TABLE orders ADD COLUMN privacy_accepted_at TEXT;
ALTER TABLE orders ADD COLUMN cancellation_reason TEXT;
ALTER TABLE orders ADD COLUMN cancelled_by_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN cancelled_at TEXT;

CREATE TABLE order_confirmation_attempts (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  staff_user_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('PHONE', 'WHATSAPP', 'SMS', 'OTHER')),
  outcome TEXT NOT NULL CHECK (outcome IN ('CONFIRMED', 'NO_ANSWER', 'CALLBACK_REQUESTED', 'CUSTOMER_CANCELLED', 'INVALID_NUMBER')),
  notes TEXT,
  attempted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_order_conf_attempts_order ON order_confirmation_attempts(order_id, attempted_at DESC);
