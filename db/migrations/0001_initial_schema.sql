-- ============================================================================
-- AFAF EL ASLI (عفاف الأصلي) — Migration 0001: Initial Normalized Schema
-- Target Engine: PostgreSQL 16+
-- Monetary Rule: Exact BIGINT minor units (*_centimes; 100 = 1.00 DZD). No floats.
-- Security Rule: ZERO card PAN / CVV / expiry columns.
-- ============================================================================

BEGIN;

-- 1. RBAC & Staff Authentication
CREATE TABLE roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(48) NOT NULL UNIQUE,
  name_ar VARCHAR(120) NOT NULL,
  name_fr VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(64) NOT NULL UNIQUE,
  description VARCHAR(255) NOT NULL
);

CREATE TABLE role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE staff_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_encrypted TEXT,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE staff_user_roles (
  staff_user_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (staff_user_id, role_id)
);

CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_type VARCHAR(16) NOT NULL CHECK (actor_type IN ('STAFF', 'CUSTOMER')),
  actor_id UUID NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  ip_address VARCHAR(64),
  user_agent VARCHAR(512),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_sessions_actor ON sessions(actor_type, actor_id);

-- 2. Customers & Algerian Addresses
CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE,
  phone_e164 VARCHAR(24) NOT NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  password_hash TEXT,
  preferred_locale VARCHAR(5) NOT NULL DEFAULT 'ar' CHECK (preferred_locale IN ('ar', 'fr')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label VARCHAR(80),
  recipient_name VARCHAR(160) NOT NULL,
  phone_e164 VARCHAR(24) NOT NULL,
  wilaya_code CHAR(2) NOT NULL CHECK (wilaya_code ~ '^(0[1-9]|[1-4][0-9]|5[0-8])$'),
  commune_name VARCHAR(120) NOT NULL,
  street_line TEXT NOT NULL,
  delivery_notes TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_addresses_customer ON addresses(customer_id);

-- 3. Catalog, Bilingual Translations, Variants & Media
CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(64) NOT NULL UNIQUE CHECK (slug IN ('abayas', 'hijabs')),
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE category_translations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  locale VARCHAR(5) NOT NULL CHECK (locale IN ('ar', 'fr')),
  name VARCHAR(120) NOT NULL,
  description TEXT,
  UNIQUE (category_id, locale)
);

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  slug VARCHAR(160) NOT NULL UNIQUE,
  status VARCHAR(24) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  base_price_centimes BIGINT NOT NULL CHECK (base_price_centimes >= 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'DZD' CHECK (currency_code = 'DZD'),
  has_verified_details BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_products_category_status ON products(category_id, status);

CREATE TABLE product_translations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  locale VARCHAR(5) NOT NULL CHECK (locale IN ('ar', 'fr')),
  name VARCHAR(200) NOT NULL,
  short_description TEXT,
  description TEXT,
  fabric_details TEXT,
  care_instructions TEXT,
  search_normalized TEXT NOT NULL DEFAULT '',
  UNIQUE (product_id, locale)
);

CREATE TABLE product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku VARCHAR(64) NOT NULL UNIQUE,
  color_code VARCHAR(32) NOT NULL,
  color_hex CHAR(7),
  color_name_ar VARCHAR(80) NOT NULL,
  color_name_fr VARCHAR(80) NOT NULL,
  abaya_size SMALLINT CHECK (abaya_size IS NULL OR abaya_size IN (40, 42, 44, 46, 48, 50, 52)),
  attributes_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  price_override_centimes BIGINT CHECK (price_override_centimes IS NULL OR price_override_centimes >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_variants_product ON product_variants(product_id);

CREATE TABLE product_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  color_code VARCHAR(32),
  media_type VARCHAR(16) NOT NULL CHECK (media_type IN ('IMAGE', 'DETAIL_IMAGE', 'VIDEO', 'SEQ_360')),
  storage_key TEXT NOT NULL,
  alt_ar VARCHAR(255) NOT NULL DEFAULT '',
  alt_fr VARCHAR(255) NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  is_verified_authentic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Transactional Inventory & Immutable Movements
CREATE TABLE variant_inventory (
  variant_id UUID PRIMARY KEY REFERENCES product_variants(id) ON DELETE CASCADE,
  on_hand INT NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved INT NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  low_stock_threshold INT NOT NULL DEFAULT 3 CHECK (low_stock_threshold >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (reserved <= on_hand)
);

CREATE TABLE inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  movement_type VARCHAR(32) NOT NULL CHECK (
    movement_type IN ('RESTOCK', 'ADJUSTMENT', 'RESERVE', 'RELEASE', 'SALE_DEDUCT', 'RETURN_INSPECTED')
  ),
  quantity_delta INT NOT NULL,
  before_on_hand INT NOT NULL,
  after_on_hand INT NOT NULL,
  before_reserved INT NOT NULL,
  after_reserved INT NOT NULL,
  reason TEXT NOT NULL,
  order_id UUID,
  actor_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_inv_movements_variant ON inventory_movements(variant_id, created_at DESC);

CREATE TABLE stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  order_id UUID,
  cart_id UUID,
  quantity INT NOT NULL CHECK (quantity > 0),
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CONSUMED', 'RELEASED', 'EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_reservations_active ON stock_reservations(status, expires_at);

-- 5. Carts & Wishlists (Guest & Customer)
CREATE TABLE carts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  guest_token VARCHAR(128) UNIQUE,
  locale VARCHAR(5) NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'fr')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id UUID NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  quantity INT NOT NULL CHECK (quantity > 0),
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cart_id, variant_id)
);

