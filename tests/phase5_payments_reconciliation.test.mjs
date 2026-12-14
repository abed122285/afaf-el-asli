import test from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

import { assertPaymentTransition, NORMALIZED_PAYMENT_STATUS, sanitizeFailureMessage } from "../src/lib/payments/state-machine.mjs";
import { BlockedOfficialCibEdahabiaAdapter, IsolatedTestMockPaymentProvider } from "../src/lib/payments/providers.mjs";
import { PaymentOrchestrationService } from "../src/lib/payments/service.mjs";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";
import { ROLES } from "../src/lib/security/rbac.mjs";
import { createFoundationApp } from "../src/server/app.mjs";

function extractCookie(res, name) {
  const raw = res.headers.get("set-cookie") || "";
  const match = raw.match(new RegExp(`${name}=[^;]+`));
  if (!match) throw new Error(`Cookie ${name} not found`);
  return match[0];
}

async function createPhase5TestHarness({ releaseOnVerifiedFailure = false } = {}) {
  const dbPath = join(tmpdir(), `afaf-p5-test-${randomBytes(6).toString("hex")}.sqlite`);
  const catalog = new CatalogRepository({
    initialProducts: [
      {
        id: "p5-abaya",
        slug: "abaya-p5-test",
        categorySlug: "abayas",
        status: "PUBLISHED",
        basePriceCentimes: 1000000,
        translations: {
          ar: { name: "عباءة اختبار الدفع", description: "وصف اختباري" },
          fr: { name: "Abaya Test Paiement", description: "Description test" },
        },
        variants: [
          {
            id: "v5-1",
            sku: "AFAF-P5-BOR-44",
            colorCode: "bordeaux",
            colorNameAr: "خمري",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 4,
            reserved: 0,
          },
        ],
      },
    ],
  });

  const mockProvider = new IsolatedTestMockPaymentProvider({
    environment: "sandbox",
    sharedSecret: "isolated-test-mock-secret-32-chars",
    supportedMethods: ["CIB", "EDAHABIA"],
    allowTestMock: true,
  });

  const staffDirectory = [
    {
      id: "staff-owner-5",
      email: "owner5@afaf-test.local",
      plainPasswordForTest: "Owner5StrongPass#2026!",
      isActive: true,
      roles: [ROLES.OWNER_SUPER_ADMIN],
    },
    {
      id: "staff-admin-5",
      email: "admin5@afaf-test.local",
      plainPasswordForTest: "Admin5StrongPass#2026!",
      isActive: true,
      roles: [ROLES.ADMIN],
    },
    {
      id: "staff-sup-5",
      email: "sup5@afaf-test.local",
      plainPasswordForTest: "Sup5StrongPass#2026!",
      isActive: true,
      roles: [ROLES.CUSTOMER_SUPPORT],
    },
  ];

  const server = createFoundationApp({
    catalogRepository: catalog,
    staffDirectory,
    dbPath,
    paymentProvider: mockProvider,
    enabledOnlinePaymentMethods: ["CIB", "EDAHABIA"],
  });
  server.paymentService.releaseOnVerifiedFailure = releaseOnVerifiedFailure;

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
    actorStaff: { sub: "staff-owner-5", isActive: true, roles: [ROLES.OWNER_SUPER_ADMIN] },
    provider: { code: "dz_test", name: "DZ Test", supportsHome: true, isActive: true },
    zones: [
      {
        wilayaCode: "16",
        communeCode: "1601",
        communeName: "Alger Centre",
        homeServiceable: true,
        homeFeeCentimes: 50000,
        isActive: true,
      },
    ],
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function createGuestOrderForPayment(idemSuffix) {
    const addRes = await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId: "v5-1", quantity: 1 }),
    });
    const guestCookie = extractCookie(addRes, "afaf_guest_cart");
    const ordRes = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCookie },
      body: JSON.stringify({
        idempotencyKey: `ord-p5-${idemSuffix}`,
        deliveryServiceType: "HOME",
        acceptTerms: true,
        acceptPrivacy: true,
        address: {
          recipientName: "Guest Payment Test",
          phone: "0550112233",
          wilayaCode: "16",
          communeCode: "1601",
          streetLine: "15 Rue Test",
        },
      }),
    });
    assert.equal(ordRes.status, 201);
    return ordRes.json();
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

  return { server, baseUrl, mockProvider, createGuestOrderForPayment, cleanup };
}

