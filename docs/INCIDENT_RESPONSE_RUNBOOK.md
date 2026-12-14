# AFAF EL ASLI — Incident Response Runbook

## 1. Severity Levels

- **SEV-1 (Critical):** Production outage (`/api/ready` failing), active security breach, payment reconciliation mismatch affecting live funds, or inventory overselling detected.
- **SEV-2 (High):** Elevated 5xx rate, courier webhook processing failure, notification outbox backlog growing continuously, or admin authentication lockout.
- **SEV-3 (Medium):** Single-locale CMS issue, non-blocking report timeout, or isolated customer delivery inquiry.

## 2. Immediate Triage Checklist

1. Check `/api/health` and `/api/ready` (`outboxBacklogCount`, `failedNotificationsCount`, `failedOrPendingShipmentsCount`, `unknownPaymentsCount`, `reconciliationDiscrepanciesCount`).
2. Correlate failing requests using the `X-Correlation-Id` response header in structured JSON logs.
3. Inspect `/api/admin/audit-logs` for recent staff role changes, setting changes, or manual overrides.
4. **Payment Discrepancy (`UNKNOWN` / `MISMATCH`):** Never manually mark an order `PAID` without server-verified provider reconciliation (`POST /api/admin/payments/:id/verify` and `reconcile-report`).
5. **Suspected Credential/Session Compromise:** Deactivate or update affected staff roles via `PATCH /api/admin/staff/:id/status` (immediately revokes active sessions), rotate `SESSION_SECRET` / `CSRF_SECRET`, and preserve `audit_logs` (immutable by DB trigger).

## 3. Rollback Procedure

1. Stop incoming traffic or switch reverse proxy to the previous verified container image tag.
2. Only run database rollback scripts (`db/migrations/000X_*.rollback.sql`) after taking a fresh verified `pg_dump` snapshot and confirming no destructive data loss.
3. Verify `/api/ready` returns `200` and review durable queued notifications in `notifications` (restarted workers automatically resume unprocessed `QUEUED`/`RETRY_SCHEDULED` rows).
