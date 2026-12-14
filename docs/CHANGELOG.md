# Changelog — AFAF EL ASLI E-Commerce Platform

All notable changes to this project are documented here.

## [0.1.0] — 2026-12-08 (Phase 0 & Phase 1 Foundation)

### Added
- **Phase 0 (Audit & Initialization):**
  - Audited all 17 source pack files and Drive reference documents in `docs/SOURCE_AUDIT.md`, logging 6 cross-document contradictions (`CONF-01`..`CONF-06`) and 24 PRD open decisions (`OPEN-01`..`OPEN-24`).
  - Authored complete project documentation suite: `README.md`, `docs/PRD_TRACEABILITY.md`, `docs/ARCHITECTURE_DECISION_RECORD.md`, `docs/DATABASE_ERD.md`, `docs/SECURITY.md`, `docs/INTEGRATIONS.md`, `docs/ENVIRONMENT_SETUP.md`, `docs/TEST_PLAN.md`, `docs/DEPLOYMENT_RUNBOOK.md`, `docs/OPEN_DECISIONS.md`, `docs/CHANGELOG.md`.
  - Initialized repository configuration (`package.json`, `tsconfig.json`, `.eslintrc.json`, `.prettierrc`, `.gitignore`, `.env.example`, `drizzle.config.ts`).
  - Preserved immutable original brand logos (`public/assets/brand/`) with SHA-256 verification and imported High-Fidelity Design System v1.0 tokens (`src/design-system/`).
- **Phase 1 (Foundation):**
  - Authored 29-table normalized PostgreSQL schema (`db/migrations/0001_initial_schema.sql`), reverse-dependency rollback script (`0001_initial_schema.rollback.sql`), Drizzle ORM schema (`src/db/schema.ts`), and local SQLite verification mirror (`0001_sqlite_compat.sql`).
  - Implemented Arabic (RTL) & French (LTR) localization (`src/lib/i18n/`), integer-centime DZD money formatting, and Arabic/French smart-search text normalizer.
  - Implemented `scrypt` password hashing, HMAC-SHA256 signed sessions, CSRF tokens, rate limiting, unguessable public order references, and 6-role deny-by-default server-side RBAC (`src/lib/security/`).
  - Implemented Order/Payment/Inventory domain state machines and provider-neutral Payment/Delivery/Notification adapter contracts (`src/lib/domain/`, `src/lib/adapters/`).
  - Built and verified runnable bilingual HTTP foundation server (`src/server/app.mjs`) and automated test suite (`tests/*.test.mjs`, `tests/verify_db_transactions.py`).

## [0.2.0] — 2026-12-08 (Phase 1 Audit Fixes & Phase 2 Catalog / Smart Search)

### Fixed (Phase 1 Audit Review against PRD)
- Completed `src/db/schema.ts` (Drizzle ORM) and `db/migrations/0001_sqlite_compat.sql` to achieve **exact 36-table 1-to-1 parity** with `db/migrations/0001_initial_schema.sql` and `0001_initial_schema.rollback.sql`, verified automatically in `tests/verify_db_transactions.py`.
- Enforced `X-CSRF-Token` validation on state-changing authenticated POST endpoints (`/api/auth/logout`, `/api/admin/products`) and added `GET /api/auth/me`.
- Expanded storefront header/footer navigation to include `Story`, `Contact`, `Search`, `FAQ`, `Legal`, and `/policies/{terms,privacy,delivery,returns}` routes per Wireframes v0.1.

### Added (Phase 2 — Catalog, Variants, Smart Search & Product Details)
- `src/lib/catalog/search.mjs`: Bilingual Arabic/French smart search with normalization, synonym expansion (`عباية/عباءة/abaya`, `حجاب/خمار/foulard`, colors), Levenshtein typo tolerance, instant autocomplete suggestions, and category-aware filtering (forbidding numeric `40–52` size filters on Hijabs).
- `src/lib/catalog/repository.mjs`: Strict catalog repository starting empty by default (zero fabricated products), enforcing unique SKUs, Abaya 40–52 vs Hijab attributes, verified-only fabric/care details, authentic media flags, and disabled Size Assistant gate.
- Public & Admin HTTP endpoints: `GET /api/catalog/search`, `GET /api/search/suggest`, `GET /api/catalog/products/:slug`, `POST /api/admin/products` (RBAC + CSRF protected), and bilingual HTML pages (`/[locale]/abayas`, `/[locale]/hijabs`, `/[locale]/search`, `/[locale]/products/[slug]`).
- `tests/catalog.test.mjs` and expanded `tests/server.test.mjs` covering all Phase 2 requirements.

