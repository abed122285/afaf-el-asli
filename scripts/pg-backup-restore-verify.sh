#!/usr/bin/env bash
# AFAF EL ASLI — PostgreSQL 16+ Backup & Disposable Restore Verification Script (Phase 9)
# Verifies backup creation, integrity, full 46-table restoration, critical business records,
# and post-restore audit_logs immutability trigger preservation.
# Usage:
#   SOURCE_DATABASE_URL="postgresql://..." RESTORE_DATABASE_URL="postgresql://..." bash scripts/pg-backup-restore-verify.sh

set -euo pipefail

if [[ -z "${SOURCE_DATABASE_URL:-}" || -z "${RESTORE_DATABASE_URL:-}" ]]; then
  echo "ERROR: Both SOURCE_DATABASE_URL and RESTORE_DATABASE_URL must be set." >&2
  exit 1
fi

BACKUP_FILE="/tmp/afaf_pg_backup_$(date -u +%Y%m%dT%H%M%SZ).dump"
trap 'rm -f "$BACKUP_FILE"' EXIT

echo "=== 1. Creating PostgreSQL Custom-Format Backup ==="
pg_dump --format=custom --no-owner --no-privileges --file="$BACKUP_FILE" "$SOURCE_DATABASE_URL"
ls -lh "$BACKUP_FILE"
pg_restore --list "$BACKUP_FILE" >/dev/null
echo "Backup archive TOC integrity verified."

echo "=== 2. Restoring into Isolated Disposable Database ==="
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$RESTORE_DATABASE_URL" "$BACKUP_FILE"

echo "=== 3. Verifying Restored Schema & Critical Tables ==="
TABLE_COUNT=$(psql "$RESTORE_DATABASE_URL" -t -A -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';")
echo "Restored base tables: $TABLE_COUNT"
if [[ "$TABLE_COUNT" != "46" ]]; then
  echo "ERROR: Expected 46 tables in restored DB, got $TABLE_COUNT" >&2
  exit 1
fi

for tbl in orders order_status_history payment_attempts payment_events variant_inventory shipments shipment_tracking_events notifications audit_logs; do
  SRC_CNT=$(psql "$SOURCE_DATABASE_URL" -t -A -c "SELECT COUNT(*) FROM $tbl;")
  DST_CNT=$(psql "$RESTORE_DATABASE_URL" -t -A -c "SELECT COUNT(*) FROM $tbl;")
  echo "Table $tbl: source=$SRC_CNT restored=$DST_CNT"
  if [[ "$SRC_CNT" != "$DST_CNT" ]]; then
    echo "ERROR: Row count mismatch for $tbl" >&2
    exit 1
  fi
done

TRIGGER_COUNT=$(psql "$RESTORE_DATABASE_URL" -t -A -c "SELECT COUNT(*) FROM pg_trigger WHERE tgname IN ('trg_audit_logs_no_update', 'trg_audit_logs_no_delete');")
if [[ "$TRIGGER_COUNT" != "2" ]]; then
  echo "ERROR: Expected 2 audit immutability triggers after restore, got $TRIGGER_COUNT" >&2
  exit 1
fi

echo "PASS: PostgreSQL backup, TOC integrity, 46-table restore, 9-table row parity, and audit trigger preservation verified."
