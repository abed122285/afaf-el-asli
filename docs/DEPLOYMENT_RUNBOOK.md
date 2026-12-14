# AFAF EL ASLI — Production Deployment Runbook & Go-Live Gates

**Version:** 1.0  
**Date:** 2026-12-08  
**Warning:** Production deployment is **BLOCKED** until every mandatory Legal, Hosting, Payment, and Operational gate below is verified and signed off.

---

## 1. Mandatory Go-Live Gates (Algerian Compliance & Operations)

- [ ] **Law 18-05 Art. 8 (Hosting & Domain):** Production server & PostgreSQL database verified in writing to be hosted inside Algeria; `.com.dz` domain registered.
- [ ] **Law 18-05 Art. 9 (CNRC Deposit):** Domain name deposited with CNRC; commercial register activity code confirmed to cover e-commerce & garment retail (`OPEN-01`, `OPEN-03`).
- [ ] **Law 18-05 Art. 11 & 20 (Merchant Identity & Invoicing):** Official RC, NIF, legal address, contact details, and accountant-approved TTC invoice template configured (`OPEN-02`, `OPEN-20`).
- [ ] **Law 18-07 / Law 25-11 & Law 26-02 (Privacy & Trust Services):** Legal counsel approval of bilingual AR/FR CGV, Privacy Policy, Returns/Refund Policy, data retention schedule, and consent records (`OPEN-19`, `OPEN-21`).
- [ ] **Payments (`OPEN-17`):** Acquiring bank contract signed; GIE Monétique / SATIM homologation passed for CIB and Edahabia; live secrets injected via Secrets Manager; `PAYMENT_MODE=live` verified only after sandbox & pre-prod tests pass.
- [ ] **Delivery (`OPEN-15`, `OPEN-16`):** Contracted courier(s) configured; only verified serviceable wilayas/communes/Stop Desks enabled.
- [ ] **Abaya Size Assistant (`OPEN-07` – `OPEN-09`):** Keep `FEATURE_SIZE_ASSISTANT_AUTO=false` unless the workshop measurement chart and between-size rules have been entered and QA-tested.
- [ ] **Security & Backups:** HTTPS/TLS 1.3 enforced, `COOKIE_SECURE=true`, Staff TOTP MFA enabled, daily encrypted PostgreSQL backups scheduled, and restore rehearsal documented.

---

## 2. Deployment & Rollback Procedure

1. Take an encrypted pre-deployment database snapshot (`pg_dump --format=custom`).
2. Run migrations: `npm run db:migrate`.
3. Deploy immutable build artifact with environment secrets loaded from Secrets Manager.
4. Run smoke tests: `/api/health`, `/ar`, `/fr`, `/admin` (401 unauthenticated), and read-only catalog check.
5. **Rollback:** Restore previous build container; if schema rollback is required, restore from the pre-deployment snapshot or execute `db/migrations/0001_initial_schema.rollback.sql` in staging first.
