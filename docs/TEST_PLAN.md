# AFAF EL ASLI — Quality Assurance & Test Plan

**Version:** 1.0  
**Date:** 2026-12-08  
**Reference:** `AFAF_EL_ASLI_PRD_v1.0.md` §15 (Acceptance Criteria)

---

## 1. Automated Test Layers

| Layer | Runner | Scope | Status |
|---|---|---|---|
| **Brand & Design System Integrity** | `node --test tests/brand.test.mjs` | Verifies SHA-256 checksum of immutable original logo PNG, exact Atelier Wine hex tokens, approved typography families. | **Active (Phase 1)** |
| **Localization, RTL/LTR & Search Normalizer** | `node --test tests/i18n.test.mjs` | Verifies AR (`rtl`) & FR (`ltr`) dictionaries, DZD integer-centime formatting, Arabic Alef/Ta Marbuta/diacritic & French accent normalization. | **Active (Phase 1)** |
| **Security, Auth & RBAC** | `node --test tests/security.test.mjs` | Verifies `scrypt` password hashing, HMAC session tamper rejection, CSRF verification, sliding-window rate limiting, unguessable order refs, and deny-by-default 6-role RBAC matrix. | **Active (Phase 1)** |
| **Domain State Machines & Adapters** | `node --test tests/domain.test.mjs` | Verifies COD unpaid invariant, strict server-verified online payment transition, Abaya 40–52 vs Hijab size rule, disabled size assistant gate, HMAC webhook verification, idempotency, and marketing consent gate. | **Active (Phase 1)** |
| **Relational DB & Transactional Inventory** | `python3 tests/verify_db_transactions.py` | Executes full schema migration (`0001_sqlite_compat.sql`), verifies `UNIQUE(sku)`, `CHECK(reserved <= on_hand)`, atomic stock reservation preventing overselling, immutable `inventory_movements`, historical `order_items` snapshots, and zero-PAN/CVV schema check. | **Active (Phase 1)** |
| **HTTP Foundation Server Integration** | `node --test tests/server.test.mjs` | Boots `src/server/app.mjs`, verifies `/api/health`, `/ar` RTL & `/fr` LTR rendering, immutable logo asset serving, `/admin` 401/403 RBAC enforcement, login/session cookie flags, and logout revocation. | **Active (Phase 1)** |
| **E2E & Cross-Device QA** | Playwright (Phase 8) | Full storefront checkout (COD + sandbox CIB/Edahabia), mobile Android/iOS RTL/LTR parity, keyboard navigation, backup/restore rehearsal. | **Planned Phase 8** |
