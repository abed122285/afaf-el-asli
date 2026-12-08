"""
AFAF EL ASLI — Persistent SQLite 3.40 WAL Payment & Reconciliation Operations (Phase 5)
Imported by sqlite_tx_worker.py. All mutations execute inside BEGIN IMMEDIATE ACID transactions.
"""
import json
import sqlite3
import uuid
from datetime import datetime, timezone


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


TERMINAL_SUCCESS_STATES = {"SUCCEEDED", "REFUND_PENDING", "REFUNDED", "PARTIALLY_REFUNDED"}


def _load_payment_detail(conn: sqlite3.Connection, payment_id: str) -> dict:
    att = conn.execute("SELECT * FROM payment_attempts WHERE id = ?", (payment_id,)).fetchone()
    if not att:
        return {"error": "PAYMENT_NOT_FOUND", "statusCode": 404, "message": "Payment attempt not found"}
    order = conn.execute(
        "SELECT id, public_reference, customer_id, is_guest, order_status, payment_status, payment_method, total_centimes, currency_code FROM orders WHERE id = ?",
        (att["order_id"],),
    ).fetchone()
    events = [
        dict(r)
        for r in conn.execute(
            "SELECT id, provider, provider_event_id, event_type, signature_verified, verification_method, mismatch_flagged, discrepancy_reason, payload_redacted_json, received_at "
            "FROM payment_events WHERE payment_attempt_id = ? ORDER BY received_at ASC",
            (payment_id,),
        ).fetchall()
    ]
    history = [
        dict(r)
        for r in conn.execute(
            "SELECT id, from_status, to_status, source, actor_id, note, created_at "
            "FROM payment_status_history WHERE payment_attempt_id = ? ORDER BY created_at ASC",
            (payment_id,),
        ).fetchall()
    ]
    reconciliations = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM payment_reconciliations WHERE payment_attempt_id = ? ORDER BY reconciled_at DESC",
            (payment_id,),
        ).fetchall()
    ]
    return {
        "payment": dict(att),
        "order": dict(order) if order else None,
        "events": events,
        "statusHistory": history,
        "reconciliations": reconciliations,
    }


