-- ============================================================================
-- AFAF EL ASLI — Rollback for Migration 0002
-- Reverts Phase 3 constraints, indexes, and columns safely.
-- ============================================================================

BEGIN;

DROP INDEX IF EXISTS uniq_wishlist_product_null_variant;
DROP INDEX IF EXISTS uniq_active_customer_wishlist;
ALTER TABLE wishlists
  DROP CONSTRAINT IF EXISTS chk_wishlists_owner_exclusive,
  DROP COLUMN IF EXISTS merged_at,
  DROP COLUMN IF EXISTS merged_into_wishlist_id,
  DROP COLUMN IF EXISTS status;

DROP INDEX IF EXISTS uniq_active_customer_cart;
ALTER TABLE carts
  DROP CONSTRAINT IF EXISTS chk_carts_owner_exclusive,
  DROP COLUMN IF EXISTS merged_at,
  DROP COLUMN IF EXISTS merged_into_cart_id,
  DROP COLUMN IF EXISTS status;

ALTER TABLE stock_reservations
  DROP COLUMN IF EXISTS idempotency_key;

ALTER TABLE inventory_movements
  DROP COLUMN IF EXISTS idempotency_key;

COMMIT;
