# AFAF EL ASLI — Vercel Staging Environment Variables Inventory

Never commit real secrets. Never prefix secrets with `NEXT_PUBLIC_`. Keep Staging variables completely separate from Production.

## 1. Required for Vercel Staging

| Variable | Purpose | Required | Environment | Secret? |
|---|---|---|---|---|
| `APP_ENV` | Enforces staging validation, HSTS, `Secure` cookies, and PostgreSQL-only mode (`staging`) | **Yes** | Staging / Preview | No |
| `NODE_ENV` | Node runtime optimization (`production`) | **Yes** | Staging / Preview | No |
| `APP_VERSION` | Deployment identifier returned by `/api/health` & `/api/ready` | Recommended | Staging / Preview | No |
| `APP_BASE_URL` | Canonical HTTPS Staging URL (`https://...`) | **Yes** | Staging / Preview | No |
| `DATABASE_URL` | Pooled TLS PostgreSQL 16+ connection string (`postgresql://...`) | **Yes** | Staging / Preview | **YES (Secret)** |
| `SESSION_SECRET` | HMAC-SHA256 session signing key (`>= 32` random chars) | **Yes** | Staging / Preview | **YES (Secret)** |
| `CSRF_SECRET` | HMAC-SHA256 CSRF signing key (`>= 32` random chars) | **Yes** | Staging / Preview | **YES (Secret)** |
| `CRON_SECRET` | Bearer token authenticating `/api/cron/outbox` (`>= 32` random chars) | **Yes** | Staging / Preview | **YES (Secret)** |
| `CORS_ALLOWED_ORIGINS` | Comma-separated exact HTTPS staging origin(s); wildcard `*` forbidden | **Yes** | Staging / Preview | No |
| `DEBUG` | Must be `false` | **Yes** | Staging / Preview | No |
| `ALLOW_TEST_MOCK_PROVIDERS` | Must be `false` (startup fails if `true` in staging/prod) | **Yes** | Staging / Preview | No |
| `PG_POOL_MAX` | Serverless pool cap per instance (default `5`, max `10`) | Optional | Staging / Preview | No |
| `PG_CONNECT_TIMEOUT_MS` | Connection timeout in ms (default `5000`) | Optional | Staging / Preview | No |
| `PG_STATEMENT_TIMEOUT_MS` | Query timeout in ms (default `10000`) | Optional | Staging / Preview | No |
| `PG_SSL_REJECT_UNAUTHORIZED` | Enforce strict TLS cert validation (default `true`) | Optional | Staging / Preview | No |
| `DEFAULT_LOCALE` | Default storefront locale (`ar`) | Optional | Staging / Preview | No |

## 2. Explicitly Disabled in Staging (Do NOT Activate Without Contracts & Credentials)

| Feature / Provider | Enforced Value / State | Blocker Reference |
|---|---|---|
| CIB / Edahabia Online Payments | `FEATURE_CIB_EDAHABIA_ENABLED=false`, `PAYMENT_MODE=sandbox` | `OPEN-17` |
| Algerian Courier APIs | `BlockedOfficialCourierAdapter` (no live courier credentials) | `OPEN-15`, `OPEN-16` |
| WhatsApp / Email / SMS Channels | `DisabledChannelAdapter` (outbox queues durably; zero external sends) | `OPEN-18` |
| Automated Abaya Size Assistant | `FEATURE_SIZE_ASSISTANT_AUTO=false` | `OPEN-07..09` |
| Third-Party Analytics | `FEATURE_THIRD_PARTY_ANALYTICS=false` | PRD v1.0 |
| Test Mock Providers | `ALLOW_TEST_MOCK_PROVIDERS=false` (hard-blocked by `env.mjs`) | Security Policy |
