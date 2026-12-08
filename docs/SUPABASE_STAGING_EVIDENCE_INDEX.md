# AFAF EL ASLI — Supabase Staging Evidence Index

**Date:** 2026-12-08  
**Project:** `afaf-el-asli-staging` (`pkvighvttyszudmmagbs`, `eu-west-3`, PostgreSQL `17.12`)

## 1. Live Supabase PostgreSQL 17.12 Evidence (Executed via Supabase MCP)

| Operation | Result | Verified Evidence |
|---|---|---|
| Project Creation (`afaf-el-asli-staging`, `eu-west-3`, org `Afaf`) | **PASS** | `id/ref: pkvighvttyszudmmagbs`, `status: ACTIVE_HEALTHY`, `$0/month` (`tier_free`) |
| Live Baseline Query | **PASS** | `PostgreSQL 17.12`, `server_version_num = 170012 >= 160000`, `ssl = on`, `max_connections = 60` |
| Migrations `0001`–`0009` (`apply_migration`) | **PASS** | All 9 migrations applied cleanly (`list_migrations` verified) |
| Schema & Integrity Query | **PASS** | `public_table_count = 46`, `critical_9_tables_present = 9`, `forbidden_pan_cvv_cols = 0`, `rls_enabled_tables = 46`, `audit_immutability_triggers = 2`, `public_or_api_grants = 0` |
| Dedicated Roles Privilege Query | **PASS** | `afaf_app` & `afaf_migrator`: `rolsuper=false`, `rolcreatedb=false`, `rolcreaterole=false`, `rolbypassrls=false`, `member_of='NONE'`; `afaf_app` `audit_logs`: `SELECT=true, INSERT=true, UPDATE=false, DELETE=false, TRUNCATE=false` |
| Live Audit Immutability Trigger Test | **PASS** | Live `UPDATE` and `DELETE` on `public.audit_logs` blocked by `trg_audit_logs_no_update` / `trg_audit_logs_no_delete` |
| Supabase Security, Performance & Health Advisors (`get_issues`) | **PASS** | **0 critical issues, 0 warnings** (after dropping 2 duplicate indexes in `0009`) |

## 2. Local Sandbox Evidence (NOT Substituted for Live PostgreSQL Concurrency/Backup)

| Command | Exit Code | Result |
|---|---:|---|
| `/usr/bin/eslint --max-warnings=0 --ext .mjs src api tests` | `0` | `0` errors, `0` warnings |
| `npm run build:vercel` | `0` | `VERCEL_BUILD_CHECK_PASS` |
| `npm run test:all` | `0` | **50/50** Node.js tests passed + 46-table SQLite parity/concurrency passed |

## 3. Unexecuted External Validations (Explicitly BLOCKED from Offline Sandbox)

- `bash scripts/pg-validate-migrations.sh` on a separate disposable PostgreSQL DB (rollback test).
- `node scripts/pg-concurrency-test.mjs` (12 multi-connection PostgreSQL concurrency scenarios).
- `bash scripts/pg-backup-restore-verify.sh` (`pg_dump` + disposable `pg_restore`).
- `npm audit --audit-level=high` & `package-lock.json` generation.
- Live Vercel Staging deployment & HTTPS smoke tests.
