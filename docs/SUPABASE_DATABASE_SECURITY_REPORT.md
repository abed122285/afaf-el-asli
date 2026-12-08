# AFAF EL ASLI — Supabase Database Security Report

**Date:** 2026-12-08  
**Project:** `afaf-el-asli-staging` (`pkvighvttyszudmmagbs`, PostgreSQL `17.12`)

## 1. Dedicated Least-Privilege Role Verification

| Role | Superuser | CreateDB | CreateRole | Replication | BypassRLS | Inherited Roles | `audit_logs` Privileges |
|---|---|---|---|---|---|---|---|
| `afaf_app` | `false` | `false` | `false` | `false` | `false` | `NONE` | `SELECT=true`, `INSERT=true`, **`UPDATE=false`**, **`DELETE=false`**, **`TRUNCATE=false`** |
| `afaf_migrator` | `false` | `false` | `false` | `false` | `false` | `NONE` | DDL/migration owner scope on `public` only (no access to `auth`/`storage`/`vault`) |
| `anon` | `false` | `false` | `false` | `false` | `false` | `NONE` | **ZERO grants** on all 46 `public` tables |
| `authenticated` | `false` | `false` | `false` | `false` | `false` | `NONE` | **ZERO grants** on all 46 `public` tables |

- **Credential Safety:** Both `afaf_app` and `afaf_migrator` were created with `PASSWORD NULL` so zero credentials exist in SQL migrations, logs, or Git. The owner must set strong random passwords directly in the Supabase SQL Editor before connecting Vercel.

## 2. Data API Lockdown & Row Level Security (RLS)

- AFAF EL ASLI uses server-side native PostgreSQL (`pg`) with its own `scrypt`/HMAC/6-role RBAC system — NOT Supabase Data API or Supabase Auth.
- All privileges on `public` schema, tables, sequences, and functions were revoked from `PUBLIC`, `anon`, and `authenticated` (including `ALTER DEFAULT PRIVILEGES`), verified live (`public_or_api_grants = 0`).
- **RLS Enabled on 46/46 tables:** Zero policies exist for `anon` or `authenticated` (default-deny). Scoped `TO afaf_app` policies grant `SELECT`/`INSERT` only on the 5 append-only ledgers (`audit_logs`, `order_status_history`, `payment_status_history`, `review_moderation_history`, `inventory_movements`) and operational access on the remaining 41 tables.
- `public.prevent_audit_log_mutation()` is defined with `SET search_path = ''` and triggers `trg_audit_logs_no_update` + `trg_audit_logs_no_delete` were verified live to block `UPDATE` and `DELETE` on `audit_logs`.

## 3. Supabase Security & Performance Advisor Findings

| Check | Initial Finding | Severity | Remediation | Post-Fix Verification |
|---|---|---|---|---|
| Security Advisor | **0 findings** (`rls_disabled_in_public`, `function_search_path_mutable`, etc. all clean) | None | Prevented proactively in `0007` (`SET search_path = ''`) and `0008` (46/46 RLS + revokes) | **0 security issues** |
| Performance Advisor (`duplicate_index`) | 2 duplicate indexes (`idx_audit_logs_action_created`, `idx_orders_status_created_at`) | Warning | Dropped via `0009_drop_duplicate_indexes` | **0 warnings** |
| Performance Advisor (`unindexed_foreign_keys`) | 36 secondary FKs without covering indexes (e.g., `updated_by_staff_id`, `merged_into_*`) | Info | Deferred until Staging query telemetry / `EXPLAIN ANALYZE` identifies hot joins | Accepted (`info` only) |
| Performance Advisor (`unused_index`) | 28 indexes unused on fresh empty database | Info | Expected on newly provisioned Staging DB | Accepted (`info` only) |

## 4. Remaining Risks

- **Optional Dashboard Hardening:** Disable the PostgREST Data API toggle in Supabase Dashboard -> **Settings -> Data API** for defense-in-depth (not exposed via MCP).
- **Staff TOTP MFA & Distributed Rate Limiting:** Tracked in `docs/VERCEL_DEPLOYMENT_LIMITATIONS.md`.
