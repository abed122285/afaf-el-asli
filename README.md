# AFAF EL ASLI (عفاف الأصلي) — E-Commerce Platform

Bilingual (**Arabic RTL** default / **French LTR**) B2C modest-fashion e-commerce platform for **AFAF EL ASLI** (Abayas & Hijabs, Algerian market, `DZD / DA`).

---

## Current Phase Status

| Phase | Scope | Status |
|---|---|---|
| **Phase 0** | Source Audit, ADR, Project Initialization, Configs, Brand Asset Integrity | **Completed & Verified** |
| **Phase 1** | 36-Table Normalized Schema (PG/Rollback/SQLite/Drizzle 1-to-1 Parity) & Migrations, Auth (`scrypt`/HMAC/CSRF), 6-Role Server-Side RBAC, AR/FR Localization, State Machines, Adapter Contracts, Runnable Foundation Server | **Completed & Verified** |
| **Phase 2** | Catalog Repository, Bilingual AR/FR Smart Search (Synonyms + Typo Tolerance + Autocomplete), Category-Aware Filters, Product Details, RBAC Product API & Full Storefront Sitemap | **Completed & Verified** |
| **Phase 3** | Transactional Per-SKU Inventory (Concurrency-Safe + Ledger + RBAC), Guest & Customer Cart + Idempotent Merge, Guest & Customer Wishlist + Deduplicated Merge, AR/FR Storefront Cart/Wishlist UI | **Completed & Verified** |
| **Phase 4** | Checkout (Guest & Account), Customer Addresses, Algeria 69-Wilaya Geo (Law 26-06), Verified Home/Stop Desk Quotes, Persistent ACID Order Creation & Manual COD Confirmation | **Completed & Verified (PostgreSQL Verification Pending)** |
| **Phase 5** | Provider-Independent Payment Architecture, State Machine, Webhook Security, Independent Server Verification, Reconciliation & Admin UI (Live CIB/Edahabia Sandbox BLOCKED pending Bank/SATIM Onboarding) | **Architecture Verified / Official Gateway BLOCKED** |
| **Phase 6** | Multi-Provider Shipments, Tracking, Courier Webhooks & Durable Bilingual Notification Outbox (Live Courier APIs & WhatsApp/Email/SMS Channels BLOCKED pending Provider Credentials) | **Architecture Verified / Official Providers BLOCKED** |
| **Phase 7–9** | Full Admin Back-Office UI & Reports, E2E QA, Algerian Production Go-Live | **Scheduled Next** |

---

## Brand & Compliance Guardrails

- **Immutable Logo:** `public/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png` is preserved byte-for-byte (`SHA-256: ead8d7d5...`) and verified in automated tests.
- **Atelier Wine Design System:** Deep Bordeaux `#64283E`, Soft Porcelain `#F4EEE7`, Dusty Taupe `#C5B2A7`, Dark Espresso `#382B29`, Antique Gold `#B18B56`, Champagne `#E4D0AE`; `IBM Plex Sans Arabic`, `Cormorant Garamond`, `Inter`.
- **Strict Non-Fabrication & Launch Gates:**
  - Automated Abaya size recommendations remain **disabled** (`FEATURE_SIZE_ASSISTANT_AUTO=false`) until the workshop supplies and approves the measurement chart (`OPEN-07..09`).
  - Numeric sizes `40–52` apply strictly to **Abayas** and are forbidden on **Hijabs**.
  - CIB & Edahabia live payments remain **disabled** (`PAYMENT_MODE=sandbox`) until acquiring bank & GIE Monétique / SATIM homologation (`OPEN-17`).
  - No production host is chosen prior to Algerian Law 18-05 & Law 18-07/25-11 legal validation (`OPEN-04`).

---

## Quick Verification

```bash
# Run all Node.js unit/integration tests + SQLite transactional DB tests
npm run test:all

# Start local bilingual foundation server (AR RTL / FR LTR + RBAC Admin)
npm run dev:sandbox
```

## Documentation Index

- [`docs/SOURCE_AUDIT.md`](docs/SOURCE_AUDIT.md) — Audit of all source files, contradictions, and gaps
- [`docs/PRD_TRACEABILITY.md`](docs/PRD_TRACEABILITY.md) — PRD FR-001..FR-206 mapping
- [`docs/ARCHITECTURE_DECISION_RECORD.md`](docs/ARCHITECTURE_DECISION_RECORD.md) — Stack & compliance evaluation
- [`docs/DATABASE_ERD.md`](docs/DATABASE_ERD.md) — Normalized 46-table ERD & migration rules (Migrations 0001–0007)
- [`docs/API.md`](docs/API.md) — Complete HTTP API reference (Phases 1–8)
- [`docs/SECURITY.md`](docs/SECURITY.md) — Auth, 6-role RBAC, webhook & privacy controls
- [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md) — Payment, Delivery & Notification adapter contracts
- [`docs/ENVIRONMENT_SETUP.md`](docs/ENVIRONMENT_SETUP.md) — Local sandbox & PostgreSQL setup
- [`docs/TEST_PLAN.md`](docs/TEST_PLAN.md) — Automated QA & acceptance criteria
- [`docs/DEPLOYMENT_RUNBOOK.md`](docs/DEPLOYMENT_RUNBOOK.md) — Algerian Go-Live gates & rollback
- [`docs/OPEN_DECISIONS.md`](docs/OPEN_DECISIONS.md) — Register of `OPEN-01`..`OPEN-24`
- [`docs/CHANGELOG.md`](docs/CHANGELOG.md) — Version history

