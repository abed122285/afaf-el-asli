import { formatDzdFromCentimes, getDictionary, resolveLocale } from "../lib/i18n/index.mjs";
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

export async function handlePhase5Routes({
  req,
  res,
  url,
  pathname,
  readJsonBody,
  getAuthenticatedStaff,
  getAuthenticatedCustomer,
  requireCsrf,
  renderPageShell,
  paymentService,
}) {
  // 1. Public non-secret payment availability config
  if (req.method === "GET" && pathname === "/api/payments/config") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(paymentService.getPublicPaymentConfig()));
    return true;
  }

  // 2. Payment initialization (Customer session + CSRF, or Guest access token)
  if (req.method === "POST" && pathname === "/api/payments/initiate") {
    const customer = getAuthenticatedCustomer(req);
    if (customer && !requireCsrf(req, customer)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const result = await paymentService.initiatePayment({
        publicReference: body.publicReference,
        method: body.method,
        idempotencyKey: body.idempotencyKey || req.headers["idempotency-key"],
        customerId: customer ? customer.sub : null,
        guestAccessToken: customer ? null : body.guestAccessToken || req.headers["x-order-access-token"] || null,
      });
      res.writeHead(result.idempotentReplay ? 200 : 201, {
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "PAYMENT_INIT_ERROR", message: err.message }));
    }
    return true;
  }

  // 3. Dedicated Server-to-Server Provider Notification Endpoint
  const notifMatch = pathname.match(/^\/api\/payments\/notifications\/([a-z0-9_-]+)$/);
  if (req.method === "POST" && notifMatch) {
    try {
      const rawBody = await readRawBody(req);
      const result = await paymentService.processProviderNotification({
        providerId: notifMatch[1],
        rawBody,
        headers: req.headers,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          ok: true,
          duplicate: Boolean(result.duplicate),
          mismatchFlagged: Boolean(result.mismatchFlagged),
          outOfOrderIgnored: Boolean(result.outOfOrderIgnored),
          paymentStatus: result.payment?.status,
          orderStatus: result.order?.order_status,
        }),
      );
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "NOTIFICATION_REJECTED", message: err.message }));
    }
    return true;
  }

  // 4. Customer/Guest Verified Payment Status Lookup
  const statusMatch = pathname.match(/^\/api\/payments\/status\/([A-Z0-9-]+)$/);
  if (req.method === "GET" && statusMatch) {
    const customer = getAuthenticatedCustomer(req);
    try {
      const data = await paymentService.getCustomerPaymentStatus({
        publicReference: statusMatch[1],
        customerId: customer ? customer.sub : null,
        guestAccessToken: customer ? null : req.headers["x-order-access-token"] || url.searchParams.get("token") || null,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "PAYMENT_STATUS_ERROR", message: err.message }));
    }
    return true;
  }

  // 5. Independent Server-Side Payment Verification Endpoint (Admin RBAC)
  const verifyMatch = pathname.match(/^\/api\/admin\/payments\/([^/]+)\/verify$/);
  if (req.method === "POST" && verifyMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.PAYMENTS_READ)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.PAYMENTS_READ }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const result = await paymentService.verifyPaymentIndependently({
        paymentId: decodeURIComponent(verifyMatch[1]),
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "VERIFY_ERROR", message: err.message }));
    }
    return true;
  }

  // 6. Admin Payments & Reconciliation APIs (RBAC + CSRF)
  if (req.method === "GET" && pathname === "/api/admin/payments") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.PAYMENTS_READ)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.PAYMENTS_READ }));
      return true;
    }
    const data = await paymentService.listAdminPayments({
      actorStaff: actor,
      status: url.searchParams.get("status") || null,
      reconciliationStatus: url.searchParams.get("reconciliationStatus") || null,
      q: url.searchParams.get("q") || null,
    });
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ config: paymentService.getPublicPaymentConfig(), ...data }));
    return true;
  }

  if (req.method === "POST" && pathname === "/api/admin/payments/reconcile-report") {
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
      const result = await paymentService.reconcileProviderReport({
        actorStaff: actor,
        provider: body.provider || null,
        providerTransactions: body.providerTransactions || [],
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "RECONCILE_ERROR", message: err.message }));
    }
    return true;
  }

  const flagMatch = pathname.match(/^\/api\/admin\/payments\/reconciliations\/([^/]+)\/flag$/);
  if (req.method === "POST" && flagMatch) {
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
      const result = await paymentService.flagReconciliationForReview({
        actorStaff: actor,
        reconciliationId: decodeURIComponent(flagMatch[1]),
        reviewStatus: body.reviewStatus || "UNDER_REVIEW",
        notes: body.notes || "",
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "FLAG_ERROR", message: err.message }));
    }
    return true;
  }

  const adminPayDetailMatch = pathname.match(/^\/api\/admin\/payments\/([^/]+)$/);
  if (req.method === "GET" && adminPayDetailMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.PAYMENTS_READ)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.PAYMENTS_READ }));
      return true;
    }
    try {
      const data = await paymentService.getAdminPaymentDetail({
        actorStaff: actor,
        paymentId: decodeURIComponent(adminPayDetailMatch[1]),
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "PAYMENT_NOT_FOUND", message: err.message }));
    }
    return true;
  }

  // 7. Bilingual Neutral Customer Payment Result Page: /[locale]/payment/result
  // NEVER trusts ?status=success query parameters! Displays neutral awaiting-verification unless server DB confirms.
  const payResultPage = pathname.match(/^\/(ar|fr)\/payment\/result\/?$/);
  if (req.method === "GET" && payResultPage) {
    const loc = resolveLocale(payResultPage[1]);
    const t = getDictionary(loc);
    const ref = url.searchParams.get("ref");
    const token = url.searchParams.get("token");
    const customer = getAuthenticatedCustomer(req);

    let verifiedState = "AWAITING_VERIFICATION";
    let statusMessage = t.paymentResult.awaitingVerification;
    let totalDisplay = "—";

    if (ref && (customer || token)) {
      try {
        const view = await paymentService.getCustomerPaymentStatus({
          publicReference: ref,
          customerId: customer ? customer.sub : null,
          guestAccessToken: customer ? null : token,
        });
        totalDisplay = formatDzdFromCentimes(view.totalCentimes, loc);
        if (view.paymentStatus === "SUCCEEDED") {
          verifiedState = "SUCCEEDED";
          statusMessage = t.paymentResult.succeeded;
        } else if (view.paymentStatus === "FAILED") {
          verifiedState = "FAILED";
          statusMessage = t.paymentResult.failed;
        } else if (view.paymentStatus === "CANCELLED") {
          verifiedState = "CANCELLED";
          statusMessage = t.paymentResult.cancelled;
        } else if (view.paymentStatus === "UNKNOWN") {
          verifiedState = "UNKNOWN";
          statusMessage = t.paymentResult.unverified;
        }
      } catch {
        verifiedState = "UNKNOWN";
        statusMessage = t.paymentResult.unverified;
      }
    }

    const bodyHtml = `
      <section class="section">
        <div class="container">
          <div class="surface-card">
            <span class="eyebrow">PAYMENT VERIFICATION · ${escapeHtml(verifiedState)}</span>
            <h1>${escapeHtml(t.paymentResult.title)}</h1>
            <p><span class="status-pill ${verifiedState === "SUCCEEDED" ? "success" : ""}">${escapeHtml(verifiedState)}</span></p>
            <p>${escapeHtml(statusMessage)}</p>
            <div class="summary-line"><span>${escapeHtml(t.checkout.total)}</span><span>${escapeHtml(totalDisplay)}</span></div>
            <p class="muted">${escapeHtml(t.paymentResult.serverOnlyNote)}</p>
          </div>
        </div>
      </section>`;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(renderPageShell({ locale: loc, activeNav: "", titleSuffix: t.paymentResult.title, bodyHtml }));
    return true;
  }

  // 8. Admin Payments & Reconciliation Page (RBAC-Protected)
  if (req.method === "GET" && pathname === "/admin/payments") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "ADMIN_AUTH_REQUIRED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.PAYMENTS_READ)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.PAYMENTS_READ }));
      return true;
    }
    const cfg = paymentService.getPublicPaymentConfig();
    const { payments } = await paymentService.listAdminPayments({ actorStaff: actor });
    const rows = payments
      .map(
        (p) =>
          `<tr><td>${escapeHtml(p.order_reference)}</td><td>${escapeHtml(p.provider)}</td><td>${escapeHtml(p.method)}</td><td>${escapeHtml(p.status)}</td><td>${escapeHtml(p.reconciliation_status)}</td><td>${escapeHtml(formatDzdFromCentimes(p.amount_centimes, "fr"))}</td></tr>`,
      )
      .join("");
    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8" /><title>Admin Payments — AFAF EL ASLI</title><link rel="stylesheet" href="/assets/design-tokens.css" /><link rel="stylesheet" href="/assets/components.css" /></head><body><main class="container section"><h1>Admin Payments & Reconciliation</h1><p class="muted">Environment: ${escapeHtml(cfg.environment.toUpperCase())} · Provider: ${escapeHtml(cfg.providerId)} · Status: ${escapeHtml(cfg.onboardingStatus)}</p><table class="data-table"><thead><tr><th>Order Ref</th><th>Provider</th><th>Method</th><th>Status</th><th>Reconciliation</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table></main></body></html>`;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
    return true;
  }

  return false;
}
