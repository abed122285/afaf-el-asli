# AFAF EL ASLI — Architecture Decision Record (ADR)

**Version:** 1.0  
**Date:** 2026-12-08  
**Status:** Proposed Recommendation — Pending Algerian Legal, Hosting & Provider Validation  
**Reference:** `AFAF_EL_ASLI_PRD_v1.0.md`, `AFAF_EL_ASLI_Architecture_UX_Blueprint_v0.1.md`

---

## 1. Decision Context

AFAF EL ASLI requires a production-grade B2C modest-fashion e-commerce platform for the Algerian market supporting:
- True bilingual **Arabic (RTL)** and **French (LTR)** storefronts and transactional messages.
- Variant-level transactional inventory (`on_hand`, `reserved`, `available`) per unique SKU with immutable audit movements.
- Separate product attribute models for **Abayas** (numeric sizes 40–52 + conditional size assistant) and **Hijabs** (model-configurable attributes, never 40–52).
- **COD** (manual phone/WhatsApp confirmation) + **CIB & Edahabia** online payments (strict server-side verification, idempotent callbacks, zero PAN/CVV storage).
- Multi-courier **Home Delivery** & **Stop Desk** coverage/rate matrix across 58 wilayas (only where verified) + manual shipment fallback.
- Multi-role back office (**6 RBAC roles**, deny-by-default server-side enforcement, Audit Log).
- Compliance with Algerian **Law 18-05** (e-commerce, Art. 8 in-country hosting & `.com.dz`, Art. 9 CNRC domain deposit), **Law 18-07 amended by Law 25-11** (personal data protection), and **Law 26-02** (trust services & e-ID).

---

## 2. Candidate Architecture Evaluation

| Criterion | Option A: Next.js (App Router) + TypeScript + PostgreSQL + Drizzle ORM *(Recommended)* | Option B: Laravel (PHP) + Blade/Inertia + PostgreSQL | Option C: Headless Commerce (Medusa/Saleor) + Custom Frontend | Option D: Managed SaaS (Shopify) / WooCommerce |
|---|---|---|---|---|
| **Algerian Law 18-05 (In-Country Hosting)** | **High** — Self-hostable as Docker/Node.js + PostgreSQL on any Algerian VPS/dedicated server or sovereign cloud. | **High** — Self-hostable on Algerian VPS/dedicated hosting. | **Medium** — Self-hostable, but heavier multi-service footprint. | **Low (Shopify)** — Foreign SaaS hosting conflicts with Art. 8 in-country hosting requirement. WooCommerce is self-hostable but plugin-heavy. |
| **CIB / Edahabia (SATIM / GIE Monétique) Compatibility** | **High** — Clean server-side TypeScript adapters for REST/redirect/webhook verification; zero vendor lock-in. | **High** — Mature server-side HTTP/webhook handling. | **Medium** — Requires custom payment plugins inside framework conventions. | **Low–Medium** — Relies on third-party plugins with variable auditability and maintenance risk. |
| **Transactional Inventory & Audit Integrity** | **High** — Native PostgreSQL `SERIALIZABLE` / row-level `FOR UPDATE` locking + Drizzle typed SQL transactions. | **High** — Native PostgreSQL support via Eloquent/Query Builder. | **Medium** — Opinionated inventory model requires overrides for COD reservation TTL & manual inspection returns. | **Low (WooCommerce)** — Weak concurrency under stock contention without heavy customization. |
| **Bilingual RTL/LTR & Luxury Editorial UX** | **Very High** — SSR/RSC for fast mobile LCP, full control over Atelier Wine tokens, CSS logical properties, independent AR/FR QA. | **High** — Good with Inertia/React, more boilerplate for SSR SEO. | **High** — Frontend still requires building Next.js anyway. | **Low–Medium** — Theme constraints fight custom editorial design & conditional size assistant rules. |
| **Security & RBAC Control** | **High** — Explicit server-side middleware, deny-by-default RBAC, `scrypt`/Argon2id, HttpOnly cookies, strict Zod validation. | **High** — Built-in policies/gates and CSRF. | **Medium** — Complex multi-layer auth between storefront, admin, and core API. | **Low (WooCommerce)** — Large plugin attack surface. |
| **Operational Complexity & Maintenance** | **Balanced** — Single unified TypeScript monorepo (Storefront + API + Admin + Workers). | **Low–Medium** — Requires separate JS toolchain for rich interactive UX. | **High** — Two separate codebases + upgrades across commerce engine + storefront. | **Low initially, High later** — Plugin conflicts and customization ceiling. |

