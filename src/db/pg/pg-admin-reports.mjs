/**
 * PostgreSQL Handlers — Admin Back-Office, Staff RBAC, Customers, Reviews, CMS, Audit & Reports (25 commands)
 */
import crypto from "node:crypto";
import { normalizeUuid, utcNowIso, withTransaction } from "./pg-utils.mjs";

const MAX_REPORT_ROWS = 1000;

function clampLimit(rawLimit, defaultVal = 200) {
  const val = Number.parseInt(String(rawLimit ?? ""), 10);
  if (Number.isNaN(val)) return defaultVal;
  return Math.max(1, Math.min(val, MAX_REPORT_ROWS));
}

function clampOffset(rawOffset) {
  const val = Number.parseInt(String(rawOffset ?? ""), 10);
  if (Number.isNaN(val)) return 0;
  return Math.max(0, val);
}

function parseJsonVal(v) {
  if (v === null || v === undefined) return {};
  if (typeof v === "string") {
    try {
      return JSON.parse(v);
    } catch {
      return {};
    }
  }
  return v;
}

async function ensureRolesSeededPg(db) {
  const roles = [
    ["role-owner", "OWNER_SUPER_ADMIN", "المالك / المشرف الأعلى", "Propriétaire / Super Admin"],
    ["role-admin", "ADMIN", "مدير المتجر", "Administrateur"],
    ["role-order", "ORDER_MANAGER", "مسؤول الطلبات", "Responsable Commandes"],
    ["role-inv", "INVENTORY_MANAGER", "مسؤول المخزون", "Responsable Stock"],
    ["role-mkt", "MARKETING_MANAGER", "مسؤول المحتوى", "Responsable Contenu"],
    ["role-sup", "CUSTOMER_SUPPORT", "خدمة العملاء", "Support Client"],
  ];
  for (const [rid, code, ar, fr] of roles) {
    await db.query(
      "INSERT INTO roles (id, code, name_ar, name_fr) VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO NOTHING",
      [normalizeUuid(rid), code, ar, fr],
    );
  }
}

async function countActiveSuperAdminsPg(db, excludeStaffId = null) {
  if (excludeStaffId) {
    const res = await db.query(
      `SELECT COUNT(DISTINCT su.id)::int AS cnt
       FROM staff_users su
       JOIN staff_user_roles sur ON sur.staff_user_id = su.id
       JOIN roles r ON r.id = sur.role_id
       WHERE su.is_active = TRUE AND r.code = 'OWNER_SUPER_ADMIN' AND su.id != $1`,
      [excludeStaffId],
    );
    return Number(res.rows[0]?.cnt || 0);
  }
  const res = await db.query(
    `SELECT COUNT(DISTINCT su.id)::int AS cnt
     FROM staff_users su
     JOIN staff_user_roles sur ON sur.staff_user_id = su.id
     JOIN roles r ON r.id = sur.role_id
     WHERE su.is_active = TRUE AND r.code = 'OWNER_SUPER_ADMIN'`,
  );
  return Number(res.rows[0]?.cnt || 0);
}