test("Payment state machine, blocked official SATIM/GIE adapter, mock restriction, and sandbox/prod separation", async () => {
  assert.throws(() =>
    assertPaymentTransition({
      fromStatus: NORMALIZED_PAYMENT_STATUS.PENDING,
      toStatus: NORMALIZED_PAYMENT_STATUS.SUCCEEDED,
      verifiedByServer: false,
    }),
  );
  assert.throws(() =>
    assertPaymentTransition({
      fromStatus: NORMALIZED_PAYMENT_STATUS.SUCCEEDED,
      toStatus: NORMALIZED_PAYMENT_STATUS.REFUNDED,
      verifiedByServer: true,
      providerCapabilities: { supportsRefunds: false },
    }),
  );

  // Sanitizer strips potential card numbers & secrets
  assert.equal(sanitizeFailureMessage("Card 4532123456789012 cvv=123 failed"), "Card [REDACTED_NUMBER] cvv=[REDACTED] failed");

  // Official adapter honestly blocks without inventing endpoints
  const official = new BlockedOfficialCibEdahabiaAdapter({ environment: "sandbox" });
  await assert.rejects(() => official.createSession(), (err) => err.code === "PROVIDER_ONBOARDING_REQUIRED");
  await assert.rejects(() => official.verifyNotification(), (err) => err.code === "PROVIDER_ONBOARDING_REQUIRED");
  await assert.rejects(() => official.queryTransactionStatus(), (err) => err.code === "PROVIDER_ONBOARDING_REQUIRED");

  // Mock provider cannot be created without explicit allowTestMock: true
  assert.throws(() => new IsolatedTestMockPaymentProvider({ sharedSecret: "1234567890123456" }));

  // Mixing sandbox provider with production environment throws
  assert.throws(
    () =>
      new PaymentOrchestrationService({
        dbEngine: {},
        checkoutService: {},
        provider: official,
        configuredEnvironment: "production",
      }),
  );
});

