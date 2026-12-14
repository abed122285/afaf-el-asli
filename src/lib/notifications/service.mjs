import { assertPermission, PERMISSIONS } from "../security/rbac.mjs";
import { sanitizeFailureMessage } from "../payments/state-machine.mjs";
import { renderNotificationTemplate } from "./templates.mjs";
import { DisabledChannelAdapter } from "./providers.mjs";

/**
 * Durable Transactional Bilingual Notification Outbox & Worker Service (Phase 6).
 */
export class NotificationOutboxService {
  constructor({ dbEngine, checkoutService, channelAdapters = {} }) {
    if (!dbEngine || !checkoutService) {
      throw new Error("dbEngine and checkoutService are required");
    }
    this.db = dbEngine;
    this.checkoutService = checkoutService;
    this.adapters = {
      WHATSAPP: channelAdapters.WHATSAPP || new DisabledChannelAdapter({ channel: "WHATSAPP" }),
      EMAIL: channelAdapters.EMAIL || new DisabledChannelAdapter({ channel: "EMAIL" }),
      SMS: channelAdapters.SMS || new DisabledChannelAdapter({ channel: "SMS" }),
    };
  }

  getChannelStatuses() {
    return Object.entries(this.adapters).map(([channel, adapter]) => ({
      channel,
      providerCode: adapter.providerCode,
      enabled: adapter.enabled,
      onboardingStatus:
        adapter.onboardingStatus || (adapter.isMockTestOnly ? "ISOLATED_TEST_MOCK_ONLY" : "CONFIGURED"),
    }));
  }

  async enqueueTransactional({
    orderId = null,
    customerId = null,
    channel,
    templateCode,
    locale = "ar",
    recipient,
    variables = {},
    idempotencyKey,
    maxAttempts = 3,
  }) {
    await this.checkoutService.ensureInitialized();
    // Validate template renders cleanly before persisting
    renderNotificationTemplate({ templateCode, locale, variables, format: "text" });
    return this.db.run("notif_enqueue_tx", {
      orderId,
      customerId,
      channel,
      category: "TRANSACTIONAL",
      templateCode,
      locale,
      recipient,
      variables,
      idempotencyKey,
      maxAttempts,
    });
  }

  async recoverInterruptedWorkerJobs() {
    await this.checkoutService.ensureInitialized();
    return this.db.run("notif_recover_stuck_tx");
  }

  /**
   * Atomically claims due QUEUED outbox notifications and dispatches them through
   * the configured channel adapter. Safe for concurrent worker invocations.
   */
  async processPendingBatch({ limit = 10, retryDelaySeconds = 0 } = {}) {
    await this.checkoutService.ensureInitialized();
    const { claimed } = await this.db.run("notif_claim_batch_tx", { limit });
    const processed = [];

    for (const job of claimed) {
      const adapter = this.adapters[job.channel] || new DisabledChannelAdapter({ channel: job.channel });
      const vars = JSON.parse(job.payload_vars_json || "{}");
      const rendered = renderNotificationTemplate({
        templateCode: job.template_code,
        locale: job.locale,
        variables: vars,
        format: job.channel === "EMAIL" ? "html" : "text",
      });

      const sendResult = await adapter.send({
        notificationId: job.id,
        recipient: job.recipient,
        subject: rendered.subject,
        body: rendered.body,
      });

      const completed = await this.db.run("notif_complete_attempt_tx", {
        notificationId: job.id,
        providerCode: adapter.providerCode,
        outcome: sendResult.outcome,
        providerMessageRef: sendResult.providerMessageRef,
        errorSanitized: sanitizeFailureMessage(sendResult.errorSanitized),
        retryDelaySeconds,
      });
      processed.push(completed);
    }

    return { claimedCount: claimed.length, processed };
  }

  async recordDeliveryReceipt({ providerMessageRef }) {
    await this.checkoutService.ensureInitialized();
    return this.db.run("notif_record_receipt_tx", { providerMessageRef });
  }

  async setCustomerPreferences({ customerId, allowWhatsappTransactional, allowEmailTransactional, allowSmsTransactional }) {
    await this.checkoutService.ensureInitialized();
    return this.db.run("notif_set_pref_tx", {
      customerId,
      allowWhatsappTransactional,
      allowEmailTransactional,
      allowSmsTransactional,
    });
  }

  async listAdminNotifications({ actorStaff, status = null }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_READ);
    await this.checkoutService.ensureInitialized();
    const data = await this.db.run("notif_list_admin", { status });
    return { channels: this.getChannelStatuses(), ...data };
  }

  async manualRetry({ actorStaff, notificationId }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_UPDATE_STATUS);
    await this.checkoutService.ensureInitialized();
    return this.db.run("notif_manual_retry_tx", {
      notificationId,
      staffId: actorStaff.sub || actorStaff.id,
    });
  }
}
