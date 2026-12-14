import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { PostgresTransactionalEngine } from "../src/db/postgres-engine.mjs";
import { isUuid, normalizeUuid, withTransaction } from "../src/db/pg/pg-utils.mjs";

function createMockPool(responder) {
  const queries = [];
  const txEvents = [];
  const makeQuery = (target) => async (sql, params = []) => {
    const cleanSql = String(sql).replace(/\s+/g, " ").trim();
    queries.push({ target, sql: cleanSql, params });
    if (cleanSql === "BEGIN" || cleanSql === "COMMIT" || cleanSql === "ROLLBACK") {
      txEvents.push(cleanSql);
      return { rowCount: 0, rows: [] };
    }
    const res = await responder(cleanSql, params);
    return res || { rowCount: 0, rows: [] };
  };

  const pool = {
    queries,
    txEvents,
    query: makeQuery("pool"),
    async connect() {
      return {
        query: makeQuery("client"),
        release() {},
      };
    },
  };
  return pool;
}

function makeEngine(responder) {
  const pool = createMockPool(responder);
  const engine = new PostgresTransactionalEngine({
    databaseUrl: "postgresql://afaf:secret@localhost:5432/afaf_test",
    poolFactory: () => pool,
  });
  return { engine, pool };
}

test("Phase 2 pg-utils: UUID validation, deterministic normalization, and transaction lifecycle", async () => {
  const valid = "11111111-2222-4333-8444-555555555555";
  assert.equal(isUuid(valid), true);
  assert.equal(isUuid("not-a-uuid"), false);
  assert.equal(normalizeUuid(valid.toUpperCase()), valid);

  const mapped1 = normalizeUuid("prod-abaya-01");
  const mapped2 = normalizeUuid("prod-abaya-01");
  assert.equal(isUuid(mapped1), true);
  assert.equal(mapped1, mapped2);
  assert.notEqual(mapped1, normalizeUuid("prod-abaya-02"));

  // Commit path
  const okPool = createMockPool(async () => ({ rowCount: 1, rows: [{ ok: true }] }));
  const okOut = await withTransaction(okPool, async (client) => {
    await client.query("SELECT 1");
    return { saved: true };
  });
  assert.deepEqual(okOut, { saved: true });
  assert.deepEqual(okPool.txEvents, ["BEGIN", "COMMIT"]);

  // Rollback on business error object
  const bizPool = createMockPool(async () => ({ rowCount: 0, rows: [] }));
  const bizOut = await withTransaction(bizPool, async () => ({ error: "CONFLICT", statusCode: 409 }));
  assert.equal(bizOut.error, "CONFLICT");
  assert.deepEqual(bizPool.txEvents, ["BEGIN", "ROLLBACK"]);

  // Rollback on thrown exception
  const errPool = createMockPool(async () => ({ rowCount: 0, rows: [] }));
  await assert.rejects(
    () =>
      withTransaction(errPool, async () => {
        throw new Error("DB_BOOM");
      }),
    /DB_BOOM/,
  );
  assert.deepEqual(errPool.txEvents, ["BEGIN", "ROLLBACK"]);
});

