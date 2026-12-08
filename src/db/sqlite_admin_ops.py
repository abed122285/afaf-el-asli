"""
AFAF EL ASLI — Persistent SQLite 3.40 WAL Phase 7 Admin Back-Office Operations
Covers: Dashboard Aggregates, Staff & Role Management, Customer Directory,
Verified-Purchase Review Moderation, Bilingual CMS & Revisions, Internal Reports,
Append-Only Audit Log, and Centralized Operational Settings.
"""
import json
import sqlite3
import uuid
from datetime import datetime, timezone


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _today_prefix() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _month_prefix() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m")


# --- 1. Admin Dashboard & Internal Reports (Authoritative Server-Side Aggregates) ---

def cmd_admin_dashboard_summary(conn: sqlite3.Connection, _payload: dict) -> dict:
    today = _today_prefix()
    month = _month_prefix()

    ord_row = conn.execute(
        """
        SELECT
          COUNT(*) AS total_orders,
          SUM(CASE WHEN substr(created_at, 1, 10) = ? THEN 1 ELSE 0 END) AS orders_today,
          SUM(CASE WHEN substr(created_at, 1, 7) = ? THEN 1 ELSE 0 END) AS orders_this_month,
          SUM(CASE WHEN order_status = 'PENDING_CONFIRMATION' THEN 1 ELSE 0 END) AS awaiting_cod_confirmation,
          SUM(CASE WHEN order_status = 'CONFIRMED' THEN 1 ELSE 0 END) AS confirmed_orders,
          SUM(CASE WHEN order_status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled_orders,
          COALESCE(SUM(CASE WHEN order_status != 'CANCELLED' THEN total_centimes ELSE 0 END), 0) AS gross_non_cancelled_order_value_centimes,
          SUM(CASE WHEN order_status != 'CANCELLED' THEN 1 ELSE 0 END) AS non_cancelled_count
        FROM orders
        """,
        (today, month),
    ).fetchone()

    non_cancelled = int(ord_row["non_cancelled_count"] or 0)
    gross_val = int(ord_row["gross_non_cancelled_order_value_centimes"] or 0)
    avg_order_value = gross_val // non_cancelled if non_cancelled > 0 else 0

    pay_row = conn.execute(
        """
        SELECT
          COALESCE(SUM(CASE WHEN status = 'SUCCEEDED' THEN amount_centimes ELSE 0 END), 0) AS verified_online_paid_centimes,
          SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) AS failed_payments,
          SUM(CASE WHEN status IN ('PENDING', 'UNKNOWN', 'CREATED') THEN 1 ELSE 0 END) AS pending_or_unknown_payments,
          SUM(CASE WHEN reconciliation_status IN ('MISMATCH', 'REQUIRES_REVIEW', 'MISSING_PROVIDER_TRANSACTION', 'MISSING_LOCAL_TRANSACTION') THEN 1 ELSE 0 END) AS reconciliation_discrepancies
        FROM payment_attempts
        """
    ).fetchone()

    cod_row = conn.execute(
        """
        SELECT
          COALESCE(SUM(CASE WHEN cod_collection_status = 'PENDING_COLLECTION' THEN cod_requested_amount_centimes ELSE 0 END), 0) AS cod_awaiting_collection_centimes,
          COALESCE(SUM(CASE WHEN cod_collection_status = 'COLLECTED_BY_COURIER' THEN cod_requested_amount_centimes ELSE 0 END), 0) AS cod_collected_by_courier_centimes,
          COALESCE(SUM(CASE WHEN cod_collection_status = 'REMITTED_TO_MERCHANT' THEN cod_requested_amount_centimes ELSE 0 END), 0) AS cod_remitted_centimes
        FROM shipments
        """
    ).fetchone()

    inv_row = conn.execute(
        """
        SELECT
          COUNT(*) AS active_skus,
          SUM(CASE WHEN (i.on_hand - i.reserved) <= 0 THEN 1 ELSE 0 END) AS zero_stock_skus,
          COALESCE(SUM(i.reserved), 0) AS total_reserved_units
        FROM product_variants v
        JOIN variant_inventory i ON i.variant_id = v.id
        WHERE v.is_active = 1
        """
    ).fetchone()

    # Low-stock count ONLY when an explicit threshold setting is configured in store_settings
    threshold_setting = conn.execute(
        "SELECT value_json FROM store_settings WHERE key = 'inventory_low_stock_threshold'"
    ).fetchone()
    low_stock_skus = None
    if threshold_setting:
        t_val = json.loads(threshold_setting["value_json"]).get("threshold")
        if isinstance(t_val, int) and t_val > 0:
            low_stock_skus = conn.execute(
                "SELECT COUNT(*) FROM product_variants v JOIN variant_inventory i ON i.variant_id = v.id "
                "WHERE v.is_active = 1 AND (i.on_hand - i.reserved) > 0 AND (i.on_hand - i.reserved) <= ?",
                (t_val,),
            ).fetchone()[0]

    ship_row = conn.execute(
        """
        SELECT
          SUM(CASE WHEN status IN ('IN_TRANSIT', 'OUT_FOR_DELIVERY', 'AT_DESTINATION', 'AVAILABLE_AT_STOP_DESK') THEN 1 ELSE 0 END) AS in_transit,
          SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END) AS delivered,
          SUM(CASE WHEN status IN ('DELIVERY_ATTEMPT_FAILED', 'DELIVERY_FAILED') THEN 1 ELSE 0 END) AS delivery_failed,
          SUM(CASE WHEN status IN ('RETURN_IN_PROGRESS', 'RETURNED') THEN 1 ELSE 0 END) AS returned,
          SUM(CASE WHEN status IN ('CREATION_PENDING', 'CREATION_FAILED', 'UNKNOWN') THEN 1 ELSE 0 END) AS attention_needed
        FROM shipments
        """
    ).fetchone()

    cust_count = conn.execute("SELECT COUNT(*) FROM customers").fetchone()[0]
    rev_row = conn.execute(
        """
        SELECT
          SUM(CASE WHEN moderation_status = 'PENDING' THEN 1 ELSE 0 END) AS pending_reviews,
          SUM(CASE WHEN moderation_status = 'APPROVED' THEN 1 ELSE 0 END) AS approved_reviews,
          SUM(CASE WHEN moderation_status IN ('REJECTED', 'HIDDEN', 'FLAGGED') THEN 1 ELSE 0 END) AS rejected_or_flagged
        FROM reviews
        """
    ).fetchone()

    failed_notifs = conn.execute(
        "SELECT COUNT(*) FROM notifications WHERE status IN ('FAILED', 'REQUIRES_REVIEW')"
    ).fetchone()[0]

    return {
        "orders": {
            "total": int(ord_row["total_orders"] or 0),
            "today": int(ord_row["orders_today"] or 0),
            "thisMonth": int(ord_row["orders_this_month"] or 0),
            "awaitingCodConfirmation": int(ord_row["awaiting_cod_confirmation"] or 0),
            "confirmed": int(ord_row["confirmed_orders"] or 0),
            "cancelled": int(ord_row["cancelled_orders"] or 0),
            "averageOrderValueCentimes": avg_order_value,
            "aovFormula": "SUM(total_centimes for non-cancelled orders) / COUNT(non-cancelled orders)",
        },
        "revenueAndPayments": {
            "grossNonCancelledOrderValueCentimes": gross_val,
            "verifiedOnlinePaidCentimes": int(pay_row["verified_online_paid_centimes"] or 0),
            "codAwaitingCollectionCentimes": int(cod_row["cod_awaiting_collection_centimes"] or 0),
            "codCollectedByCourierCentimes": int(cod_row["cod_collected_by_courier_centimes"] or 0),
            "codRemittedToMerchantCentimes": int(cod_row["cod_remitted_centimes"] or 0),
            "failedPaymentsCount": int(pay_row["failed_payments"] or 0),
            "pendingOrUnknownPaymentsCount": int(pay_row["pending_or_unknown_payments"] or 0),
            "reconciliationDiscrepanciesCount": int(pay_row["reconciliation_discrepancies"] or 0),
        },
        "inventory": {
            "activeSkus": int(inv_row["active_skus"] or 0),
            "zeroStockSkus": int(inv_row["zero_stock_skus"] or 0),
            "totalReservedUnits": int(inv_row["total_reserved_units"] or 0),
            "lowStockSkus": low_stock_skus,
        },
        "shipments": {
            "inTransit": int(ship_row["in_transit"] or 0),
            "delivered": int(ship_row["delivered"] or 0),
            "deliveryFailed": int(ship_row["delivery_failed"] or 0),
            "returned": int(ship_row["returned"] or 0),
            "attentionNeeded": int(ship_row["attention_needed"] or 0),
        },
        "customersAndReviews": {
            "registeredCustomers": int(cust_count or 0),
            "pendingReviews": int(rev_row["pending_reviews"] or 0),
            "approvedReviews": int(rev_row["approved_reviews"] or 0),
            "rejectedOrFlaggedReviews": int(rev_row["rejected_or_flagged"] or 0),
        },
        "alerts": {
            "failedOrReviewNotifications": int(failed_notifs or 0),
            "reconciliationDiscrepancies": int(pay_row["reconciliation_discrepancies"] or 0),
            "shipmentsNeedingAttention": int(ship_row["attention_needed"] or 0),
            "blockedIntegrations": [
                "CIB_EDAHABIA_GATEWAY_PENDING_BANK_SATIM_ONBOARDING",
                "COURIER_APIS_PENDING_CONTRACTS_AND_CREDENTIALS",
                "WHATSAPP_EMAIL_SMS_CHANNELS_DISABLED",
                "POSTGRESQL_PRODUCTION_VERIFICATION_PENDING",
            ],
        },
    }


