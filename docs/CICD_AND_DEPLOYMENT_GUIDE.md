# AFAF EL ASLI — CI/CD & Production Deployment Guide

## 1. Automated CI/CD Pipeline (`.github/workflows/ci-cd.yml`)

Every push/PR executes:
1. **Lint, Tests & Supply-Chain Audit:** `eslint --max-warnings=0`, `npm run test:all`, and `npm audit --audit-level=high`.
2. **PostgreSQL 16 Validation Service:** Spins up `postgres:16-alpine`, runs `scripts/pg-validate-migrations.sh` (`0001`–`0007` forward + trigger immutability + reverse rollback `0007`–`0001` + re-apply), runs `scripts/pg-concurrency-test.mjs` (multi-connection last-unit reservation, `SKIP LOCKED` outbox claim, audit immutability), and runs `scripts/pg-backup-restore-verify.sh` (`pg_dump` + disposable `pg_restore`).
3. **Artifact Packaging:** Packages a verified release archive only when all checks succeed.
4. **Gated Environments:** Separate `staging` and `production` GitHub Environments with mandatory manual approval before production deployment. Failing builds never deploy.

## 2. Provider-Neutral Runtime Architecture (`Dockerfile` & `docker-compose.production.yml`)

- **Reverse Proxy / TLS Termination:** Nginx or Caddy in front of `127.0.0.1:3000` handling HTTPS (TLS 1.2+), HSTS, and edge rate limiting.
- **Application Runtime:** Non-root container running `node src/server/start.mjs` with startup `validateRuntimeConfig`, structured JSON logging, `/api/health` (liveness), `/api/ready` (readiness), and graceful `SIGTERM`/`SIGINT` shutdown.
- **Database:** PostgreSQL 16+ on persistent volume (`afaf_pg_data`) with least-privilege `afaf_app` role.
- **Media Storage:** Persistent volume (`afaf_media_storage`) backed up off-host.
- **Hosting Selection Gate (`OPEN-04`):** Hosting provider and region remain provider-neutral until legal review under Algerian Law 18-05 and Law 18-07/25-11 is approved.
