#!/usr/bin/env node
/**
 * AFAF EL ASLI — Comprehensive PostgreSQL 16+ Multi-Connection Concurrency Suite (Phase 9)
 * Requires: `pg` driver + DATABASE_URL pointing to a migrated disposable PostgreSQL 16+ DB.
 *
 * Verifies ALL 12 required PostgreSQL concurrency scenarios using independent connections:
 *  1. Concurrent final-SKU reservation (strictly 1 winner)
 *  2. Concurrent order creation on final unit (no duplicate orders / overselling)
 *  3. Duplicate checkout idempotency (UNIQUE idempotency_key)
 *  4. Payment initialization idempotency (UNIQUE payment_attempts.idempotency_key)
 *  5. Concurrent payment notification processing (UNIQUE provider + provider_event_id)
 *  6. Shipment creation idempotency (UNIQUE shipments.idempotency_key)
 *  7. Concurrent outbox worker claims (SELECT ... FOR UPDATE SKIP LOCKED)
 *  8. Duplicate courier webhook handling (UNIQUE shipment_tracking_events provider_event_id)
 *  9. Reservation release & COD cancellation single-release stock consistency
 * 10. Concurrent audit_logs insertion
 * 11. Audit UPDATE rejection (AUDIT_LOG_IMMUTABLE trigger)
 * 12. Audit DELETE rejection (AUDIT_LOG_IMMUTABLE trigger)
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("ERROR: DATABASE_URL is required for PostgreSQL 16+ concurrency verification.");
    process.exit(1);
  }
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 12 });

  const catId = randomUUID();
  const prodId = randomUUID();
  const varId = randomUUID();
  const orderId = randomUUID();
  const payAttemptId = randomUUID();
  const providerId = randomUUID();
  const shipmentId = randomUUID();

  try {
    // Seed isolated disposable test entities (using valid CHECK-constrained slug 'abayas')
    const catRes = await pool.query(
      "INSERT INTO categories (id, slug) VALUES ($1, 'abayas') ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug RETURNING id",
      [catId],
    );
    const actualCatId = catRes.rows[0].id;
    await pool.query(
      "INSERT INTO products (id, category_id, slug, status, base_price_centimes) VALUES ($1, $2, $3, 'PUBLISHED', 1200000)",
      [prodId, actualCatId, `pg-conc-abaya-${prodId.slice(0, 8)}`],
    );
    await pool.query(
      "INSERT INTO product_variants (id, product_id, sku, color_code, color_name_ar, color_name_fr, abaya_size) VALUES ($1, $2, $3, 'bordeaux', 'خمري', 'Bordeaux', 44)",
      [varId, prodId, `AFAF-PG-${varId.slice(0, 8)}`],
    );
    await pool.query("INSERT INTO variant_inventory (variant_id, on_hand, reserved) VALUES ($1, 1, 0)", [varId]);

    // 1 & 2. Concurrent final-SKU reservation + order creation (5 independent connections)
    async function attemptReserveAndOrder(idx) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const upd = await client.query(
          "UPDATE variant_inventory SET reserved = reserved + 1 WHERE variant_id = $1 AND (on_hand - reserved) >= 1 RETURNING on_hand, reserved",
          [varId],
        );
        if (upd.rowCount !== 1) {
          await client.query("ROLLBACK");
          return "INSUFFICIENT_STOCK";
        }
        await client.query(
          `INSERT INTO orders (
            id, public_reference, idempotency_key, locale, payment_method, order_status, payment_status,
            subtotal_centimes, delivery_fee_centimes, total_centimes,
            customer_name_snapshot, customer_phone_snapshot, wilaya_code_snapshot,
            commune_snapshot, address_snapshot, delivery_service_type,
            cgv_accepted_version, cgv_accepted_at
          ) VALUES (
            $1, $2, $3, 'ar', 'COD', 'PENDING_CONFIRMATION', 'UNPAID',
            1200000, 50000, 1250000,
            'عميلة اختبار', '+213550000001', '16',
            'الجزائر الوسطى', 'شارع اختبار 1', 'HOME',
            'v1.0', NOW()
          )`,
          [orderId, `AFAF-PG-${orderId.slice(0, 8)}`, `ord-idem-${orderId}-${idx}`],
        );
        await client.query(
          "INSERT INTO stock_reservations (id, variant_id, order_id, quantity, status, expires_at, idempotency_key) VALUES ($1, $2, $3, 1, 'ACTIVE', NOW() + INTERVAL '30 minutes', $4)",
          [randomUUID(), varId, orderId, `res-idem-${orderId}`],
        );
        await client.query("COMMIT");
        return "WON";
      } catch (err) {
        await client.query("ROLLBACK");
        if (err.code === "23505") return "DUPLICATE_BLOCKED";
        throw err;
      } finally {
        client.release();
      }
    }

    const ordResults = await Promise.all([1, 2, 3, 4, 5].map((i) => attemptReserveAndOrder(i)));
    assert.equal(ordResults.filter((r) => r === "WON").length, 1);

    // 3. Duplicate checkout idempotency (3 concurrent identical idempotency_keys)
    const dupCheckoutKey = `dup-checkout-${randomUUID()}`;
    const dupOrderRes = await Promise.all(
      [1, 2, 3].map(async (i) => {
        try {
          await pool.query(
            `INSERT INTO orders (
              id, public_reference, idempotency_key, locale, payment_method, order_status, payment_status,
              subtotal_centimes, delivery_fee_centimes, total_centimes,
              customer_name_snapshot, customer_phone_snapshot, wilaya_code_snapshot,
              commune_snapshot, address_snapshot, delivery_service_type,
              cgv_accepted_version, cgv_accepted_at
            ) VALUES (
              $1, $2, $3, 'ar', 'COD', 'PENDING_CONFIRMATION', 'UNPAID',
              1200000, 50000, 1250000,
              'عميلة اختبار', '+213550000001', '16',
              'الجزائر الوسطى', 'شارع اختبار 1', 'HOME',
              'v1.0', NOW()
            )`,
            [randomUUID(), `AFAF-DUP-${i}-${randomUUID().slice(0, 6)}`, dupCheckoutKey],
          );
          return "INSERTED";
        } catch (err) {
          if (err.code === "23505") return "UNIQUE_BLOCKED";
          throw err;
        }
      }),
    );
    assert.equal(dupOrderRes.filter((r) => r === "INSERTED").length, 1);

    // 4. Payment initialization idempotency
    const payIdem = `pay-idem-${randomUUID()}`;
    const payInitRes = await Promise.all(
      [1, 2, 3].map(async (i) => {
        try {
          await pool.query(
            "INSERT INTO payment_attempts (id, order_id, provider, method, idempotency_key, amount_centimes, currency_code, status) VALUES ($1, $2, 'test_pg', 'CIB', $3, 1250000, 'DZD', 'CREATED')",
            [i === 1 ? payAttemptId : randomUUID(), orderId, payIdem],
          );
          return "CREATED";
        } catch (err) {
          if (err.code === "23505") return "UNIQUE_BLOCKED";
          throw err;
        }
      }),
    );
    assert.equal(payInitRes.filter((r) => r === "CREATED").length, 1);
    const actualPayRow = await pool.query("SELECT id FROM payment_attempts WHERE idempotency_key = $1", [payIdem]);
    const winnerPayId = actualPayRow.rows[0].id;

    // 5. Concurrent payment notification processing (duplicate provider_event_id blocked)
    const payEventId = `evt-${randomUUID()}`;
    const payEvtRes = await Promise.all(
      [1, 2, 3].map(async () => {
        try {
          await pool.query(
            "INSERT INTO payment_events (id, payment_attempt_id, provider, provider_event_id, event_type, signature_verified, payload_redacted_json) VALUES ($1, $2, 'test_pg', $3, 'SUCCEEDED', true, '{}'::jsonb)",
            [randomUUID(), winnerPayId, payEventId],
          );
          return "RECORDED";
        } catch (err) {
          if (err.code === "23505") return "DUPLICATE_BLOCKED";
          throw err;
        }
      }),
    );
    assert.equal(payEvtRes.filter((r) => r === "RECORDED").length, 1);

    // 6. Shipment creation idempotency + 8. Duplicate courier webhook handling
    await pool.query("INSERT INTO delivery_providers (id, code, name, is_active) VALUES ($1, $2, 'PG Test Courier', true)", [
      providerId,
      `pg-courier-${providerId.slice(0, 8)}`,
    ]);
    const shipIdem = `ship-idem-${randomUUID()}`;
    const shipRes = await Promise.all(
      [1, 2, 3].map(async (i) => {
        try {
          await pool.query(
            "INSERT INTO shipments (id, order_id, provider_id, service_type, status, fee_centimes, idempotency_key) VALUES ($1, $2, $3, 'HOME', 'CREATED', 50000, $4)",
            [i === 1 ? shipmentId : randomUUID(), orderId, providerId, shipIdem],
          );
          return "CREATED";
        } catch (err) {
          if (err.code === "23505") return "UNIQUE_BLOCKED";
          throw err;
        }
      }),
    );
    assert.equal(shipRes.filter((r) => r === "CREATED").length, 1);
    const winnerShipId = (await pool.query("SELECT id FROM shipments WHERE idempotency_key = $1", [shipIdem])).rows[0].id;

    const courierEvtId = `cevt-${randomUUID()}`;
    const courierEvtRes = await Promise.all(
      [1, 2, 3].map(async () => {
        try {
          await pool.query(
            "INSERT INTO shipment_tracking_events (id, shipment_id, provider_code, provider_event_id, source, normalized_status, event_occurred_at) VALUES ($1, $2, 'test_pg', $3, 'WEBHOOK', 'IN_TRANSIT', NOW())",
            [randomUUID(), winnerShipId, courierEvtId],
          );
          return "RECORDED";
        } catch (err) {
          if (err.code === "23505") return "DUPLICATE_BLOCKED";
          throw err;
        }
      }),
    );
    assert.equal(courierEvtRes.filter((r) => r === "RECORDED").length, 1);

    // 7. Concurrent outbox worker claim using FOR UPDATE SKIP LOCKED
    const notifId = randomUUID();
    await pool.query(
      "INSERT INTO notifications (id, channel, category, template_code, locale, recipient, status, idempotency_key) VALUES ($1, 'EMAIL', 'TRANSACTIONAL', 'order_created', 'ar', 'test@afaf.local', 'QUEUED', $2)",
      [notifId, `pg-outbox-${notifId}`],
    );
    const claimRes = await Promise.all(
      [1, 2, 3].map(async () => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const sel = await client.query("SELECT id FROM notifications WHERE id = $1 AND status = 'QUEUED' FOR UPDATE SKIP LOCKED", [notifId]);
          if (sel.rowCount === 1) {
            await client.query("UPDATE notifications SET status = 'SENDING' WHERE id = $1", [notifId]);
            await client.query("COMMIT");
            return "CLAIMED";
          }
          await client.query("ROLLBACK");
          return "SKIPPED";
        } finally {
          client.release();
        }
      }),
    );
    assert.equal(claimRes.filter((r) => r === "CLAIMED").length, 1);

    // 9. Concurrent COD cancellation & single-release reservation consistency (strictly 1 release)
    const releaseRes = await Promise.all(
      [1, 2, 3].map(async () => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const rel = await client.query(
            "UPDATE stock_reservations SET status = 'RELEASED' WHERE order_id = $1 AND status = 'ACTIVE' RETURNING variant_id, quantity",
            [orderId],
          );
          if (rel.rowCount === 1) {
            await client.query("UPDATE variant_inventory SET reserved = reserved - $1 WHERE variant_id = $2", [
              rel.rows[0].quantity,
              rel.rows[0].variant_id,
            ]);
            await client.query("UPDATE orders SET order_status = 'CANCELLED' WHERE id = $1", [orderId]);
            await client.query("COMMIT");
            return "RELEASED_ONCE";
          }
          await client.query("ROLLBACK");
          return "ALREADY_RELEASED";
        } finally {
          client.release();
        }
      }),
    );
    assert.equal(releaseRes.filter((r) => r === "RELEASED_ONCE").length, 1);
    const invFinal = await pool.query("SELECT on_hand, reserved FROM variant_inventory WHERE variant_id = $1", [varId]);
    assert.deepEqual(invFinal.rows[0], { on_hand: 1, reserved: 0 });

    // 10, 11, 12. Concurrent audit insertion + UPDATE/DELETE rejection
    const auditIds = [randomUUID(), randomUUID(), randomUUID()];
    await Promise.all(
      auditIds.map((aid) =>
        pool.query(
          "INSERT INTO audit_logs (id, actor_type, action, entity_type, entity_id, outcome) VALUES ($1, 'SYSTEM', 'PG_CONC_AUDIT', 'audit_logs', $2, 'SUCCESS')",
          [aid, aid],
        ),
      ),
    );
    await assert.rejects(() => pool.query("UPDATE audit_logs SET action = 'HACK' WHERE id = $1", [auditIds[0]]), /AUDIT_LOG_IMMUTABLE/);
    await assert.rejects(() => pool.query("DELETE FROM audit_logs WHERE id = $1", [auditIds[0]]), /AUDIT_LOG_IMMUTABLE/);

    console.log("PASS: All 12 PostgreSQL 16+ multi-connection concurrency & immutability scenarios verified.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