def cmd_admin_report_sales(conn: sqlite3.Connection, payload: dict) -> dict:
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

    rows = conn.execute(
        f"SELECT public_reference, order_status, payment_method, payment_status, is_guest, "
        f"subtotal_centimes, delivery_fee_centimes, total_centimes, wilaya_code_snapshot, created_at "
        f"FROM orders {where_sql} ORDER BY created_at DESC",
        params,
    ).fetchall()
    orders = [dict(r) for r in rows]

    total = len(orders)
    cod_total = sum(1 for o in orders if o["payment_method"] == "COD")
    cod_confirmed = sum(
        1 for o in orders if o["payment_method"] == "COD" and o["order_status"] in ("CONFIRMED", "PROCESSING", "READY_FOR_SHIPMENT", "SHIPPED", "DELIVERED")
    )
    cancelled = sum(1 for o in orders if o["order_status"] == "CANCELLED")
    guest_orders = sum(1 for o in orders if o["is_guest"] == 1)

    return {
        "metrics": {
            "totalOrders": total,
            "codOrders": cod_total,
            "codConfirmedOrders": cod_confirmed,
            "codConfirmationRate": round(cod_confirmed / cod_total, 4) if cod_total > 0 else 0,
            "cancelledOrders": cancelled,
            "cancellationRate": round(cancelled / total, 4) if total > 0 else 0,
            "guestOrders": guest_orders,
            "registeredCustomerOrders": total - guest_orders,
            "grossNonCancelledOrderValueCentimes": sum(o["total_centimes"] for o in orders if o["order_status"] != "CANCELLED"),
        },
        "rows": orders,
    }


