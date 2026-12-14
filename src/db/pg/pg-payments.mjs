/**
 * PostgreSQL Handlers — Payment Initiation, Verified Events, Status & Reconciliation
 */
import crypto from "node:crypto";
import { isUuid, normalizeUuid, utcNowIso, withTransaction } from "./pg-utils.mjs";

const TERMINAL_SUCCESS_STATES = new Set(["SUCCEEDED", "REFUND_PENDING", "REFUNDED", "PARTIALLY_REFUNDED"]);

async function loadPaymentDetailPg(db, paymentId) {
  const pid = normalizeUuid(paymentId);
  const attRes = await db.query("SELECT * FROM payment_attempts WHERE id = $1", [pid]);
  if (attRes.rowCount === 0) {
    return { error: "PAYMENT_NOT_FOUND", statusCode: 404, message: "Payment attempt not found" };
  }
  const att = attRes.rows[0];
  const [ordRes, evRes, histRes, recRes] = await Promise.all([
    db.query(
      "SELECT id, public_reference, customer_id, is_guest, order_status, payment_status, payment_method, total_centimes, currency_code FROM orders WHERE id = $1",
      [att.order_id],
    ),
    db.query(
      `SELECT id, provider, provider_event_id, event_type, signature_verified, verification_method,
              mismatch_flagged, discrepancy_reason, payload_redacted_json, received_at
       FROM payment_events WHERE payment_attempt_id = $1 ORDER BY received_at ASC`,
      [pid],
    ),
    db.query(
      `SELECT id, from_status, to_status, source, actor_id, note, created_at
       FROM payment_status_history WHERE payment_attempt_id = $1 ORDER BY created_at ASC`,
      [pid],
    ),
    db.query("SELECT * FROM payment_reconciliations WHERE payment_attempt_id = $1 ORDER BY reconciled_at DESC", [pid]),
  ]);

  return {
    payment: att,
    order: ordRes.rows[0] || null,
    events: evRes.rows,
    statusHistory: histRes.rows,
    reconciliations: recRes.rows,
  };
}