---

## 3. Classification of Decisions

### 3.1 Evidence-Backed Architectural Decisions (Approved for Foundation Implementation)
1. **Normalized Relational Database (PostgreSQL target):** Required for ACID transactions on inventory reservation/deduction, strict foreign keys, `UNIQUE` SKU enforcement, integer minor-unit monetary storage (`BIGINT` centimes, zero floats), and immutable audit/movement logs.
2. **Provider-Neutral Adapter Layer:** Payment (`PaymentAdapter`), Delivery (`DeliveryAdapter`), Notification (`NotificationAdapter`), and Media Storage (`StorageAdapter`) are decoupled behind interfaces so no core domain module depends on a single vendor.
3. **Server-Side Deny-by-Default RBAC:** All 6 PRD roles are enforced in server-side middleware and service layers — never trusted from client UI state.
4. **Launch-Gate Feature Flags:** Unvalidated capabilities (automated Abaya size recommendation, live CIB/Edahabia checkout, 360° media, external notifications) are isolated behind explicit environment flags defaulting to `false` / `sandbox`.
5. **Immutable Brand Asset Verification:** The supplied original logo PNG is stored unchanged and verified by SHA-256 checksum in automated tests.

### 3.2 Recommended Stack (Pending Final Stakeholder Sign-Off — `OPEN-05`)
- **Application Framework:** Next.js (App Router) + React + TypeScript (strict mode).
- **Database & ORM:** PostgreSQL 16+ with Drizzle ORM and versioned SQL migrations + rollback scripts.
- **Validation:** Zod schemas at all API/form boundaries.
- **Authentication:** First-party secure session cookies (`HttpOnly`, `SameSite=Lax`, `Secure` in production) backed by PostgreSQL sessions, `crypto.scrypt` password hashing, CSRF token verification, and TOTP MFA for staff accounts before Go-Live.
- **Durable Background Jobs:** PostgreSQL-backed durable job queue (e.g., `pg-boss` or `graphile-worker`) to avoid adding Redis operational overhead on Algerian VPS/dedicated hosting while ensuring atomic retries for WhatsApp/Email/SMS notifications, payment reconciliation, and reservation expiry.
- **Search:** PostgreSQL `pg_trgm` + custom Arabic/French normalization layer (Alef/Ya/Ta Marbuta/diacritics + French accents + approved synonym table) for MVP, avoiding external search cluster complexity until catalog scale warrants Meilisearch.
- **Object Storage:** S3-compatible object storage hosted inside Algeria (e.g., MinIO self-hosted or Algerian cloud S3) once `OPEN-04` is legally validated.

### 3.3 Items Explicitly Pending Legal & Provider Validation (DO NOT Finalize Yet)
- **Production Hosting Provider & Data Center Location (`OPEN-04`):** Not selected. Must be verified in writing to satisfy Law 18-05 Art. 8 (hosted in Algeria) and Law 18-07 / Law 25-11 data residency rules.
- **Domain & CNRC Deposit (`OPEN-03`):** `.com.dz` acquisition and CNRC registration pending owner action.
- **Payment Gateway Acquirer & SATIM Homologation (`OPEN-17`):** CIB and Edahabia production integration cannot be enabled until merchant contracts, API specs, sandbox credentials, and SATIM certification are completed.
- **Courier Partners & Coverage Matrix (`OPEN-15`, `OPEN-16`):** No courier selected yet; Home/Stop Desk serviceability remains admin-configurable.
- **Notification Providers (`OPEN-18`):** WhatsApp Business API, Email SMTP/API, and SMS providers not yet contracted.

---

## 4. Consequences & Local Sandbox Execution Strategy

Because the current sandbox VM has Node.js 18.20.4 and Python 3.11/SQLite 3.40 without outbound internet access (`npm install` disabled) or a local PostgreSQL server:
- The **production target** (`package.json`, `tsconfig.json`, `drizzle.config.ts`, `src/db/schema.ts`, PostgreSQL SQL migrations + rollback) is scaffolded cleanly so `npm install && npm run db:migrate && npm run build` works directly in any connected PostgreSQL environment.
- Simultaneously, all **Phase 1 foundation modules** (i18n AR/FR, DZD money formatting, `scrypt` auth, HMAC sessions, CSRF, rate limiting, 6-role RBAC, order/payment/inventory state machines, adapter contracts, and a runnable bilingual HTTP foundation server) are implemented in zero-dependency ES Modules (`.mjs`) and verified immediately with `node --test` and real SQLite transactional tests.