# --- 2. Staff Users & Role Management (Last Active Super Admin Guard) ---

def _ensure_roles_seeded(conn: sqlite3.Connection) -> None:
    roles = [
        ("role-owner", "OWNER_SUPER_ADMIN", "المالك / المشرف الأعلى", "Propriétaire / Super Admin"),
        ("role-admin", "ADMIN", "مدير المتجر", "Administrateur"),
        ("role-order", "ORDER_MANAGER", "مسؤول الطلبات", "Responsable Commandes"),
        ("role-inv", "INVENTORY_MANAGER", "مسؤول المخزون", "Responsable Stock"),
        ("role-mkt", "MARKETING_MANAGER", "مسؤول المحتوى", "Responsable Contenu"),
        ("role-sup", "CUSTOMER_SUPPORT", "خدمة العملاء", "Support Client"),
    ]
    for rid, code, ar, fr in roles:
        conn.execute("INSERT OR IGNORE INTO roles (id, code, name_ar, name_fr) VALUES (?, ?, ?, ?)", (rid, code, ar, fr))


def cmd_admin_staff_list(conn: sqlite3.Connection, payload: dict) -> dict:
    _ensure_roles_seeded(conn)
    q = payload.get("q")
    if q:
        like = f"%{q}%"
        users = conn.execute(
            "SELECT id, email, full_name, is_active, mfa_enabled, last_login_at, created_at FROM staff_users "
            "WHERE email LIKE ? OR full_name LIKE ? ORDER BY created_at DESC",
            (like, like),
        ).fetchall()
    else:
        users = conn.execute(
            "SELECT id, email, full_name, is_active, mfa_enabled, last_login_at, created_at FROM staff_users ORDER BY created_at DESC"
        ).fetchall()
    out = []
    for u in users:
        roles = [
            r["code"]
            for r in conn.execute(
                "SELECT r.code FROM staff_user_roles sur JOIN roles r ON r.id = sur.role_id WHERE sur.staff_user_id = ?",
                (u["id"],),
            ).fetchall()
        ]
        d = dict(u)
        d["roles"] = roles
        out.append(d)
    return {"staff": out}


def cmd_admin_staff_create_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    _ensure_roles_seeded(conn)
    email = payload["email"].strip().lower()
    full_name = payload["fullName"].strip()
    password_hash = payload["passwordHash"]
    role_codes = payload["roles"]
    actor_id = payload["actorStaffId"]
    staff_id = payload.get("id") or str(uuid.uuid4())
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        conn.execute(
            "INSERT INTO staff_users (id, email, full_name, password_hash, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)",
            (staff_id, email, full_name, password_hash, now, now),
        )
        for rc in role_codes:
            role = conn.execute("SELECT id FROM roles WHERE code = ?", (rc,)).fetchone()
            if not role:
                conn.execute("ROLLBACK;")
                return {"error": "INVALID_ROLE", "statusCode": 400, "message": f"Unknown role '{rc}'"}
            conn.execute("INSERT INTO staff_user_roles (staff_user_id, role_id) VALUES (?, ?)", (staff_id, role["id"]))
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, after_json, created_at) "
            "VALUES (?, ?, 'STAFF', 'STAFF_CREATED', 'staff_users', ?, 'SUCCESS', ?, ?)",
            (str(uuid.uuid4()), actor_id, staff_id, json.dumps({"email": email, "roles": role_codes}), now),
        )
        conn.execute("COMMIT;")
        return {"staff": {"id": staff_id, "email": email, "full_name": full_name, "is_active": 1, "roles": role_codes}}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def _count_active_super_admins(conn: sqlite3.Connection, exclude_staff_id: str = None) -> int:
    if exclude_staff_id:
        return conn.execute(
            """
            SELECT COUNT(DISTINCT su.id)
            FROM staff_users su
            JOIN staff_user_roles sur ON sur.staff_user_id = su.id
            JOIN roles r ON r.id = sur.role_id
            WHERE su.is_active = 1 AND r.code = 'OWNER_SUPER_ADMIN' AND su.id != ?
            """,
            (exclude_staff_id,),
        ).fetchone()[0]
    return conn.execute(
        """
        SELECT COUNT(DISTINCT su.id)
        FROM staff_users su
        JOIN staff_user_roles sur ON sur.staff_user_id = su.id
        JOIN roles r ON r.id = sur.role_id
        WHERE su.is_active = 1 AND r.code = 'OWNER_SUPER_ADMIN'
        """
    ).fetchone()[0]


