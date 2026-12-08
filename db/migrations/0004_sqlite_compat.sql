-- ============================================================================
-- AFAF EL ASLI — SQLite 3.40 Mirror for Migration 0004 (Phase 5)
-- ============================================================================
PRAGMA foreign_keys = ON;

ALTER TABLE payment_attempts ADD COLUMN environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production'));
ALTER TABLE payment_attempts ADD COLUMN merchant_reference TEXT;
ALTER TABLE payment_attempts ADD COLUMN verified_at TEXT;
ALTER TABLE payment_attempts ADD COLUMN failure_code TEXT;
ALTER TABLE payment_attempts ADD COLUMN failure_message_sanitized TEXT;
ALTER TABLE payment_attempts ADD COLUMN reconciliation_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (reconciliation_status IN (
  'MATCHED', 'PENDING', 'MISMATCH', 'MISSING_PROVIDER_TRANSACTION',
  'MISSING_LOCAL_TRANSACTION', 'REQUIRES_REVIEW'
));

CREATE UNIQUE INDEX uniq_payment_provider_ref
  ON payment_attempts(provider, provider_reference)
  WHERE provider_reference IS NOT NULL;

CREATE INDEX idx_payment_attempts_order ON payment_attempts(order_id, created_at DESC);

ALTER TABLE payment_events ADD COLUMN verification_method TEXT;
ALTER TABLE payment_events ADD COLUMN mismatch_flagged INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payment_events ADD COLUMN discrepancy_reason TEXT;

CREATE TABLE payment_status_history (
  id TEXT PRIMARY KEY,
  payment_attempt_id TEXT NOT NULL REFERENCES payment_attempts(id) ON DELETE RESTRICT,
  from_status TEXT,
  to_status TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('SYSTEM', 'NOTIFICATION', 'STATUS_QUERY', 'ADMIN_RECONCILE')),
  actor_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_payment_status_history_attempt ON payment_status_history(payment_attempt_id, created_at ASC);

CREATE TABLE payment_reconciliations (
  id TEXT PRIMARY KEY,
  payment_attempt_id TEXT REFERENCES payment_attempts(id) ON DELETE RESTRICT,
  order_id TEXT REFERENCES orders(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL,
  provider_reference TEXT,
  merchant_reference TEXT,
  expected_amount_centimes INTEGER,
  actual_provider_amount_centimes INTEGER,
  expected_currency TEXT DEFAULT 'DZD',
  actual_provider_currency TEXT,
  reconciliation_status TEXT NOT NULL CHECK (reconciliation_status IN (
    'MATCHED', 'PENDING', 'MISMATCH', 'MISSING_PROVIDER_TRANSACTION',
    'MISSING_LOCAL_TRANSACTION', 'REQUIRES_REVIEW'
  )),
  discrepancy_reason TEXT,
  review_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (review_status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED')),
  reviewed_by_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  notes TEXT,
  reconciled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_payment_reconciliations_status ON payment_reconciliations(reconciliation_status, reconciled_at DESC);
