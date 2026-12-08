import { createHash, randomBytes } from "node:crypto";
import { assertPermission, PERMISSIONS } from "../security/rbac.mjs";
import { assertShipmentTransition, SHIPMENT_STATUS } from "./state-machine.mjs";
import { BlockedOfficialCourierAdapter } from "./providers.mjs";

export class ShipmentServiceError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message);
    this.name = "ShipmentServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

function sha256Hex(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

function generatePublicTrackingReference() {
  return `TRK-${randomBytes(4).toString("hex").toUpperCase()}`;
}

/**
 * Multi-Provider Shipment & Tracking Orchestration Service (Phase 6).
 */
export class ShipmentTrackingService {
  constructor({ dbEngine, checkoutService, courierAdapters = [] }) {
    if (!dbEngine || !checkoutService) {
      throw new Error("dbEngine and checkoutService are required");
    }
    this.db = dbEngine;
    this.checkoutService = checkoutService;
    this.adapters = new Map();
    const defaultBlocked = new BlockedOfficialCourierAdapter();
    this.adapters.set(defaultBlocked.code, defaultBlocked);
    for (const adapter of courierAdapters) {
      this.adapters.set(adapter.code, adapter);
    }
  }

  listProviderStatuses() {
    return Array.from(this.adapters.values()).map((a) => ({
      code: a.code,
      environment: a.environment,
      capabilities: a.capabilities,
      onboardingStatus: a.onboardingStatus || (a.isMockTestOnly ? "ISOLATED_TEST_MOCK_ONLY" : "CONFIGURED"),
    }));
  }

  /**
   * Creates a shipment for an eligible confirmed/paid order.
   * - Supports both manual shipment creation (when courier API is unavailable)
   *   and documented provider API creation.
   * - Handles provider timeout safely by recording CREATION_PENDING/UNKNOWN
   *   without silently cancelling the customer order or creating duplicates.
   */
  async createShipment({
    actorStaff,
    orderReference,
    idempotencyKey,
    providerCode = "manual",
    manualTrackingNumber = null,
    useProviderApi = false,
  }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_UPDATE_STATUS);
    await this.checkoutService.ensureInitialized();

    if (!idempotencyKey || idempotencyKey.trim().length < 6) {
      throw new ShipmentServiceError("IDEMPOTENCY_KEY_REQUIRED", "idempotencyKey is required");
    }

    const orderDetail = await this.db.run("order_get_admin", { orderIdOrRef: orderReference });
    const order = orderDetail.order;
    if (!["CONFIRMED", "PAID", "PROCESSING", "READY_FOR_SHIPMENT"].includes(order.order_status)) {
      throw new ShipmentServiceError(
        "ORDER_NOT_ELIGIBLE_FOR_SHIPMENT",
        `Order in status '${order.order_status}' cannot create a shipment`,
        409,
      );
    }

    const publicTrackingReference = generatePublicTrackingReference();
    let providerShipmentReference = manualTrackingNumber;
    let initialStatus = SHIPMENT_STATUS.READY_FOR_PICKUP;
    let providerRawStatus = "MANUAL_CREATED";
    let trackingUrl = null;
    let enqueueNotification = true;

    if (useProviderApi) {
      const adapter = this.adapters.get(providerCode);
      if (!adapter) {
        throw new ShipmentServiceError("UNKNOWN_COURIER_PROVIDER", `Courier '${providerCode}' not registered`, 404);
      }
      if (!adapter.capabilities.supportsShipmentApi) {
        throw new ShipmentServiceError(
          "COURIER_PROVIDER_UNCONFIGURED",
          `Courier '${providerCode}' does not have an active official shipment API`,
          503,
        );
      }
      try {
        const res = await adapter.createShipment({
          orderReference: order.public_reference,
          idempotencyKey: idempotencyKey.trim(),
          codAmountCentimes: order.payment_method === "COD" ? order.total_centimes : 0,
        });
        providerShipmentReference = res.providerShipmentReference;
        initialStatus = res.status;
        providerRawStatus = res.rawStatus;
        trackingUrl = res.trackingUrl || null;
      } catch (err) {
        if (err.code === "COURIER_TIMEOUT") {
          // Do NOT blindly retry or cancel customer order; record CREATION_PENDING requiring status check
          initialStatus = SHIPMENT_STATUS.CREATION_PENDING;
          providerRawStatus = "TIMEOUT_REQUIRES_STATUS_CHECK";
          enqueueNotification = false;
        } else {
          throw err;
        }
      }
    }

    return this.db.run("shipment_create_tx", {
      orderReference: order.public_reference,
      idempotencyKey: idempotencyKey.trim(),
      providerCode,
      providerShipmentReference,
      publicTrackingReference,
      initialStatus,
      providerRawStatus,
      trackingUrl,
      staffId: actorStaff.sub || actorStaff.id,
      enqueueNotification,
    });
  }

  /**
   * Processes an incoming courier webhook, verifies authenticity via the provider adapter,
   * and cross-checks with queryTracking when supported.
   */
  async processCourierWebhook({ providerCode, rawBody, headers }) {
    await this.checkoutService.ensureInitialized();
    const adapter = this.adapters.get(providerCode);
    if (!adapter) {
      throw new ShipmentServiceError("UNKNOWN_COURIER_PROVIDER", `Courier '${providerCode}' not found`, 404);
    }

    const verified = await adapter.verifyWebhook({ rawBody, headers });
    if (!verified.authentic) {
      throw new ShipmentServiceError("INVALID_WEBHOOK", `Courier webhook rejected: ${verified.reason}`, 401);
    }

    let discrepancyFlagged = false;
    let note = verified.note || "";
    if (adapter.capabilities.supportsTrackingQuery) {
      const queried = await adapter.queryTracking({
        providerShipmentReference: verified.providerShipmentReference,
      });
      if (queried.found && queried.status !== verified.normalizedStatus) {
        discrepancyFlagged = true;
        note = `STATUS_QUERY_MISMATCH: webhook=${verified.normalizedStatus}, query=${queried.status}`;
      }
    }

    return this.db.run("shipment_record_event_tx", {
      providerCode,
      providerEventId: verified.eventId,
      providerShipmentReference: verified.providerShipmentReference,
      source: "WEBHOOK",
      normalizedStatus: verified.normalizedStatus,
      providerRawStatus: verified.providerRawStatus,
      eventOccurredAt: verified.eventOccurredAt,
      locationText: verified.locationText,
      note,
      discrepancyFlagged,
      redactedPayload: verified.redactedPayload,
    });
  }

  /**
   * RBAC-protected manual tracking update (explicitly tagged source='MANUAL' with staff & reason).
   */
  async recordManualTrackingEvent({ actorStaff, shipmentId, status, locationText = null, reason }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_UPDATE_STATUS);
    await this.checkoutService.ensureInitialized();
    if (!reason || String(reason).trim().length < 3) {
      throw new ShipmentServiceError("REASON_REQUIRED", "Manual tracking update requires an audit reason");
    }

    const detail = await this.db.run("shipment_get_admin", { shipmentId });
    assertShipmentTransition(detail.shipment.status, status);

    return this.db.run("shipment_record_event_tx", {
      providerCode: detail.shipment.provider_code || "manual",
      providerEventId: `manual:${shipmentId}:${Date.now()}:${randomBytes(3).toString("hex")}`,
      shipmentId,
      source: "MANUAL",
      normalizedStatus: status,
      providerRawStatus: `MANUAL:${status}`,
      eventOccurredAt: new Date().toISOString(),
      locationText,
      note: String(reason).trim(),
      actorStaffId: actorStaff.sub || actorStaff.id,
    });
  }

  /**
   * RBAC-protected COD collection / remittance status reconciliation (separate from shipment delivery!).
   */
  async updateCodCollectionStatus({ actorStaff, shipmentId, codCollectionStatus, reason }) {
    assertPermission(actorStaff, PERMISSIONS.PAYMENTS_RECONCILE);
    await this.checkoutService.ensureInitialized();
    return this.db.run("shipment_update_cod_collection_tx", {
      shipmentId,
      codCollectionStatus,
      reason,
      staffId: actorStaff.sub || actorStaff.id,
    });
  }

  async getTrackingView({ publicReference, customerId = null, guestAccessToken = null }) {
    await this.checkoutService.ensureInitialized();
    return this.db.run("shipment_tracking_view", {
      publicReference,
      customerId,
      guestAccessTokenHash: guestAccessToken ? sha256Hex(guestAccessToken) : null,
    });
  }

  async listAdminShipments({ actorStaff, status = null, provider = null, q = null }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_READ);
    await this.checkoutService.ensureInitialized();
    return this.db.run("shipment_list_admin", { status, provider, q });
  }

  async getAdminShipment({ actorStaff, shipmentId }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_READ);
    await this.checkoutService.ensureInitialized();
    return this.db.run("shipment_get_admin", { shipmentId });
  }
}
