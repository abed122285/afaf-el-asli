/**
 * PostgreSQL Handlers — Atomic COD Orders, Stock Reservation & Cancellation
 */
import crypto from "node:crypto";
import { isUuid, normalizeUuid, utcNowIso, withTransaction } from "./pg-utils.mjs";
import { lookupDeliveryQuotesPg } from "./pg-core-catalog-geo.mjs";

export async function loadFullOrderPg(db, orderId, includeAdminFields = false) {
  const oRes = await db.query("SELECT * FROM orders WHERE id = $1", [orderId]);
  if (oRes.rowCount === 0) return null;
  const order = { ...oRes.rows[0] };
  delete order.guest_access_token_hash;

  const [itemsRes, histRes] = await Promise.all([
    db.query("SELECT * FROM order_items WHERE order_id = $1", [orderId]),
    db.query(
      "SELECT id, from_status, to_status, actor_type, actor_id, note, created_at FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC",
      [orderId],
    ),
  ]);

  const result = {
    order,
    items: itemsRes.rows,
    statusHistory: histRes.rows,
  };

  if (includeAdminFields) {
    const [resvRes, attRes] = await Promise.all([
      db.query(
        "SELECT id, variant_id, quantity, status, expires_at, created_at FROM stock_reservations WHERE order_id = $1",
        [orderId],
      ),
      db.query(
        "SELECT id, staff_user_id, channel, outcome, notes, attempted_at FROM order_confirmation_attempts WHERE order_id = $1 ORDER BY attempted_at DESC",
        [orderId],
      ),
    ]);
    result.reservations = resvRes.rows;
    result.confirmationAttempts = attRes.rows;
  }
  return result;
}

async function findOrderByIdOrRef(db, refOrId) {
  if (isUuid(refOrId)) {
    const res = await db.query("SELECT id, public_reference, order_status, payment_status FROM orders WHERE id = $1 OR public_reference = $2", [
      refOrId,
      refOrId,
    ]);
    return res.rows[0] || null;
  }
  const res = await db.query("SELECT id, public_reference, order_status, payment_status FROM orders WHERE public_reference = $1", [
    refOrId,
  ]);
  return res.rows[0] || null;
}

