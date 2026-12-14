# AFAF EL ASLI — Vercel Staging Validation Report (Phase 10)

**Date:** 2026-12-08  
**Vercel Staging Preparation Status:** **`READY_WITH_DOCUMENTED_LIMITATIONS`**  
**Official Production Decision:** **`NO-GO — UNTIL ALL MANDATORY RELEASE GATES ARE VERIFIED`**

## 1. Local Verification Executed

- `npm run build:vercel` -> **EXIT 0** (`VERCEL_BUILD_CHECK_PASS`: entry points, migrations `0001`–`0007`, `vercel.json`, immutable logo SHA-256 verified).
- `/usr/bin/eslint --max-warnings=0 --ext .mjs src api tests` -> **EXIT 0** (`0` errors, `0` warnings).
- `tests/phase10_vercel_staging.test.mjs` -> **3/3 PASSED**:
  - `PostgresTransactionalEngine` enforces `DATABASE_URL`, TLS pooling (`max: 5`, 5s connect, 10s statement timeout), `FOR UPDATE SKIP LOCKED` outbox claim, zero SQLite fallback, and `501` for unported commands.
  - `api/index.mjs` fails fast with sanitized `500 CONFIGURATION_ERROR` when staging secrets are missing and serves `/api/health` + `/ar` (`dir="rtl"`) cleanly without `listen()`.
  - `api/cron/outbox.mjs` enforces `CRON_SECRET` (`401` unauthenticated, `405` invalid method, `200` authorized with `externalChannelsEnabled: false`).

## 2. Items Not Verifiable Locally (Require External Provisioning)

- Live `vercel build` and `vercel deploy` to Vercel Staging (requires owner Vercel account + `VERCEL_TOKEN`).
- Live PostgreSQL 16+ migration (`npm run db:migrate:pg`), 12-scenario concurrency (`scripts/pg-concurrency-test.mjs`), and `pg_dump`/`pg_restore` drill (`scripts/pg-backup-restore-verify.sh`).
- Online `npm audit` and `package-lock.json` generation.
- Live HTTPS TLS certificate and Vercel Firewall rate-limiting verification.
