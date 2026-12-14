# AFAF EL ASLI — Source Document Audit

**Date:** 2026-12-08  
**Phase:** Phase 0 — Source Audit & Project Initialization  
**Scope:** All attached upload-pack files and referenced Google Drive project artifacts.

---

## 1. Authority Hierarchy Applied

Per the Master Execution Prompt (§1), conflicts are documented transparently and evaluated against this hierarchy (never silently resolved):

1. Explicit user-approved decisions and corrections (including Master Execution Prompt).
2. `AFAF_EL_ASLI_PRD_v1.0.md` / `.docx` — Primary functional requirements.
3. Approved brand identity (`Atelier Wine` palette, Typography & Graphic Identity System v1.0) and original logo assets (`AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png`).
4. `AFAF_EL_ASLI_High_Fidelity_Design_System_v1.0.zip` & `Design_System_Specification_v1.0` — Visual implementation reference.
5. `AFAF_EL_ASLI_UX_UI_Wireframes_v0.1.zip` / `.md` / `.html` — Screen structure and navigation.
6. `AFAF_EL_ASLI_Architecture_UX_Blueprint_v0.1.md` / `.docx` — Proposed architecture and guidance.
7. Older prototypes and supplementary references (e.g., earlier Drive HTML prototypes).

---

## 2. Inventory of Audited Source Files

### 2.1 Attached Upload Pack (`AFAF_EL_ASLI_Gemini_Complete_Upload_Pack.zip`)

| # | File | Format / Size | Authority Level | Purpose & Extracted Baseline |
|---|---|---|---|---|
| 1 | `AFAF_EL_ASLI_Gemini_Master_Execution_Prompt.md` | MD (244 lines) | Level 1 | Master engineering brief, 9-phase controlled rollout, 12 required docs, non-fabrication & compliance rules. |
| 2 | `AFAF_EL_ASLI_Gemini_Upload_Manifest.md` | MD (20 lines) | Level 1 | Pack index and warning that HTML files are design references only and logo is immutable. |
| 3 | `AFAF_EL_ASLI_PRD_v1.0.md` (+ `.docx`) | MD (1,077 lines) | Level 2 | Complete B2C e-commerce PRD: FR-001..FR-206, order/payment/inventory lifecycles, 6 RBAC roles, Algerian Laws 18-05, 18-07/25-11, 26-02, acceptance criteria, OPEN-01..OPEN-24. |
| 4 | `AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png` | PNG 987×1024 RGBA (631 KB) | Level 3 | **Immutable** primary transparent gold monogram logo. SHA-256: `ead8d7d53002375dd157462964f681fcb21cb9370a09139542e069a9a0e145fd`. Verified identical across root pack, Hi-Fi zip, and Wireframes zip. |
| 5 | `AFAF_EL_ASLI_Master_Logo_Black_Background.png` | PNG 987×1024 RGB (533 KB) | Level 3 | **Immutable** black-background variant of master logo. SHA-256: `9d95635a17357322c7dae1170a2034501f748cc4fa72e96c6df603b9fc868beb`. |
| 6 | `AFAF_EL_ASLI_Design_System_Specification_v1.0.md` (+ `.docx`) | MD (147 lines) | Level 4 | Atelier Wine tokens, IBM Plex Sans Arabic / Cormorant Garamond / Inter, 4px spacing scale, fabric gradients, component rules, accessibility & non-fabrication criteria. |
| 7 | `AFAF_EL_ASLI_High_Fidelity_Design_System_v1.0.zip` | ZIP (9 files) | Level 4 | Contains `tokens/design-tokens.json`, `styles/design-tokens.css`, `styles/rtl.css`, `components/components.css`, `preview.html`, `README.txt`, immutable logo, and identical design spec MD/DOCX. |
| 8 | `AFAF_EL_ASLI_High_Fidelity_UI_v1.0.html` | HTML (884 KB) | Level 4 | Standalone high-fidelity design prototype (Storefront + Checkout + Admin preview). Design reference only; no backend. |
| 9 | `AFAF_EL_ASLI_High_Fidelity_UI_Overview.png` | PNG (277 KB) | Level 4 | Visual overview sheet of Desktop Home, Product Detail, Checkout, and Admin Dashboard in Arabic RTL. |
| 10 | `AFAF_EL_ASLI_UX_UI_Wireframes_v0.1.md` (+ `.docx`, `.html`, `.zip`) | MD (211 lines) / HTML (884 KB) | Level 5 | Storefront sitemap (20 routes) and Admin sitemap (14 routes), wireframe component inventory, responsive rules, and 8 open design dependencies. |
| 11 | `AFAF_EL_ASLI_Architecture_UX_Blueprint_v0.1.md` (+ `.docx`) | MD (455 lines) | Level 6 | Provider-neutral layered architecture, candidate stack (Next.js + TS + PostgreSQL + Drizzle), 22 initial domain entities, order/payment/inventory state machines, RBAC baseline, and 10 technical decision gates. |

