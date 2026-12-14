# AFAF EL ASLI — HTTP API Documentation

**Version:** 0.3.0 (Phases 1–3)  
**Updated:** 2026-12-08  
**Currency:** Exact integer minor units (`*_centimes`, `100 = 1.00 DZD`). Client-supplied prices/totals are always ignored.

---

## 1. System & Health
- `GET /api/health` — Returns service health, launch-gate flags, immutable logo SHA-256, and published product count.

## 2. Public Catalog & Bilingual Smart Search (Phase 2)
- `GET /api/catalog/search?q=&category=&color=&size=&inStock=&sort=&locale=` — Rate-limited bilingual AR/FR search with synonyms, typo tolerance, and category-aware filtering (strips numeric `40–52` sizes on `hijabs`).
- `GET /api/search/suggest?q=&locale=` — Instant bilingual autocomplete suggestions.
- `GET /api/catalog/products/:slug?locale=` — Public Product Detail with per-SKU live availability, verified-only fabric/care details, authentic media flags, and conditional Size Assistant status.

## 3. Customer Authentication (Optional Accounts — Phase 3)
- `POST /api/customer/auth/login` — Authenticates customer via `scrypt`, issues `HttpOnly; SameSite=Lax` `afaf_customer_session` cookie + CSRF token, and automatically performs transactional, idempotent guest-to-account **cart merge** and **wishlist merge** when guest cookies are present.
- `GET /api/customer/auth/me` — Returns authenticated customer profile & fresh CSRF token.
- `POST /api/customer/auth/logout` — Requires `X-CSRF-Token`; revokes session and clears cookie.

## 4. Shopping Cart (Guest & Authenticated Customer — Phase 3)
*Adding/updating cart items NEVER reserves or decrements stock. All prices and totals are calculated server-side.*
- `GET /api/cart?locale=ar|fr` — Returns server-validated cart view for active customer session or `afaf_guest_cart` cookie.
- `POST /api/cart/items` — Body: `{ variantId, quantity, locale? }`. Validates variant & live availability; sets `afaf_guest_cart` cookie for guests; requires `X-CSRF-Token` for authenticated customers.
- `PATCH /api/cart/items/:variantId` — Body: `{ quantity, locale? }`. Updates quantity against live availability (`0` removes item); requires `X-CSRF-Token` when authenticated.
- `DELETE /api/cart/items/:variantId` — Removes item; requires `X-CSRF-Token` when authenticated.
- `POST /api/cart/merge` — Authenticated + `X-CSRF-Token`. Explicitly merges `afaf_guest_cart` into customer cart, returning `{ mergedItems, adjustedItems, unavailableItems, alreadyMerged, cart }`.

## 5. Wishlist (Guest & Authenticated Customer — Phase 3)
*Wishlist NEVER reserves stock and prevents duplicate entries.*
- `GET /api/wishlist?locale=ar|fr` — Returns saved products with live availability status.
- `POST /api/wishlist/items` — Body: `{ productId, variantId?, locale? }`. Deduplicates entries; requires `X-CSRF-Token` when authenticated.
- `DELETE /api/wishlist/items/:productId` — Removes entry; requires `X-CSRF-Token` when authenticated.
- `POST /api/wishlist/merge` — Authenticated + `X-CSRF-Token`. Idempotently merges `afaf_guest_wishlist` into customer wishlist with deduplication.

## 6. Staff Auth & RBAC-Protected Admin APIs (Phases 1–3)
*All admin endpoints enforce server-side deny-by-default RBAC (`401`/`403`) and `X-CSRF-Token` on mutations.*
- `POST /api/auth/login` / `GET /api/auth/me` / `POST /api/auth/logout`
- `GET /api/admin/audit-check` — Requires `audit_log:read`.
- `POST /api/admin/products` — Requires `products:write` + CSRF.
- `GET /api/admin/inventory/:sku` — Requires `inventory:read`. Returns `{ onHand, reserved, available }`.
- `GET /api/admin/inventory/:sku/movements` — Requires `inventory:read`. Returns immutable movement ledger.
- `POST /api/admin/inventory/:sku/adjust` — Requires `inventory:adjust` + CSRF. Body: `{ delta, movementType, reason, idempotencyKey? }`.
- `POST /api/admin/inventory/:sku/reserve` — Requires `inventory:adjust` + CSRF. Explicit atomic reservation preventing overselling.
- `POST /api/admin/inventory/reservations/:id/release` — Requires `inventory:adjust` + CSRF. Idempotent release of active reservation.

