import { getDictionary, resolveLocale } from "../lib/i18n/index.mjs";
import { escapeHtml } from "../lib/security/session.mjs";
import { hasPermission, PERMISSIONS } from "../lib/security/rbac.mjs";

function readRawBody(req, maxBytes = 65536) {
  if (req && req.body !== undefined && req.body !== null) {
    const text = Buffer.isBuffer(req.body)
      ? req.body.toString("utf8")
      : typeof req.body === "string"
        ? req.body
        : JSON.stringify(req.body);
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      return Promise.reject(new Error("PAYLOAD_TOO_LARGE"));
    }
    return Promise.resolve(text);
  }
  if (req && req.readableEnded) {
    return Promise.resolve("");
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    req.on("data", (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export async function handlePhase6Routes({
  req,
  res,
  url,
  pathname,
  readJsonBody,
  getAuthenticatedStaff,
  getAuthenticatedCustomer,
  requireCsrf,
  renderPageShell,
  shipmentService,
  notificationService,
}) {
  // 1. Customer & Guest Shipment Tracking APIs
  const guestTrackMatch = pathname.match(/^\/api\/tracking\/guest\/([A-Z0-9-]+)$/);
  if (req.method === "GET" && guestTrackMatch) {
    try {
      const token = req.headers["x-order-access-token"] || url.searchParams.get("token");
      const data = await shipmentService.getTrackingView({
        publicReference: guestTrackMatch[1],
        guestAccessToken: token,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "TRACKING_ERROR", message: err.message }));
    }
    return true;
  }

  const custTrackMatch = pathname.match(/^\/api\/customer\/orders\/([A-Z0-9-]+)\/tracking$/);
  if (req.method === "GET" && custTrackMatch) {
    const customer = getAuthenticatedCustomer(req);
    if (!customer) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    try {
      const data = await shipmentService.getTrackingView({
        publicReference: custTrackMatch[1],
        customerId: customer.sub,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "TRACKING_ERROR", message: err.message }));
    }
    return true;
  }

  // 2. Secure Courier Webhook Endpoint
  const webhookMatch = pathname.match(/^\/api\/shipping\/webhooks\/([a-z0-9_-]+)$/);
  if (req.method === "POST" && webhookMatch) {
    try {
      const rawBody = await readRawBody(req);
      const result = await shipmentService.processCourierWebhook({
        providerCode: webhookMatch[1],
        rawBody,
        headers: req.headers,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          ok: true,
          duplicate: Boolean(result.duplicate),
          outOfOrderIgnored: Boolean(result.outOfOrderIgnored),
          discrepancyFlagged: Boolean(result.discrepancyFlagged),
          shipmentStatus: result.shipment?.status,
        }),
      );
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "WEBHOOK_REJECTED", message: err.message }));
    }
    return true;
  }

  // 3. Admin Shipment Creation & Management (RBAC + CSRF)
  const createShipMatch = pathname.match(/^\/api\/admin\/orders\/([A-Z0-9-]+)\/shipments$/);
  if (req.method === "POST" && createShipMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.ORDERS_UPDATE_STATUS)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.ORDERS_UPDATE_STATUS }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const result = await shipmentService.createShipment({
        actorStaff: actor,
        orderReference: createShipMatch[1],
        idempotencyKey: body.idempotencyKey || req.headers["idempotency-key"],
        providerCode: body.providerCode || "manual",
        manualTrackingNumber: body.manualTrackingNumber || null,
        useProviderApi: Boolean(body.useProviderApi),
      });
      res.writeHead(result.idempotentReplay ? 200 : 201, {
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "SHIPMENT_ERROR", message: err.message }));
    }
    return true;
  }

  if (req.method === "GET" && pathname === "/api/admin/shipments") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.ORDERS_READ)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.ORDERS_READ }));
      return true;
    }
    const data = await shipmentService.listAdminShipments({
      actorStaff: actor,
      status: url.searchParams.get("status") || null,
      provider: url.searchParams.get("provider") || null,
      q: url.searchParams.get("q") || null,
    });
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ providers: shipmentService.listProviderStatuses(), ...data }));
    return true;
  }

  const manualEventMatch = pathname.match(/^\/api\/admin\/shipments\/([^/]+)\/manual-event$/);
  if (req.method === "POST" && manualEventMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.ORDERS_UPDATE_STATUS)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.ORDERS_UPDATE_STATUS }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const result = await shipmentService.recordManualTrackingEvent({
        actorStaff: actor,
        shipmentId: decodeURIComponent(manualEventMatch[1]),
        status: body.status,
        locationText: body.locationText || null,
        reason: body.reason,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "MANUAL_EVENT_ERROR", message: err.message }));
    }
    return true;
  }

  const codColMatch = pathname.match(/^\/api\/admin\/shipments\/([^/]+)\/cod-collection$/);
  if (req.method === "POST" && codColMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.PAYMENTS_RECONCILE)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.PAYMENTS_RECONCILE }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const result = await shipmentService.updateCodCollectionStatus({
        actorStaff: actor,
        shipmentId: decodeURIComponent(codColMatch[1]),
        codCollectionStatus: body.codCollectionStatus,
        reason: body.reason,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "COD_COLLECTION_ERROR", message: err.message }));
    }
    return true;
  }

  // 4. Admin Notification Monitoring & Manual Retry (RBAC + CSRF)
  if (req.method === "GET" && pathname === "/api/admin/notifications") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.ORDERS_READ)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.ORDERS_READ }));
      return true;
    }
    const data = await notificationService.listAdminNotifications({
      actorStaff: actor,
      status: url.searchParams.get("status") || null,
    });
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(data));
    return true;
  }

  const retryNotifMatch = pathname.match(/^\/api\/admin\/notifications\/([^/]+)\/retry$/);
  if (req.method === "POST" && retryNotifMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.ORDERS_UPDATE_STATUS)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.ORDERS_UPDATE_STATUS }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const result = await notificationService.manualRetry({
        actorStaff: actor,
        notificationId: decodeURIComponent(retryNotifMatch[1]),
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "RETRY_ERROR", message: err.message }));
    }
    return true;
  }

  // 5. Bilingual Customer Tracking Storefront Page: /[locale]/tracking/[ref]
  const trackPageMatch = pathname.match(/^\/(ar|fr)\/tracking\/([A-Z0-9-]+)\/?$/);
  if (req.method === "GET" && trackPageMatch) {
    const loc = resolveLocale(trackPageMatch[1]);
    const ref = trackPageMatch[2];
    const t = getDictionary(loc);
    const customer = getAuthenticatedCustomer(req);
    const token = url.searchParams.get("token");

    try {
      const view = await shipmentService.getTrackingView({
        publicReference: ref,
        customerId: customer ? customer.sub : null,
        guestAccessToken: customer ? null : token,
      });
      const statusText = view.shipment
        ? view.shipment.status
        : loc === "ar"
          ? "بانتظار إنشاء الشحنة"
          : "En attente de création d'expédition";
      const timelineHtml = view.events.length
        ? `<ul>${view.events
            .map(
              (ev) =>
                `<li><strong>${escapeHtml(ev.normalized_status)}</strong> · ${escapeHtml(ev.event_occurred_at)}${ev.location_text ? ` (${escapeHtml(ev.location_text)})` : ""}</li>`,
            )
            .join("")}</ul>`
        : `<p class="muted">${escapeHtml(statusText)}</p>`;

      const bodyHtml = `
        <section class="section">
          <div class="container">
            <div class="surface-card">
              <span class="eyebrow">TRACKING · ${escapeHtml(view.orderReference)}</span>
              <h1>${escapeHtml(t.tracking.title)}</h1>
              <p><span class="status-pill">${escapeHtml(statusText)}</span></p>
              <div class="summary-line"><span>${escapeHtml(t.checkout.deliverySection)}</span><span>${escapeHtml(view.deliveryServiceType)} · ${escapeHtml(view.destinationSummary)}</span></div>
              ${view.pickupPoint ? `<div class="summary-line"><span>Stop Desk</span><span>${escapeHtml(view.pickupPoint)}</span></div>` : ""}
              ${view.shipment?.trackingUrl ? `<p><a class="size-guide-link" href="${escapeHtml(view.shipment.trackingUrl)}" rel="noopener noreferrer">${escapeHtml(t.tracking.providerLink)}</a></p>` : ""}
              <h3>${escapeHtml(t.tracking.timeline)}</h3>
              ${timelineHtml}
            </div>
          </div>
        </section>`;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderPageShell({ locale: loc, activeNav: "", titleSuffix: ref, bodyHtml }));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        renderPageShell({
          locale: loc,
          activeNav: "",
          titleSuffix: t.tracking.title,
          bodyHtml: `<section class="section"><div class="container"><div class="surface-card"><h1>404</h1><p>${escapeHtml(err.message)}</p></div></div></section>`,
        }),
      );
    }
    return true;
  }

  // 6. Admin Shipments Page (RBAC-Protected)
  if (req.method === "GET" && pathname === "/admin/shipments") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "ADMIN_AUTH_REQUIRED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.ORDERS_READ)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.ORDERS_READ }));
      return true;
    }
    const { shipments } = await shipmentService.listAdminShipments({ actorStaff: actor });
    const rows = shipments
      .map(
        (s) =>
          `<tr><td>${escapeHtml(s.order_reference)}</td><td>${escapeHtml(s.public_tracking_reference || "-")}</td><td>${escapeHtml(s.provider_code || "manual")}</td><td>${escapeHtml(s.status)}</td><td>${escapeHtml(s.cod_collection_status)}</td></tr>`,
      )
      .join("");
    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8" /><title>Admin Shipments — AFAF EL ASLI</title><link rel="stylesheet" href="/assets/design-tokens.css" /><link rel="stylesheet" href="/assets/components.css" /></head><body><main class="container section"><h1>Admin Shipments & Tracking</h1><table class="data-table"><thead><tr><th>Order</th><th>Tracking Ref</th><th>Provider</th><th>Shipment Status</th><th>COD Collection</th></tr></thead><tbody>${rows}</tbody></table></main></body></html>`;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
    return true;
  }

  return false;
}
