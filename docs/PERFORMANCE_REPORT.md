# AFAF EL ASLI — Phase 8 Performance & Load Baseline Report

**Date:** 2026-12-08  
**Benchmark Script:** `node scripts/benchmark_phase8.mjs`  
**Environment:** Sandbox VM, Node.js `v18.20.4`, Python `3.11.2`, SQLite `3.40.1` WAL mode.  
**Test Dataset (Strictly Non-Production):** 40 synthetic published products (30 Abayas, 10 Hijabs), 160 active SKUs, configured Wilaya `16` delivery zone.

## 1. Measured Results

- **Process Memory at End of Run:** RSS `131.2 MB`, Heap Used `19.7 MB`.
- **Overall Error Rate:** `0.00%` across all 280 measured requests.

| Endpoint | Requests | Errors | p50 (ms) | p95 (ms) | p99 (ms) | Throughput (req/s) |
|---|---:|---:|---:|---:|---:|---:|
| `GET /ar` (Storefront Homepage) | 50 | 0 | 1.16 | 3.05 | 9.83 | 659.2 |
| `GET /ar/abayas` (Catalog Listing) | 50 | 0 | 1.07 | 2.40 | 2.81 | 801.2 |
| `GET /api/catalog/search?q=abaya` (Smart Search) | 50 | 0 | 1.85 | 3.33 | 3.82 | 477.0 |
| `GET /api/catalog/products/bench-abaya-1` (PDP) | 50 | 0 | 0.78 | 1.00 | 1.74 | 1,231.1 |
| `GET /api/health` (Liveness) | 50 | 0 | 0.68 | 0.91 | 2.66 | 1,346.4 |
| `GET /api/ready` (DB Readiness) | 10 | 0 | 34.21 | 39.29 | 39.29 | 28.8 |
| `GET /api/admin/dashboard` (SQL Aggregates) | 10 | 0 | 34.04 | 38.19 | 38.19 | 28.9 |
| `GET /api/admin/reports/inventory` (160 SKUs) | 10 | 0 | 34.71 | 38.64 | 38.64 | 28.4 |

## 2. Bottlenecks Identified & Optimizations Applied

1. **Primary Bottleneck (Sandbox Architecture):** The ~34 ms latency floor on DB-backed endpoints (`/api/ready`, `/api/admin/dashboard`, `/api/admin/reports/*`) is caused by spawning a short-lived Python `sqlite3` subprocess per query in the sandbox VM. In production with pooled PostgreSQL 16 (`pg.Pool`), this subprocess overhead is eliminated.
2. **Indexing & Pagination Hardening (Applied in Migration 0007 & `sqlite_reports_ops.py`):**
   - Added 7 composite B-Tree indexes (`idx_orders_status_created_at`, `idx_orders_payment_method_status`, `idx_orders_customer_created_at`, `idx_order_items_product_variant`, `idx_shipments_status_cod`, `idx_payment_attempts_status_recon`, `idx_audit_logs_action_created`).
   - Enforced bounded pagination (`default 200`, hard cap `MAX_REPORT_ROWS = 1000`) on all 8 internal reports to prevent unbounded memory/table scans.

## 3. Staging Performance Budgets (To Be Re-Verified on PostgreSQL 16)

- Storefront & Catalog pages (`p95`): `< 150 ms`
- Smart Search API (`p95`): `< 100 ms`
- Transactional Order Creation (`p95`): `< 300 ms`
- Admin Dashboard & Reports (`p95`): `< 400 ms`
- PostgreSQL `EXPLAIN ANALYZE` verification remains **OPEN** until executed against a staging PostgreSQL 16+ database.
