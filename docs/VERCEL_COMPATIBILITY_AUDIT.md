# AFAF EL ASLI — Vercel Architecture Compatibility Audit (Phase 10)

**Date:** 2026-12-08  
**Audited Entry Points:** `src/server/app.mjs`, `src/server/start.mjs`, `src/db/sqlite-engine.mjs`, `src/db/postgres-engine.mjs`, `api/index.mjs`, `api/cron/outbox.mjs`, `package.json`.

## 1. What Was Already Compatible

- Pure Node.js ESM (`type: "module"`) HTTP request/response handling with zero native C++ addons.
- Stateless HMAC-SHA256 signed `HttpOnly` session cookies and CSRF tokens (`src/lib/security/session.mjs`).
- Security headers (`CSP`, `HSTS`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), explicit `CORS_ALLOWED_ORIGINS` allowlisting, structured redacted JSON logging, and `X-Correlation-Id`.
- Static brand & design-system assets under `public/assets/*` (including the immutable master gold logo).
- PostgreSQL 16+ forward and rollback SQL migrations (`0001`–`0007`) and Drizzle schema (`src/db/schema.ts`, 46 tables).

## 2. What Required Modification (Completed in Phase 10)

| Incompatibility Found | Safe Adaptation Implemented |
|---|---|
| `src/server/start.mjs` called `server.listen()` (incompatible with Vercel Serverless Functions) | Extracted `createRequestHandler()` in `src/server/app.mjs` (zero duplicated logic) and created `api/index.mjs` exporting `default async function vercelHandler(req, res)`. Existing `createFoundationApp()` & Docker/VPS runtime preserved unchanged. |
| `src/server/app.mjs` unconditionally instantiated `SqliteTransactionalEngine` spawning `python3` against ephemeral `tmpdir()` | Created serverless-safe `src/db/postgres-engine.mjs` (`pg.Pool`, `max: 5`, TLS, 5s connect / 10s statement timeouts, warm-invocation pool reuse). `app.mjs` now selects `PostgresTransactionalEngine` when `APP_ENV=staging\|production` with **zero SQLite fallback**. |
| `package.json` had `"build": "next build"` even though there is no Next.js `app/` directory | Added `"build:vercel": "node scripts/vercel-build-check.mjs"` and `vercel.json` (`"framework": null`, `"outputDirectory": "public"`, Paris `cdg1` region, rewrites to `/api/index.mjs`). |
| Persistent background notification outbox worker cannot run as a daemon on Vercel | Created Vercel Cron endpoint `api/cron/outbox.mjs` (`CRON_SECRET`-authenticated, PostgreSQL `FOR UPDATE SKIP LOCKED`, every 15 min) while keeping WhatsApp/Email/SMS strictly disabled. |
| No controlled idempotent PostgreSQL migration runner for Vercel deploys | Added `scripts/pg-migrate.mjs` (`npm run db:migrate:pg`) with `schema_migrations` tracking table. |

## 3. What Remains Incompatible or Partially Ported

1. **Full Transactional Checkout/Order/Payment/Shipment Port to `PostgresTransactionalEngine`:** `src/db/postgres-engine.mjs` currently implements live PostgreSQL pooled handlers for `/api/ready`, staff auth lookup/listing, audit logs, store settings, and `FOR UPDATE SKIP LOCKED` outbox batching. Remaining SQLite worker commands (e.g., transactional order creation, checkout quotes, payment reconciliation, review moderation, CMS, and reports) currently return `501 PG_COMMAND_NOT_YET_PORTED` in PostgreSQL mode until ported from `src/db/sqlite_tx_worker.py` to `src/db/postgres-engine.mjs`.
2. **In-Memory Ephemeral State Across Serverless Instances:** `SlidingWindowRateLimiter`, `revokedSessionIds`, `revokedStaffIds`, `CatalogRepository`, `InventoryService`, `CartService`, and `WishlistService` hold in-process state. Across concurrent Vercel Lambda instances, this state is NOT shared.
3. **Docker Compose & Caddy:** `docker-compose.staging.yml` and `deploy/Caddyfile.staging` are standalone VPS/container deployment artifacts and do not execute on Vercel.

## 4. What Requires External Services or Cannot Be Verified Locally

- Managed PostgreSQL 16+ database (recommended: **Neon** or **Supabase** in EU-West Paris `eu-west-3` / Frankfurt `eu-central-1` for lowest latency to Algeria and Vercel `cdg1`).
- Vercel account, project linking, and GitHub Environment `staging` secrets (`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`).
- External distributed rate limiting (Vercel Firewall / WAF Rate Limiting or Upstash Redis).
- Live `vercel build` / `vercel deploy`, live PostgreSQL 16+ migrations/concurrency/backup drills, and online `npm audit`.
