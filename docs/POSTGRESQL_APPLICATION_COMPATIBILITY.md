# AFAF EL ASLI — PostgreSQL Application Compatibility Matrix

**Date:** 2026-12-08  
**Audited Code:** `src/db/postgres-engine.mjs`, `src/server/app.mjs`, `src/db/sqlite_tx_worker.py`, `src/db/sqlite_payment_ops.py`, `src/db/sqlite_shipment_notif_ops.py`, `src/db/sqlite_admin_ops.py`, `src/db/sqlite_reports_ops.py`.

**Important Warning:** Successful Supabase PostgreSQL 17.12 provisioning and migrations (`0001`–`0009`, 46 tables) do **NOT** mean all application workflows are ported to PostgreSQL yet. Unported commands cleanly return `501 PG_COMMAND_NOT_YET_PORTED` (never falling back to SQLite in Staging/Production).

| Application Workflow | PostgreSQL Engine Status | Classification | Notes |
|---|---|---|---|
| **Health (`/api/health`) & Readiness (`/api/ready`)** | `system_readiness_check` implemented in `postgres-engine.mjs` | **Fully supported** | Executes live `SELECT 1` + outbox/shipment/payment/reconciliation counts. |
| **Staff Login Lookup & Listing** | `admin_staff_get_by_email`, `admin_staff_list` implemented | **Partially supported** | Staff creation (`admin_staff_create_tx`), role updates, and status toggles return `501` until ported. |
| **Audit Log Viewer (`/api/admin/audit-logs`)** | `audit_log_list` implemented | **Partially supported** | Read pagination works; filter params (`action`, `entityType`, `outcome`) pending full port. |
| **Operational Settings Read (`/api/admin/settings`)** | `settings_get_all` implemented | **Partially supported** | `settings_upsert_tx` returns `501` until ported. |
| **Notification Outbox Claim (`/api/cron/outbox`)** | `notif_claim_batch_tx` (`FOR UPDATE SKIP LOCKED`) implemented | **Partially supported / Blocked by external provider** | Claiming is PG-native; WhatsApp/Email/SMS channels remain disabled (`OPEN-18`). |
| **Storefront Homepage, AR/FR Routing, Static Assets** | Pure HTTP/HTML/CSS | **Fully supported** | No DB dependency required for shell/assets. |
| **Product Catalog Reads & Smart Search** | In-memory `CatalogRepository` (empty by default) | **Partially supported** | Reads from in-memory repository, not yet backed by PostgreSQL `products` table. |
| **Inventory Reads, Adjustments & Reservations** | `sqlite_tx_worker.py` only | **Not ported (`501`)** | Must be ported to `postgres-engine.mjs` before full Staging E2E checkout. |
| **Cart & Wishlist Persistence** | In-memory `CartService`/`WishlistService` | **Not ported (Ephemeral on Serverless)** | Needs PostgreSQL `carts`/`wishlists` persistence for multi-instance Vercel. |
| **Checkout, Delivery Quotes & Order Creation** | `sqlite_tx_worker.py` only | **Not ported (`501`)** | Returns `501 PG_COMMAND_NOT_YET_PORTED` in PostgreSQL mode. |
| **Order Status Changes, COD Confirmation & Cancellation** | `sqlite_tx_worker.py` only | **Not ported (`501`)** | Returns `501 PG_COMMAND_NOT_YET_PORTED` in PostgreSQL mode. |
| **Payments (CIB/Edahabia Init, Webhooks & Reconciliation)** | `sqlite_payment_ops.py` only + Bank/SATIM blocked | **Not ported (`501`) & Blocked by external provider (`OPEN-17`)** | Official CIB/Edahabia blocked on bank/SATIM onboarding. |
| **Shipments & Courier Webhooks** | `sqlite_shipment_notif_ops.py` only + Couriers blocked | **Not ported (`501`) & Blocked by external provider (`OPEN-15`, `OPEN-16`)** | Live Algerian courier APIs remain disabled. |
| **Admin Dashboard Aggregates, All 8 Reports, Reviews & CMS** | `sqlite_admin_ops.py` / `sqlite_reports_ops.py` only | **Not ported (`501`)** | Returns `501 PG_COMMAND_NOT_YET_PORTED` in PostgreSQL mode. |