CREATE TABLE wishlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES customers(id) ON DELETE CASCADE,
  guest_token VARCHAR(128) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE wishlist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_id UUID NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (wishlist_id, product_id, variant_id)
);

-- 6. Delivery Providers & Configurable Serviceability Zones
CREATE TABLE delivery_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(48) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  adapter_type VARCHAR(32) NOT NULL DEFAULT 'MANUAL',
  supports_home BOOLEAN NOT NULL DEFAULT TRUE,
  supports_stop_desk BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE delivery_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES delivery_providers(id) ON DELETE CASCADE,
  wilaya_code CHAR(2) NOT NULL CHECK (wilaya_code ~ '^(0[1-9]|[1-4][0-9]|5[0-8])$'),
  commune_code VARCHAR(32) NOT NULL DEFAULT '*',
  commune_name VARCHAR(120) NOT NULL,
  home_serviceable BOOLEAN NOT NULL DEFAULT FALSE,
  stop_desk_serviceable BOOLEAN NOT NULL DEFAULT FALSE,
  stop_desk_office_name VARCHAR(160),
  home_fee_centimes BIGINT CHECK (home_fee_centimes IS NULL OR home_fee_centimes >= 0),
  stop_desk_fee_centimes BIGINT CHECK (stop_desk_fee_centimes IS NULL OR stop_desk_fee_centimes >= 0),
  estimated_days_min SMALLINT,
  estimated_days_max SMALLINT,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (provider_id, wilaya_code, commune_code)
);

-- 7. Orders, Snapshots, Status History, Payments & Shipments
CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_reference VARCHAR(32) NOT NULL UNIQUE,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  locale VARCHAR(5) NOT NULL CHECK (locale IN ('ar', 'fr')),
  currency_code CHAR(3) NOT NULL DEFAULT 'DZD' CHECK (currency_code = 'DZD'),
  payment_method VARCHAR(16) NOT NULL CHECK (payment_method IN ('COD', 'CIB', 'EDAHABIA')),
  order_status VARCHAR(32) NOT NULL CHECK (order_status IN (
    'PENDING_CONFIRMATION', 'PENDING_PAYMENT', 'PAYMENT_FAILED', 'PAID',
    'CONFIRMED', 'PROCESSING', 'READY_FOR_SHIPMENT', 'SHIPPED',
    'READY_AT_STOP_DESK', 'DELIVERED', 'DELIVERY_FAILED',
    'RETURN_REQUESTED', 'RETURNED', 'CANCELLED', 'REFUNDED'
  )),
  payment_status VARCHAR(24) NOT NULL CHECK (payment_status IN (
    'UNPAID', 'INITIATED', 'PENDING', 'SUCCEEDED', 'FAILED',
    'CANCELLED', 'EXPIRED', 'REFUND_PENDING', 'REFUNDED', 'PARTIALLY_REFUNDED'
  )),
  subtotal_centimes BIGINT NOT NULL CHECK (subtotal_centimes >= 0),
  delivery_fee_centimes BIGINT NOT NULL CHECK (delivery_fee_centimes >= 0),
  total_centimes BIGINT NOT NULL CHECK (total_centimes = subtotal_centimes + delivery_fee_centimes),
  customer_name_snapshot VARCHAR(160) NOT NULL,
  customer_phone_snapshot VARCHAR(24) NOT NULL,
  customer_email_snapshot VARCHAR(255),
  wilaya_code_snapshot CHAR(2) NOT NULL,
  commune_snapshot VARCHAR(120) NOT NULL,
  address_snapshot TEXT NOT NULL,
  delivery_service_type VARCHAR(16) NOT NULL CHECK (delivery_service_type IN ('HOME', 'STOP_DESK')),
  cgv_accepted_version VARCHAR(32) NOT NULL,
  cgv_accepted_at TIMESTAMPTZ NOT NULL,
  cod_confirmation_attempts INT NOT NULL DEFAULT 0,
  confirmed_by_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_orders_status ON orders(order_status, created_at DESC);