## [0.3.0] — 2026-12-08 (Phase 3 — Transactional Inventory, Cart & Wishlist)

### Added
- **Database Migration 0002 & Rollback:** Added `0002_phase3_inventory_cart_wishlist.sql`, `0002_phase3_inventory_cart_wishlist.rollback.sql`, `0002_sqlite_compat.sql`, and synced `src/db/schema.ts` with `idempotency_key` on `inventory_movements`/`stock_reservations`, exclusive owner & `status`/`merged_into_*` columns on `carts`/`wishlists`, and NULL-safe partial unique index `uniq_wishlist_product_null_variant`.
- **Transactional Per-SKU Inventory (`src/lib/inventory/service.mjs`):** Per-SKU async mutex serialization preventing concurrent overselling, `reserved <= on_hand` invariant, immutable movement ledger, RBAC-protected stock adjustments, explicit reserve/release operations, idempotency keys, and audit logs.
- **Shopping Cart (`src/lib/cart/service.mjs`):** Guest & authenticated customer carts, strict server-side pricing/availability validation (never reserving stock on cart add), graceful unavailable-variant handling, and transactional idempotent guest-to-account cart merge returning merged/adjusted/unavailable reports.
- **Wishlist (`src/lib/wishlist/service.mjs`):** Guest & customer wishlists, NULL-safe deduplication, graceful unavailable-product handling, and idempotent guest-to-account merge.
- **APIs & Storefront UI (`src/server/app.mjs`, `docs/API.md`):** Customer auth (`/api/customer/auth/*`) with auto-merge on login, `/api/cart/*`, `/api/wishlist/*`, `/api/admin/inventory/*` (RBAC + CSRF), and bilingual AR (RTL) / FR (LTR) `/[locale]/cart` and `/[locale]/wishlist` pages.
- **Tests:** `tests/phase3_inventory_cart_wishlist.test.mjs` (including concurrent last-unit reservation test) and upgraded `tests/verify_db_transactions.py` (including real multi-threaded SQLite concurrent last-unit test & Migration 0002 parity checks).

## [0.4.0] — 2026-12-08 (Phase 4 — Checkout, Customer Addresses, Algeria Delivery, Transactional COD Orders)

### Added
- **Database Migration 0003 & Rollback (39 Total Tables):** Added `0003_phase4_checkout_orders_algeria.sql`, `0003_phase4_checkout_orders_algeria.rollback.sql`, `0003_sqlite_compat.sql`, and updated `src/db/schema.ts` with `algeria_wilayas` (69 wilayas per JORADP Law n° 26-06 of 2026-04-04), `algeria_communes`, `order_confirmation_attempts`, immutable address/delivery/pickup snapshots, opaque `guest_access_token_hash`, and privacy consent timestamps.
- **Persistent SQLite WAL Transactional Engine (`src/db/sqlite_tx_worker.py`, `src/db/sqlite-engine.mjs`):** Executes real on-disk `BEGIN IMMEDIATE` ACID transactions for multi-SKU stock reservation, idempotent order creation, COD confirmation, and single-release cancellation.
- **Algeria Geo & Phone Validation (`src/lib/geo/algeria.mjs`):** Verified 69-wilaya dataset (Law 26-06 + Decree 26-206) with source/version metadata, verified commune import mechanism (zero fabricated communes), and Algerian local/international phone normalizer.
- **Checkout & COD Workflow (`src/lib/checkout/service.mjs`, `src/server/phase4-routes.mjs`):** Guest & customer checkout, customer address CRUD with ownership checks, verified Home/Stop Desk delivery quotes, price-change detection (`409 PRICE_CHANGED`), mandatory un-prechecked Terms & Privacy consent, bilingual `/[locale]/checkout` & `/[locale]/order/[ref]` pages, and RBAC-protected `/admin/orders` & COD confirmation/cancellation APIs.
- **Tests:** `tests/phase4_checkout_orders_cod.test.mjs` and upgraded `tests/verify_db_transactions.py` (39-table parity + Migration 0003 rollback checks).