export async function handlePayments(command, payload, pool) {
  switch (command) {
    case "payment_initiate_tx": {
      const {
        publicReference: orderRef,
        provider,
        method,
        environment,
        idempotencyKey: idemKey,
        providerReference: providerRef = null,
        merchantReference: merchantRef = null,
        initialStatus = "PENDING",
      } = payload;
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        const existing = await client.query("SELECT id FROM payment_attempts WHERE idempotency_key = $1", [idemKey]);
        if (existing.rowCount > 0) {
          const detail = await loadPaymentDetailPg(client, existing.rows[0].id);
          detail.idempotentReplay = true;
          return detail;
        }

        const ordRes = await client.query(
          `SELECT id, public_reference, customer_id, is_guest, guest_access_token_hash, order_status,
                  payment_status, payment_method, total_centimes, currency_code
           FROM orders WHERE public_reference = $1 FOR UPDATE`,
          [orderRef],
        );
        if (ordRes.rowCount === 0) {
          return { error: "ORDER_NOT_FOUND", statusCode: 404, message: "Order not found" };
        }
        const order = ordRes.rows[0];

        const customerId = payload.customerId ? normalizeUuid(payload.customerId) : null;
        const guestTokenHash = payload.guestAccessTokenHash || null;
        if (customerId) {
          if (order.customer_id !== customerId) {
            return { error: "FORBIDDEN", statusCode: 403, message: "Order does not belong to customer" };
          }
        } else if (guestTokenHash) {
          if (order.guest_access_token_hash !== guestTokenHash) {
            return { error: "FORBIDDEN", statusCode: 403, message: "Invalid guest access token" };
          }
        } else {
          return { error: "UNAUTHORIZED", statusCode: 401, message: "Customer session or guest access token required" };
        }

        if (order.payment_status === "SUCCEEDED" || ["PAID", "CANCELLED", "REFUNDED"].includes(order.order_status)) {
          return {
            error: "ORDER_NOT_PAYABLE",
            statusCode: 409,
            message: `Order in status '${order.order_status}' / payment '${order.payment_status}' cannot initiate payment`,
          };
        }

        if (Number(order.total_centimes) <= 0 || order.currency_code !== "DZD") {
          return { error: "INVALID_ORDER_AMOUNT", statusCode: 400, message: "Invalid authoritative order amount or currency" };
        }

        const paymentId = crypto.randomUUID();
        await client.query(
          `INSERT INTO payment_attempts (
             id, order_id, provider, method, environment, idempotency_key,
             provider_reference, merchant_reference, amount_centimes, currency_code,
             status, reconciliation_status, created_at, updated_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'DZD', $10, 'PENDING', $11, $12)`,
          [
            paymentId,
            order.id,
            provider,
            method,
            environment,
            idemKey,
            providerRef,
            merchantRef || order.public_reference,
            Number(order.total_centimes),
            initialStatus,
            now,
            now,
          ],
        );

        await client.query(
          `INSERT INTO payment_status_history (id, payment_attempt_id, from_status, to_status, source, note, created_at)
           VALUES ($1, $2, NULL, $3, 'SYSTEM', $4, $5)`,
          [crypto.randomUUID(), paymentId, initialStatus, `Payment initialized in ${environment} mode via ${provider}`, now],
        );

        await client.query(
          "UPDATE orders SET payment_method = $1, payment_status = 'PENDING', order_status = 'PENDING_PAYMENT', updated_at = $2 WHERE id = $3",
          [method, now, order.id],
        );

        const detail = await loadPaymentDetailPg(client, paymentId);
        detail.idempotentReplay = false;
        return detail;
      });
    }

    case "payment_record_verified_result_tx": {
      const {
        provider,
        providerEventId,
        eventType,
        verificationMethod,
        providerReference: providerRef = null,
        paymentAttemptId: paymentIdHint = null,
        reportedStatus,
        reportedAmountCentimes: reportedAmount = null,
        reportedCurrency = null,
        reportedMerchantReference: reportedMerchantRef = null,
        reportedOrderReference: reportedOrderRef = null,
        failureCode = null,
        failureMessageSanitized: failureMsg = null,
        redactedPayload = {},
        source = "NOTIFICATION",
        releaseOnVerifiedFailure = false,
        mismatchReason: mismatchOverrideReason = null,
      } = payload;
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        const dupEv = await client.query(
          "SELECT payment_attempt_id FROM payment_events WHERE provider = $1 AND provider_event_id = $2",
          [provider, providerEventId],
        );
        if (dupEv.rowCount > 0) {
          const detail = await loadPaymentDetailPg(client, dupEv.rows[0].payment_attempt_id);
          detail.duplicate = true;
          return detail;
        }

        let att = null;
        if (paymentIdHint) {
          const r = await client.query("SELECT * FROM payment_attempts WHERE id = $1 FOR UPDATE", [normalizeUuid(paymentIdHint)]);
          att = r.rows[0] || null;
        } else if (providerRef) {
          const r = await client.query("SELECT * FROM payment_attempts WHERE provider = $1 AND provider_reference = $2 FOR UPDATE", [
            provider,
            providerRef,
          ]);
          att = r.rows[0] || null;
        }
        if (!att) {
          return { error: "UNKNOWN_TRANSACTION", statusCode: 404, message: "Payment attempt not found for provider reference" };
        }

        const ordRes = await client.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [att.order_id]);
        const order = ordRes.rows[0];

        const discrepancies = [];
        if (mismatchOverrideReason) discrepancies.push(mismatchOverrideReason);
        if (reportedAmount !== null && reportedAmount !== undefined && Number(reportedAmount) !== Number(att.amount_centimes)) {
          discrepancies.push(`AMOUNT_MISMATCH: expected ${att.amount_centimes}, received ${reportedAmount}`);
        }
        if (reportedCurrency !== null && reportedCurrency !== undefined && String(reportedCurrency).toUpperCase() !== String(att.currency_code).toUpperCase()) {
          discrepancies.push(`CURRENCY_MISMATCH: expected ${att.currency_code}, received ${reportedCurrency}`);
        }
        if (reportedMerchantRef !== null && reportedMerchantRef !== undefined && att.merchant_reference && reportedMerchantRef !== att.merchant_reference) {
          discrepancies.push(`MERCHANT_REF_MISMATCH: expected ${att.merchant_reference}, received ${reportedMerchantRef}`);
        }
        if (reportedOrderRef !== null && reportedOrderRef !== undefined && reportedOrderRef !== order.public_reference) {
          discrepancies.push(`ORDER_REF_MISMATCH: expected ${order.public_reference}, received ${reportedOrderRef}`);
        }

        const mismatchFlagged = discrepancies.length > 0;
        const discrepancyReason = mismatchFlagged ? discrepancies.join("; ") : null;

        await client.query(
          `INSERT INTO payment_events (
             id, payment_attempt_id, provider, provider_event_id, event_type,
             signature_verified, verification_method, mismatch_flagged, discrepancy_reason,
             payload_redacted_json, received_at
           ) VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7, $8, $9, $10)`,
          [
            crypto.randomUUID(),
            att.id,
            provider,
            providerEventId,
            eventType,
            verificationMethod,
            mismatchFlagged,
            discrepancyReason,
            JSON.stringify(redactedPayload),
            now,
          ],
        );

        const prevStatus = att.status;
        if (mismatchFlagged) {
          const nextStatus = TERMINAL_SUCCESS_STATES.has(prevStatus) ? prevStatus : "UNKNOWN";
          await client.query(
            "UPDATE payment_attempts SET status = $1, reconciliation_status = 'MISMATCH', updated_at = $2 WHERE id = $3",
            [nextStatus, now, att.id],
          );
          await client.query(
            `INSERT INTO payment_status_history (id, payment_attempt_id, from_status, to_status, source, note, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [crypto.randomUUID(), att.id, prevStatus, nextStatus, source, `MISMATCH FLAGGED: ${discrepancyReason}`, now],
          );
          await client.query(
            `INSERT INTO payment_reconciliations (
               id, payment_attempt_id, order_id, provider, provider_reference, merchant_reference,
               expected_amount_centimes, actual_provider_amount_centimes, expected_currency, actual_provider_currency,
               reconciliation_status, discrepancy_reason, review_status, reconciled_at
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'MISMATCH', $11, 'OPEN', $12)`,
            [
              crypto.randomUUID(),
              att.id,
              order.id,
              provider,
              providerRef || att.provider_reference,
              att.merchant_reference,
              Number(att.amount_centimes),
              reportedAmount !== null && reportedAmount !== undefined ? Number(reportedAmount) : null,
              att.currency_code,
              reportedCurrency,
              discrepancyReason,
              now,
            ],
          );
          await client.query(
            `INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at)
             VALUES ($1, NULL, 'PAYMENT_MISMATCH_FLAGGED', 'payment_attempts', $2, $3, $4)`,
            [crypto.randomUUID(), att.id, JSON.stringify({ reason: discrepancyReason }), now],
          );
          const detail = await loadPaymentDetailPg(client, att.id);
          detail.duplicate = false;
          detail.mismatchFlagged = true;
          return detail;
        }

        if (TERMINAL_SUCCESS_STATES.has(prevStatus) && reportedStatus !== prevStatus) {
          await client.query(
            `INSERT INTO payment_status_history (id, payment_attempt_id, from_status, to_status, source, note, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
              crypto.randomUUID(),
              att.id,
              prevStatus,
              prevStatus,
              source,
              `Ignored out-of-order event '${reportedStatus}' after terminal '${prevStatus}'`,
              now,
            ],
          );
          const detail = await loadPaymentDetailPg(client, att.id);
          detail.duplicate = false;
          detail.outOfOrderIgnored = true;
          return detail;
        }

        const nextStatus = reportedStatus;
        const reconStatus =
          nextStatus === "SUCCEEDED" ? "MATCHED" : ["PENDING", "UNKNOWN"].includes(nextStatus) ? "PENDING" : "MATCHED";
        const verifiedAt = nextStatus === "SUCCEEDED" ? now : att.verified_at;

        await client.query(
          `UPDATE payment_attempts
           SET status = $1, verified_at = $2, failure_code = $3, failure_message_sanitized = $4,
               reconciliation_status = $5, updated_at = $6
           WHERE id = $7`,
          [nextStatus, verifiedAt, failureCode, failureMsg, reconStatus, now, att.id],
        );
        await client.query(
          `INSERT INTO payment_status_history (id, payment_attempt_id, from_status, to_status, source, note, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [crypto.randomUUID(), att.id, prevStatus, nextStatus, source, `Verified via ${verificationMethod}`, now],
        );

        let reservationsReleased = 0;
        if (nextStatus === "SUCCEEDED") {
          const prevOrderStatus = order.order_status;
          await client.query("UPDATE orders SET payment_status = 'SUCCEEDED', order_status = 'PAID', updated_at = $1 WHERE id = $2", [
            now,
            order.id,
          ]);
          await client.query(
            `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_type, note, created_at)
             VALUES ($1, $2, $3, 'PAID', 'PROVIDER', $4, $5)`,
            [crypto.randomUUID(), order.id, prevOrderStatus, `Verified payment ${att.id} succeeded`, now],
          );
        } else if (nextStatus === "FAILED" || nextStatus === "CANCELLED") {
          const prevOrderStatus = order.order_status;
          const newOrderStatus = nextStatus === "FAILED" ? "PAYMENT_FAILED" : "CANCELLED";
          await client.query("UPDATE orders SET payment_status = $1, order_status = $2, updated_at = $3 WHERE id = $4", [
            nextStatus,
            newOrderStatus,
            now,
            order.id,
          ]);
          await client.query(
            `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_type, note, created_at)
             VALUES ($1, $2, $3, $4, 'PROVIDER', $5, $6)`,
            [crypto.randomUUID(), order.id, prevOrderStatus, newOrderStatus, `Verified payment ${nextStatus}`, now],
          );
          if (releaseOnVerifiedFailure) {
            const activeRes = await client.query(
              "SELECT id, variant_id, quantity FROM stock_reservations WHERE order_id = $1 AND status = 'ACTIVE' FOR UPDATE",
              [order.id],
            );
            for (const res of activeRes.rows) {
              const rUpd = await client.query(
                "UPDATE stock_reservations SET status = 'RELEASED' WHERE id = $1 AND status = 'ACTIVE'",
                [res.id],
              );
              if (rUpd.rowCount === 1) {
                const invRes = await client.query(
                  "SELECT on_hand, reserved FROM variant_inventory WHERE variant_id = $1 FOR UPDATE",
                  [res.variant_id],
                );
                const inv = invRes.rows[0];
                const afterReserved = Math.max(0, Number(inv.reserved) - Number(res.quantity));
                await client.query("UPDATE variant_inventory SET reserved = $1, updated_at = $2 WHERE variant_id = $3", [
                  afterReserved,
                  now,
                  res.variant_id,
                ]);
                await client.query(
                  `INSERT INTO inventory_movements (
                     id, variant_id, movement_type, quantity_delta,
                     before_on_hand, after_on_hand, before_reserved, after_reserved,
                     reason, order_id, idempotency_key, created_at
                   ) VALUES ($1, $2, 'RELEASE', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
                  [
                    crypto.randomUUID(),
                    res.variant_id,
                    Number(res.quantity),
                    Number(inv.on_hand),
                    Number(inv.on_hand),
                    Number(inv.reserved),
                    afterReserved,
                    `Verified payment ${nextStatus} release`,
                    order.id,
                    `pay-fail-rel:${res.id}`,
                    now,
                  ],
                );
                reservationsReleased += 1;
              }
            }
          }
        }

        const detail = await loadPaymentDetailPg(client, att.id);
        detail.duplicate = false;
        detail.mismatchFlagged = false;
        detail.reservationsReleased = reservationsReleased;
        return detail;
      });
    }

    case "payment_get_detail":
      return loadPaymentDetailPg(pool, payload.paymentId);

    case "payment_status_for_order": {
      const ref = payload.publicReference;
      const customerId = payload.customerId ? normalizeUuid(payload.customerId) : null;
      const guestTokenHash = payload.guestAccessTokenHash || null;
      const ordRes = await pool.query(
        `SELECT id, public_reference, customer_id, guest_access_token_hash, order_status, payment_status,
                payment_method, total_centimes, currency_code
         FROM orders WHERE public_reference = $1`,
        [ref],
      );
      if (ordRes.rowCount === 0) {
        return { error: "ORDER_NOT_FOUND", statusCode: 404, message: "Order not found" };
      }
      const order = ordRes.rows[0];
      if (customerId) {
        if (order.customer_id !== customerId) {
          return { error: "FORBIDDEN", statusCode: 403, message: "Order does not belong to customer" };
        }
      } else if (guestTokenHash) {
        if (order.guest_access_token_hash !== guestTokenHash) {
          return { error: "FORBIDDEN", statusCode: 403, message: "Invalid guest access token" };
        }
      } else {
        return { error: "UNAUTHORIZED", statusCode: 401, message: "Authentication or guest access token required" };
      }

      const attRes = await pool.query(
        `SELECT id, provider, method, environment, provider_reference, amount_centimes, currency_code,
                status, verified_at, failure_code, failure_message_sanitized, reconciliation_status, updated_at
         FROM payment_attempts WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [order.id],
      );
      return {
        orderReference: order.public_reference,
        orderStatus: order.order_status,
        paymentMethod: order.payment_method,
        paymentStatus: order.payment_status,
        totalCentimes: Number(order.total_centimes),
        currencyCode: order.currency_code,
        latestAttempt: attRes.rows[0] || null,
      };
    }

    case "payment_list_admin": {
      const clauses = [];
      const params = [];
      if (payload.status) {
        params.push(payload.status);
        clauses.push(`pa.status = $${params.length}`);
      }
      if (payload.reconciliationStatus) {
        params.push(payload.reconciliationStatus);
        clauses.push(`pa.reconciliation_status = $${params.length}`);
      }
      if (payload.q) {
        params.push(`%${payload.q}%`);
        const idx = params.length;
        clauses.push(`(o.public_reference ILIKE $${idx} OR pa.provider_reference ILIKE $${idx} OR pa.id::text ILIKE $${idx})`);
      }
      const whereSql = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
      const res = await pool.query(
        `SELECT pa.*, o.public_reference AS order_reference, o.order_status
         FROM payment_attempts pa
         JOIN orders o ON o.id = pa.order_id
         ${whereSql}
         ORDER BY pa.created_at DESC`,
        params,
      );
      return { payments: res.rows };
    }

    case "payment_reconcile_report_tx": {
      const provider = payload.provider;
      const providerRows = Array.isArray(payload.providerTransactions) ? payload.providerTransactions : [];
      const staffId = payload.staffId ? normalizeUuid(payload.staffId) : null;
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        const localRes = await client.query("SELECT * FROM payment_attempts WHERE provider = $1", [provider]);
        const localByRef = new Map();
        for (const r of localRes.rows) {
          if (r.provider_reference) localByRef.set(r.provider_reference, r);
        }
        const seenLocalRefs = new Set();
        const results = [];

        for (const prow of providerRows) {
          const pref = prow.providerReference;
          const pAmount = prow.amountCentimes;
          const pCurrency = prow.currencyCode;
          const pStatus = prow.status;
          const local = localByRef.get(pref);

          if (!local) {
            const recId = crypto.randomUUID();
            await client.query(
              `INSERT INTO payment_reconciliations (
                 id, payment_attempt_id, order_id, provider, provider_reference,
                 actual_provider_amount_centimes, actual_provider_currency,
                 reconciliation_status, discrepancy_reason, review_status, reviewed_by_staff_id, reconciled_at
               ) VALUES ($1, NULL, NULL, $2, $3, $4, $5, 'MISSING_LOCAL_TRANSACTION', 'Provider transaction has no local payment record', 'OPEN', $6, $7)`,
              [recId, provider, pref, pAmount ?? null, pCurrency ?? null, staffId, now],
            );
            results.push({ id: recId, providerReference: pref, reconciliationStatus: "MISSING_LOCAL_TRANSACTION" });
            continue;
          }

          seenLocalRefs.add(pref);
          const reasons = [];
          if (pAmount !== null && pAmount !== undefined && Number(pAmount) !== Number(local.amount_centimes)) {
            reasons.push(`AMOUNT_MISMATCH: local=${local.amount_centimes} provider=${pAmount}`);
          }
          if (pCurrency && String(pCurrency).toUpperCase() !== String(local.currency_code).toUpperCase()) {
            reasons.push(`CURRENCY_MISMATCH: local=${local.currency_code} provider=${pCurrency}`);
          }
          if (pStatus && pStatus !== local.status && !["PENDING", "CREATED"].includes(local.status)) {
            reasons.push(`STATUS_MISMATCH: local=${local.status} provider=${pStatus}`);
          }

          let status;
          let reasonStr = null;
          if (reasons.length) {
            status = "MISMATCH";
            reasonStr = reasons.join("; ");
          } else if (["PENDING", "CREATED", "UNKNOWN"].includes(local.status) || pStatus === "PENDING") {
            status = "PENDING";
            reasonStr = "Transaction still pending settlement/verification";
          } else {
            status = "MATCHED";
          }

          const recId = crypto.randomUUID();
          await client.query(
            `INSERT INTO payment_reconciliations (
               id, payment_attempt_id, order_id, provider, provider_reference, merchant_reference,
               expected_amount_centimes, actual_provider_amount_centimes, expected_currency, actual_provider_currency,
               reconciliation_status, discrepancy_reason, review_status, reviewed_by_staff_id, reconciled_at
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
            [
              recId,
              local.id,
              local.order_id,
              provider,
              pref,
              local.merchant_reference,
              Number(local.amount_centimes),
              pAmount ?? null,
              local.currency_code,
              pCurrency ?? null,
              status,
              reasonStr,
              status === "MATCHED" ? "RESOLVED" : "OPEN",
              staffId,
              now,
            ],
          );
          await client.query("UPDATE payment_attempts SET reconciliation_status = $1, updated_at = $2 WHERE id = $3", [
            status,
            now,
            local.id,
          ]);
          results.push({
            id: recId,
            paymentAttemptId: local.id,
            providerReference: pref,
            reconciliationStatus: status,
            discrepancyReason: reasonStr,
          });
        }

        for (const [pref, local] of localByRef.entries()) {
          if (!seenLocalRefs.has(pref)) {
            const recId = crypto.randomUUID();
            await client.query(
              `INSERT INTO payment_reconciliations (
                 id, payment_attempt_id, order_id, provider, provider_reference, merchant_reference,
                 expected_amount_centimes, expected_currency,
                 reconciliation_status, discrepancy_reason, review_status, reviewed_by_staff_id, reconciled_at
               ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'MISSING_PROVIDER_TRANSACTION', 'Local payment not found in provider report', 'OPEN', $9, $10)`,
              [
                recId,
                local.id,
                local.order_id,
                provider,
                pref,
                local.merchant_reference,
                Number(local.amount_centimes),
                local.currency_code,
                staffId,
                now,
              ],
            );
            await client.query(
              "UPDATE payment_attempts SET reconciliation_status = 'MISSING_PROVIDER_TRANSACTION', updated_at = $1 WHERE id = $2",
              [now, local.id],
            );
            results.push({
              id: recId,
              paymentAttemptId: local.id,
              providerReference: pref,
              reconciliationStatus: "MISSING_PROVIDER_TRANSACTION",
            });
          }
        }

        await client.query(
          `INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at)
           VALUES ($1, $2, 'PAYMENT_RECONCILIATION_RUN', 'payment_reconciliations', $3, $4, $5)`,
          [crypto.randomUUID(), staffId, normalizeUuid(`recon:${provider}`), JSON.stringify({ recordsEvaluated: results.length, provider }), now],
        );

        return { ok: true, provider, results };
      });
    }

    case "payment_flag_reconciliation_tx": {
      const recId = isUuid(payload.reconciliationId) ? payload.reconciliationId : normalizeUuid(payload.reconciliationId);
      const staffId = normalizeUuid(payload.staffId);
      const reviewStatus = payload.reviewStatus || "UNDER_REVIEW";
      const notes = String(payload.notes || "").trim();
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        const exRes = await client.query("SELECT * FROM payment_reconciliations WHERE id = $1 FOR UPDATE", [recId]);
        if (exRes.rowCount === 0) {
          return { error: "RECONCILIATION_NOT_FOUND", statusCode: 404, message: "Reconciliation record not found" };
        }
        const existing = exRes.rows[0];
        const updRes = await client.query(
          "UPDATE payment_reconciliations SET review_status = $1, reviewed_by_staff_id = $2, notes = $3 WHERE id = $4 RETURNING *",
          [reviewStatus, staffId, notes, recId],
        );
        if (existing.payment_attempt_id && reviewStatus === "UNDER_REVIEW") {
          await client.query("UPDATE payment_attempts SET reconciliation_status = 'REQUIRES_REVIEW', updated_at = $1 WHERE id = $2", [
            now,
            existing.payment_attempt_id,
          ]);
        }
        await client.query(
          `INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, before_json, after_json, created_at)
           VALUES ($1, $2, 'PAYMENT_RECONCILIATION_REVIEWED', 'payment_reconciliations', $3, $4, $5, $6)`,
          [
            crypto.randomUUID(),
            staffId,
            recId,
            JSON.stringify({ review_status: existing.review_status }),
            JSON.stringify({ review_status: reviewStatus, notes }),
            now,
          ],
        );
        return { reconciliation: updRes.rows[0] };
      });
    }

    default:
      return null;
  }
}