export async function handleOrders(command, payload, pool) {
  switch (command) {
    case "order_create_cod_tx": {
      const idemKey = payload.idempotencyKey;
      const locale = payload.locale;
      const customerId = payload.customerId ? normalizeUuid(payload.customerId) : null;
      const cartItems = Array.isArray(payload.cartItems) ? payload.cartItems : [];
      const expectedPrices = payload.expectedUnitPrices || {};
      const addr = payload.address;
      const serviceType = payload.deliveryServiceType;
      const providerCode = payload.deliveryProviderCode || null;
      const publicRef = payload.publicReference;
      const guestTokenHash = payload.guestAccessTokenHash || null;
      const cgvVersion = payload.cgvVersion;
      const privacyVersion = payload.privacyVersion;
      const now = utcNowIso();

      if (!cartItems.length) {
        return { error: "EMPTY_CART", statusCode: 400, message: "Cannot create order from an empty cart" };
      }

      return withTransaction(pool, async (client) => {
        // 1. Idempotency check
        const exOrder = await client.query("SELECT id FROM orders WHERE idempotency_key = $1", [idemKey]);
        if (exOrder.rowCount > 0) {
          const loaded = await loadFullOrderPg(client, exOrder.rows[0].id, false);
          loaded.idempotentReplay = true;
          return loaded;
        }

        // 2. Validate Wilaya -> Commune
        const commRes = await client.query(
          "SELECT code, wilaya_code, name_ar, name_fr FROM algeria_communes WHERE code = $1 AND wilaya_code = $2",
          [addr.communeCode, addr.wilayaCode],
        );
        if (commRes.rowCount === 0) {
          return { error: "INVALID_WILAYA_COMMUNE", statusCode: 400, message: "Invalid or mismatched Wilaya/Commune" };
        }
        const commune = commRes.rows[0];

        // 3. Server-verified delivery quote
        const quotes = await lookupDeliveryQuotesPg(client, addr.wilayaCode, addr.communeCode);
        const matchedQuote = quotes.find(
          (q) => q.serviceType === serviceType && (!providerCode || q.providerCode === providerCode),
        );
        if (!matchedQuote) {
          return {
            error: "DELIVERY_UNAVAILABLE",
            statusCode: 409,
            message: "Selected delivery method or location is not covered by any verified active provider",
          };
        }

        // 4. Deterministic lock ordering by variantId to prevent deadlocks
        const sortedItems = [...cartItems].sort((a, b) => String(a.variantId).localeCompare(String(b.variantId)));
        const preparedItems = [];
        let subtotalCentimes = 0;

        for (const item of sortedItems) {
          const rawVid = item.variantId;
          const vid = normalizeUuid(rawVid);
          const qty = Number.parseInt(item.quantity, 10);
          if (!Number.isFinite(qty) || qty <= 0) {
            return { error: "INVALID_QUANTITY", statusCode: 400, message: "Quantity must be positive" };
          }

          const rowRes = await client.query(
            `SELECT v.id AS variant_id, v.product_id, v.sku, v.color_name_ar, v.color_name_fr,
                    v.abaya_size, v.attributes_json, v.price_override_centimes, v.is_active AS variant_active,
                    p.status AS product_status, p.base_price_centimes,
                    tar.name AS name_ar, tfr.name AS name_fr,
                    inv.on_hand, inv.reserved
             FROM product_variants v
             JOIN products p ON p.id = v.product_id
             JOIN variant_inventory inv ON inv.variant_id = v.id
             LEFT JOIN product_translations tar ON tar.product_id = p.id AND tar.locale = 'ar'
             LEFT JOIN product_translations tfr ON tfr.product_id = p.id AND tfr.locale = 'fr'
             WHERE v.id = $1
             FOR UPDATE OF inv`,
            [vid],
          );

          const row = rowRes.rows[0];
          if (!row || row.product_status !== "PUBLISHED" || !row.variant_active) {
            return { error: "VARIANT_UNAVAILABLE", statusCode: 409, message: `Variant '${rawVid}' is unavailable` };
          }

          const authUnitPrice = Number(
            row.price_override_centimes !== null && row.price_override_centimes !== undefined
              ? row.price_override_centimes
              : row.base_price_centimes,
          );
          if (Object.prototype.hasOwnProperty.call(expectedPrices, rawVid) && Number(expectedPrices[rawVid]) !== authUnitPrice) {
            return {
              error: "PRICE_CHANGED",
              statusCode: 409,
              message: "Product price changed during checkout; customer must review updated total",
              variantId: rawVid,
              previousUnitPriceCentimes: Number(expectedPrices[rawVid]),
              currentUnitPriceCentimes: authUnitPrice,
            };
          }

          const beforeOnHand = Number(row.on_hand);
          const beforeReserved = Number(row.reserved);
          const updRes = await client.query(
            `UPDATE variant_inventory
             SET reserved = reserved + $1, updated_at = $2
             WHERE variant_id = $3 AND (on_hand - reserved) >= $1`,
            [qty, now, vid],
          );
          if (updRes.rowCount !== 1) {
            return {
              error: "INSUFFICIENT_STOCK",
              statusCode: 409,
              message: `Insufficient available stock for SKU ${row.sku}`,
              sku: row.sku,
            };
          }

          const lineTotal = authUnitPrice * qty;
          subtotalCentimes += lineTotal;
          const rawAttr =
            typeof row.attributes_json === "string"
              ? row.attributes_json
              : JSON.stringify(row.attributes_json || {});
          const sizeOrAttr =
            row.abaya_size !== null && row.abaya_size !== undefined
              ? String(row.abaya_size)
              : rawAttr.slice(0, 120);

          preparedItems.push({
            product_id: row.product_id,
            variant_id: vid,
            sku: row.sku,
            name_ar: row.name_ar || row.sku,
            name_fr: row.name_fr || row.sku,
            color: locale === "ar" ? row.color_name_ar : row.color_name_fr,
            size_or_attr: sizeOrAttr,
            unit_price: authUnitPrice,
            qty,
            line_total: lineTotal,
            before_on_hand: beforeOnHand,
            before_reserved: beforeReserved,
            after_reserved: beforeReserved + qty,
          });
        }

        const deliveryFee = Number(matchedQuote.feeCentimes);
        const totalCentimes = subtotalCentimes + deliveryFee;
        const orderId = crypto.randomUUID();

        // 5. Insert immutable order + snapshots
        await client.query(
          `INSERT INTO orders (
             id, public_reference, idempotency_key, customer_id, is_guest, guest_access_token_hash,
             locale, currency_code, payment_method, order_status, payment_status,
             subtotal_centimes, delivery_fee_centimes, total_centimes,
             customer_name_snapshot, customer_phone_snapshot, customer_email_snapshot,
             wilaya_code_snapshot, commune_code_snapshot, commune_snapshot, address_snapshot,
             postal_code_snapshot, neighborhood_snapshot, delivery_notes_snapshot,
             delivery_service_type, delivery_provider_code_snapshot, delivery_provider_name_snapshot,
             pickup_point_snapshot, delivery_config_version_snapshot,
             cgv_accepted_version, cgv_accepted_at, privacy_accepted_version, privacy_accepted_at,
             created_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6,
             $7, 'DZD', 'COD', 'PENDING_CONFIRMATION', 'UNPAID',
             $8, $9, $10,
             $11, $12, $13,
             $14, $15, $16, $17,
             $18, $19, $20,
             $21, $22, $23,
             $24, $25,
             $26, $27, $28, $29,
             $30, $31
           )`,
          [
            orderId,
            publicRef,
            idemKey,
            customerId,
            !customerId,
            !customerId ? guestTokenHash : null,
            locale,
            subtotalCentimes,
            deliveryFee,
            totalCentimes,
            addr.recipientName,
            addr.phoneE164,
            addr.email || null,
            addr.wilayaCode,
            addr.communeCode,
            locale === "ar" ? commune.name_ar : commune.name_fr,
            addr.streetLine,
            addr.postalCode || null,
            addr.neighborhoodLandmark || null,
            addr.deliveryNotes || null,
            serviceType,
            matchedQuote.providerCode,
            matchedQuote.providerName,
            matchedQuote.pickupPoint,
            matchedQuote.configVersion,
            cgvVersion,
            now,
            privacyVersion,
            now,
            now,
            now,
          ],
        );

        // 6. Order items, reservations, inventory movements
        for (const pi of preparedItems) {
          await client.query(
            `INSERT INTO order_items (
               id, order_id, product_id, variant_id, sku_snapshot,
               product_name_ar_snapshot, product_name_fr_snapshot,
               color_snapshot, size_or_attr_snapshot,
               unit_price_centimes, quantity, line_total_centimes
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [
              crypto.randomUUID(),
              orderId,
              pi.product_id,
              pi.variant_id,
              pi.sku,
              pi.name_ar,
              pi.name_fr,
              pi.color,
              pi.size_or_attr,
              pi.unit_price,
              pi.qty,
              pi.line_total,
            ],
          );

          await client.query(
            `INSERT INTO stock_reservations (id, variant_id, order_id, quantity, status, expires_at, idempotency_key, created_at)
             VALUES ($1, $2, $3, $4, 'ACTIVE', 'infinity'::timestamptz, $5, $6)`,
            [crypto.randomUUID(), pi.variant_id, orderId, pi.qty, `ord-res:${orderId}:${pi.variant_id}`, now],
          );

          await client.query(
            `INSERT INTO inventory_movements (
               id, variant_id, movement_type, quantity_delta,
               before_on_hand, after_on_hand, before_reserved, after_reserved,
               reason, order_id, idempotency_key, created_at
             ) VALUES ($1, $2, 'RESERVE', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              crypto.randomUUID(),
              pi.variant_id,
              -pi.qty,
              pi.before_on_hand,
              pi.before_on_hand,
              pi.before_reserved,
              pi.after_reserved,
              `COD order ${publicRef} reservation`,
              orderId,
              `ord-mov:${orderId}:${pi.variant_id}`,
              now,
            ],
          );
        }

        // 7. Status history, consent records, audit log
        await client.query(
          `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_type, actor_id, note, created_at)
           VALUES ($1, $2, NULL, 'PENDING_CONFIRMATION', $3, $4, 'COD order created; awaiting manual confirmation', $5)`,
          [crypto.randomUUID(), orderId, customerId ? "CUSTOMER" : "SYSTEM", customerId, now],
        );

        for (const [ctype, ver] of [
          ["CGV", cgvVersion],
          ["PRIVACY", privacyVersion],
        ]) {
          await client.query(
            `INSERT INTO consent_records (id, customer_id, order_id, consent_type, policy_version, granted, recorded_at)
             VALUES ($1, $2, $3, $4, $5, TRUE, $6)`,
            [crypto.randomUUID(), customerId, orderId, ctype, ver, now],
          );
        }

        await client.query(
          `INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at)
           VALUES ($1, NULL, 'ORDER_CREATED_COD', 'orders', $2, $3, $4)`,
          [crypto.randomUUID(), orderId, JSON.stringify({ publicReference: publicRef, totalCentimes }), now],
        );

        const loaded = await loadFullOrderPg(client, orderId, false);
        loaded.idempotentReplay = false;
        return loaded;
      });
    }

    case "order_get_guest": {
      const res = await pool.query(
        "SELECT id FROM orders WHERE public_reference = $1 AND guest_access_token_hash = $2",
        [payload.publicReference, payload.guestAccessTokenHash],
      );
      if (res.rowCount === 0) {
        return { error: "ORDER_NOT_FOUND", statusCode: 404, message: "Order not found or invalid access token" };
      }
      return loadFullOrderPg(pool, res.rows[0].id, false);
    }

    case "order_list_customer": {
      const cid = normalizeUuid(payload.customerId);
      const res = await pool.query(
        `SELECT id, public_reference, order_status, payment_status, payment_method, subtotal_centimes,
                delivery_fee_centimes, total_centimes, delivery_service_type, created_at
         FROM orders WHERE customer_id = $1 ORDER BY created_at DESC`,
        [cid],
      );
      return { orders: res.rows };
    }

    case "order_get_customer": {
      const cid = normalizeUuid(payload.customerId);
      const res = await pool.query("SELECT id, customer_id FROM orders WHERE public_reference = $1", [payload.publicReference]);
      if (res.rowCount === 0) {
        return { error: "ORDER_NOT_FOUND", statusCode: 404, message: "Order not found" };
      }
      if (res.rows[0].customer_id !== cid) {
        return { error: "FORBIDDEN", statusCode: 403, message: "Order does not belong to this customer" };
      }
      return loadFullOrderPg(pool, res.rows[0].id, false);
    }

    case "order_list_admin": {
      const clauses = [];
      const params = [];
      if (payload.status) {
        params.push(payload.status);
        clauses.push(`order_status = $${params.length}`);
      }
      if (payload.q) {
        params.push(`%${payload.q}%`);
        const idx = params.length;
        clauses.push(`(public_reference ILIKE $${idx} OR customer_name_snapshot ILIKE $${idx} OR customer_phone_snapshot ILIKE $${idx})`);
      }
      if (payload.dateFrom) {
        params.push(payload.dateFrom);
        clauses.push(`created_at >= $${params.length}`);
      }
      if (payload.dateTo) {
        params.push(payload.dateTo);
        clauses.push(`created_at <= $${params.length}`);
      }
      const whereSql = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
      const res = await pool.query(
        `SELECT id, public_reference, order_status, payment_status, payment_method, total_centimes,
                customer_name_snapshot, customer_phone_snapshot, wilaya_code_snapshot, delivery_service_type,
                cod_confirmation_attempts, created_at
         FROM orders ${whereSql} ORDER BY created_at DESC`,
        params,
      );
      return { orders: res.rows };
    }

    case "order_get_admin": {
      const found = await findOrderByIdOrRef(pool, payload.orderIdOrRef);
      if (!found) {
        return { error: "ORDER_NOT_FOUND", statusCode: 404, message: "Order not found" };
      }
      return loadFullOrderPg(pool, found.id, true);
    }

    case "order_record_attempt": {
      const staffId = normalizeUuid(payload.staffId);
      const { orderIdOrRef, channel, outcome, notes = "" } = payload;
      const now = utcNowIso();
      return withTransaction(pool, async (client) => {
        const row = await findOrderByIdOrRef(client, orderIdOrRef);
        if (!row) {
          return { error: "ORDER_NOT_FOUND", statusCode: 404, message: "Order not found" };
        }
        if (row.order_status !== "PENDING_CONFIRMATION") {
          return { error: "INVALID_STATE", statusCode: 409, message: "Order is not awaiting COD confirmation" };
        }
        await client.query(
          `INSERT INTO order_confirmation_attempts (id, order_id, staff_user_id, channel, outcome, notes, attempted_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [crypto.randomUUID(), row.id, staffId, channel, outcome, notes, now],
        );
        await client.query(
          "UPDATE orders SET cod_confirmation_attempts = cod_confirmation_attempts + 1, updated_at = $1 WHERE id = $2",
          [now, row.id],
        );
        await client.query(
          `INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at)
           VALUES ($1, $2, 'COD_CONFIRMATION_ATTEMPT', 'orders', $3, $4, $5)`,
          [crypto.randomUUID(), staffId, row.id, JSON.stringify({ channel, outcome }), now],
        );
        return loadFullOrderPg(client, row.id, true);
      });
    }

    case "order_confirm_cod_tx": {
      const staffId = normalizeUuid(payload.staffId);
      const channel = payload.channel || "PHONE";
      const notes = payload.notes || "Confirmed manually with customer";
      const now = utcNowIso();
      return withTransaction(pool, async (client) => {
        const row = await findOrderByIdOrRef(client, payload.orderIdOrRef);
        if (!row) {
          return { error: "ORDER_NOT_FOUND", statusCode: 404, message: "Order not found" };
        }
        if (row.order_status !== "PENDING_CONFIRMATION") {
          return {
            error: "INVALID_TRANSITION",
            statusCode: 409,
            message: `Cannot confirm order in status '${row.order_status}'`,
          };
        }
        await client.query(
          `UPDATE orders
           SET order_status = 'CONFIRMED', confirmed_by_staff_id = $1, confirmed_at = $2,
               cod_confirmation_attempts = cod_confirmation_attempts + 1, updated_at = $3
           WHERE id = $4`,
          [staffId, now, now, row.id],
        );
        await client.query(
          `INSERT INTO order_confirmation_attempts (id, order_id, staff_user_id, channel, outcome, notes, attempted_at)
           VALUES ($1, $2, $3, $4, 'CONFIRMED', $5, $6)`,
          [crypto.randomUUID(), row.id, staffId, channel, notes, now],
        );
        await client.query(
          `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_type, actor_id, note, created_at)
           VALUES ($1, $2, 'PENDING_CONFIRMATION', 'CONFIRMED', 'STAFF', $3, $4, $5)`,
          [crypto.randomUUID(), row.id, staffId, notes, now],
        );
        await client.query(
          `INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, before_json, after_json, created_at)
           VALUES ($1, $2, 'ORDER_COD_CONFIRMED', 'orders', $3, $4, $5, $6)`,
          [
            crypto.randomUUID(),
            staffId,
            row.id,
            JSON.stringify({ order_status: "PENDING_CONFIRMATION" }),
            JSON.stringify({ order_status: "CONFIRMED", payment_status: "UNPAID" }),
            now,
          ],
        );
        return loadFullOrderPg(client, row.id, true);
      });
    }

    case "order_cancel_cod_tx": {
      const staffId = normalizeUuid(payload.staffId);
      const reason = String(payload.reason || "").trim();
      if (reason.length < 3) {
        return { error: "REASON_REQUIRED", statusCode: 400, message: "Cancellation reason is required" };
      }
      const now = utcNowIso();
      return withTransaction(pool, async (client) => {
        const row = await findOrderByIdOrRef(client, payload.orderIdOrRef);
        if (!row) {
          return { error: "ORDER_NOT_FOUND", statusCode: 404, message: "Order not found" };
        }
        if (row.order_status === "CANCELLED") {
          const loaded = await loadFullOrderPg(client, row.id, true);
          loaded.alreadyCancelled = true;
          return loaded;
        }
        if (!["PENDING_CONFIRMATION", "CONFIRMED"].includes(row.order_status)) {
          return {
            error: "INVALID_TRANSITION",
            statusCode: 409,
            message: `Cannot cancel order in status '${row.order_status}'`,
          };
        }

        const prevStatus = row.order_status;
        await client.query(
          `UPDATE orders
           SET order_status = 'CANCELLED', cancellation_reason = $1, cancelled_by_staff_id = $2, cancelled_at = $3, updated_at = $4
           WHERE id = $5`,
          [reason, staffId, now, now, row.id],
        );

        const activeRes = await client.query(
          "SELECT id, variant_id, quantity FROM stock_reservations WHERE order_id = $1 AND status = 'ACTIVE' FOR UPDATE",
          [row.id],
        );
        let releasedCount = 0;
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
            await client.query(
              "UPDATE variant_inventory SET reserved = $1, updated_at = $2 WHERE variant_id = $3",
              [afterReserved, now, res.variant_id],
            );
            await client.query(
              `INSERT INTO inventory_movements (
                 id, variant_id, movement_type, quantity_delta,
                 before_on_hand, after_on_hand, before_reserved, after_reserved,
                 reason, order_id, actor_staff_id, idempotency_key, created_at
               ) VALUES ($1, $2, 'RELEASE', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
              [
                crypto.randomUUID(),
                res.variant_id,
                Number(res.quantity),
                Number(inv.on_hand),
                Number(inv.on_hand),
                Number(inv.reserved),
                afterReserved,
                `Order ${row.public_reference} cancelled: ${reason}`,
                row.id,
                staffId,
                `cancel-rel:${res.id}`,
                now,
              ],
            );
            releasedCount += 1;
          }
        }

        await client.query(
          `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_type, actor_id, note, created_at)
           VALUES ($1, $2, $3, 'CANCELLED', 'STAFF', $4, $5, $6)`,
          [crypto.randomUUID(), row.id, prevStatus, staffId, reason, now],
        );
        await client.query(
          `INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, before_json, after_json, created_at)
           VALUES ($1, $2, 'ORDER_CANCELLED', 'orders', $3, $4, $5, $6)`,
          [
            crypto.randomUUID(),
            staffId,
            row.id,
            JSON.stringify({ order_status: prevStatus }),
            JSON.stringify({ order_status: "CANCELLED", reason, reservationsReleased: releasedCount }),
            now,
          ],
        );

        const loaded = await loadFullOrderPg(client, row.id, true);
        loaded.alreadyCancelled = false;
        loaded.reservationsReleased = releasedCount;
        return loaded;
      });
    }

    default:
      return null;
  }
}