## [0.5.0] — 2026-12-08 (Phase 5 — Payment Abstraction, Verification & Reconciliation)

### Added
- **Database Migration 0004 & Rollback (41 Total Tables):** Added `0004_phase5_payments_reconciliation.sql`, `0004_phase5_payments_reconciliation.rollback.sql`, `0004_sqlite_compat.sql`, and updated `src/db/schema.ts` with `payment_status_history`, `payment_reconciliations`, `environment` separation, `merchant_reference`, sanitized failure fields, and unique provider reference index (zero PAN/CVV/PIN columns).
- **Provider-Independent Payment Architecture (`src/lib/payments/`):**
  - `state-machine.mjs`: Normalized payment state machine (`CREATED`, `PENDING`, `SUCCEEDED`, `FAILED`, `CANCELLED`, `EXPIRED`, `UNKNOWN`, optional provider-gated `REFUNDED`) and log/failure sanitizer.
  - `providers.mjs`: Abstract `PaymentProviderAdapter`, `BlockedOfficialCibEdahabiaAdapter` (explicitly blocked pending acquiring bank & SATIM/GIE Monétique API docs and sandbox credentials — zero invented endpoints/signatures), and `IsolatedTestMockPaymentProvider` (restricted strictly to automated tests).
  - `service.mjs` & `src/db/sqlite_payment_ops.py`: Persistent SQLite WAL transactional payment initialization, server-to-server notification verification, independent status-query cross-check, mismatch flagging, timeout safety (never auto-failing or releasing stock), out-of-order protection, and reconciliation engine.
- **HTTP Routes & Bilingual UI (`src/server/phase5-routes.mjs`):** `/api/payments/*`, `/api/admin/payments/*` (RBAC + CSRF), neutral `/[locale]/payment/result` page, and `/admin/payments` view.
- **Tests:** `tests/phase5_payments_reconciliation.test.mjs` and 41-table parity check in `tests/verify_db_transactions.py`.

## [0.6.0] — 2026-12-08 (Phase 6 — Multi-Provider Shipments, Tracking & Bilingual Notification Outbox)

### Added
- **Database Migration 0005 & Rollback (44 Total Tables):** Added `0005_phase6_shipments_notifications.sql`, `0005_phase6_shipments_notifications.rollback.sql`, `0005_sqlite_compat.sql`, and updated `src/db/schema.ts` with `shipment_tracking_events`, `notification_attempts`, `customer_notification_preferences`, and extended `delivery_providers`, `shipments`, and `notifications`.
- **Multi-Provider Shipping & Tracking (`src/lib/shipping/`):** Normalized shipment state machine, `BlockedOfficialCourierAdapter` (disabled pending Algerian courier contracts & API docs), `IsolatedTestMockCourierAdapter` (test-only), `ShipmentTrackingService` with timeout-safe creation, webhook verification, out-of-order protection, manual staff tracking, and separate COD collection tracking.
- **Durable Bilingual Notification Outbox (`src/lib/notifications/`):** Escaped Arabic (RTL) & French (LTR) transactional templates, `DisabledChannelAdapter` for WhatsApp/Email/SMS (`OPEN-18`), `IsolatedTestMockNotificationAdapter` (test-only), atomic multi-worker claim (`BEGIN IMMEDIATE`), restart recovery, delivery receipt handling (`ACCEPTED_BY_PROVIDER -> DELIVERED`), retry backoff, and RBAC manual retry.
- **HTTP Routes & UI (`src/server/phase6-routes.mjs`):** `/api/tracking/guest/:ref`, `/api/customer/orders/:ref/tracking`, `/api/shipping/webhooks/:provider`, `/api/admin/orders/:ref/shipments`, `/api/admin/shipments/*`, `/api/admin/notifications/*`, `/[locale]/tracking/[ref]`, `/admin/shipments`.
- **Tests:** `tests/phase6_shipments_tracking_notifications.test.mjs`, 44-table DB parity check in `tests/verify_db_transactions.py`, and fixed Phase 5 ESLint unused-var warning for 0-error / 0-warning lint pass.

