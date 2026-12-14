-- AFAF EL ASLI — Migration 0007 (PostgreSQL 16+)
-- Phase 8: Database-Level Audit Log Immutability Triggers & Reporting Performance Indexes
-- Zero card PAN/CVV/PIN columns.

BEGIN;

-- 1. Database-level append-only protection on audit_logs
-- Prevents ordinary application connections from executing UPDATE or DELETE on existing audit entries.
-- Note: Production DB provisioning must ALSO revoke UPDATE, DELETE, and TRUNCATE on audit_logs
-- from the application database role (see docs/POSTGRESQL_SETUP_AND_VALIDATION.md).
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_LOG_IMMUTABLE: audit_logs is strictly append-only; UPDATE and DELETE are forbidden'
    USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_update
  BEFORE UPDATE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_audit_logs_no_delete ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_delete
  BEFORE DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

-- 2. Reporting & operational query performance indexes (Phase 8)
CREATE INDEX IF NOT EXISTS idx_orders_status_created_at ON orders (order_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_payment_method_status ON orders (payment_method, order_status);
CREATE INDEX IF NOT EXISTS idx_orders_customer_created_at ON orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_product_variant ON order_items (product_id, variant_id);
CREATE INDEX IF NOT EXISTS idx_shipments_status_cod ON shipments (status, cod_collection_status);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_status_recon ON payment_attempts (status, reconciliation_status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created ON audit_logs (action, created_at DESC);

COMMIT;
