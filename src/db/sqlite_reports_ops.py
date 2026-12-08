"""
AFAF EL ASLI — Phase 8 Authoritative Server-Side Internal Reports & Readiness Queries
Covers all 8 required internal reports with bounded pagination/limits and zero fabricated data:
  1. Sales report (extended with bounded limit)
  2. Product performance report
  3. Inventory report
  4. Order report
  5. Delivery report
  6. Customer report (sanitized; zero secrets/hashes)
  7. Payment report
  8. COD collection & remittance report
Plus:
  - system_readiness_check (DB connectivity, outbox backlog, failed notifications/shipments, unknown payments, discrepancies)
"""
import json
import sqlite3

MAX_REPORT_ROWS = 1000


def _clamp_limit(raw_limit, default_val=200):
    try:
        val = int(raw_limit)
    except (TypeError, ValueError):
        return default_val
    return max(1, min(val, MAX_REPORT_ROWS))


def _clamp_offset(raw_offset):
    try:
        val = int(raw_offset)
    except (TypeError, ValueError):
        return 0
    return max(0, val)


def cmd_admin_report_products(conn: sqlite3.Connection, payload: dict) -> dict:
    limit = _clamp_limit(payload.get("limit"), 200)
    offset = _clamp_offset(payload.get("offset"))
    clauses = []
    params = []
    if payload.get("dateFrom"):
        clauses.append("o.created_at >= ?")
        params.append(payload["dateFrom"])
    if payload.get("dateTo"):
        clauses.append("o.created_at <= ?")
        params.append(payload["dateTo"])
    order_filter = f"AND {' AND '.join(clauses)}" if clauses else ""

    rows = conn.execute(
        f"""
        SELECT
          p.id AS product_id,
          p.slug,
          p.status,
          p.base_price_centimes,
          COALESCE(SUM(CASE WHEN o.order_status != 'CANCELLED' THEN oi.quantity ELSE 0 END), 0) AS units_sold,
          COALESCE(SUM(CASE WHEN o.order_status = 'CANCELLED' THEN oi.quantity ELSE 0 END), 0) AS cancelled_units,
          COALESCE(SUM(CASE WHEN o.order_status != 'CANCELLED' THEN oi.line_total_centimes ELSE 0 END), 0) AS gross_revenue_centimes,
          (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND r.moderation_status = 'APPROVED') AS approved_reviews_count,
          (SELECT COALESCE(ROUND(AVG(r.rating), 2), 0) FROM reviews r WHERE r.product_id = p.id AND r.moderation_status = 'APPROVED') AS average_rating
        FROM products p
        LEFT JOIN order_items oi ON oi.product_id = p.id
        LEFT JOIN orders o ON o.id = oi.order_id {order_filter}
        GROUP BY p.id
        ORDER BY gross_revenue_centimes DESC, p.slug ASC
        LIMIT ? OFFSET ?
        """,
        [*params, limit, offset],
    ).fetchall()
    items = [dict(r) for r in rows]
    return {
        "metrics": {
            "totalProductsEvaluated": len(items),
            "totalUnitsSold": sum(i["units_sold"] for i in items),
            "totalGrossRevenueCentimes": sum(i["gross_revenue_centimes"] for i in items),
            "formula": "gross_revenue_centimes = SUM(order_items.line_total_centimes for non-cancelled orders)",
        },
        "limit": limit,
        "offset": offset,
        "rows": items,
    }


def cmd_admin_report_inventory(conn: sqlite3.Connection, payload: dict) -> dict:
    limit = _clamp_limit(payload.get("limit"), 500)
    offset = _clamp_offset(payload.get("offset"))
    threshold_row = conn.execute(
        "SELECT value_json FROM store_settings WHERE key = 'inventory_low_stock_threshold'"
    ).fetchone()
    threshold = None
    if threshold_row:
        t_val = json.loads(threshold_row["value_json"]).get("threshold")
        if isinstance(t_val, int) and t_val > 0:
            threshold = t_val

    rows = conn.execute(
        """
        SELECT
          v.id AS variant_id,
          v.sku,
          p.slug AS product_slug,
          v.color_code,
          v.abaya_size,
          v.is_active,
          i.on_hand,
          i.reserved,
          (i.on_hand - i.reserved) AS available,
          (SELECT COUNT(*) FROM inventory_movements m WHERE m.variant_id = v.id) AS movements_count
        FROM product_variants v
        JOIN products p ON p.id = v.product_id
        JOIN variant_inventory i ON i.variant_id = v.id
        ORDER BY available ASC, v.sku ASC
        LIMIT ? OFFSET ?
        """,
        (limit, offset),
    ).fetchall()
    items = []
    for r in rows:
        d = dict(r)
        d["is_low_stock"] = (
            bool(d["available"] > 0 and d["available"] <= threshold) if threshold is not None else None
        )
        items.append(d)

    return {
        "metrics": {
            "totalSkus": len(items),
            "zeroStockSkus": sum(1 for i in items if i["available"] <= 0),
            "lowStockThreshold": threshold,
            "lowStockSkus": sum(1 for i in items if i["is_low_stock"] is True) if threshold is not None else None,
            "totalOnHandUnits": sum(i["on_hand"] for i in items),
            "totalReservedUnits": sum(i["reserved"] for i in items),
            "totalAvailableUnits": sum(i["available"] for i in items),
            "formula": "available = on_hand - reserved (invariant: reserved <= on_hand)",
        },
        "limit": limit,
        "offset": offset,
        "rows": items,
    }


