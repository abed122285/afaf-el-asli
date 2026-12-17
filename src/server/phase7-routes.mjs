import { formatDzdFromCentimes, getDirection, resolveLocale } from "../lib/i18n/index.mjs";
import { createCsrfToken, escapeHtml } from "../lib/security/session.mjs";
import {
  renderAdminLoginPage,
  renderAdminShell as renderModernAdminShell,
  renderAdminDashboardView,
  renderAdminProductsView,
  renderAdminBoutiqueView,
  renderAdminInventoryView,
  renderAdminCustomersView,
  renderAdminReviewsView,
  renderAdminCmsView,
  renderAdminReportsView,
  renderAdminStaffView,
  renderAdminSettingsView,
  renderAdminAuditLogView,
} from "./views/admin-views.mjs";
import { hasPermission, PERMISSIONS } from "../lib/security/rbac.mjs";

function renderAdminShell({ locale = "ar", activeNav = "dashboard", title = "Dashboard", actor, contentHtml }) {
  const loc = resolveLocale(locale);
  const dir = getDirection(loc);
  const otherLocale = loc === "ar" ? "fr" : "ar";

  const navItems = [
    { key: "dashboard", href: `/admin/dashboard?locale=${loc}`, ar: "لوحة المؤشرات", fr: "Tableau de bord", perm: PERMISSIONS.DASHBOARD_VIEW },
    { key: "orders", href: "/admin/orders", ar: "الطلبات وCOD", fr: "Commandes & COD", perm: PERMISSIONS.ORDERS_READ },
    { key: "payments", href: "/admin/payments", ar: "المدفوعات والتسوية", fr: "Paiements", perm: PERMISSIONS.PAYMENTS_READ },
    { key: "shipments", href: "/admin/shipments", ar: "الشحن والتتبع", fr: "Expéditions", perm: PERMISSIONS.ORDERS_READ },
    { key: "reviews", href: `/admin/reviews?locale=${loc}`, ar: "التقييمات", fr: "Avis clients", perm: PERMISSIONS.REVIEWS_MODERATE },
    { key: "cms", href: `/admin/cms?locale=${loc}`, ar: "إدارة المحتوى", fr: "Contenu CMS", perm: PERMISSIONS.CONTENT_WRITE },
    { key: "reports", href: `/admin/reports?locale=${loc}`, ar: "التقارير الداخلية", fr: "Rapports internes", perm: PERMISSIONS.REPORTS_READ },
    { key: "users", href: `/admin/users?locale=${loc}`, ar: "الفريق والصلاحيات", fr: "Équipe & Rôles", perm: PERMISSIONS.USERS_MANAGE_ROLES },
    { key: "audit", href: `/admin/audit-log?locale=${loc}`, ar: "سجل التدقيق", fr: "Journal d'audit", perm: PERMISSIONS.AUDIT_LOG_READ },
    { key: "settings", href: `/admin/settings?locale=${loc}`, ar: "الإعدادات", fr: "Paramètres", perm: PERMISSIONS.SETTINGS_WRITE },
  ];

  const visibleNav = navItems
    .filter((item) => hasPermission(actor, item.perm))
    .map(
      (item) =>
        `<a class="admin-nav-item ${activeNav === item.key ? "active" : ""}" style="display:block" href="${item.href}">${escapeHtml(loc === "ar" ? item.ar : item.fr)}</a>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="${loc}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — AFAF EL ASLI Back Office</title>
  <link rel="stylesheet" href="/assets/design-tokens.css" />
  <link rel="stylesheet" href="/assets/rtl.css" />
  <link rel="stylesheet" href="/assets/components.css" />
</head>
<body>
  <div class="admin-frame">
    <aside class="admin-sidebar" aria-label="Admin Navigation">
      <div class="brand-lockup" style="margin-bottom:20px">
        <img class="brand-mark" src="/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png" alt="AFAF EL ASLI" />
        <div class="admin-brand" style="margin:0">AFAF EL ASLI<small style="display:block;font-size:11px;color:#D8CCC4">${escapeHtml(actor.roles.join(", "))}</small></div>
      </div>
      <nav>${visibleNav}</nav>
      <div style="margin-top:24px">
        <a class="button button-soft" href="?locale=${otherLocale}">${loc === "ar" ? "Français" : "العربية"}</a>
      </div>
    </aside>
    <main class="admin-main">
      <div class="admin-topbar">
        <h2>${escapeHtml(title)}</h2>
        <span class="status-pill">${escapeHtml(actor.email)}</span>
      </div>
      ${contentHtml}
    </main>
  </div>
</body>
</html>`;
}

const BOUTIQUE_ALLOWED_CATS = new Set(["", "classic", "lace", "satin", "cape"]);
const BOUTIQUE_LIGHTING_PRESETS = new Set(["warm", "bright", "evening"]);
const BOUTIQUE_CONFIG_MAX_BODY_BYTES = 12 * 1024 * 1024;

function sanitizeBoutiqueImageUrl(raw, maxDataUrlLen = 4 * 1024 * 1024, { allowHttp = true } = {}) {
  if (raw === undefined || raw === null) return "";
  const val = String(raw).trim();
  if (!val) return "";
  if (val.startsWith("/assets/")) {
    if (val.length <= 256 && !val.includes("..") && /^\/assets\/[a-zA-Z0-9/_\-.]+$/.test(val)) {
      return val;
    }
    const err = new Error("Invalid /assets/ image path");
    err.code = "INVALID_IMAGE_URL";
    err.statusCode = 400;
    throw err;
  }
  if (val.startsWith("/api/media/")) {
    if (/^\/api\/media\/[a-zA-Z0-9-]{8,64}$/.test(val)) {
      return val;
    }
    const err = new Error("Invalid /api/media/ image path");
    err.code = "INVALID_IMAGE_URL";
    err.statusCode = 400;
    throw err;
  }
  if (val.startsWith("https://") || (allowHttp && val.startsWith("http://"))) {
    if (val.length <= 2048 && !/[\r\n\s]/.test(val)) {
      try {
        const parsed = new URL(val);
        if (parsed.protocol === "https:" || (allowHttp && parsed.protocol === "http:")) {
          return val;
        }
      } catch {
        // fall through to error
      }
    }
    const err = new Error("Invalid remote image URL");
    err.code = "INVALID_IMAGE_URL";
    err.statusCode = 400;
    throw err;
  }
  if (/^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
    if (val.length > maxDataUrlLen) {
      const err = new Error("Image data URL exceeds maximum allowed size");
      err.code = "IMAGE_TOO_LARGE";
      err.statusCode = 413;
      throw err;
    }
    return val;
  }
  const err = new Error("Image must be an /assets/... path, /api/media/... path, https:// URL, data:image/(webp|jpeg|png);base64,... URL, or empty string");
  err.code = "INVALID_IMAGE_URL";
  err.statusCode = 400;
  throw err;
}

function sanitizeBoutiqueVideo360Url(raw) {
  if (raw === undefined || raw === null) return "";
  const val = String(raw).trim();
  if (!val) return "";
  if (val.length > 1024) {
    const err = new Error("video360Url exceeds maximum length of 1024 characters");
    err.code = "INVALID_VIDEO_360_URL";
    err.statusCode = 400;
    throw err;
  }
  const lower = val.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("data:")) {
    const err = new Error("video360Url must not use javascript: or data: schemes");
    err.code = "INVALID_VIDEO_360_URL";
    err.statusCode = 400;
    throw err;
  }
  if (val.startsWith("/assets/boutique/videos/")) {
    if (!val.includes("..") && !val.includes("\\") && /^\/assets\/boutique\/videos\/[a-zA-Z0-9/_\-.]+$/.test(val)) {
      return val;
    }
    const err = new Error("Invalid /assets/boutique/videos/ path");
    err.code = "INVALID_VIDEO_360_URL";
    err.statusCode = 400;
    throw err;
  }
  if (val.startsWith("/api/media/")) {
    if (/^\/api\/media\/[a-zA-Z0-9-]{8,64}$/.test(val)) {
      return val;
    }
    const err = new Error("Invalid /api/media/ video path");
    err.code = "INVALID_VIDEO_360_URL";
    err.statusCode = 400;
    throw err;
  }
  if (val.startsWith("https://") || val.startsWith("http://")) {
    if (!/[\r\n\s]/.test(val)) {
      try {
        const parsed = new URL(val);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
          return val;
        }
      } catch {
        // fall through to error
      }
    }
    const err = new Error("Invalid remote video360Url");
    err.code = "INVALID_VIDEO_360_URL";
    err.statusCode = 400;
    throw err;
  }
  const err = new Error("video360Url must be an /assets/boutique/videos/... path, /api/media/... path, http(s):// URL, or empty string");
  err.code = "INVALID_VIDEO_360_URL";
  err.statusCode = 400;
  throw err;
}

function sanitizeBoutiqueConfigPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    const err = new Error("Request body must be a JSON object");
    err.code = "INVALID_BOUTIQUE_CONFIG";
    err.statusCode = 400;
    throw err;
  }
  const roomImage = sanitizeBoutiqueImageUrl(body.roomImage, 4 * 1024 * 1024, { allowHttp: false });
  const rawLighting = String(body.lightingPreset || "").trim().toLowerCase();
  const lightingPreset = BOUTIQUE_LIGHTING_PRESETS.has(rawLighting) ? rawLighting : "warm";
  const showBag = body.showBag !== false;
  if (body.items !== undefined && !Array.isArray(body.items)) {
    const err = new Error("items must be an array");
    err.code = "INVALID_BOUTIQUE_ITEMS";
    err.statusCode = 400;
    throw err;
  }
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 24) : [];
  const items = rawItems
    .filter((it) => it && typeof it === "object")
    .map((it, idx) => {
      const rawCat = String(it.cat || "").trim().toLowerCase();
      const rawAngles = Array.isArray(it.angles)
        ? it.angles.slice(0, 4).map((a) => sanitizeBoutiqueImageUrl(a, 2 * 1024 * 1024, { allowHttp: true }))
        : [];
      const angles = rawAngles.some(Boolean) ? rawAngles : [];
      const hangerOffsetY = Number.isFinite(Number(it.hangerOffsetY))
        ? Math.max(-40, Math.min(40, Math.trunc(Number(it.hangerOffsetY))))
        : 0;
      return {
        productId: typeof it.productId === "string" ? it.productId.trim().slice(0, 80) : "",
        slug: typeof it.slug === "string" ? it.slug.trim().toLowerCase().slice(0, 120) : "",
        order: Number.isFinite(Number(it.order)) ? Math.max(0, Math.min(999, Math.trunc(Number(it.order)))) : idx,
        enabled: it.enabled !== false,
        cat: BOUTIQUE_ALLOWED_CATS.has(rawCat) ? rawCat : "",
        modelImage: sanitizeBoutiqueImageUrl(it.modelImage, 2 * 1024 * 1024, { allowHttp: true }),
        hangerImage: sanitizeBoutiqueImageUrl(it.hangerImage, 2 * 1024 * 1024, { allowHttp: true }),
        video360Url: sanitizeBoutiqueVideo360Url(it.video360Url),
        angles,
        hangerOffsetY,
      };
    })
    .sort((a, b) => a.order - b.order);

  return {
    roomImage,
    lightingPreset,
    showBag,
    items,
    updatedAt: new Date().toISOString(),
  };
}

