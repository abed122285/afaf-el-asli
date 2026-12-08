-- ============================================================================
-- AFAF EL ASLI — Rollback for Migration 0003 (Phase 4)
-- Reverts Phase 4 tables and columns in safe reverse dependency order.
-- ============================================================================

BEGIN;

DROP TABLE IF EXISTS order_confirmation_attempts CASCADE;

ALTER TABLE orders
  DROP COLUMN IF EXISTS cancelled_at,
  DROP COLUMN IF EXISTS cancelled_by_staff_id,
  DROP COLUMN IF EXISTS cancellation_reason,
  DROP COLUMN IF EXISTS privacy_accepted_at,
  DROP COLUMN IF EXISTS privacy_accepted_version,
  DROP COLUMN IF EXISTS delivery_config_version_snapshot,
  DROP COLUMN IF EXISTS pickup_point_snapshot,
  DROP COLUMN IF EXISTS delivery_provider_name_snapshot,
  DROP COLUMN IF EXISTS delivery_provider_code_snapshot,
  DROP COLUMN IF EXISTS delivery_notes_snapshot,
  DROP COLUMN IF EXISTS neighborhood_snapshot,
  DROP COLUMN IF EXISTS postal_code_snapshot,
  DROP COLUMN IF EXISTS commune_code_snapshot,
  DROP COLUMN IF EXISTS guest_access_token_hash,
  DROP COLUMN IF EXISTS is_guest;

ALTER TABLE delivery_zones
  DROP COLUMN IF EXISTS updated_at,
  DROP COLUMN IF EXISTS config_version,
  DROP COLUMN IF EXISTS stop_desk_address,
  DROP CONSTRAINT IF EXISTS delivery_zones_wilaya_code_check,
  ADD CONSTRAINT delivery_zones_wilaya_code_check CHECK (wilaya_code ~ '^(0[1-9]|[1-4][0-9]|5[0-8])$');

ALTER TABLE delivery_providers
  DROP COLUMN IF EXISTS updated_at,
  DROP COLUMN IF EXISTS config_version;

ALTER TABLE addresses
  DROP COLUMN IF EXISTS updated_at,
  DROP COLUMN IF EXISTS neighborhood_landmark,
  DROP COLUMN IF EXISTS postal_code,
  DROP COLUMN IF EXISTS commune_code,
  DROP CONSTRAINT IF EXISTS addresses_wilaya_code_check,
  ADD CONSTRAINT addresses_wilaya_code_check CHECK (wilaya_code ~ '^(0[1-9]|[1-4][0-9]|5[0-8])$');

DROP TABLE IF EXISTS algeria_communes CASCADE;
DROP TABLE IF EXISTS algeria_wilayas CASCADE;

COMMIT;
