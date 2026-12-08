export class NotificationChannelAdapter {
  constructor({ channel, providerCode, enabled = false }) {
    this.channel = channel;
    this.providerCode = providerCode;
    this.enabled = Boolean(enabled);
  }
}

/**
 * Disabled Channel Adapter for WhatsApp, Email, and SMS until official provider
 * credentials and approved templates are configured (OPEN-18).
 */
export class DisabledChannelAdapter extends NotificationChannelAdapter {
  constructor({ channel }) {
    super({ channel, providerCode: `${channel.toLowerCase()}_disabled`, enabled: false });
    this.onboardingStatus = "BLOCKED_PENDING_PROVIDER_CREDENTIALS_AND_TEMPLATES";
  }

  async send() {
    return {
      outcome: "PROVIDER_DISABLED",
      providerMessageRef: null,
      errorSanitized: `Channel ${this.channel} is disabled pending official provider credentials (OPEN-18)`,
    };
  }
}

/**
 * ISOLATED TEST-ONLY MOCK NOTIFICATION ADAPTER.
 * Strictly restricted to automated tests (requires allowTestMock: true).
 */
export class IsolatedTestMockNotificationAdapter extends NotificationChannelAdapter {
  constructor({ channel, allowTestMock = false } = {}) {
    if (allowTestMock !== true || process.env.NODE_ENV === "production") {
      throw new Error("IsolatedTestMockNotificationAdapter is strictly restricted to isolated automated tests");
    }
    super({ channel, providerCode: `mock_${channel.toLowerCase()}`, enabled: true });
    this.isMockTestOnly = true;
    this.behaviorQueue = [];
    this.sentLog = [];
  }

  queueBehavior(behavior) {
    this.behaviorQueue.push(behavior);
  }

  async send({ notificationId, recipient, subject, body }) {
    const next = this.behaviorQueue.shift() || { outcome: "ACCEPTED_BY_PROVIDER" };
    if (next.outcome === "ACCEPTED_BY_PROVIDER") {
      const ref = `MSG-${notificationId.slice(0, 8)}-${this.sentLog.length + 1}`;
      this.sentLog.push({ notificationId, recipient, subject, body, providerMessageRef: ref });
      return { outcome: "ACCEPTED_BY_PROVIDER", providerMessageRef: ref, errorSanitized: null };
    }
    return {
      outcome: next.outcome,
      providerMessageRef: null,
      errorSanitized: next.error || "Simulated provider failure",
    };
  }
}
