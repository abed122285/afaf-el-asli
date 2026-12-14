-- ============================================================================
-- AFAF EL ASLI — Migration 0004: Phase 5 Payment Abstraction & Reconciliation
-- Extends existing payment_attempts and payment_events; adds immutable
-- payment_status_history and payment_reconciliations.
-- Security Rule: ZERO card PAN, CVV/CVC, expiry, or PIN columns.
-- ============================================================================

BEGIN;

-- 1. Extend payment_attempts with environment separation, merchant ref, sanitized failure & reconciliation status
ALTER TABLE payment_attempts
  DROP CONSTRAINT IF EXISTS payment_attempts_status_check,
  ADD CONSTRAINT payment_attempts_status_check CHECK (status IN (
    'CREATED', 'UNPAID', 'INITIATED', 'PENDING', 'SUCCEEDED', 'FAILED',
    'CANCELLED', 'EXPIRED', 'UNKNOWN', 'REFUND_PENDING', 'REFUNDED', 'PARTIALLY_REFUNDED'
  )),
  ADD COLUMN environment VARCHAR(16) NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production')),
  ADD COLUMN merchant_reference VARCHAR(128),
  ADD COLUMN verified_at TIMESTAMPTZ,
  ADD COLUMN failure_code VARCHAR(64),
  ADD COLUMN failure_message_sanitized TEXT,
  ADD COLUMN reconciliation_status VARCHAR(32) NOT NULL DEFAULT 'PENDING' CHECK (reconciliation_status IN (
    'MATCHED', 'PENDING', 'MISMATCH', 'MISSING_PROVIDER_TRANSACTION',
    'MISSING_LOCAL_TRANSACTION', 'REQUIRES_REVIEW'
  ));

CREATE UNIQUE INDEX uniq_payment_provider_ref
  ON payment_attempts(provider, provider_reference)
  WHERE provider_reference IS NOT NULL;

CREATE INDEX idx_payment_attempts_order ON payment_attempts(order_id, created_at DESC);

-- 2. Extend payment_events with verification protocol & discrepancy tracking
ALTER TABLE payment_events
  ADD COLUMN verification_method VARCHAR(48),
  ADD COLUMN mismatch_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN discrepancy_reason TEXT;

-- 3. Immutable payment status history ledger
CREATE TABLE payment_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_attempt_id UUID NOT NULL REFERENCES payment_attempts(id) ON DELETE RESTRICT,
  from_status VARCHAR(24),
  to_status VARCHAR(24) NOT NULL,
  source VARCHAR(32) NOT NULL CHECK (source IN ('SYSTEM', 'NOTIFICATION', 'STATUS_QUERY', 'ADMIN_RECONCILE')),
  actor_id UUID,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_payment_status_history_attempt ON payment_status_history(payment_attempt_id, created_at ASC);

-- 4. Payment reconciliation & discrepancy review ledger
CREATE TABLE payment_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_attempt_id UUID REFERENCES payment_attempts(id) ON DELETE RESTRICT,
  order_id UUID REFERENCES orders(id) ON DELETE RESTRICT,
  provider VARCHAR(48) NOT NULL,
  provider_reference VARCHAR(128),
  merchant_reference VARCHAR(128),
  expected_amount_centimes BIGINT,
  actual_provider_amount_centimes BIGINT,
  expected_currency CHAR(3) DEFAULT 'DZD',
  actual_provider_currency CHAR(3),
  reconciliation_status VARCHAR(32) NOT NULL CHECK (reconciliation_status IN (
    'MATCHED', 'PENDING', 'MISMATCH', 'MISSING_PROVIDER_TRANSACTION',
    'MISSING_LOCAL_TRANSACTION', 'REQUIRES_REVIEW'
  )),
  discrepancy_reason TEXT,
  review_status VARCHAR(24) NOT NULL DEFAULT 'OPEN' CHECK (review_status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED')),
  reviewed_by_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  notes TEXT,
  reconciled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_payment_reconciliations_status ON payment_reconciliations(reconciliation_status, reconciled_at DESC);

COMMIT;
