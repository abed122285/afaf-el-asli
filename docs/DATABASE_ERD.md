# AFAF EL ASLI — Database ERD & Relational Schema Specification

**Version:** 1.0  
**Date:** 2026-12-08  
**Target Engine:** PostgreSQL 16+ (Drizzle ORM + SQL Migrations)  
**Local Verification Mirror:** SQLite 3.40 (`db/migrations/0001_sqlite_compat.sql`)

---

## 1. Core Data Modeling Rules (Non-Negotiable)

1. **Zero Floating-Point Money:** All monetary values are stored as `BIGINT` integer minor units (`*_centimes`, where `100` centimes = `1.00 DZD`), paired with `currency_code CHAR(3) DEFAULT 'DZD'`.
2. **Unique Sellable SKUs:** Every sellable variant in `product_variants` has a `UNIQUE NOT NULL` `sku` code that is never reused for a different variant.
3. **Abaya vs. Hijab Variant Separation:** Numeric sizes (`40, 42, 44, 46, 48, 50, 52`) are permitted only on products belonging to the `abayas` category; `hijabs` use flexible JSONB/structured model attributes (`attributes_json`) and must have `abaya_size IS NULL`.
4. **Transactional Inventory & Immutable Movements:** `variant_inventory` stores `on_hand >= 0`, `reserved >= 0`, and enforces `reserved <= on_hand` via DB `CHECK` constraint (`available = on_hand - reserved`). Every stock change writes an append-only row to `inventory_movements` inside the same database transaction.
5. **Immutable Historical Order Snapshots:** `orders` snapshots customer/address/delivery fee totals, and `order_items` snapshots product name (AR/FR), SKU, color, size/attributes, and unit price at checkout time so future catalog edits never alter past orders.
6. **Zero Card Data Storage:** Never store card PAN, CVV, expiry, or PIN. `payment_attempts` and `payment_events` store only provider references, verified status, amount, and redacted metadata.
7. **Privacy & Consent Minimization:** Body measurements for the Abaya size assistant are processed client-side only and never stored in `customers`. Marketing consent is stored separately in `consent_records` with policy version and timestamp.
8. **UTC Timestamps:** All timestamps are stored as `TIMESTAMPTZ` in UTC and formatted in `Africa/Algiers` (`UTC+1`) at presentation time.

---

## 2. Entity Relationship Diagram (Mermaid)

```mermaid
erDiagram
    staff_users ||--o{ staff_user_roles : has
    roles ||--o{ staff_user_roles : assigned_to
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : granted_by
    staff_users ||--o{ audit_logs : performs

    categories ||--o{ category_translations : translates
    categories ||--o{ products : contains
    products ||--o{ product_translations : translates
    products ||--o{ product_variants : has
    products ||--o{ product_media : displays
    product_variants ||--|| variant_inventory : tracks
    product_variants ||--o{ inventory_movements : logs
    product_variants ||--o{ stock_reservations : reserves

    customers ||--o{ addresses : owns
    customers ||--o{ carts : holds
    carts ||--o{ cart_items : contains
    product_variants ||--o{ cart_items : referenced_by

    customers ||--o{ wishlists : owns
    wishlists ||--o{ wishlist_items : contains
    products ||--o{ wishlist_items : saved_in

    customers ||--o{ orders : places
    orders ||--o{ order_items : contains
    orders ||--o{ order_status_history : tracks
    orders ||--o{ payment_attempts : initiates
    payment_attempts ||--o{ payment_events : receives
    orders ||--o{ shipments : ships_via
    delivery_providers ||--o{ delivery_zones : covers
    delivery_providers ||--o{ shipments : fulfills
    orders ||--o{ reviews : verifies
    orders ||--o{ notifications : triggers
    customers ||--o{ consent_records : records
```

---

## 3. Normalized Table Catalog (36 Tables — Grouped into 29 Functional Rows; 1-to-1 Verified Parity Across PG, Rollback, SQLite & Drizzle)