def cmd_admin_report_orders(conn: sqlite3.Connection, payload: dict) -> dict:
    limit = _clamp_limit(payload.get("limit"), 200)
    offset = _clamp_offset(payload.get("offset"))
    clauses = []
    params = []
    if payload.get("dateFrom"):
        clauses.append("created_at >= ?")
        params.append(payload["dateFrom"])
    if payload.get("dateTo"):
        clauses.append("created_at <= ?")
        params.append(payload["dateTo"])
    if payload.get("status"):
        clauses.append("order_status = ?")
        params.append(payload["status"])
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    status_counts = {
        r["order_status"]: r["cnt"]
        for r in conn.execute(
            f"SELECT order_status, COUNT(*) AS cnt FROM orders {where_sql} GROUP BY order_status",
            params,
        ).fetchall()
    }
    wilaya_counts = [
        dict(r)
        for r in conn.execute(
            f"SELECT wilaya_code_snapshot AS wilaya_code, COUNT(*) AS orders_count, "
            f"COALESCE(SUM(CASE WHEN order_status != 'CANCELLED' THEN total_centimes ELSE 0 END), 0) AS non_cancelled_total_centimes "
            f"FROM orders {where_sql} GROUP BY wilaya_code_snapshot ORDER BY orders_count DESC",
            params,
        ).fetchall()
    ]
    rows = [
        dict(r)
        for r in conn.execute(
            f"SELECT public_reference, order_status, payment_method, payment_status, is_guest, "
            f"delivery_service_type, wilaya_code_snapshot, total_centimes, created_at "
            f"FROM orders {where_sql} ORDER BY created_at DESC LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()
    ]
    total = sum(status_counts.values())
    cancelled = status_counts.get("CANCELLED", 0)
    return {
        "metrics": {
            "totalOrders": total,
            "byStatus": status_counts,
            "cancelledOrders": cancelled,
            "cancellationRate": round(cancelled / total, 4) if total > 0 else 0,
            "byWilaya": wilaya_counts,
        },
        "limit": limit,
        "offset": offset,
        "rows": rows,
    }


def cmd_admin_report_delivery(conn: sqlite3.Connection, payload: dict) -> dict:
    limit = _clamp_limit(payload.get("limit"), 200)
    offset = _clamp_offset(payload.get("offset"))
    clauses = []
    params = []
    if payload.get("dateFrom"):
        clauses.append("s.created_at >= ?")
        params.append(payload["dateFrom"])
    if payload.get("dateTo"):
        clauses.append("s.created_at <= ?")
        params.append(payload["dateTo"])
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    by_status = {
        r["status"]: r["cnt"]
        for r in conn.execute(
            f"SELECT s.status, COUNT(*) AS cnt FROM shipments s {where_sql} GROUP BY s.status",
            params,
        ).fetchall()
    }
    by_service = {
        r["service_type"]: r["cnt"]
        for r in conn.execute(
            f"SELECT s.service_type, COUNT(*) AS cnt FROM shipments s {where_sql} GROUP BY s.service_type",
            params,
        ).fetchall()
    }
    rows = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
              s.id AS shipment_id,
              o.public_reference AS order_reference,
              dp.code AS provider_code,
              s.service_type,
              s.status,
              s.tracking_number,
              s.fee_centimes,
              s.cod_collection_status,
              s.created_at
            FROM shipments s
            JOIN orders o ON o.id = s.order_id
            LEFT JOIN delivery_providers dp ON dp.id = s.provider_id
            {where_sql}
            ORDER BY s.created_at DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()
    ]
    total = sum(by_status.values())
    delivered = by_status.get("DELIVERED", 0)
    failed_or_returned = sum(
        by_status.get(k, 0) for k in ("DELIVERY_ATTEMPT_FAILED", "DELIVERY_FAILED", "RETURN_IN_PROGRESS", "RETURNED")
    )
    return {
        "metrics": {
            "totalShipments": total,
            "byStatus": by_status,
            "byServiceType": by_service,
            "deliveredCount": delivered,
            "failedOrReturnedCount": failed_or_returned,
            "deliverySuccessRate": round(delivered / total, 4) if total > 0 else 0,
        },
        "limit": limit,
        "offset": offset,
        "rows": rows,
    }


