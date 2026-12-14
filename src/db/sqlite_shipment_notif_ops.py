"""
AFAF EL ASLI — Persistent SQLite 3.40 WAL Shipment, Tracking & Durable Notification Outbox Ops (Phase 6)
All mutations run inside BEGIN IMMEDIATE ACID transactions on disk.
"""
import json
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _utc_plus_seconds(sec: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(seconds=sec)).strftime("%Y-%m-%dT%H:%M:%SZ")


TERMINAL_SHIPMENT_STATES = {"DELIVERED", "RETURNED", "CANCELLED"}


def _load_shipment_detail(conn: sqlite3.Connection, shipment_id: str) -> dict:
    ship = conn.execute("SELECT * FROM shipments WHERE id = ?", (shipment_id,)).fetchone()
    if not ship:
        return {"error": "SHIPMENT_NOT_FOUND", "statusCode": 404, "message": "Shipment not found"}
    order = conn.execute(
        "SELECT id, public_reference, order_status, payment_status, payment_method, total_centimes, "
        "wilaya_code_snapshot, commune_snapshot, delivery_service_type, pickup_point_snapshot, locale "
        "FROM orders WHERE id = ?",
        (ship["order_id"],),
    ).fetchone()
    events = [
        dict(r)
        for r in conn.execute(
            "SELECT id, provider_code, provider_event_id, source, normalized_status, provider_raw_status, "
            "event_occurred_at, received_at, location_text, note, actor_staff_id, signature_verified, discrepancy_flagged "
            "FROM shipment_tracking_events WHERE shipment_id = ? ORDER BY event_occurred_at ASC, received_at ASC",
            (shipment_id,),
        ).fetchall()
    ]
    return {
        "shipment": dict(ship),
        "order": dict(order) if order else None,
        "events": events,
    }