export async function handleAdminReports(command, payload, pool) {
  switch (command) {
    case "admin_dashboard_summary": {
      const nowIso = utcNowIso();
      const today = nowIso.slice(0, 10);
      const month = nowIso.slice(0, 7);

      const [ordRes, payRes, codRes, invRes, threshRes, shipRes, custRes, revRes, notifRes] = await Promise.all([
        pool.query(
          `SELECT
            COUNT(*)::int AS total_orders,
            SUM(CASE WHEN TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') = $1 THEN 1 ELSE 0 END)::int AS orders_today,
            SUM(CASE WHEN TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM') = $2 THEN 1 ELSE 0 END)::int AS orders_this_month,
            SUM(CASE WHEN order_status = 'PENDING_CONFIRMATION' THEN 1 ELSE 0 END)::int AS awaiting_cod_confirmation,
            SUM(CASE WHEN order_status = 'CONFIRMED' THEN 1 ELSE 0 END)::int AS confirmed_orders,
            SUM(CASE WHEN order_status = 'CANCELLED' THEN 1 ELSE 0 END)::int AS cancelled_orders,
            COALESCE(SUM(CASE WHEN order_status != 'CANCELLED' THEN total_centimes ELSE 0 END), 0)::bigint AS gross_non_cancelled_order_value_centimes,
            SUM(CASE WHEN order_status != 'CANCELLED' THEN 1 ELSE 0 END)::int AS non_cancelled_count
          FROM orders`,
          [today, month],
        ),
        pool.query(
          `SELECT
            COALESCE(SUM(CASE WHEN status = 'SUCCEEDED' THEN amount_centimes ELSE 0 END), 0)::bigint AS verified_online_paid_centimes,
            SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END)::int AS failed_payments,
            SUM(CASE WHEN status IN ('PENDING', 'UNKNOWN', 'CREATED') THEN 1 ELSE 0 END)::int AS pending_or_unknown_payments,
            SUM(CASE WHEN reconciliation_status IN ('MISMATCH', 'REQUIRES_REVIEW', 'MISSING_PROVIDER_TRANSACTION', 'MISSING_LOCAL_TRANSACTION') THEN 1 ELSE 0 END)::int AS reconciliation_discrepancies
          FROM payment_attempts`,
        ),
        pool.query(
          `SELECT
            COALESCE(SUM(CASE WHEN cod_collection_status = 'PENDING_COLLECTION' THEN cod_requested_amount_centimes ELSE 0 END), 0)::bigint AS cod_awaiting_collection_centimes,
            COALESCE(SUM(CASE WHEN cod_collection_status = 'COLLECTED_BY_COURIER' THEN cod_requested_amount_centimes ELSE 0 END), 0)::bigint AS cod_collected_by_courier_centimes,
            COALESCE(SUM(CASE WHEN cod_collection_status = 'REMITTED_TO_MERCHANT' THEN cod_requested_amount_centimes ELSE 0 END), 0)::bigint AS cod_remitted_centimes
          FROM shipments`,
        ),
        pool.query(
          `SELECT
            COUNT(*)::int AS active_skus,
            SUM(CASE WHEN (i.on_hand - i.reserved) <= 0 THEN 1 ELSE 0 END)::int AS zero_stock_skus,
            COALESCE(SUM(i.reserved), 0)::int AS total_reserved_units
          FROM product_variants v
          JOIN variant_inventory i ON i.variant_id = v.id
          WHERE v.is_active = TRUE`,
        ),
        pool.query("SELECT value_json FROM store_settings WHERE key = 'inventory_low_stock_threshold'"),
        pool.query(
          `SELECT
            SUM(CASE WHEN status IN ('IN_TRANSIT', 'OUT_FOR_DELIVERY', 'AT_DESTINATION', 'AVAILABLE_AT_STOP_DESK') THEN 1 ELSE 0 END)::int AS in_transit,
            SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END)::int AS delivered,
            SUM(CASE WHEN status IN ('DELIVERY_ATTEMPT_FAILED', 'DELIVERY_FAILED') THEN 1 ELSE 0 END)::int AS delivery_failed,
            SUM(CASE WHEN status IN ('RETURN_IN_PROGRESS', 'RETURNED') THEN 1 ELSE 0 END)::int AS returned,
            SUM(CASE WHEN status IN ('CREATION_PENDING', 'CREATION_FAILED', 'UNKNOWN') THEN 1 ELSE 0 END)::int AS attention_needed
          FROM shipments`,
        ),
        pool.query("SELECT COUNT(*)::int AS cnt FROM customers"),
        pool.query(
          `SELECT
            SUM(CASE WHEN moderation_status = 'PENDING' THEN 1 ELSE 0 END)::int AS pending_reviews,
            SUM(CASE WHEN moderation_status = 'APPROVED' THEN 1 ELSE 0 END)::int AS approved_reviews,
            SUM(CASE WHEN moderation_status IN ('REJECTED', 'HIDDEN', 'FLAGGED') THEN 1 ELSE 0 END)::int AS rejected_or_flagged
          FROM reviews`,
        ),
        pool.query("SELECT COUNT(*)::int AS cnt FROM notifications WHERE status IN ('FAILED', 'REQUIRES_REVIEW')"),
      ]);

      const ordRow = ordRes.rows[0] || {};
      const payRow = payRes.rows[0] || {};
      const codRow = codRes.rows[0] || {};
      const invRow = invRes.rows[0] || {};
      const shipRow = shipRes.rows[0] || {};
      const revRow = revRes.rows[0] || {};

      const nonCancelled = Number(ordRow.non_cancelled_count || 0);
      const grossVal = Number(ordRow.gross_non_cancelled_order_value_centimes || 0);
      const avgOrderValue = nonCancelled > 0 ? Math.floor(grossVal / nonCancelled) : 0;

      let lowStockSkus = null;
      if (threshRes.rowCount > 0) {
        const tVal = parseJsonVal(threshRes.rows[0].value_json).threshold;
        if (typeof tVal === "number" && Number.isInteger(tVal) && tVal > 0) {
          const lsRes = await pool.query(
            "SELECT COUNT(*)::int AS cnt FROM product_variants v JOIN variant_inventory i ON i.variant_id = v.id WHERE v.is_active = TRUE AND (i.on_hand - i.reserved) > 0 AND (i.on_hand - i.reserved) <= $1",
            [tVal],
          );
          lowStockSkus = Number(lsRes.rows[0]?.cnt || 0);
        }
      }

      return {
        orders: {
          total: Number(ordRow.total_orders || 0),
          today: Number(ordRow.orders_today || 0),
          thisMonth: Number(ordRow.orders_this_month || 0),
          awaitingCodConfirmation: Number(ordRow.awaiting_cod_confirmation || 0),
          confirmed: Number(ordRow.confirmed_orders || 0),
          cancelled: Number(ordRow.cancelled_orders || 0),
          averageOrderValueCentimes: avgOrderValue,
          aovFormula: "SUM(total_centimes for non-cancelled orders) / COUNT(non-cancelled orders)",
        },
        revenueAndPayments: {
          grossNonCancelledOrderValueCentimes: grossVal,
          verifiedOnlinePaidCentimes: Number(payRow.verified_online_paid_centimes || 0),
          codAwaitingCollectionCentimes: Number(codRow.cod_awaiting_collection_centimes || 0),
          codCollectedByCourierCentimes: Number(codRow.cod_collected_by_courier_centimes || 0),
          codRemittedToMerchantCentimes: Number(codRow.cod_remitted_centimes || 0),
          failedPaymentsCount: Number(payRow.failed_payments || 0),
          pendingOrUnknownPaymentsCount: Number(payRow.pending_or_unknown_payments || 0),
          reconciliationDiscrepanciesCount: Number(payRow.reconciliation_discrepancies || 0),
        },
        inventory: {
          activeSkus: Number(invRow.active_skus || 0),
          zeroStockSkus: Number(invRow.zero_stock_skus || 0),
          totalReservedUnits: Number(invRow.total_reserved_units || 0),
          lowStockSkus,
        },
        shipments: {
          inTransit: Number(shipRow.in_transit || 0),
          delivered: Number(shipRow.delivered || 0),
          deliveryFailed: Number(shipRow.delivery_failed || 0),
          returned: Number(shipRow.returned || 0),
          attentionNeeded: Number(shipRow.attention_needed || 0),
        },
        customersAndReviews: {
          registeredCustomers: Number(custRes.rows[0]?.cnt || 0),
          pendingReviews: Number(revRow.pending_reviews || 0),
          approvedReviews: Number(revRow.approved_reviews || 0),
          rejectedOrFlaggedReviews: Number(revRow.rejected_or_flagged || 0),
        },
        alerts: {
          failedOrReviewNotifications: Number(notifRes.rows[0]?.cnt || 0),
          reconciliationDiscrepancies: Number(payRow.reconciliation_discrepancies || 0),
          shipmentsNeedingAttention: Number(shipRow.attention_needed || 0),
          blockedIntegrations: [
            "COURIER_APIS_PENDING_CONTRACTS_AND_CREDENTIALS",
            "WHATSAPP_EMAIL_SMS_CHANNELS_DISABLED",
          ],
        },
      };
    }

    case "admin_report_sales": {
      const clauses = [];
      const params = [];
      let idx = 1;
      if (payload.dateFrom) {
        clauses.push(`created_at >= $${idx++}::timestamptz`);
        params.push(payload.dateFrom);
      }
      if (payload.dateTo) {
        clauses.push(`created_at <= $${idx++}::timestamptz`);
        params.push(payload.dateTo);
      }
      if (payload.status) {
        clauses.push(`order_status = $${idx++}`);
        params.push(payload.status);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
      const res = await pool.query(
        `SELECT public_reference, order_status, payment_method, payment_status, is_guest, ` +
          `subtotal_centimes, delivery_fee_centimes, total_centimes, wilaya_code_snapshot, created_at ` +
          `FROM orders ${whereSql} ORDER BY created_at DESC`,
        params,
      );
      const orders = res.rows.map((r) => ({
        ...r,
        subtotal_centimes: Number(r.subtotal_centimes),
        delivery_fee_centimes: Number(r.delivery_fee_centimes),
        total_centimes: Number(r.total_centimes),
      }));
      const total = orders.length;
      const codTotal = orders.filter((o) => o.payment_method === "COD").length;
      const codConfirmed = orders.filter(
        (o) =>
          o.payment_method === "COD" &&
          ["CONFIRMED", "PROCESSING", "READY_FOR_SHIPMENT", "SHIPPED", "DELIVERED"].includes(o.order_status),
      ).length;
      const cancelled = orders.filter((o) => o.order_status === "CANCELLED").length;
      const guestOrders = orders.filter((o) => o.is_guest === true || o.is_guest === 1).length;

      return {
        metrics: {
          totalOrders: total,
          codOrders: codTotal,
          codConfirmedOrders: codConfirmed,
          codConfirmationRate: codTotal > 0 ? Number((codConfirmed / codTotal).toFixed(4)) : 0,
          cancelledOrders: cancelled,
          cancellationRate: total > 0 ? Number((cancelled / total).toFixed(4)) : 0,
          guestOrders,
          registeredCustomerOrders: total - guestOrders,
          grossNonCancelledOrderValueCentimes: orders
            .filter((o) => o.order_status !== "CANCELLED")
            .reduce((acc, o) => acc + o.total_centimes, 0),
        },
        rows: orders,
      };
    }

    case "admin_staff_list": {
      await ensureRolesSeededPg(pool);
      const q = payload.q;
      let usersRes;
      if (q) {
        const like = `%${q}%`;
        usersRes = await pool.query(
          "SELECT id, email, full_name, is_active, mfa_enabled, last_login_at, created_at FROM staff_users WHERE email ILIKE $1 OR full_name ILIKE $1 ORDER BY created_at DESC LIMIT 200",
          [like],
        );
      } else {
        usersRes = await pool.query(
          "SELECT id, email, full_name, is_active, mfa_enabled, last_login_at, created_at FROM staff_users ORDER BY created_at DESC LIMIT 200",
        );
      }
      const out = [];
      for (const u of usersRes.rows) {
        const rolesRes = await pool.query(
          "SELECT r.code FROM staff_user_roles sur JOIN roles r ON r.id = sur.role_id WHERE sur.staff_user_id = $1",
          [u.id],
        );
        out.push({ ...u, roles: rolesRes.rows.map((r) => r.code) });
      }
      return { staff: out };
    }

    case "admin_staff_create_tx": {
      const email = String(payload.email || "").trim().toLowerCase();
      const fullName = String(payload.fullName || "").trim();
      const passwordHash = payload.passwordHash;
      const roleCodes = Array.isArray(payload.roles) ? payload.roles : [];
      const actorId = normalizeUuid(payload.actorStaffId);
      const staffId = payload.id ? normalizeUuid(payload.id) : crypto.randomUUID();
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        await ensureRolesSeededPg(client);
        await client.query(
          "INSERT INTO staff_users (id, email, full_name, password_hash, is_active, created_at, updated_at) VALUES ($1, $2, $3, $4, TRUE, $5, $6)",
          [staffId, email, fullName, passwordHash, now, now],
        );
        for (const rc of roleCodes) {
          const roleRes = await client.query("SELECT id FROM roles WHERE code = $1", [rc]);
          if (roleRes.rowCount === 0) {
            return { error: "INVALID_ROLE", statusCode: 400, message: `Unknown role '${rc}'` };
          }
          await client.query("INSERT INTO staff_user_roles (staff_user_id, role_id) VALUES ($1, $2)", [
            staffId,
            roleRes.rows[0].id,
          ]);
        }
        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, after_json, created_at) " +
            "VALUES ($1, $2, 'STAFF', 'STAFF_CREATED', 'staff_users', $3, 'SUCCESS', $4::jsonb, $5)",
          [crypto.randomUUID(), actorId, staffId, JSON.stringify({ email, roles: roleCodes }), now],
        );
        return { staff: { id: staffId, email, full_name: fullName, is_active: true, roles: roleCodes } };
      });
    }

    case "admin_staff_update_roles_tx": {
      const targetId = normalizeUuid(payload.targetStaffId);
      const newRoles = Array.isArray(payload.roles) ? payload.roles : [];
      const actorId = normalizeUuid(payload.actorStaffId);
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        await ensureRolesSeededPg(client);
        const userRes = await client.query("SELECT id, email, is_active FROM staff_users WHERE id = $1 FOR UPDATE", [
          targetId,
        ]);
        if (userRes.rowCount === 0) {
          return { error: "STAFF_NOT_FOUND", statusCode: 404, message: "Staff user not found" };
        }
        const prevRolesRes = await client.query(
          "SELECT r.code FROM staff_user_roles sur JOIN roles r ON r.id = sur.role_id WHERE sur.staff_user_id = $1",
          [targetId],
        );
        const prevRoles = prevRolesRes.rows.map((r) => r.code);

        if (prevRoles.includes("OWNER_SUPER_ADMIN") && !newRoles.includes("OWNER_SUPER_ADMIN")) {
          const remaining = await countActiveSuperAdminsPg(client, targetId);
          if (remaining < 1) {
            return {
              error: "LAST_SUPER_ADMIN_PROTECTED",
              statusCode: 409,
              message: "Cannot remove OWNER_SUPER_ADMIN from the last active Super Admin",
            };
          }
        }

        await client.query("DELETE FROM staff_user_roles WHERE staff_user_id = $1", [targetId]);
        for (const rc of newRoles) {
          const roleRes = await client.query("SELECT id FROM roles WHERE code = $1", [rc]);
          if (roleRes.rowCount === 0) {
            return { error: "INVALID_ROLE", statusCode: 400, message: `Unknown role '${rc}'` };
          }
          await client.query("INSERT INTO staff_user_roles (staff_user_id, role_id) VALUES ($1, $2)", [
            targetId,
            roleRes.rows[0].id,
          ]);
        }

        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, before_json, after_json, created_at) " +
            "VALUES ($1, $2, 'STAFF', 'STAFF_ROLES_UPDATED', 'staff_users', $3, 'SUCCESS', $4::jsonb, $5::jsonb, $6)",
          [
            crypto.randomUUID(),
            actorId,
            targetId,
            JSON.stringify({ roles: prevRoles }),
            JSON.stringify({ roles: newRoles }),
            now,
          ],
        );
        return { ok: true, targetStaffId: targetId, roles: newRoles };
      });
    }

    case "admin_staff_toggle_active_tx": {
      const targetId = normalizeUuid(payload.targetStaffId);
      const isActive = Boolean(payload.isActive);
      const actorId = normalizeUuid(payload.actorStaffId);
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        const userRes = await client.query("SELECT id, email, is_active FROM staff_users WHERE id = $1 FOR UPDATE", [
          targetId,
        ]);
        if (userRes.rowCount === 0) {
          return { error: "STAFF_NOT_FOUND", statusCode: 404, message: "Staff user not found" };
        }
        const user = userRes.rows[0];
        if (!isActive) {
          const remaining = await countActiveSuperAdminsPg(client, targetId);
          if (remaining < 1) {
            const isSuper = await client.query(
              "SELECT 1 FROM staff_user_roles sur JOIN roles r ON r.id = sur.role_id WHERE sur.staff_user_id = $1 AND r.code = 'OWNER_SUPER_ADMIN'",
              [targetId],
            );
            if (isSuper.rowCount > 0) {
              return {
                error: "LAST_SUPER_ADMIN_PROTECTED",
                statusCode: 409,
                message: "Cannot deactivate the last active Super Admin",
              };
            }
          }
        }

        await client.query("UPDATE staff_users SET is_active = $1, updated_at = $2 WHERE id = $3", [
          isActive,
          now,
          targetId,
        ]);
        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, before_json, after_json, created_at) " +
            "VALUES ($1, $2, 'STAFF', 'STAFF_STATUS_CHANGED', 'staff_users', $3, 'SUCCESS', $4::jsonb, $5::jsonb, $6)",
          [
            crypto.randomUUID(),
            actorId,
            targetId,
            JSON.stringify({ is_active: user.is_active }),
            JSON.stringify({ is_active: isActive }),
            now,
          ],
        );
        return { ok: true, targetStaffId: targetId, isActive };
      });
    }

    case "admin_customers_list": {
      const q = payload.q;
      if (q) {
        const like = `%${q}%`;
        const res = await pool.query(
          "SELECT id, email, phone_e164, full_name, preferred_locale, is_active, created_at FROM customers " +
            "WHERE full_name ILIKE $1 OR email ILIKE $1 OR phone_e164 ILIKE $1 ORDER BY created_at DESC",
          [like],
        );
        return { customers: res.rows };
      }
      const res = await pool.query(
        "SELECT id, email, phone_e164, full_name, preferred_locale, is_active, created_at FROM customers ORDER BY created_at DESC",
      );
      return { customers: res.rows };
    }

    case "admin_customer_detail": {
      const cid = normalizeUuid(payload.customerId);
      const custRes = await pool.query(
        "SELECT id, email, phone_e164, full_name, preferred_locale, is_active, created_at FROM customers WHERE id = $1",
        [cid],
      );
      if (custRes.rowCount === 0) {
        return { error: "CUSTOMER_NOT_FOUND", statusCode: 404, message: "Customer not found" };
      }
      const [ordersRes, addrRes] = await Promise.all([
        pool.query(
          "SELECT id, public_reference, order_status, payment_status, total_centimes, created_at FROM orders WHERE customer_id = $1 ORDER BY created_at DESC",
          [cid],
        ),
        pool.query(
          "SELECT id, label, wilaya_code, commune_name, street_line, is_default FROM addresses WHERE customer_id = $1",
          [cid],
        ),
      ]);
      return {
        customer: custRes.rows[0],
        orders: ordersRes.rows,
        addresses: addrRes.rows,
      };
    }

    case "review_create_verified_tx": {
      const customerId = normalizeUuid(payload.customerId);
      const orderItemId = normalizeUuid(payload.orderItemId);
      const productId = normalizeUuid(payload.productId);
      const rating = Number.parseInt(String(payload.rating), 10);
      const comment = String(payload.comment || "").trim();
      const now = utcNowIso();

      if (Number.isNaN(rating) || rating < 1 || rating > 5) {
        return { error: "INVALID_RATING", statusCode: 400, message: "Rating must be between 1 and 5" };
      }
      if (comment.length < 3) {
        return { error: "COMMENT_REQUIRED", statusCode: 400, message: "Review comment is required" };
      }

      return withTransaction(pool, async (client) => {
        const oiRes = await client.query(
          `SELECT oi.id, oi.product_id, o.customer_id, o.order_status,
                  (SELECT MAX(CASE WHEN s.status = 'DELIVERED' THEN 1 ELSE 0 END) FROM shipments s WHERE s.order_id = o.id) AS shipment_delivered
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id
           WHERE oi.id = $1`,
          [orderItemId],
        );
        const oi = oiRes.rows[0];
        if (!oi || oi.customer_id !== customerId || oi.product_id !== productId) {
          return {
            error: "UNVERIFIED_PURCHASE",
            statusCode: 403,
            message: "Only verified purchases of this product by the owning customer may publish a review",
          };
        }
        if (oi.order_status !== "DELIVERED" && Number(oi.shipment_delivered || 0) !== 1) {
          return {
            error: "PURCHASE_NOT_DELIVERED",
            statusCode: 409,
            message: "Verified review requires a delivered order",
          };
        }

        const dup = await client.query("SELECT id FROM reviews WHERE order_item_id = $1", [orderItemId]);
        if (dup.rowCount > 0) {
          return { error: "DUPLICATE_REVIEW", statusCode: 409, message: "A review already exists for this purchased item" };
        }

        const revId = crypto.randomUUID();
        const ins = await client.query(
          "INSERT INTO reviews (id, order_item_id, product_id, customer_id, rating, comment, is_verified_purchase, moderation_status, created_at) " +
            "VALUES ($1, $2, $3, $4, $5, $6, TRUE, 'PENDING', $7) RETURNING *",
          [revId, orderItemId, productId, customerId, rating, comment, now],
        );
        await client.query(
          "INSERT INTO review_moderation_history (id, review_id, from_status, to_status, reason, created_at) VALUES ($1, $2, NULL, 'PENDING', 'Customer submitted verified-purchase review', $3)",
          [crypto.randomUUID(), revId, now],
        );
        return { review: ins.rows[0] };
      });
    }

    case "review_moderate_tx": {
      const revId = normalizeUuid(payload.reviewId);
      const toStatus = payload.status;
      const reason = String(payload.reason || "").trim();
      const staffId = normalizeUuid(payload.staffId);
      const now = utcNowIso();

      if (!["APPROVED", "REJECTED", "HIDDEN", "FLAGGED"].includes(toStatus)) {
        return { error: "INVALID_STATUS", statusCode: 400, message: "Invalid moderation status" };
      }
      if (["REJECTED", "HIDDEN", "FLAGGED"].includes(toStatus) && reason.length < 3) {
        return { error: "REASON_REQUIRED", statusCode: 400, message: "Moderation reason is required for reject/hide/flag" };
      }

      return withTransaction(pool, async (client) => {
        const revRes = await client.query("SELECT * FROM reviews WHERE id = $1 FOR UPDATE", [revId]);
        if (revRes.rowCount === 0) {
          return { error: "REVIEW_NOT_FOUND", statusCode: 404, message: "Review not found" };
        }
        const prev = revRes.rows[0].moderation_status;
        const updRes = await client.query(
          "UPDATE reviews SET moderation_status = $1, moderated_by_staff_id = $2, moderated_at = $3, moderation_reason = $4 WHERE id = $5 RETURNING *",
          [toStatus, staffId, now, reason || null, revId],
        );
        await client.query(
          "INSERT INTO review_moderation_history (id, review_id, from_status, to_status, moderator_staff_id, reason, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)",
          [crypto.randomUUID(), revId, prev, toStatus, staffId, reason || null, now],
        );
        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, before_json, after_json, created_at) " +
            "VALUES ($1, $2, 'STAFF', 'REVIEW_MODERATED', 'reviews', $3, 'SUCCESS', $4::jsonb, $5::jsonb, $6)",
          [
            crypto.randomUUID(),
            staffId,
            revId,
            JSON.stringify({ status: prev }),
            JSON.stringify({ status: toStatus, reason }),
            now,
          ],
        );
        const histRes = await client.query(
          "SELECT * FROM review_moderation_history WHERE review_id = $1 ORDER BY created_at ASC",
          [revId],
        );
        return { review: updRes.rows[0], history: histRes.rows };
      });
    }

    case "review_public_summary": {
      const pid = normalizeUuid(payload.productId);
      const res = await pool.query(
        "SELECT id, rating, comment, is_verified_purchase, created_at FROM reviews WHERE product_id = $1 AND moderation_status = 'APPROVED' ORDER BY created_at DESC",
        [pid],
      );
      const reviews = res.rows;
      const count = reviews.length;
      const avg = count > 0 ? Number((reviews.reduce((a, r) => a + Number(r.rating), 0) / count).toFixed(2)) : 0;
      return { productId: pid, approvedCount: count, averageRating: avg, reviews };
    }

    case "review_list_admin": {
      const status = payload.status;
      if (status) {
        const res = await pool.query("SELECT * FROM reviews WHERE moderation_status = $1 ORDER BY created_at DESC", [status]);
        return { reviews: res.rows };
      }
      const res = await pool.query("SELECT * FROM reviews ORDER BY created_at DESC");
      return { reviews: res.rows };
    }

    case "cms_upsert_draft_tx": {
      const slug = String(payload.slug || "").trim().toLowerCase();
      const locale = payload.locale;
      const title = String(payload.title || "").trim();
      const body = payload.bodyMarkdown;
      const seoTitle = payload.seoTitle || null;
      const seoDesc = payload.seoDescription || null;
      const requiresLegal = Boolean(payload.requiresLegalApproval);
      const staffId = normalizeUuid(payload.staffId);
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        const exRes = await client.query("SELECT * FROM content_pages WHERE slug = $1 AND locale = $2 FOR UPDATE", [
          slug,
          locale,
        ]);
        const nextStatus = requiresLegal ? "PENDING_LEGAL_REVIEW" : "DRAFT";
        let pageId;
        let nextVersion;
        if (exRes.rowCount > 0) {
          const ex = exRes.rows[0];
          pageId = ex.id;
          nextVersion = Number(ex.version) + 1;
          await client.query(
            `UPDATE content_pages
             SET title = $1, body_markdown = $2, seo_title = $3, seo_description = $4,
                 version = $5, status = $6, requires_legal_approval = $7,
                 updated_by_staff_id = $8, updated_at = $9
             WHERE id = $10`,
            [title, body, seoTitle, seoDesc, nextVersion, nextStatus, requiresLegal, staffId, now, pageId],
          );
        } else {
          pageId = crypto.randomUUID();
          nextVersion = 1;
          await client.query(
            `INSERT INTO content_pages (
              id, slug, locale, title, body_markdown, seo_title, seo_description,
              version, status, requires_legal_approval, updated_by_staff_id, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [pageId, slug, locale, title, body, seoTitle, seoDesc, nextVersion, nextStatus, requiresLegal, staffId, now],
          );
        }

        await client.query(
          `INSERT INTO content_page_revisions (
            id, content_page_id, version, title, body_markdown, seo_title, seo_description, status, editor_staff_id, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [crypto.randomUUID(), pageId, nextVersion, title, body, seoTitle, seoDesc, nextStatus, staffId, now],
        );

        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, after_json, created_at) " +
            "VALUES ($1, $2, 'STAFF', 'CMS_DRAFT_SAVED', 'content_pages', $3, 'SUCCESS', $4::jsonb, $5)",
          [crypto.randomUUID(), staffId, pageId, JSON.stringify({ slug, locale, version: nextVersion }), now],
        );

        const siblingLocale = locale === "ar" ? "fr" : "ar";
        const [pageRes, sibRes] = await Promise.all([
          client.query("SELECT * FROM content_pages WHERE id = $1", [pageId]),
          client.query("SELECT id FROM content_pages WHERE slug = $1 AND locale = $2", [slug, siblingLocale]),
        ]);
        return {
          page: pageRes.rows[0],
          missingTranslationLocale: sibRes.rowCount > 0 ? null : siblingLocale,
        };
      });
    }

    case "cms_publish_tx": {
      const pageId = normalizeUuid(payload.pageId);
      const staffId = normalizeUuid(payload.staffId);
      const legalApproved = Boolean(payload.legalApproved);
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        const pageRes = await client.query("SELECT * FROM content_pages WHERE id = $1 FOR UPDATE", [pageId]);
        if (pageRes.rowCount === 0) {
          return { error: "CMS_PAGE_NOT_FOUND", statusCode: 404, message: "Content page not found" };
        }
        const page = pageRes.rows[0];
        if (page.requires_legal_approval && !page.legal_approved_at && !legalApproved) {
          return {
            error: "LEGAL_APPROVAL_REQUIRED",
            statusCode: 409,
            message: "Legal policy page cannot be published without recorded legal counsel approval",
          };
        }
        const legalTs = page.legal_approved_at || (legalApproved ? now : null);
        const upd = await client.query(
          "UPDATE content_pages SET status = 'PUBLISHED', published_at = $1, published_by_staff_id = $2, legal_approved_at = $3, updated_at = $4 WHERE id = $5 RETURNING *",
          [now, staffId, legalTs, now, pageId],
        );
        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, before_json, after_json, created_at) " +
            "VALUES ($1, $2, 'STAFF', 'CMS_PAGE_PUBLISHED', 'content_pages', $3, 'SUCCESS', $4::jsonb, $5::jsonb, $6)",
          [
            crypto.randomUUID(),
            staffId,
            pageId,
            JSON.stringify({ status: page.status }),
            JSON.stringify({ status: "PUBLISHED", version: page.version }),
            now,
          ],
        );
        return { page: upd.rows[0] };
      });
    }

    case "cms_restore_revision_tx": {
      const pageId = normalizeUuid(payload.pageId);
      const targetVersion = Number.parseInt(String(payload.version), 10);
      const staffId = normalizeUuid(payload.staffId);
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        const [pageRes, revRes] = await Promise.all([
          client.query("SELECT * FROM content_pages WHERE id = $1 FOR UPDATE", [pageId]),
          client.query("SELECT * FROM content_page_revisions WHERE content_page_id = $1 AND version = $2", [
            pageId,
            targetVersion,
          ]),
        ]);
        if (pageRes.rowCount === 0 || revRes.rowCount === 0) {
          return { error: "REVISION_NOT_FOUND", statusCode: 404, message: "CMS revision not found" };
        }
        const page = pageRes.rows[0];
        const rev = revRes.rows[0];
        const nextVersion = Number(page.version) + 1;

        const upd = await client.query(
          "UPDATE content_pages SET title = $1, body_markdown = $2, seo_title = $3, seo_description = $4, version = $5, status = 'DRAFT', updated_by_staff_id = $6, updated_at = $7 WHERE id = $8 RETURNING *",
          [rev.title, rev.body_markdown, rev.seo_title, rev.seo_description, nextVersion, staffId, now, pageId],
        );
        await client.query(
          "INSERT INTO content_page_revisions (id, content_page_id, version, title, body_markdown, seo_title, seo_description, status, editor_staff_id, created_at) " +
            "VALUES ($1, $2, $3, $4, $5, $6, $7, 'DRAFT', $8, $9)",
          [
            crypto.randomUUID(),
            pageId,
            nextVersion,
            rev.title,
            rev.body_markdown,
            rev.seo_title,
            rev.seo_description,
            staffId,
            now,
          ],
        );
        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, after_json, created_at) " +
            "VALUES ($1, $2, 'STAFF', 'CMS_REVISION_RESTORED', 'content_pages', $3, 'SUCCESS', $4::jsonb, $5)",
          [
            crypto.randomUUID(),
            staffId,
            pageId,
            JSON.stringify({ restoredFromVersion: targetVersion, newVersion: nextVersion }),
            now,
          ],
        );
        return { page: upd.rows[0] };
      });
    }

    case "cms_list_admin": {
      const res = await pool.query("SELECT * FROM content_pages ORDER BY slug ASC, locale ASC");
      const bySlug = new Map();
      for (const r of res.rows) {
        if (!bySlug.has(r.slug)) bySlug.set(r.slug, new Set());
        bySlug.get(r.slug).add(r.locale);
      }
      const pages = res.rows.map((r) => ({
        ...r,
        missingLocales: ["ar", "fr"].filter((loc) => !bySlug.get(r.slug).has(loc)),
      }));
      return { pages };
    }

    case "audit_log_list": {
      const clauses = [];
      const params = [];
      let idx = 1;
      if (payload.action) {
        clauses.push(`action = $${idx++}`);
        params.push(payload.action);
      }
      if (payload.entityType) {
        clauses.push(`entity_type = $${idx++}`);
        params.push(payload.entityType);
      }
      if (payload.actorStaffId) {
        clauses.push(`actor_staff_id = $${idx++}`);
        params.push(normalizeUuid(payload.actorStaffId));
      }
      if (payload.outcome) {
        clauses.push(`outcome = $${idx++}`);
        params.push(payload.outcome);
      }
      if (payload.correlationId) {
        clauses.push(`correlation_id = $${idx++}`);
        params.push(payload.correlationId);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
      const limit = Math.min(Number(payload.limit || 50), 200);
      const offset = Math.max(Number(payload.offset || 0), 0);

      const [rowsRes, totalRes] = await Promise.all([
        pool.query(`SELECT * FROM audit_logs ${whereSql} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`, [
          ...params,
          limit,
          offset,
        ]),
        pool.query(`SELECT COUNT(*)::int AS cnt FROM audit_logs ${whereSql}`, params),
      ]);
      return {
        total: Number(totalRes.rows[0]?.cnt || 0),
        limit,
        offset,
        events: rowsRes.rows,
      };
    }

    case "settings_upsert_tx": {
      const key = payload.key;
      const value = payload.value;
      const staffId = normalizeUuid(payload.staffId);
      const now = utcNowIso();

      return withTransaction(pool, async (client) => {
        const prevRes = await client.query("SELECT value_json FROM store_settings WHERE key = $1", [key]);
        const prevJson = prevRes.rowCount > 0 ? prevRes.rows[0].value_json : null;
        await client.query(
          "INSERT INTO store_settings (key, value_json, updated_by_staff_id, updated_at) VALUES ($1, $2::jsonb, $3, $4) " +
            "ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_by_staff_id = EXCLUDED.updated_by_staff_id, updated_at = EXCLUDED.updated_at",
          [key, JSON.stringify(value), staffId, now],
        );
        await client.query(
          "INSERT INTO audit_logs (id, actor_staff_id, actor_type, action, entity_type, entity_id, outcome, before_json, after_json, created_at) " +
            "VALUES ($1, $2, 'STAFF', 'STORE_SETTING_UPDATED', 'store_settings', $3, 'SUCCESS', $4::jsonb, $5::jsonb, $6)",
          [
            crypto.randomUUID(),
            staffId,
            key,
            prevJson === null ? null : typeof prevJson === "string" ? prevJson : JSON.stringify(prevJson),
            JSON.stringify(value),
            now,
          ],
        );
        return { ok: true, key, value };
      });
    }

    // --- Phase 8 Internal Reports ---

    case "admin_report_products": {
      const limit = clampLimit(payload.limit, 200);
      const offset = clampOffset(payload.offset);
      const clauses = [];
      const params = [];
      let idx = 1;
      if (payload.dateFrom) {
        clauses.push(`o.created_at >= $${idx++}::timestamptz`);
        params.push(payload.dateFrom);
      }
      if (payload.dateTo) {
        clauses.push(`o.created_at <= $${idx++}::timestamptz`);
        params.push(payload.dateTo);
      }
      const orderFilter = clauses.length > 0 ? `AND ${clauses.join(" AND ")}` : "";

      const res = await pool.query(
        `SELECT
          p.id AS product_id,
          p.slug,
          p.status,
          p.base_price_centimes,
          COALESCE(SUM(CASE WHEN o.order_status != 'CANCELLED' THEN oi.quantity ELSE 0 END), 0)::int AS units_sold,
          COALESCE(SUM(CASE WHEN o.order_status = 'CANCELLED' THEN oi.quantity ELSE 0 END), 0)::int AS cancelled_units,
          COALESCE(SUM(CASE WHEN o.order_status != 'CANCELLED' THEN oi.line_total_centimes ELSE 0 END), 0)::bigint AS gross_revenue_centimes,
          (SELECT COUNT(*)::int FROM reviews r WHERE r.product_id = p.id AND r.moderation_status = 'APPROVED') AS approved_reviews_count,
          (SELECT COALESCE(ROUND(AVG(r.rating)::numeric, 2), 0)::float8 FROM reviews r WHERE r.product_id = p.id AND r.moderation_status = 'APPROVED') AS average_rating
        FROM products p
        LEFT JOIN order_items oi ON oi.product_id = p.id
        LEFT JOIN orders o ON o.id = oi.order_id ${orderFilter}
        GROUP BY p.id, p.slug, p.status, p.base_price_centimes
        ORDER BY gross_revenue_centimes DESC, p.slug ASC
        LIMIT $${idx} OFFSET $${idx + 1}`,
        [...params, limit, offset],
      );
      const items = res.rows.map((r) => ({
        ...r,
        base_price_centimes: Number(r.base_price_centimes),
        units_sold: Number(r.units_sold),
        cancelled_units: Number(r.cancelled_units),
        gross_revenue_centimes: Number(r.gross_revenue_centimes),
        approved_reviews_count: Number(r.approved_reviews_count),
        average_rating: Number(r.average_rating),
      }));
      return {
        metrics: {
          totalProductsEvaluated: items.length,
          totalUnitsSold: items.reduce((a, i) => a + i.units_sold, 0),
          totalGrossRevenueCentimes: items.reduce((a, i) => a + i.gross_revenue_centimes, 0),
          formula: "gross_revenue_centimes = SUM(order_items.line_total_centimes for non-cancelled orders)",
        },
        limit,
        offset,
        rows: items,
      };
    }

    case "admin_report_inventory": {
      const limit = clampLimit(payload.limit, 500);
      const offset = clampOffset(payload.offset);
      const [threshRes, rowsRes] = await Promise.all([
        pool.query("SELECT value_json FROM store_settings WHERE key = 'inventory_low_stock_threshold'"),
        pool.query(
          `SELECT
            v.id AS variant_id,
            v.sku,
            p.slug AS product_slug,
            v.color_code,
            v.abaya_size,
            v.is_active,
            i.on_hand,
            i.reserved,
            (i.on_hand - i.reserved)::int AS available,
            (SELECT COUNT(*)::int FROM inventory_movements m WHERE m.variant_id = v.id) AS movements_count
          FROM product_variants v
          JOIN products p ON p.id = v.product_id
          JOIN variant_inventory i ON i.variant_id = v.id
          ORDER BY available ASC, v.sku ASC
          LIMIT $1 OFFSET $2`,
          [limit, offset],
        ),
      ]);

      let threshold = null;
      if (threshRes.rowCount > 0) {
        const tVal = parseJsonVal(threshRes.rows[0].value_json).threshold;
        if (typeof tVal === "number" && Number.isInteger(tVal) && tVal > 0) {
          threshold = tVal;
        }
      }

      const items = rowsRes.rows.map((r) => {
        const available = Number(r.available);
        return {
          ...r,
          on_hand: Number(r.on_hand),
          reserved: Number(r.reserved),
          available,
          movements_count: Number(r.movements_count),
          is_low_stock: threshold !== null ? available > 0 && available <= threshold : null,
        };
      });

      return {
        metrics: {
          totalSkus: items.length,
          zeroStockSkus: items.filter((i) => i.available <= 0).length,
          lowStockThreshold: threshold,
          lowStockSkus: threshold !== null ? items.filter((i) => i.is_low_stock === true).length : null,
          totalOnHandUnits: items.reduce((a, i) => a + i.on_hand, 0),
          totalReservedUnits: items.reduce((a, i) => a + i.reserved, 0),
          totalAvailableUnits: items.reduce((a, i) => a + i.available, 0),
          formula: "available = on_hand - reserved (invariant: reserved <= on_hand)",
        },
        limit,
        offset,
        rows: items,
      };
    }

    case "admin_report_orders": {
      const limit = clampLimit(payload.limit, 200);
      const offset = clampOffset(payload.offset);
      const clauses = [];
      const params = [];
      let idx = 1;
      if (payload.dateFrom) {
        clauses.push(`created_at >= $${idx++}::timestamptz`);
        params.push(payload.dateFrom);
      }
      if (payload.dateTo) {
        clauses.push(`created_at <= $${idx++}::timestamptz`);
        params.push(payload.dateTo);
      }
      if (payload.status) {
        clauses.push(`order_status = $${idx++}`);
        params.push(payload.status);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

      const [statusRes, wilayaRes, rowsRes] = await Promise.all([
        pool.query(`SELECT order_status, COUNT(*)::int AS cnt FROM orders ${whereSql} GROUP BY order_status`, params),
        pool.query(
          `SELECT wilaya_code_snapshot AS wilaya_code, COUNT(*)::int AS orders_count, ` +
            `COALESCE(SUM(CASE WHEN order_status != 'CANCELLED' THEN total_centimes ELSE 0 END), 0)::bigint AS non_cancelled_total_centimes ` +
            `FROM orders ${whereSql} GROUP BY wilaya_code_snapshot ORDER BY orders_count DESC`,
          params,
        ),
        pool.query(
          `SELECT public_reference, order_status, payment_method, payment_status, is_guest, ` +
            `delivery_service_type, wilaya_code_snapshot, total_centimes, created_at ` +
            `FROM orders ${whereSql} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
          [...params, limit, offset],
        ),
      ]);

      const statusCounts = {};
      let total = 0;
      for (const r of statusRes.rows) {
        const c = Number(r.cnt);
        statusCounts[r.order_status] = c;
        total += c;
      }
      const cancelled = statusCounts.CANCELLED || 0;

      return {
        metrics: {
          totalOrders: total,
          byStatus: statusCounts,
          cancelledOrders: cancelled,
          cancellationRate: total > 0 ? Number((cancelled / total).toFixed(4)) : 0,
          byWilaya: wilayaRes.rows.map((r) => ({
            ...r,
            orders_count: Number(r.orders_count),
            non_cancelled_total_centimes: Number(r.non_cancelled_total_centimes),
          })),
        },
        limit,
        offset,
        rows: rowsRes.rows.map((r) => ({ ...r, total_centimes: Number(r.total_centimes) })),
      };
    }

    case "admin_report_delivery": {
      const limit = clampLimit(payload.limit, 200);
      const offset = clampOffset(payload.offset);
      const clauses = [];
      const params = [];
      let idx = 1;
      if (payload.dateFrom) {
        clauses.push(`s.created_at >= $${idx++}::timestamptz`);
        params.push(payload.dateFrom);
      }
      if (payload.dateTo) {
        clauses.push(`s.created_at <= $${idx++}::timestamptz`);
        params.push(payload.dateTo);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

      const [statusRes, svcRes, rowsRes] = await Promise.all([
        pool.query(`SELECT s.status, COUNT(*)::int AS cnt FROM shipments s ${whereSql} GROUP BY s.status`, params),
        pool.query(
          `SELECT s.service_type, COUNT(*)::int AS cnt FROM shipments s ${whereSql} GROUP BY s.service_type`,
          params,
        ),
        pool.query(
          `SELECT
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
          ${whereSql}
          ORDER BY s.created_at DESC
          LIMIT $${idx} OFFSET $${idx + 1}`,
          [...params, limit, offset],
        ),
      ]);

      const byStatus = {};
      let total = 0;
      for (const r of statusRes.rows) {
        const c = Number(r.cnt);
        byStatus[r.status] = c;
        total += c;
      }
      const byService = {};
      for (const r of svcRes.rows) {
        byService[r.service_type] = Number(r.cnt);
      }
      const delivered = byStatus.DELIVERED || 0;
      const failedOrReturned = ["DELIVERY_ATTEMPT_FAILED", "DELIVERY_FAILED", "RETURN_IN_PROGRESS", "RETURNED"].reduce(
        (acc, k) => acc + (byStatus[k] || 0),
        0,
      );

      return {
        metrics: {
          totalShipments: total,
          byStatus,
          byServiceType: byService,
          deliveredCount: delivered,
          failedOrReturnedCount: failedOrReturned,
          deliverySuccessRate: total > 0 ? Number((delivered / total).toFixed(4)) : 0,
        },
        limit,
        offset,
        rows: rowsRes.rows.map((r) => ({ ...r, fee_centimes: Number(r.fee_centimes) })),
      };
    }

    case "admin_report_customers": {
      const limit = clampLimit(payload.limit, 200);
      const offset = clampOffset(payload.offset);

      const [rowsRes, regRes, repRes, guestRes] = await Promise.all([
        pool.query(
          `SELECT
            c.id AS customer_id,
            c.email,
            c.full_name,
            c.preferred_locale,
            c.is_active,
            COUNT(o.id)::int AS orders_count,
            COALESCE(SUM(CASE WHEN o.order_status != 'CANCELLED' THEN o.total_centimes ELSE 0 END), 0)::bigint AS non_cancelled_spend_centimes,
            c.created_at
          FROM customers c
          LEFT JOIN orders o ON o.customer_id = c.id
          GROUP BY c.id, c.email, c.full_name, c.preferred_locale, c.is_active, c.created_at
          ORDER BY non_cancelled_spend_centimes DESC, c.created_at DESC
          LIMIT $1 OFFSET $2`,
          [limit, offset],
        ),
        pool.query("SELECT COUNT(*)::int AS cnt FROM customers"),
        pool.query(
          "SELECT COUNT(*)::int AS cnt FROM (SELECT customer_id FROM orders WHERE customer_id IS NOT NULL GROUP BY customer_id HAVING COUNT(*) >= 2) sub",
        ),
        pool.query("SELECT COUNT(*)::int AS cnt FROM orders WHERE is_guest = TRUE"),
      ]);

      const totalRegistered = Number(regRes.rows[0]?.cnt || 0);
      const repeatBuyers = Number(repRes.rows[0]?.cnt || 0);
      const guestOrders = Number(guestRes.rows[0]?.cnt || 0);

      return {
        metrics: {
          registeredCustomers: totalRegistered,
          repeatCustomers: repeatBuyers,
          guestOrdersCount: guestOrders,
          repeatRate: totalRegistered > 0 ? Number((repeatBuyers / totalRegistered).toFixed(4)) : 0,
        },
        limit,
        offset,
        rows: rowsRes.rows.map((r) => ({
          ...r,
          orders_count: Number(r.orders_count),
          non_cancelled_spend_centimes: Number(r.non_cancelled_spend_centimes),
        })),
      };
    }

    case "admin_report_payments": {
      const limit = clampLimit(payload.limit, 200);
      const offset = clampOffset(payload.offset);
      const clauses = [];
      const params = [];
      let idx = 1;
      if (payload.dateFrom) {
        clauses.push(`pa.created_at >= $${idx++}::timestamptz`);
        params.push(payload.dateFrom);
      }
      if (payload.dateTo) {
        clauses.push(`pa.created_at <= $${idx++}::timestamptz`);
        params.push(payload.dateTo);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

      const [statusRes, totalsRes, rowsRes] = await Promise.all([
        pool.query(
          `SELECT pa.status, COUNT(*)::int AS cnt FROM payment_attempts pa ${whereSql} GROUP BY pa.status`,
          params,
        ),
        pool.query(
          `SELECT
            COALESCE(SUM(CASE WHEN pa.status = 'SUCCEEDED' THEN pa.amount_centimes ELSE 0 END), 0)::bigint AS verified_paid_centimes,
            SUM(CASE WHEN pa.reconciliation_status IN ('MISMATCH', 'REQUIRES_REVIEW', 'MISSING_PROVIDER_TRANSACTION', 'MISSING_LOCAL_TRANSACTION') THEN 1 ELSE 0 END)::int AS discrepancies
          FROM payment_attempts pa ${whereSql}`,
          params,
        ),
        pool.query(
          `SELECT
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
          ${whereSql}
          ORDER BY pa.created_at DESC
          LIMIT $${idx} OFFSET $${idx + 1}`,
          [...params, limit, offset],
        ),
      ]);

      const byStatus = {};
      let totalAttempts = 0;
      for (const r of statusRes.rows) {
        const c = Number(r.cnt);
        byStatus[r.status] = c;
        totalAttempts += c;
      }
      const totals = totalsRes.rows[0] || {};

      return {
        metrics: {
          totalAttempts,
          byStatus,
          verifiedOnlinePaidCentimes: Number(totals.verified_paid_centimes || 0),
          reconciliationDiscrepancies: Number(totals.discrepancies || 0),
        },
        limit,
        offset,
        rows: rowsRes.rows.map((r) => ({ ...r, amount_centimes: Number(r.amount_centimes) })),
      };
    }

    case "admin_report_cod": {
      const limit = clampLimit(payload.limit, 200);
      const offset = clampOffset(payload.offset);
      const clauses = ["o.payment_method = 'COD'"];
      const params = [];
      let idx = 1;
      if (payload.dateFrom) {
        clauses.push(`o.created_at >= $${idx++}::timestamptz`);
        params.push(payload.dateFrom);
      }
      if (payload.dateTo) {
        clauses.push(`o.created_at <= $${idx++}::timestamptz`);
        params.push(payload.dateTo);
      }
      const whereSql = `WHERE ${clauses.join(" AND ")}`;

      const [aggRes, rowsRes] = await Promise.all([
        pool.query(
          `SELECT
            COUNT(DISTINCT o.id)::int AS total_cod_orders,
            COALESCE(SUM(CASE WHEN o.order_status != 'CANCELLED' THEN o.total_centimes ELSE 0 END), 0)::bigint AS total_cod_non_cancelled_centimes,
            COALESCE(SUM(CASE WHEN s.cod_collection_status = 'PENDING_COLLECTION' THEN s.cod_requested_amount_centimes ELSE 0 END), 0)::bigint AS awaiting_collection_centimes,
            COALESCE(SUM(CASE WHEN s.cod_collection_status = 'COLLECTED_BY_COURIER' THEN s.cod_requested_amount_centimes ELSE 0 END), 0)::bigint AS collected_by_courier_centimes,
            COALESCE(SUM(CASE WHEN s.cod_collection_status = 'REMITTED_TO_MERCHANT' THEN s.cod_requested_amount_centimes ELSE 0 END), 0)::bigint AS remitted_to_merchant_centimes
          FROM orders o
          LEFT JOIN shipments s ON s.order_id = o.id
          ${whereSql}`,
          params,
        ),
        pool.query(
          `SELECT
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
          ${whereSql}
          ORDER BY o.created_at DESC
          LIMIT $${idx} OFFSET $${idx + 1}`,
          [...params, limit, offset],
        ),
      ]);

      const agg = aggRes.rows[0] || {};
      return {
        metrics: {
          totalCodOrders: Number(agg.total_cod_orders || 0),
          totalCodNonCancelledCentimes: Number(agg.total_cod_non_cancelled_centimes || 0),
          awaitingCollectionCentimes: Number(agg.awaiting_collection_centimes || 0),
          collectedByCourierCentimes: Number(agg.collected_by_courier_centimes || 0),
          remittedToMerchantCentimes: Number(agg.remitted_to_merchant_centimes || 0),
        },
        limit,
        offset,
        rows: rowsRes.rows.map((r) => ({
          ...r,
          total_centimes: Number(r.total_centimes),
          cod_requested_amount_centimes:
            r.cod_requested_amount_centimes !== null ? Number(r.cod_requested_amount_centimes) : null,
        })),
      };
    }

    default:
      return undefined;
  }
}