def cmd_admin_report_customers(conn: sqlite3.Connection, payload: dict) -> dict:
    limit = _clamp_limit(payload.get("limit"), 200)
    offset = _clamp_offset(payload.get("offset"))
    rows = [
        dict(r)
        for r in conn.execute(
            """
            SELECT
              c.id AS customer_id,
              c.email,
              c.full_name,
              c.preferred_locale,
              c.is_active,
              COUNT(o.id) AS orders_count,
              COALESCE(SUM(CASE WHEN o.order_status != 'CANCELLED' THEN o.total_centimes ELSE 0 END), 0) AS non_cancelled_spend_centimes,
              c.created_at
            FROM customers c
            LEFT JOIN orders o ON o.customer_id = c.id
            GROUP BY c.id
            ORDER BY non_cancelled_spend_centimes DESC, c.created_at DESC
            LIMIT ? OFFSET ?
            """,
            (limit, offset),
        ).fetchall()
    ]
    total_registered = conn.execute("SELECT COUNT(*) FROM customers").fetchone()[0]
    repeat_buyers = conn.execute(
        "SELECT COUNT(*) FROM (SELECT customer_id FROM orders WHERE customer_id IS NOT NULL GROUP BY customer_id HAVING COUNT(*) >= 2)"
    ).fetchone()[0]
    guest_orders = conn.execute("SELECT COUNT(*) FROM orders WHERE is_guest = 1").fetchone()[0]
    return {
        "metrics": {
            "registeredCustomers": int(total_registered),
            "repeatCustomers": int(repeat_buyers),
            "guestOrdersCount": int(guest_orders),
            "repeatRate": round(repeat_buyers / total_registered, 4) if total_registered > 0 else 0,
        },
        "limit": limit,
        "offset": offset,
        "rows": rows,
    }


def cmd_admin_report_payments(conn: sqlite3.Connection, payload: dict) -> dict:
    limit = _clamp_limit(payload.get("limit"), 200)
    offset = _clamp_offset(payload.get("offset"))
    clauses = []
    params = []
    if payload.get("dateFrom"):
        clauses.append("pa.created_at >= ?")
        params.append(payload["dateFrom"])
    if payload.get("dateTo"):
        clauses.append("pa.created_at <= ?")
        params.append(payload["dateTo"])
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    by_status = {
        r["status"]: r["cnt"]
        for r in conn.execute(
            f"SELECT pa.status, COUNT(*) AS cnt FROM payment_attempts pa {where_sql} GROUP BY pa.status",
            params,
        ).fetchall()
    }
    totals = conn.execute(
        f"""
        SELECT
          COALESCE(SUM(CASE WHEN pa.status = 'SUCCEEDED' THEN pa.amount_centimes ELSE 0 END), 0) AS verified_paid_centimes,
          SUM(CASE WHEN pa.reconciliation_status IN ('MISMATCH', 'REQUIRES_REVIEW', 'MISSING_PROVIDER_TRANSACTION', 'MISSING_LOCAL_TRANSACTION') THEN 1 ELSE 0 END) AS discrepancies
        FROM payment_attempts pa {where_sql}
        """,
        params,
    ).fetchone()
    rows = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
              pa.id AS payment_attempt_id,
              o.public_reference AS order_reference,
              pa.method,
              pa.provider,
              pa.environment,
              pa.amount_centimes,
              pa.currency_code,
              pa.status,
              pa.reconciliation_status,
              pa.verified_at,
              pa.created_at
            FROM payment_attempts pa
            JOIN orders o ON o.id = pa.order_id
            {where_sql}
            ORDER BY pa.created_at DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()
    ]
    return {
        "metrics": {
            "totalAttempts": sum(by_status.values()),
            "byStatus": by_status,
            "verifiedOnlinePaidCentimes": int(totals["verified_paid_centimes"] or 0),
            "reconciliationDiscrepancies": int(totals["discrepancies"] or 0),
        },
        "limit": limit,
        "offset": offset,
        "rows": rows,
    }