## 7. Phase 4 — Algeria Geo, Customer Addresses, Delivery Quotes, COD Checkout & Admin Orders

### Algeria Geo & Delivery Quotes
- `GET /api/geo/wilayas` — Lists all **69 verified Algerian wilayas** (JORADP Law n° 26-06 of 2026-04-04 & Presidential Decree 26-206 of 2026-05-25) with source/version metadata.
- `GET /api/geo/communes?wilaya=XX` — Lists verified imported communes belonging to wilaya `XX` (zero fabricated communes).
- `GET /api/delivery/quotes?wilaya=XX&commune=YY` — Returns verified active Home Delivery / Stop Desk quotes from DB (`400` if wilaya/commune mismatch; `serviceable: false` when unconfigured).

### Customer Saved Addresses (Authenticated + Ownership + CSRF)
- `GET /api/customer/addresses`
- `POST /api/customer/addresses` (`X-CSRF-Token` required; validates Algerian phone & Wilaya→Commune)
- `PATCH /api/customer/addresses/:id` (`X-CSRF-Token` + ownership check)
- `DELETE /api/customer/addresses/:id` (`X-CSRF-Token` + ownership check)

### Transactional COD Checkout & Safe Order Lookup
- `POST /api/checkout/orders` — Guest or Authenticated Customer (`X-CSRF-Token` required when authenticated). Executes a single atomic persistent DB `BEGIN IMMEDIATE` transaction validating idempotency key, address, verified delivery quote, mandatory un-prechecked Terms & Privacy consents, server-side prices (`409 PRICE_CHANGED` if catalog changed), and per-SKU stock reservation. Rejects CIB/Edahabia in Phase 4.
- `GET /api/orders/guest/:publicReference?token=<opaque>` — Guest lookup requiring opaque access token matched by SHA-256 hash.
- `GET /api/customer/orders` & `GET /api/customer/orders/:publicReference` — Authenticated customer order history & detail (`403` on cross-customer access).

### Admin Delivery Config & Manual COD Confirmation (Staff Auth + RBAC + CSRF + Audit Log)
- `POST /api/admin/delivery/providers` — Requires `delivery:configure` + CSRF.
- `GET /api/admin/orders?status=&q=&dateFrom=&dateTo=` — Requires `orders:read`.
- `GET /api/admin/orders/:ref` — Requires `orders:read`. Returns order, snapshots, reservations, confirmation attempts, and status history.
- `POST /api/admin/orders/:ref/confirmation-attempts` — Requires `orders:confirm_cod` + CSRF.
- `POST /api/admin/orders/:ref/confirm` — Requires `orders:confirm_cod` + CSRF. Moves `PENDING_CONFIRMATION -> CONFIRMED` (payment stays `UNPAID`, reservations stay `ACTIVE`).
- `POST /api/admin/orders/:ref/cancel` — Requires `orders:cancel` + CSRF + non-empty `reason`. Moves to `CANCELLED` and releases active reservations **exactly once** (safe on repeated calls).

## 8. Phase 5 — Provider-Independent Payments, Notifications & Reconciliation

- `GET /api/payments/config` — Public non-secret payment availability (`codEnabled`, `enabledOnlineMethods`, `environment`, `onboardingStatus`).
- `POST /api/payments/initiate` — Customer session + `X-CSRF-Token`, or Guest `X-Order-Access-Token`. Retrieves authoritative order amount & `DZD` from DB, enforces idempotency (`idempotencyKey`), and delegates to the active `PaymentProviderAdapter` (blocked with `503 PROVIDER_ONBOARDING_REQUIRED` for official CIB/Edahabia until bank/SATIM credentials & API docs exist).
- `POST /api/payments/notifications/:provider` — Server-to-server provider notification endpoint. Verifies authenticity via provider protocol, validates amount/currency/merchant/order refs, independently cross-checks via `queryTransactionStatus`, flags disagreements as `UNKNOWN` + `MISMATCH`, prevents duplicates (`UNIQUE(provider, provider_event_id)`), and protects against out-of-order downgrades.
- `GET /api/payments/status/:publicReference` — Verified server-side payment status for customer/guest lookup.
- `GET /api/admin/payments` & `GET /api/admin/payments/:id` — Requires `payments:read`.
- `POST /api/admin/payments/:id/verify` — Requires `payments:read` + CSRF. Triggers independent server-side status query.
- `POST /api/admin/payments/reconcile-report` — Requires `payments:reconcile` + CSRF. Compares authorized provider report against local `payment_attempts` (`MATCHED`, `PENDING`, `MISMATCH`, `MISSING_PROVIDER_TRANSACTION`, `MISSING_LOCAL_TRANSACTION`).
- `POST /api/admin/payments/reconciliations/:id/flag` — Requires `payments:reconcile` + CSRF. Flags/updates review status with immutable audit log.
- **UI Routes:** `/ar/payment/result`, `/fr/payment/result` (neutral server-verified display — ignores browser `?status=success`), `/admin/payments`.

