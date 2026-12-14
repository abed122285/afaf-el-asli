# AFAF EL ASLI — Open Decisions & External Approval Register

**Date:** 2026-12-08  
**Policy:** No business, legal, product, sizing, payment, or delivery data is invented. Unresolved items are isolated behind configuration placeholders or disabled feature flags until formally approved.

---

## 1. PRD Open Decisions (`OPEN-01` – `OPEN-24`)

| ID | Decision / Required Data | Owner | Blocking Phase | Current Safe Placeholder / Gate |
|---|---|---|---|---|
| **OPEN-01** | Exact CNRC commercial register activity wording & activity code | Brand Owner + Legal Counsel | Phase 9 (Go-Live) | Isolated; no unverified legal claim published |
| **OPEN-02** | Official merchant legal info (Legal Name, RC, NIF, Address, Phone, Email) | Brand Owner / Accountant | Phase 9 (Go-Live) | Env placeholders `MERCHANT_*=PENDING_*` |
| **OPEN-03** | `.com.dz` domain acquisition & CNRC domain deposit (Law 18-05 Art. 8–9) | Brand Owner | Phase 9 (Go-Live) | Local dev URL only |
| **OPEN-04** | Production hosting provider inside Algeria (Law 18-05 Art. 8 + Law 18-07/25-11) | Brand Owner + Architect | Phase 9 (Go-Live) | No production host chosen; Docker/Node+PG portable |
| **OPEN-05** | Final production technology stack approval | Brand Owner + Architect | Phase 1 Sign-off | Recommended Next.js + TS + PostgreSQL + Drizzle |
| **OPEN-06** | Default storefront locale on first visit (`ar` vs `fr`) | Brand Owner | Phase 2 / Launch | `DEFAULT_LOCALE=ar` (RTL) per Master Prompt; env-configurable |
| **OPEN-07** | Validated workshop Abaya measurement chart (sizes 40–52 per model) | Workshop | Phase 2 (Size Assistant) | `FEATURE_SIZE_ASSISTANT_AUTO=false`; static guide + support link only |
| **OPEN-08** | Customer body measurement inputs required by the Size Assistant | Workshop | Phase 2 (Size Assistant) | Disabled until `OPEN-07` delivered |
| **OPEN-09** | Between-size recommendation & fit rules | Workshop | Phase 2 (Size Assistant) | Disabled; zero invented fit formulas |
| **OPEN-10** | Hijab variant attributes schema per model | Workshop / Merchandising | Phase 2 (Catalog) | Flexible `attributes_json` column; numeric 40–52 forbidden on Hijabs |
| **OPEN-11** | Official bilingual color catalog (names AR/FR + hex/swatch codes) | Merchandising | Phase 2 (Catalog) | Admin-configurable variant color fields |
| **OPEN-12** | Authentic product catalog (titles, descriptions, fabrics, care, DZD prices, stock, photos) | Merchandising | Phase 2 / Launch | Zero fabricated products in production |
| **OPEN-13** | Stock reservation TTL during checkout & payment window | Brand Owner + Ops | Phase 3 (Inventory) | Configurable `STOCK_RESERVATION_TTL_MINUTES=30` |
| **OPEN-14** | COD failed-call retry count & auto-cancellation policy | Brand Owner + Order Team | Phase 4 (Checkout/Orders) | Configurable `COD_MAX_CONFIRMATION_ATTEMPTS=3` |
| **OPEN-15** | Selected Algerian courier partner(s) & signed contracts | Brand Owner | Phase 6 (Delivery) | `DeliveryAdapter` abstraction + manual shipment fallback |
| **OPEN-16** | Verified wilaya/commune/Stop Desk coverage matrix & rate card | Courier + Ops | Phase 4 / 6 | Only admin-enabled serviceable zones shown at checkout |
| **OPEN-17** | Acquiring bank & GIE Monétique / SATIM homologation for CIB & Edahabia | Brand Owner / Accountant | Phase 5 / Go-Live | `FEATURE_CIB_ENABLED=false`, `FEATURE_EDAHABIA_ENABLED=false`, `PAYMENT_MODE=sandbox` |
| **OPEN-18** | WhatsApp Business API, Email, and SMS provider selection & templates | Brand Owner | Phase 6 (Notifications) | Disabled adapters with bilingual template registry |
| **OPEN-19** | Approved CGV, Privacy Policy, Delivery, Returns/Exchange/Refund & Complaints policies (AR/FR) | Brand Owner + Legal Counsel | Phase 9 (Go-Live) | CMS `content_pages` with explicit `draft`/`pending_legal_review` status |
| **OPEN-20** | Tax regime, TTC pricing display & invoice format compliance | Accountant | Phase 4 / 9 | Integer centimes DZD + configurable invoice template |
| **OPEN-21** | Data retention durations & account deletion legal constraints (Law 18-07/25-11) | Legal Counsel | Phase 8 / 9 | Anonymization preserves legally required order/invoice records |
| **OPEN-22** | Final staff headcount & exact role/permission assignments | Brand Owner | Phase 7 / 9 | 6 PRD RBAC roles seeded as baseline |
| **OPEN-23** | Production SLA, availability, backup RPO/RTO targets | Architect + Host + Owner | Phase 9 (Go-Live) | Baseline daily encrypted backups + restore rehearsal |
| **OPEN-24** | Owner sign-off on Brand Story copy (including "15+ years workshop experience" claim) | Brand Owner | Phase 2 / Go-Live | Claim withheld from published UI until approved |

---

## 2. Audit-Discovered Discrepancies Requiring Confirmation

- **CONF-01:** Confirm `ar` (RTL) as the permanent default landing locale (reconciling PRD FR-007 `Open` with Master Prompt §2).
- **CONF-02:** Confirm consolidated Admin sidebar routes (14 top-level routes with sub-tabs covering all 18 PRD back-office functions).
- **CONF-04:** Confirm `AFAF EL ASLI` (single `S`) as the sole canonical Latin brand spelling across domain, invoices, and metadata.
