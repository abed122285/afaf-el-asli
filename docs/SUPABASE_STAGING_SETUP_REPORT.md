# AFAF EL ASLI — Supabase Staging Setup Report

**Date:** 2026-12-08  
**Environment:** STAGING ONLY (Non-Production)  
**Final Supabase Staging Status:** **`SUPABASE_STAGING_READY_WITH_LIMITATIONS`**  
**Official Production Decision:** **`NO-GO — PRODUCTION ACTIVATION IS NOT AUTHORIZED`**

## 1. Provisioned Supabase Project Summary

| Field | Verified Live Value |
|---|---|
| **Project Name** | `afaf-el-asli-staging` |
| **Project Reference** | `pkvighvttyszudmmagbs` |
| **Organization** | `Afaf` (`tier_free`, `$0/month`) |
| **Region** | `eu-west-3` (Paris, France — co-located with Vercel `cdg1`) |
| **PostgreSQL Version** | `PostgreSQL 17.12` (`server_version_num = 170012 >= 160000`) |
| **Project Status** | `ACTIVE_HEALTHY` |
| **Database Host (Masked)** | `db.pkvighvttyszudmmagbs.supabase.co` |
| **SSL/TLS** | `on` |
| **Unrelated Projects Touched** | None (`Afaf  os` left completely untouched) |

## 2. Completed Live Operations

1. Provisioned dedicated `afaf-el-asli-staging` project in `eu-west-3` at `$0/month`.
2. Verified live PostgreSQL `17.12` baseline (`docs/SUPABASE_STAGING_BASELINE.md`).
3. Applied Migrations `0001` through `0007` verbatim + `0008_supabase_roles_and_security_hardening` + `0009_drop_duplicate_indexes`.
4. Created dedicated least-privilege roles `afaf_migrator` and `afaf_app` (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`, zero passwords stored in SQL or Git).
5. Revoked all `PUBLIC`, `anon`, and `authenticated` privileges on `public` schema and enabled Row Level Security on all 46 tables with zero public Data API policies.
6. Verified live PostgreSQL `17.12` audit-log immutability triggers (`trg_audit_logs_no_update`, `trg_audit_logs_no_delete`) and `afaf_app` privilege restrictions (`UPDATE=false`, `DELETE=false`, `TRUNCATE=false`).
7. Resolved both duplicate-index warnings flagged by Supabase Performance Advisor -> **0 critical issues, 0 warnings** across Security, Performance, and Health checks.

## 3. Remaining Manual Owner Actions

1. Set strong, unique random passwords for `afaf_app` and `afaf_migrator` in the Supabase Dashboard SQL Editor (see `docs/SUPABASE_TO_VERCEL_CONNECTION_GUIDE.md`).
2. Copy the Supavisor Transaction Pooler (`port 6543`) and Session Pooler / Direct (`port 5432`) connection templates from Supabase Dashboard **Connect** and set them in Vercel Preview/Staging environment variables.
3. Run external multi-connection concurrency (`scripts/pg-concurrency-test.mjs`) and backup/restore (`scripts/pg-backup-restore-verify.sh`) from an online CI runner or workstation with `psql`/`pg`.
4. Port remaining SQLite commands in `src/db/sqlite_tx_worker.py` to `src/db/postgres-engine.mjs` (see `docs/POSTGRESQL_APPLICATION_COMPATIBILITY.md`).
