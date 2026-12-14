/**
 * PostgreSQL Handlers — Shipments, Tracking Events & Durable Notification Outbox (13 commands)
 * Note: notif_claim_batch_tx is implemented directly in postgres-engine.mjs with FOR UPDATE SKIP LOCKED.
 */
import crypto from "node:crypto";
import { normalizeUuid, utcNowIso, withTransaction } from "./pg-utils.mjs";

const TERMINAL_SHIPMENT_STATES = new Set(["DELIVERED", "RETURNED", "CANCELLED"]);

async function loadShipmentDetailPg(db, shipmentId) {
  const shipRes = await db.query("SELECT * FROM shipments WHERE id = $1", [shipmentId]);
  if (shipRes.rowCount === 0) {
    return { error: "SHIPMENT_NOT_FOUND", statusCode: 404, message: "Shipment not found" };
  }
  const ship = shipRes.rows[0];
  const [orderRes, eventsRes] = await Promise.all([
    db.query(
      "SELECT id, public_reference, order_status, payment_status, payment_method, total_centimes, " +
        "wilaya_code_snapshot, commune_snapshot, delivery_service_type, pickup_point_snapshot, locale " +
        "FROM orders WHERE id = $1",
      [ship.order_id],
    ),
    db.query(
      "SELECT id, provider_code, provider_event_id, source, normalized_status, provider_raw_status, " +
        "event_occurred_at, received_at, location_text, note, actor_staff_id, signature_verified, discrepancy_flagged " +
        "FROM shipment_tracking_events WHERE shipment_id = $1 ORDER BY event_occurred_at ASC, received_at ASC",
      [shipmentId],
    ),
  ]);
  return {
    shipment: ship,
    order: orderRes.rows[0] || null,
    events: eventsRes.rows,
  };
}

