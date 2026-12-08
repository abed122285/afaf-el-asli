import { createHmac, timingSafeEqual } from "node:crypto";
import { SHIPMENT_STATUS } from "./state-machine.mjs";

export class CourierProviderError extends Error {
  constructor(code, message, statusCode = 503) {
    super(message);
    this.name = "CourierProviderError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export class CourierProviderAdapter {
  constructor({ code, environment = "sandbox", capabilities = {} }) {
    if (!["sandbox", "production"].includes(environment)) {
      throw new Error("Courier environment must be 'sandbox' or 'production'");
    }
    this.code = code;
    this.environment = environment;
    this.capabilities = Object.freeze({
      supportsHome: Boolean(capabilities.supportsHome),
      supportsStopDesk: Boolean(capabilities.supportsStopDesk),
      supportsShipmentApi: Boolean(capabilities.supportsShipmentApi),
      supportsTrackingQuery: Boolean(capabilities.supportsTrackingQuery),
      supportsWebhooks: Boolean(capabilities.supportsWebhooks),
      supportsCancelApi: Boolean(capabilities.supportsCancelApi),
      supportsCodReporting: Boolean(capabilities.supportsCodReporting),
      isOfficialLiveProvider: Boolean(capabilities.isOfficialLiveProvider),
    });
  }
}

/**
 * Disabled Official Courier Adapter Slot.
 * Remains disabled until signed Algerian courier contracts, API documentation,
 * verified coverage/rate cards, and credentials are supplied (OPEN-15, OPEN-16).
 */
export class BlockedOfficialCourierAdapter extends CourierProviderAdapter {
  constructor({ code = "unconfigured_dz_courier", environment = "sandbox" } = {}) {
    super({
      code,
      environment,
      capabilities: {
        supportsHome: false,
        supportsStopDesk: false,
        supportsShipmentApi: false,
        supportsTrackingQuery: false,
        supportsWebhooks: false,
        supportsCancelApi: false,
        supportsCodReporting: false,
        isOfficialLiveProvider: false,
      },
    });
    this.onboardingStatus = "BLOCKED_PENDING_COURIER_CONTRACT_API_DOCS_AND_CREDENTIALS";
  }

  async createShipment() {
    throw new CourierProviderError(
      "COURIER_PROVIDER_UNCONFIGURED",
      "No official Algerian courier API is configured. Use manual shipment entry or complete courier onboarding.",
      503,
    );
  }

  async queryTracking() {
    throw new CourierProviderError("COURIER_PROVIDER_UNCONFIGURED", "Tracking query unavailable without configured courier API", 503);
  }

  async verifyWebhook() {
    throw new CourierProviderError("COURIER_PROVIDER_UNCONFIGURED", "Courier webhook verification protocol unavailable without official API docs", 503);
  }
}

/**
 * ISOLATED TEST-ONLY MOCK COURIER ADAPTER.
 * Strictly restricted to automated tests (requires allowTestMock: true).
 */
export class IsolatedTestMockCourierAdapter extends CourierProviderAdapter {
  constructor({
    code = "isolated_test_mock_courier",
    environment = "sandbox",
    webhookSecret,
    allowTestMock = false,
    maxReplayAgeSeconds = 300,
  } = {}) {
    if (allowTestMock !== true || process.env.NODE_ENV === "production") {
      throw new Error("IsolatedTestMockCourierAdapter is strictly restricted to isolated automated tests");
    }
    super({
      code,
      environment,
      capabilities: {
        supportsHome: true,
        supportsStopDesk: true,
        supportsShipmentApi: true,
        supportsTrackingQuery: true,
        supportsWebhooks: true,
        supportsCancelApi: true,
        supportsCodReporting: true,
        isOfficialLiveProvider: false,
      },
    });
    this.webhookSecret = webhookSecret;
    this.maxReplayAgeSeconds = maxReplayAgeSeconds;
    this.isMockTestOnly = true;
    this.mockShipments = new Map();
    this.forceTimeoutNextCreate = false;
  }

  async createShipment({ orderReference, idempotencyKey, codAmountCentimes }) {
    if (this.forceTimeoutNextCreate) {
      this.forceTimeoutNextCreate = false;
      throw new CourierProviderError("COURIER_TIMEOUT", "Simulated courier API timeout", 504);
    }
    const providerShipmentReference = `MTRK-${idempotencyKey.slice(0, 10).toUpperCase()}`;
    const record = {
      providerShipmentReference,
      orderReference,
      status: SHIPMENT_STATUS.READY_FOR_PICKUP,
      rawStatus: "MOCK_CREATED",
      trackingUrl: `https://mock-courier.test/track/${providerShipmentReference}`,
      codAmountCentimes,
    };
    this.mockShipments.set(providerShipmentReference, record);
    return record;
  }

  setMockTrackingStatus(providerShipmentReference, status) {
    const rec = this.mockShipments.get(providerShipmentReference) || { providerShipmentReference };
    this.mockShipments.set(providerShipmentReference, { ...rec, status });
  }

  async queryTracking({ providerShipmentReference }) {
    const rec = this.mockShipments.get(providerShipmentReference);
    if (!rec) return { found: false };
    return { found: true, status: rec.status, rawStatus: rec.rawStatus || rec.status };
  }

  signTestWebhook(rawBody) {
    return createHmac("sha256", this.webhookSecret).update(rawBody).digest("hex");
  }

  async verifyWebhook({ rawBody, headers }) {
    const sig = headers["x-mock-courier-signature"];
    if (!sig) return { authentic: false, reason: "MISSING_SIGNATURE" };
    const expected = this.signTestWebhook(rawBody);
    const a = Buffer.from(String(sig));
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { authentic: false, reason: "INVALID_SIGNATURE" };
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return { authentic: false, reason: "MALFORMED_PAYLOAD" };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof parsed.timestampSec !== "number" || Math.abs(nowSec - parsed.timestampSec) > this.maxReplayAgeSeconds) {
      return { authentic: false, reason: "REPLAY_WINDOW_EXCEEDED" };
    }
    if (!parsed.eventId || !parsed.providerShipmentReference || !parsed.status) {
      return { authentic: false, reason: "MISSING_REQUIRED_FIELDS" };
    }
    return {
      authentic: true,
      eventId: String(parsed.eventId),
      providerShipmentReference: String(parsed.providerShipmentReference),
      normalizedStatus: String(parsed.status),
      providerRawStatus: String(parsed.rawStatus || parsed.status),
      eventOccurredAt: parsed.eventOccurredAt || new Date().toISOString(),
      locationText: parsed.locationText || null,
      note: parsed.note || "",
      redactedPayload: {
        eventId: parsed.eventId,
        providerShipmentReference: parsed.providerShipmentReference,
        status: parsed.status,
      },
    };
  }
}