export async function handlePhase7Routes({
  req,
  res,
  url,
  pathname,
  readJsonBody,
  getAuthenticatedStaff,
  getAuthenticatedCustomer,
  requireCsrf,
  adminService,
  catalogRepository = null,
  csrfSecret = "",
  loadBoutiqueConfig = async () => ({ roomImage: "", lightingPreset: "warm", showBag: true, items: [] }),
  saveBoutiqueConfig = async (cfg) => cfg,
}) {
  // 1. Public Approved Product Reviews & Customer Verified-Purchase Review Submission
  const pubRevMatch = pathname.match(/^\/api\/products\/([^/]+)\/reviews$/);
  if (req.method === "GET" && pubRevMatch) {
    const data = await adminService.getPublicProductReviews(decodeURIComponent(pubRevMatch[1]));
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(data));
    return true;
  }

  if (req.method === "POST" && pathname === "/api/customer/reviews") {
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
      const body = await readJsonBody(req);
      const created = await adminService.submitVerifiedReview({
        customerId: customer.sub,
        orderItemId: body.orderItemId,
        productId: body.productId,
        rating: body.rating,
        comment: body.comment,
      });
      res.writeHead(201, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(created));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "REVIEW_ERROR", message: err.message }));
    }
    return true;
  }

  // 2. Admin Dashboard API
  if (req.method === "GET" && pathname === "/api/admin/dashboard") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    try {
      const data = await adminService.getDashboard({ actorStaff: actor });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "FORBIDDEN", message: err.message }));
    }
    return true;
  }

  // 3. Staff & Role Management APIs
  if (req.method === "GET" && pathname === "/api/admin/roles") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    try {
      const data = adminService.getRolePermissionMatrix({ actorStaff: actor });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "FORBIDDEN", message: err.message }));
    }
    return true;
  }

  if (pathname === "/api/admin/staff") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (req.method === "GET") {
      try {
        const data = await adminService.listStaff({ actorStaff: actor, q: url.searchParams.get("q") || null });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(data));
      } catch (err) {
        res.writeHead(err.statusCode || 403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "FORBIDDEN", message: err.message }));
      }
      return true;
    }
    if (req.method === "POST") {
      if (!requireCsrf(req, actor)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return true;
      }
      try {
        const body = await readJsonBody(req);
        const created = await adminService.createStaff({
          actorStaff: actor,
          email: body.email,
          fullName: body.fullName,
          password: body.password,
          roles: body.roles,
        });
        res.writeHead(201, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(created));
      } catch (err) {
        res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "STAFF_ERROR", message: err.message }));
      }
      return true;
    }
  }

  const staffMutMatch = pathname.match(/^\/api\/admin\/staff\/([^/]+)\/(roles|status)$/);
  if (req.method === "PATCH" && staffMutMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const targetStaffId = decodeURIComponent(staffMutMatch[1]);
      const action = staffMutMatch[2];
      const body = await readJsonBody(req);
      const result =
        action === "roles"
          ? await adminService.updateStaffRoles({ actorStaff: actor, targetStaffId, roles: body.roles })
          : await adminService.toggleStaffActive({ actorStaff: actor, targetStaffId, isActive: body.isActive });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "STAFF_ERROR", message: err.message }));
    }
    return true;
  }

  // 4. Customer Directory APIs
  if (req.method === "GET" && pathname === "/api/admin/customers") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    try {
      const data = await adminService.listCustomers({ actorStaff: actor, q: url.searchParams.get("q") || null });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "FORBIDDEN", message: err.message }));
    }
    return true;
  }

  const custDetailMatch = pathname.match(/^\/api\/admin\/customers\/([^/]+)$/);
  if (req.method === "GET" && custDetailMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    try {
      const data = await adminService.getCustomerDetail({
        actorStaff: actor,
        customerId: decodeURIComponent(custDetailMatch[1]),
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "CUSTOMER_ERROR", message: err.message }));
    }
    return true;
  }

  // 5. Admin Review Moderation APIs
  if (req.method === "GET" && pathname === "/api/admin/reviews") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    try {
      const data = await adminService.listAdminReviews({ actorStaff: actor, status: url.searchParams.get("status") || null });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "FORBIDDEN", message: err.message }));
    }
    return true;
  }

  const modRevMatch = pathname.match(/^\/api\/admin\/reviews\/([^/]+)\/moderate$/);
  if (req.method === "POST" && modRevMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const data = await adminService.moderateReview({
        actorStaff: actor,
        reviewId: decodeURIComponent(modRevMatch[1]),
        status: body.status,
        reason: body.reason || "",
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "MODERATION_ERROR", message: err.message }));
    }
    return true;
  }


  // 6b. Live Storefront Copy & WhatsApp Editor API (persisted in cms_pages slug 'storefront-copy')
  if (pathname === "/api/admin/storefront-copy") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!hasPermission(actor, PERMISSIONS.CONTENT_WRITE) && !hasPermission(actor, PERMISSIONS.SETTINGS_WRITE)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "FORBIDDEN" }));
      return true;
    }
    if (req.method === "GET") {
      try {
        const pages = await adminService.listCmsPages({ actorStaff: actor });
        const copyPage = (pages.pages || []).find((p) => p.slug === "storefront-copy");
        let copy = {};
        const rawBody = copyPage && (copyPage.body_markdown || copyPage.bodyMarkdown || copyPage.body_ar);
        if (rawBody) {
          try { copy = JSON.parse(rawBody); } catch { copy = {}; }
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, copy }));
      } catch (err) {
        res.writeHead(err.statusCode || 500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "COPY_LOAD_ERROR", message: err.message }));
      }
      return true;
    }
    if (req.method === "PUT" || req.method === "POST") {
      if (!requireCsrf(req, actor)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return true;
      }
      try {
        const body = await readJsonBody(req);
        const ALLOWED_KEYS = [
          "heroEyebrowAr", "heroEyebrowFr",
          "heroHeadlineAr", "heroHeadlineFr",
          "heroSubtitleAr", "heroSubtitleFr",
          "ctaAbayasAr", "ctaAbayasFr",
          "ctaHijabsAr", "ctaHijabsFr",
          "footerTaglineAr", "footerTaglineFr",
          "whatsappNumber",
        ];
        const clean = {};
        for (const k of ALLOWED_KEYS) {
          if (body && body[k] !== undefined) {
            let val = String(body[k] || "").trim().slice(0, 320);
            if (k === "whatsappNumber") {
              val = val.replace(/[^0-9+]/g, "").slice(0, 20);
            }
            clean[k] = val;
          }
        }
        const serialized = JSON.stringify(clean);
        await adminService.saveCmsDraft({
          actorStaff: actor,
          slug: "storefront-copy",
          locale: "ar",
          title: "Storefront Copy",
          bodyMarkdown: serialized,
          requiresLegalApproval: false,
        });
        globalThis.__afafCopyCacheBuster = Date.now();
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, copy: clean }));
      } catch (err) {
        res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "COPY_SAVE_ERROR", message: err.message }));
      }
      return true;
    }
  }

  // 6c. Admin Interactive Boutique Config API (GET / PUT /api/admin/boutique-config)
  if (pathname === "/api/admin/boutique-config") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (req.method === "GET") {
      if (!hasPermission(actor, PERMISSIONS.PRODUCTS_READ)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.PRODUCTS_READ }));
        return true;
      }
      try {
        const config = await loadBoutiqueConfig();
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, config }));
      } catch (err) {
        res.writeHead(err.statusCode || 500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "BOUTIQUE_CONFIG_LOAD_ERROR", message: err.message }));
      }
      return true;
    }
    if (req.method === "PUT") {
      if (!hasPermission(actor, PERMISSIONS.PRODUCTS_WRITE)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.PRODUCTS_WRITE }));
        return true;
      }
      if (!requireCsrf(req, actor)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return true;
      }
      try {
        const body = await readJsonBody(req, BOUTIQUE_CONFIG_MAX_BODY_BYTES);
        const sanitized = sanitizeBoutiqueConfigPayload(body);
        const saved = await saveBoutiqueConfig(sanitized, actor);
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, config: saved }));
      } catch (err) {
        res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "BOUTIQUE_CONFIG_ERROR", message: err.message }));
      }
      return true;
    }
  }

  // 6. Bilingual CMS APIs
  if (pathname === "/api/admin/cms/pages") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (req.method === "GET") {
      try {
        const data = await adminService.listCmsPages({ actorStaff: actor });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(data));
      } catch (err) {
        res.writeHead(err.statusCode || 403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "FORBIDDEN", message: err.message }));
      }
      return true;
    }
    if (req.method === "POST") {
      if (!requireCsrf(req, actor)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return true;
      }
      try {
        const body = await readJsonBody(req);
        const data = await adminService.saveCmsDraft({ actorStaff: actor, ...body });
        res.writeHead(201, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(data));
      } catch (err) {
        res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "CMS_ERROR", message: err.message }));
      }
      return true;
    }
  }

  const cmsActionMatch = pathname.match(/^\/api\/admin\/cms\/pages\/([^/]+)\/(publish|restore)$/);
  if (req.method === "POST" && cmsActionMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const pageId = decodeURIComponent(cmsActionMatch[1]);
      const action = cmsActionMatch[2];
      const body = await readJsonBody(req);
      const data =
        action === "publish"
          ? await adminService.publishCmsPage({ actorStaff: actor, pageId, legalApproved: body.legalApproved })
          : await adminService.restoreCmsRevision({ actorStaff: actor, pageId, version: body.version });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "CMS_ERROR", message: err.message }));
    }
    return true;
  }

  // 7. Internal Reports (All 8 PRD Report Types) & Formula-Safe CSV Export
  const reportMatch = pathname.match(/^\/api\/admin\/reports\/(sales|products|inventory|orders|delivery|customers|payments|cod)(\.csv)?$/);
  if (req.method === "GET" && reportMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    try {
      const reportType = reportMatch[1];
      const isCsv = Boolean(reportMatch[2]);
      const filters = {
        actorStaff: actor,
        reportType,
        dateFrom: url.searchParams.get("dateFrom") || null,
        dateTo: url.searchParams.get("dateTo") || null,
        status: url.searchParams.get("status") || null,
        limit: Number(url.searchParams.get("limit") || (isCsv ? 1000 : 200)),
        offset: Number(url.searchParams.get("offset") || 0),
      };
      if (isCsv) {
        const csv = await adminService.exportReportCsv(filters);
        res.writeHead(200, {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="afaf-${reportType}-report.csv"`,
        });
        res.end(csv);
      } else {
        const report = await adminService.getReport(filters);
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(report));
      }
    } catch (err) {
      res.writeHead(err.statusCode || 403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "FORBIDDEN", message: err.message }));
    }
    return true;
  }

  // 8. Append-Only Audit Log Viewer (Strictly Read-Only — No PATCH/DELETE!)
  if (pathname === "/api/admin/audit-logs") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (req.method !== "GET") {
      res.writeHead(405, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "AUDIT_LOG_IMMUTABLE", message: "Audit logs are strictly append-only" }));
      return true;
    }
    try {
      const data = await adminService.listAuditLogs({
        actorStaff: actor,
        action: url.searchParams.get("action") || null,
        entityType: url.searchParams.get("entityType") || null,
        actorStaffId: url.searchParams.get("actorStaffId") || null,
        outcome: url.searchParams.get("outcome") || null,
        correlationId: url.searchParams.get("correlationId") || null,
        limit: Number(url.searchParams.get("limit") || 50),
        offset: Number(url.searchParams.get("offset") || 0),
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "FORBIDDEN", message: err.message }));
    }
    return true;
  }

  // 9. Centralized Operational Settings
  if (req.method === "GET" && pathname === "/api/admin/settings") {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    try {
      const data = await adminService.listSettings({ actorStaff: actor });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "FORBIDDEN", message: err.message }));
    }
    return true;
  }

  const settingKeyMatch = pathname.match(/^\/api\/admin\/settings\/([a-z0-9_]+)$/);
  if (req.method === "PUT" && settingKeyMatch) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
      return true;
    }
    if (!requireCsrf(req, actor)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const data = await adminService.updateSetting({
        actorStaff: actor,
        key: settingKeyMatch[1],
        value: body.value,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "SETTINGS_ERROR", message: err.message }));
    }
    return true;
  }

  // 10. Bilingual Minimalist Admin Back-Office HTML Views (All 14 Sections + /admin/login)
  if (req.method === "GET" && pathname === "/admin/login") {
    const loc = resolveLocale(url.searchParams.get("locale"));
    const publicCsrf = csrfSecret ? createCsrfToken("public", csrfSecret) : "";
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(renderAdminLoginPage({ locale: loc, csrfToken: publicCsrf }));
    return true;
  }

  const adminHtmlPages = new Set([
    "/admin/dashboard",
    "/admin/products",
    "/admin/boutique",
    "/admin/inventory",
    "/admin/customers",
    "/admin/reviews",
    "/admin/cms",
    "/admin/reports",
    "/admin/staff",
    "/admin/settings",
    "/admin/audit-logs",
  ]);
  if (req.method === "GET" && adminHtmlPages.has(pathname)) {
    const actor = getAuthenticatedStaff(req);
    if (!actor) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "ADMIN_AUTH_REQUIRED" }));
      return true;
    }
    const loc = resolveLocale(url.searchParams.get("locale"));
    const csrfToken = csrfSecret && actor.sid ? createCsrfToken(actor.sid, csrfSecret) : "";

    try {
      let activeNav = "dashboard";
      let title = loc === "ar" ? "لوحة المؤشرات" : "Tableau de bord";
      let contentHtml = "";

      if (pathname === "/admin/dashboard") {
        const dash = await adminService.getDashboard({ actorStaff: actor });
        contentHtml = renderAdminDashboardView({ locale: loc, summary: dash, actor });
      } else if (pathname === "/admin/products") {
        if (!hasPermission(actor, PERMISSIONS.PRODUCTS_READ)) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "FORBIDDEN" }));
          return true;
        }
        activeNav = "products";
        title = loc === "ar" ? "المنتجات" : "Produits";
        const products = catalogRepository ? catalogRepository.listAll() : [];
        contentHtml = renderAdminProductsView({ locale: loc, products, actor });
      } else if (pathname === "/admin/boutique") {
        if (!hasPermission(actor, PERMISSIONS.PRODUCTS_READ)) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "FORBIDDEN" }));
          return true;
        }
        activeNav = "boutique";
        title = loc === "ar" ? "بوتيك الورشة التفاعلي" : "Showroom Boutique";
        const products = catalogRepository ? catalogRepository.listAll() : [];
        const boutiqueConfig = await loadBoutiqueConfig();
        contentHtml = renderAdminBoutiqueView({ locale: loc, products, boutiqueConfig, actor });
      } else if (pathname === "/admin/inventory") {
        if (!hasPermission(actor, PERMISSIONS.INVENTORY_READ)) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "FORBIDDEN" }));
          return true;
        }
        activeNav = "inventory";
        title = loc === "ar" ? "المخزون" : "Stock";
        const invRep = await adminService.getReport({ actorStaff: actor, reportType: "inventory", limit: 200, offset: 0 });
        contentHtml = renderAdminInventoryView({ locale: loc, inventoryReport: invRep, actor });
      } else if (pathname === "/admin/customers") {
        activeNav = "customers";
        title = loc === "ar" ? "العملاء" : "Clients";
        const custRes = await adminService.listCustomers({ actorStaff: actor, q: url.searchParams.get("q") || null });
        contentHtml = renderAdminCustomersView({ locale: loc, customers: custRes.customers || [], actor });
      } else if (pathname === "/admin/reviews") {
        activeNav = "reviews";
        title = loc === "ar" ? "التقييمات" : "Avis";
        const revRes = await adminService.listAdminReviews({ actorStaff: actor, status: url.searchParams.get("status") || null });
        contentHtml = renderAdminReviewsView({ locale: loc, reviews: revRes.reviews || [], actor });
      } else if (pathname === "/admin/cms") {
        activeNav = "cms";
        title = loc === "ar" ? "المحتوى CMS" : "Contenu CMS";
        const cmsRes = await adminService.listCmsPages({ actorStaff: actor });
        contentHtml = renderAdminCmsView({ locale: loc, pages: cmsRes.pages || [], actor });
      } else if (pathname === "/admin/reports") {
        if (!hasPermission(actor, PERMISSIONS.REPORTS_READ)) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "FORBIDDEN" }));
          return true;
        }
        activeNav = "reports";
        title = loc === "ar" ? "التقارير" : "Rapports";
        contentHtml = renderAdminReportsView({ locale: loc, actor });
      } else if (pathname === "/admin/staff") {
        activeNav = "staff";
        title = loc === "ar" ? "الموظفون والصلاحيات" : "Équipe & Rôles";
        const staffRes = await adminService.listStaff({ actorStaff: actor, q: url.searchParams.get("q") || null });
        contentHtml = renderAdminStaffView({ locale: loc, staff: staffRes.staff || [], actor });
      } else if (pathname === "/admin/settings") {
        activeNav = "settings";
        title = loc === "ar" ? "الإعدادات" : "Paramètres";
        const setRes = await adminService.listSettings({ actorStaff: actor });
        contentHtml = renderAdminSettingsView({ locale: loc, settings: setRes.settings || {}, actor });
      } else if (pathname === "/admin/audit-logs") {
        activeNav = "audit-logs";
        title = loc === "ar" ? "سجل التدقيق" : "Journal d'audit";
        const auditRes = await adminService.listAuditLogs({ actorStaff: actor, limit: 50, offset: 0 });
        contentHtml = renderAdminAuditLogView({ locale: loc, auditData: auditRes, actor });
      }

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderModernAdminShell({ locale: loc, activeNav, title, actor, csrfToken, contentHtml }));
    } catch (err) {
      res.writeHead(err.statusCode || 403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.code || "ADMIN_VIEW_ERROR", message: err.message }));
    }
    return true;
  }

  return false;
}