def cmd_shipment_create_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    order_ref = payload["orderReference"]
    idem_key = payload["idempotencyKey"]
    provider_code = payload["providerCode"]
    provider_ship_ref = payload.get("providerShipmentReference")
    public_track_ref = payload["publicTrackingReference"]
    initial_status = payload.get("initialStatus", "READY_FOR_PICKUP")
    provider_raw_status = payload.get("providerRawStatus", initial_status)
    tracking_url = payload.get("trackingUrl")
    staff_id = payload.get("staffId")
    enqueue_notif = bool(payload.get("enqueueNotification", False))
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        # 1. Idempotency check
        existing = conn.execute("SELECT id FROM shipments WHERE idempotency_key = ?", (idem_key,)).fetchone()
        if existing:
            conn.execute("COMMIT;")
            detail = _load_shipment_detail(conn, existing["id"])
            detail["idempotentReplay"] = True
            return detail

        # 2. Validate order eligibility (COD must be CONFIRMED; online must be PAID)
        order = conn.execute("SELECT * FROM orders WHERE public_reference = ?", (order_ref,)).fetchone()
        if not order:
            conn.execute("ROLLBACK;")
            return {"error": "ORDER_NOT_FOUND", "statusCode": 404, "message": "Order not found"}

        if order["order_status"] not in ("CONFIRMED", "PAID", "PROCESSING", "READY_FOR_SHIPMENT"):
            conn.execute("ROLLBACK;")
            return {
                "error": "ORDER_NOT_ELIGIBLE_FOR_SHIPMENT",
                "statusCode": 409,
                "message": f"Order in status '{order['order_status']}' cannot create a shipment",
            }

        # 3. Prevent duplicate active shipment for the same order
        active_ship = conn.execute(
            "SELECT id FROM shipments WHERE order_id = ? AND status NOT IN ('CANCELLED', 'CREATION_FAILED')",
            (order["id"],),
        ).fetchone()
        if active_ship:
            conn.execute("ROLLBACK;")
            return {
                "error": "ACTIVE_SHIPMENT_EXISTS",
                "statusCode": 409,
                "message": "An active shipment already exists for this order",
            }

        prov_row = conn.execute("SELECT id FROM delivery_providers WHERE code = ?", (provider_code,)).fetchone()
        prov_id = prov_row["id"] if prov_row else None

        is_cod = order["payment_method"] == "COD"
        cod_amount = order["total_centimes"] if is_cod else None
        cod_status = "PENDING_COLLECTION" if is_cod else "NOT_APPLICABLE"
        addr_snap = f"{order['wilaya_code_snapshot']} · {order['commune_snapshot']} — {order['address_snapshot']}"

        ship_id = str(uuid.uuid4())
        conn.execute(
            """
            INSERT INTO shipments (
              id, order_id, provider_id, provider_code, service_type,
              public_tracking_reference, tracking_number, provider_shipment_reference,
              idempotency_key, status, provider_raw_status, fee_centimes,
              tracking_url, pickup_point_snapshot, address_snapshot,
              cod_requested_amount_centimes, cod_collection_status,
              last_event_at, created_by_staff_id, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ship_id,
                order["id"],
                prov_id,
                provider_code,
                order["delivery_service_type"],
                public_track_ref,
                provider_ship_ref or public_track_ref,
                provider_ship_ref,
                idem_key,
                initial_status,
                provider_raw_status,
                order["delivery_fee_centimes"],
                tracking_url,
                order["pickup_point_snapshot"],
                addr_snap,
                cod_amount,
                cod_status,
                now,
                staff_id,
                now,
                now,
            ),
        )
        conn.execute(
            """
            INSERT INTO shipment_tracking_events (
              id, shipment_id, provider_code, provider_event_id, source,
              normalized_status, provider_raw_status, event_occurred_at, received_at,
              note, actor_staff_id, signature_verified
            ) VALUES (?, ?, ?, ?, 'SYSTEM', ?, ?, ?, ?, ?, ?, 1)
            """,
            (
                str(uuid.uuid4()),
                ship_id,
                provider_code,
                f"ship-init:{ship_id}",
                initial_status,
                provider_raw_status,
                now,
                now,
                f"Shipment initialized ({initial_status})",
                staff_id,
            ),
        )

        # Transactional outbox notification ONLY when shipment creation is confirmed (not UNKNOWN/CREATION_PENDING)
        if enqueue_notif and initial_status not in ("CREATION_PENDING", "CREATION_FAILED", "UNKNOWN"):
            conn.execute(
                """
                INSERT OR IGNORE INTO notifications (
                  id, order_id, customer_id, channel, category, template_code, locale,
                  recipient, status, attempts, max_attempts, idempotency_key,
                  payload_vars_json, next_retry_at, created_at, updated_at
                ) VALUES (?, ?, ?, 'EMAIL', 'TRANSACTIONAL', 'SHIPMENT_CREATED', ?, ?, 'QUEUED', 0, 3, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    order["id"],
                    order["customer_id"],
                    order["locale"],
                    order["customer_email_snapshot"] or order["customer_phone_snapshot"],
                    f"notif:shipment_created:{ship_id}",
                    json.dumps({"orderReference": order["public_reference"], "trackingReference": public_track_ref}),
                    now,
                    now,
                    now,
                ),
            )

        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at) VALUES (?, ?, 'SHIPMENT_CREATED', 'shipments', ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, ship_id, json.dumps({"orderReference": order_ref, "status": initial_status, "providerCode": provider_code}), now),
        )
        conn.execute("COMMIT;")
        detail = _load_shipment_detail(conn, ship_id)
        detail["idempotentReplay"] = False
        return detail
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_shipment_record_event_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    """
    Atomically records a verified tracking event (WEBHOOK, STATUS_QUERY, or MANUAL).
    - Prevents duplicate events via UNIQUE(provider_code, provider_event_id).
    - Prevents older events from overwriting newer verified states.
    - Never marks COD order PAID merely because shipment is DELIVERED.
    """
    provider_code = payload["providerCode"]
    provider_event_id = payload["providerEventId"]
    shipment_id_hint = payload.get("shipmentId")
    provider_ship_ref = payload.get("providerShipmentReference")
    source = payload["source"]
    normalized_status = payload["normalizedStatus"]
    provider_raw_status = payload.get("providerRawStatus", normalized_status)
    event_occurred_at = payload.get("eventOccurredAt") or _utc_now()
    location_text = payload.get("locationText")
    note = payload.get("note", "")
    actor_staff_id = payload.get("actorStaffId")
    discrepancy_flagged = bool(payload.get("discrepancyFlagged", False))
    redacted_payload = payload.get("redactedPayload") or {}
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        # 1. Duplicate event check
        dup = conn.execute(
            "SELECT shipment_id FROM shipment_tracking_events WHERE provider_code = ? AND provider_event_id = ?",
            (provider_code, provider_event_id),
        ).fetchone()
        if dup:
            conn.execute("COMMIT;")
            detail = _load_shipment_detail(conn, dup["shipment_id"])
            detail["duplicate"] = True
            return detail

        # 2. Locate shipment
        ship = None
        if shipment_id_hint:
            ship = conn.execute("SELECT * FROM shipments WHERE id = ?", (shipment_id_hint,)).fetchone()
        elif provider_ship_ref:
            ship = conn.execute(
                "SELECT * FROM shipments WHERE provider_code = ? AND provider_shipment_reference = ?",
                (provider_code, provider_ship_ref),
            ).fetchone()
        if not ship:
            conn.execute("ROLLBACK;")
            return {"error": "SHIPMENT_NOT_FOUND", "statusCode": 404, "message": "Shipment not found"}

        # 3. Record immutable tracking event
        conn.execute(
            """
            INSERT INTO shipment_tracking_events (
              id, shipment_id, provider_code, provider_event_id, source,
              normalized_status, provider_raw_status, event_occurred_at, received_at,
              location_text, note, actor_staff_id, signature_verified, discrepancy_flagged, payload_redacted_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                ship["id"],
                provider_code,
                provider_event_id,
                source,
                normalized_status,
                provider_raw_status,
                event_occurred_at,
                now,
                location_text,
                note,
                actor_staff_id,
                1 if discrepancy_flagged else 0,
                json.dumps(redacted_payload),
            ),
        )

        prev_status = ship["status"]
        last_event_at = ship["last_event_at"]
        out_of_order_ignored = False

        # 4. Chronological & terminal state guard (older events or post-DELIVERED downgrades do not overwrite)
        if discrepancy_flagged:
            next_status = "UNKNOWN"
            conn.execute(
                "UPDATE shipments SET status = ?, updated_at = ? WHERE id = ?",
                (next_status, now, ship["id"]),
            )
        elif prev_status in TERMINAL_SHIPMENT_STATES and normalized_status != prev_status and source != "MANUAL":
            out_of_order_ignored = True
        elif last_event_at and event_occurred_at < last_event_at and source != "MANUAL":
            out_of_order_ignored = True
        else:
            conn.execute(
                "UPDATE shipments SET status = ?, provider_raw_status = ?, last_event_at = ?, updated_at = ? WHERE id = ?",
                (normalized_status, provider_raw_status, event_occurred_at, now, ship["id"]),
            )

        if source == "MANUAL" or discrepancy_flagged:
            conn.execute(
                "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, before_json, after_json, created_at) VALUES (?, ?, ?, 'shipments', ?, ?, ?, ?)",
                (
                    str(uuid.uuid4()),
                    actor_staff_id,
                    "SHIPMENT_DISCREPANCY_FLAGGED" if discrepancy_flagged else "SHIPMENT_MANUAL_EVENT",
                    ship["id"],
                    json.dumps({"status": prev_status}),
                    json.dumps({"status": "UNKNOWN" if discrepancy_flagged else normalized_status, "note": note}),
                    now,
                ),
            )

        conn.execute("COMMIT;")
        detail = _load_shipment_detail(conn, ship["id"])
        detail["duplicate"] = False
        detail["outOfOrderIgnored"] = out_of_order_ignored
        detail["discrepancyFlagged"] = discrepancy_flagged
        return detail
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_shipment_update_cod_collection_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    ship_id = payload["shipmentId"]
    new_cod_status = payload["codCollectionStatus"]
    reason = str(payload.get("reason") or "").strip()
    staff_id = payload["staffId"]
    now = _utc_now()
    if len(reason) < 3:
        return {"error": "REASON_REQUIRED", "statusCode": 400, "message": "Audit reason required"}
    if new_cod_status not in ("PENDING_COLLECTION", "COLLECTED_BY_COURIER", "REMITTED_TO_MERCHANT", "DISCREPANCY"):
        return {"error": "INVALID_COD_STATUS", "statusCode": 400, "message": "Invalid COD collection status"}

    conn.execute("BEGIN IMMEDIATE;")
    try:
        ship = conn.execute("SELECT * FROM shipments WHERE id = ?", (ship_id,)).fetchone()
        if not ship:
            conn.execute("ROLLBACK;")
            return {"error": "SHIPMENT_NOT_FOUND", "statusCode": 404, "message": "Shipment not found"}
        prev = ship["cod_collection_status"]
        conn.execute(
            "UPDATE shipments SET cod_collection_status = ?, updated_at = ? WHERE id = ?",
            (new_cod_status, now, ship_id),
        )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, before_json, after_json, created_at) VALUES (?, ?, 'COD_COLLECTION_UPDATED', 'shipments', ?, ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, ship_id, json.dumps({"cod_collection_status": prev}), json.dumps({"cod_collection_status": new_cod_status, "reason": reason}), now),
        )
        conn.execute("COMMIT;")
        return _load_shipment_detail(conn, ship_id)
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_shipment_tracking_view(conn: sqlite3.Connection, payload: dict) -> dict:
    ref = payload["publicReference"]
    customer_id = payload.get("customerId")
    guest_token_hash = payload.get("guestAccessTokenHash")
    order = conn.execute("SELECT * FROM orders WHERE public_reference = ?", (ref,)).fetchone()
    if not order:
        return {"error": "ORDER_NOT_FOUND", "statusCode": 404, "message": "Order not found"}
    if customer_id:
        if order["customer_id"] != customer_id:
            return {"error": "FORBIDDEN", "statusCode": 403, "message": "Order does not belong to customer"}
    elif guest_token_hash:
        if order["guest_access_token_hash"] != guest_token_hash:
            return {"error": "FORBIDDEN", "statusCode": 403, "message": "Invalid guest access token"}
    else:
        return {"error": "UNAUTHORIZED", "statusCode": 401, "message": "Authentication or guest access token required"}

    ship = conn.execute(
        "SELECT * FROM shipments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1",
        (order["id"],),
    ).fetchone()
    if not ship:
        return {
            "orderReference": order["public_reference"],
            "orderStatus": order["order_status"],
            "deliveryServiceType": order["delivery_service_type"],
            "destinationSummary": f"{order['wilaya_code_snapshot']} · {order['commune_snapshot']}",
            "pickupPoint": order["pickup_point_snapshot"],
            "shipment": None,
            "events": [],
        }

    events = [
        dict(r)
        for r in conn.execute(
            "SELECT normalized_status, event_occurred_at, location_text, note, source "
            "FROM shipment_tracking_events WHERE shipment_id = ? ORDER BY event_occurred_at ASC",
            (ship["id"],),
        ).fetchall()
    ]
    return {
        "orderReference": order["public_reference"],
        "orderStatus": order["order_status"],
        "deliveryServiceType": order["delivery_service_type"],
        "destinationSummary": f"{order['wilaya_code_snapshot']} · {order['commune_snapshot']}",
        "pickupPoint": ship["pickup_point_snapshot"],
        "shipment": {
            "publicTrackingReference": ship["public_tracking_reference"],
            "status": ship["status"],
            "trackingUrl": ship["tracking_url"],
            "lastEventAt": ship["last_event_at"],
            "updatedAt": ship["updated_at"],
        },
        "events": events,
    }


def cmd_shipment_list_admin(conn: sqlite3.Connection, payload: dict) -> dict:
    clauses = []
    params = []
    if payload.get("status"):
        clauses.append("s.status = ?")
        params.append(payload["status"])
    if payload.get("provider"):
        clauses.append("s.provider_code = ?")
        params.append(payload["provider"])
    if payload.get("q"):
        q = f"%{payload['q']}%"
        clauses.append("(o.public_reference LIKE ? OR s.public_tracking_reference LIKE ? OR s.provider_shipment_reference LIKE ?)")
        params.extend([q, q, q])
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"SELECT s.*, o.public_reference AS order_reference, o.order_status, o.payment_status "
        f"FROM shipments s JOIN orders o ON o.id = s.order_id {where_sql} ORDER BY s.created_at DESC",
        params,
    ).fetchall()
    return {"shipments": [dict(r) for r in rows]}


def cmd_shipment_get_admin(conn: sqlite3.Connection, payload: dict) -> dict:
    return _load_shipment_detail(conn, payload["shipmentId"])


# --- Durable Transactional Notification Outbox ---

def cmd_notif_enqueue_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    category = payload.get("category", "TRANSACTIONAL")
    if category != "TRANSACTIONAL":
        return {"error": "PROMOTIONAL_BLOCKED_PHASE6", "statusCode": 400, "message": "Promotional notifications are disabled in Phase 6"}

    channel = payload["channel"]
    template_code = payload["templateCode"]
    locale = payload["locale"]
    recipient = payload["recipient"]
    idem_key = payload["idempotencyKey"]
    order_id = payload.get("orderId")
    customer_id = payload.get("customerId")
    vars_json = json.dumps(payload.get("variables") or {})
    max_attempts = int(payload.get("maxAttempts", 3))
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        dup = conn.execute("SELECT * FROM notifications WHERE idempotency_key = ?", (idem_key,)).fetchone()
        if dup:
            conn.execute("COMMIT;")
            return {"notification": dict(dup), "duplicate": True}

        # Check customer channel preference if customer_id present
        if customer_id:
            pref = conn.execute("SELECT * FROM customer_notification_preferences WHERE customer_id = ?", (customer_id,)).fetchone()
            if pref:
                col_map = {
                    "WHATSAPP": "allow_whatsapp_transactional",
                    "EMAIL": "allow_email_transactional",
                    "SMS": "allow_sms_transactional",
                }
                if pref[col_map[channel]] == 0:
                    notif_id = str(uuid.uuid4())
                    conn.execute(
                        """
                        INSERT INTO notifications (
                          id, order_id, customer_id, channel, category, template_code, locale,
                          recipient, status, attempts, max_attempts, idempotency_key, payload_vars_json,
                          next_retry_at, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, 'TRANSACTIONAL', ?, ?, ?, 'SKIPPED_NO_CONSENT', 0, ?, ?, ?, ?, ?, ?)
                        """,
                        (notif_id, order_id, customer_id, channel, template_code, locale, recipient, max_attempts, idem_key, vars_json, now, now, now),
                    )
                    conn.execute("COMMIT;")
                    row = conn.execute("SELECT * FROM notifications WHERE id = ?", (notif_id,)).fetchone()
                    return {"notification": dict(row), "duplicate": False}

        notif_id = str(uuid.uuid4())
        conn.execute(
            """
            INSERT INTO notifications (
              id, order_id, customer_id, channel, category, template_code, locale,
              recipient, status, attempts, max_attempts, idempotency_key, payload_vars_json,
              next_retry_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 'TRANSACTIONAL', ?, ?, ?, 'QUEUED', 0, ?, ?, ?, ?, ?, ?)
            """,
            (notif_id, order_id, customer_id, channel, template_code, locale, recipient, max_attempts, idem_key, vars_json, now, now, now),
        )
        conn.execute("COMMIT;")
        row = conn.execute("SELECT * FROM notifications WHERE id = ?", (notif_id,)).fetchone()
        return {"notification": dict(row), "duplicate": False}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_notif_claim_batch_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    """
    Atomically claims due QUEUED notifications -> SENDING inside BEGIN IMMEDIATE
    so concurrent workers never double-claim the same notification.
    """
    limit = int(payload.get("limit", 10))
    now = _utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        rows = conn.execute(
            "SELECT * FROM notifications WHERE status = 'QUEUED' AND next_retry_at <= ? ORDER BY created_at ASC LIMIT ?",
            (now, limit),
        ).fetchall()
        claimed = []
        for r in rows:
            cur = conn.execute(
                "UPDATE notifications SET status = 'SENDING', updated_at = ? WHERE id = ? AND status = 'QUEUED'",
                (now, r["id"]),
            )
            if cur.rowcount == 1:
                d = dict(r)
                d["status"] = "SENDING"
                claimed.append(d)
        conn.execute("COMMIT;")
        return {"claimed": claimed}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_notif_recover_stuck_tx(conn: sqlite3.Connection, _payload: dict) -> dict:
    """Worker restart recovery: resets interrupted SENDING rows back to QUEUED."""
    now = _utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        cur = conn.execute(
            "UPDATE notifications SET status = 'QUEUED', next_retry_at = ?, updated_at = ? WHERE status = 'SENDING'",
            (now, now),
        )
        conn.execute("COMMIT;")
        return {"recoveredCount": cur.rowcount}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_notif_complete_attempt_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    notif_id = payload["notificationId"]
    provider_code = payload["providerCode"]
    outcome = payload["outcome"]  # ACCEPTED_BY_PROVIDER | TEMPORARY_FAILURE | PERMANENT_FAILURE | PROVIDER_DISABLED
    provider_msg_ref = payload.get("providerMessageRef")
    error_sanitized = payload.get("errorSanitized")
    retry_delay_sec = int(payload.get("retryDelaySeconds", 30))
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        row = conn.execute("SELECT * FROM notifications WHERE id = ?", (notif_id,)).fetchone()
        if not row:
            conn.execute("ROLLBACK;")
            return {"error": "NOTIFICATION_NOT_FOUND", "statusCode": 404, "message": "Notification not found"}

        next_attempt = int(row["attempts"]) + 1
        is_perm = 1 if outcome in ("PERMANENT_FAILURE", "PROVIDER_DISABLED") else 0

        conn.execute(
            """
            INSERT INTO notification_attempts (
              id, notification_id, attempt_number, provider_code, outcome,
              provider_message_ref, error_sanitized, is_permanent_failure, attempted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (str(uuid.uuid4()), notif_id, next_attempt, provider_code, outcome, provider_msg_ref, error_sanitized, is_perm, now),
        )

        if outcome == "ACCEPTED_BY_PROVIDER":
            conn.execute(
                "UPDATE notifications SET status = 'ACCEPTED_BY_PROVIDER', attempts = ?, provider_code = ?, provider_message_ref = ?, accepted_at = ?, last_error = NULL, updated_at = ? WHERE id = ?",
                (next_attempt, provider_code, provider_msg_ref, now, now, notif_id),
            )
        elif outcome == "TEMPORARY_FAILURE" and next_attempt < int(row["max_attempts"]):
            conn.execute(
                "UPDATE notifications SET status = 'QUEUED', attempts = ?, provider_code = ?, last_error = ?, next_retry_at = ?, updated_at = ? WHERE id = ?",
                (next_attempt, provider_code, error_sanitized, _utc_plus_seconds(retry_delay_sec), now, notif_id),
            )
        elif outcome == "PROVIDER_DISABLED":
            conn.execute(
                "UPDATE notifications SET status = 'REQUIRES_REVIEW', attempts = ?, provider_code = ?, last_error = ?, updated_at = ? WHERE id = ?",
                (next_attempt, provider_code, error_sanitized, now, notif_id),
            )
        else:
            conn.execute(
                "UPDATE notifications SET status = 'FAILED', attempts = ?, provider_code = ?, last_error = ?, updated_at = ? WHERE id = ?",
                (next_attempt, provider_code, error_sanitized, now, notif_id),
            )

        conn.execute("COMMIT;")
        updated = conn.execute("SELECT * FROM notifications WHERE id = ?", (notif_id,)).fetchone()
        attempts = [dict(r) for r in conn.execute("SELECT * FROM notification_attempts WHERE notification_id = ? ORDER BY attempt_number ASC", (notif_id,)).fetchall()]
        return {"notification": dict(updated), "attempts": attempts}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_notif_record_receipt_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    provider_msg_ref = payload["providerMessageRef"]
    now = _utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        row = conn.execute("SELECT * FROM notifications WHERE provider_message_ref = ?", (provider_msg_ref,)).fetchone()
        if not row:
            conn.execute("ROLLBACK;")
            return {"error": "NOTIFICATION_NOT_FOUND", "statusCode": 404, "message": "Notification not found for message ref"}
        conn.execute(
            "UPDATE notifications SET status = 'DELIVERED', delivered_at = ?, updated_at = ? WHERE id = ?",
            (now, now, row["id"]),
        )
        conn.execute("COMMIT;")
        updated = conn.execute("SELECT * FROM notifications WHERE id = ?", (row["id"],)).fetchone()
        return {"notification": dict(updated)}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_notif_manual_retry_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    notif_id = payload["notificationId"]
    staff_id = payload["staffId"]
    now = _utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        row = conn.execute("SELECT * FROM notifications WHERE id = ?", (notif_id,)).fetchone()
        if not row:
            conn.execute("ROLLBACK;")
            return {"error": "NOTIFICATION_NOT_FOUND", "statusCode": 404, "message": "Notification not found"}
        conn.execute(
            "UPDATE notifications SET status = 'QUEUED', next_retry_at = ?, max_attempts = max_attempts + 1, updated_at = ? WHERE id = ?",
            (now, now, notif_id),
        )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at) VALUES (?, ?, 'NOTIFICATION_MANUAL_RETRY', 'notifications', ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, notif_id, json.dumps({"prevStatus": row["status"]}), now),
        )
        conn.execute("COMMIT;")
        updated = conn.execute("SELECT * FROM notifications WHERE id = ?", (notif_id,)).fetchone()
        return {"notification": dict(updated)}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_notif_set_pref_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    cid = payload["customerId"]
    now = _utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        conn.execute(
            """
            INSERT INTO customer_notification_preferences (
              customer_id, allow_whatsapp_transactional, allow_email_transactional, allow_sms_transactional, marketing_opt_in, updated_at
            ) VALUES (?, ?, ?, ?, 0, ?)
            ON CONFLICT(customer_id) DO UPDATE SET
              allow_whatsapp_transactional=excluded.allow_whatsapp_transactional,
              allow_email_transactional=excluded.allow_email_transactional,
              allow_sms_transactional=excluded.allow_sms_transactional,
              updated_at=excluded.updated_at
            """,
            (
                cid,
                1 if payload.get("allowWhatsappTransactional", True) else 0,
                1 if payload.get("allowEmailTransactional", True) else 0,
                1 if payload.get("allowSmsTransactional", True) else 0,
                now,
            ),
        )
        conn.execute("COMMIT;")
        row = conn.execute("SELECT * FROM customer_notification_preferences WHERE customer_id = ?", (cid,)).fetchone()
        return {"preferences": dict(row)}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_notif_list_admin(conn: sqlite3.Connection, payload: dict) -> dict:
    status = payload.get("status")
    if status:
        rows = conn.execute("SELECT * FROM notifications WHERE status = ? ORDER BY created_at DESC", (status,)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM notifications ORDER BY created_at DESC").fetchall()
    return {"notifications": [dict(r) for r in rows]}


SHIPMENT_NOTIF_COMMANDS = {
    "shipment_create_tx": cmd_shipment_create_tx,
    "shipment_record_event_tx": cmd_shipment_record_event_tx,
    "shipment_update_cod_collection_tx": cmd_shipment_update_cod_collection_tx,
    "shipment_tracking_view": cmd_shipment_tracking_view,
    "shipment_list_admin": cmd_shipment_list_admin,
    "shipment_get_admin": cmd_shipment_get_admin,
    "notif_enqueue_tx": cmd_notif_enqueue_tx,
    "notif_claim_batch_tx": cmd_notif_claim_batch_tx,
    "notif_recover_stuck_tx": cmd_notif_recover_stuck_tx,
    "notif_complete_attempt_tx": cmd_notif_complete_attempt_tx,
    "notif_record_receipt_tx": cmd_notif_record_receipt_tx,
    "notif_manual_retry_tx": cmd_notif_manual_retry_tx,
    "notif_set_pref_tx": cmd_notif_set_pref_tx,
    "notif_list_admin": cmd_notif_list_admin,
}
