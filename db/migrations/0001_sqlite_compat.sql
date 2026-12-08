-- ============================================================================
-- AFAF EL ASLI — SQLite 3.40 Complete 36-Table Verification Mirror
-- Exact 1-to-1 table parity with db/migrations/0001_initial_schema.sql
-- ============================================================================
PRAGMA foreign_keys = ON;

CREATE TABLE roles (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE permissions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL
);

CREATE TABLE role_permissions (
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE staff_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  mfa_enabled INTEGER NOT NULL DEFAULT 0,
  mfa_secret_encrypted TEXT,
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE staff_user_roles (
  staff_user_id TEXT NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (staff_user_id, role_id)
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('STAFF', 'CUSTOMER')),
  actor_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT,
  user_agent TEXT,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  phone_e164 TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT,
  preferred_locale TEXT NOT NULL DEFAULT 'ar' CHECK (preferred_locale IN ('ar', 'fr')),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE addresses (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label TEXT,
  recipient_name TEXT NOT NULL,
  phone_e164 TEXT NOT NULL,
  wilaya_code TEXT NOT NULL,
  commune_name TEXT NOT NULL,
  street_line TEXT NOT NULL,
  delivery_notes TEXT,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (slug IN ('abayas', 'hijabs')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE category_translations (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  locale TEXT NOT NULL CHECK (locale IN ('ar', 'fr')),
  name TEXT NOT NULL,
  description TEXT,
  UNIQUE (category_id, locale)
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  base_price_centimes INTEGER NOT NULL CHECK (base_price_centimes >= 0),
  currency_code TEXT NOT NULL DEFAULT 'DZD' CHECK (currency_code = 'DZD'),
  has_verified_details INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE product_translations (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  locale TEXT NOT NULL CHECK (locale IN ('ar', 'fr')),
  name TEXT NOT NULL,
  short_description TEXT,
  description TEXT,
  fabric_details TEXT,
  care_instructions TEXT,
  search_normalized TEXT NOT NULL DEFAULT '',
  UNIQUE (product_id, locale)
);

CREATE TABLE product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL UNIQUE,
  color_code TEXT NOT NULL,
  color_hex TEXT,
  color_name_ar TEXT NOT NULL,
  color_name_fr TEXT NOT NULL,
  abaya_size INTEGER CHECK (abaya_size IS NULL OR abaya_size IN (40, 42, 44, 46, 48, 50, 52)),
  attributes_json TEXT NOT NULL DEFAULT '{}',
  price_override_centimes INTEGER CHECK (price_override_centimes IS NULL OR price_override_centimes >= 0),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE product_media (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  color_code TEXT,
  media_type TEXT NOT NULL CHECK (media_type IN ('IMAGE', 'DETAIL_IMAGE', 'VIDEO', 'SEQ_360')),
  storage_key TEXT NOT NULL,
  alt_ar TEXT NOT NULL DEFAULT '',
  alt_fr TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_verified_authentic INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE variant_inventory (
  variant_id TEXT PRIMARY KEY REFERENCES product_variants(id) ON DELETE CASCADE,
  on_hand INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 3 CHECK (low_stock_threshold >= 0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (reserved <= on_hand)
);

CREATE TABLE inventory_movements (
  id TEXT PRIMARY KEY,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (
    movement_type IN ('RESTOCK', 'ADJUSTMENT', 'RESERVE', 'RELEASE', 'SALE_DEDUCT', 'RETURN_INSPECTED')
  ),
  quantity_delta INTEGER NOT NULL,
  before_on_hand INTEGER NOT NULL,
  after_on_hand INTEGER NOT NULL,
  before_reserved INTEGER NOT NULL,
  after_reserved INTEGER NOT NULL,
  reason TEXT NOT NULL,
  order_id TEXT,
  actor_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE stock_reservations (
  id TEXT PRIMARY KEY,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  order_id TEXT,
  cart_id TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CONSUMED', 'RELEASED', 'EXPIRED')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE carts (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  guest_token TEXT UNIQUE,
  locale TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'fr')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cart_items (
  id TEXT PRIMARY KEY,
  cart_id TEXT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (cart_id, variant_id)
);

CREATE TABLE wishlists (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES customers(id) ON DELETE CASCADE,
  guest_token TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE wishlist_items (
  id TEXT PRIMARY KEY,
  wishlist_id TEXT NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (wishlist_id, product_id, variant_id)
);

CREATE TABLE delivery_providers (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  adapter_type TEXT NOT NULL DEFAULT 'MANUAL',
  supports_home INTEGER NOT NULL DEFAULT 1,
  supports_stop_desk INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE delivery_zones (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL REFERENCES delivery_providers(id) ON DELETE CASCADE,
  wilaya_code TEXT NOT NULL,
  commune_code TEXT NOT NULL DEFAULT '*',
  commune_name TEXT NOT NULL,
  home_serviceable INTEGER NOT NULL DEFAULT 0,
  stop_desk_serviceable INTEGER NOT NULL DEFAULT 0,
  stop_desk_office_name TEXT,
  home_fee_centimes INTEGER CHECK (home_fee_centimes IS NULL OR home_fee_centimes >= 0),
  stop_desk_fee_centimes INTEGER CHECK (stop_desk_fee_centimes IS NULL OR stop_desk_fee_centimes >= 0),
  estimated_days_min INTEGER,
  estimated_days_max INTEGER,
  is_active INTEGER NOT NULL DEFAULT 0,
  UNIQUE (provider_id, wilaya_code, commune_code)
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  public_reference TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  locale TEXT NOT NULL CHECK (locale IN ('ar', 'fr')),
  currency_code TEXT NOT NULL DEFAULT 'DZD' CHECK (currency_code = 'DZD'),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('COD', 'CIB', 'EDAHABIA')),
  order_status TEXT NOT NULL,
  payment_status TEXT NOT NULL,
  subtotal_centimes INTEGER NOT NULL CHECK (subtotal_centimes >= 0),
  delivery_fee_centimes INTEGER NOT NULL CHECK (delivery_fee_centimes >= 0),
  total_centimes INTEGER NOT NULL CHECK (total_centimes = subtotal_centimes + delivery_fee_centimes),
  customer_name_snapshot TEXT NOT NULL,
  customer_phone_snapshot TEXT NOT NULL,
  customer_email_snapshot TEXT,
  wilaya_code_snapshot TEXT NOT NULL,
  commune_snapshot TEXT NOT NULL,
  address_snapshot TEXT NOT NULL,
  delivery_service_type TEXT NOT NULL CHECK (delivery_service_type IN ('HOME', 'STOP_DESK')),
  cgv_accepted_version TEXT NOT NULL,
  cgv_accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cod_confirmation_attempts INTEGER NOT NULL DEFAULT 0,
  confirmed_by_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  confirmed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
  sku_snapshot TEXT NOT NULL,
  product_name_ar_snapshot TEXT NOT NULL,
  product_name_fr_snapshot TEXT NOT NULL,
  color_snapshot TEXT NOT NULL,
  size_or_attr_snapshot TEXT NOT NULL,
  unit_price_centimes INTEGER NOT NULL CHECK (unit_price_centimes >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total_centimes INTEGER NOT NULL CHECK (line_total_centimes = unit_price_centimes * quantity)
);

CREATE TABLE order_status_history (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('SYSTEM', 'STAFF', 'CUSTOMER', 'PROVIDER')),
  actor_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE payment_attempts (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('COD', 'CIB', 'EDAHABIA')),
  idempotency_key TEXT NOT NULL UNIQUE,
  provider_reference TEXT,
  amount_centimes INTEGER NOT NULL CHECK (amount_centimes >= 0),
  currency_code TEXT NOT NULL DEFAULT 'DZD' CHECK (currency_code = 'DZD'),
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE payment_events (
  id TEXT PRIMARY KEY,
  payment_attempt_id TEXT NOT NULL REFERENCES payment_attempts(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  signature_verified INTEGER NOT NULL DEFAULT 0,
  payload_redacted_json TEXT NOT NULL DEFAULT '{}',
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE shipments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  provider_id TEXT REFERENCES delivery_providers(id) ON DELETE SET NULL,
  service_type TEXT NOT NULL CHECK (service_type IN ('HOME', 'STOP_DESK')),
  tracking_number TEXT,
  status TEXT NOT NULL DEFAULT 'CREATED',
  fee_centimes INTEGER NOT NULL CHECK (fee_centimes >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  order_item_id TEXT NOT NULL UNIQUE REFERENCES order_items(id) ON DELETE RESTRICT,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  is_verified_purchase INTEGER NOT NULL DEFAULT 1,
  moderation_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('WHATSAPP', 'EMAIL', 'SMS')),
  category TEXT NOT NULL CHECK (category IN ('TRANSACTIONAL', 'MARKETING')),
  template_code TEXT NOT NULL,
  locale TEXT NOT NULL CHECK (locale IN ('ar', 'fr')),
  recipient TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE consent_records (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  consent_type TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  granted INTEGER NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE content_pages (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  locale TEXT NOT NULL CHECK (locale IN ('ar', 'fr')),
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PENDING_LEGAL_REVIEW', 'PUBLISHED')),
  updated_by_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (slug, locale)
);

CREATE TABLE size_charts (
  id TEXT PRIMARY KEY,
  product_id TEXT REFERENCES products(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  chart_json TEXT NOT NULL,
  is_approved_by_workshop INTEGER NOT NULL DEFAULT 0,
  approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE store_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