| # | Table | Purpose | Key Constraints |
|---|---|---|---|
| 1 | `roles` | 6 PRD RBAC roles (`OWNER_SUPER_ADMIN`, `ADMIN`, `ORDER_MANAGER`, `INVENTORY_MANAGER`, `MARKETING_MANAGER`, `CUSTOMER_SUPPORT`) | `UNIQUE(code)` |
| 2 | `permissions` | Granular server-side permission codes (`orders:confirm_cod`, `inventory:adjust`, etc.) | `UNIQUE(code)` |
| 3 | `role_permissions` | Many-to-many role → permission mapping | `PRIMARY KEY(role_id, permission_id)` |
| 4 | `staff_users` | Admin/staff accounts with `scrypt` password hash, `is_active`, `mfa_enabled` | `UNIQUE(email)` |
| 5 | `staff_user_roles` | Staff-to-role assignment | `PRIMARY KEY(staff_user_id, role_id)` |
| 6 | `sessions` | Server-side revocable sessions for staff & customers (`token_hash`, `expires_at`, `revoked_at`) | `UNIQUE(token_hash)` |
| 7 | `customers` | Optional customer accounts & normalized phone records | `UNIQUE(email)`, `UNIQUE(phone_e164)` |
| 8 | `addresses` | Saved Algerian addresses (`wilaya_code` 01–58, `commune_name`, `street_line`) | `FK(customer_id)` |
| 9 | `categories` | Launch categories (`abayas`, `hijabs`) | `UNIQUE(slug)` |
| 10 | `category_translations` | Bilingual AR/FR category titles & descriptions | `UNIQUE(category_id, locale)` |
| 11 | `products` | Core product catalog (`slug`, `category_id`, `status`, `base_price_centimes`, `has_verified_details`) | `UNIQUE(slug)`, `CHECK(base_price_centimes >= 0)` |
| 12 | `product_translations` | Bilingual AR/FR name, description, fabric, care, normalized search text | `UNIQUE(product_id, locale)` |
| 13 | `product_variants` | Sellable variants (`sku`, `color_code`, `color_name_ar/fr`, `abaya_size`, `attributes_json`, `price_override_centimes`) | `UNIQUE(sku)`, `CHECK(abaya_size IN (40,42,44,46,48,50,52) OR abaya_size IS NULL)` |
| 14 | `product_media` | Verified photos, detail shots, videos, 360° sequences linked to product or color | `FK(product_id)` |
| 15 | `variant_inventory` | Real-time stock per SKU (`on_hand`, `reserved`, `low_stock_threshold`) | `CHECK(on_hand >= 0 AND reserved >= 0 AND reserved <= on_hand)` |
| 16 | `inventory_movements` | Immutable append-only ledger (`movement_type`, `quantity_delta`, `before_on_hand`, `after_on_hand`, `reason`, `actor_staff_id`) | Append-only; `FK(variant_id)` |
| 17 | `stock_reservations` | Time-bounded checkout/payment stock holds (`quantity`, `expires_at`, `status`) | `CHECK(quantity > 0)` |
| 18 | `carts` | Guest (`guest_token`) and customer carts | `UNIQUE(guest_token)` |
| 19 | `cart_items` | Line items per variant | `UNIQUE(cart_id, variant_id)`, `CHECK(quantity > 0)` |
| 20 | `wishlists` | Guest and customer wishlists (never reserves inventory) | `UNIQUE(guest_token)` |
| 21 | `wishlist_items` | Saved products/variants | `UNIQUE(wishlist_id, product_id, variant_id)` |
| 22 | `orders` | Order master with `public_reference`, `idempotency_key`, immutable customer/address/monetary snapshots, `order_status`, `payment_status` | `UNIQUE(public_reference)`, `UNIQUE(idempotency_key)` |
| 23 | `order_items` | Historical snapshot of SKU, bilingual title, color, size, unit price, quantity, line total | `FK(order_id)`, `CHECK(quantity > 0)` |
| 24 | `order_status_history` | Append-only order transition timeline (`from_status`, `to_status`, `actor_type`, `actor_id`, `note`) | `FK(order_id)` |
| 25 | `payment_attempts` | Payment initiation records (`method`: `COD`/`CIB`/`EDAHABIA`, `provider`, `idempotency_key`, `amount_centimes`, `status`) — **NO PAN/CVV** | `UNIQUE(idempotency_key)` |
| 26 | `payment_events` | Verified server-to-server webhook/callback events (`provider_event_id`, `signature_verified`, `payload_redacted_json`) | `UNIQUE(provider, provider_event_id)` |
| 27 | `delivery_providers` & `delivery_zones` | Courier registry + wilaya/commune/Stop Desk serviceability & fee table (`home_fee_centimes`, `stop_desk_fee_centimes`, `is_active`) | `UNIQUE(provider_id, wilaya_code, commune_code)` |
| 28 | `shipments` | Order shipment tracking (`service_type`: `HOME`/`STOP_DESK`, `tracking_number`, `status`, `fee_centimes`) | `FK(order_id)` |
| 29 | `reviews`, `notifications`, `consent_records`, `content_pages`, `size_charts`, `audit_logs`, `store_settings` | Verified-purchase reviews, bilingual notification outbox, GDPR/Law 18-07 consent proofs, bilingual CMS/policies, workshop size charts (`is_approved`), immutable security audit logs, store settings | `UNIQUE(order_item_id)` on reviews; `UNIQUE(slug, locale)` on `content_pages` |

---

## 4. Migration & Rollback Procedures

- **Forward Migration:** `db/migrations/0001_initial_schema.sql` (PostgreSQL) and `src/db/schema.ts` (Drizzle ORM).
- **Rollback Script:** `db/migrations/0001_initial_schema.rollback.sql` drops tables in strict reverse foreign-key dependency order inside a transaction (`BEGIN; ... COMMIT;`).
- **Safety Rule:** Production rollbacks must be preceded by an encrypted `pg_dump` snapshot and tested in staging before execution.