def cmd_admin_staff_update_roles_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    _ensure_roles_seeded(conn)
    target_id = payload["targetStaffId"]
    new_roles = payload["roles"]
    actor_id = payload["actorStaffId"]
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        user = conn.execute("SELECT id, email, is_active FROM staff_users WHERE id = ?", (target_id,)).fetchone()
        if not user:
            conn.execute("ROLLBACK;")
            return {"error": "STAFF_NOT_FOUND", "statusCode": 404, "message": "Staff user not found"}

        prev_roles = [
            r["code"]
            for r in conn.execute(
                "SELECT r.code FROM staff_user_roles sur JOIN roles r ON r.id = sur.role_id WHERE sur.staff_user_id = ?",
                (target_id,),
            ).fetchall()
        ]
        # Protect last active Super Admin
        if "OWNER_SUPER_ADMIN" in prev_roles and "OWNER_SUPER_ADMIN" not in new_roles:
            if _count_active_super_admins(conn, exclude_staff_id=target_id) < 1:
                conn.execute("ROLLBACK;")
                return {
                    "error": "LAST_SUPER_ADMIN_PROTECTED",
                    "statusCode": 409,
                    "message": "Cannot remove OWNER_SUPER_ADMIN from the last active Super Admin",
                }

        conn.execute("DELETE FROM staff_user_roles WHERE staff_user_id = ?", (target_id,))
        for rc in new_roles:
            role = conn.execute("SELECT id FROM roles WHERE code = ?", (rc,)).fetchone()
            if not role:
                conn.execute("ROLLBACK;")
                return {"error": "INVALID_ROLE", "statusCode": 400, "message": f"Unknown role '{rc}'"}
            conn.execute("INSERT INTO staff_user_roles (staff_user_id, role_id) VALUES (?, ?)", (target_id, role["id"]))

        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, before_json, after_json, created_at) "
            "VALUES (?, ?, 'STAFF', 'STAFF_ROLES_UPDATED', 'staff_users', ?, 'SUCCESS', ?, ?, ?)",
            (str(uuid.uuid4()), actor_id, target_id, json.dumps({"roles": prev_roles}), json.dumps({"roles": new_roles}), now),
        )
        conn.execute("COMMIT;")
        return {"ok": True, "targetStaffId": target_id, "roles": new_roles}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_admin_staff_toggle_active_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    target_id = payload["targetStaffId"]
    is_active = 1 if payload["isActive"] else 0
    actor_id = payload["actorStaffId"]
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        user = conn.execute("SELECT id, email, is_active FROM staff_users WHERE id = ?", (target_id,)).fetchone()
        if not user:
            conn.execute("ROLLBACK;")
            return {"error": "STAFF_NOT_FOUND", "statusCode": 404, "message": "Staff user not found"}
        if is_active == 0 and _count_active_super_admins(conn, exclude_staff_id=target_id) < 1:
            is_target_super = conn.execute(
                "SELECT 1 FROM staff_user_roles sur JOIN roles r ON r.id = sur.role_id WHERE sur.staff_user_id = ? AND r.code = 'OWNER_SUPER_ADMIN'",
                (target_id,),
            ).fetchone()
            if is_target_super:
                conn.execute("ROLLBACK;")
                return {
                    "error": "LAST_SUPER_ADMIN_PROTECTED",
                    "statusCode": 409,
                    "message": "Cannot deactivate the last active Super Admin",
                }
        conn.execute("UPDATE staff_users SET is_active = ?, updated_at = ? WHERE id = ?", (is_active, now, target_id))
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, before_json, after_json, created_at) "
            "VALUES (?, ?, 'STAFF', 'STAFF_STATUS_CHANGED', 'staff_users', ?, 'SUCCESS', ?, ?, ?)",
            (str(uuid.uuid4()), actor_id, target_id, json.dumps({"is_active": user["is_active"]}), json.dumps({"is_active": is_active}), now),
        )
        conn.execute("COMMIT;")
        return {"ok": True, "targetStaffId": target_id, "isActive": bool(is_active)}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


# --- 3. Customer Directory (Sanitized; Zero Secrets/Hashes) ---

def cmd_admin_customers_list(conn: sqlite3.Connection, payload: dict) -> dict:
    q = payload.get("q")
    if q:
        like = f"%{q}%"
        rows = conn.execute(
            "SELECT id, email, phone_e164, full_name, preferred_locale, is_active, created_at FROM customers "
            "WHERE full_name LIKE ? OR email LIKE ? OR phone_e164 LIKE ? ORDER BY created_at DESC",
            (like, like, like),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT id, email, phone_e164, full_name, preferred_locale, is_active, created_at FROM customers ORDER BY created_at DESC"
        ).fetchall()
    return {"customers": [dict(r) for r in rows]}


