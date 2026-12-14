export const NORMALIZED_PAYMENT_STATUS = Object.freeze({
  CREATED: "CREATED",
  PENDING: "PENDING",
  SUCCEEDED: "SUCCEEDED",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
  UNKNOWN: "UNKNOWN",
  REFUND_PENDING: "REFUND_PENDING",
  REFUNDED: "REFUNDED",
});

export const RECONCILIATION_STATUS = Object.freeze({
  MATCHED: "MATCHED",
  PENDING: "PENDING",
  MISMATCH: "MISMATCH",
  MISSING_PROVIDER_TRANSACTION: "MISSING_PROVIDER_TRANSACTION",
  MISSING_LOCAL_TRANSACTION: "MISSING_LOCAL_TRANSACTION",
  REQUIRES_REVIEW: "REQUIRES_REVIEW",
});

const PAYMENT_TRANSITIONS = Object.freeze({
  CREATED: ["PENDING", "FAILED", "CANCELLED", "EXPIRED", "UNKNOWN"],
  PENDING: ["SUCCEEDED", "FAILED", "CANCELLED", "EXPIRED", "UNKNOWN"],
  UNKNOWN: ["PENDING", "SUCCEEDED", "FAILED", "CANCELLED", "EXPIRED"],
  FAILED: [],
  CANCELLED: [],
  EXPIRED: [],
  SUCCEEDED: ["REFUND_PENDING", "REFUNDED"],
  REFUND_PENDING: ["REFUNDED", "SUCCEEDED"],
  REFUNDED: [],
});

/**
 * Validates normalized payment state transitions.
 * - SUCCEEDED requires verifiedByServer === true (browser redirect alone is NEVER sufficient).
 * - REFUND_PENDING / REFUNDED are rejected unless providerCapabilities.supportsRefunds === true.
 */
export function assertPaymentTransition({
  fromStatus,
  toStatus,
  verifiedByServer = false,
  providerCapabilities = { supportsRefunds: false },
}) {
  if (fromStatus === toStatus) return true;
  const allowed = PAYMENT_TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    throw new Error(`Invalid payment transition: ${fromStatus} -> ${toStatus}`);
  }
  if (toStatus === NORMALIZED_PAYMENT_STATUS.SUCCEEDED && verifiedByServer !== true) {
    throw new Error("Payment cannot transition to SUCCEEDED without authoritative server-side verification");
  }
  if (
    (toStatus === NORMALIZED_PAYMENT_STATUS.REFUND_PENDING ||
      toStatus === NORMALIZED_PAYMENT_STATUS.REFUNDED) &&
    providerCapabilities?.supportsRefunds !== true
  ) {
    throw new Error("Refund transitions are disabled because the active payment provider does not support refunds");
  }
  return true;
}

/**
 * Strips any potential sensitive tokens/PANs before persisting or logging failure details.
 */
export function sanitizeFailureMessage(rawMessage) {
  if (!rawMessage) return null;
  return String(rawMessage)
    .replace(/\b\d{13,19}\b/g, "[REDACTED_NUMBER]")
    .replace(/(cvv|cvc|pin|secret|apikey|token)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .slice(0, 300);
}
