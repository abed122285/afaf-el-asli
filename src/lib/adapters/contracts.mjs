import { createHmac, timingSafeEqual } from "node:crypto";
import { PAYMENT_STATUS } from "../domain/state-machines.mjs";

/**
 * Provider-neutral Payment Adapter (CIB / Edahabia sandbox).
 * Production live mode is strictly blocked until bank/SATIM credentials & homologation exist.
 */
export class SatimSandboxPaymentAdapter {
  constructor({ mode = "sandbox", webhookSecret = "", liveApproved = false } = {}) {
    if (mode === "live" && !liveApproved) {
      throw new Error(
        "Live CIB/Edahabia payment mode is blocked until bank/GIE Monetique/SATIM homologation is approved",
      );
    }
    this.mode = mode;
    this.webhookSecret = webhookSecret;
    this.processedEventIds = new Set();
  }

  initiatePayment({ orderId, method, amountCentimes, idempotencyKey }) {
    if (!["CIB", "EDAHABIA"].includes(method)) {
      throw new Error(`Online payment adapter only supports CIB or EDAHABIA, received '${method}'`);
    }
    if (!Number.isSafeInteger(amountCentimes) || amountCentimes <= 0) {
      throw new Error("amountCentimes must be a positive integer");
    }
    if (!idempotencyKey) {
      throw new Error("idempotencyKey is required");
    }
    return {
      provider: "satim_sandbox",
      mode: this.mode,
      orderId,
      method,
      amountCentimes,
      currency: "DZD",
      status: PAYMENT_STATUS.PENDING,
      providerReference: `SBX-${idempotencyKey.slice(0, 12)}`,
      requiresServerVerification: true,
    };
  }

  verifyWebhookEvent({ rawBody, signatureHex, providerEventId, reportedStatus }) {
    if (!this.webhookSecret) {
      throw new Error("PAYMENT_WEBHOOK_SECRET must be configured to verify callbacks");
    }
    const expectedSig = createHmac("sha256", this.webhookSecret).update(rawBody).digest("hex");
    const a = Buffer.from(String(signatureHex ?? ""));
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { accepted: false, reason: "INVALID_SIGNATURE", duplicate: false };
    }
    if (this.processedEventIds.has(providerEventId)) {
      return { accepted: true, duplicate: true, status: reportedStatus };
    }
    this.processedEventIds.add(providerEventId);
    return {
      accepted: true,
      duplicate: false,
      verifiedByServer: true,
      status: reportedStatus === "SUCCEEDED" ? PAYMENT_STATUS.SUCCEEDED : PAYMENT_STATUS.FAILED,
    };
  }
}

/**
 * Provider-neutral Delivery Adapter with manual fallback & strict serviceability filtering.
 */
export class ManualDeliveryAdapter {
  constructor({ zones = [] } = {}) {
    this.zones = zones;
  }

  getAvailableOptions({ wilayaCode, communeName }) {
    const matched = this.zones.filter(
      (z) =>
        z.isActive === true &&
        z.wilayaCode === wilayaCode &&
        (z.communeName === "*" || z.communeName.toLowerCase() === String(communeName).toLowerCase()),
    );
    const options = [];
    for (const z of matched) {
      if (z.homeServiceable && Number.isSafeInteger(z.homeFeeCentimes)) {
        options.push({
          providerCode: z.providerCode,
          serviceType: "HOME",
          feeCentimes: z.homeFeeCentimes,
        });
      }
      if (z.stopDeskServiceable && Number.isSafeInteger(z.stopDeskFeeCentimes)) {
        options.push({
          providerCode: z.providerCode,
          serviceType: "STOP_DESK",
          officeName: z.stopDeskOfficeName ?? null,
          feeCentimes: z.stopDeskFeeCentimes,
        });
      }
    }
    return options;
  }
}

/**
 * Consent-aware bilingual Notification Adapter (WhatsApp / Email / SMS).
 * Enforces PRD FR-176..FR-178: Marketing messages require explicit consent; failures never block orders.
 */
export class SafeNotificationDispatcher {
  constructor({ enabledChannels = [] } = {}) {
    this.enabledChannels = new Set(enabledChannels);
    this.outbox = [];
  }

  dispatch({ channel, category, locale, recipient, templateCode, hasMarketingConsent = false }) {
    if (!["WHATSAPP", "EMAIL", "SMS"].includes(channel)) {
      throw new Error(`Unsupported notification channel '${channel}'`);
    }
    if (!["TRANSACTIONAL", "MARKETING"].includes(category)) {
      throw new Error(`Unsupported notification category '${category}'`);
    }
    if (category === "MARKETING" && hasMarketingConsent !== true) {
      const record = {
        channel,
        category,
        locale,
        recipient,
        templateCode,
        status: "SKIPPED_NO_CONSENT",
      };
      this.outbox.push(record);
      return record;
    }
    const status = this.enabledChannels.has(channel) ? "QUEUED" : "PROVIDER_DISABLED_SAFE_SKIP";
    const record = { channel, category, locale, recipient, templateCode, status };
    this.outbox.push(record);
    return record;
  }
}
