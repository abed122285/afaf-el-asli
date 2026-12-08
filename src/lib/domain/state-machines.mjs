export const ABAYA_SIZES = Object.freeze([40, 42, 44, 46, 48, 50, 52]);

export const ORDER_STATUS = Object.freeze({
  PENDING_CONFIRMATION: "PENDING_CONFIRMATION",
  PENDING_PAYMENT: "PENDING_PAYMENT",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  PAID: "PAID",
  CONFIRMED: "CONFIRMED",
  PROCESSING: "PROCESSING",
  READY_FOR_SHIPMENT: "READY_FOR_SHIPMENT",
  SHIPPED: "SHIPPED",
  READY_AT_STOP_DESK: "READY_AT_STOP_DESK",
  DELIVERED: "DELIVERED",
  DELIVERY_FAILED: "DELIVERY_FAILED",
  RETURN_REQUESTED: "RETURN_REQUESTED",
  RETURNED: "RETURNED",
  CANCELLED: "CANCELLED",
  REFUNDED: "REFUNDED",
});

export const PAYMENT_STATUS = Object.freeze({
  UNPAID: "UNPAID",
  INITIATED: "INITIATED",
  PENDING: "PENDING",
  SUCCEEDED: "SUCCEEDED",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
  REFUND_PENDING: "REFUND_PENDING",
  REFUNDED: "REFUNDED",
  PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
});

const ORDER_TRANSITIONS = Object.freeze({
  [ORDER_STATUS.PENDING_CONFIRMATION]: [ORDER_STATUS.CONFIRMED, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.PENDING_PAYMENT]: [
    ORDER_STATUS.PAID,
    ORDER_STATUS.PAYMENT_FAILED,
    ORDER_STATUS.CANCELLED,
  ],
  [ORDER_STATUS.PAYMENT_FAILED]: [ORDER_STATUS.PENDING_PAYMENT, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.PAID]: [ORDER_STATUS.PROCESSING, ORDER_STATUS.CANCELLED, ORDER_STATUS.REFUNDED],
  [ORDER_STATUS.CONFIRMED]: [ORDER_STATUS.PROCESSING, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.PROCESSING]: [ORDER_STATUS.READY_FOR_SHIPMENT, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.READY_FOR_SHIPMENT]: [ORDER_STATUS.SHIPPED, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.SHIPPED]: [
    ORDER_STATUS.READY_AT_STOP_DESK,
    ORDER_STATUS.DELIVERED,
    ORDER_STATUS.DELIVERY_FAILED,
  ],
  [ORDER_STATUS.READY_AT_STOP_DESK]: [ORDER_STATUS.DELIVERED, ORDER_STATUS.DELIVERY_FAILED],
  [ORDER_STATUS.DELIVERY_FAILED]: [ORDER_STATUS.SHIPPED, ORDER_STATUS.RETURNED],
  [ORDER_STATUS.DELIVERED]: [ORDER_STATUS.RETURN_REQUESTED],
  [ORDER_STATUS.RETURN_REQUESTED]: [ORDER_STATUS.RETURNED, ORDER_STATUS.DELIVERED],
  [ORDER_STATUS.RETURNED]: [ORDER_STATUS.REFUNDED],
  [ORDER_STATUS.CANCELLED]: [],
  [ORDER_STATUS.REFUNDED]: [],
});

/**
 * Enforces PRD FR-021, FR-022, FR-023:
 * Numeric sizes 40-52 apply ONLY to Abayas, never to Hijabs.
 */
export function validateVariantAttributes({ categorySlug, abayaSize, attributes = {} }) {
  if (categorySlug === "abayas") {
    if (!ABAYA_SIZES.includes(abayaSize)) {
      throw new Error(`Abaya variant requires an approved numeric size (${ABAYA_SIZES.join(", ")})`);
    }
    return { valid: true, categorySlug, abayaSize };
  }
  if (categorySlug === "hijabs") {
    if (abayaSize !== null && abayaSize !== undefined) {
      throw new Error("Hijab variants must NEVER use Abaya numeric sizes (40-52)");
    }
    if (typeof attributes !== "object" || attributes === null || Array.isArray(attributes)) {
      throw new Error("Hijab variant attributes must be a structured object");
    }
    return { valid: true, categorySlug, attributes };
  }
  throw new Error(`Unsupported MVP category '${categorySlug}'. Only 'abayas' and 'hijabs' allowed.`);
}

/**
 * Enforces PRD FR-030..FR-037:
 * Automated Abaya size recommendations MUST remain disabled until the workshop
 * supplies and approves the real measurement chart & fit rules.
 */
export function evaluateSizeAssistantAvailability({
  featureFlagEnabled = false,
  workshopChartApproved = false,
} = {}) {
  const automatedRecommendationEnabled = Boolean(featureFlagEnabled && workshopChartApproved);
  return {
    staticSizeGuideVisible: true,
    automatedRecommendationEnabled,
    reason: automatedRecommendationEnabled
      ? "APPROVED_WORKSHOP_CHART_ACTIVE"
      : "PENDING_WORKSHOP_MEASUREMENT_CHART_APPROVAL",
  };
}

/**
 * Returns initial order & payment status enforcing COD vs Online invariants (PRD §9.1–§9.4).
 */
export function getInitialOrderStatuses(paymentMethod) {
  if (paymentMethod === "COD") {
    return {
      orderStatus: ORDER_STATUS.PENDING_CONFIRMATION,
      paymentStatus: PAYMENT_STATUS.UNPAID,
    };
  }
  if (paymentMethod === "CIB" || paymentMethod === "EDAHABIA") {
    return {
      orderStatus: ORDER_STATUS.PENDING_PAYMENT,
      paymentStatus: PAYMENT_STATUS.INITIATED,
    };
  }
  throw new Error(`Unsupported payment method '${paymentMethod}'`);
}

/**
 * Validates state transitions and strictly blocks client-side payment verification.
 */
export function assertOrderTransition({
  fromStatus,
  toStatus,
  verifiedByServerCallback = false,
}) {
  const allowed = ORDER_TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    throw new Error(`Invalid order transition: ${fromStatus} -> ${toStatus}`);
  }
  if (toStatus === ORDER_STATUS.PAID && verifiedByServerCallback !== true) {
    throw new Error(
      "Security invariant violation: Order cannot transition to PAID without server-side provider verification",
    );
  }
  return true;
}

/**
 * Pure transactional inventory calculation preventing overselling (PRD FR-123..FR-128).
 */
export function reserveInventoryState({ onHand, reserved }, quantity) {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error("Reservation quantity must be a positive integer");
  }
  const available = onHand - reserved;
  if (quantity > available) {
    throw new Error(`Insufficient stock: requested ${quantity}, available ${available}`);
  }
  return { onHand, reserved: reserved + quantity, available: available - quantity };
}
