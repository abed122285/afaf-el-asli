# AFAF EL ASLI — PostgreSQL 16+ Setup & Validation Guide

**Status:** **OPEN RELEASE BLOCKER** — PostgreSQL 16+ is not installed in the offline sandbox VM. SQLite compatibility tests are NOT a substitute for PostgreSQL verification.

## 1. Required Runtime & Least-Privilege Roles

- **Engine:** PostgreSQL 16+ (UTF-8 encoding, UTC timezone).
- **Roles:**
  - `afaf_migrator`: Owns schema and executes Migrations `0001`–`0007`. Never used by the running web application.
  - `afaf_app`: Runtime application role with `SELECT, INSERT, UPDATE, DELETE` on operational tables, and **strictly `SELECT, INSERT` ONLY** on `audit_logs`, `order_status_history`, `payment_status_history`, `review_moderation_history`, and `inventory_movements`:
    ```sql
    REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM afaf_app;
    GRANT SELECT, INSERT ON audit_logs TO afaf_app;
    ```

## 2. Migration Sequence (0001 -> 0007)

Execute against a disposable staging database using `scripts/pg-validate-migrations.sh`:
```bash
DATABASE_URL="postgresql://afaf_migrator:***@localhost:5432/afaf_staging" \
  bash scripts/pg-validate-migrations.sh
```
This script verifies:
1. PostgreSQL server version (`SELECT version()`).
2. Forward execution of `0001` through `0007` (46 base tables, zero PAN/CVV columns).
3. Database-level `trg_audit_logs_no_update` and `trg_audit_logs_no_delete` triggers (`AUDIT_LOG_IMMUTABLE`).
4. Full reverse rollback `0007` -> `0001` (`0` remaining tables) on a **disposable** database, followed by clean re-apply.

## 3. Concurrency & Locking Strategy

Execute `scripts/pg-concurrency-test.mjs` against the migrated disposable PostgreSQL database:
```bash
DATABASE_URL="postgresql://afaf_app:***@localhost:5432/afaf_staging" \
  node scripts/pg-concurrency-test.mjs
```
- **Inventory Reservation:** Conditional atomic `UPDATE variant_inventory SET reserved = reserved + $qty WHERE variant_id = $id AND (on_hand - reserved) >= $qty` inside `BEGIN ... COMMIT` (PostgreSQL row-level `FOR NO KEY UPDATE` lock automatically serializes concurrent updaters on the same SKU without JS mutexes).
- **Idempotency & Webhooks:** Backed by database `UNIQUE` constraints (`orders.idempotency_key`, `payment_attempts.idempotency_key`, `payment_events(provider, provider_event_id)`, `shipments.idempotency_key`).
- **Notification Outbox Workers:** Multi-process safe claiming via `SELECT ... FROM notifications WHERE status IN ('QUEUED', 'RETRY_SCHEDULED') FOR UPDATE SKIP LOCKED`.
