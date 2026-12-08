-- ============================================================================
-- AFAF EL ASLI — Rollback for Migration 0004 (Phase 5)
-- ============================================================================

BEGIN;

DROP TABLE IF EXISTS payment_reconciliations CASCADE;
DROP TABLE IF EXISTS payment_status_history CASCADE;

ALTER TABLE payment_events
  DROP COLUMN IF EXISTS discrepancy_reason,
  DROP COLUMN IF EXISTS mismatch_flagged,
  DROP COLUMN IF EXISTS verification_method;

DROP INDEX IF EXISTS idx_payment_attempts_order;
DROP INDEX IF EXISTS uniq_payment_provider_ref;

ALTER TABLE payment_attempts
  DROP COLUMN IF EXISTS reconciliation_status,
  DROP COLUMN IF EXISTS failure_message_sanitized,
  DROP COLUMN IF EXISTS failure_code,
  DROP COLUMN IF EXISTS verified_at,
  DROP COLUMN IF EXISTS merchant_reference,
  DROP COLUMN IF EXISTS environment,
  DROP CONSTRAINT IF EXISTS payment_attempts_status_check,
  ADD CONSTRAINT payment_attempts_status_check CHECK (status IN (
    'UNPAID', 'INITIATED', 'PENDING', 'SUCCEEDED', 'FAILED',
    'CANCELLED', 'EXPIRED', 'REFUND_PENDING', 'REFUNDED', 'PARTIALLY_REFUNDED'
  ));

COMMIT;
