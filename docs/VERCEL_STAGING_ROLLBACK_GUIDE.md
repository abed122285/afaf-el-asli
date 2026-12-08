# AFAF EL ASLI — Vercel Staging Rollback Guide

## 1. Instant Application Rollback (Vercel)

1. Open the Vercel Project Dashboard -> **Deployments** (filter by Staging/Preview branch).
2. Select the last known-good deployment and click **Promote / Rollback** (or run `vercel rollback <deployment-url>`).
3. Verify `GET https://<staging-url>/api/health` and `/api/ready` return `200`.

## 2. Database Migration Rollback Limitations

- **Never** run destructive SQL rollbacks (`db/migrations/000X_*.rollback.sql`) automatically during a Vercel deployment failure.
- Prefer **forward-fix migrations** for schema issues once Staging/Production holds real records.
- If a rollback is strictly required on Staging:
  1. Take a fresh `pg_dump --format=custom` snapshot first.
  2. Manually execute the targeted `db/migrations/000X_*.rollback.sql` against Staging via `psql`.
  3. Remove the reverted filename from `schema_migrations`.
  4. Verify `/api/ready` and `audit_logs` integrity afterward.