export async function handleShippingNotif(command, payload, pool) {
  switch (command) {
    case "shipment_create_tx": {
      const orderRef = payload.orderReference;
      const idemKey = payload.idempotencyKey;
      const providerCode = payload.providerCode;
      const providerShipRef = payload.providerShipmentReference || null;
      const publicTrackRef = payload.publicTrackingReference;
      const initialStatus = payload.initialStatus || "READY_FOR_PICKUP";
      const providerRawStatus = payload.providerRawStatus || initialStatus;
      const trackingUrl = payload.trackingUrl || null;
      const staffId = payload.staffId ? normalizeUuid(payload.staffId) : null;
      const enqueueNotif = Boolean(payload.enqueueNotification);
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        // 1. Idempotency check
        const existing = await client.query("SELECT id FROM shipments WHERE idempotency_key = $1", [idemKey]);
        if (existing.rowCount > 0) {
          const detail = await loadShipmentDetailPg(client, existing.rows[0].id);
          detail.idempotentReplay = true;
          return detail;
        }

        // 2. Validate order eligibility
        const orderRes = await client.query("SELECT * FROM orders WHERE public_reference = $1 FOR UPDATE", [orderRef]);
        if (orderRes.rowCount === 0) {
          return { error: "ORDER_NOT_FOUND", statusCode: 404, message: "Order not found" };
        }
        const order = orderRes.rows[0];

        if (!["CONFIRMED", "PAID", "PROCESSING", "READY_FOR_SHIPMENT"].includes(order.order_status)) {
          return {
            error: "ORDER_NOT_ELIGIBLE_FOR_SHIPMENT",
            statusCode: 409,
            message: `Order in status '${order.order_status}' cannot create a shipment`,
          };
        }

        // 3. Prevent duplicate active shipment for the same order
        const activeShip = await client.query(
          "SELECT id FROM shipments WHERE order_id = $1 AND status NOT IN ('CANCELLED', 'CREATION_FAILED')",
          [order.id],
        );
        if (activeShip.rowCount > 0) {
          return {
            error: "ACTIVE_SHIPMENT_EXISTS",
            statusCode: 409,
            message: "An active shipment already exists for this order",
          };
        }

        const provRes = await client.query("SELECT id FROM delivery_providers WHERE code = $1", [providerCode]);
        const provId = provRes.rowCount > 0 ? provRes.rows[0].id : null;

        const isCod = order.payment_method === "COD";
        const codAmount = isCod ? order.total_centimes : null;
        const codStatus = isCod ? "PENDING_COLLECTION" : "NOT_APPLICABLE";
        const addrSnap = `${order.wilaya_code_snapshot} · ${order.commune_snapshot} — ${order.address_snapshot}`;

        const shipId = crypto.randomUUID();
        await client.query(
          `INSERT INTO shipments (
            id, order_id, provider_id, provider_code, service_type,
            public_tracking_reference, tracking_number, provider_shipment_reference,
            idempotency_key, status, provider_raw_status, fee_centimes,
            tracking_url, pickup_point_snapshot, address_snapshot,
            cod_requested_amount_centimes, cod_collection_status,
            last_event_at, created_by_staff_id, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
          [
            shipId,
            order.id,
            provId,
            providerCode,
            order.delivery_service_type,
            publicTrackRef,
            providerShipRef || publicTrackRef,
            providerShipRef,
            idemKey,
            initialStatus,
            providerRawStatus,
            order.delivery_fee_centimes,
            trackingUrl,
            order.pickup_point_snapshot || null,
            addrSnap,
            codAmount,
            codStatus,
            now,
            staffId,
            now,
            now,
          ],
        );

        await client.query(
          `INSERT INTO shipment_tracking_events (
            id, shipment_id, provider_code, provider_event_id, source,
            normalized_status, provider_raw_status, event_occurred_at, received_at,
            note, actor_staff_id, signature_verified
          ) VALUES ($1, $2, $3, $4, 'SYSTEM', $5, $6, $7, $8, $9, $10, TRUE)`,
          [
            crypto.randomUUID(),
            shipId,
            providerCode,
            `ship-init:${shipId}`,
            initialStatus,
            providerRawStatus,
            now,
            now,
            `Shipment initialized (${initialStatus})`,
            staffId,
          ],
        );

        if (enqueueNotif && !["CREATION_PENDING", "CREATION_FAILED", "UNKNOWN"].includes(initialStatus)) {
          await client.query(
            `INSERT INTO notifications (
              id, order_id, customer_id, channel, category, template_code, locale,
              recipient, status, attempts, max_attempts, idempotency_key,
              payload_vars_json, next_retry_at, created_at, updated_at
            ) VALUES ($1, $2, $3, 'EMAIL', 'TRANSACTIONAL', 'SHIPMENT_CREATED', $4, $5, 'QUEUED', 0, 3, $6, $7::jsonb, $8, $9, $10)
            ON CONFLICT (idempotency_key) DO NOTHING`,
            [
              crypto.randomUUID(),
              order.id,
              order.customer_id,
              order.locale,
              order.customer_email_snapshot || order.customer_phone_snapshot,
              `notif:shipment_created:${shipId}`,
              JSON.stringify({ orderReference: order.public_reference, trackingReference: publicTrackRef }),
              now,
              now,
              now,
            ],
          );
        }

        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at) VALUES ($1, $2, 'SHIPMENT_CREATED', 'shipments', $3, $4::jsonb, $5)",
          [
            crypto.randomUUID(),
            staffId,
            shipId,
            JSON.stringify({ orderReference: orderRef, status: initialStatus, providerCode }),
            now,
          ],
        );

        const detail = await loadShipmentDetailPg(client, shipId);
        detail.idempotentReplay = false;
        return detail;
      });
    }

    case "shipment_record_event_tx": {
      const providerCode = payload.providerCode;
      const providerEventId = payload.providerEventId;
      const shipmentIdHint = payload.shipmentId ? normalizeUuid(payload.shipmentId) : null;
      const providerShipRef = payload.providerShipmentReference || null;
      const source = payload.source;
      const normalizedStatus = payload.normalizedStatus;
      const providerRawStatus = payload.providerRawStatus || normalizedStatus;
      const eventOccurredAt = payload.eventOccurredAt || utcNowIso();
      const locationText = payload.locationText || null;
      const note = payload.note || "";
      const actorStaffId = payload.actorStaffId ? normalizeUuid(payload.actorStaffId) : null;
      const discrepancyFlagged = Boolean(payload.discrepancyFlagged);
      const redactedPayload = payload.redactedPayload || {};
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        // 1. Duplicate event check
        const dup = await client.query(
          "SELECT shipment_id FROM shipment_tracking_events WHERE provider_code = $1 AND provider_event_id = $2",
          [providerCode, providerEventId],
        );
        if (dup.rowCount > 0) {
          const detail = await loadShipmentDetailPg(client, dup.rows[0].shipment_id);
          detail.duplicate = true;
          return detail;
        }

        // 2. Locate shipment with lock
        let shipRes = { rowCount: 0, rows: [] };
        if (shipmentIdHint) {
          shipRes = await client.query("SELECT * FROM shipments WHERE id = $1 FOR UPDATE", [shipmentIdHint]);
        } else if (providerShipRef) {
          shipRes = await client.query(
            "SELECT * FROM shipments WHERE provider_code = $1 AND provider_shipment_reference = $2 FOR UPDATE",
            [providerCode, providerShipRef],
          );
        }
        if (shipRes.rowCount === 0) {
          return { error: "SHIPMENT_NOT_FOUND", statusCode: 404, message: "Shipment not found" };
        }
        const ship = shipRes.rows[0];

        // 3. Record immutable tracking event
        await client.query(
          `INSERT INTO shipment_tracking_events (
            id, shipment_id, provider_code, provider_event_id, source,
            normalized_status, provider_raw_status, event_occurred_at, received_at,
            location_text, note, actor_staff_id, signature_verified, discrepancy_flagged, payload_redacted_json
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, TRUE, $13, $14::jsonb)`,
          [
            crypto.randomUUID(),
            ship.id,
            providerCode,
            providerEventId,
            source,
            normalizedStatus,
            providerRawStatus,
            eventOccurredAt,
            now,
            locationText,
            note,
            actorStaffId,
            discrepancyFlagged,
            JSON.stringify(redactedPayload),
          ],
        );

        const prevStatus = ship.status;
        const lastEventAt = ship.last_event_at ? new Date(ship.last_event_at).toISOString() : null;
        const occurredIso = new Date(eventOccurredAt).toISOString();
        let outOfOrderIgnored = false;

        // 4. Chronological & terminal state guard
        if (discrepancyFlagged) {
          await client.query("UPDATE shipments SET status = 'UNKNOWN', updated_at = $1 WHERE id = $2", [now, ship.id]);
        } else if (TERMINAL_SHIPMENT_STATES.has(prevStatus) && normalizedStatus !== prevStatus && source !== "MANUAL") {
          outOfOrderIgnored = true;
        } else if (lastEventAt && occurredIso < lastEventAt && source !== "MANUAL") {
          outOfOrderIgnored = true;
        } else {
          await client.query(
            "UPDATE shipments SET status = $1, provider_raw_status = $2, last_event_at = $3, updated_at = $4 WHERE id = $5",
            [normalizedStatus, providerRawStatus, eventOccurredAt, now, ship.id],
          );
        }

        if (source === "MANUAL" || discrepancyFlagged) {
          await client.query(
            "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, before_json, after_json, created_at) VALUES ($1, $2, $3, 'shipments', $4, $5::jsonb, $6::jsonb, $7)",
            [
              crypto.randomUUID(),
              actorStaffId,
              discrepancyFlagged ? "SHIPMENT_DISCREPANCY_FLAGGED" : "SHIPMENT_MANUAL_EVENT",
              ship.id,
              JSON.stringify({ status: prevStatus }),
              JSON.stringify({ status: discrepancyFlagged ? "UNKNOWN" : normalizedStatus, note }),
              now,
            ],
          );
        }

        const detail = await loadShipmentDetailPg(client, ship.id);
        detail.duplicate = false;
        detail.outOfOrderIgnored = outOfOrderIgnored;
        detail.discrepancyFlagged = discrepancyFlagged;
        return detail;
      });
    }

    case "shipment_update_cod_collection_tx": {
      const shipId = normalizeUuid(payload.shipmentId);
      const newCodStatus = payload.codCollectionStatus;
      const reason = String(payload.reason || "").trim();
      const staffId = normalizeUuid(payload.staffId);
      const now = utcNowIso();

      if (reason.length < 3) {
        return { error: "REASON_REQUIRED", statusCode: 400, message: "Audit reason required" };
      }
      if (!["PENDING_COLLECTION", "COLLECTED_BY_COURIER", "REMITTED_TO_MERCHANT", "DISCREPANCY"].includes(newCodStatus)) {
        return { error: "INVALID_COD_STATUS", statusCode: 400, message: "Invalid COD collection status" };
      }

      return withTransaction(pool, async (client) => {
        const shipRes = await client.query("SELECT * FROM shipments WHERE id = $1 FOR UPDATE", [shipId]);
        if (shipRes.rowCount === 0) {
          return { error: "SHIPMENT_NOT_FOUND", statusCode: 404, message: "Shipment not found" };
        }
        const prev = shipRes.rows[0].cod_collection_status;
        await client.query("UPDATE shipments SET cod_collection_status = $1, updated_at = $2 WHERE id = $3", [
          newCodStatus,
          now,
          shipId,
        ]);
        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, before_json, after_json, created_at) VALUES ($1, $2, 'COD_COLLECTION_UPDATED', 'shipments', $3, $4::jsonb, $5::jsonb, $6)",
          [
            crypto.randomUUID(),
            staffId,
            shipId,
            JSON.stringify({ cod_collection_status: prev }),
            JSON.stringify({ cod_collection_status: newCodStatus, reason }),
            now,
          ],
        );
        return loadShipmentDetailPg(client, shipId);
      });
    }

    case "shipment_tracking_view": {
      const ref = payload.publicReference;
      const customerId = payload.customerId ? normalizeUuid(payload.customerId) : null;
      const guestTokenHash = payload.guestAccessTokenHash || null;

      const orderRes = await pool.query("SELECT * FROM orders WHERE public_reference = $1", [ref]);
      if (orderRes.rowCount === 0) {
        return { error: "ORDER_NOT_FOUND", statusCode: 404, message: "Order not found" };
      }
      const order = orderRes.rows[0];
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

      const shipRes = await pool.query(
        "SELECT * FROM shipments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1",
        [order.id],
      );
      if (shipRes.rowCount === 0) {
        return {
          orderReference: order.public_reference,
          orderStatus: order.order_status,
          deliveryServiceType: order.delivery_service_type,
          destinationSummary: `${order.wilaya_code_snapshot} · ${order.commune_snapshot}`,
          pickupPoint: order.pickup_point_snapshot || null,
          shipment: null,
          events: [],
        };
      }
      const ship = shipRes.rows[0];
      const evRes = await pool.query(
        "SELECT normalized_status, event_occurred_at, location_text, note, source FROM shipment_tracking_events WHERE shipment_id = $1 ORDER BY event_occurred_at ASC",
        [ship.id],
      );
      return {
        orderReference: order.public_reference,
        orderStatus: order.order_status,
        deliveryServiceType: order.delivery_service_type,
        destinationSummary: `${order.wilaya_code_snapshot} · ${order.commune_snapshot}`,
        pickupPoint: ship.pickup_point_snapshot,
        shipment: {
          publicTrackingReference: ship.public_tracking_reference,
          status: ship.status,
          trackingUrl: ship.tracking_url,
          lastEventAt: ship.last_event_at,
          updatedAt: ship.updated_at,
        },
        events: evRes.rows,
      };
    }

    case "shipment_list_admin": {
      const clauses = [];
      const params = [];
      let idx = 1;
      if (payload.status) {
        clauses.push(`s.status = $${idx++}`);
        params.push(payload.status);
      }
      if (payload.provider) {
        clauses.push(`s.provider_code = $${idx++}`);
        params.push(payload.provider);
      }
      if (payload.q) {
        const q = `%${payload.q}%`;
        clauses.push(
          `(o.public_reference ILIKE $${idx} OR s.public_tracking_reference ILIKE $${idx} OR s.provider_shipment_reference ILIKE $${idx})`,
        );
        params.push(q);
        idx++;
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
      const res = await pool.query(
        `SELECT s.*, o.public_reference AS order_reference, o.order_status, o.payment_status ` +
          `FROM shipments s JOIN orders o ON o.id = s.order_id ${whereSql} ORDER BY s.created_at DESC`,
        params,
      );
      return { shipments: res.rows };
    }

    case "shipment_get_admin": {
      return loadShipmentDetailPg(pool, normalizeUuid(payload.shipmentId));
    }

    // --- Durable Transactional Notification Outbox ---

    case "notif_enqueue_tx": {
      const category = payload.category || "TRANSACTIONAL";
      if (category !== "TRANSACTIONAL") {
        return {
          error: "PROMOTIONAL_BLOCKED_PHASE6",
          statusCode: 400,
          message: "Promotional notifications are disabled in Phase 6",
        };
      }
      const channel = payload.channel;
      const templateCode = payload.templateCode;
      const locale = payload.locale;
      const recipient = payload.recipient;
      const idemKey = payload.idempotencyKey;
      const orderId = payload.orderId ? normalizeUuid(payload.orderId) : null;
      const customerId = payload.customerId ? normalizeUuid(payload.customerId) : null;
      const varsJson = JSON.stringify(payload.variables || {});
      const maxAttempts = Number(payload.maxAttempts || 3);
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        const dup = await client.query("SELECT * FROM notifications WHERE idempotency_key = $1", [idemKey]);
        if (dup.rowCount > 0) {
          return { notification: dup.rows[0], duplicate: true };
        }

        let status = "QUEUED";
        if (customerId) {
          const prefRes = await client.query(
            "SELECT * FROM customer_notification_preferences WHERE customer_id = $1",
            [customerId],
          );
          if (prefRes.rowCount > 0) {
            const pref = prefRes.rows[0];
            const colMap = {
              WHATSAPP: "allow_whatsapp_transactional",
              EMAIL: "allow_email_transactional",
              SMS: "allow_sms_transactional",
            };
            if (pref[colMap[channel]] === false) {
              status = "SKIPPED_NO_CONSENT";
            }
          }
        }

        const notifId = crypto.randomUUID();
        const ins = await client.query(
          `INSERT INTO notifications (
            id, order_id, customer_id, channel, category, template_code, locale,
            recipient, status, attempts, max_attempts, idempotency_key, payload_vars_json,
            next_retry_at, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, 'TRANSACTIONAL', $5, $6, $7, $8, 0, $9, $10, $11::jsonb, $12, $13, $14)
          RETURNING *`,
          [
            notifId,
            orderId,
            customerId,
            channel,
            templateCode,
            locale,
            recipient,
            status,
            maxAttempts,
            idemKey,
            varsJson,
            now,
            now,
            now,
          ],
        );
        return { notification: ins.rows[0], duplicate: false };
      });
    }

    case "notif_recover_stuck_tx": {
      const now = utcNowIso();
      return withTransaction(pool, async (client) => {
        const res = await client.query(
          "UPDATE notifications SET status = 'QUEUED', next_retry_at = $1, updated_at = $2 WHERE status IN ('SENDING', 'PROCESSING')",
          [now, now],
        );
        return { recoveredCount: res.rowCount };
      });
    }

    case "notif_complete_attempt_tx": {
      const notifId = normalizeUuid(payload.notificationId);
      const providerCode = payload.providerCode;
      const outcome = payload.outcome;
      const providerMsgRef = payload.providerMessageRef || null;
      const errorSanitized = payload.errorSanitized || null;
      const retryDelaySec = Number(payload.retryDelaySeconds || 30);
      const now = utcNowIso();
      const nextRetryAt = new Date(Date.now() + retryDelaySec * 1000).toISOString();

      return withTransaction(pool, async (client) => {
        const rowRes = await client.query("SELECT * FROM notifications WHERE id = $1 FOR UPDATE", [notifId]);
        if (rowRes.rowCount === 0) {
          return { error: "NOTIFICATION_NOT_FOUND", statusCode: 404, message: "Notification not found" };
        }
        const row = rowRes.rows[0];
        const nextAttempt = Number(row.attempts || 0) + 1;
        const isPerm = outcome === "PERMANENT_FAILURE" || outcome === "PROVIDER_DISABLED";

        await client.query(
          `INSERT INTO notification_attempts (
            id, notification_id, attempt_number, provider_code, outcome,
            provider_message_ref, error_sanitized, is_permanent_failure, attempted_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [crypto.randomUUID(), notifId, nextAttempt, providerCode, outcome, providerMsgRef, errorSanitized, isPerm, now],
        );

        if (outcome === "ACCEPTED_BY_PROVIDER") {
          await client.query(
            "UPDATE notifications SET status = 'ACCEPTED_BY_PROVIDER', attempts = $1, provider_code = $2, provider_message_ref = $3, accepted_at = $4, last_error = NULL, updated_at = $5 WHERE id = $6",
            [nextAttempt, providerCode, providerMsgRef, now, now, notifId],
          );
        } else if (outcome === "TEMPORARY_FAILURE" && nextAttempt < Number(row.max_attempts)) {
          await client.query(
            "UPDATE notifications SET status = 'QUEUED', attempts = $1, provider_code = $2, last_error = $3, next_retry_at = $4, updated_at = $5 WHERE id = $6",
            [nextAttempt, providerCode, errorSanitized, nextRetryAt, now, notifId],
          );
        } else if (outcome === "PROVIDER_DISABLED") {
          await client.query(
            "UPDATE notifications SET status = 'REQUIRES_REVIEW', attempts = $1, provider_code = $2, last_error = $3, updated_at = $4 WHERE id = $5",
            [nextAttempt, providerCode, errorSanitized, now, notifId],
          );
        } else {
          await client.query(
            "UPDATE notifications SET status = 'FAILED', attempts = $1, provider_code = $2, last_error = $3, updated_at = $4 WHERE id = $5",
            [nextAttempt, providerCode, errorSanitized, now, notifId],
          );
        }

        const [updRes, attRes] = await Promise.all([
          client.query("SELECT * FROM notifications WHERE id = $1", [notifId]),
          client.query("SELECT * FROM notification_attempts WHERE notification_id = $1 ORDER BY attempt_number ASC", [notifId]),
        ]);
        return { notification: updRes.rows[0], attempts: attRes.rows };
      });
    }

    case "notif_record_receipt_tx": {
      const providerMsgRef = payload.providerMessageRef;
      const now = utcNowIso();
      return withTransaction(pool, async (client) => {
        const res = await client.query("SELECT * FROM notifications WHERE provider_message_ref = $1 FOR UPDATE", [
          providerMsgRef,
        ]);
        if (res.rowCount === 0) {
          return {
            error: "NOTIFICATION_NOT_FOUND",
            statusCode: 404,
            message: "Notification not found for message ref",
          };
        }
        const upd = await client.query(
          "UPDATE notifications SET status = 'DELIVERED', delivered_at = $1, updated_at = $2 WHERE id = $3 RETURNING *",
          [now, now, res.rows[0].id],
        );
        return { notification: upd.rows[0] };
      });
    }

    case "notif_manual_retry_tx": {
      const notifId = normalizeUuid(payload.notificationId);
      const staffId = normalizeUuid(payload.staffId);
      const now = utcNowIso();
      return withTransaction(pool, async (client) => {
        const res = await client.query("SELECT * FROM notifications WHERE id = $1 FOR UPDATE", [notifId]);
        if (res.rowCount === 0) {
          return { error: "NOTIFICATION_NOT_FOUND", statusCode: 404, message: "Notification not found" };
        }
        const prevStatus = res.rows[0].status;
        const upd = await client.query(
          "UPDATE notifications SET status = 'QUEUED', next_retry_at = $1, max_attempts = max_attempts + 1, updated_at = $2 WHERE id = $3 RETURNING *",
          [now, now, notifId],
        );
        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at) VALUES ($1, $2, 'NOTIFICATION_MANUAL_RETRY', 'notifications', $3, $4::jsonb, $5)",
          [crypto.randomUUID(), staffId, notifId, JSON.stringify({ prevStatus }), now],
        );
        return { notification: upd.rows[0] };
      });
    }

    case "notif_set_pref_tx": {
      const cid = normalizeUuid(payload.customerId);
      const allowWhatsapp = payload.allowWhatsappTransactional !== undefined ? Boolean(payload.allowWhatsappTransactional) : true;
      const allowEmail = payload.allowEmailTransactional !== undefined ? Boolean(payload.allowEmailTransactional) : true;
      const allowSms = payload.allowSmsTransactional !== undefined ? Boolean(payload.allowSmsTransactional) : true;
      const now = utcNowIso();
      return withTransaction(pool, async (client) => {
        const res = await client.query(
          `INSERT INTO customer_notification_preferences (
            customer_id, allow_whatsapp_transactional, allow_email_transactional, allow_sms_transactional, marketing_opt_in, updated_at
          ) VALUES ($1, $2, $3, $4, FALSE, $5)
          ON CONFLICT (customer_id) DO UPDATE SET
            allow_whatsapp_transactional = EXCLUDED.allow_whatsapp_transactional,
            allow_email_transactional = EXCLUDED.allow_email_transactional,
            allow_sms_transactional = EXCLUDED.allow_sms_transactional,
            updated_at = EXCLUDED.updated_at
          RETURNING *`,
          [cid, allowWhatsapp, allowEmail, allowSms, now],
        );
        return { preferences: res.rows[0] };
      });
    }

    case "notif_list_admin": {
      const status = payload.status;
      if (status) {
        const res = await pool.query("SELECT * FROM notifications WHERE status = $1 ORDER BY created_at DESC", [status]);
        return { notifications: res.rows };
      }
      const res = await pool.query("SELECT * FROM notifications ORDER BY created_at DESC");
      return { notifications: res.rows };
    }

    default:
      return undefined;
  }
}
