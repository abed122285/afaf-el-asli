import { renderStorefrontShell, renderCheckoutPage } from "./views/storefront-views.mjs";
import { formatDzdFromCentimes, getDictionary, resolveLocale } from "../lib/i18n/index.mjs";
import { createCsrfToken, escapeHtml } from "../lib/security/session.mjs";
import { hasPermission, PERMISSIONS } from "../lib/security/rbac.mjs";
import { ALGERIA_GEO_DATASET_META } from "../lib/geo/algeria.mjs";

export async function handlePhase4Routes({
  req,
  res,
  url,
  pathname,
  cookies,
  readJsonBody,
  getAuthenticatedStaff,
  getAuthenticatedCustomer,
  requireCsrf,
  csrfSecret = "",
  renderPageShell,
  cartService,
  checkoutService,
  statelessBridge = null,
}) {
  // 1. Algeria Geo Reference APIs
  if (req.method === "GET" && pathname === "/api/geo/wilayas") {
    const data = await checkoutService.listWilayas();
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    });
    res.end(JSON.stringify({ meta: ALGERIA_GEO_DATASET_META, ...data }));
    return true;
  }

  if (req.method === "GET" && pathname === "/api/geo/communes") {
    const wilayaCode = url.searchParams.get("wilaya") || "";
    const data = await checkoutService.listCommunes(wilayaCode);
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    });
    res.end(JSON.stringify({ meta: ALGERIA_GEO_DATASET_META, ...data }));
    return true;
  }

  // 2. Verified Delivery Quote API
  if (req.method === "GET" && (pathname === "/api/delivery/quotes" || pathname === "/api/delivery/quote")) {
    try {
      const wilayaCode = url.searchParams.get("wilaya") || "";
      const communeCode = url.searchParams.get("commune") || "";
      const quote = await checkoutService.getDeliveryQuotes({ wilayaCode, communeCode });
      const statusCode =
        quote && Number.isInteger(quote.statusCode) && quote.statusCode >= 400
          ? quote.statusCode
          : quote?.error
            ? 400
            : 200;
      res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(quote));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "DELIVERY_QUOTE_ERROR", message: err.message }));
    }
    return true;
  }

  // 3. Customer Address Management APIs (Authenticated + Ownership + CSRF)
  if (pathname === "/api/customer/addresses") {
    const customer = getAuthenticatedCustomer(req);
    if (!customer) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (req.method === "GET") {
      const result = await checkoutService.listAddresses(customer.sub);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
      return true;
    }
    if (req.method === "POST") {
      if (!requireCsrf(req, customer)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return true;
      }
      try {
        const body = await readJsonBody(req);
        const created = await checkoutService.createAddress(customer.sub, body);
        res.writeHead(201, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(created));
      } catch (err) {
        res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "ADDRESS_ERROR", message: err.message }));
      }
      return true;
    }
  }

  const addrIdMatch = pathname.match(/^\/api\/customer\/addresses\/([^/]+)$/);
  if (addrIdMatch && (req.method === "PATCH" || req.method === "DELETE")) {
    const customer = getAuthenticatedCustomer(req);
    if (!customer) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!requireCsrf(req, customer)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const addressId = decodeURIComponent(addrIdMatch[1]);
      const result =
        req.method === "PATCH"
          ? await checkoutService.updateAddress(customer.sub, addressId, await readJsonBody(req))
          : await checkoutService.deleteAddress(customer.sub, addressId);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "ADDRESS_ERROR", message: err.message }));
    }
    return true;
  }

  // 4. Transactional COD Checkout Order Submission (Guest or Authenticated Customer)
  if (req.method === "POST" && pathname === "/api/checkout/orders") {
    const customer = getAuthenticatedCustomer(req);
    if (customer && !requireCsrf(req, customer)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const idempotencyKey = body.idempotencyKey || req.headers["idempotency-key"];
      if (statelessBridge?.enabled) {
        await statelessBridge.hydrateCart({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_cart || null,
        });
      }
      const result = await checkoutService.submitCodOrder({
        customerId: customer ? customer.sub : null,
        guestCartToken: customer ? null : cookies.afaf_guest_cart || null,
        idempotencyKey,
        paymentMethod: body.paymentMethod || "COD",
        deliveryServiceType: body.deliveryServiceType,
        deliveryProviderCode: body.deliveryProviderCode || null,
        addressInput: body.address || null,
        savedAddressId: body.savedAddressId || null,
        acceptTerms: body.acceptTerms === true,
        acceptPrivacy: body.acceptPrivacy === true,
        cgvVersion: body.cgvVersion || "v1.0-pending-legal",
        privacyVersion: body.privacyVersion || "v1.0-pending-legal",
        expectedUnitPrices: body.expectedUnitPrices || null,
        locale: body.locale || "ar",
      });
      if (statelessBridge?.enabled) {
        await statelessBridge.persistCart({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_cart || null,
        });
        statelessBridge.invalidateCatalogCache();
      }
      res.writeHead(result.idempotentReplay ? 200 : 201, {
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: err.code || "CHECKOUT_ERROR",
          message: err.message,
          details: err.details || undefined,
        }),
      );
    }
    return true;
  }

  // 5. Guest & Customer Order Lookup
  const guestOrderMatch = pathname.match(/^\/api\/orders\/guest\/([A-Z0-9-]+)$/);
  if (req.method === "GET" && guestOrderMatch) {
    try {
      const token = req.headers["x-order-access-token"] || url.searchParams.get("token");
      const data = await checkoutService.getGuestOrder({
        publicReference: guestOrderMatch[1],
        guestAccessToken: token,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "ORDER_NOT_FOUND", message: err.message }));
    }
    return true;
  }

  if (req.method === "GET" && pathname === "/api/customer/orders") {
    const customer = getAuthenticatedCustomer(req);
    if (!customer) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    const data = await checkoutService.listCustomerOrders(customer.sub);
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(data));
    return true;
  }

  const custOrderMatch = pathname.match(/^\/api\/customer\/orders\/([A-Z0-9-]+)$/);
  if (req.method === "GET" && custOrderMatch) {
    const customer = getAuthenticatedCustomer(req);
    if (!customer) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    try {
      const data = await checkoutService.getCustomerOrder({
        customerId: customer.sub,
        publicReference: custOrderMatch[1],
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "ORDER_ERROR", message: err.message }));
    }
    return true;
  }

  // 6. Admin Delivery Configuration (RBAC + CSRF)
  if (req.method === "POST" && pathname === "/api/admin/delivery/providers") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.DELIVERY_CONFIGURE)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.DELIVERY_CONFIGURE }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const result = await checkoutService.configureDeliveryProvider({
        actorStaff: actor,
        provider: body.provider,
        zones: body.zones || [],
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "DELIVERY_CONFIG_ERROR", message: err.message }));
    }
    return true;
  }

  // 7. Admin Order Management & Manual COD Confirmation (RBAC + CSRF)
  if (req.method === "GET" && pathname === "/api/admin/orders") {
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
    const data = await checkoutService.listAdminOrders({
      actorStaff: actor,
      status: url.searchParams.get("status") || null,
      q: url.searchParams.get("q") || null,
      dateFrom: url.searchParams.get("dateFrom") || null,
      dateTo: url.searchParams.get("dateTo") || null,
    });
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(data));
    return true;
  }

  const adminOrderDetailMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)$/);
  if (req.method === "GET" && adminOrderDetailMatch) {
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
    try {
      const data = await checkoutService.getAdminOrder({
        actorStaff: actor,
        orderIdOrRef: decodeURIComponent(adminOrderDetailMatch[1]),
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "ORDER_NOT_FOUND", message: err.message }));
    }
    return true;
  }

  const adminOrderActionMatch = pathname.match(
    /^\/api\/admin\/orders\/([^/]+)\/(confirmation-attempts|confirm|cancel)$/,
  );
  if (req.method === "POST" && adminOrderActionMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    const orderIdOrRef = decodeURIComponent(adminOrderActionMatch[1]);
    const action = adminOrderActionMatch[2];
    const reqPerm = action === "cancel" ? PERMISSIONS.ORDERS_CANCEL : PERMISSIONS.ORDERS_CONFIRM_COD;
    if (!hasPermission(actor, reqPerm)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN", required: reqPerm }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const body = await readJsonBody(req);
      let result;
      if (action === "confirmation-attempts") {
        result = await checkoutService.recordConfirmationAttempt({
          actorStaff: actor,
          orderIdOrRef,
          channel: body.channel || "PHONE",
          outcome: body.outcome || "NO_ANSWER",
          notes: body.notes || "",
        });
      } else if (action === "confirm") {
        result = await checkoutService.confirmCodOrder({
          actorStaff: actor,
          orderIdOrRef,
          channel: body.channel || "PHONE",
          notes: body.notes || "Confirmed manually with customer",
        });
      } else {
        result = await checkoutService.cancelCodOrder({
          actorStaff: actor,
          orderIdOrRef,
          reason: body.reason,
        });
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "ORDER_ACTION_ERROR", message: err.message }));
    }
    return true;
  }

  // 8. Bilingual Storefront Checkout Page: /[locale]/checkout
  const checkoutPageMatch = pathname.match(/^\/(ar|fr)\/checkout\/?$/);
  if (req.method === "GET" && checkoutPageMatch) {
    const loc = resolveLocale(checkoutPageMatch[1]);
    const t = getDictionary(loc);
    const customer = getAuthenticatedCustomer(req);
    if (statelessBridge?.enabled) {
      await statelessBridge.hydrateCart({
        customerId: customer ? customer.sub : null,
        guestToken: customer ? null : cookies.afaf_guest_cart || null,
      });
    }
    const cartView = cartService.getCartView({
      customerId: customer ? customer.sub : null,
      guestToken: customer ? null : cookies.afaf_guest_cart || null,
      locale: loc,
    });
    const { wilayas } = await checkoutService.listWilayas();
    const bodyHtml = renderCheckoutPage({
      locale: loc,
      cartView,
      wilayas,
      customer,
    });
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(
      renderStorefrontShell({
        locale: loc,
        activeNav: "checkout",
        titleSuffix: t.checkout.title,
        canonicalPath: "/checkout",
        customer,
        csrfToken: csrfSecret ? createCsrfToken(customer ? customer.sid : "public", csrfSecret) : "",
        bodyHtml,
      }),
    );
    return true;
  }

  // 9. Bilingual Customer Order Confirmation & Safe Lookup Page: /[locale]/order/[ref]
  const orderPageMatch = pathname.match(/^\/(ar|fr)\/order\/([A-Z0-9-]+)\/?$/);
  if (req.method === "GET" && orderPageMatch) {
    const loc = resolveLocale(orderPageMatch[1]);
    const ref = orderPageMatch[2];
    const t = getDictionary(loc);
    const customer = getAuthenticatedCustomer(req);
    const guestToken = url.searchParams.get("token");

    try {
      const data = customer
        ? await checkoutService.getCustomerOrder({ customerId: customer.sub, publicReference: ref })
        : await checkoutService.getGuestOrder({ publicReference: ref, guestAccessToken: guestToken });
      const o = data.order;
      const statusLabel = t.orderStatus[o.order_status] || o.order_status;
      const bodyHtml = `
        <section class="section">
          <div class="container">
            <div class="surface-card">
              <span class="eyebrow">${escapeHtml(o.public_reference)} · COD</span>
              <h1>${escapeHtml(t.checkout.confirmationTitle)}</h1>
              <p><span class="status-pill">${escapeHtml(statusLabel)}</span></p>
              <p class="muted">${escapeHtml(t.checkout.pendingConfirmationNote)}</p>
              <div class="summary-line"><span>${escapeHtml(t.checkout.deliverySection)}</span><span>${escapeHtml(o.delivery_service_type)} (${escapeHtml(o.wilaya_code_snapshot)} · ${escapeHtml(o.commune_snapshot)})</span></div>
              <div class="summary-line"><span>${escapeHtml(t.cart.subtotal)}</span><span>${escapeHtml(formatDzdFromCentimes(o.subtotal_centimes, loc))}</span></div>
              <div class="summary-line"><span>${escapeHtml(t.checkout.deliveryFee)}</span><span>${escapeHtml(formatDzdFromCentimes(o.delivery_fee_centimes, loc))}</span></div>
              <div class="summary-line total"><span>${escapeHtml(t.checkout.total)}</span><span>${escapeHtml(formatDzdFromCentimes(o.total_centimes, loc))}</span></div>
            </div>
          </div>
        </section>`;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderPageShell({ locale: loc, activeNav: "", titleSuffix: o.public_reference, bodyHtml }));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        renderPageShell({
          locale: loc,
          activeNav: "",
          titleSuffix: "Order Access",
          bodyHtml: `<section class="section"><div class="container"><div class="surface-card"><h1>404</h1><p>${escapeHtml(err.message)}</p></div></div></section>`,
        }),
      );
    }
    return true;
  }

  // 10. Admin Orders Queue Page (RBAC-Protected)
  if (req.method === "GET" && pathname === "/admin/orders") {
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
    const { orders } = await checkoutService.listAdminOrders({ actorStaff: actor });
    const rows = orders
      .map(
        (o) =>
          `<tr><td>${escapeHtml(o.public_reference)}</td><td>${escapeHtml(o.order_status)}</td><td>${escapeHtml(o.payment_status)}</td><td>${escapeHtml(formatDzdFromCentimes(o.total_centimes, "fr"))}</td><td>${escapeHtml(o.wilaya_code_snapshot)}</td></tr>`,
      )
      .join("");
    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8" /><title>Admin Orders — AFAF EL ASLI</title><link rel="stylesheet" href="/assets/design-tokens.css" /><link rel="stylesheet" href="/assets/components.css" /></head><body><main class="container section"><h1>Admin Orders Queue</h1><table class="data-table"><thead><tr><th>Ref</th><th>Order Status</th><th>Payment</th><th>Total</th><th>Wilaya</th></tr></thead><tbody>${rows}</tbody></table></main></body></html>`;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
    return true;
  }

  return false;
}
