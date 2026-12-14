import test from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

import { assertShipmentTransition, SHIPMENT_STATUS } from "../src/lib/shipping/state-machine.mjs";
import { BlockedOfficialCourierAdapter, IsolatedTestMockCourierAdapter } from "../src/lib/shipping/providers.mjs";
import { renderNotificationTemplate } from "../src/lib/notifications/templates.mjs";
import { DisabledChannelAdapter, IsolatedTestMockNotificationAdapter } from "../src/lib/notifications/providers.mjs";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";
import { ROLES } from "../src/lib/security/rbac.mjs";
import { createFoundationApp } from "../src/server/app.mjs";

function extractCookie(res, name) {
  const raw = res.headers.get("set-cookie") || "";
  const match = raw.match(new RegExp(`${name}=[^;]+`));
  if (!match) throw new Error(`Cookie ${name} not found`);
  return match[0];
}

async function createPhase6TestHarness() {
  const dbPath = join(tmpdir(), `afaf-p6-test-${randomBytes(6).toString("hex")}.sqlite`);
  const catalog = new CatalogRepository({
    initialProducts: [
      {
        id: "p6-abaya",
        slug: "abaya-p6-test",
        categorySlug: "abayas",
        status: "PUBLISHED",
        basePriceCentimes: 1100000,
        translations: {
          ar: { name: "عباءة اختبار الشحن", description: "وصف اختباري" },
          fr: { name: "Abaya Test Livraison", description: "Description test" },
        },
        variants: [
          {
            id: "v6-1",
            sku: "AFAF-P6-BOR-44",
            colorCode: "bordeaux",
            colorNameAr: "خمري",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 6,
            reserved: 0,
          },
        ],
      },
    ],
  });

  const mockCourier = new IsolatedTestMockCourierAdapter({
    code: "isolated_test_mock_courier",
    environment: "sandbox",
    webhookSecret: "mock-courier-secret-32-chars-test",
    allowTestMock: true,
  });
  const mockEmail = new IsolatedTestMockNotificationAdapter({ channel: "EMAIL", allowTestMock: true });

  const staffDirectory = [
    {
      id: "staff-owner-6",
      email: "owner6@afaf-test.local",
      plainPasswordForTest: "Owner6StrongPass#2026!",
      isActive: true,
      roles: [ROLES.OWNER_SUPER_ADMIN],
    },
    {
      id: "staff-order-6",
      email: "order6@afaf-test.local",
      plainPasswordForTest: "Order6StrongPass#2026!",
      isActive: true,
      roles: [ROLES.ORDER_MANAGER],
    },
  ];

  const server = createFoundationApp({
    catalogRepository: catalog,
    staffDirectory,
    dbPath,
    courierAdapters: [mockCourier],
    notificationAdapters: { EMAIL: mockEmail },
  });

  await server.checkoutService.ensureInitialized();
  await server.checkoutService.importVerifiedCommunes([
    {
      code: "1601",
      wilayaCode: "16",
      nameAr: "الجزائر الوسطى",
      nameFr: "Alger Centre",
      datasetSource: "JORADP Loi 26-06 Test",
      datasetVersion: "DZ-2026.06-TEST",
    },
  ]);
  for (const s of staffDirectory) await server.checkoutService.syncActorToDb("STAFF", s);
  await server.checkoutService.configureDeliveryProvider({
    actorStaff: { sub: "staff-owner-6", isActive: true, roles: [ROLES.OWNER_SUPER_ADMIN] },
    provider: { code: "isolated_test_mock_courier", name: "Mock Courier Test", supportsHome: true, supportsStopDesk: true, isActive: true },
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
        isActive: true,
      },
    ],
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function loginStaff(email, password) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    return { cookie: extractCookie(res, "afaf_session"), csrf: (await res.json()).csrfToken };
  }

  async function createCodOrder(suffix, { confirm = false, orderMgr } = {}) {
    const addRes = await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId: "v6-1", quantity: 1 }),
    });
    const guestCookie = extractCookie(addRes, "afaf_guest_cart");
    const ordRes = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCookie },
      body: JSON.stringify({
        idempotencyKey: `ord-p6-${suffix}`,
        deliveryServiceType: "STOP_DESK",
        acceptTerms: true,
        acceptPrivacy: true,
        address: {
          recipientName: "Guest Tracking Test",
          phone: "0550445566",
          wilayaCode: "16",
          communeCode: "1601",
          streetLine: "22 Rue Tracking",
        },
      }),
    });
    assert.equal(ordRes.status, 201);
    const created = await ordRes.json();
    if (confirm) {
      const cRes = await fetch(`${baseUrl}/api/admin/orders/${created.order.public_reference}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: orderMgr.cookie, "X-CSRF-Token": orderMgr.csrf },
        body: JSON.stringify({ channel: "PHONE", notes: "Confirmed for shipment test" }),
      });
      assert.equal(cRes.status, 200);
    }
    return created;
  }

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

  return { server, baseUrl, mockCourier, mockEmail, loginStaff, createCodOrder, cleanup };
}

test("Shipment state machine, blocked official courier, disabled channels, and bilingual escaped templates", async () => {
  assert.throws(() => assertShipmentTransition(SHIPMENT_STATUS.DELIVERED, SHIPMENT_STATUS.IN_TRANSIT));
  assert.equal(assertShipmentTransition(SHIPMENT_STATUS.IN_TRANSIT, SHIPMENT_STATUS.AVAILABLE_AT_STOP_DESK), true);

  const blockedCourier = new BlockedOfficialCourierAdapter();
  await assert.rejects(() => blockedCourier.createShipment(), (err) => err.code === "COURIER_PROVIDER_UNCONFIGURED");

  const disabledWa = new DisabledChannelAdapter({ channel: "WHATSAPP" });
  const waRes = await disabledWa.send();
  assert.equal(waRes.outcome, "PROVIDER_DISABLED");

  const arHtml = renderNotificationTemplate({
    templateCode: "SHIPMENT_CREATED",
    locale: "ar",
    variables: { orderReference: "AFAF-1234", trackingReference: "<script>alert(1)</script>" },
    format: "html",
  });
  assert.equal(arHtml.dir, "rtl");
  assert.doesNotMatch(arHtml.body, /<script>/);
  assert.match(arHtml.body, /&lt;script&gt;/);

  const frText = renderNotificationTemplate({
    templateCode: "SHIPMENT_DELIVERED",
    locale: "fr",
    variables: { orderReference: "AFAF-1234", trackingReference: "TRK-9999" },
    format: "text",
  });
  assert.equal(frText.dir, "ltr");
  assert.match(frText.body, /TRK-9999/);
});

test("Shipment lifecycle: pending blocked, confirmed creates shipment, concurrent duplicate prevention, timeout safety, webhooks, out-of-order, mismatch & COD separation", async () => {
  const { baseUrl, mockCourier, loginStaff, createCodOrder, cleanup } = await createPhase6TestHarness();
  try {
    const orderMgr = await loginStaff("order6@afaf-test.local", "Order6StrongPass#2026!");
    const owner = await loginStaff("owner6@afaf-test.local", "Owner6StrongPass#2026!");

    // 1. Pending COD order CANNOT create a shipment -> 409
    const pendingOrd = await createCodOrder("pending", { confirm: false });
    const blockedShip = await fetch(`${baseUrl}/api/admin/orders/${pendingOrd.order.public_reference}/shipments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: orderMgr.cookie, "X-CSRF-Token": orderMgr.csrf },
      body: JSON.stringify({ idempotencyKey: "ship-pend-1", providerCode: mockCourier.code, useProviderApi: true }),
    });
    assert.equal(blockedShip.status, 409);

    // 2. Confirmed COD order creates shipment + concurrent second call with different key fails with 409 ACTIVE_SHIPMENT_EXISTS
    const confirmedOrd = await createCodOrder("conf-1", { confirm: true, orderMgr });
    const ref = confirmedOrd.order.public_reference;
    const guestToken = confirmedOrd.guestAccessToken;

    const [s1, s2] = await Promise.all([
      fetch(`${baseUrl}/api/admin/orders/${ref}/shipments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: orderMgr.cookie, "X-CSRF-Token": orderMgr.csrf },
        body: JSON.stringify({ idempotencyKey: "ship-conc-a", providerCode: mockCourier.code, useProviderApi: true }),
      }),
      fetch(`${baseUrl}/api/admin/orders/${ref}/shipments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: orderMgr.cookie, "X-CSRF-Token": orderMgr.csrf },
        body: JSON.stringify({ idempotencyKey: "ship-conc-b", providerCode: mockCourier.code, useProviderApi: true }),
      }),
    ]);
    assert.deepEqual([s1.status, s2.status].sort(), [201, 409]);
    const shipData = await (s1.status === 201 ? s1 : s2).json();
    const shipId = shipData.shipment.id;
    const provShipRef = shipData.shipment.provider_shipment_reference;

    // 3. Courier webhook: invalid sig -> 401; valid IN_TRANSIT -> updates; concurrent duplicate -> 1 event; older event -> ignored
    const nowSec = Math.floor(Date.now() / 1000);
    const whUrl = `${baseUrl}/api/shipping/webhooks/${mockCourier.code}`;

    const badSig = await fetch(whUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Courier-Signature": "bad" },
      body: JSON.stringify({ eventId: "ev-bad", providerShipmentReference: provShipRef, status: "IN_TRANSIT", timestampSec: nowSec }),
    });
    assert.equal(badSig.status, 401);

    mockCourier.setMockTrackingStatus(provShipRef, "IN_TRANSIT");
    const t2 = new Date(Date.now() + 60000).toISOString();
    const validWhBody = JSON.stringify({
      eventId: "ev-transit-1",
      providerShipmentReference: provShipRef,
      status: "IN_TRANSIT",
      eventOccurredAt: t2,
      locationText: "Hub Alger",
      timestampSec: nowSec,
    });
    const validSig = mockCourier.signTestWebhook(validWhBody);

    const [w1, w2] = await Promise.all([
      fetch(whUrl, { method: "POST", headers: { "Content-Type": "application/json", "X-Mock-Courier-Signature": validSig }, body: validWhBody }),
      fetch(whUrl, { method: "POST", headers: { "Content-Type": "application/json", "X-Mock-Courier-Signature": validSig }, body: validWhBody }),
    ]);
    const [wj1, wj2] = await Promise.all([w1.json(), w2.json()]);
    assert.equal([wj1.duplicate, wj2.duplicate].filter(Boolean).length, 1);

    // Older out-of-order event does NOT overwrite IN_TRANSIT
    mockCourier.setMockTrackingStatus(provShipRef, "PICKED_UP");
    const olderBody = JSON.stringify({
      eventId: "ev-older-pickup",
      providerShipmentReference: provShipRef,
      status: "PICKED_UP",
      eventOccurredAt: "2020-01-01T00:00:00Z",
      timestampSec: nowSec,
    });
    const olderRes = await (
      await fetch(whUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Mock-Courier-Signature": mockCourier.signTestWebhook(olderBody) },
        body: olderBody,
      })
    ).json();
    assert.equal(olderRes.outOfOrderIgnored, true);
    assert.equal(olderRes.shipmentStatus, "IN_TRANSIT");

    // 4. Manual event to DELIVERED keeps COD order payment_status = UNPAID & cod_collection_status = PENDING_COLLECTION
    const manualDel = await fetch(`${baseUrl}/api/admin/shipments/${shipId}/manual-event`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: orderMgr.cookie, "X-CSRF-Token": orderMgr.csrf },
      body: JSON.stringify({ status: "DELIVERED", locationText: "Alger Centre", reason: "Confirmed signed delivery slip" }),
    });
    assert.equal(manualDel.status, 200);
    const delJson = await manualDel.json();
    assert.equal(delJson.shipment.status, "DELIVERED");
    assert.equal(delJson.order.payment_status, "UNPAID");
    assert.equal(delJson.shipment.cod_collection_status, "PENDING_COLLECTION");

    // 5. COD collection update requires payments:reconcile (Order Manager -> 403, Owner -> 200)
    const forbidCod = await fetch(`${baseUrl}/api/admin/shipments/${shipId}/cod-collection`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: orderMgr.cookie, "X-CSRF-Token": orderMgr.csrf },
      body: JSON.stringify({ codCollectionStatus: "COLLECTED_BY_COURIER", reason: "Not authorized" }),
    });
    assert.equal(forbidCod.status, 403);

    const okCod = await fetch(`${baseUrl}/api/admin/shipments/${shipId}/cod-collection`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie, "X-CSRF-Token": owner.csrf },
      body: JSON.stringify({ codCollectionStatus: "COLLECTED_BY_COURIER", reason: "Verified courier COD receipt #44" }),
    });
    assert.equal(okCod.status, 200);
    assert.equal((await okCod.json()).shipment.cod_collection_status, "COLLECTED_BY_COURIER");

    // 6. Bilingual Guest Tracking pages (AR RTL & FR LTR)
    const arTrack = await fetch(`${baseUrl}/ar/tracking/${ref}?token=${guestToken}`);
    assert.equal(arTrack.status, 200);
    assert.match(await arTrack.text(), /<html lang="ar" dir="rtl">/);

    const frTrack = await fetch(`${baseUrl}/fr/tracking/${ref}?token=${guestToken}`);
    assert.equal(frTrack.status, 200);
    assert.match(await frTrack.text(), /<html lang="fr" dir="ltr">/);

    // 7. Provider timeout on shipment creation records CREATION_PENDING without cancelling order
    const toOrd = await createCodOrder("timeout-ord", { confirm: true, orderMgr });
    mockCourier.forceTimeoutNextCreate = true;
    const toShipRes = await fetch(`${baseUrl}/api/admin/orders/${toOrd.order.public_reference}/shipments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: orderMgr.cookie, "X-CSRF-Token": orderMgr.csrf },
      body: JSON.stringify({ idempotencyKey: "ship-timeout-1", providerCode: mockCourier.code, useProviderApi: true }),
    });
    assert.equal(toShipRes.status, 201);
    const toShipJson = await toShipRes.json();
    assert.equal(toShipJson.shipment.status, "CREATION_PENDING");
    assert.equal(toShipJson.order.order_status, "CONFIRMED");
  } finally {
    await cleanup();
  }
});

test("Notification outbox: idempotency, retries, delivery receipts, concurrent workers, restart recovery, disabled channel & manual retry", async () => {
  const { server, baseUrl, mockEmail, loginStaff, cleanup } = await createPhase6TestHarness();
  try {
    const orderMgr = await loginStaff("order6@afaf-test.local", "Order6StrongPass#2026!");

    // 1. Enqueue transactional email + duplicate idempotency check
    const enq1 = await server.notificationService.enqueueTransactional({
      channel: "EMAIL",
      templateCode: "COD_CONFIRMED",
      locale: "ar",
      recipient: "client@example.dz",
      variables: { orderReference: "AFAF-TEST-01" },
      idempotencyKey: "notif-test-1",
      maxAttempts: 2,
    });
    assert.equal(enq1.duplicate, false);

    const enqDup = await server.notificationService.enqueueTransactional({
      channel: "EMAIL",
      templateCode: "COD_CONFIRMED",
      locale: "ar",
      recipient: "client@example.dz",
      variables: { orderReference: "AFAF-TEST-01" },
      idempotencyKey: "notif-test-1",
    });
    assert.equal(enqDup.duplicate, true);

    // 2. Temporary failure -> re-queued -> 2nd attempt ACCEPTED_BY_PROVIDER (NOT DELIVERED) -> receipt -> DELIVERED
    mockEmail.queueBehavior({ outcome: "TEMPORARY_FAILURE", error: "503 transient" });
    mockEmail.queueBehavior({ outcome: "ACCEPTED_BY_PROVIDER" });

    const run1 = await server.notificationService.processPendingBatch({ retryDelaySeconds: 0 });
    assert.equal(run1.claimedCount, 1);
    assert.equal(run1.processed[0].notification.status, "QUEUED");

    // Concurrent workers only claim the single remaining job once
    const [w1, w2] = await Promise.all([
      server.notificationService.processPendingBatch({ retryDelaySeconds: 0 }),
      server.notificationService.processPendingBatch({ retryDelaySeconds: 0 }),
    ]);
    assert.equal(w1.claimedCount + w2.claimedCount, 1);
    const accepted = (w1.claimedCount ? w1 : w2).processed[0].notification;
    assert.equal(accepted.status, "ACCEPTED_BY_PROVIDER");
    assert.ok(accepted.provider_message_ref);

    const delivered = await server.notificationService.recordDeliveryReceipt({
      providerMessageRef: accepted.provider_message_ref,
    });
    assert.equal(delivered.notification.status, "DELIVERED");

    // 3. Disabled WHATSAPP channel -> REQUIRES_REVIEW (never fakes delivery)
    const waEnq = await server.notificationService.enqueueTransactional({
      channel: "WHATSAPP",
      templateCode: "ORDER_CREATED",
      locale: "fr",
      recipient: "+213550000000",
      variables: { orderReference: "AFAF-TEST-02" },
      idempotencyKey: "notif-wa-disabled-1",
    });
    const waRun = await server.notificationService.processPendingBatch();
    assert.equal(waRun.processed[0].notification.status, "REQUIRES_REVIEW");

    // 4. Manual retry via RBAC-protected admin API re-queues it
    const retryRes = await fetch(`${baseUrl}/api/admin/notifications/${waEnq.notification.id}/retry`, {
      method: "POST",
      headers: { Cookie: orderMgr.cookie, "X-CSRF-Token": orderMgr.csrf },
    });
    assert.equal(retryRes.status, 200);
    assert.equal((await retryRes.json()).notification.status, "QUEUED");

    // 5. Worker restart recovery resets SENDING jobs back to QUEUED
    await server.checkoutService.db.run("notif_claim_batch_tx", { limit: 1 });
    const recovered = await server.notificationService.recoverInterruptedWorkerJobs();
    assert.equal(recovered.recoveredCount, 1);
  } finally {
    await cleanup();
  }
});
