# AFAF EL ASLI — Supabase Staging Database Baseline

**Captured:** 2026-12-08T22:19:35Z (prior to applying application migrations)  
**Project:** `afaf-el-asli-staging` (`pkvighvttyszudmmagbs`, `eu-west-3`)

## 1. Live Baseline Inspection Queries

| Check | Live Query Result |
|---|---|
| `version()` | `PostgreSQL 17.12 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit` |
| `SHOW server_version` | `17.12` |
| `SHOW server_version_num` | `170012` (satisfies `>= 160000`) |
| `current_database()` | `postgres` |
| `current_user` | `postgres` |
| `max_connections` | `60` |
| `ssl` | `on` |

## 2. Pre-Migration Schemas, Extensions & Tables

- **Available Non-System Schemas:** `auth`, `extensions`, `graphql`, `graphql_public`, `public`, `realtime`, `storage`, `vault`.
- **Pre-Existing `public` Tables:** `0` (clean database).
- **Pre-Existing Migrations:** `0`.
- **Pre-Installed Extensions:** `plpgsql` (`1.0`, `pg_catalog`), `pgcrypto` (`1.3`, `extensions`), `uuid-ossp` (`1.1`, `extensions`), `pg_graphql` (`1.6.3`, `graphql`), `pg_stat_statements` (`1.11`, `extensions`), `supabase_vault` (`0.3.2`, `vault`).
- **Pre-Existing Platform Roles:** `anon`, `authenticated`, `authenticator`, `dashboard_user`, `postgres`, `service_role`, `supabase_admin`, `supabase_auth_admin`, `supabase_etl_admin`, `supabase_privileged_role`, `supabase_read_only_user`, `supabase_realtime_admin`, `supabase_replication_admin`, `supabase_storage_admin`.
