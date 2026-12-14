# AFAF EL ASLI — Environment Variables Reference

Validated at startup by `src/lib/config/env.mjs`. Never commit real secrets to Git or documentation.

| Variable | Required in Prod/Staging | Allowed Values / Format | Notes |
|---|---|---|---|
| `APP_ENV` | Yes | `development` \| `test` \| `staging` \| `production` | Controls strict validation, HSTS, and `Secure` cookies. |
| `HOST` | No | Default `127.0.0.1` (`0.0.0.0` in container) | Bind address. |
| `PORT` | No | Integer (default `3000`) | HTTP listen port. |
| `APP_VERSION` | No | Semver / git SHA (default `0.8.0`) | Exposed in `/api/health` and `/api/ready`. |
| `APP_BASE_URL` | **Yes** | `https://...` | Must be HTTPS in `staging` and `production`. |
| `DATABASE_URL` | **Yes** | `postgresql://...` | Must be PostgreSQL in `staging` and `production`. |
| `SESSION_SECRET` | **Yes** | `>= 32` random chars | Non-default; server refuses to start in prod if weak/missing. |
| `CSRF_SECRET` | **Yes** | `>= 32` random chars | Non-default; server refuses to start in prod if weak/missing. |
| `CORS_ALLOWED_ORIGINS` | Recommended | Comma-separated origins | Wildcard `*` is rejected in `staging`/`production`. |
| `DEBUG` | Must be `false` in prod | `true` \| `false` | `true` causes startup failure in `production`. |
| `ALLOW_TEST_MOCK_PROVIDERS` | Must be `false` in prod/staging | `true` \| `false` | Strictly forbidden outside local/automated tests. |
| `DEFAULT_LOCALE` | No | `ar` (default) \| `fr` | Storefront default language. |
| `PAYMENT_MODE` | No | `sandbox` \| `live` | `sandbox` + `FEATURE_CIB_EDAHABIA_ENABLED=true` is rejected in `production`. |
| `FEATURE_CIB_EDAHABIA_ENABLED` | No | `false` (default) | Keep `false` until bank/SATIM homologation (`OPEN-17`). |
| `FEATURE_SIZE_ASSISTANT_AUTO` | No | `false` (default) | Keep `false` until workshop chart approval (`OPEN-07..09`). |
| `FEATURE_THIRD_PARTY_ANALYTICS` | No | `false` | Locked `false` per PRD v1.0. |
| `MAX_JSON_BODY_BYTES` | No | Integer (default `1048576`) | Request payload size safeguard. |