test("Payment initialization, idempotency, neutral return page, webhook security & mismatch flagging", async () => {
  const { baseUrl, mockProvider, createGuestOrderForPayment, cleanup } = await createPhase5TestHarness();
  try {
    const created = await createGuestOrderForPayment("sec-1");
    const ref = created.order.public_reference;
    const guestToken = created.guestAccessToken;

    // 1. Valid CIB payment initialization (authoritative total 1,050,000 centimes)
    const init1 = await fetch(`${baseUrl}/api/payments/initiate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Order-Access-Token": guestToken },
      body: JSON.stringify({ publicReference: ref, method: "CIB", idempotencyKey: "pay-init-0001" }),
    });
    assert.equal(init1.status, 201);
    const p1 = await init1.json();
    assert.equal(p1.payment.amount_centimes, 1050000);
    assert.equal(p1.payment.status, "PENDING");
    const provRef = p1.payment.provider_reference;

    // 2. Duplicate initialization returns idempotentReplay: true (200)
    const init2 = await fetch(`${baseUrl}/api/payments/initiate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Order-Access-Token": guestToken },
      body: JSON.stringify({ publicReference: ref, method: "CIB", idempotencyKey: "pay-init-0001" }),
    });
    assert.equal(init2.status, 200);
    assert.equal((await init2.json()).idempotentReplay, true);

    // 3. Browser return page NEVER trusts ?status=success query param
    const retPage = await fetch(`${baseUrl}/ar/payment/result?status=success&ref=${ref}&token=${guestToken}`);
    assert.equal(retPage.status, 200);
    const retHtml = await retPage.text();
    assert.match(retHtml, /AWAITING_VERIFICATION/);

    const nowSec = Math.floor(Date.now() / 1000);
    const notifUrl = `${baseUrl}/api/payments/notifications/${mockProvider.id}`;

    // 4. Invalid signature -> 401
    const badSig = await fetch(notifUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Signature": "forged" },
      body: JSON.stringify({ eventId: "ev-bad-sig", providerReference: provRef, status: "SUCCEEDED", timestampSec: nowSec }),
    });
    assert.equal(badSig.status, 401);

    // 5. Replay attack (old timestamp) -> 401
    const oldBody = JSON.stringify({ eventId: "ev-replay", providerReference: provRef, status: "SUCCEEDED", timestampSec: nowSec - 900 });
    const replayRes = await fetch(notifUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Signature": mockProvider.signTestNotification(oldBody) },
      body: oldBody,
    });
    assert.equal(replayRes.status, 401);

    // 6. Unknown transaction -> 404
    const unkBody = JSON.stringify({ eventId: "ev-unk", providerReference: "MOCK-DOES-NOT-EXIST", status: "SUCCEEDED", timestampSec: nowSec });
    const unkRes = await fetch(notifUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Signature": mockProvider.signTestNotification(unkBody) },
      body: unkBody,
    });
    assert.equal(unkRes.status, 404);

    // 7. Tampered amount (100 centimes vs 1,050,000) -> flagged MISMATCH & UNKNOWN, order NOT paid!
    mockProvider.setMockProviderStatus(provRef, { status: "SUCCEEDED", amountCentimes: 100, currencyCode: "DZD" });
    const tampBody = JSON.stringify({
      eventId: "ev-tampered-amt",
      providerReference: provRef,
      merchantReference: ref,
      orderReference: ref,
      amountCentimes: 100,
      currencyCode: "DZD",
      status: "SUCCEEDED",
      timestampSec: nowSec,
    });
    const tampRes = await fetch(notifUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Signature": mockProvider.signTestNotification(tampBody) },
      body: tampBody,
    });
    assert.equal(tampRes.status, 200);
    const tampJson = await tampRes.json();
    assert.equal(tampJson.mismatchFlagged, true);
    assert.equal(tampJson.paymentStatus, "UNKNOWN");
    assert.notEqual(tampJson.orderStatus, "PAID");

    // 8. Status query mismatch (notification claims SUCCEEDED, query returns FAILED) -> flagged MISMATCH, NOT paid!
    mockProvider.setMockProviderStatus(provRef, { status: "FAILED", amountCentimes: 1050000, currencyCode: "DZD" });
    const misBody = JSON.stringify({
      eventId: "ev-query-mismatch",
      providerReference: provRef,
      merchantReference: ref,
      orderReference: ref,
      amountCentimes: 1050000,
      currencyCode: "DZD",
      status: "SUCCEEDED",
      timestampSec: nowSec,
    });
    const misRes = await fetch(notifUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Signature": mockProvider.signTestNotification(misBody) },
      body: misBody,
    });
    const misJson = await misRes.json();
    assert.equal(misJson.mismatchFlagged, true);
    assert.notEqual(misJson.orderStatus, "PAID");

    // 9. Provider timeout keeps payment UNKNOWN and NEVER releases inventory!
    mockProvider.forceTimeoutOnRef.add(provRef);
    const toBody = JSON.stringify({
      eventId: "ev-timeout",
      providerReference: provRef,
      merchantReference: ref,
      orderReference: ref,
      amountCentimes: 1050000,
      currencyCode: "DZD",
      status: "SUCCEEDED",
      timestampSec: nowSec,
    });
    const toRes = await fetch(notifUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Signature": mockProvider.signTestNotification(toBody) },
      body: toBody,
    });
    assert.equal((await toRes.json()).paymentStatus, "UNKNOWN");
    mockProvider.forceTimeoutOnRef.delete(provRef);

    // 10. Verified SUCCEEDED notification matching independent query -> SUCCEEDED + order PAID!
    mockProvider.setMockProviderStatus(provRef, { status: "SUCCEEDED", amountCentimes: 1050000, currencyCode: "DZD" });
    const okBody = JSON.stringify({
      eventId: "ev-verified-ok",
      providerReference: provRef,
      merchantReference: ref,
      orderReference: ref,
      amountCentimes: 1050000,
      currencyCode: "DZD",
      status: "SUCCEEDED",
      timestampSec: nowSec,
    });
    const okSig = mockProvider.signTestNotification(okBody);
    const okRes = await fetch(notifUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Signature": okSig },
      body: okBody,
    });
    const okJson = await okRes.json();
    assert.equal(okJson.paymentStatus, "SUCCEEDED");
    assert.equal(okJson.orderStatus, "PAID");
    assert.equal(okJson.duplicate, false);

    // 11. Duplicate event is idempotent
    const dupRes = await fetch(notifUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Signature": okSig },
      body: okBody,
    });
    assert.equal((await dupRes.json()).duplicate, true);

    // 12. Out-of-order late PENDING notification does NOT downgrade SUCCEEDED
    mockProvider.setMockProviderStatus(provRef, { status: "PENDING", amountCentimes: 1050000, currencyCode: "DZD" });
    const oooBody = JSON.stringify({
      eventId: "ev-late-pending",
      providerReference: provRef,
      merchantReference: ref,
      orderReference: ref,
      amountCentimes: 1050000,
      currencyCode: "DZD",
      status: "PENDING",
      timestampSec: nowSec,
    });
    const oooRes = await fetch(notifUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Signature": mockProvider.signTestNotification(oooBody) },
      body: oooBody,
    });
    const oooJson = await oooRes.json();
    assert.equal(oooJson.outOfOrderIgnored, true);
    assert.equal(oooJson.paymentStatus, "SUCCEEDED");
  } finally {
    await cleanup();
  }
});

