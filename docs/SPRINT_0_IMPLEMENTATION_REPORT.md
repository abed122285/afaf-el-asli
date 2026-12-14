# Sprint 0 — Completion Report (Audit & Close Staging Environment)

## Status
**COMPLETE**

## Objectives
- Verify Vercel Staging deployment configuration, branch isolation (`staging` only), and environment variables (`APP_ENV=staging`, `NODE_ENV=production`).
- Diagnose and resolve `503 READINESS_CHECK_FAILED` on `GET /api/ready` without permanently disabling TLS verification.
- Verify live PostgreSQL 17 connectivity from Vercel Serverless (`cdg1`) to Supabase Staging (`eu-west-3`, `afaf_app` via Transaction Pooler `:6543`) and confirm `/api/cron/outbox` secret enforcement.

## Implemented Work
- [x] Audited Supabase Staging (`pkvighvttyszudmmagbs`) permissions and RLS via MCP (`afaf_app` verified `SELECT = true` on readiness tables; live query returned 0 backlog/discrepancies).
- [x] Added sanitized structured error logging to `GET /api/ready` in `src/server/app.mjs` (redacting any Postgres credentials).
- [x] Added `PG_SSL_CA_CERT` / `PG_SSL_CA_CERT_BASE64` support to `src/db/postgres-engine.mjs` so strict TLS verification (`PG_SSL_REJECT_UNAUTHORIZED=true`) verifies Supabase's official `prod-ca-2021.crt` root CA.
- [x] Decoupled `AdminBackOfficeService.getSystemReadiness()` in `src/lib/admin/service.mjs` from SQLite-only `checkoutService.ensureInitialized()` (`import_geo`), calling `this.db.init()` directly before `system_readiness_check`.
- [x] Executed live smoke tests against `https://afaf-el-asli-staging.vercel.app`.

## Files Changed
- Modified: `src/db/postgres-engine.mjs` (added `resolveSslCaCert` + `ssl.ca` support while preserving `rejectUnauthorized: true`).
- Modified: `src/server/app.mjs` (added sanitized `READINESS_CHECK_FAILED` structured logging).
- Modified: `src/lib/admin/service.mjs` (`getSystemReadiness()` calls `this.db.init()` instead of `this.ensureInitialized()`).
- Added: `docs/ROADMAP_PROGRESS.md`, `docs/SPRINT_0_IMPLEMENTATION_REPORT.md`.

## Database Changes
- Migrations: None (existing `0001`–`0009` on Supabase Staging untouched).
- Rollback: Not required (read-only `SELECT` verification only).

## Tests Executed
- `npx eslint --max-warnings=0 --ext .mjs src api tests` → **PASS** (0 errors, 0 warnings)
- `npm run build:vercel` → **PASS**
- `npm run test:all` → **PASS** (`50/50` Node tests + `verify_db_transactions.py` 46-table parity)
- Live Staging Smoke Tests (`2026-12-10T22:09Z`):
  - `GET /api/ready` → `200 OK` (`0.628s`) — `{"ready":true,"databaseEngine":"postgresql-16-pooled","postgresqlVerified":true,"checks":{"databaseConnected":true,"outboxBacklogCount":0,"failedNotificationsCount":0,"failedOrPendingShipmentsCount":0,"unknownPaymentsCount":0,"reconciliationDiscrepanciesCount":0}}`
  - `GET /api/health` → `200 OK` (`0.267s`) — `environment: "staging"`, `currency: "DZD"`, `logoSha256` verified
  - `GET /api/cron/outbox` (unauthenticated) → `401 UNAUTHORIZED_CRON` (`0.223s`)
  - `GET /ar` & `GET /fr` → `200 OK` (RTL/LTR verified)

## Security Review
- `PG_SSL_REJECT_UNAUTHORIZED=true` remains active with official Supabase Root CA (`prod-ca-2021.crt`) via `PG_SSL_CA_CERT_BASE64`.
- Zero secrets or credentials in logs, Git commits, or reports.
- `ALLOW_TEST_MOCK_PROVIDERS=false`, `DEBUG=false`, `CRON_SECRET` enforced.

## Acceptance Criteria
- [x] `/api/health` returns expected Staging response (`200 OK`).
- [x] `/api/ready` returns `200 OK` with verified PostgreSQL connection (`postgresqlVerified: true`).
- [x] No passwords or secrets in logs.
- [x] TLS verification is NOT disabled as a permanent workaround.
- [x] No unintended migrations or Production DB changes.
- [x] Sprint 0 report documented with live test evidence.

## Open Issues (Carried to Next Sprints)
- 57 DB commands in `src/` remain unported to `postgres-engine.mjs` (addressed in Phase 2 & 5–9).
- In-memory `Map`/`Set` stores in catalog, inventory, cart, wishlist, and sessions (addressed in Phase 2).
- No `/admin/login` UI or E2E Playwright tests yet (addressed in Phases 1, 3, 10).

## Approval
- Owner approval: Ready for review to proceed to **Phase 1 — Design System & UX/UI Specification**.
