-- ============================================================================
-- AFAF EL ASLI — SQLite 3.40 Mirror for Migration 0005 (Phase 6)
-- ============================================================================
PRAGMA foreign_keys = ON;

ALTER TABLE delivery_providers ADD COLUMN name_ar TEXT;
ALTER TABLE delivery_providers ADD COLUMN name_fr TEXT;
ALTER TABLE delivery_providers ADD COLUMN environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production'));
ALTER TABLE delivery_providers ADD COLUMN capabilities_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE delivery_providers ADD COLUMN api_config_status TEXT NOT NULL DEFAULT 'UNCONFIGURED';
ALTER TABLE delivery_providers ADD COLUMN credential_status TEXT NOT NULL DEFAULT 'MISSING';
ALTER TABLE delivery_providers ADD COLUMN last_verified_at TEXT;
ALTER TABLE delivery_providers ADD COLUMN last_connected_at TEXT;

ALTER TABLE shipments ADD COLUMN public_tracking_reference TEXT;
CREATE UNIQUE INDEX uniq_shipments_public_ref ON shipments(public_tracking_reference) WHERE public_tracking_reference IS NOT NULL;
ALTER TABLE shipments ADD COLUMN provider_code TEXT;
ALTER TABLE shipments ADD COLUMN provider_shipment_reference TEXT;
CREATE UNIQUE INDEX uniq_shipment_provider_ref ON shipments(provider_code, provider_shipment_reference) WHERE provider_shipment_reference IS NOT NULL;
ALTER TABLE shipments ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX uniq_shipments_idem ON shipments(idempotency_key) WHERE idempotency_key IS NOT NULL;
ALTER TABLE shipments ADD COLUMN tracking_url TEXT;
ALTER TABLE shipments ADD COLUMN pickup_point_snapshot TEXT;
ALTER TABLE shipments ADD COLUMN address_snapshot TEXT;
ALTER TABLE shipments ADD COLUMN cod_requested_amount_centimes INTEGER CHECK (cod_requested_amount_centimes IS NULL OR cod_requested_amount_centimes >= 0);
ALTER TABLE shipments ADD COLUMN cod_collection_status TEXT NOT NULL DEFAULT 'NOT_APPLICABLE';
ALTER TABLE shipments ADD COLUMN provider_raw_status TEXT;
ALTER TABLE shipments ADD COLUMN last_event_at TEXT;
ALTER TABLE shipments ADD COLUMN cancellation_reason TEXT;
ALTER TABLE shipments ADD COLUMN cancelled_at TEXT;
ALTER TABLE shipments ADD COLUMN created_by_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL;
CREATE INDEX idx_shipments_order ON shipments(order_id, created_at DESC);

CREATE TABLE shipment_tracking_events (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  provider_code TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('WEBHOOK', 'STATUS_QUERY', 'MANUAL', 'SYSTEM')),
  normalized_status TEXT NOT NULL,
  provider_raw_status TEXT,
  event_occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  location_text TEXT,
  note TEXT,
  actor_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  signature_verified INTEGER NOT NULL DEFAULT 0,
  discrepancy_flagged INTEGER NOT NULL DEFAULT 0,
  payload_redacted_json TEXT NOT NULL DEFAULT '{}',
  UNIQUE (provider_code, provider_event_id)
);
CREATE INDEX idx_ship_events_shipment ON shipment_tracking_events(shipment_id, event_occurred_at ASC);

ALTER TABLE notifications ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX uniq_notifications_idem ON notifications(idempotency_key) WHERE idempotency_key IS NOT NULL;
ALTER TABLE notifications ADD COLUMN provider_code TEXT;
ALTER TABLE notifications ADD COLUMN provider_message_ref TEXT;
ALTER TABLE notifications ADD COLUMN payload_vars_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE notifications ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE notifications ADD COLUMN next_retry_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00Z';
ALTER TABLE notifications ADD COLUMN accepted_at TEXT;
ALTER TABLE notifications ADD COLUMN delivered_at TEXT;
ALTER TABLE notifications ADD COLUMN updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX idx_notifications_outbox ON notifications(status, next_retry_at);

CREATE TABLE notification_attempts (
  id TEXT PRIMARY KEY,
  notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  provider_code TEXT NOT NULL,
  outcome TEXT NOT NULL,
  provider_message_ref TEXT,
  error_sanitized TEXT,
  is_permanent_failure INTEGER NOT NULL DEFAULT 0,
  attempted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_notif_attempts_notif ON notification_attempts(notification_id, attempt_number ASC);

CREATE TABLE customer_notification_preferences (
  customer_id TEXT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  allow_whatsapp_transactional INTEGER NOT NULL DEFAULT 1,
  allow_email_transactional INTEGER NOT NULL DEFAULT 1,
  allow_sms_transactional INTEGER NOT NULL DEFAULT 1,
  marketing_opt_in INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