### 2.2 Supplementary Google Drive Artifacts (`Drive/AFAF EL ASSLI`)

| File | Authority Level | Notes & Relevance |
|---|---|---|
| `AFAF_EL_ASLI_Atelier_Wine_Color_Palette.md` | Level 3 | Confirms exact Atelier Wine hex palette (`#64283E`, `#F4EEE7`, `#C5B2A7`, `#382B29`, `#B18B56`, `#E4D0AE`) and contrast rules (never use Antique Gold for small body text on light backgrounds). |
| `AFAF_EL_ASLI_Typography_Graphic_Identity_System_v1.0.md` | Level 3 | Confirms Cormorant Garamond + IBM Plex Sans Arabic + Inter, Balanced Luxury editorial hierarchy, and fabric-fold graphic rule (never derived from AF monogram). |
| `عفاف الأصلي _ AFAF EL ASLI — دار العباءات والحجابات الراقية (1).html` | Level 7 (Superseded prototype) | Earlier static prototype using Alexandria/Montserrat fonts and 3D bevels — **superseded** by High-Fidelity Design System v1.0. |
| `atelier_os_afaf_el_assli.html` | Level 7 (Out-of-scope ERP) | Separate workshop/production ERP prototype (`#C99A3D`, `#101116`). **Explicitly out of MVP scope** per PRD §4.2 & FR-130 (no standalone production-management module at launch). |

---

## 3. Contradictions & Discrepancies Identified (NOT Silently Resolved)

| Conflict ID | Topic | Source A | Source B | Engineering Handling |
|---|---|---|---|---|
| **CONF-01** | Default Locale (`ar` vs Open) | `PRD v1.0` FR-007 & OPEN-06 state default language is **not yet decided** (`P0 / Open`). | Master Prompt (§2), Blueprint (§2, §4.1), and Wireframes (§2) specify **Arabic (default RTL)**. | Configured `DEFAULT_LOCALE=ar` in `.env.example` as a reversible env variable, following Level 1 authority while keeping `OPEN-06` open for owner confirmation before Go-Live. |
| **CONF-02** | Admin Sitemap Granularity (13 vs 14 vs 18 routes) | `PRD v1.0` §7.2 lists 18 admin sections (including Categories, Invoices/Sales Documents, Media Library, Notifications & Templates). | Blueprint §4.2 lists 13 routes; Wireframes §4 lists 14 routes (adds `/admin/variants`, omits separate routes for Categories, Invoices, Media, Notifications). | All 18 PRD capabilities are modeled in the DB schema and RBAC matrix. Admin navigation groups closely related tools cleanly (e.g., `/admin/products` includes Categories/Variants/Media tabs, plus dedicated `/admin/invoices` and `/admin/notifications` routes) so zero PRD requirements are dropped. |
| **CONF-03** | State Machine Token Naming | `PRD v1.0` §9.1–§9.2 uses human labels (`Pending Confirmation`, `Paid / Confirmed`, `Unpaid`, `Awaiting Gateway`, `Authorized/Pending`, `Partially Refunded`). | Blueprint §9.1–§9.2 uses uppercase enums (`PENDING_CONFIRMATION`, `PENDING_PAYMENT`, `PAID`, `INITIATED`, `PENDING`, `SUCCEEDED`, `EXPIRED`). | Standardized canonical uppercase DB enums combining both sets (including `READY_AT_STOP_DESK`, `UNPAID`, `PARTIALLY_REFUNDED`) with bilingual AR/FR display labels in `src/lib/i18n/`. |
| **CONF-04** | Brand Spelling (`ASLI` vs `ASSLI`) | PRD, Logo, Design System, and Master Prompt use **`AFAF EL ASLI`** (single `S`). | Google Drive folder and older ERP filename use `AFAF EL ASSLI` (double `S`). | Codebase, copy, and URLs strictly use **`AFAF EL ASLI`** per Level 1–3 authority. |
| **CONF-05** | "15+ Years Experience" Claim | Typography & Visual Identity docs mention "more than 15 years of manufacturing experience". | `PRD v1.0` §2.4 & OPEN-24 explicitly require **owner sign-off** before publishing this claim on the "Our Story" page. | Excluded from published UI copy until `OPEN-24` is approved; rendered via CMS content table (`content_pages`). |
| **CONF-06** | Older Prototype Fonts & Styling | Older Drive HTML prototype used `Alexandria` + `Montserrat` + 3D bevels/glassmorphism. | Approved Brand Identity & High-Fidelity Design System v1.0 mandate **`IBM Plex Sans Arabic`**, **`Cormorant Garamond`**, **`Inter`**, and flat restrained editorial cards. | Strictly enforced High-Fidelity Design System v1.0 tokens (`src/design-system/design-tokens.css`). |