## [0.7.0] — 2026-12-08 (Phase 7 — Full Administration Back-Office, RBAC, Reviews Moderation, CMS, Reports & Audit Log)

### Added
- **Database Migration 0006 & Rollback (46 Total Tables):** Added `0006_phase7_admin_reviews_cms_audit.sql`, `0006_phase7_admin_reviews_cms_audit.rollback.sql`, `0006_sqlite_compat.sql`, and updated `src/db/schema.ts` with `review_moderation_history`, `content_page_revisions`, and extended `reviews`, `content_pages`, and `audit_logs`.
- **Admin Back-Office Service & SQLite Engine (`src/lib/admin/service.mjs`, `src/lib/admin/csv.mjs`, `src/db/sqlite_admin_ops.py`):**
  - Authoritative server-side Dashboard & Sales Reports separating verified online revenue vs. COD lifecycle stages and exposing unresolved external blockers.
  - Staff & Role Management with 6-role RBAC matrix, `409 LAST_SUPER_ADMIN_PROTECTED` guard, immediate session revocation on privilege/status change, DB-backed staff login sync, and zero password-hash exposure.
  - Sanitized Customer Directory & order/address history view.
  - Verified-Purchase Review Submission & Moderation with delivered-order ownership verification, duplicate rejection, mandatory reject/hide/flag reason, moderation history, and public `APPROVED`-only summaries.
  - Bilingual CMS with XSS sanitization, missing-locale detection, elevated publish control (`ADMIN`/`OWNER_SUPER_ADMIN`), legal-approval publish gate (`409 LEGAL_APPROVAL_REQUIRED`), and revision restore.
  - OWASP formula-injection-safe CSV exporter, strictly append-only Audit Log API (`405 AUDIT_LOG_IMMUTABLE` on mutation), and secret-free Operational Settings (`400 SECRETS_FORBIDDEN_IN_SETTINGS`).
- **HTTP Routes & Bilingual Admin Shell (`src/server/phase7-routes.mjs`):** `/api/admin/dashboard`, `/api/admin/roles`, `/api/admin/staff*`, `/api/admin/customers*`, `/api/products/:id/reviews`, `/api/customer/reviews`, `/api/admin/reviews*`, `/api/admin/cms/pages*`, `/api/admin/reports/sales(.csv)`, `/api/admin/audit-logs`, `/api/admin/settings*`, and `/admin/dashboard?locale=ar|fr`.
- **Tests:** `tests/phase7_admin_backoffice.test.mjs` and 46-table DB parity verification in `tests/verify_db_transactions.py`.

## [0.8.0] — 2026-12-08 (Phase 8 — Production Readiness, Security Audit, Performance, Deployment & Reliability)

### Added
- **Closed Phase 7 Gaps:** Implemented all 8 authoritative server-side internal reports (`sales`, `products`, `inventory`, `orders`, `delivery`, `customers`, `payments`, `cod`) in JSON & formula-safe CSV with bounded pagination (`max 1000`), and enforced database-level `audit_logs` immutability triggers (`Migration 0007` + Rollback `0007` + SQLite `0007`).
- **Production Config, Security & Observability:** Added `src/lib/config/env.mjs` (fail-fast environment validator), `src/lib/security/headers.mjs` (CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, open-redirect check), `src/lib/observability/logger.mjs` (structured JSON logger with recursive secret/PII redaction), `X-Correlation-Id`, `GET /api/ready`, clean `413 PAYLOAD_TOO_LARGE` handling, and graceful `SIGTERM`/`SIGINT` shutdown in `src/server/start.mjs`.
- **PostgreSQL 16 Validation, Backup/Restore, CI/CD & Containerization:** Added `scripts/pg-validate-migrations.sh`, `scripts/pg-concurrency-test.mjs`, `scripts/pg-backup-restore-verify.sh`, `scripts/benchmark_phase8.mjs`, `.github/workflows/ci-cd.yml`, `Dockerfile`, and `docker-compose.production.yml`.
- **Tests & Documentation:** Added `tests/phase8_production_readiness.test.mjs`, direct DB-level trigger & disposable SQLite backup checks in `tests/verify_db_transactions.py`, and all 10 Phase 8 audit, security, performance, PostgreSQL, backup, incident, CI/CD, env, readiness, and business-blocker documents.

