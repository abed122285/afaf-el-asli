import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  assertOrderTransition,
  evaluateSizeAssistantAvailability,
  getInitialOrderStatuses,
  ORDER_STATUS,
  PAYMENT_STATUS,
  reserveInventoryState,
  validateVariantAttributes,
} from "../src/lib/domain/state-machines.mjs";
import {
  ManualDeliveryAdapter,
  SafeNotificationDispatcher,
  SatimSandboxPaymentAdapter,
} from "../src/lib/adapters/contracts.mjs";

test("Abaya numeric sizes (40-52) are enforced for Abayas and forbidden for Hijabs", () => {
  assert.equal(validateVariantAttributes({ categorySlug: "abayas", abayaSize: 44 }).valid, true);
  assert.throws(() => validateVariantAttributes({ categorySlug: "abayas", abayaSize: 38 }));
  assert.equal(
    validateVariantAttributes({ categorySlug: "hijabs", abayaSize: null, attributes: { length: "200cm" } }).valid,
    true,
  );
  assert.throws(() => validateVariantAttributes({ categorySlug: "hijabs", abayaSize: 42 }));
});

test("Automated Abaya size recommendation stays disabled until workshop chart is approved", () => {
  const gated = evaluateSizeAssistantAvailability({
    featureFlagEnabled: true,
    workshopChartApproved: false,
  });
  assert.equal(gated.staticSizeGuideVisible, true);
  assert.equal(gated.automatedRecommendationEnabled, false);
});

test("Order & Payment state machines enforce COD unpaid and server-verified online payment invariants", () => {
  const cod = getInitialOrderStatuses("COD");
  assert.equal(cod.orderStatus, ORDER_STATUS.PENDING_CONFIRMATION);
  assert.equal(cod.paymentStatus, PAYMENT_STATUS.UNPAID);

  const cib = getInitialOrderStatuses("CIB");
  assert.equal(cib.orderStatus, ORDER_STATUS.PENDING_PAYMENT);
  assert.equal(cib.paymentStatus, PAYMENT_STATUS.INITIATED);

  assert.throws(() =>
    assertOrderTransition({
      fromStatus: ORDER_STATUS.PENDING_PAYMENT,
      toStatus: ORDER_STATUS.PAID,
      verifiedByServerCallback: false,
    }),
  );

  assert.equal(
    assertOrderTransition({
      fromStatus: ORDER_STATUS.PENDING_PAYMENT,
      toStatus: ORDER_STATUS.PAID,
      verifiedByServerCallback: true,
    }),
    true,
  );
});

test("Inventory reservation prevents overselling", () => {
  const after = reserveInventoryState({ onHand: 5, reserved: 2 }, 3);
  assert.deepEqual(after, { onHand: 5, reserved: 5, available: 0 });
  assert.throws(() => reserveInventoryState({ onHand: 5, reserved: 4 }, 2));
});

test("Payment, Delivery, and Consent-Aware Notification adapters enforce safety gates", () => {
  assert.throws(() => new SatimSandboxPaymentAdapter({ mode: "live", liveApproved: false }));

  const webhookSecret = "sandbox-webhook-secret-32-chars-min";
  const payment = new SatimSandboxPaymentAdapter({ mode: "sandbox", webhookSecret });
  const rawBody = JSON.stringify({ event: "payment.succeeded", orderId: "ord-1" });
  const validSig = createHmac("sha256", webhookSecret).update(rawBody).digest("hex");

  const rejected = payment.verifyWebhookEvent({
    rawBody,
    signatureHex: "bad-signature",
    providerEventId: "evt-1",
    reportedStatus: "SUCCEEDED",
  });
  assert.equal(rejected.accepted, false);

  const first = payment.verifyWebhookEvent({
    rawBody,
    signatureHex: validSig,
    providerEventId: "evt-1",
    reportedStatus: "SUCCEEDED",
  });
  assert.equal(first.accepted, true);
  assert.equal(first.duplicate, false);

  const dup = payment.verifyWebhookEvent({
    rawBody,
    signatureHex: validSig,
    providerEventId: "evt-1",
    reportedStatus: "SUCCEEDED",
  });
  assert.equal(dup.duplicate, true);

  const delivery = new ManualDeliveryAdapter({
    zones: [
      {
        providerCode: "manual_dz",
        wilayaCode: "16",
        communeName: "*",
        isActive: true,
        homeServiceable: true,
        homeFeeCentimes: 60000,
        stopDeskServiceable: false,
      },
    ],
  });
  const opts = delivery.getAvailableOptions({ wilayaCode: "16", communeName: "Hydra" });
  assert.equal(opts.length, 1);
  assert.equal(opts[0].serviceType, "HOME");
  assert.equal(delivery.getAvailableOptions({ wilayaCode: "11", communeName: "Tamanrasset" }).length, 0);

  const notifier = new SafeNotificationDispatcher({ enabledChannels: ["EMAIL"] });
  const blockedMkt = notifier.dispatch({
    channel: "EMAIL",
    category: "MARKETING",
    locale: "ar",
    recipient: "client@example.dz",
    templateCode: "NEW_COLLECTION",
    hasMarketingConsent: false,
  });
  assert.equal(blockedMkt.status, "SKIPPED_NO_CONSENT");

  const txn = notifier.dispatch({
    channel: "WHATSAPP",
    category: "TRANSACTIONAL",
    locale: "ar",
    recipient: "+213550000000",
    templateCode: "ORDER_RECEIVED",
  });
  assert.equal(txn.status, "PROVIDER_DISABLED_SAFE_SKIP");
});
