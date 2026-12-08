-- ============================================================================
-- AFAF EL ASLI — SQLite 3.40 Mirror for Migration 0002 (Phase 3)
-- Note: SQLite ALTER TABLE ADD COLUMN cannot add inline UNIQUE; unique indexes
-- provide identical enforcement.
-- ============================================================================
PRAGMA foreign_keys = ON;

ALTER TABLE inventory_movements ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX uniq_inv_movements_idem ON inventory_movements(idempotency_key) WHERE idempotency_key IS NOT NULL;

ALTER TABLE stock_reservations ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX uniq_stock_res_idem ON stock_reservations(idempotency_key) WHERE idempotency_key IS NOT NULL;

ALTER TABLE carts ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MERGED'));
ALTER TABLE carts ADD COLUMN merged_into_cart_id TEXT REFERENCES carts(id) ON DELETE SET NULL;
ALTER TABLE carts ADD COLUMN merged_at TEXT;

CREATE UNIQUE INDEX uniq_active_customer_cart
  ON carts(customer_id)
  WHERE customer_id IS NOT NULL AND status = 'ACTIVE';

ALTER TABLE wishlists ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MERGED'));
ALTER TABLE wishlists ADD COLUMN merged_into_wishlist_id TEXT REFERENCES wishlists(id) ON DELETE SET NULL;
ALTER TABLE wishlists ADD COLUMN merged_at TEXT;

CREATE UNIQUE INDEX uniq_active_customer_wishlist
  ON wishlists(customer_id)
  WHERE customer_id IS NOT NULL AND status = 'ACTIVE';

CREATE UNIQUE INDEX uniq_wishlist_product_null_variant
  ON wishlist_items(wishlist_id, product_id)
  WHERE variant_id IS NULL;
