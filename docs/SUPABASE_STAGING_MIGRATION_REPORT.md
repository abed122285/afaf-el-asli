# AFAF EL ASLI — Supabase Staging Migration Report

**Date:** 2026-12-08  
**Target Database:** `afaf-el-asli-staging` (`pkvighvttyszudmmagbs`, PostgreSQL `17.12`, `eu-west-3`)

## 1. Applied Migration History (Verified via `list_migrations`)

| Order | Supabase Version | Migration Name | Status |
|---:|---|---|---|
| 1 | `20261208223640` | `0001_initial_schema` | **APPLIED** |
| 2 | `20261208223656` | `0002_phase3_inventory_cart_wishlist` | **APPLIED** |
| 3 | `20261208223709` | `0003_phase4_checkout_orders_algeria` | **APPLIED** |
| 4 | `20261208223725` | `0004_phase5_payments_reconciliation` | **APPLIED** |
| 5 | `20261208223742` | `0005_phase6_shipments_notifications` | **APPLIED** |
| 6 | `20261208223754` | `0006_phase7_admin_reviews_cms_audit` | **APPLIED** |
| 7 | `20261208223805` | `0007_phase8_audit_immutability_and_hardening` | **APPLIED** |
| 8 | `20261208223827` | `0008_supabase_roles_and_security_hardening` | **APPLIED** |
| 9 | `20261208223905` | `0009_drop_duplicate_indexes` | **APPLIED** |

## 2. Live Post-Migration Integrity Verification

- **Public Base Tables:** `46` (100% parity with `src/db/schema.ts` and Migrations `0001`–`0007`).
- **Critical 9 Tables Present:** `orders`, `order_status_history`, `payment_attempts`, `payment_events`, `variant_inventory`, `shipments`, `shipment_tracking_events`, `notifications`, `audit_logs` (`9/9` verified).
- **Zero PAN/CVV/PIN Columns:** `0` forbidden columns verified live against `information_schema.columns`.
- **Audit Immutability Triggers:** `2/2` (`trg_audit_logs_no_update`, `trg_audit_logs_no_delete`) verified live via controlled test blocking `UPDATE` and `DELETE`.

## 3. Disposable Rollback Validation Status

- **Status:** **BLOCKED (Not Executed on Active Staging).** Per Phase G safety rules, destructive rollback scripts (`0007` -> `0001`) were **NOT** executed against `afaf-el-asli-staging`. No separate disposable PostgreSQL 16+ database was provisioned in this free-tier org (Supabase Free plan caps active projects and does not include branching). Execute `scripts/pg-validate-migrations.sh` in CI (`.github/workflows/ci-cd.yml` `postgres:16-alpine` service) before Production.
