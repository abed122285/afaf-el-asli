# AFAF EL ASLI — Production Readiness Checklist

**Overall Production Release Decision:** **NOT READY FOR LIVE PRODUCTION ACTIVATION** — Technical application hardening is complete in sandbox, but PostgreSQL 16 live verification, PostgreSQL backup/restore verification, and external business/legal gates remain **OPEN**.

| Gate | Category | Status | Evidence / Next Action |
|---|---|---|---|
| 1 | Brand Identity & Atelier Wine RTL/LTR Parity | **VERIFIED** | `tests/brand.test.mjs`, `tests/i18n.test.mjs`, immutable logo SHA-256 verified. |
| 2 | Catalog, Smart Search, Cart, Wishlist, COD Checkout | **VERIFIED (Sandbox)** | `tests/catalog.test.mjs`, `tests/phase3_*`, `tests/phase4_*`. |
| 3 | All 8 Admin Reports + Formula-Safe CSV + RBAC | **VERIFIED (Sandbox)** | `tests/phase7_*`, `tests/phase8_production_readiness.test.mjs`. |
| 4 | Database-Level Audit Log Immutability Triggers (`0007`) | **VERIFIED (SQLite) / READY FOR PG** | Verified in SQLite; PostgreSQL trigger verified via `scripts/pg-validate-migrations.sh`. |
| 5 | Security Headers, Secret Redaction, Startup Env Validator | **VERIFIED** | `tests/phase8_production_readiness.test.mjs`, 0 committed secrets found. |
| 6 | **PostgreSQL 16+ Migrations, Rollbacks & Concurrency** | **OPEN — RELEASE BLOCKER** | Run `.github/workflows/ci-cd.yml` (`postgresql-16-validation` job) against live PostgreSQL 16. |
| 7 | **PostgreSQL Backup & Disposable Restore Drill** | **OPEN — RELEASE BLOCKER** | Execute `scripts/pg-backup-restore-verify.sh` on staging PostgreSQL 16. |
| 8 | **Dependency Lockfile & Live `npm audit`** | **OPEN — RELEASE BLOCKER** | Generate `package-lock.json` and pass `npm audit --audit-level=high` in CI. |
| 9 | **External Business, Courier, Payment & Legal Gates** | **BLOCKED_EXTERNAL_DEPENDENCY** | Tracked in `docs/BUSINESS_BLOCKER_REGISTER.md`. |
