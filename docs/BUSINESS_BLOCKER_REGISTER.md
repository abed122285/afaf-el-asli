# AFAF EL ASLI — Business & Legal Blocker Register

Distinguishes technical completion from business/external approval. No item may be closed without authoritative documentary evidence.

| Blocker ID | Item | Status | Owner | Blocking Impact |
|---|---|---|---|---|
| `OPEN-17` | SATIM / Acquiring Bank onboarding, official CIB/Edahabia API specs & sandbox/live credentials | **BLOCKED_EXTERNAL_DEPENDENCY** | Business Owner & Acquiring Bank | Online CIB/Edahabia payments remain disabled (`COD` active). |
| `OPEN-15` | Algerian courier contracts, API specifications, credentials & rate cards | **BLOCKED_EXTERNAL_DEPENDENCY** | Operations & Couriers | Live courier shipment creation & webhooks remain disabled. |
| `OPEN-16` | Verified Stop Desk office directory & full 1,541-commune dataset import | **OPEN** | Operations | Only imported verified communes/zones are serviceable at checkout. |
| `OPEN-18` | WhatsApp Business API, Email (SMTP/API), and SMS provider credentials | **BLOCKED_EXTERNAL_DEPENDENCY** | Operations / IT | Notification channels remain disabled; outbox queues durably. |
| `OPEN-07..09` | Approved workshop Abaya measurement chart (`40–52`) | **OPEN** | Atelier / Workshop Lead | Automated Abaya Size Assistant stays disabled (`FEATURE_SIZE_ASSISTANT_AUTO=false`). |
| `OPEN-14` | COD order confirmation SLA, expiry window & retry policy | **OPEN** | Operations | Manual COD confirmation active without auto-expiry timer. |
| `OPEN-01..03, 19..21` | Algerian legal counsel approval of CGV, Privacy Policy (Law 18-07/25-11), Delivery & Returns policies | **OPEN** | Legal Counsel | CMS legal pages remain blocked from publishing without `legalApproved: true`. |
| `OPEN-04` | Production hosting provider selection compliant with Algerian Law 18-05 & Law 18-07/25-11 | **OPEN** | Business Owner / Legal | Deployment remains provider-neutral (`Dockerfile` / Compose). |
| `PG-STAGE-01` | Live PostgreSQL 16+ migration, rollback, concurrency & `pg_dump`/`pg_restore` verification | **OPEN** | DevOps / Engineering | Mandatory technical release blocker before production launch. |