test("Reconciliation service, Admin RBAC, discrepancy flagging & single-release on verified failure", async () => {
  const { baseUrl, server, mockProvider, createGuestOrderForPayment, cleanup } =
    await createPhase5TestHarness({ releaseOnVerifiedFailure: true });
  try {
    // Create 2 orders + payment attempts: one SUCCEEDED, one FAILED (releases stock strictly once!)
    const o1 = await createGuestOrderForPayment("rec-1");
    const p1Res = await fetch(`${baseUrl}/api/payments/initiate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Order-Access-Token": o1.guestAccessToken },
      body: JSON.stringify({ publicReference: o1.order.public_reference, method: "EDAHABIA", idempotencyKey: "pay-rec-0001" }),
    });
    await p1Res.json();

    const o2 = await createGuestOrderForPayment("rec-2");
    const p2Res = await fetch(`${baseUrl}/api/payments/initiate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Order-Access-Token": o2.guestAccessToken },
      body: JSON.stringify({ publicReference: o2.order.public_reference, method: "CIB", idempotencyKey: "pay-rec-0002" }),
    });
    const p2 = (await p2Res.json()).payment;

    // Verify stock reserved is 2 (1 for o1, 1 for o2)
    let stock = await server.checkoutService.db.run("get_variant_stock", { variantId: "v5-1" });
    assert.equal(stock.stock.reserved, 2);

    // Send verified FAILED notification for p2 -> releases o2's 1 unit strictly once
    const nowSec = Math.floor(Date.now() / 1000);
    mockProvider.setMockProviderStatus(p2.provider_reference, { status: "FAILED", amountCentimes: 1050000, currencyCode: "DZD" });
    const failBody = JSON.stringify({
      eventId: "ev-p2-failed",
      providerReference: p2.provider_reference,
      merchantReference: o2.order.public_reference,
      orderReference: o2.order.public_reference,
      amountCentimes: 1050000,
      currencyCode: "DZD",
      status: "FAILED",
      failureCode: "INSUFFICIENT_FUNDS",
      timestampSec: nowSec,
    });
    await fetch(`${baseUrl}/api/payments/notifications/${mockProvider.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mock-Signature": mockProvider.signTestNotification(failBody) },
      body: failBody,
    });
    stock = await server.checkoutService.db.run("get_variant_stock", { variantId: "v5-1" });
    assert.equal(stock.stock.reserved, 1); // o1 still reserved, o2 released once!

    // Login Support (403 on payments:read), Admin (200 read, 403 reconcile), Owner (200 reconcile)
    const supLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "sup5@afaf-test.local", password: "Sup5StrongPass#2026!" }),
    });
    const supCookie = extractCookie(supLogin, "afaf_session");
    assert.equal((await fetch(`${baseUrl}/api/admin/payments`, { headers: { Cookie: supCookie } })).status, 403);

    const admLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin5@afaf-test.local", password: "Admin5StrongPass#2026!" }),
    });
    const admCookie = extractCookie(admLogin, "afaf_session");
    const admCsrf = (await admLogin.json()).csrfToken;
    assert.equal((await fetch(`${baseUrl}/api/admin/payments`, { headers: { Cookie: admCookie } })).status, 200);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/payments/reconcile-report`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: admCookie, "X-CSRF-Token": admCsrf },
          body: JSON.stringify({ providerTransactions: [] }),
        })
      ).status,
      403,
    );

    const ownLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner5@afaf-test.local", password: "Owner5StrongPass#2026!" }),
    });
    const ownCookie = extractCookie(ownLogin, "afaf_session");
    const ownCsrf = (await ownLogin.json()).csrfToken;

    // Run reconciliation report containing: p2 (MATCHED), an unknown provider tx (MISSING_LOCAL_TRANSACTION),
    // while omitting p1 (MISSING_PROVIDER_TRANSACTION)
    const recRes = await fetch(`${baseUrl}/api/admin/payments/reconcile-report`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownCookie, "X-CSRF-Token": ownCsrf },
      body: JSON.stringify({
        providerTransactions: [
          { providerReference: p2.provider_reference, amountCentimes: 1050000, currencyCode: "DZD", status: "FAILED" },
          { providerReference: "MOCK-ORPHAN-999", amountCentimes: 500000, currencyCode: "DZD", status: "SUCCEEDED" },
        ],
      }),
    });
    assert.equal(recRes.status, 200);
    const recJson = await recRes.json();
    const statuses = recJson.results.map((r) => r.reconciliationStatus).sort();
    assert.deepEqual(statuses, ["MATCHED", "MISSING_LOCAL_TRANSACTION", "MISSING_PROVIDER_TRANSACTION"]);

    // Flag missing provider transaction for manual review
    const missingRec = recJson.results.find((r) => r.reconciliationStatus === "MISSING_PROVIDER_TRANSACTION");
    const flagRes = await fetch(`${baseUrl}/api/admin/payments/reconciliations/${missingRec.id}/flag`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownCookie, "X-CSRF-Token": ownCsrf },
      body: JSON.stringify({ reviewStatus: "UNDER_REVIEW", notes: "Investigating with bank statement" }),
    });
    assert.equal(flagRes.status, 200);
    assert.equal((await flagRes.json()).reconciliation.review_status, "UNDER_REVIEW");
  } finally {
    await cleanup();
  }
});
