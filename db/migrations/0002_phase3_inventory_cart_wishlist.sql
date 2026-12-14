-- ============================================================================
-- AFAF EL ASLI — Migration 0002: Phase 3 Transactional Inventory, Cart & Wishlist
-- Adds idempotency keys for inventory operations, cart/wishlist ownership &
-- merge-status constraints, and NULL-safe wishlist deduplication index.
-- ============================================================================

BEGIN;

-- 1. Idempotency keys for safe repeated inventory movements & reservations
ALTER TABLE inventory_movements
  ADD COLUMN idempotency_key VARCHAR(128) UNIQUE;

ALTER TABLE stock_reservations
  ADD COLUMN idempotency_key VARCHAR(128) UNIQUE;

-- 2. Cart ownership, merge status & single active cart per customer
ALTER TABLE carts
  ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MERGED')),
  ADD COLUMN merged_into_cart_id UUID REFERENCES carts(id) ON DELETE SET NULL,
  ADD COLUMN merged_at TIMESTAMPTZ,
  ADD CONSTRAINT chk_carts_owner_exclusive CHECK (
    (customer_id IS NOT NULL AND guest_token IS NULL) OR
    (customer_id IS NULL AND guest_token IS NOT NULL)
  );

CREATE UNIQUE INDEX uniq_active_customer_cart
  ON carts(customer_id)
  WHERE customer_id IS NOT NULL AND status = 'ACTIVE';

-- 3. Wishlist ownership, merge status & NULL-safe variant deduplication
ALTER TABLE wishlists
  ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MERGED')),
  ADD COLUMN merged_into_wishlist_id UUID REFERENCES wishlists(id) ON DELETE SET NULL,
  ADD COLUMN merged_at TIMESTAMPTZ,
  ADD CONSTRAINT chk_wishlists_owner_exclusive CHECK (
    (customer_id IS NOT NULL AND guest_token IS NULL) OR
    (customer_id IS NULL AND guest_token IS NOT NULL)
  );

CREATE UNIQUE INDEX uniq_active_customer_wishlist
  ON wishlists(customer_id)
  WHERE customer_id IS NOT NULL AND status = 'ACTIVE';

CREATE UNIQUE INDEX uniq_wishlist_product_null_variant
  ON wishlist_items(wishlist_id, product_id)
  WHERE variant_id IS NULL;

COMMIT;