def cmd_admin_customer_detail(conn: sqlite3.Connection, payload: dict) -> dict:
    cid = payload["customerId"]
    cust = conn.execute(
        "SELECT id, email, phone_e164, full_name, preferred_locale, is_active, created_at FROM customers WHERE id = ?",
        (cid,),
    ).fetchone()
    if not cust:
        return {"error": "CUSTOMER_NOT_FOUND", "statusCode": 404, "message": "Customer not found"}
    orders = [
        dict(r)
        for r in conn.execute(
            "SELECT id, public_reference, order_status, payment_status, total_centimes, created_at FROM orders WHERE customer_id = ? ORDER BY created_at DESC",
            (cid,),
        ).fetchall()
    ]
    addresses = [
        dict(r)
        for r in conn.execute(
            "SELECT id, label, wilaya_code, commune_name, street_line, is_default FROM addresses WHERE customer_id = ?",
            (cid,),
        ).fetchall()
    ]
    return {"customer": dict(cust), "orders": orders, "addresses": addresses}


# --- 4. Verified-Purchase Reviews & Moderation ---

def cmd_review_create_verified_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    customer_id = payload["customerId"]
    order_item_id = payload["orderItemId"]
    product_id = payload["productId"]
    rating = int(payload["rating"])
    comment = str(payload.get("comment") or "").strip()
    now = _utc_now()

    if rating < 1 or rating > 5:
        return {"error": "INVALID_RATING", "statusCode": 400, "message": "Rating must be between 1 and 5"}
    if len(comment) < 3:
        return {"error": "COMMENT_REQUIRED", "statusCode": 400, "message": "Review comment is required"}

    conn.execute("BEGIN IMMEDIATE;")
    try:
        # Authoritative DB check: order item must belong to customer's DELIVERED order for this exact product
        oi = conn.execute(
            """
            SELECT oi.id, oi.product_id, o.customer_id, o.order_status,
                   (SELECT MAX(CASE WHEN s.status = 'DELIVERED' THEN 1 ELSE 0 END) FROM shipments s WHERE s.order_id = o.id) AS shipment_delivered
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            WHERE oi.id = ?
            """,
            (order_item_id,),
        ).fetchone()
        if not oi or oi["customer_id"] != customer_id or oi["product_id"] != product_id:
            conn.execute("ROLLBACK;")
            return {
                "error": "UNVERIFIED_PURCHASE",
                "statusCode": 403,
                "message": "Only verified purchases of this product by the owning customer may publish a review",
            }
        if oi["order_status"] != "DELIVERED" and oi["shipment_delivered"] != 1:
            conn.execute("ROLLBACK;")
            return {
                "error": "PURCHASE_NOT_DELIVERED",
                "statusCode": 409,
                "message": "Verified review requires a delivered order",
            }

        dup = conn.execute("SELECT id FROM reviews WHERE order_item_id = ?", (order_item_id,)).fetchone()
        if dup:
            conn.execute("ROLLBACK;")
            return {"error": "DUPLICATE_REVIEW", "statusCode": 409, "message": "A review already exists for this purchased item"}

        rev_id = str(uuid.uuid4())
        conn.execute(
            "INSERT INTO reviews (id, order_item_id, product_id, customer_id, rating, comment, is_verified_purchase, moderation_status, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, 1, 'PENDING', ?)",
            (rev_id, order_item_id, product_id, customer_id, rating, comment, now),
        )
        conn.execute(
            "INSERT INTO review_moderation_history (id, review_id, from_status, to_status, reason, created_at) VALUES (?, ?, NULL, 'PENDING', 'Customer submitted verified-purchase review', ?)",
            (str(uuid.uuid4()), rev_id, now),
        )
        conn.execute("COMMIT;")
        created = conn.execute("SELECT * FROM reviews WHERE id = ?", (rev_id,)).fetchone()
        return {"review": dict(created)}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_review_moderate_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    rev_id = payload["reviewId"]
    to_status = payload["status"]
    reason = str(payload.get("reason") or "").strip()
    staff_id = payload["staffId"]
    now = _utc_now()

    if to_status not in ("APPROVED", "REJECTED", "HIDDEN", "FLAGGED"):
        return {"error": "INVALID_STATUS", "statusCode": 400, "message": "Invalid moderation status"}
    if to_status in ("REJECTED", "HIDDEN", "FLAGGED") and len(reason) < 3:
        return {"error": "REASON_REQUIRED", "statusCode": 400, "message": "Moderation reason is required for reject/hide/flag"}

    conn.execute("BEGIN IMMEDIATE;")
    try:
        rev = conn.execute("SELECT * FROM reviews WHERE id = ?", (rev_id,)).fetchone()
        if not rev:
            conn.execute("ROLLBACK;")
            return {"error": "REVIEW_NOT_FOUND", "statusCode": 404, "message": "Review not found"}
        prev = rev["moderation_status"]
        conn.execute(
            "UPDATE reviews SET moderation_status = ?, moderated_by_staff_id = ?, moderated_at = ?, moderation_reason = ? WHERE id = ?",
            (to_status, staff_id, now, reason or None, rev_id),
        )
        conn.execute(
            "INSERT INTO review_moderation_history (id, review_id, from_status, to_status, moderator_staff_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (str(uuid.uuid4()), rev_id, prev, to_status, staff_id, reason or None, now),
        )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, before_json, after_json, created_at) "
            "VALUES (?, ?, 'STAFF', 'REVIEW_MODERATED', 'reviews', ?, 'SUCCESS', ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, rev_id, json.dumps({"status": prev}), json.dumps({"status": to_status, "reason": reason}), now),
        )
        conn.execute("COMMIT;")
        updated = conn.execute("SELECT * FROM reviews WHERE id = ?", (rev_id,)).fetchone()
        history = [dict(r) for r in conn.execute("SELECT * FROM review_moderation_history WHERE review_id = ? ORDER BY created_at ASC", (rev_id,)).fetchall()]
        return {"review": dict(updated), "history": history}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_review_public_summary(conn: sqlite3.Connection, payload: dict) -> dict:
    pid = payload["productId"]
    rows = conn.execute(
        "SELECT id, rating, comment, is_verified_purchase, created_at FROM reviews "
        "WHERE product_id = ? AND moderation_status = 'APPROVED' ORDER BY created_at DESC",
        (pid,),
    ).fetchall()
    reviews = [dict(r) for r in rows]
    count = len(reviews)
    avg = round(sum(r["rating"] for r in reviews) / count, 2) if count > 0 else 0
    return {"productId": pid, "approvedCount": count, "averageRating": avg, "reviews": reviews}


