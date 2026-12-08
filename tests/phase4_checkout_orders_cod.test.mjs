import test from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

import { normalizeAlgerianPhone, VERIFIED_ALGERIA_WILAYAS } from "../src/lib/geo/algeria.mjs";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";
import { ROLES } from "../src/lib/security/rbac.mjs";
import { createFoundationApp } from "../src/server/app.mjs";

function extractCookie(res, name) {
  const raw = res.headers.get("set-cookie") || "";
  const match = raw.match(new RegExp(`${name}=[^;]+`));
  if (!match) throw new Error(`Cookie ${name} not found in Set-Cookie: ${raw}`);
  return match[0];
}

const VERIFIED_TEST_COMMUNES = [
  {
    code: "1601",
    wilayaCode: "16",
    nameAr: "الجزائر الوسطى",
    nameFr: "Alger Centre",
    datasetSource: "JORADP Loi 26-06 Test Fixture",
    datasetVersion: "DZ-2026.06-TEST",
  },
  {
    code: "3101",
    wilayaCode: "31",
    nameAr: "وهران",
    nameFr: "Oran",
    datasetSource: "JORADP Loi 26-06 Test Fixture",
    datasetVersion: "DZ-2026.06-TEST",
  },
  {
    code: "6001",
    wilayaCode: "60",
    nameAr: "بريكة",
    nameFr: "Barika",
    datasetSource: "JORADP Loi 26-06 Test Fixture",
    datasetVersion: "DZ-2026.06-TEST",
  },
];

async function createPhase4TestHarness() {
  const dbPath = join(tmpdir(), `afaf-p4-test-${randomBytes(6).toString("hex")}.sqlite`);
  const catalog = new CatalogRepository({
    initialProducts: [
      {
        id: "p4-abaya",
        slug: "abaya-p4-test",
        categorySlug: "abayas",
        status: "PUBLISHED",
        basePriceCentimes: 1200000,
        translations: {
          ar: { name: "عباءة اختبار مرحلة 4", description: "وصف اختباري" },
          fr: { name: "Abaya Test Phase 4", description: "Description test" },
        },
        variants: [
          {
            id: "v4-last",
            sku: "AFAF-P4-LAST-44",
            colorCode: "bordeaux",
            colorNameAr: "خمري",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 1,
            reserved: 0,
          },
          {
            id: "v4-multi",
            sku: "AFAF-P4-MULTI-46",
            colorCode: "noir",
            colorNameAr: "أسود",
            colorNameFr: "Noir",
            abayaSize: 46,
            onHand: 5,
            reserved: 0,
          },
        ],
      },
      {
        id: "p4-hijab",
        slug: "hijab-p4-test",
        categorySlug: "hijabs",
        status: "PUBLISHED",
        basePriceCentimes: 300000,
        translations: {
          ar: { name: "حجاب اختبار مرحلة 4", description: "وصف اختباري" },
          fr: { name: "Hijab Test Phase 4", description: "Description test" },
        },
        variants: [
          {
            id: "v4-hijab",
            sku: "AFAF-P4-HJ-CHP",
            colorCode: "champagne",
            colorNameAr: "شامبانيا",
            colorNameFr: "Champagne",
            abayaSize: null,
            attributes: { dimensions: "190x75cm" },
            onHand: 3,
            reserved: 0,
          },
        ],
      },
    ],
  });

  const staffDirectory = [
    {
      id: "staff-order-1",
      email: "orders@afaf-test.local",
      plainPasswordForTest: "OrderStrongPass#2026!",
      isActive: true,
      roles: [ROLES.ORDER_MANAGER],
    },
    {
      id: "staff-inv-1",
      email: "inv@afaf-test.local",
      plainPasswordForTest: "InvStrongPass#2026!",
      isActive: true,
      roles: [ROLES.INVENTORY_MANAGER],
    },
  ];
  const customerDirectory = [
    {
      id: "cust-p4-a",
      email: "amina-p4@customer.local",
      plainPasswordForTest: "AminaStrongPass#2026!",
      isActive: true,
    },
    {
      id: "cust-p4-b",
      email: "sara-p4@customer.local",
      plainPasswordForTest: "SaraStrongPass#2026!",
      isActive: true,
    },
  ];

  const server = createFoundationApp({
    catalogRepository: catalog,
    staffDirectory,
    customerDirectory,
    dbPath,
  });

  await server.checkoutService.ensureInitialized();
  await server.checkoutService.importVerifiedCommunes(VERIFIED_TEST_COMMUNES);
  for (const s of staffDirectory) await server.checkoutService.syncActorToDb("STAFF", s);
  for (const c of customerDirectory) await server.checkoutService.syncActorToDb("CUSTOMER", c);

  // Configure verified delivery provider ONLY for Wilaya 16 (Alger Centre: HOME + STOP_DESK)
  // Leave Wilaya 31 (Oran) & 60 (Barika) unconfigured to test unserviceable rejection!
  await server.checkoutService.configureDeliveryProvider({
    actorStaff: { sub: "staff-order-1", isActive: true, roles: [ROLES.ORDER_MANAGER] },
    provider: {
      code: "verified_test_courier",
      name: "Verified Test Courier DZ",
      supportsHome: true,
      supportsStopDesk: true,
      isActive: true,
      configVersion: "2026.12-v1",
    },
    zones: [
      {
        wilayaCode: "16",
        communeCode: "1601",
        communeName: "Alger Centre",
        homeServiceable: true,
        homeFeeCentimes: 60000,
        stopDeskServiceable: true,
        stopDeskFeeCentimes: 40000,
        stopDeskOfficeName: "Bureau Alger Centre (Test)",
        stopDeskAddress: "Rue Didouche Mourad",
        estimatedDaysMin: 1,
        estimatedDaysMax: 2,
        isActive: true,
      },
    ],
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function cleanup() {
    await new Promise((resolve) => server.close(resolve));
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        rmSync(`${dbPath}${suffix}`, { force: true });
      } catch {
        // ignore
      }
    }
  }

  return { server, baseUrl, catalog, cleanup };
}