### Migration 0002 — Phase 3 Hardening
- **Forward:** `db/migrations/0002_phase3_inventory_cart_wishlist.sql` (SQLite mirror: `0002_sqlite_compat.sql`).
- **Rollback:** `db/migrations/0002_phase3_inventory_cart_wishlist.rollback.sql`.
- **Changes:** Added `idempotency_key` (`UNIQUE`) to `inventory_movements` and `stock_reservations`; added `status` (`ACTIVE`/`MERGED`), `merged_into_*_id`, `merged_at`, exclusive owner `CHECK`, and single-active-per-customer partial unique indexes to `carts` and `wishlists`; added NULL-safe partial unique index `uniq_wishlist_product_null_variant` on `wishlist_items`.

### Migration 0003 — Phase 4 Checkout, Algeria 69-Wilaya Geo & Manual COD Confirmation (39 Total Tables)
- **Forward:** `db/migrations/0003_phase4_checkout_orders_algeria.sql` (SQLite mirror: `0003_sqlite_compat.sql`).
- **Rollback:** `db/migrations/0003_phase4_checkout_orders_algeria.rollback.sql`.
- **Changes:** Added `algeria_wilayas` (updated to 69 wilayas per JORADP Law n° 26-06 of 2026-04-04 & Presidential Decree 26-206 of 2026-05-25), `algeria_communes`, and `order_confirmation_attempts`; extended `addresses` (`commune_code`, `postal_code`, `neighborhood_landmark`), `delivery_providers`/`delivery_zones` (`config_version`, `stop_desk_address`), and `orders` (`is_guest`, `guest_access_token_hash`, delivery/pickup/address snapshots, privacy consent, cancellation audit).

### Migration 0004 — Phase 5 Payments, Immutable Status History & Reconciliation (41 Total Tables)
- **Forward:** `db/migrations/0004_phase5_payments_reconciliation.sql` (SQLite mirror: `0004_sqlite_compat.sql`).
- **Rollback:** `db/migrations/0004_phase5_payments_reconciliation.rollback.sql`.
- **Changes:** Extended `payment_attempts` (`environment`, `merchant_reference`, `verified_at`, `failure_code`, `failure_message_sanitized`, `reconciliation_status`, `uniq_payment_provider_ref`) and `payment_events` (`verification_method`, `mismatch_flagged`, `discrepancy_reason`); added immutable `payment_status_history` and `payment_reconciliations`. Zero PAN/CVV/PIN columns.

### Migration 0005 — Phase 6 Shipments, Tracking Events & Durable Notification Outbox (44 Total Tables)
- **Forward:** `db/migrations/0005_phase6_shipments_notifications.sql` (SQLite mirror: `0005_sqlite_compat.sql`).
- **Rollback:** `db/migrations/0005_phase6_shipments_notifications.rollback.sql`.
- **Changes:** Extended `delivery_providers`, `shipments` (normalized statuses, `idempotency_key`, `public_tracking_reference`, `cod_collection_status`), and `notifications` (durable outbox with `idempotency_key`, `next_retry_at`, `provider_message_ref`, `accepted_at`, `delivered_at`); added `shipment_tracking_events`, `notification_attempts`, and `customer_notification_preferences`.

### Migration 0006 — Phase 7 Admin Back-Office, Review Moderation, CMS Revisions & Audit Hardening (46 Total Tables)
- **Forward:** `db/migrations/0006_phase7_admin_reviews_cms_audit.sql` (SQLite mirror: `0006_sqlite_compat.sql`).
- **Rollback:** `db/migrations/0006_phase7_admin_reviews_cms_audit.rollback.sql`.
- **Changes:** Added `review_moderation_history` and `content_page_revisions`; extended `reviews` (`moderated_by_staff_id`, `moderated_at`, `moderation_reason`), `content_pages` (`seo_title`, `seo_description`, `version`, `requires_legal_approval`, `legal_approved_at`, `published_by_staff_id`), and `audit_logs` (`actor_type`, `outcome`, `correlation_id`, `user_agent`). Zero PAN/CVV/PIN columns.

### Migration 0007 — Phase 8 Database-Level Audit Immutability Triggers & Reporting Indexes (46 Total Tables)
- **Forward:** `db/migrations/0007_phase8_audit_immutability_and_hardening.sql` (SQLite mirror: `0007_sqlite_compat.sql`).
- **Rollback:** `db/migrations/0007_phase8_audit_immutability_and_hardening.rollback.sql`.
- **Changes:** Added `trg_audit_logs_no_update` and `trg_audit_logs_no_delete` triggers blocking `UPDATE`/`DELETE` on `audit_logs` at the database engine level (`AUDIT_LOG_IMMUTABLE`), plus 7 composite B-Tree reporting indexes across `orders`, `order_items`, `shipments`, `payment_attempts`, and `audit_logs`.