def cmd_review_list_admin(conn: sqlite3.Connection, payload: dict) -> dict:
    status = payload.get("status")
    if status:
        rows = conn.execute("SELECT * FROM reviews WHERE moderation_status = ? ORDER BY created_at DESC", (status,)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM reviews ORDER BY created_at DESC").fetchall()
    return {"reviews": [dict(r) for r in rows]}


# --- 5. Bilingual CMS & Revision History ---

def cmd_cms_upsert_draft_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    slug = payload["slug"].strip().lower()
    locale = payload["locale"]
    title = payload["title"].strip()
    body = payload["bodyMarkdown"]
    seo_title = payload.get("seoTitle")
    seo_desc = payload.get("seoDescription")
    requires_legal = 1 if payload.get("requiresLegalApproval") else 0
    staff_id = payload["staffId"]
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        existing = conn.execute(
            "SELECT * FROM content_pages WHERE slug = ? AND locale = ?", (slug, locale)
        ).fetchone()
        if existing:
            next_version = int(existing["version"]) + 1
            page_id = existing["id"]
            next_status = "PENDING_LEGAL_REVIEW" if requires_legal else "DRAFT"
            conn.execute(
                """
                UPDATE content_pages
                SET title = ?, body_markdown = ?, seo_title = ?, seo_description = ?,
                    version = ?, status = ?, requires_legal_approval = ?,
                    updated_by_staff_id = ?, updated_at = ?
                WHERE id = ?
                """,
                (title, body, seo_title, seo_desc, next_version, next_status, requires_legal, staff_id, now, page_id),
            )
        else:
            page_id = str(uuid.uuid4())
            next_version = 1
            next_status = "PENDING_LEGAL_REVIEW" if requires_legal else "DRAFT"
            conn.execute(
                """
                INSERT INTO content_pages (
                  id, slug, locale, title, body_markdown, seo_title, seo_description,
                  version, status, requires_legal_approval, updated_by_staff_id, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (page_id, slug, locale, title, body, seo_title, seo_desc, next_version, next_status, requires_legal, staff_id, now),
            )

        conn.execute(
            """
            INSERT INTO content_page_revisions (
              id, content_page_id, version, title, body_markdown, seo_title, seo_description, status, editor_staff_id, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (str(uuid.uuid4()), page_id, next_version, title, body, seo_title, seo_desc, next_status, staff_id, now),
        )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, after_json, created_at) "
            "VALUES (?, ?, 'STAFF', 'CMS_DRAFT_SAVED', 'content_pages', ?, 'SUCCESS', ?, ?)",
            (str(uuid.uuid4()), staff_id, page_id, json.dumps({"slug": slug, "locale": locale, "version": next_version}), now),
        )
        conn.execute("COMMIT;")
        page = dict(conn.execute("SELECT * FROM content_pages WHERE id = ?", (page_id,)).fetchone())
        sibling_locale = "fr" if locale == "ar" else "ar"
        sibling = conn.execute("SELECT id FROM content_pages WHERE slug = ? AND locale = ?", (slug, sibling_locale)).fetchone()
        return {"page": page, "missingTranslationLocale": None if sibling else sibling_locale}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_cms_publish_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    page_id = payload["pageId"]
    staff_id = payload["staffId"]
    legal_approved = bool(payload.get("legalApproved", False))
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        page = conn.execute("SELECT * FROM content_pages WHERE id = ?", (page_id,)).fetchone()
        if not page:
            conn.execute("ROLLBACK;")
            return {"error": "CMS_PAGE_NOT_FOUND", "statusCode": 404, "message": "Content page not found"}
        if page["requires_legal_approval"] == 1 and not page["legal_approved_at"] and not legal_approved:
            conn.execute("ROLLBACK;")
            return {
                "error": "LEGAL_APPROVAL_REQUIRED",
                "statusCode": 409,
                "message": "Legal policy page cannot be published without recorded legal counsel approval",
            }
        legal_ts = page["legal_approved_at"] or (now if legal_approved else None)
        conn.execute(
            "UPDATE content_pages SET status = 'PUBLISHED', published_at = ?, published_by_staff_id = ?, legal_approved_at = ?, updated_at = ? WHERE id = ?",
            (now, staff_id, legal_ts, now, page_id),
        )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, before_json, after_json, created_at) "
            "VALUES (?, ?, 'STAFF', 'CMS_PAGE_PUBLISHED', 'content_pages', ?, 'SUCCESS', ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, page_id, json.dumps({"status": page["status"]}), json.dumps({"status": "PUBLISHED", "version": page["version"]}), now),
        )
        conn.execute("COMMIT;")
        return {"page": dict(conn.execute("SELECT * FROM content_pages WHERE id = ?", (page_id,)).fetchone())}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_cms_restore_revision_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    page_id = payload["pageId"]
    target_version = int(payload["version"])
    staff_id = payload["staffId"]
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        page = conn.execute("SELECT * FROM content_pages WHERE id = ?", (page_id,)).fetchone()
        rev = conn.execute(
            "SELECT * FROM content_page_revisions WHERE content_page_id = ? AND version = ?",
            (page_id, target_version),
        ).fetchone()
        if not page or not rev:
            conn.execute("ROLLBACK;")
            return {"error": "REVISION_NOT_FOUND", "statusCode": 404, "message": "CMS revision not found"}

        next_version = int(page["version"]) + 1
        conn.execute(
            "UPDATE content_pages SET title = ?, body_markdown = ?, seo_title = ?, seo_description = ?, version = ?, status = 'DRAFT', updated_by_staff_id = ?, updated_at = ? WHERE id = ?",
            (rev["title"], rev["body_markdown"], rev["seo_title"], rev["seo_description"], next_version, staff_id, now, page_id),
        )
        conn.execute(
            "INSERT INTO content_page_revisions (id, content_page_id, version, title, body_markdown, seo_title, seo_description, status, editor_staff_id, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)",
            (str(uuid.uuid4()), page_id, next_version, rev["title"], rev["body_markdown"], rev["seo_title"], rev["seo_description"], staff_id, now),
        )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, after_json, created_at) "
            "VALUES (?, ?, 'STAFF', 'CMS_REVISION_RESTORED', 'content_pages', ?, 'SUCCESS', ?, ?)",
            (str(uuid.uuid4()), staff_id, page_id, json.dumps({"restoredFromVersion": target_version, "newVersion": next_version}), now),
        )
        conn.execute("COMMIT;")
        return {"page": dict(conn.execute("SELECT * FROM content_pages WHERE id = ?", (page_id,)).fetchone())}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_cms_list_admin(conn: sqlite3.Connection, _payload: dict) -> dict:
    rows = [dict(r) for r in conn.execute("SELECT * FROM content_pages ORDER BY slug ASC, locale ASC").fetchall()]
    by_slug = {}
    for r in rows:
        by_slug.setdefault(r["slug"], set()).add(r["locale"])
    for r in rows:
        missing = [loc for loc in ("ar", "fr") if loc not in by_slug[r["slug"]]]
        r["missingLocales"] = missing
    return {"pages": rows}


