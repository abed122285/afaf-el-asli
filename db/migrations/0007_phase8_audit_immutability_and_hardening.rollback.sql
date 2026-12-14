-- AFAF EL ASLI — Rollback 0007 (PostgreSQL 16+)
-- Reverts Phase 8 audit immutability triggers and reporting performance indexes.

BEGIN;

DROP INDEX IF EXISTS idx_audit_logs_action_created;
DROP INDEX IF EXISTS idx_payment_attempts_status_recon;
DROP INDEX IF EXISTS idx_shipments_status_cod;
DROP INDEX IF EXISTS idx_order_items_product_variant;
DROP INDEX IF EXISTS idx_orders_customer_created_at;
DROP INDEX IF EXISTS idx_orders_payment_method_status;
DROP INDEX IF EXISTS idx_orders_status_created_at;

DROP TRIGGER IF EXISTS trg_audit_logs_no_delete ON audit_logs;
DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit_logs;
DROP FUNCTION IF EXISTS prevent_audit_log_mutation();

COMMIT;