def cmd_payment_initiate_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    order_ref = payload["publicReference"]
    provider = payload["provider"]
    method = payload["method"]
    environment = payload["environment"]
    idem_key = payload["idempotencyKey"]
    provider_ref = payload.get("providerReference")
    merchant_ref = payload.get("merchantReference")
    initial_status = payload.get("initialStatus", "PENDING")
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        # 1. Idempotency check
        existing = conn.execute("SELECT id FROM payment_attempts WHERE idempotency_key = ?", (idem_key,)).fetchone()
        if existing:
            conn.execute("COMMIT;")
            detail = _load_payment_detail(conn, existing["id"])
            detail["idempotentReplay"] = True
            return detail

        # 2. Validate order & eligibility
        order = conn.execute(
            "SELECT id, public_reference, customer_id, is_guest, guest_access_token_hash, order_status, payment_status, payment_method, total_centimes, currency_code "
            "FROM orders WHERE public_reference = ?",
            (order_ref,),
        ).fetchone()
        if not order:
            conn.execute("ROLLBACK;")
            return {"error": "ORDER_NOT_FOUND", "statusCode": 404, "message": "Order not found"}

        # Ownership check
        customer_id = payload.get("customerId")
        guest_token_hash = payload.get("guestAccessTokenHash")
        if customer_id:
            if order["customer_id"] != customer_id:
                conn.execute("ROLLBACK;")
                return {"error": "FORBIDDEN", "statusCode": 403, "message": "Order does not belong to customer"}
        elif guest_token_hash:
            if order["guest_access_token_hash"] != guest_token_hash:
                conn.execute("ROLLBACK;")
                return {"error": "FORBIDDEN", "statusCode": 403, "message": "Invalid guest access token"}
        else:
            conn.execute("ROLLBACK;")
            return {"error": "UNAUTHORIZED", "statusCode": 401, "message": "Customer session or guest access token required"}

        if order["payment_status"] == "SUCCEEDED" or order["order_status"] in ("PAID", "CANCELLED", "REFUNDED"):
            conn.execute("ROLLBACK;")
            return {
                "error": "ORDER_NOT_PAYABLE",
                "statusCode": 409,
                "message": f"Order in status '{order['order_status']}' / payment '{order['payment_status']}' cannot initiate payment",
            }

        if order["total_centimes"] <= 0 or order["currency_code"] != "DZD":
            conn.execute("ROLLBACK;")
            return {"error": "INVALID_ORDER_AMOUNT", "statusCode": 400, "message": "Invalid authoritative order amount or currency"}

        payment_id = str(uuid.uuid4())
        conn.execute(
            """
            INSERT INTO payment_attempts (
              id, order_id, provider, method, environment, idempotency_key,
              provider_reference, merchant_reference, amount_centimes, currency_code,
              status, reconciliation_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DZD', ?, 'PENDING', ?, ?)
            """,
            (
                payment_id,
                order["id"],
                provider,
                method,
                environment,
                idem_key,
                provider_ref,
                merchant_ref or order["public_reference"],
                order["total_centimes"],
                initial_status,
                now,
                now,
            ),
        )
        conn.execute(
            "INSERT INTO payment_status_history (id, payment_attempt_id, from_status, to_status, source, note, created_at) VALUES (?, ?, NULL, ?, 'SYSTEM', ?, ?)",
            (str(uuid.uuid4()), payment_id, initial_status, f"Payment initialized in {environment} mode via {provider}", now),
        )
        conn.execute(
            "UPDATE orders SET payment_method = ?, payment_status = 'PENDING', order_status = 'PENDING_PAYMENT', updated_at = ? WHERE id = ?",
            (method, now, order["id"]),
        )
        conn.execute("COMMIT;")
        detail = _load_payment_detail(conn, payment_id)
        detail["idempotentReplay"] = False
        return detail
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_payment_record_verified_result_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    """
    Atomically persists a verified provider notification / status query result:
    - Enforces UNIQUE(provider, provider_event_id) for duplicate prevention
    - Validates amount, currency, merchant ref, order ref
    - Prevents out-of-order downgrade of SUCCEEDED payments
    - Flags mismatches as UNKNOWN + MISMATCH without marking order PAID
    - Never releases inventory on PENDING/UNKNOWN; releases strictly once on verified FAILED/CANCELLED only if policy enabled
    """
    provider = payload["provider"]
    provider_event_id = payload["providerEventId"]
    event_type = payload["eventType"]
    verification_method = payload["verificationMethod"]
    provider_ref = payload.get("providerReference")
    payment_id_hint = payload.get("paymentAttemptId")
    reported_status = payload["reportedStatus"]
    reported_amount = payload.get("reportedAmountCentimes")
    reported_currency = payload.get("reportedCurrency")
    reported_merchant_ref = payload.get("reportedMerchantReference")
    reported_order_ref = payload.get("reportedOrderReference")
    failure_code = payload.get("failureCode")
    failure_msg = payload.get("failureMessageSanitized")
    redacted_payload = payload.get("redactedPayload") or {}
    source = payload.get("source", "NOTIFICATION")
    release_on_failure = bool(payload.get("releaseOnVerifiedFailure", False))
    mismatch_override_reason = payload.get("mismatchReason")
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        # 1. Duplicate event check (idempotent)
        dup_ev = conn.execute(
            "SELECT payment_attempt_id FROM payment_events WHERE provider = ? AND provider_event_id = ?",
            (provider, provider_event_id),
        ).fetchone()
        if dup_ev:
            conn.execute("COMMIT;")
            detail = _load_payment_detail(conn, dup_ev["payment_attempt_id"])
            detail["duplicate"] = True
            return detail

        # 2. Locate payment attempt
        att = None
        if payment_id_hint:
            att = conn.execute("SELECT * FROM payment_attempts WHERE id = ?", (payment_id_hint,)).fetchone()
        elif provider_ref:
            att = conn.execute(
                "SELECT * FROM payment_attempts WHERE provider = ? AND provider_reference = ?",
                (provider, provider_ref),
            ).fetchone()
        if not att:
            conn.execute("ROLLBACK;")
            return {"error": "UNKNOWN_TRANSACTION", "statusCode": 404, "message": "Payment attempt not found for provider reference"}

        order = conn.execute("SELECT * FROM orders WHERE id = ?", (att["order_id"],)).fetchone()

        # 3. Validate merchant, order, amount, currency consistency
        discrepancies = []
        if mismatch_override_reason:
            discrepancies.append(mismatch_override_reason)
        if reported_amount is not None and int(reported_amount) != int(att["amount_centimes"]):
            discrepancies.append(f"AMOUNT_MISMATCH: expected {att['amount_centimes']}, received {reported_amount}")
        if reported_currency is not None and str(reported_currency).upper() != str(att["currency_code"]).upper():
            discrepancies.append(f"CURRENCY_MISMATCH: expected {att['currency_code']}, received {reported_currency}")
        if reported_merchant_ref is not None and att["merchant_reference"] and reported_merchant_ref != att["merchant_reference"]:
            discrepancies.append(f"MERCHANT_REF_MISMATCH: expected {att['merchant_reference']}, received {reported_merchant_ref}")
        if reported_order_ref is not None and reported_order_ref != order["public_reference"]:
            discrepancies.append(f"ORDER_REF_MISMATCH: expected {order['public_reference']}, received {reported_order_ref}")

        mismatch_flagged = len(discrepancies) > 0
        discrepancy_reason = "; ".join(discrepancies) if discrepancies else None

        # 4. Persist verified event evidence
        conn.execute(
            """
            INSERT INTO payment_events (
              id, payment_attempt_id, provider, provider_event_id, event_type,
              signature_verified, verification_method, mismatch_flagged, discrepancy_reason,
              payload_redacted_json, received_at
            ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                att["id"],
                provider,
                provider_event_id,
                event_type,
                verification_method,
                1 if mismatch_flagged else 0,
                discrepancy_reason,
                json.dumps(redacted_payload),
                now,
            ),
        )

        prev_status = att["status"]

        # 5. If mismatch detected -> DO NOT mark paid! Flag UNKNOWN + MISMATCH + reconciliation record
        if mismatch_flagged:
            next_status = prev_status if prev_status in TERMINAL_SUCCESS_STATES else "UNKNOWN"
            conn.execute(
                "UPDATE payment_attempts SET status = ?, reconciliation_status = 'MISMATCH', updated_at = ? WHERE id = ?",
                (next_status, now, att["id"]),
            )
            conn.execute(
                "INSERT INTO payment_status_history (id, payment_attempt_id, from_status, to_status, source, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (str(uuid.uuid4()), att["id"], prev_status, next_status, source, f"MISMATCH FLAGGED: {discrepancy_reason}", now),
            )
            conn.execute(
                """
                INSERT INTO payment_reconciliations (
                  id, payment_attempt_id, order_id, provider, provider_reference, merchant_reference,
                  expected_amount_centimes, actual_provider_amount_centimes, expected_currency, actual_provider_currency,
                  reconciliation_status, discrepancy_reason, review_status, reconciled_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MISMATCH', ?, 'OPEN', ?)
                """,
                (
                    str(uuid.uuid4()),
                    att["id"],
                    order["id"],
                    provider,
                    provider_ref or att["provider_reference"],
                    att["merchant_reference"],
                    att["amount_centimes"],
                    int(reported_amount) if reported_amount is not None else None,
                    att["currency_code"],
                    reported_currency,
                    discrepancy_reason,
                    now,
                ),
            )
            conn.execute(
                "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at) VALUES (?, NULL, 'PAYMENT_MISMATCH_FLAGGED', 'payment_attempts', ?, ?, ?)",
                (str(uuid.uuid4()), att["id"], json.dumps({"reason": discrepancy_reason}), now),
            )
            conn.execute("COMMIT;")
            detail = _load_payment_detail(conn, att["id"])
            detail["duplicate"] = False
            detail["mismatchFlagged"] = True
            return detail

        # 6. Out-of-order protection: NEVER downgrade a terminal SUCCEEDED payment
        if prev_status in TERMINAL_SUCCESS_STATES and reported_status != prev_status:
            conn.execute(
                "INSERT INTO payment_status_history (id, payment_attempt_id, from_status, to_status, source, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (str(uuid.uuid4()), att["id"], prev_status, prev_status, source, f"Ignored out-of-order event '{reported_status}' after terminal '{prev_status}'", now),
            )
            conn.execute("COMMIT;")
            detail = _load_payment_detail(conn, att["id"])
            detail["duplicate"] = False
            detail["outOfOrderIgnored"] = True
            return detail

        # 7. Apply verified status transition
        next_status = reported_status
        recon_status = "MATCHED" if next_status == "SUCCEEDED" else ("PENDING" if next_status in ("PENDING", "UNKNOWN") else "MATCHED")
        verified_at = now if next_status == "SUCCEEDED" else att["verified_at"]

        conn.execute(
            """
            UPDATE payment_attempts
            SET status = ?, verified_at = ?, failure_code = ?, failure_message_sanitized = ?,
                reconciliation_status = ?, updated_at = ?
            WHERE id = ?
            """,
            (next_status, verified_at, failure_code, failure_msg, recon_status, now, att["id"]),
        )
        conn.execute(
            "INSERT INTO payment_status_history (id, payment_attempt_id, from_status, to_status, source, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (str(uuid.uuid4()), att["id"], prev_status, next_status, source, f"Verified via {verification_method}", now),
        )

        # 8. Order & inventory interaction
        reservations_released = 0
        if next_status == "SUCCEEDED":
            prev_order_status = order["order_status"]
            conn.execute(
                "UPDATE orders SET payment_status = 'SUCCEEDED', order_status = 'PAID', updated_at = ? WHERE id = ?",
                (now, order["id"]),
            )
            conn.execute(
                "INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_type, note, created_at) VALUES (?, ?, ?, 'PAID', 'PROVIDER', ?, ?)",
                (str(uuid.uuid4()), order["id"], prev_order_status, f"Verified payment {att['id']} succeeded", now),
            )
        elif next_status in ("FAILED", "CANCELLED"):
            prev_order_status = order["order_status"]
            new_order_status = "PAYMENT_FAILED" if next_status == "FAILED" else "CANCELLED"
            conn.execute(
                "UPDATE orders SET payment_status = ?, order_status = ?, updated_at = ? WHERE id = ?",
                (next_status, new_order_status, now, order["id"]),
            )
            conn.execute(
                "INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_type, note, created_at) VALUES (?, ?, ?, ?, 'PROVIDER', ?, ?)",
                (str(uuid.uuid4()), order["id"], prev_order_status, new_order_status, f"Verified payment {next_status}", now),
            )
            # Release active reservations strictly once ONLY if configured policy enables it
            if release_on_failure:
                active_res = conn.execute(
                    "SELECT id, variant_id, quantity FROM stock_reservations WHERE order_id = ? AND status = 'ACTIVE'",
                    (order["id"],),
                ).fetchall()
                for res in active_res:
                    rcur = conn.execute(
                        "UPDATE stock_reservations SET status = 'RELEASED' WHERE id = ? AND status = 'ACTIVE'",
                        (res["id"],),
                    )
                    if rcur.rowcount == 1:
                        inv = conn.execute("SELECT on_hand, reserved FROM variant_inventory WHERE variant_id = ?", (res["variant_id"],)).fetchone()
                        after_reserved = max(0, inv["reserved"] - res["quantity"])
                        conn.execute("UPDATE variant_inventory SET reserved = ?, updated_at = ? WHERE variant_id = ?", (after_reserved, now, res["variant_id"]))
                        conn.execute(
                            """
                            INSERT INTO inventory_movements (
                              id, variant_id, movement_type, quantity_delta,
                              before_on_hand, after_on_hand, before_reserved, after_reserved,
                              reason, order_id, idempotency_key, created_at
                            ) VALUES (?, ?, 'RELEASE', ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                str(uuid.uuid4()),
                                res["variant_id"],
                                res["quantity"],
                                inv["on_hand"],
                                inv["on_hand"],
                                inv["reserved"],
                                after_reserved,
                                f"Verified payment {next_status} release",
                                order["id"],
                                f"pay-fail-rel:{res['id']}",
                                now,
                            ),
                        )
                        reservations_released += 1
        # NOTE: PENDING or UNKNOWN never releases inventory!

        conn.execute("COMMIT;")
        detail = _load_payment_detail(conn, att["id"])
        detail["duplicate"] = False
        detail["mismatchFlagged"] = False
        detail["reservationsReleased"] = reservations_released
        return detail
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_payment_get_detail(conn: sqlite3.Connection, payload: dict) -> dict:
    return _load_payment_detail(conn, payload["paymentId"])


def cmd_payment_status_for_order(conn: sqlite3.Connection, payload: dict) -> dict:
    ref = payload["publicReference"]
    customer_id = payload.get("customerId")
    guest_token_hash = payload.get("guestAccessTokenHash")
    order = conn.execute(
        "SELECT id, public_reference, customer_id, guest_access_token_hash, order_status, payment_status, payment_method, total_centimes, currency_code FROM orders WHERE public_reference = ?",
        (ref,),
    ).fetchone()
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

    att = conn.execute(
        "SELECT id, provider, method, environment, provider_reference, amount_centimes, currency_code, status, verified_at, failure_code, failure_message_sanitized, reconciliation_status, updated_at "
        "FROM payment_attempts WHERE order_id = ? ORDER BY created_at DESC LIMIT 1",
        (order["id"],),
    ).fetchone()
    return {
        "orderReference": order["public_reference"],
        "orderStatus": order["order_status"],
        "paymentMethod": order["payment_method"],
        "paymentStatus": order["payment_status"],
        "totalCentimes": order["total_centimes"],
        "currencyCode": order["currency_code"],
        "latestAttempt": dict(att) if att else None,
    }


def cmd_payment_list_admin(conn: sqlite3.Connection, payload: dict) -> dict:
    clauses = []
    params = []
    if payload.get("status"):
        clauses.append("pa.status = ?")
        params.append(payload["status"])
    if payload.get("reconciliationStatus"):
        clauses.append("pa.reconciliation_status = ?")
        params.append(payload["reconciliationStatus"])
    if payload.get("q"):
        q = f"%{payload['q']}%"
        clauses.append("(o.public_reference LIKE ? OR pa.provider_reference LIKE ? OR pa.id LIKE ?)")
        params.extend([q, q, q])
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"""
        SELECT pa.*, o.public_reference AS order_reference, o.order_status
        FROM payment_attempts pa
        JOIN orders o ON o.id = pa.order_id
        {where_sql}
        ORDER BY pa.created_at DESC
        """,
        params,
    ).fetchall()
    return {"payments": [dict(r) for r in rows]}