## 9. Phase 6 — Multi-Provider Shipments, Tracking & Durable Bilingual Notifications

- `GET /api/tracking/guest/:publicReference?token=<opaque>` — Guest tracking timeline (sanitized; never exposes internal DB IDs or unverified ETAs).
- `GET /api/customer/orders/:publicReference/tracking` — Authenticated customer tracking timeline (`403` on cross-customer access).
- `POST /api/shipping/webhooks/:provider` — Provider-specific courier webhook (authenticity verified via provider adapter + idempotency + chronological guard + independent tracking-query cross-check).
- `POST /api/admin/orders/:ref/shipments` — Requires `orders:update_status` + CSRF. Creates shipment for `CONFIRMED`/`PAID` orders only (rejects `PENDING_CONFIRMATION`/`CANCELLED`), prevents duplicate active shipments, handles timeouts safely as `CREATION_PENDING`, and transactionally enqueues `SHIPMENT_CREATED` outbox notification.
- `GET /api/admin/shipments` — Requires `orders:read`. Lists shipments & courier provider statuses.
- `POST /api/admin/shipments/:id/manual-event` — Requires `orders:update_status` + CSRF + audit reason. Records `source: 'MANUAL'` tracking event (keeps COD `payment_status` and `cod_collection_status` independent!).
- `POST /api/admin/shipments/:id/cod-collection` — Requires `payments:reconcile` + CSRF + audit reason. Updates COD courier collection/remittance state.
- `GET /api/admin/notifications` & `POST /api/admin/notifications/:id/retry` — RBAC-protected outbox monitoring & manual retry (`WHATSAPP`, `EMAIL`, `SMS` channels disabled until official credentials exist).
- **UI Routes:** `/ar/tracking/:ref`, `/fr/tracking/:ref`, `/admin/shipments`.

## 10. Phase 7 — Administration Back-Office, Reviews Moderation, CMS, Reports & Audit Log

### Public & Customer Verified-Purchase Reviews
- `GET /api/products/:productId/reviews` — Public summary returning strictly `APPROVED` reviews (`approvedCount`, `averageRating`, `reviews`). Never exposes `PENDING`, `REJECTED`, `HIDDEN`, or `FLAGGED` reviews.
- `POST /api/customer/reviews` — Authenticated Customer + `X-CSRF-Token`. Verifies delivered order ownership in DB (`403 UNVERIFIED_PURCHASE`, `409 PURCHASE_NOT_DELIVERED`, `409 DUPLICATE_REVIEW`). Inserts as `PENDING`.

### Admin Dashboard, Staff, Roles & Customers (Staff Auth + RBAC + CSRF)
- `GET /api/admin/dashboard` — Requires `dashboard:view`. Server-side SQL aggregates separating verified online paid revenue, COD awaiting collection, COD collected by courier, COD remitted to merchant, non-cancelled AOV, inventory health (low-stock count `null` unless configured), shipment health, pending reviews, and blocked integrations.
- `GET /api/admin/roles` — Requires `users:manage_roles`. Returns 6-role RBAC permission matrix.
- `GET /api/admin/staff?q=` & `POST /api/admin/staff` — Requires `users:manage_roles` (+ CSRF on `POST`). Zero password hashes returned.
- `PATCH /api/admin/staff/:id/roles` & `PATCH /api/admin/staff/:id/status` — Requires `users:manage_roles` + CSRF. Enforces `409 LAST_SUPER_ADMIN_PROTECTED` and immediately revokes active sessions of modified/deactivated staff.
- `GET /api/admin/customers?q=` & `GET /api/admin/customers/:id` — Requires `customers:read`. Sanitized directory & order/address history (zero secrets/hashes).

