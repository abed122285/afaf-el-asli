-- AFAF EL ASLI — Migration 0007 SQLite Compatibility Mirror
-- Enforces database-level append-only immutability on audit_logs and adds reporting indexes.

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_LOG_IMMUTABLE: UPDATE on audit_logs is forbidden');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_LOG_IMMUTABLE: DELETE on audit_logs is forbidden');
END;

CREATE INDEX IF NOT EXISTS idx_orders_status_created_at ON orders (order_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_payment_method_status ON orders (payment_method, order_status);
CREATE INDEX IF NOT EXISTS idx_orders_customer_created_at ON orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_product_variant ON order_items (product_id, variant_id);
CREATE INDEX IF NOT EXISTS idx_shipments_status_cod ON shipments (status, cod_collection_status);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_status_recon ON payment_attempts (status, reconciliation_status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created ON audit_logs (action, created_at DESC);