test("Phase 2 Parity Audit: all 72 SQLite worker commands are ported to PostgresTransactionalEngine", async () => {
  const dbDir = path.resolve(process.cwd(), "src/db");
  const pyFiles = fs.readdirSync(dbDir).filter((f) => f.startsWith("sqlite_") && f.endsWith(".py"));
  const allCommands = new Set();
  for (const file of pyFiles) {
    const content = fs.readFileSync(path.join(dbDir, file), "utf8");
    for (const m of content.matchAll(/["']([a-z0-9_]+)["']\s*:\s*cmd_/g)) {
      allCommands.add(m[1]);
    }
  }
  assert.equal(allCommands.size, 72);

  // Verify none of the 72 commands throw PG_COMMAND_NOT_YET_PORTED
  const { engine } = makeEngine(async () => ({ rowCount: 0, rows: [] }));
  for (const cmd of allCommands) {
    try {
      await engine.run(cmd, {});
    } catch (err) {
      assert.notEqual(
        err.code,
        "PG_COMMAND_NOT_YET_PORTED",
        `Command '${cmd}' is still unported in PostgresTransactionalEngine`,
      );
    }
  }

  // Unknown commands still return 501 PG_COMMAND_NOT_YET_PORTED
  await assert.rejects(
    () => engine.run("non_existent_command_xyz", {}),
    (err) => err.code === "PG_COMMAND_NOT_YET_PORTED" && err.statusCode === 501,
  );
});

test("Phase 2 Core/Catalog/Geo handlers: wilayas, communes, sync, delivery quotes, addresses, stock", async () => {
  const { engine, pool } = makeEngine(async (sql) => {
    if (sql.includes("SELECT id FROM delivery_providers WHERE code")) return { rowCount: 1, rows: [{ id: normalizeUuid("prov-yalidine") }] };
    if (sql.includes("SELECT id FROM categories WHERE slug")) return { rowCount: 1, rows: [{ id: normalizeUuid("cat-abayas") }] };
    if (sql.includes("FROM algeria_wilayas")) {
      return { rowCount: 1, rows: [{ code: "16", name_ar: "الجزائر", name_fr: "Alger" }] };
    }
    if (sql.includes("FROM algeria_communes")) {
      return { rowCount: 1, rows: [{ code: "1601", wilaya_code: "16", name_ar: "الجزائر الوسطى", name_fr: "Alger Centre" }] };
    }
    if (sql.includes("FROM delivery_zones")) {
      return {
        rowCount: 1,
        rows: [
          {
            provider_code: "yalidine",
            provider_name: "Yalidine",
            supports_home: true, home_serviceable: true,
            stop_desk_serviceable: true,
            stop_desk_office_name: "Alger Centre",
            home_fee_centimes: "60000",
            stop_desk_fee_centimes: "40000",
            estimated_days_min: 1,
            estimated_days_max: 2,
          },
        ],
      };
    }
    if (sql.includes("FROM addresses WHERE customer_id")) {
      return { rowCount: 1, rows: [{ id: normalizeUuid("addr-1"), wilaya_code: "16", is_default: true }] };
    }
    if (sql.includes("INSERT INTO addresses")) {
      return { rowCount: 1, rows: [{ id: normalizeUuid("addr-new"), wilaya_code: "16", is_default: true }] };
    }
    if (sql.includes("JOIN variant_inventory")) {
      return { rowCount: 1, rows: [{ variant_id: normalizeUuid("var-1"), sku: "SKU-1", on_hand: 5, reserved: 2, available: 3 }] };
    }
    return { rowCount: 1, rows: [] };
  });

  const geo = await engine.run("import_geo", {
    wilayas: [{ code: "16", nameAr: "الجزائر", nameFr: "Alger", isActive: true }],
    communes: [{ code: "1601", wilayaCode: "16", nameAr: "الجزائر الوسطى", nameFr: "Alger Centre", isActive: true }],
  });
  assert.equal(geo.wilayasImported, 1);
  assert.equal(geo.communesImported, 1);

  const wilayas = await engine.run("list_wilayas", {});
  assert.equal(wilayas.wilayas.length, 1);

  const communes = await engine.run("list_communes", { wilayaCode: "16" });
  assert.equal(communes.communes.length, 1);

  const syncCat = await engine.run("sync_catalog_item", {
    category: { id: "cat-abayas", slug: "abayas", nameAr: "عبايات", nameFr: "Abayas" },
    product: { id: "prod-1", categorySlug: "abayas", slug: "royal-abaya", basePriceCentimes: 1200000, status: "PUBLISHED" },
    variants: [{ id: "var-1", sku: "SKU-1", colorCode: "WINE", colorNameAr: "خمري", colorNameFr: "Bordeaux", abayaSize: 44, initialOnHand: 5 }],
  });
  assert.equal(syncCat.ok, true);

  const syncActor = await engine.run("sync_actor", {
    customer: { id: "cust-1", phoneE164: "+213555000111", fullName: "Amina" },
  });
  assert.equal(syncActor.ok, true);

  const delUpsert = await engine.run("delivery_upsert", {
    provider: { code: "yalidine", name: "Yalidine", isActive: true },
    zones: [{ wilayaCode: "16", communeCode: "*", communeName: "Alger", homeServiceable: true, homeFeeCentimes: 60000, isActive: true }],
  });
  assert.equal(delUpsert.ok, true);

  const quotes = await engine.run("delivery_quote", { wilayaCode: "16", communeCode: "1601" });
  assert.equal(quotes.options[0].feeCentimes, 60000);

  const addrList = await engine.run("address_list", { customerId: "cust-1" });
  assert.equal(addrList.addresses.length, 1);

  const addrCreate = await engine.run("address_create", {
    customerId: "cust-1",
    address: {
      recipientName: "Amina",
      phoneE164: "+213555000111",
      wilayaCode: "16",
      communeCode: "1601",
      streetLine: "Rue Didouche Mourad",
      isDefault: true,
    },
  });
  assert.equal(addrCreate.address.wilaya_code, "16");

  const stock = await engine.run("get_variant_stock", { variantId: "var-1" });
  assert.equal(stock.stock.available, 3);
  assert.ok(pool.queries.some((q) => q.sql.includes("INSERT INTO delivery_providers")));
});

test("Phase 2 Orders handlers: COD creation with FOR UPDATE, confirmation, and single-release cancellation", async () => {
  const orderId = normalizeUuid("ord-1");
  const varId = normalizeUuid("var-1");
  let orderStatus = "PENDING_CONFIRMATION";

  const { engine, pool } = makeEngine(async (sql) => {
    if (sql.includes("SELECT id FROM orders WHERE idempotency_key")) return { rowCount: 0, rows: [] };
    if (sql.includes("FROM algeria_communes WHERE code")) {
      return { rowCount: 1, rows: [{ code: "1601", wilaya_code: "16", name_ar: "الجزائر", name_fr: "Alger" }] };
    }
    if (sql.includes("FROM delivery_zones")) {
      return {
        rowCount: 1,
        rows: [{ provider_code: "yalidine", provider_name: "Yalidine", supports_home: true, home_serviceable: true, home_fee_centimes: 60000, stop_desk_serviceable: false, estimated_days_min: 1, estimated_days_max: 2, config_version: 1 }],
      };
    }
    if (sql.includes("FOR UPDATE OF inv")) {
      return {
        rowCount: 1,
        rows: [
          {
            variant_id: varId,
            product_id: normalizeUuid("prod-1"),
            sku: "SKU-1",
            color_name_ar: "خمري",
            color_name_fr: "Bordeaux",
            abaya_size: 44,
            price_override_centimes: null,
            variant_active: true,
            base_price_centimes: 1200000,
            product_status: "PUBLISHED",
            slug: "royal-abaya",
            name_ar: "عباية",
            name_fr: "Abaya",
            on_hand: 5,
            reserved: 0,
          },
        ],
      };
    }
    if (sql.includes("SELECT * FROM orders WHERE id = $1")) {
      return {
        rowCount: 1,
        rows: [{ id: orderId, public_reference: "AFAF-TEST01", order_status: orderStatus, payment_method: "COD", total_centimes: 1260000 }],
      };
    }
    if (sql.includes("FROM orders WHERE public_reference = $1")) {
      return {
        rowCount: 1,
        rows: [{ id: orderId, public_reference: "AFAF-TEST01", order_status: orderStatus, payment_method: "COD", guest_access_token_hash: "hash123" }],
      };
    }
    if (sql.includes("FROM stock_reservations WHERE order_id = $1 AND status = 'ACTIVE' FOR UPDATE")) {
      return { rowCount: 1, rows: [{ id: normalizeUuid("resv-1"), variant_id: varId, quantity: 1 }] };
    }
    if (sql.includes("FROM variant_inventory WHERE variant_id = $1 FOR UPDATE")) {
      return { rowCount: 1, rows: [{ on_hand: 5, reserved: 1 }] };
    }
    return { rowCount: 1, rows: [] };
  });

  const created = await engine.run("order_create_cod_tx", {
    idempotencyKey: "idem-ord-1",
    locale: "ar",
    customerId: "cust-1",
    cartItems: [{ variantId: "var-1", quantity: 1 }],
    expectedUnitPrices: { "var-1": 1200000, [varId]: 1200000 },
    address: {
      recipientName: "Amina",
      phoneE164: "+213555000111",
      wilayaCode: "16",
      communeCode: "1601",
      streetLine: "Rue 1",
    },
    deliveryServiceType: "HOME",
    publicReference: "AFAF-TEST01",
    cgvVersion: "v1.0",
    privacyVersion: "v1.0",
  });
  assert.equal(created.error, undefined, JSON.stringify(created));
  assert.equal(created.idempotentReplay, false);
  assert.ok(pool.queries.some((q) => q.sql.includes("FOR UPDATE OF inv")));

  const guestView = await engine.run("order_get_guest", {
    publicReference: "AFAF-TEST01",
    guestAccessTokenHash: "hash123",
  });
  assert.equal(guestView.order.public_reference, "AFAF-TEST01");

  const confirmed = await engine.run("order_confirm_cod_tx", {
    orderId: "ord-1",
    staffId: "staff-1",
    notes: "Confirmed by phone",
  });
  assert.equal(confirmed.order.public_reference, "AFAF-TEST01");

  const cancelled = await engine.run("order_cancel_cod_tx", {
    orderId: "ord-1",
    staffId: "staff-1",
    reason: "Customer cancelled",
  });
  assert.equal(cancelled.alreadyCancelled, false);
  assert.ok(pool.queries.some((q) => q.sql.includes("movement_type") || q.sql.includes("'RELEASE'")));
});

test("Phase 2 Payments, Shipments, Notifications, Admin & Reports handlers execute cleanly", async () => {
  const { engine } = makeEngine(async (sql) => {
    if (sql.includes("FROM orders WHERE public_reference")) {
      return {
        rowCount: 1,
        rows: [
          {
            id: normalizeUuid("ord-1"),
            public_reference: "AFAF-TEST01",
            order_status: "CONFIRMED",
            payment_method: "COD",
            payment_status: "UNPAID",
            total_centimes: 1260000,
            delivery_fee_centimes: 60000,
            delivery_service_type: "HOME",
            wilaya_code_snapshot: "16",
            commune_snapshot: "Alger",
            address_snapshot: "Rue 1",
            locale: "ar",
            customer_id: normalizeUuid("cust-1"),
            customer_email_snapshot: "a@example.com",
            customer_phone_snapshot: "+213555000111",
            guest_access_token_hash: "tokhash",
          },
        ],
      };
    }
    if (sql.includes("SELECT id FROM shipments WHERE idempotency_key")) return { rowCount: 0, rows: [] };
    if (sql.includes("SELECT id FROM shipments WHERE order_id")) return { rowCount: 0, rows: [] };
    if (sql.includes("SELECT * FROM shipments WHERE id = $1")) {
      return {
        rowCount: 1,
        rows: [{ id: normalizeUuid("ship-1"), order_id: normalizeUuid("ord-1"), status: "READY_FOR_PICKUP", cod_collection_status: "PENDING_COLLECTION" }],
      };
    }
    if (sql.includes("INSERT INTO notifications")) {
      return { rowCount: 1, rows: [{ id: normalizeUuid("n-1"), status: "QUEUED" }] };
    }
    if (sql.includes("FROM notifications WHERE id = $1")) {
      return { rowCount: 1, rows: [{ id: normalizeUuid("n-1"), status: "QUEUED", attempts: 0, max_attempts: 3 }] };
    }
    if (sql.includes("FROM staff_users WHERE id = $1 FOR UPDATE")) {
      return { rowCount: 1, rows: [{ id: normalizeUuid("staff-1"), email: "owner@afaf.dz", is_active: true }] };
    }
    if (sql.includes("SELECT r.code FROM staff_user_roles")) {
      return { rowCount: 1, rows: [{ code: "OWNER_SUPER_ADMIN" }] };
    }
    if (sql.includes("COUNT(DISTINCT su.id)")) {
      return { rowCount: 1, rows: [{ cnt: 0 }] };
    }
    if (sql.includes("FROM content_pages WHERE id = $1 FOR UPDATE")) {
      return { rowCount: 1, rows: [{ id: normalizeUuid("page-1"), status: "PENDING_LEGAL_REVIEW", requires_legal_approval: true, legal_approved_at: null, version: 1 }] };
    }
    return { rowCount: 0, rows: [] };
  });

  // Shipment create
  const ship = await engine.run("shipment_create_tx", {
    orderReference: "AFAF-TEST01",
    idempotencyKey: "ship-idem-1",
    providerCode: "yalidine",
    publicTrackingReference: "TRK-001",
    staffId: "staff-1",
    enqueueNotification: true,
  });
  assert.equal(ship.idempotentReplay, false);

  // Notification enqueue blocks promotional
  const promoBlocked = await engine.run("notif_enqueue_tx", {
    category: "MARKETING",
    channel: "EMAIL",
    templateCode: "PROMO",
    locale: "ar",
    recipient: "a@example.com",
    idempotencyKey: "n-promo",
  });
  assert.equal(promoBlocked.error, "PROMOTIONAL_BLOCKED_PHASE6");

  // Notification enqueue transactional succeeds
  const enq = await engine.run("notif_enqueue_tx", {
    category: "TRANSACTIONAL",
    channel: "EMAIL",
    templateCode: "ORDER_CONFIRMED",
    locale: "ar",
    recipient: "a@example.com",
    idempotencyKey: "n-tx-1",
  });
  assert.equal(enq.duplicate, false);

  // Last Super Admin protection
  const superGuard = await engine.run("admin_staff_update_roles_tx", {
    targetStaffId: "staff-1",
    roles: ["ADMIN"],
    actorStaffId: "staff-1",
  });
  assert.equal(superGuard.error, "LAST_SUPER_ADMIN_PROTECTED");
  assert.equal(superGuard.statusCode, 409);

  // CMS legal approval gate
  const legalGate = await engine.run("cms_publish_tx", {
    pageId: "page-1",
    staffId: "staff-1",
    legalApproved: false,
  });
  assert.equal(legalGate.error, "LEGAL_APPROVAL_REQUIRED");
  assert.equal(legalGate.statusCode, 409);

  // Dashboard summary & all 7 reports
  const dash = await engine.run("admin_dashboard_summary", {});
  assert.ok("orders" in dash && "revenueAndPayments" in dash && "inventory" in dash);

  for (const repCmd of [
    "admin_report_sales",
    "admin_report_products",
    "admin_report_inventory",
    "admin_report_orders",
    "admin_report_delivery",
    "admin_report_customers",
    "admin_report_payments",
    "admin_report_cod",
  ]) {
    const rep = await engine.run(repCmd, {});
    assert.ok("metrics" in rep && "rows" in rep, `Report ${repCmd} should return metrics and rows`);
  }
});