### Phase 8 — Production Readiness, Security, Performance & Operations Docs
- [`docs/PHASE8_AUDIT_REPORT.md`](docs/PHASE8_AUDIT_REPORT.md) — Pre-production audit & open blockers
- [`docs/SECURITY_AUDIT_REPORT.md`](docs/SECURITY_AUDIT_REPORT.md) — Security audit, fixes & risk classification
- [`docs/PERFORMANCE_REPORT.md`](docs/PERFORMANCE_REPORT.md) — Measured benchmark baseline & budgets
- [`docs/POSTGRESQL_SETUP_AND_VALIDATION.md`](docs/POSTGRESQL_SETUP_AND_VALIDATION.md) — PostgreSQL 16+ migration, locking & concurrency guide
- [`docs/BACKUP_AND_RESTORE_RUNBOOK.md`](docs/BACKUP_AND_RESTORE_RUNBOOK.md) — Backup & disposable restore runbook
- [`docs/INCIDENT_RESPONSE_RUNBOOK.md`](docs/INCIDENT_RESPONSE_RUNBOOK.md) — Incident triage & rollback runbook
- [`docs/CICD_AND_DEPLOYMENT_GUIDE.md`](docs/CICD_AND_DEPLOYMENT_GUIDE.md) — CI/CD workflow & container deployment guide
- [`docs/ENVIRONMENT_VARIABLES.md`](docs/ENVIRONMENT_VARIABLES.md) — Strict environment variable reference
- [`docs/PRODUCTION_READINESS_CHECKLIST.md`](docs/PRODUCTION_READINESS_CHECKLIST.md) — Release readiness gate status
- [`docs/BUSINESS_BLOCKER_REGISTER.md`](docs/BUSINESS_BLOCKER_REGISTER.md) — External business & legal blocker register

### Phase 9 — Staging Validation & Production Go/No-Go Docs
- [`docs/PHASE9_STAGING_VALIDATION_REPORT.md`](docs/PHASE9_STAGING_VALIDATION_REPORT.md) — Staging validation report & owner provisioning requirements
- [`docs/FINAL_PRODUCTION_GO_NO_GO.md`](docs/FINAL_PRODUCTION_GO_NO_GO.md) — Evidence-based Production Go/No-Go decision (`NO-GO` pending PG 16, CI audit & business/legal gates)
- [`docs/RELEASE_EVIDENCE_INDEX.md`](docs/RELEASE_EVIDENCE_INDEX.md) — Executed vs. blocked commands, exit codes & artifact index

### Phase 10 — Vercel Staging Deployment Preparation Docs
- [`docs/VERCEL_COMPATIBILITY_AUDIT.md`](docs/VERCEL_COMPATIBILITY_AUDIT.md) — Vercel Serverless compatibility audit & gaps
- [`docs/VERCEL_STAGING_DEPLOYMENT_GUIDE.md`](docs/VERCEL_STAGING_DEPLOYMENT_GUIDE.md) — Step-by-step Vercel Staging deployment procedure
- [`docs/VERCEL_STAGING_ENVIRONMENT.md`](docs/VERCEL_STAGING_ENVIRONMENT.md) — Complete Staging environment variables inventory
- [`docs/VERCEL_STAGING_VALIDATION_REPORT.md`](docs/VERCEL_STAGING_VALIDATION_REPORT.md) — Phase 10 validation report
- [`docs/VERCEL_STAGING_ROLLBACK_GUIDE.md`](docs/VERCEL_STAGING_ROLLBACK_GUIDE.md) — Application & DB rollback guide
- [`docs/VERCEL_DEPLOYMENT_LIMITATIONS.md`](docs/VERCEL_DEPLOYMENT_LIMITATIONS.md) — Serverless limitations & mitigations

### Supabase Staging Provisioning & Security Docs (`afaf-el-asli-staging`, PostgreSQL 17.12, `eu-west-3`)
- [`docs/SUPABASE_STAGING_SETUP_REPORT.md`](docs/SUPABASE_STAGING_SETUP_REPORT.md) — Live project provisioning summary & remaining owner actions
- [`docs/SUPABASE_STAGING_BASELINE.md`](docs/SUPABASE_STAGING_BASELINE.md) — Pre-migration PostgreSQL 17.12 live baseline
- [`docs/SUPABASE_DATABASE_SECURITY_REPORT.md`](docs/SUPABASE_DATABASE_SECURITY_REPORT.md) — Dedicated roles (`afaf_app`, `afaf_migrator`), 46/46 RLS, Data API lockdown & 0-warning advisor results
- [`docs/SUPABASE_STAGING_MIGRATION_REPORT.md`](docs/SUPABASE_STAGING_MIGRATION_REPORT.md) — Applied migrations `0001`–`0009` & live integrity verification
- [`docs/SUPABASE_STAGING_BACKUP_RECOVERY.md`](docs/SUPABASE_STAGING_BACKUP_RECOVERY.md) — Plan capabilities & manual `pg_dump`/restore plan
- [`docs/SUPABASE_TO_VERCEL_CONNECTION_GUIDE.md`](docs/SUPABASE_TO_VERCEL_CONNECTION_GUIDE.md) — Supavisor Transaction Pooler vs. Session/Direct handoff for Vercel
- [`docs/POSTGRESQL_APPLICATION_COMPATIBILITY.md`](docs/POSTGRESQL_APPLICATION_COMPATIBILITY.md) — Full workflow compatibility matrix (`501 PG_COMMAND_NOT_YET_PORTED` tracking)
- [`docs/SUPABASE_STAGING_EVIDENCE_INDEX.md`](docs/SUPABASE_STAGING_EVIDENCE_INDEX.md) — Live PostgreSQL 17.12 vs. local sandbox evidence index