test("Algeria 69-wilaya dataset (Law 26-06) and Algerian phone normalizer", () => {
  assert.equal(VERIFIED_ALGERIA_WILAYAS.length, 69);
  assert.equal(VERIFIED_ALGERIA_WILAYAS[58].code, "59");
  assert.equal(VERIFIED_ALGERIA_WILAYAS[58].isTransitionWilaya, true);
  assert.equal(VERIFIED_ALGERIA_WILAYAS[68].code, "69");

  assert.equal(normalizeAlgerianPhone("0550 12 34 56"), "+213550123456");
  assert.equal(normalizeAlgerianPhone("+213 661-23-45-67"), "+213661234567");
  assert.equal(normalizeAlgerianPhone("00213770123456"), "+213770123456");
  assert.equal(normalizeAlgerianPhone("021 12 34 56"), "+21321123456");
  assert.throws(() => normalizeAlgerianPhone("12345"));
  assert.throws(() => normalizeAlgerianPhone("+33612345678"));
});

test("Checkout validation: empty cart, consent, CIB disabled, invalid wilaya/commune, unserviceable zone, price change, forged totals", async () => {
  const { baseUrl, cleanup } = await createPhase4TestHarness();
  try {
    // 1. Geo API returns 69 wilayas & rejects mismatched wilaya/commune on quote
    const wilayasRes = await (await fetch(`${baseUrl}/api/geo/wilayas`)).json();
    assert.equal(wilayasRes.wilayas.length, 69);

    const badQuote = await fetch(`${baseUrl}/api/delivery/quotes?wilaya=16&commune=3101`);
    assert.equal(badQuote.status, 400);

    // Unconfigured wilaya 31 returns serviceable: false
    const unservQuote = await (await fetch(`${baseUrl}/api/delivery/quotes?wilaya=31&commune=3101`)).json();
    assert.equal(unservQuote.serviceable, false);
    assert.equal(unservQuote.options.length, 0);

    // Configured wilaya 16 returns HOME + STOP_DESK verified fees
    const okQuote = await (await fetch(`${baseUrl}/api/delivery/quotes?wilaya=16&commune=1601`)).json();
    assert.equal(okQuote.serviceable, true);
    assert.equal(okQuote.options.length, 2);

    // 2. Add item to guest cart
    const addRes = await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId: "v4-multi", quantity: 2 }),
    });
    const guestCookie = extractCookie(addRes, "afaf_guest_cart");

    const basePayload = {
      idempotencyKey: "val-check-0001",
      paymentMethod: "COD",
      deliveryServiceType: "HOME",
      acceptTerms: true,
      acceptPrivacy: true,
      address: {
        recipientName: "Amina Test",
        phone: "0550123456",
        wilayaCode: "16",
        communeCode: "1601",
        streetLine: "12 Rue Didouche Mourad",
      },
    };

    // Missing consent -> 400
    const noConsent = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCookie },
      body: JSON.stringify({ ...basePayload, acceptTerms: false }),
    });
    assert.equal(noConsent.status, 400);

    // CIB payment disabled in Phase 4 -> 400
    const cibBlocked = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCookie },
      body: JSON.stringify({ ...basePayload, paymentMethod: "CIB" }),
    });
    assert.equal(cibBlocked.status, 400);

    // Unserviceable location (Oran 31) -> 409
    const unservOrder = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCookie },
      body: JSON.stringify({
        ...basePayload,
        address: { ...basePayload.address, wilayaCode: "31", communeCode: "3101" },
      }),
    });
    assert.equal(unservOrder.status, 409);

    // Price changed during checkout -> 409 PRICE_CHANGED
    const priceChanged = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCookie },
      body: JSON.stringify({
        ...basePayload,
        expectedUnitPrices: { "v4-multi": 1000000 },
      }),
    });
    assert.equal(priceChanged.status, 409);
    const priceBody = await priceChanged.json();
    assert.equal(priceBody.error, "PRICE_CHANGED");

    // Valid guest checkout with forged client totals/shipping -> server calculates exact 2*1,200,000 + 60,000 = 2,460,000
    const okOrderRes = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCookie },
      body: JSON.stringify({
        ...basePayload,
        subtotalCentimes: 1,
        deliveryFeeCentimes: 0,
        totalCentimes: 1,
      }),
    });
    assert.equal(okOrderRes.status, 201);
    const okOrder = await okOrderRes.json();
    assert.equal(okOrder.order.order_status, "PENDING_CONFIRMATION");
    assert.equal(okOrder.order.payment_status, "UNPAID");
    assert.equal(okOrder.order.subtotal_centimes, 2400000);
    assert.equal(okOrder.order.delivery_fee_centimes, 60000);
    assert.equal(okOrder.order.total_centimes, 2460000);
    assert.ok(okOrder.guestAccessToken);

    // Guest lookup works ONLY with valid opaque access token
    const badLookup = await fetch(`${baseUrl}/api/orders/guest/${okOrder.order.public_reference}?token=wrong`);
    assert.equal(badLookup.status, 404);
    const okLookup = await fetch(
      `${baseUrl}/api/orders/guest/${okOrder.order.public_reference}?token=${okOrder.guestAccessToken}`,
    );
    assert.equal(okLookup.status, 200);

    // Bilingual confirmation page renders with valid token
    const arConfPage = await fetch(
      `${baseUrl}/ar/order/${okOrder.order.public_reference}?token=${okOrder.guestAccessToken}`,
    );
    assert.equal(arConfPage.status, 200);
    assert.match(await arConfPage.text(), /<html lang="ar" dir="rtl">/);

    // Empty cart after order creation -> 400
    const emptyRes = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCookie },
      body: JSON.stringify({ ...basePayload, idempotencyKey: "val-check-0002" }),
    });
    assert.equal(emptyRes.status, 400);
  } finally {
    await cleanup();
  }
});