---

## 4. Missing Business Information & External Approval Blockers

No business, legal, product, inventory, measurement, or delivery data has been fabricated. The following items are isolated behind configuration placeholders or disabled feature flags (tracked in `docs/OPEN_DECISIONS.md`):

1. **Legal & Compliance (Algeria):** CNRC commercial activity code verification (`OPEN-01`), official merchant legal identity RC/NIF/address/contact (`OPEN-02`), `.com.dz` domain registration and CNRC deposit (`OPEN-03`), in-country Algerian hosting provider verification under Law 18-05 Art. 8 (`OPEN-04`), Law 18-07 / Law 25-11 privacy review & retention schedule (`OPEN-21`), Law 26-02 trust services review, CGV/Returns/Refund policies (`OPEN-19`), and TTC invoicing/tax compliance (`OPEN-20`).
2. **Payments:** Acquiring bank selection, GIE Monétique / SATIM Web-Marchand homologation, and verification that both CIB and Edahabia are contractually enabled (`OPEN-17`). Online payment flags remain `false` (`PAYMENT_MODE=sandbox`).
3. **Workshop Sizing & Catalog:** Actual Abaya measurement chart (sizes 40–52) and between-size recommendation rules (`OPEN-07`, `OPEN-08`, `OPEN-09` — automated recommendation flag `FEATURE_SIZE_ASSISTANT_AUTO=false`), Hijab variant attributes per model (`OPEN-10`), official bilingual color taxonomy (`OPEN-11`), authentic product catalog/prices/stock/photography (`OPEN-12`).
4. **Operations & Providers:** Stock reservation TTL (`OPEN-13`), COD confirmation retry/cancellation rules (`OPEN-14`), courier partner(s), wilaya/commune/Stop Desk coverage matrix & rate cards (`OPEN-15`, `OPEN-16`), WhatsApp Business API / Email / SMS providers (`OPEN-18`), final staff headcount/role mapping (`OPEN-22`), and hosting SLA/RPO/RTO targets (`OPEN-23`).

---

## 5. Sandbox Environment Audit

| Component | Detected in Sandbox VM | Production Target | Impact & Mitigation |
|---|---|---|---|
| Node.js | `v18.20.4` (`node:test`, `node:http`, `node:crypto`) | Node.js 20+ LTS | Sufficient to run ESM core modules, unit/integration tests, and local HTTP foundation server. |
| npm / Outbound Network | `npm 9.2.0` — **outbound internet disabled in VM** | Full npm registry / CI build | `package.json` and Next.js/Drizzle configs are authored cleanly; `npm install` must be executed once internet access is enabled or in a connected environment. |
| Database | Python `sqlite3 3.40.1` available; **`psql`/PostgreSQL not installed** | PostgreSQL 16+ (hosted in Algeria pending Law 18-05 review) | Production PostgreSQL DDL (`0001_initial_schema.sql` + Drizzle `schema.ts`) authored alongside an exact SQLite relational mirror (`0001_sqlite_compat.sql`) so schema constraints and transactional stock reservations are executed and verified locally right now. |
| Linter | `/usr/bin/eslint` available | ESLint + Prettier + `tsc --noEmit` | Core `.mjs` modules and tests verified locally with `node --test` and syntax/lint checks. |