## [0.9.0] — 2026-12-08 (Phase 9 — Staging Configuration, Security Hardening & Production Go/No-Go Release Validation)

### Added & Fixed
- **Security Hardening (`src/server/app.mjs`):** Auto-enforced `; Secure` cookie flag under `APP_ENV=staging` and `APP_ENV=production`; added explicit `CORS_ALLOWED_ORIGINS` allowlist enforcement with `Vary: Origin`.
- **Dedicated Staging Topology:** Added `.env.staging.example`, `docker-compose.staging.yml`, and `deploy/Caddyfile.staging` (isolated from Dev/Prod, HTTPS TLS, zero real secrets).
- **Upgraded PostgreSQL 16+ Validation Scripts:** Expanded `scripts/pg-concurrency-test.mjs` to all 12 multi-connection concurrency scenarios and `scripts/pg-backup-restore-verify.sh` to verify archive TOC, 46 base tables, 9 critical tables, and post-restore audit immutability triggers.
- **Tests & Release Decision:** Added `tests/phase9_staging_validation.test.mjs` (`Secure` cookies, CORS allowlist, `/api/ready` `503` on broken DB, durable outbox restart survival, graceful `SIGTERM` shutdown) and created `docs/PHASE9_STAGING_VALIDATION_REPORT.md`, `docs/FINAL_PRODUCTION_GO_NO_GO.md` (**`NO-GO`**), and `docs/RELEASE_EVIDENCE_INDEX.md`.

## [0.10.0] — 2026-12-08 (Phase 10 — Vercel Staging Deployment Preparation)

### Added & Changed
- **Serverless Refactor (`src/server/app.mjs`, `api/index.mjs`):** Extracted `createRequestHandler()` (zero duplicated logic) and added Vercel Serverless Function entry point `api/index.mjs` with fail-fast runtime config validation and warm-invocation singleton reuse.
- **Serverless PostgreSQL 16+ Engine (`src/db/postgres-engine.mjs`):** Added TLS-enabled, bounded-pool (`max: 5`) `PostgresTransactionalEngine` with 5s connect / 10s statement timeouts and zero SQLite fallback in `staging`/`production`.
- **Controlled Idempotent Migrations & Outbox Cron (`scripts/pg-migrate.mjs`, `api/cron/outbox.mjs`):** Added `schema_migrations`-tracked PostgreSQL migration runner (`npm run db:migrate:pg`) and `CRON_SECRET`-protected `FOR UPDATE SKIP LOCKED` outbox cron endpoint.
- **Vercel Config, Build Check & CI (`vercel.json`, `scripts/vercel-build-check.mjs`, `.github/workflows/ci-cd.yml`, `package.json`, `.gitignore`):** Configured Paris `cdg1` region, safe function memory/timeout, `npm run build:vercel`, and gated `deploy-vercel-staging` CI job.
- **Tests & Documentation:** Added `tests/phase10_vercel_staging.test.mjs` and all 6 `docs/VERCEL_*.md` guides/audits.

## [0.10.1] — 2026-12-08 (Supabase Staging Provisioning — `afaf-el-asli-staging`)

### Provisioned & Verified (Live Supabase PostgreSQL 17.12, `eu-west-3`)
- Provisioned dedicated `$0/month` Staging project `afaf-el-asli-staging` (`pkvighvttyszudmmagbs`) in `eu-west-3` (Paris), verified `PostgreSQL 17.12` (`server_version_num = 170012`), `ssl = on`, `ACTIVE_HEALTHY`.
- Applied Migrations `0001`–`0007` + `0008_supabase_roles_and_security_hardening` + `0009_drop_duplicate_indexes`; verified 46 tables, 9/9 critical tables, 0 PAN/CVV columns, 46/46 RLS enabled, 0 `anon`/`authenticated`/`PUBLIC` grants, dedicated `afaf_app`/`afaf_migrator` least-privilege roles, live `audit_logs` immutability triggers, and 0 security/performance warnings in Supabase Advisors.
- Added all 8 `docs/SUPABASE_*.md` & `docs/POSTGRESQL_APPLICATION_COMPATIBILITY.md` reports (zero credentials stored).
