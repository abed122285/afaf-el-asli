-- ============================================================================
-- AFAF EL ASLI — Migration 0005: Phase 6 Multi-Provider Shipments, Tracking &
-- Durable Bilingual Notification Outbox
-- Extends delivery_providers, shipments, notifications; adds
-- shipment_tracking_events, notification_attempts, customer_notification_preferences.
-- ============================================================================

BEGIN;

-- 1. Extend delivery_providers with bilingual names, environment & capability metadata
ALTER TABLE delivery_providers
  ADD COLUMN name_ar VARCHAR(120),
  ADD COLUMN name_fr VARCHAR(120),
  ADD COLUMN environment VARCHAR(16) NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production')),
  ADD COLUMN capabilities_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN api_config_status VARCHAR(32) NOT NULL DEFAULT 'UNCONFIGURED',
  ADD COLUMN credential_status VARCHAR(32) NOT NULL DEFAULT 'MISSING',
  ADD COLUMN last_verified_at TIMESTAMPTZ,
  ADD COLUMN last_connected_at TIMESTAMPTZ;

-- 2. Extend shipments with normalized state machine, idempotency, tracking & COD collection separation
ALTER TABLE shipments
  DROP CONSTRAINT IF EXISTS shipments_status_check,
  ADD CONSTRAINT shipments_status_check CHECK (status IN (
    'NOT_CREATED', 'CREATION_PENDING', 'CREATION_FAILED', 'CREATED',
    'READY_FOR_PICKUP', 'PICKED_UP', 'IN_TRANSIT', 'AT_DESTINATION',
    'OUT_FOR_DELIVERY', 'AVAILABLE_AT_STOP_DESK', 'READY_AT_STOP_DESK',
    'DELIVERY_ATTEMPT_FAILED', 'DELIVERY_FAILED', 'DELIVERED',
    'RETURN_IN_PROGRESS', 'RETURNED', 'CANCELLED', 'UNKNOWN'
  )),
  ADD COLUMN public_tracking_reference VARCHAR(48) UNIQUE,
  ADD COLUMN provider_code VARCHAR(48),
  ADD COLUMN provider_shipment_reference VARCHAR(128),
  ADD COLUMN idempotency_key VARCHAR(128) UNIQUE,
  ADD COLUMN tracking_url TEXT,
  ADD COLUMN pickup_point_snapshot TEXT,
  ADD COLUMN address_snapshot TEXT,
  ADD COLUMN cod_requested_amount_centimes BIGINT CHECK (cod_requested_amount_centimes IS NULL OR cod_requested_amount_centimes >= 0),
  ADD COLUMN cod_collection_status VARCHAR(32) NOT NULL DEFAULT 'NOT_APPLICABLE' CHECK (cod_collection_status IN (
    'NOT_APPLICABLE', 'PENDING_COLLECTION', 'COLLECTED_BY_COURIER', 'REMITTED_TO_MERCHANT', 'DISCREPANCY'
  )),
  ADD COLUMN provider_raw_status VARCHAR(64),
  ADD COLUMN last_event_at TIMESTAMPTZ,
  ADD COLUMN cancellation_reason TEXT,
  ADD COLUMN cancelled_at TIMESTAMPTZ,
  ADD COLUMN created_by_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX uniq_shipment_provider_ref
  ON shipments(provider_code, provider_shipment_reference)
  WHERE provider_shipment_reference IS NOT NULL;

CREATE INDEX idx_shipments_order ON shipments(order_id, created_at DESC);

-- 3. Immutable shipment tracking & courier webhook event history
CREATE TABLE shipment_tracking_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  provider_code VARCHAR(48) NOT NULL,
  provider_event_id VARCHAR(128) NOT NULL,
  source VARCHAR(24) NOT NULL CHECK (source IN ('WEBHOOK', 'STATUS_QUERY', 'MANUAL', 'SYSTEM')),
  normalized_status VARCHAR(32) NOT NULL,
  provider_raw_status VARCHAR(64),
  event_occurred_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  location_text VARCHAR(200),
  note TEXT,
  actor_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  discrepancy_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  payload_redacted_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (provider_code, provider_event_id)
);
CREATE INDEX idx_ship_events_shipment ON shipment_tracking_events(shipment_id, event_occurred_at ASC);

-- 4. Extend notifications into a durable transactional outbox
ALTER TABLE notifications
  DROP CONSTRAINT IF EXISTS notifications_status_check,
  ADD CONSTRAINT notifications_status_check CHECK (status IN (
    'QUEUED', 'SENDING', 'ACCEPTED_BY_PROVIDER', 'DELIVERED',
    'FAILED', 'REQUIRES_REVIEW', 'SKIPPED_NO_CONSENT', 'SENT'
  )),
  ADD COLUMN idempotency_key VARCHAR(128) UNIQUE,
  ADD COLUMN provider_code VARCHAR(48),
  ADD COLUMN provider_message_ref VARCHAR(128),
  ADD COLUMN payload_vars_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN max_attempts INT NOT NULL DEFAULT 3 CHECK (max_attempts > 0),
  ADD COLUMN next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN accepted_at TIMESTAMPTZ,
  ADD COLUMN delivered_at TIMESTAMPTZ,
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX idx_notifications_outbox ON notifications(status, next_retry_at);

-- 5. Immutable notification delivery attempt ledger
CREATE TABLE notification_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  attempt_number INT NOT NULL CHECK (attempt_number > 0),
  provider_code VARCHAR(48) NOT NULL,
  outcome VARCHAR(32) NOT NULL CHECK (outcome IN ('ACCEPTED_BY_PROVIDER', 'TEMPORARY_FAILURE', 'PERMANENT_FAILURE', 'PROVIDER_DISABLED')),
  provider_message_ref VARCHAR(128),
  error_sanitized TEXT,
  is_permanent_failure BOOLEAN NOT NULL DEFAULT FALSE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_notif_attempts_notif ON notification_attempts(notification_id, attempt_number ASC);

-- 6. Customer transactional & marketing channel preferences
CREATE TABLE customer_notification_preferences (
  customer_id UUID PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  allow_whatsapp_transactional BOOLEAN NOT NULL DEFAULT TRUE,
  allow_email_transactional BOOLEAN NOT NULL DEFAULT TRUE,
  allow_sms_transactional BOOLEAN NOT NULL DEFAULT TRUE,
  marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