# --- 6. Append-Only Audit Log & Operational Settings ---

def cmd_audit_log_list(conn: sqlite3.Connection, payload: dict) -> dict:
    clauses = []
    params = []
    if payload.get("action"):
        clauses.append("action = ?")
        params.append(payload["action"])
    if payload.get("entityType"):
        clauses.append("entity_type = ?")
        params.append(payload["entityType"])
    if payload.get("actorStaffId"):
        clauses.append("actor_staff_id = ?")
        params.append(payload["actorStaffId"])
    if payload.get("outcome"):
        clauses.append("outcome = ?")
        params.append(payload["outcome"])
    if payload.get("correlationId"):
        clauses.append("correlation_id = ?")
        params.append(payload["correlationId"])
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    limit = min(int(payload.get("limit", 50)), 200)
    offset = max(int(payload.get("offset", 0)), 0)
    rows = conn.execute(
        f"SELECT * FROM audit_logs {where_sql} ORDER BY created_at DESC LIMIT ? OFFSET ?",
        [*params, limit, offset],
    ).fetchall()
    total = conn.execute(f"SELECT COUNT(*) FROM audit_logs {where_sql}", params).fetchone()[0]
    return {"total": total, "limit": limit, "offset": offset, "events": [dict(r) for r in rows]}


