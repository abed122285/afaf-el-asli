import { createHash } from "node:crypto";
import { assertPermission, PERMISSIONS } from "../security/rbac.mjs";
import { NORMALIZED_PAYMENT_STATUS, sanitizeFailureMessage } from "./state-machine.mjs";
import { BlockedOfficialCibEdahabiaAdapter } from "./providers.mjs";

export class PaymentServiceError extends Error {
  constructor(code, message, statusCode = 400, details = {}) {
    super(message);
    this.name = "PaymentServiceError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

function sha256Hex(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

/**
 * Provider-Independent Payment Orchestration & Reconciliation Service (Phase 5).
 *
 * - Strictly separates sandbox and production configurations.
 * - Never trusts browser return URLs or client amounts.
 * - Always cross-checks notifications against independent server-side status queries.
 * - Flags any disagreement or tampering as UNKNOWN + MISMATCH without marking order PAID.
 * - Persists all payment attempts, events, status history, and reconciliations in SQLite WAL.
 */
export class PaymentOrchestrationService {
  constructor({
    dbEngine,
    checkoutService,
    provider = new BlockedOfficialCibEdahabiaAdapter({ environment: "sandbox" }),
    configuredEnvironment = process.env.PAYMENT_MODE === "live" ? "production" : "sandbox",
    enabledMethods = [],
    releaseOnVerifiedFailure = false,
  }) {
    if (!dbEngine || !checkoutService) {
      throw new Error("dbEngine and checkoutService are required");
    }
    if (provider.environment !== configuredEnvironment) {
      throw new Error(
        `Environment isolation violation: provider environment '${provider.environment}' does not match configured '${configuredEnvironment}'`,
      );
    }
    this.db = dbEngine;
    this.checkoutService = checkoutService;
    this.provider = provider;
    this.environment = configuredEnvironment;
    this.enabledMethods = new Set(enabledMethods);
    this.releaseOnVerifiedFailure = Boolean(releaseOnVerifiedFailure);
  }

  getPublicPaymentConfig() {
    return {
      environment: this.environment,
      providerId: this.provider.id,
      isOfficialLiveProvider: this.provider.capabilities.isOfficialLiveProvider,
      onboardingStatus: this.provider.onboardingStatus || (this.provider.isMockTestOnly ? "ISOLATED_TEST_MOCK_ONLY" : "CONFIGURED"),
      enabledOnlineMethods: Array.from(this.enabledMethods).filter((m) => this.provider.supportsMethod(m)),
      codEnabled: true,
    };
  }

  /**
   * Initializes an online payment session for an existing eligible order.
   * Authoritative amount & currency are retrieved strictly from the database.
   */
  async initiatePayment({
    publicReference,
    method,
    idempotencyKey,
    customerId = null,
    guestAccessToken = null,
  }) {
    await this.checkoutService.ensureInitialized();

    if (!idempotencyKey || typeof idempotencyKey !== "string" || idempotencyKey.trim().length < 8) {
      throw new PaymentServiceError("IDEMPOTENCY_KEY_REQUIRED", "A unique idempotencyKey (>= 8 chars) is required");
    }
    if (!["CIB", "EDAHABIA"].includes(method)) {
      throw new PaymentServiceError("UNSUPPORTED_PAYMENT_METHOD", `Unsupported online payment method '${method}'`);
    }
    if (!this.enabledMethods.has(method) || !this.provider.supportsMethod(method)) {
      throw new PaymentServiceError(
        "PAYMENT_METHOD_DISABLED",
        `Online payment method '${method}' is not enabled or configured`,
        503,
      );
    }

    const guestAccessTokenHash = guestAccessToken ? sha256Hex(guestAccessToken) : null;

    // 1. Pre-check order & retrieve authoritative amount/currency from DB
    const statusView = await this.db.run("payment_status_for_order", {
      publicReference,
      customerId,
      guestAccessTokenHash,
    });

    // 2. Create provider payment session (throws PROVIDER_ONBOARDING_REQUIRED for blocked official adapter)
    const session = await this.provider.createSession({
      orderReference: statusView.orderReference,
      method,
      amountCentimes: statusView.totalCentimes,
      currencyCode: statusView.currencyCode,
      idempotencyKey: idempotencyKey.trim(),
    });

    // 3. Persist payment attempt atomically with idempotency
    const result = await this.db.run("payment_initiate_tx", {
      publicReference,
      customerId,
      guestAccessTokenHash,
      provider: this.provider.id,
      method,
      environment: this.environment,
      idempotencyKey: idempotencyKey.trim(),
      providerReference: session.providerReference,
      merchantReference: session.merchantReference,
      initialStatus: session.initialStatus || NORMALIZED_PAYMENT_STATUS.PENDING,
    });

    return {
      ...result,
      redirectUrl: session.redirectUrl || null,
      environment: this.environment,
    };
  }

  /**
   * Processes a server-to-server provider notification and independently cross-checks
   * the transaction status with the provider's status query API.
   */
  async processProviderNotification({ providerId, rawBody, headers }) {
    await this.checkoutService.ensureInitialized();
    if (providerId !== this.provider.id) {
      throw new PaymentServiceError("UNKNOWN_PROVIDER", `Provider '${providerId}' is not active`, 404);
    }

    const verified = await this.provider.verifyNotification({ rawBody, headers });
    if (!verified.authentic) {
      throw new PaymentServiceError(
        "INVALID_NOTIFICATION",
        `Provider notification rejected: ${verified.reason}`,
        401,
      );
    }

    // Independent server-side status query verification
    let mismatchReason = null;
    let finalStatus = verified.status;
    try {
      const queried = await this.provider.queryTransactionStatus({
        providerReference: verified.providerReference,
      });
      if (!queried.found) {
        mismatchReason = `STATUS_QUERY_NOT_FOUND: provider does not recognize ${verified.providerReference}`;
      } else {
        if (queried.status !== verified.status) {
          mismatchReason = `STATUS_QUERY_MISMATCH: notification=${verified.status}, query=${queried.status}`;
        } else if (
          verified.amountCentimes !== null &&
          queried.amountCentimes !== undefined &&
          Number(queried.amountCentimes) !== Number(verified.amountCentimes)
        ) {
          mismatchReason = `QUERY_AMOUNT_MISMATCH: notification=${verified.amountCentimes}, query=${queried.amountCentimes}`;
        }
      }
    } catch (err) {
      // Timeout must NOT automatically mark payment as FAILED or release inventory!
      if (err.code === "PROVIDER_TIMEOUT") {
        finalStatus = NORMALIZED_PAYMENT_STATUS.UNKNOWN;
      } else {
        mismatchReason = `STATUS_QUERY_ERROR: ${sanitizeFailureMessage(err.message)}`;
      }
    }

    const txResult = await this.db.run("payment_record_verified_result_tx", {
      provider: this.provider.id,
      providerEventId: verified.eventId,
      eventType: verified.eventType,
      verificationMethod: verified.verificationMethod,
      providerReference: verified.providerReference,
      reportedStatus: finalStatus,
      reportedAmountCentimes: verified.amountCentimes,
      reportedCurrency: verified.currencyCode,
      reportedMerchantReference: verified.merchantReference,
      reportedOrderReference: verified.orderReference,
      failureCode: verified.failureCode,
      failureMessageSanitized: sanitizeFailureMessage(verified.failureMessage),
      redactedPayload: verified.redactedPayload,
      source: "NOTIFICATION",
      releaseOnVerifiedFailure: this.releaseOnVerifiedFailure,
      mismatchReason,
    });

    if (txResult.reservationsReleased > 0 && txResult.order?.id) {
      const adminOrd = await this.db.run("order_get_admin", { orderIdOrRef: txResult.order.id });
      const vids = (adminOrd.items || []).map((i) => i.variant_id).filter(Boolean);
      await this.checkoutService.syncVariantStockFromDb(vids);
    }

    return txResult;
  }

  /**
   * Triggers an independent server-side status query for a payment attempt.
   */
  async verifyPaymentIndependently({ paymentId }) {
    await this.checkoutService.ensureInitialized();
    const detail = await this.db.run("payment_get_detail", { paymentId });
    const att = detail.payment;

    let queried;
    try {
      queried = await this.provider.queryTransactionStatus({
        providerReference: att.provider_reference,
      });
    } catch (err) {
      if (err.code === "PROVIDER_TIMEOUT") {
        return {
          payment: att,
          verificationOutcome: "TIMEOUT_KEPT_PENDING",
          message: "Provider query timed out; payment status unchanged and inventory preserved",
        };
      }
      throw err;
    }

    if (!queried.found) {
      return this.db.run("payment_record_verified_result_tx", {
        provider: att.provider,
        providerEventId: `query-missing:${att.id}:${Date.now()}`,
        eventType: "status.query.missing",
        verificationMethod: "SERVER_STATUS_QUERY",
        paymentAttemptId: att.id,
        providerReference: att.provider_reference,
        reportedStatus: NORMALIZED_PAYMENT_STATUS.UNKNOWN,
        source: "STATUS_QUERY",
        mismatchReason: "MISSING_PROVIDER_TRANSACTION",
      });
    }

    return this.db.run("payment_record_verified_result_tx", {
      provider: att.provider,
      providerEventId: `query:${att.id}:${queried.status}:${queried.amountCentimes}`,
      eventType: "status.query.verified",
      verificationMethod: "SERVER_STATUS_QUERY",
      paymentAttemptId: att.id,
      providerReference: att.provider_reference,
      reportedStatus: queried.status,
      reportedAmountCentimes: queried.amountCentimes,
      reportedCurrency: queried.currencyCode,
      reportedMerchantReference: queried.merchantReference,
      reportedOrderReference: queried.orderReference,
      source: "STATUS_QUERY",
      releaseOnVerifiedFailure: this.releaseOnVerifiedFailure,
    });
  }

  async getCustomerPaymentStatus({ publicReference, customerId = null, guestAccessToken = null }) {
    await this.checkoutService.ensureInitialized();
    return this.db.run("payment_status_for_order", {
      publicReference,
      customerId,
      guestAccessTokenHash: guestAccessToken ? sha256Hex(guestAccessToken) : null,
    });
  }

  // --- Admin Payment & Reconciliation Operations (RBAC Enforced) ---
  async listAdminPayments({ actorStaff, status = null, reconciliationStatus = null, q = null }) {
    assertPermission(actorStaff, PERMISSIONS.PAYMENTS_READ);
    await this.checkoutService.ensureInitialized();
    return this.db.run("payment_list_admin", { status, reconciliationStatus, q });
  }

  async getAdminPaymentDetail({ actorStaff, paymentId }) {
    assertPermission(actorStaff, PERMISSIONS.PAYMENTS_READ);
    await this.checkoutService.ensureInitialized();
    return this.db.run("payment_get_detail", { paymentId });
  }

  async reconcileProviderReport({ actorStaff, provider = null, providerTransactions = [] }) {
    assertPermission(actorStaff, PERMISSIONS.PAYMENTS_RECONCILE);
    await this.checkoutService.ensureInitialized();
    return this.db.run("payment_reconcile_report_tx", {
      provider: provider || this.provider.id,
      providerTransactions,
      staffId: actorStaff.sub || actorStaff.id,
    });
  }

  async flagReconciliationForReview({ actorStaff, reconciliationId, reviewStatus = "UNDER_REVIEW", notes = "" }) {
    assertPermission(actorStaff, PERMISSIONS.PAYMENTS_RECONCILE);
    await this.checkoutService.ensureInitialized();
    return this.db.run("payment_flag_reconciliation_tx", {
      reconciliationId,
      staffId: actorStaff.sub || actorStaff.id,
      reviewStatus,
      notes,
    });
  }
}