### Admin Review Moderation, Bilingual CMS, Reports, Audit Log & Settings
- `GET /api/admin/reviews?status=` & `POST /api/admin/reviews/:id/moderate` — Requires `reviews:moderate` (+ CSRF on `POST`). Reject/Hide/Flag requires non-empty `reason` (`400 REASON_REQUIRED`). Writes `review_moderation_history` and `audit_logs`.
- `GET /api/admin/cms/pages` & `POST /api/admin/cms/pages` — Requires `content:write` (+ CSRF on `POST`). Sanitizes HTML/XSS, versions drafts in `content_page_revisions`, and flags `missingTranslationLocale`.
- `POST /api/admin/cms/pages/:id/publish` — Requires `ADMIN` or `OWNER_SUPER_ADMIN` + CSRF. Blocks legal pages without `legalApproved: true` (`409 LEGAL_APPROVAL_REQUIRED`).
- `POST /api/admin/cms/pages/:id/restore` — Requires `content:write` + CSRF. Restores historical revision into a new versioned `DRAFT`.
- `GET /api/admin/reports/sales` & `GET /api/admin/reports/sales.csv` — Requires `reports:read` / `reports:export_csv`. Filters by `dateFrom`, `dateTo`, `status`. CSV cells starting with `=`, `+`, `-`, `@`, `	`, or `
` are escaped with a leading `'` (OWASP formula-injection protection).
- `GET /api/admin/audit-logs` — Requires `audit_log:read`. Filterable by `action`, `entityType`, `actorStaffId`, `outcome`, `correlationId`, `limit`, `offset`. Any non-`GET` method (`DELETE`, `PATCH`, `PUT`, `POST`) returns `405 AUDIT_LOG_IMMUTABLE`.
- `GET /api/admin/settings` & `PUT /api/admin/settings/:key` — Requires `settings:write` (+ CSRF on `PUT`). Rejects unapproved keys and secret/credential fields (`400 SECRETS_FORBIDDEN_IN_SETTINGS`).
- **UI Route:** `GET /admin/dashboard?locale=ar|fr` (RBAC-protected, Atelier Wine, AR RTL / FR LTR).

### KPI Definitions & Audit Event Catalog
- **AOV (`averageOrderValueCentimes`):** `FLOOR(SUM(total_centimes for order_status != 'CANCELLED') / COUNT(non-cancelled orders))` (`0` when `0` orders).
- **COD Confirmation Rate:** `COUNT(COD orders in CONFIRMED..DELIVERED) / COUNT(COD orders)` (`0` when `0`).
- **Cancellation Rate:** `COUNT(CANCELLED orders) / COUNT(all orders)` (`0` when `0`).
- **Audited Event Actions:** `STAFF_CREATED`, `STAFF_ROLES_UPDATED`, `STAFF_STATUS_CHANGED`, `REVIEW_MODERATED`, `CMS_DRAFT_SAVED`, `CMS_PAGE_PUBLISHED`, `CMS_REVISION_RESTORED`, `STORE_SETTING_UPDATED` (alongside Phases 3–6 inventory, order, payment, shipment, and notification audit events).

## 11. Phase 8 — Complete Internal Reports, Readiness Probe & Security Hardening

- `GET /api/admin/reports/{sales|products|inventory|orders|delivery|customers|payments|cod}` — Requires `reports:read`. Authoritative server-side SQL reports with bounded pagination (`limit <= 1000`, `offset >= 0`) and explicit KPI formulas.
- `GET /api/admin/reports/{sales|products|inventory|orders|delivery|customers|payments|cod}.csv` — Requires `reports:export_csv`. OWASP formula-injection-safe CSV download (`Content-Type: text/csv; charset=utf-8`).
- `GET /api/ready` — Readiness probe verifying live database connectivity, `outboxBacklogCount`, `failedNotificationsCount`, `failedOrPendingShipmentsCount`, `unknownPaymentsCount`, and `reconciliationDiscrepanciesCount` (`200` ready / `503` degraded).
- **Security Headers & Tracing:** Every response includes `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Correlation-Id`, and `Strict-Transport-Security` (in staging/production).
