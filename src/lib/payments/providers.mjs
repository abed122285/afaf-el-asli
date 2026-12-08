import { createHmac, timingSafeEqual } from "node:crypto";
import { NORMALIZED_PAYMENT_STATUS } from "./state-machine.mjs";

export class PaymentProviderError extends Error {
  constructor(code, message, statusCode = 503) {
    super(message);
    this.name = "PaymentProviderError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Provider-Independent Payment Adapter Contract.
 * Both CIB and Edahabia may be routed through one shared gateway or separate
 * configurations depending on the acquiring bank's official documentation.
 */
export class PaymentProviderAdapter {
  constructor({ id, environment = "sandbox", supportedMethods = [], supportsRefunds = false }) {
    if (!["sandbox", "production"].includes(environment)) {
      throw new Error("Provider environment must be 'sandbox' or 'production'");
    }
    this.id = id;
    this.environment = environment;
    this.capabilities = Object.freeze({
      supportedMethods: Object.freeze([...supportedMethods]),
      supportsRefunds: Boolean(supportsRefunds),
      isOfficialLiveProvider: false,
    });
  }

  supportsMethod(method) {
    return this.capabilities.supportedMethods.includes(method);
  }
}

/**
 * Official SATIM / GIE Monétique CIB & Edahabia Adapter Slot.
 *
 * STATUS: BLOCKED — Pending acquiring bank contract, official merchant API
 * documentation, GIE Monétique Web-Marchand authorization, and SATIM sandbox
 * credentials (OPEN-17).
 *
 * Zero endpoints, signatures, credentials, or status codes are invented here.
 */
export class BlockedOfficialCibEdahabiaAdapter extends PaymentProviderAdapter {
  constructor({ environment = "sandbox", supportedMethods = ["CIB", "EDAHABIA"] } = {}) {
    super({
      id: "satim_gie_official",
      environment,
      supportedMethods,
      supportsRefunds: false,
    });
    this.onboardingStatus = "BLOCKED_PENDING_BANK_SATIM_CREDENTIALS_AND_API_SPEC";
  }

  async createSession() {
    throw new PaymentProviderError(
      "PROVIDER_ONBOARDING_REQUIRED",
      "Official CIB/Edahabia gateway integration is blocked until acquiring bank contract, official SATIM/GIE Monétique API specification, and merchant sandbox credentials are supplied.",
      503,
    );
  }

  async verifyNotification() {
    throw new PaymentProviderError(
      "PROVIDER_ONBOARDING_REQUIRED",
      "Official notification verification protocol cannot be activated until official acquiring bank / SATIM documentation is supplied.",
      503,
    );
  }

  async queryTransactionStatus() {
    throw new PaymentProviderError(
      "PROVIDER_ONBOARDING_REQUIRED",
      "Official server-side status query cannot be executed until official SATIM / acquiring bank credentials and API documentation are supplied.",
      503,
    );
  }
}

/**
 * ISOLATED TEST-ONLY MOCK PAYMENT PROVIDER.
 *
 * STRICT RULE: Permitted ONLY in automated tests (requires allowTestMock: true).
 * Must NEVER be represented as an actual SATIM, CIB, or Edahabia integration.
 */
export class IsolatedTestMockPaymentProvider extends PaymentProviderAdapter {
  constructor({
    environment = "sandbox",
    sharedSecret,
    supportedMethods = ["CIB", "EDAHABIA"],
    supportsRefunds = false,
    allowTestMock = false,
    maxReplayAgeSeconds = 300,
  } = {}) {
    if (allowTestMock !== true || process.env.NODE_ENV === "production") {
      throw new Error(
        "IsolatedTestMockPaymentProvider is strictly restricted to isolated automated tests and forbidden in production",
      );
    }
    if (!sharedSecret || sharedSecret.length < 16) {
      throw new Error("Mock test provider requires a test sharedSecret");
    }
    super({
      id: "isolated_test_mock_gateway",
      environment,
      supportedMethods,
      supportsRefunds,
    });
    this.sharedSecret = sharedSecret;
    this.maxReplayAgeSeconds = maxReplayAgeSeconds;
    this.isMockTestOnly = true;
    this.mockLedger = new Map();
    this.forceTimeoutOnRef = new Set();
  }

  async createSession({ orderReference, method, amountCentimes, currencyCode, idempotencyKey }) {
    if (!this.supportsMethod(method)) {
      throw new PaymentProviderError("UNSUPPORTED_METHOD", `Method '${method}' unsupported`, 400);
    }
    const providerReference = `MOCK-${idempotencyKey.slice(0, 12).toUpperCase()}`;
    const record = {
      providerReference,
      merchantReference: orderReference,
      orderReference,
      method,
      amountCentimes,
      currencyCode,
      status: NORMALIZED_PAYMENT_STATUS.PENDING,
    };
    this.mockLedger.set(providerReference, record);
    return {
      providerReference,
      merchantReference: orderReference,
      redirectUrl: `/mock-hosted-gateway/pay/${providerReference}`,
      initialStatus: NORMALIZED_PAYMENT_STATUS.PENDING,
    };
  }

  /** Test helper to control what the independent server-side status query returns */
  setMockProviderStatus(providerReference, patch) {
    const existing = this.mockLedger.get(providerReference) || { providerReference };
    this.mockLedger.set(providerReference, { ...existing, ...patch });
  }

  signTestNotification(rawBody) {
    return createHmac("sha256", this.sharedSecret).update(rawBody).digest("hex");
  }

  async verifyNotification({ rawBody, headers }) {
    const sig = headers["x-mock-signature"];
    if (!sig) {
      return { authentic: false, reason: "MISSING_SIGNATURE" };
    }
    const expected = this.signTestNotification(rawBody);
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
    if (
      typeof parsed.timestampSec !== "number" ||
      Math.abs(nowSec - parsed.timestampSec) > this.maxReplayAgeSeconds
    ) {
      return { authentic: false, reason: "REPLAY_WINDOW_EXCEEDED" };
    }

    if (!parsed.eventId || !parsed.providerReference || !parsed.status) {
      return { authentic: false, reason: "MISSING_REQUIRED_FIELDS" };
    }

    return {
      authentic: true,
      verificationMethod: "TEST_MOCK_HMAC_SHA256",
      eventId: String(parsed.eventId),
      eventType: String(parsed.eventType || "payment.updated"),
      providerReference: String(parsed.providerReference),
      merchantReference: parsed.merchantReference ? String(parsed.merchantReference) : null,
      orderReference: parsed.orderReference ? String(parsed.orderReference) : null,
      amountCentimes: parsed.amountCentimes !== undefined ? Number(parsed.amountCentimes) : null,
      currencyCode: parsed.currencyCode ? String(parsed.currencyCode) : null,
      status: String(parsed.status),
      failureCode: parsed.failureCode ? String(parsed.failureCode) : null,
      failureMessage: parsed.failureMessage ? String(parsed.failureMessage) : null,
      redactedPayload: {
        eventId: parsed.eventId,
        providerReference: parsed.providerReference,
        status: parsed.status,
        amountCentimes: parsed.amountCentimes,
        currencyCode: parsed.currencyCode,
      },
    };
  }

  async queryTransactionStatus({ providerReference }) {
    if (this.forceTimeoutOnRef.has(providerReference)) {
      throw new PaymentProviderError("PROVIDER_TIMEOUT", "Simulated provider timeout", 504);
    }
    const record = this.mockLedger.get(providerReference);
    if (!record) {
      return { found: false, providerReference };
    }
    return { found: true, ...record };
  }
}