def cmd_payment_reconcile_report_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    """
    Compares authorized provider transaction report rows against local payment_attempts.
    Identifies MATCHED, PENDING, MISMATCH, MISSING_PROVIDER_TRANSACTION, MISSING_LOCAL_TRANSACTION.
    """
    provider = payload["provider"]
    provider_rows = payload.get("providerTransactions", [])
    staff_id = payload.get("staffId")
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        local_rows = conn.execute(
            "SELECT * FROM payment_attempts WHERE provider = ?", (provider,)
        ).fetchall()
        local_by_ref = {r["provider_reference"]: dict(r) for r in local_rows if r["provider_reference"]}
        seen_local_refs = set()
        results = []

        for prow in provider_rows:
            pref = prow.get("providerReference")
            p_amount = prow.get("amountCentimes")
            p_currency = prow.get("currencyCode")
            p_status = prow.get("status")
            local = local_by_ref.get(pref)

            if not local:
                rec_id = str(uuid.uuid4())
                conn.execute(
                    """
                    INSERT INTO payment_reconciliations (
                      id, payment_attempt_id, order_id, provider, provider_reference,
                      actual_provider_amount_centimes, actual_provider_currency,
                      reconciliation_status, discrepancy_reason, review_status, reviewed_by_staff_id, reconciled_at
                    ) VALUES (?, NULL, NULL, ?, ?, ?, ?, 'MISSING_LOCAL_TRANSACTION', 'Provider transaction has no local payment record', 'OPEN', ?, ?)
                    """,
                    (rec_id, provider, pref, p_amount, p_currency, staff_id, now),
                )
                results.append({"id": rec_id, "providerReference": pref, "reconciliationStatus": "MISSING_LOCAL_TRANSACTION"})
                continue

            seen_local_refs.add(pref)
            reasons = []
            if p_amount is not None and int(p_amount) != int(local["amount_centimes"]):
                reasons.append(f"AMOUNT_MISMATCH: local={local['amount_centimes']} provider={p_amount}")
            if p_currency and str(p_currency).upper() != str(local["currency_code"]).upper():
                reasons.append(f"CURRENCY_MISMATCH: local={local['currency_code']} provider={p_currency}")
            if p_status and p_status != local["status"] and local["status"] not in ("PENDING", "CREATED"):
                reasons.append(f"STATUS_MISMATCH: local={local['status']} provider={p_status}")

            if reasons:
                status = "MISMATCH"
                reason_str = "; ".join(reasons)
            elif local["status"] in ("PENDING", "CREATED", "UNKNOWN") or p_status == "PENDING":
                status = "PENDING"
                reason_str = "Transaction still pending settlement/verification"
            else:
                status = "MATCHED"
                reason_str = None

            rec_id = str(uuid.uuid4())
            conn.execute(
                """
                INSERT INTO payment_reconciliations (
                  id, payment_attempt_id, order_id, provider, provider_reference, merchant_reference,
                  expected_amount_centimes, actual_provider_amount_centimes, expected_currency, actual_provider_currency,
                  reconciliation_status, discrepancy_reason, review_status, reviewed_by_staff_id, reconciled_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rec_id,
                    local["id"],
                    local["order_id"],
                    provider,
                    pref,
                    local["merchant_reference"],
                    local["amount_centimes"],
                    p_amount,
                    local["currency_code"],
                    p_currency,
                    status,
                    reason_str,
                    "RESOLVED" if status == "MATCHED" else "OPEN",
                    staff_id,
                    now,
                ),
            )
            conn.execute(
                "UPDATE payment_attempts SET reconciliation_status = ?, updated_at = ? WHERE id = ?",
                (status, now, local["id"]),
            )
            results.append({"id": rec_id, "paymentAttemptId": local["id"], "providerReference": pref, "reconciliationStatus": status, "discrepancyReason": reason_str})

        # Flag local transactions missing from provider report
        for pref, local in local_by_ref.items():
            if pref not in seen_local_refs:
                rec_id = str(uuid.uuid4())
                conn.execute(
                    """
                    INSERT INTO payment_reconciliations (
                      id, payment_attempt_id, order_id, provider, provider_reference, merchant_reference,
                      expected_amount_centimes, expected_currency,
                      reconciliation_status, discrepancy_reason, review_status, reviewed_by_staff_id, reconciled_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MISSING_PROVIDER_TRANSACTION', 'Local payment not found in provider report', 'OPEN', ?, ?)
                    """,
                    (rec_id, local["id"], local["order_id"], provider, pref, local["merchant_reference"], local["amount_centimes"], local["currency_code"], staff_id, now),
                )
                conn.execute(
                    "UPDATE payment_attempts SET reconciliation_status = 'MISSING_PROVIDER_TRANSACTION', updated_at = ? WHERE id = ?",
                    (now, local["id"]),
                )
                results.append({"id": rec_id, "paymentAttemptId": local["id"], "providerReference": pref, "reconciliationStatus": "MISSING_PROVIDER_TRANSACTION"})

        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at) VALUES (?, ?, 'PAYMENT_RECONCILIATION_RUN', 'payment_reconciliations', ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, provider, json.dumps({"recordsEvaluated": len(results)}), now),
        )
        conn.execute("COMMIT;")
        return {"ok": True, "provider": provider, "results": results}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_payment_flag_reconciliation_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    rec_id = payload["reconciliationId"]
    staff_id = payload["staffId"]
    review_status = payload.get("reviewStatus", "UNDER_REVIEW")
    notes = str(payload.get("notes") or "").strip()
    now = _utc_now()

    conn.execute("BEGIN IMMEDIATE;")
    try:
        existing = conn.execute("SELECT * FROM payment_reconciliations WHERE id = ?", (rec_id,)).fetchone()
        if not existing:
            conn.execute("ROLLBACK;")
            return {"error": "RECONCILIATION_NOT_FOUND", "statusCode": 404, "message": "Reconciliation record not found"}
        conn.execute(
            "UPDATE payment_reconciliations SET review_status = ?, reviewed_by_staff_id = ?, notes = ? WHERE id = ?",
            (review_status, staff_id, notes, rec_id),
        )
        if existing["payment_attempt_id"] and review_status == "UNDER_REVIEW":
            conn.execute(
                "UPDATE payment_attempts SET reconciliation_status = 'REQUIRES_REVIEW', updated_at = ? WHERE id = ?",
                (now, existing["payment_attempt_id"]),
            )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, before_json, after_json, created_at) VALUES (?, ?, 'PAYMENT_RECONCILIATION_REVIEWED', 'payment_reconciliations', ?, ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, rec_id, json.dumps({"review_status": existing["review_status"]}), json.dumps({"review_status": review_status, "notes": notes}), now),
        )
        conn.execute("COMMIT;")
        updated = conn.execute("SELECT * FROM payment_reconciliations WHERE id = ?", (rec_id,)).fetchone()
        return {"reconciliation": dict(updated)}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


PAYMENT_COMMANDS = {
    "payment_initiate_tx": cmd_payment_initiate_tx,
    "payment_record_verified_result_tx": cmd_payment_record_verified_result_tx,
    "payment_get_detail": cmd_payment_get_detail,
    "payment_status_for_order": cmd_payment_status_for_order,
    "payment_list_admin": cmd_payment_list_admin,
    "payment_reconcile_report_tx": cmd_payment_reconcile_report_tx,
    "payment_flag_reconciliation_tx": cmd_payment_flag_reconciliation_tx,
}
