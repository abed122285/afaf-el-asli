# AFAF EL ASLI — Vercel Staging Deployment Guide

**Target:** Vercel Staging Environment (Preview/Staging branch — **NEVER Production**).  
**Production Decision:** Remains **`NO-GO`** until all mandatory release gates (`docs/FINAL_PRODUCTION_GO_NO_GO.md`) are closed.

## Step-by-Step Staging Deployment Procedure

1. **Provision External Managed PostgreSQL 16+ (Staging Only):**
   - Create a dedicated Staging PostgreSQL 16+ database (e.g., Neon or Supabase in `eu-west-3` Paris or `eu-central-1` Frankfurt to minimize latency to Algeria and Vercel `cdg1`).
   - Enable TLS (`sslmode=require`) and PgBouncer/transaction pooling for serverless connections.
   - Create separate roles: `afaf_migrator` (schema owner) and `afaf_app` (`SELECT/INSERT` only on `audit_logs`; no `UPDATE/DELETE/TRUNCATE`).
2. **Run Controlled Migrations Against Staging PostgreSQL:**
   ```bash
   DATABASE_URL="postgresql://afaf_migrator:***@<staging-host>:5432/afaf_staging?sslmode=require" \
     npm run db:migrate:pg
   ```
   Verify with `scripts/pg-validate-migrations.sh` on a separate disposable DB first. Never auto-run destructive rollbacks.
3. **Connect Git Repository to Vercel:**
   - Import the `afaf-el-asli` repository in the Vercel Dashboard.
   - Set **Framework Preset** to `Other` (`"framework": null` in `vercel.json`).
   - Set **Node.js Version** to `20.x` in Vercel Project Settings.
   - Confirm **Build Command** is `npm run build:vercel` and **Output Directory** is `public`.
4. **Configure Staging Environment Variables (Preview / Staging Scope Only):**
   - Add all required variables listed in `docs/VERCEL_STAGING_ENVIRONMENT.md` to Vercel **Preview** (or dedicated Staging branch) environment ONLY. Never expose secrets with `NEXT_PUBLIC_`.
   - Ensure `APP_ENV=staging`, `DEBUG=false`, `ALLOW_TEST_MOCK_PROVIDERS=false`, `FEATURE_CIB_EDAHABIA_ENABLED=false`, and `CRON_SECRET` (>= 32 random chars) are set.
5. **Configure Custom Staging Domain & HTTPS (Optional):**
   - Attach `staging.<your-domain>.dz` to the `staging` branch in Vercel Domains. Vercel automatically provisions TLS certificates.
   - Set `APP_BASE_URL` and `CORS_ALLOWED_ORIGINS` to the exact `https://` staging origin.
6. **Deploy to Staging:**
   - Push to the `staging` branch (or trigger `.github/workflows/ci-cd.yml` `deploy-vercel-staging` job after all CI & PostgreSQL 16 checks pass).
7. **Post-Deploy Verification Smoke Tests:**
   - `GET https://<staging-url>/api/health` -> `200` with `CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Strict-Transport-Security`, and `X-Correlation-Id`.
   - `GET https://<staging-url>/api/ready` -> `200` with `databaseEngine: "postgresql-16-pooled"`, `postgresqlVerified: true`.
   - `GET https://<staging-url>/ar` (`dir="rtl"`) and `/fr` (`dir="ltr"`).
   - `POST https://<staging-url>/api/auth/login` -> verify `Set-Cookie` contains `HttpOnly; SameSite=Lax; Path=/; Secure`.
   - `GET https://<staging-url>/api/cron/outbox` without token -> `401`; with `Authorization: Bearer $CRON_SECRET` -> `200` (`externalChannelsEnabled: false`).
8. **Logs & Monitoring:**
   - Inspect Vercel Function Logs for structured JSON entries (`timestamp`, `level`, `service`, `event`) and verify zero secret/password/token leakage.