CREATE TABLE order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL,
  sku_snapshot VARCHAR(64) NOT NULL,
  product_name_ar_snapshot VARCHAR(200) NOT NULL,
  product_name_fr_snapshot VARCHAR(200) NOT NULL,
  color_snapshot VARCHAR(80) NOT NULL,
  size_or_attr_snapshot VARCHAR(120) NOT NULL,
  unit_price_centimes BIGINT NOT NULL CHECK (unit_price_centimes >= 0),
  quantity INT NOT NULL CHECK (quantity > 0),
  line_total_centimes BIGINT NOT NULL CHECK (line_total_centimes = unit_price_centimes * quantity)
);
CREATE INDEX idx_order_items_order ON order_items(order_id);

CREATE TABLE order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status VARCHAR(32),
  to_status VARCHAR(32) NOT NULL,
  actor_type VARCHAR(16) NOT NULL CHECK (actor_type IN ('SYSTEM', 'STAFF', 'CUSTOMER', 'PROVIDER')),
  actor_id UUID,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  provider VARCHAR(48) NOT NULL,
  method VARCHAR(16) NOT NULL CHECK (method IN ('COD', 'CIB', 'EDAHABIA')),
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  provider_reference VARCHAR(128),
  amount_centimes BIGINT NOT NULL CHECK (amount_centimes >= 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'DZD' CHECK (currency_code = 'DZD'),
  status VARCHAR(24) NOT NULL CHECK (status IN (
    'UNPAID', 'INITIATED', 'PENDING', 'SUCCEEDED', 'FAILED',
    'CANCELLED', 'EXPIRED', 'REFUND_PENDING', 'REFUNDED', 'PARTIALLY_REFUNDED'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_attempt_id UUID NOT NULL REFERENCES payment_attempts(id) ON DELETE RESTRICT,
  provider VARCHAR(48) NOT NULL,
  provider_event_id VARCHAR(128) NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  payload_redacted_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE shipments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  provider_id UUID REFERENCES delivery_providers(id) ON DELETE SET NULL,
  service_type VARCHAR(16) NOT NULL CHECK (service_type IN ('HOME', 'STOP_DESK')),
  tracking_number VARCHAR(128),
  status VARCHAR(32) NOT NULL DEFAULT 'CREATED' CHECK (status IN (
    'CREATED', 'PICKED_UP', 'IN_TRANSIT', 'READY_AT_STOP_DESK',
    'DELIVERED', 'DELIVERY_FAILED', 'RETURNED'
  )),
  fee_centimes BIGINT NOT NULL CHECK (fee_centimes >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Verified Reviews, Notifications, Consent, CMS, Size Charts & Audit Logs
CREATE TABLE reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id UUID NOT NULL UNIQUE REFERENCES order_items(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  is_verified_purchase BOOLEAN NOT NULL DEFAULT TRUE,
  moderation_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  channel VARCHAR(16) NOT NULL CHECK (channel IN ('WHATSAPP', 'EMAIL', 'SMS')),
  category VARCHAR(16) NOT NULL CHECK (category IN ('TRANSACTIONAL', 'MARKETING')),
  template_code VARCHAR(64) NOT NULL,
  locale VARCHAR(5) NOT NULL CHECK (locale IN ('ar', 'fr')),
  recipient VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'SENT', 'FAILED', 'SKIPPED_NO_CONSENT')),
  attempts INT NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE consent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  consent_type VARCHAR(32) NOT NULL CHECK (consent_type IN ('CGV', 'PRIVACY', 'MARKETING_WHATSAPP', 'MARKETING_EMAIL', 'MARKETING_SMS')),
  policy_version VARCHAR(32) NOT NULL,
  granted BOOLEAN NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE content_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(96) NOT NULL,
  locale VARCHAR(5) NOT NULL CHECK (locale IN ('ar', 'fr')),
  title VARCHAR(200) NOT NULL,
  body_markdown TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PENDING_LEGAL_REVIEW', 'PUBLISHED')),
  updated_by_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (slug, locale)
);

CREATE TABLE size_charts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  version VARCHAR(32) NOT NULL,
  chart_json JSONB NOT NULL,
  is_approved_by_workshop BOOLEAN NOT NULL DEFAULT FALSE,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  before_json JSONB,
  after_json JSONB,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at DESC);

CREATE TABLE store_settings (
  key VARCHAR(80) PRIMARY KEY,
  value_json JSONB NOT NULL,
  updated_by_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