def cmd_admin_report_cod(conn: sqlite3.Connection, payload: dict) -> dict:
    limit = _clamp_limit(payload.get("limit"), 200)
    offset = _clamp_offset(payload.get("offset"))
    clauses = ["o.payment_method = 'COD'"]
    params = []
    if payload.get("dateFrom"):
        clauses.append("o.created_at >= ?")
        params.append(payload["dateFrom"])
    if payload.get("dateTo"):
        clauses.append("o.created_at <= ?")
        params.append(payload["dateTo"])
    where_sql = f"WHERE {' AND '.join(clauses)}"

    agg = conn.execute(
        f"""
        SELECT
          COUNT(DISTINCT o.id) AS total_cod_orders,
          COALESCE(SUM(CASE WHEN o.order_status != 'CANCELLED' THEN o.total_centimes ELSE 0 END), 0) AS total_cod_non_cancelled_centimes,
          COALESCE(SUM(CASE WHEN s.cod_collection_status = 'PENDING_COLLECTION' THEN s.cod_requested_amount_centimes ELSE 0 END), 0) AS awaiting_collection_centimes,
          COALESCE(SUM(CASE WHEN s.cod_collection_status = 'COLLECTED_BY_COURIER' THEN s.cod_requested_amount_centimes ELSE 0 END), 0) AS collected_by_courier_centimes,
          COALESCE(SUM(CASE WHEN s.cod_collection_status = 'REMITTED_TO_MERCHANT' THEN s.cod_requested_amount_centimes ELSE 0 END), 0) AS remitted_to_merchant_centimes
        FROM orders o
        LEFT JOIN shipments s ON s.order_id = o.id
        {where_sql}
        """,
        params,
    ).fetchone()

    rows = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
              o.public_reference AS order_reference,
              o.order_status,
              o.payment_status,
              o.total_centimes,
              s.status AS shipment_status,
              s.cod_collection_status,
              s.cod_requested_amount_centimes,
              o.created_at
            FROM orders o
            LEFT JOIN shipments s ON s.order_id = o.id
            {where_sql}
            ORDER BY o.created_at DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()
    ]
    return {
        "metrics": {
            "totalCodOrders": int(agg["total_cod_orders"] or 0),
            "totalCodNonCancelledCentimes": int(agg["total_cod_non_cancelled_centimes"] or 0),
            "awaitingCollectionCentimes": int(agg["awaiting_collection_centimes"] or 0),
            "collectedByCourierCentimes": int(agg["collected_by_courier_centimes"] or 0),
            "remittedToMerchantCentimes": int(agg["remitted_to_merchant_centimes"] or 0),
        },
        "limit": limit,
        "offset": offset,
        "rows": rows,
    }


def cmd_system_readiness_check(conn: sqlite3.Connection, _payload: dict) -> dict:
    db_ok = conn.execute("SELECT 1").fetchone()[0] == 1
    outbox_pending = conn.execute("SELECT COUNT(*) FROM notifications WHERE status IN ('QUEUED', 'RETRY_SCHEDULED')").fetchone()[0]
    failed_notifs = conn.execute("SELECT COUNT(*) FROM notifications WHERE status IN ('FAILED', 'REQUIRES_REVIEW')").fetchone()[0]
    failed_shipments = conn.execute("SELECT COUNT(*) FROM shipments WHERE status IN ('CREATION_FAILED', 'CREATION_PENDING', 'UNKNOWN')").fetchone()[0]
    unknown_payments = conn.execute("SELECT COUNT(*) FROM payment_attempts WHERE status = 'UNKNOWN'").fetchone()[0]
    discrepancies = conn.execute(
        "SELECT COUNT(*) FROM payment_attempts WHERE reconciliation_status IN ('MISMATCH', 'REQUIRES_REVIEW', 'MISSING_PROVIDER_TRANSACTION', 'MISSING_LOCAL_TRANSACTION')"
    ).fetchone()[0]
    return {
        "ready": db_ok,
        "databaseEngine": "sqlite3-wal-sandbox",
        "postgresqlVerified": False,
        "checks": {
            "databaseConnected": db_ok,
            "outboxBacklogCount": int(outbox_pending),
            "failedNotificationsCount": int(failed_notifs),
            "failedOrPendingShipmentsCount": int(failed_shipments),
            "unknownPaymentsCount": int(unknown_payments),
            "reconciliationDiscrepanciesCount": int(discrepancies),
        },
    }


REPORT_AND_HEALTH_COMMANDS = {
    "admin_report_products": cmd_admin_report_products,
    "admin_report_inventory": cmd_admin_report_inventory,
    "admin_report_orders": cmd_admin_report_orders,
    "admin_report_delivery": cmd_admin_report_delivery,
    "admin_report_customers": cmd_admin_report_customers,
    "admin_report_payments": cmd_admin_report_payments,
    "admin_report_cod": cmd_admin_report_cod,
    "system_readiness_check": cmd_system_readiness_check,
}
