#!/usr/bin/env bash
# AFAF EL ASLI — PostgreSQL 16+ Migration & Rollback Validation Script
# Runs against a DISPOSABLE PostgreSQL database ONLY (never run against production data!).
# Usage: DATABASE_URL="postgresql://user:pass@localhost:5432/afaf_disposable_test" bash scripts/pg-validate-migrations.sh

set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL must point to a disposable PostgreSQL 16+ test database." >&2
  exit 1
fi

echo "=== PostgreSQL Server Version ==="
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "SELECT version();"

echo "=== Applying Forward Migrations 0001 -> 0007 ==="
for f in \
  db/migrations/0001_initial_schema.sql \
  db/migrations/0002_phase3_inventory_cart_wishlist.sql \
  db/migrations/0003_phase4_checkout_orders_algeria.sql \
  db/migrations/0004_phase5_payments_reconciliation.sql \
  db/migrations/0005_phase6_shipments_notifications.sql \
  db/migrations/0006_phase7_admin_reviews_cms_audit.sql \
  db/migrations/0007_phase8_audit_immutability_and_hardening.sql; do
  echo "Applying $f ..."
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done

echo "=== Verifying 46-Table Count & Zero PAN/CVV Columns ==="
TABLE_COUNT=$(psql "$DATABASE_URL" -t -A -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';")
echo "Public base tables: $TABLE_COUNT"
if [[ "$TABLE_COUNT" != "46" ]]; then
  echo "ERROR: Expected 46 base tables, got $TABLE_COUNT" >&2
  exit 1
fi

FORBIDDEN_COLS=$(psql "$DATABASE_URL" -t -A -c "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = 'public' AND column_name ~* '(card_number|card_pan|^pan$|cvv|cvc|card_expiry)';")
if [[ "$FORBIDDEN_COLS" != "0" ]]; then
  echo "ERROR: Forbidden PAN/CVV columns detected ($FORBIDDEN_COLS)" >&2
  exit 1
fi

echo "=== Verifying Database-Level Audit Log Immutability Trigger ==="
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
  INSERT INTO audit_logs (id, actor_type, action, entity_type, entity_id, outcome)
  VALUES ('00000000-0000-4000-8000-000000000001', 'SYSTEM', 'PG_IMMUTABILITY_TEST', 'audit_logs', 'self', 'SUCCESS');
"
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "UPDATE audit_logs SET action = 'TAMPERED' WHERE id = '00000000-0000-4000-8000-000000000001';" 2>/dev/null; then
  echo "ERROR: UPDATE on audit_logs unexpectedly succeeded!" >&2
  exit 1
fi
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "DELETE FROM audit_logs WHERE id = '00000000-0000-4000-8000-000000000001';" 2>/dev/null; then
  echo "ERROR: DELETE on audit_logs unexpectedly succeeded!" >&2
  exit 1
fi
echo "PASS: UPDATE and DELETE on audit_logs rejected at PostgreSQL trigger level."

echo "=== Testing Reverse Rollbacks 0007 -> 0001 on Disposable DB ==="
for f in \
  db/migrations/0007_phase8_audit_immutability_and_hardening.rollback.sql \
  db/migrations/0006_phase7_admin_reviews_cms_audit.rollback.sql \
  db/migrations/0005_phase6_shipments_notifications.rollback.sql \
  db/migrations/0004_phase5_payments_reconciliation.rollback.sql \
  db/migrations/0003_phase4_checkout_orders_algeria.rollback.sql \
  db/migrations/0002_phase3_inventory_cart_wishlist.rollback.sql \
  db/migrations/0001_initial_schema.rollback.sql; do
  echo "Rolling back $f ..."
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done

REMAINING=$(psql "$DATABASE_URL" -t -A -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';")
echo "Remaining public base tables after full rollback: $REMAINING"
if [[ "$REMAINING" != "0" ]]; then
  echo "ERROR: Expected 0 remaining tables after rollback, got $REMAINING" >&2
  exit 1
fi

echo "=== Re-Applying 0001 -> 0007 Cleanly ==="
for f in \
  db/migrations/0001_initial_schema.sql \
  db/migrations/0002_phase3_inventory_cart_wishlist.sql \
  db/migrations/0003_phase4_checkout_orders_algeria.sql \
  db/migrations/0004_phase5_payments_reconciliation.sql \
  db/migrations/0005_phase6_shipments_notifications.sql \
  db/migrations/0006_phase7_admin_reviews_cms_audit.sql \
  db/migrations/0007_phase8_audit_immutability_and_hardening.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f" >/dev/null
done

echo "PASS: Full PostgreSQL 0001->0007 forward, trigger immutability, rollback 0007->0001, and re-apply verified."