test("Concurrent final-unit order submissions & idempotency: strictly 1 winner, zero overselling, safe duplicate retries", async () => {
  const { baseUrl, server, cleanup } = await createPhase4TestHarness();
  try {
    // Two separate guests both add the final unit (v4-last, onHand=1) to their carts
    const g1Add = await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId: "v4-last", quantity: 1 }),
    });
    const g1Cookie = extractCookie(g1Add, "afaf_guest_cart");

    const g2Add = await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId: "v4-last", quantity: 1 }),
    });
    const g2Cookie = extractCookie(g2Add, "afaf_guest_cart");

    const addr = {
      recipientName: "Guest Concurrent",
      phone: "0661234567",
      wilayaCode: "16",
      communeCode: "1601",
      streetLine: "Rue Test Concurrency",
    };

    // Simultaneous checkout submissions for the final available unit!
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/checkout/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: g1Cookie },
        body: JSON.stringify({
          idempotencyKey: "conc-order-g1",
          deliveryServiceType: "STOP_DESK",
          acceptTerms: true,
          acceptPrivacy: true,
          address: addr,
        }),
      }),
      fetch(`${baseUrl}/api/checkout/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: g2Cookie },
        body: JSON.stringify({
          idempotencyKey: "conc-order-g2",
          deliveryServiceType: "STOP_DESK",
          acceptTerms: true,
          acceptPrivacy: true,
          address: addr,
        }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    const winnerRes = r1.status === 201 ? r1 : r2;
    const winnerBody = await winnerRes.json();
    const winnerIdemKey = r1.status === 201 ? "conc-order-g1" : "conc-order-g2";

    // Verify DB stock is strictly on_hand=1, reserved=1, available=0
    const stockCheck = await server.checkoutService.db.run("get_variant_stock", { variantId: "v4-last" });
    assert.equal(stockCheck.stock.on_hand, 1);
    assert.equal(stockCheck.stock.reserved, 1);
    assert.equal(stockCheck.stock.available, 0);

    // Re-add another item to test idempotent replay with winnerIdemKey (returns existing order without creating a 2nd)
    const replayRes = await server.checkoutService.db.run("order_create_cod_tx", {
      idempotencyKey: winnerIdemKey,
      locale: "ar",
      cartItems: [{ variantId: "v4-last", quantity: 1 }],
      address: { ...addr, phoneE164: "+213661234567" },
      deliveryServiceType: "STOP_DESK",
      publicReference: "AFAF-SHOULD-NOT-CREATE",
      cgvVersion: "v1.0",
      privacyVersion: "v1.0",
    });
    assert.equal(replayRes.idempotentReplay, true);
    assert.equal(replayRes.order.id, winnerBody.order.id);
  } finally {
    await cleanup();
  }
});

test("Account addresses CRUD, ownership, immutable order address snapshot, COD confirmation & single-release cancellation", async () => {
  const { baseUrl, server, cleanup } = await createPhase4TestHarness();
  try {
    // Login Customer A & Customer B
    const loginA = await fetch(`${baseUrl}/api/customer/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "amina-p4@customer.local", password: "AminaStrongPass#2026!" }),
    });
    const cookieA = extractCookie(loginA, "afaf_customer_session");
    const csrfA = (await loginA.json()).csrfToken;

    const loginB = await fetch(`${baseUrl}/api/customer/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "sara-p4@customer.local", password: "SaraStrongPass#2026!" }),
    });
    const cookieB = extractCookie(loginB, "afaf_customer_session");
    const csrfB = (await loginB.json()).csrfToken;

    // Customer A creates saved address
    const addrRes = await fetch(`${baseUrl}/api/customer/addresses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "X-CSRF-Token": csrfA },
      body: JSON.stringify({
        label: "Maison",
        recipientName: "Amina Original",
        phone: "0550998877",
        wilayaCode: "16",
        communeCode: "1601",
        streetLine: "10 Rue Original",
        isDefault: true,
      }),
    });
    assert.equal(addrRes.status, 201);
    const savedAddr = (await addrRes.json()).address;

    // Customer B cannot modify Customer A's address -> 403
    const hijackAddr = await fetch(`${baseUrl}/api/customer/addresses/${savedAddr.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieB, "X-CSRF-Token": csrfB },
      body: JSON.stringify({
        recipientName: "Hijack",
        phone: "0550998877",
        wilayaCode: "16",
        communeCode: "1601",
        streetLine: "Hijack Street",
      }),
    });
    assert.equal(hijackAddr.status, 403);

    // Customer A adds 2 different SKUs (multi-SKU order!) & checks out using saved address
    await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "X-CSRF-Token": csrfA },
      body: JSON.stringify({ variantId: "v4-multi", quantity: 2 }),
    });
    await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "X-CSRF-Token": csrfA },
      body: JSON.stringify({ variantId: "v4-hijab", quantity: 1 }),
    });

    const orderRes = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "X-CSRF-Token": csrfA },
      body: JSON.stringify({
        idempotencyKey: "cust-a-multi-sku-1",
        deliveryServiceType: "HOME",
        savedAddressId: savedAddr.id,
        acceptTerms: true,
        acceptPrivacy: true,
        locale: "fr",
      }),
    });
    assert.equal(orderRes.status, 201);
    const createdOrder = await orderRes.json();
    const orderRef = createdOrder.order.public_reference;
    assert.equal(createdOrder.items.length, 2);
    assert.equal(createdOrder.order.address_snapshot, "10 Rue Original");

    // Customer A later edits saved address -> historical order snapshot MUST NOT CHANGE
    await fetch(`${baseUrl}/api/customer/addresses/${savedAddr.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "X-CSRF-Token": csrfA },
      body: JSON.stringify({
        recipientName: "Amina Edited",
        phone: "0550998877",
        wilayaCode: "16",
        communeCode: "1601",
        streetLine: "99 Rue Edited",
      }),
    });
    const custAOrder = await (
      await fetch(`${baseUrl}/api/customer/orders/${orderRef}`, { headers: { Cookie: cookieA } })
    ).json();
    assert.equal(custAOrder.order.address_snapshot, "10 Rue Original");

    // Cross-customer order isolation: Customer B gets 403
    const custBRead = await fetch(`${baseUrl}/api/customer/orders/${orderRef}`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(custBRead.status, 403);

    // Admin COD Workflow: Inventory Manager gets 403; Order Manager records attempt -> confirms -> cancels (single release!)
    const invLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "inv@afaf-test.local", password: "InvStrongPass#2026!" }),
    });
    const invCookie = extractCookie(invLogin, "afaf_session");
    const invCsrf = (await invLogin.json()).csrfToken;

    const invConfirm = await fetch(`${baseUrl}/api/admin/orders/${orderRef}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: invCookie, "X-CSRF-Token": invCsrf },
      body: JSON.stringify({ channel: "PHONE" }),
    });
    assert.equal(invConfirm.status, 403);

    const ordLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "orders@afaf-test.local", password: "OrderStrongPass#2026!" }),
    });
    const ordCookie = extractCookie(ordLogin, "afaf_session");
    const ordCsrf = (await ordLogin.json()).csrfToken;

    // Record manual attempt
    const attRes = await fetch(`${baseUrl}/api/admin/orders/${orderRef}/confirmation-attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ordCookie, "X-CSRF-Token": ordCsrf },
      body: JSON.stringify({ channel: "WHATSAPP", outcome: "NO_ANSWER", notes: "1st try" }),
    });
    assert.equal(attRes.status, 200);

    // Confirm COD order (stays UNPAID, preserves ACTIVE reservations)
    const confRes = await fetch(`${baseUrl}/api/admin/orders/${orderRef}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ordCookie, "X-CSRF-Token": ordCsrf },
      body: JSON.stringify({ channel: "PHONE", notes: "Confirmed by phone" }),
    });
    assert.equal(confRes.status, 200);
    const confData = await confRes.json();
    assert.equal(confData.order.order_status, "CONFIRMED");
    assert.equal(confData.order.payment_status, "UNPAID");
    assert.equal(confData.reservations.every((r) => r.status === "ACTIVE"), true);

    // Cancel without reason -> 400
    const badCancel = await fetch(`${baseUrl}/api/admin/orders/${orderRef}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ordCookie, "X-CSRF-Token": ordCsrf },
      body: JSON.stringify({ reason: "" }),
    });
    assert.equal(badCancel.status, 400);

    // Cancel with reason -> releases both SKU reservations EXACTLY ONCE
    const cancel1 = await fetch(`${baseUrl}/api/admin/orders/${orderRef}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ordCookie, "X-CSRF-Token": ordCsrf },
      body: JSON.stringify({ reason: "Customer requested cancellation" }),
    });
    assert.equal(cancel1.status, 200);
    const cancel1Data = await cancel1.json();
    assert.equal(cancel1Data.order.order_status, "CANCELLED");
    assert.equal(cancel1Data.reservationsReleased, 2);

    const stockAfterCancel1 = await server.checkoutService.db.run("get_variant_stock", { variantId: "v4-multi" });
    assert.equal(stockAfterCancel1.stock.reserved, 0);
    assert.equal(stockAfterCancel1.stock.available, 5);

    // Repeated cancel must NOT double-release stock
    const cancel2 = await fetch(`${baseUrl}/api/admin/orders/${orderRef}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ordCookie, "X-CSRF-Token": ordCsrf },
      body: JSON.stringify({ reason: "Duplicate cancel" }),
    });
    assert.equal(cancel2.status, 200);
    const cancel2Data = await cancel2.json();
    assert.equal(cancel2Data.alreadyCancelled, true);
    const stockAfterCancel2 = await server.checkoutService.db.run("get_variant_stock", { variantId: "v4-multi" });
    assert.equal(stockAfterCancel2.stock.reserved, 0);
    assert.equal(stockAfterCancel2.stock.available, 5);
  } finally {
    await cleanup();
  }
});
