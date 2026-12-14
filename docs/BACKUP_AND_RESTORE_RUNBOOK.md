# AFAF EL ASLI — Backup & Disaster Recovery Runbook

**Verification Status:**
- **PostgreSQL `pg_dump`/`pg_restore`:** **OPEN RELEASE BLOCKER** — Automated script (`scripts/pg-backup-restore-verify.sh`) and CI job are implemented; live execution against PostgreSQL 16+ is required before production launch.
- **Local Sandbox SQLite Backup/Restore:** Verified in `tests/verify_db_transactions.py` (`46` tables + `audit_logs` preservation). Explicitly NOT a substitute for PostgreSQL backup verification.

## 1. Automated PostgreSQL Backup Policy (Target Production Setup)

- **Logical Snapshots:** Daily encrypted `pg_dump --format=custom --no-owner --no-privileges` stored off-host in access-restricted object storage (AES-256 server-side encryption or GPG/age client-side encryption prior to upload).
- **WAL Archiving / PITR:** Enable PostgreSQL `archive_mode = on` and continuous WAL archiving where supported by the chosen Law 18-05/18-07-compliant hosting provider.
- **Media Assets:** Daily incremental sync of `storage/media` (product photography & immutable brand assets) to off-host versioned storage.
- **Retention:** Recommended 30 daily snapshots + 12 monthly snapshots (confirm legal retention period for Algerian commercial invoices/audit logs with legal counsel).
- **RPO / RTO:** Do not assume guaranteed RPO/RTO values until the production hosting provider and WAL archiving topology are selected and timed during a live restore drill.

## 2. Disposable Restore Verification Procedure

```bash
SOURCE_DATABASE_URL="postgresql://afaf_backup_ro:***@db-host:5432/afaf_staging" \
RESTORE_DATABASE_URL="postgresql://afaf_migrator:***@db-host:5432/afaf_restore_verify" \
  bash scripts/pg-backup-restore-verify.sh
```
Verifies:
- All 46 base tables restored cleanly.
- Exact row-count parity for `orders`, `payment_attempts`, `variant_inventory`, `shipments`, and `audit_logs`.
- Audit-log immutability triggers (`0007`) remain intact after restore.
