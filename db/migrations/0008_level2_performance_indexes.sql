-- ============================================================================
-- AFAF EL ASLI (عفاف الأصلي) — Migration 0008: Level 2 Performance Indexes
-- Target Engine: Supabase PostgreSQL 17 (PostgreSQL 16+ compatible)
-- Idempotent: Every statement uses CREATE INDEX IF NOT EXISTS.
-- Note: For zero-downtime execution on large live production tables, each
--       index can alternatively be created outside a transaction block using
--       CREATE INDEX CONCURRENTLY IF NOT EXISTS.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Orders Dashboard, COD Confirmation Queue & Order Lifecycle Hot Paths
-- ----------------------------------------------------------------------------

-- Partial index for the COD call-center confirmation queue:
-- Accelerates pending COD order triage without indexing completed/cancelled orders.
CREATE INDEX IF NOT EXISTS idx_orders_cod_pending_confirmation
  ON orders (created_at DESC)
  WHERE payment_method = 'COD' AND order_status = 'PENDING_CONFIRMATION';

-- Composite index for wilaya-level order analytics & operational filtering
-- (used by admin_report_orders GROUP BY wilaya_code_snapshot and status filters).
CREATE INDEX IF NOT EXISTS idx_orders_wilaya_status_created
  ON orders (wilaya_code_snapshot, order_status, created_at DESC);

-- Missing FK + chronological index on order_status_history
-- (used by loadFullOrderPg: WHERE order_id = $1 ORDER BY created_at ASC).
CREATE INDEX IF NOT EXISTS idx_order_status_history_order_created
  ON order_status_history (order_id, created_at ASC);

-- Partial composite index for active stock reservations lookup during order
-- cancellation and verified payment failure release (FOR UPDATE lock scan).
CREATE INDEX IF NOT EXISTS idx_stock_reservations_order_active
  ON stock_reservations (order_id, variant_id)
  WHERE status = 'ACTIVE';

-- ----------------------------------------------------------------------------
-- 2. Storefront Published Catalog, Active Variants & Media Lookups
-- ----------------------------------------------------------------------------

-- Partial index for storefront published catalog listings by category
-- (excludes DRAFT and ARCHIVED products from the hot storefront index).
CREATE INDEX IF NOT EXISTS idx_products_published_category_created
  ON products (category_id, created_at DESC)
  WHERE status = 'PUBLISHED';

-- Partial composite index for active product variants by product, color, and size
-- (accelerates storefront PDP variant matrices and active low-stock scans).
CREATE INDEX IF NOT EXISTS idx_product_variants_active_product
  ON product_variants (product_id, color_code, abaya_size)
  WHERE is_active = TRUE;

-- Missing FK + ordering index on product_media for PDP gallery rendering.
CREATE INDEX IF NOT EXISTS idx_product_media_product_sort
  ON product_media (product_id, sort_order ASC);

-- ----------------------------------------------------------------------------
-- 3. Durable Notification Outbox (SKIP LOCKED Worker & Ops Alerts)
-- ----------------------------------------------------------------------------

-- Partial composite index tailored to notif_claim_batch_tx:
-- WHERE status = 'QUEUED'
--   AND (next_retry_at IS NULL OR next_retry_at <= NOW())
-- ORDER BY created_at ASC LIMIT $1 FOR UPDATE SKIP LOCKED
-- Keeps the worker scan compact by excluding historical SENT/DELIVERED rows.
CREATE INDEX IF NOT EXISTS idx_notifications_outbox_pending_claim
  ON notifications (next_retry_at ASC, created_at ASC)
  WHERE status = 'QUEUED';

-- Partial index for operational readiness checks & dashboard alerts
-- (WHERE status IN ('FAILED', 'REQUIRES_REVIEW')).
CREATE INDEX IF NOT EXISTS idx_notifications_attention_created
  ON notifications (created_at DESC)
  WHERE status IN ('FAILED', 'REQUIRES_REVIEW');

-- Partial lookup index for provider delivery webhook reconciliation
-- (WHERE provider_message_ref = $1 FOR UPDATE).
CREATE INDEX IF NOT EXISTS idx_notifications_provider_ref
  ON notifications (provider_message_ref)
  WHERE provider_message_ref IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. Append-Only Audit Logs Investigation & Correlation Indexes
-- ----------------------------------------------------------------------------

-- Composite index for entity-level audit trails (entity_type + entity_id + recency).
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_created
  ON audit_logs (entity_type, entity_id, created_at DESC);

-- Partial FK index for staff actor audit queries (WHERE actor_staff_id = $1).
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
  ON audit_logs (actor_staff_id, created_at DESC)
  WHERE actor_staff_id IS NOT NULL;

-- Partial index for distributed request correlation lookups.
CREATE INDEX IF NOT EXISTS idx_audit_logs_correlation
  ON audit_logs (correlation_id)
  WHERE correlation_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 5. Verified Reviews Moderation Queue & Storefront Covering Index
-- ----------------------------------------------------------------------------

-- Composite index for admin moderation queue (PENDING, FLAGGED, REJECTED, HIDDEN).
CREATE INDEX IF NOT EXISTS idx_reviews_moderation_queue
  ON reviews (moderation_status, created_at DESC);

-- Partial covering index (Index-Only Scan) for storefront approved product reviews
-- and AVG(rating) / COUNT(*) aggregates per product.
CREATE INDEX IF NOT EXISTS idx_reviews_product_approved
  ON reviews (product_id, created_at DESC)
  INCLUDE (rating)
  WHERE moderation_status = 'APPROVED';

-- ----------------------------------------------------------------------------
-- 6. Delivery Serviceability & Payment Event Foreign Key Hot Paths
-- ----------------------------------------------------------------------------

-- Partial composite index for active Algeria delivery zone quotes
-- (used by lookupDeliveryQuotesPg: WHERE wilaya_code = $1 AND is_active = TRUE).
CREATE INDEX IF NOT EXISTS idx_delivery_zones_active_wilaya_commune
  ON delivery_zones (wilaya_code, commune_code)
  WHERE is_active = TRUE;

-- Missing FK + chronological index on payment_events
-- (used by loadPaymentDetailPg: WHERE payment_attempt_id = $1 ORDER BY received_at ASC).
CREATE INDEX IF NOT EXISTS idx_payment_events_attempt_received
  ON payment_events (payment_attempt_id, received_at ASC);

COMMIT;