def cmd_settings_get_all(conn: sqlite3.Connection, _payload: dict) -> dict:
    rows = conn.execute("SELECT key, value_json, updated_by_staff_id, updated_at FROM store_settings ORDER BY key ASC").fetchall()
    return {"settings": [{**dict(r), "value": json.loads(r["value_json"])} for r in rows]}


def cmd_settings_upsert_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    key = payload["key"]
    value = payload["value"]
    staff_id = payload["staffId"]
    now = _utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        prev = conn.execute("SELECT value_json FROM store_settings WHERE key = ?", (key,)).fetchone()
        conn.execute(
            "INSERT INTO store_settings (key, value_json, updated_by_staff_id, updated_at) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_by_staff_id=excluded.updated_by_staff_id, updated_at=excluded.updated_at",
            (key, json.dumps(value), staff_id, now),
        )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, before_json, after_json, created_at) "
            "VALUES (?, ?, 'STAFF', 'STORE_SETTING_UPDATED', 'store_settings', ?, 'SUCCESS', ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, key, prev["value_json"] if prev else None, json.dumps(value), now),
        )
        conn.execute("COMMIT;")
        return {"ok": True, "key": key, "value": value}
    except Exception:
        conn.execute("ROLLBACK;")
        raise




def cmd_admin_staff_sync_directory_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    _ensure_roles_seeded(conn)
    staff_list = payload.get("staff") or []
    now = _utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        for s in staff_list:
            sid = s["id"]
            email = s["email"].strip().lower()
            full_name = s.get("fullName") or email.split("@")[0]
            pw_hash = s["passwordHash"]
            is_active = 1 if s.get("isActive", True) else 0
            existing = conn.execute("SELECT id, password_hash FROM staff_users WHERE id = ? OR email = ?", (sid, email)).fetchone()
            if not existing:
                conn.execute(
                    "INSERT INTO staff_users (id, email, full_name, password_hash, is_active, created_at, updated_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (sid, email, full_name, pw_hash, is_active, now, now),
                )
            elif not str(existing["password_hash"] or "").startswith("scrypt$"):
                conn.execute(
                    "UPDATE staff_users SET password_hash = ?, updated_at = ? WHERE id = ?",
                    (pw_hash, now, existing["id"]),
                )
            target_id = existing["id"] if existing else sid
            existing_roles = conn.execute(
                "SELECT COUNT(*) FROM staff_user_roles WHERE staff_user_id = ?", (target_id,)
            ).fetchone()[0]
            if existing_roles == 0:
                for rc in s.get("roles") or []:
                    role = conn.execute("SELECT id FROM roles WHERE code = ?", (rc,)).fetchone()
                    if role:
                        conn.execute(
                            "INSERT OR IGNORE INTO staff_user_roles (staff_user_id, role_id) VALUES (?, ?)",
                            (target_id, role["id"]),
                        )
        conn.execute("COMMIT;")
        return {"ok": True}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_admin_staff_get_by_email(conn: sqlite3.Connection, payload: dict) -> dict:
    email = payload["email"].strip().lower()
    row = conn.execute(
        "SELECT id, email, full_name, password_hash, is_active FROM staff_users WHERE email = ?",
        (email,),
    ).fetchone()
    if not row:
        return {"staff": None}
    roles = [
        r["code"]
        for r in conn.execute(
            "SELECT r.code FROM staff_user_roles sur JOIN roles r ON r.id = sur.role_id WHERE sur.staff_user_id = ?",
            (row["id"],),
        ).fetchall()
    ]
    return {
        "staff": {
            "id": row["id"],
            "email": row["email"],
            "fullName": row["full_name"],
            "passwordHash": row["password_hash"],
            "isActive": bool(row["is_active"]),
            "roles": roles,
        }
    }


ADMIN_BACKOFFICE_COMMANDS = {
    "admin_staff_sync_directory_tx": cmd_admin_staff_sync_directory_tx,
    "admin_staff_get_by_email": cmd_admin_staff_get_by_email,
    "admin_dashboard_summary": cmd_admin_dashboard_summary,
    "admin_report_sales": cmd_admin_report_sales,
    "admin_staff_list": cmd_admin_staff_list,
    "admin_staff_create_tx": cmd_admin_staff_create_tx,
    "admin_staff_update_roles_tx": cmd_admin_staff_update_roles_tx,
    "admin_staff_toggle_active_tx": cmd_admin_staff_toggle_active_tx,
    "admin_customers_list": cmd_admin_customers_list,
    "admin_customer_detail": cmd_admin_customer_detail,
    "review_create_verified_tx": cmd_review_create_verified_tx,
    "review_moderate_tx": cmd_review_moderate_tx,
    "review_public_summary": cmd_review_public_summary,
    "review_list_admin": cmd_review_list_admin,
    "cms_upsert_draft_tx": cmd_cms_upsert_draft_tx,
    "cms_publish_tx": cmd_cms_publish_tx,
    "cms_restore_revision_tx": cmd_cms_restore_revision_tx,
    "cms_list_admin": cmd_cms_list_admin,
    "audit_log_list": cmd_audit_log_list,
    "settings_get_all": cmd_settings_get_all,
    "settings_upsert_tx": cmd_settings_upsert_tx,
}
