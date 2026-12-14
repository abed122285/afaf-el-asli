# AFAF EL ASLI — Supabase Staging Backup & Recovery Plan

**Date:** 2026-12-08  
**Project:** `afaf-el-asli-staging` (`pkvighvttyszudmmagbs`)  
**Current Organization Plan:** `Free` (`tier_free`, `$0/month`) — no paid add-ons enabled without owner approval.

## 1. Current Plan Capabilities (Verified from Official Supabase Documentation)

| Capability | Free Plan (Current Staging) | Pro / Team / Enterprise (Production Target) |
|---|---|---|
| **Automatic Daily Backups** | **Not included** | Included (Pro: 7d, Team: 14d, Enterprise: 30d) |
| **Point-in-Time Recovery (PITR)** | **Not available** | Available as paid add-on (requires >= Small compute) |
| **Manual Logical Backups (`pg_dump` / `supabase db dump`)** | **Supported** (via Direct IPv6 or Supavisor Session Pooler port `5432`) | Supported |
| **Custom Role Passwords on Restore** | Not stored in daily backups — must be reset after restore | Must be reset after restore |

## 2. Backup & Restore Verification Status

- **Live PostgreSQL `pg_dump`/`pg_restore` Verification:** **BLOCKED (Not Yet Executed).** The offline sandbox VM lacks `pg_dump`/`psql` and outbound network access.
- **Required Action:** Run `scripts/pg-backup-restore-verify.sh` from CI (`.github/workflows/ci-cd.yml`) or an authorized workstation against a disposable restore database using the Session Pooler (`port 5432`) or Direct Connection (`port 5432`, IPv6) before closing the backup release gate.

## 3. Staging Backup Procedure (Manual / Scheduled CI Export)

```bash
# Export encrypted logical backup from Staging via Session Pooler (port 5432)
pg_dump --format=custom --no-owner --no-privileges \
  --file="afaf_staging_$(date -u +%Y%m%d).dump" \
  "$STAGING_SESSION_POOLER_URL"
```
- Store exports off-host in encrypted, access-restricted storage owned by the project owner. Never commit `.dump` files to Git.
- After any full restore, re-apply custom role passwords for `afaf_app` and `afaf_migrator` via Supabase SQL Editor.
