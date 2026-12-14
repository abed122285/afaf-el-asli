-- ============================================================================
-- AFAF EL ASLI — Rollback for Migration 0005 (Phase 6)
-- ============================================================================

BEGIN;

DROP TABLE IF EXISTS customer_notification_preferences CASCADE;
DROP TABLE IF EXISTS notification_attempts CASCADE;

DROP INDEX IF EXISTS idx_notifications_outbox;
ALTER TABLE notifications
  DROP COLUMN IF EXISTS updated_at,
  DROP COLUMN IF EXISTS delivered_at,
  DROP COLUMN IF EXISTS accepted_at,
  DROP COLUMN IF EXISTS next_retry_at,
  DROP COLUMN IF EXISTS max_attempts,
  DROP COLUMN IF EXISTS payload_vars_json,
  DROP COLUMN IF EXISTS provider_message_ref,
  DROP COLUMN IF EXISTS provider_code,
  DROP COLUMN IF EXISTS idempotency_key,
  DROP CONSTRAINT IF EXISTS notifications_status_check,
  ADD CONSTRAINT notifications_status_check CHECK (status IN ('QUEUED', 'SENT', 'FAILED', 'SKIPPED_NO_CONSENT'));

DROP TABLE IF EXISTS shipment_tracking_events CASCADE;

DROP INDEX IF EXISTS idx_shipments_order;
DROP INDEX IF EXISTS uniq_shipment_provider_ref;
ALTER TABLE shipments
  DROP COLUMN IF EXISTS created_by_staff_id,
  DROP COLUMN IF EXISTS cancelled_at,
  DROP COLUMN IF EXISTS cancellation_reason,
  DROP COLUMN IF EXISTS last_event_at,
  DROP COLUMN IF EXISTS provider_raw_status,
  DROP COLUMN IF EXISTS cod_collection_status,
  DROP COLUMN IF EXISTS cod_requested_amount_centimes,
  DROP COLUMN IF EXISTS address_snapshot,
  DROP COLUMN IF EXISTS pickup_point_snapshot,
  DROP COLUMN IF EXISTS tracking_url,
  DROP COLUMN IF EXISTS idempotency_key,
  DROP COLUMN IF EXISTS provider_shipment_reference,
  DROP COLUMN IF EXISTS provider_code,
  DROP COLUMN IF EXISTS public_tracking_reference,
  DROP CONSTRAINT IF EXISTS shipments_status_check,
  ADD CONSTRAINT shipments_status_check CHECK (status IN (
    'CREATED', 'PICKED_UP', 'IN_TRANSIT', 'READY_AT_STOP_DESK',
    'DELIVERED', 'DELIVERY_FAILED', 'RETURNED'
  ));

ALTER TABLE delivery_providers
  DROP COLUMN IF EXISTS last_connected_at,
  DROP COLUMN IF EXISTS last_verified_at,
  DROP COLUMN IF EXISTS credential_status,
  DROP COLUMN IF EXISTS api_config_status,
  DROP COLUMN IF EXISTS capabilities_json,
  DROP COLUMN IF EXISTS environment,
  DROP COLUMN IF EXISTS name_fr,
  DROP COLUMN IF EXISTS name_ar;

COMMIT;
