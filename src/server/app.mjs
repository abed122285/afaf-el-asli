import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  formatDzdFromCentimes,
  getDictionary,
  getDirection,
  resolveLocale,
} from "../lib/i18n/index.mjs";
import { hashPassword, verifyPassword } from "../lib/security/password.mjs";
import {
  createCsrfToken,
  escapeHtml,
  signSessionToken,
  SlidingWindowRateLimiter,
  verifyCsrfToken,
  verifySessionToken,
} from "../lib/security/session.mjs";
import { hasPermission, PERMISSIONS, ROLES } from "../lib/security/rbac.mjs";
import { ABAYA_SIZES, evaluateSizeAssistantAvailability } from "../lib/domain/state-machines.mjs";
import { CatalogRepository } from "../lib/catalog/repository.mjs";
import { InventoryService } from "../lib/inventory/service.mjs";
import { CartService } from "../lib/cart/service.mjs";
import { tmpdir } from "node:os";
import { WishlistService } from "../lib/wishlist/service.mjs";
import { SqliteTransactionalEngine } from "../db/sqlite-engine.mjs";
import { PostgresTransactionalEngine } from "../db/postgres-engine.mjs";
import { CheckoutOrderService } from "../lib/checkout/service.mjs";
import { handlePhase4Routes } from "./phase4-routes.mjs";
import { PaymentOrchestrationService } from "../lib/payments/service.mjs";
import { handlePhase5Routes } from "./phase5-routes.mjs";
import { ShipmentTrackingService } from "../lib/shipping/service.mjs";
import { NotificationOutboxService } from "../lib/notifications/service.mjs";
import { handlePhase6Routes } from "./phase6-routes.mjs";
import { AdminBackOfficeService } from "../lib/admin/service.mjs";
import { createStructuredLogger } from "../lib/observability/logger.mjs";
import { handlePhase7Routes } from "./phase7-routes.mjs";
import { applySecurityHeaders } from "../lib/security/headers.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(__dirname, "..", "..");

const LOGO_PATH = join(
  PROJECT_ROOT,
  "public",
  "assets",
  "brand",
  "AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png",
);
const TOKENS_CSS = readFileSync(
  join(PROJECT_ROOT, "src", "design-system", "design-tokens.css"),
  "utf8",
);
const RTL_CSS = readFileSync(join(PROJECT_ROOT, "src", "design-system", "rtl.css"), "utf8");
const COMPONENTS_CSS = readFileSync(
  join(PROJECT_ROOT, "src", "design-system", "components.css"),
  "utf8",
);
const LOGO_BYTES = readFileSync(LOGO_PATH);
const LOGO_SHA256 = createHash("sha256").update(LOGO_BYTES).digest("hex");

function parseCookies(cookieHeader = "") {
  const out = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function readJsonBody(req, maxBytes = 16384) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let oversized = false;
    req.on("data", (chunk) => {
      if (oversized) return;
      raw += chunk;
      if (raw.length > maxBytes) {
        oversized = true;
        raw = "";
      }
    });
    req.on("end", () => {
      if (oversized) {
        const err = new Error("PAYLOAD_TOO_LARGE");
        err.code = "PAYLOAD_TOO_LARGE";
        err.statusCode = 413;
        reject(err);
        return;
      }
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com;",
  );
}

function buildCookieString(name, value, { maxAge = null } = {}) {
  const isProdLikeEnv = process.env.APP_ENV === "production" || process.env.APP_ENV === "staging";
  const secureFlag =
    isProdLikeEnv || process.env.COOKIE_SECURE === "true" || process.env.FORCE_SECURE_COOKIES === "true"
      ? "; Secure"
      : "";
  const agePart = maxAge !== null ? `; Max-Age=${maxAge}` : "";
  return `${name}=${encodeURIComponent(value)}; HttpOnly; SameSite=Lax; Path=/${agePart}${secureFlag}`;
}

function renderProductCards(products, locale) {
  if (!products.length) return "";
  return `<div class="product-grid">${products
    .map((p) => {
      const name = p.translations[locale]?.name || p.translations.ar.name;
      const price = formatDzdFromCentimes(p.basePriceCentimes, locale);
      const inStock = p.variants.some((v) => v.isActive && v.onHand - v.reserved > 0);
      const stockLabel = inStock
        ? locale === "ar"
          ? "متوفر"
          : "En stock"
        : locale === "ar"
          ? "نفد المخزون"
          : "Rupture de stock";
      return `
        <article class="product-card">
          <a href="/${locale}/products/${escapeHtml(p.slug)}">
            <div class="product-media">
              <span class="media-note">${escapeHtml(stockLabel)}</span>
            </div>
            <div class="product-info">
              <h3 class="product-title">${escapeHtml(name)}</h3>
              <div class="product-price">${escapeHtml(price)}</div>
            </div>
          </a>
        </article>`;
    })
    .join("")}</div>`;
}

function renderPageShell({ locale, activeNav, titleSuffix, bodyHtml }) {
  const loc = resolveLocale(locale);
  const dir = getDirection(loc);
  const t = getDictionary(loc);
  const otherLocale = loc === "ar" ? "fr" : "ar";

  return `<!DOCTYPE html>
<html lang="${loc}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(titleSuffix ? `${titleSuffix} — ` : "")}${escapeHtml(t.brand.nameAr)} | ${escapeHtml(t.brand.nameLatin)}</title>
  <link rel="stylesheet" href="/assets/design-tokens.css" />
  <link rel="stylesheet" href="/assets/rtl.css" />
  <link rel="stylesheet" href="/assets/components.css" />
</head>
<body>
  <div class="site-topline">${escapeHtml(t.brand.topline)}</div>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand-lockup" href="/${loc}">
        <img class="brand-mark" src="/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png" alt="${escapeHtml(t.brand.nameLatin)}" />
        <span class="brand-name">${escapeHtml(t.brand.nameLatin)}<small>${escapeHtml(t.brand.nameAr)}</small></span>
      </a>
      <nav class="primary-nav" aria-label="Main Navigation">
        <a href="/${loc}" ${activeNav === "home" ? 'aria-current="page"' : ""}>${escapeHtml(t.nav.home)}</a>
        <a href="/${loc}/abayas" ${activeNav === "abayas" ? 'aria-current="page"' : ""}>${escapeHtml(t.nav.abayas)}</a>
        <a href="/${loc}/hijabs" ${activeNav === "hijabs" ? 'aria-current="page"' : ""}>${escapeHtml(t.nav.hijabs)}</a>
        <a href="/${loc}/story" ${activeNav === "story" ? 'aria-current="page"' : ""}>${escapeHtml(t.nav.story)}</a>
        <a href="/${loc}/contact" ${activeNav === "contact" ? 'aria-current="page"' : ""}>${escapeHtml(t.nav.contact)}</a>
      </nav>
      <div class="header-actions">
        <a class="button button-soft" href="/${loc}/search">${escapeHtml(t.nav.search)}</a>
        <a class="button button-soft" href="/${loc}/wishlist">${escapeHtml(t.nav.wishlist)}</a>
        <a class="button button-soft" href="/${loc}/cart">${escapeHtml(t.nav.cart)}</a>
        <a class="button button-soft" href="/${otherLocale}">${escapeHtml(t.nav.switchLocale)}</a>
      </div>
    </div>
  </header>
  <main>${bodyHtml}</main>
  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <div class="footer-title">${escapeHtml(t.brand.nameLatin)}</div>
          <p>${escapeHtml(t.footer.pendingLegal)}</p>
        </div>
        <div>
          <div class="footer-title">${escapeHtml(t.footer.collections)}</div>
          <a href="/${loc}/abayas">${escapeHtml(t.nav.abayas)}</a>
          <a href="/${loc}/hijabs">${escapeHtml(t.nav.hijabs)}</a>
          <a href="/${loc}/story">${escapeHtml(t.nav.story)}</a>
        </div>
        <div>
          <div class="footer-title">${escapeHtml(t.footer.legal)}</div>
          <a href="/${loc}/policies/terms">${escapeHtml(t.footer.cgv)}</a>
          <a href="/${loc}/policies/privacy">${escapeHtml(t.footer.privacy)}</a>
          <a href="/${loc}/policies/delivery">${escapeHtml(t.footer.delivery)}</a>
          <a href="/${loc}/policies/returns">${escapeHtml(t.footer.returns)}</a>
        </div>
        <div>
          <div class="footer-title">${escapeHtml(t.nav.contact)}</div>
          <a href="/${loc}/faq">${escapeHtml(t.footer.faq)}</a>
          <a href="/${loc}/legal">${escapeHtml(t.footer.legalNotice)}</a>
          <a href="/${loc}/contact">${escapeHtml(t.nav.contact)}</a>
        </div>
      </div>
      <div class="footer-bottom">
        <span>© ${new Date().getUTCFullYear()} AFAF EL ASLI</span>
        <span>AR (RTL) · FR (LTR) · DZD</span>
      </div>
    </div>
  </footer>
</body>
</html>`;
}

export function createRequestHandler({
  sessionSecret = process.env.SESSION_SECRET || randomBytes(32).toString("hex"),
  csrfSecret = process.env.CSRF_SECRET || randomBytes(32).toString("hex"),
  staffDirectory,
  customerDirectory,
  catalogRepository = new CatalogRepository(),
  inventoryService = null,
  cartService = null,
  wishlistService = null,
  dbPath = process.env.SQLITE_DB_PATH || join(tmpdir(), `afaf-el-asli-${process.pid}-${randomBytes(4).toString("hex")}.sqlite`),
  dbEngine: injectedDbEngine = null,
  checkoutService = null,
  paymentService = null,
  paymentProvider = null,
  enabledOnlinePaymentMethods = [],
  courierAdapters = [],
  notificationAdapters = {},
} = {}) {
  const invService = inventoryService || new InventoryService({ catalogRepository });
  const cService = cartService || new CartService({ catalogRepository, inventoryService: invService });
  const wService =
    wishlistService || new WishlistService({ catalogRepository, inventoryService: invService });
  const runtimeEnv = String(process.env.APP_ENV || process.env.NODE_ENV || "development").toLowerCase();
  const isPgEnv = runtimeEnv === "staging" || runtimeEnv === "production";
  const dbEngine =
    injectedDbEngine ||
    (isPgEnv
      ? new PostgresTransactionalEngine({ databaseUrl: process.env.DATABASE_URL })
      : new SqliteTransactionalEngine({ dbPath }));
  const coService =
    checkoutService ||
    new CheckoutOrderService({
      dbEngine,
      catalogRepository,
      cartService: cService,
    });
  const payService =
    paymentService ||
    new PaymentOrchestrationService({
      dbEngine,
      checkoutService: coService,
      ...(paymentProvider ? { provider: paymentProvider } : {}),
      enabledMethods: enabledOnlinePaymentMethods,
    });
  const shipService = new ShipmentTrackingService({
    dbEngine,
    checkoutService: coService,
    courierAdapters,
  });
  const notifService = new NotificationOutboxService({
    dbEngine,
    checkoutService: coService,
    channelAdapters: notificationAdapters,
  });
  const loginLimiter = new SlidingWindowRateLimiter({ maxRequests: 10, windowMs: 60000 });
  const searchLimiter = new SlidingWindowRateLimiter({ maxRequests: 60, windowMs: 60000 });
  const revokedSessionIds = new Set();
  const revokedStaffIds = new Set();

  const staffMap = new Map(
    (staffDirectory ?? []).map((u) => [
      u.email.toLowerCase(),
      { ...u, passwordHash: u.passwordHash ?? hashPassword(u.plainPasswordForTest) },
    ]),
  );

  const admService = new AdminBackOfficeService({
    dbEngine,
    checkoutService: coService,
    onStaffPrivilegeChanged: (staffId) => revokedStaffIds.add(staffId),
    initialStaffDirectory: Array.from(staffMap.values()),
  });

  const customerMap = new Map(
    (customerDirectory ?? []).map((c) => [
      c.email.toLowerCase(),
      { ...c, passwordHash: c.passwordHash ?? hashPassword(c.plainPasswordForTest) },
    ]),
  );

  function getAuthenticatedStaff(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies.afaf_session;
    if (!token) return null;
    const payload = verifySessionToken(token, sessionSecret);
    if (!payload || payload.actorType !== "STAFF" || revokedSessionIds.has(payload.sid) || revokedStaffIds.has(payload.sub)) return null;
    return payload;
  }

  function getAuthenticatedCustomer(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies.afaf_customer_session;
    if (!token) return null;
    const payload = verifySessionToken(token, sessionSecret);
    if (!payload || payload.actorType !== "CUSTOMER" || revokedSessionIds.has(payload.sid)) {
      return null;
    }
    return payload;
  }

  function requireCsrf(req, actor) {
    const provided = req.headers["x-csrf-token"];
    return verifyCsrfToken(String(provided || ""), actor.sid, csrfSecret);
  }

  const requestHandler = async (req, res) => {
    const correlationId = String(req.headers["x-correlation-id"] || randomBytes(8).toString("hex"));
    const isProdLike = process.env.APP_ENV === "production" || process.env.APP_ENV === "staging";
    applySecurityHeaders(res, { isProdLike, correlationId });
    const reqOrigin = req.headers.origin;
    if (reqOrigin && process.env.CORS_ALLOWED_ORIGINS) {
      const allowedOrigins = process.env.CORS_ALLOWED_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean);
      if (allowedOrigins.includes(reqOrigin)) {
        res.setHeader("Access-Control-Allow-Origin", reqOrigin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Vary", "Origin");
      }
    }
    setSecurityHeaders(res);
    const url = new URL(req.url ?? "/", "http://localhost");
    const pathname = url.pathname;
    const cookies = parseCookies(req.headers.cookie);

    // 1. Static approved immutable logo & Atelier Wine design system CSS
    if (req.method === "GET" && pathname === "/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png") {
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" });
      res.end(LOGO_BYTES);
      return;
    }
    if (req.method === "GET" && pathname === "/assets/design-tokens.css") {
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8" });
      res.end(TOKENS_CSS);
      return;
    }
    if (req.method === "GET" && pathname === "/assets/rtl.css") {
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8" });
      res.end(RTL_CSS);
      return;
    }
    if (req.method === "GET" && pathname === "/assets/components.css") {
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8" });
      res.end(COMPONENTS_CSS);
      return;
    }

    // 2. Health endpoint
    if (req.method === "GET" && pathname === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          status: "ok",
          brand: "AFAF EL ASLI",
          phase: "Phase 8 Production Readiness, Security Hardening, Reports, Observability & Deployment",
          version: process.env.APP_VERSION || "0.8.0",
          environment: process.env.APP_ENV || process.env.NODE_ENV || "development",
          currency: "DZD",
          defaultLocale: resolveLocale(process.env.DEFAULT_LOCALE),
          logoSha256: LOGO_SHA256,
          publishedProductCount: catalogRepository
            .listAll()
            .filter((p) => p.status === "PUBLISHED").length,
          gates: {
            sizeAssistantAuto: process.env.FEATURE_SIZE_ASSISTANT_AUTO === "true",
            cibLive: process.env.FEATURE_CIB_ENABLED === "true",
            edahabiaLive: process.env.FEATURE_EDAHABIA_ENABLED === "true",
            paymentMode: process.env.PAYMENT_MODE || "sandbox",
            thirdPartyAnalytics: false,
          },
        }),
      );
      return;
    }

    if (req.method === "GET" && pathname === "/api/ready") {
      try {
        const readiness = await admService.getSystemReadiness();
        res.writeHead(readiness.ready ? 200 : 503, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ...readiness, version: process.env.APP_VERSION || "0.8.0", correlationId }));
      } catch (err) {
        const readinessLogger = createStructuredLogger({ service: "afaf-el-asli-readiness" });
        const rawMsg = String(err?.message || "Unknown readiness failure");
        const safeMsg = rawMsg.replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, "postgresql://[REDACTED]@");
        readinessLogger.error("READINESS_CHECK_FAILED", {
          correlationId,
          code: err?.code || "UNKNOWN",
          errno: err?.errno || null,
          syscall: err?.syscall || null,
          severity: err?.severity || null,
          message: safeMsg,
        });
        res.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ready: false, error: "READINESS_CHECK_FAILED", correlationId }));
      }
      return;
    }

    // 3. Public Catalog & Bilingual Smart Search APIs
    if (req.method === "GET" && pathname === "/api/catalog/search") {
      const rate = searchLimiter.consume(req.socket.remoteAddress || "local");
      if (!rate.allowed) {
        res.writeHead(429, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "RATE_LIMITED" }));
        return;
      }
      const locale = resolveLocale(url.searchParams.get("locale"));
      const result = catalogRepository.query({
        query: url.searchParams.get("q") || "",
        category: url.searchParams.get("category") || null,
        color: url.searchParams.get("color") || null,
        size: url.searchParams.get("size"),
        inStockOnly: url.searchParams.get("inStock") === "true",
        sort: url.searchParams.get("sort") || "relevance",
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          locale,
          total: result.items.length,
          appliedFilters: result.appliedFilters,
          items: result.items.map((p) => ({
            id: p.id,
            slug: p.slug,
            categorySlug: p.categorySlug,
            name: p.translations[locale]?.name || p.translations.ar.name,
            basePriceCentimes: p.basePriceCentimes,
            priceFormatted: formatDzdFromCentimes(p.basePriceCentimes, locale),
            inStock: p.variants.some((v) => v.isActive && v.onHand - v.reserved > 0),
          })),
        }),
      );
      return;
    }

    if (req.method === "GET" && pathname === "/api/search/suggest") {
      const locale = resolveLocale(url.searchParams.get("locale"));
      const q = url.searchParams.get("q") || "";
      const suggestions = catalogRepository.suggest(q, locale, 6);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ locale, query: q, suggestions }));
      return;
    }

    const productApiMatch = pathname.match(/^\/api\/catalog\/products\/([a-z0-9-]+)$/);
    if (req.method === "GET" && productApiMatch) {
      const locale = resolveLocale(url.searchParams.get("locale"));
      const detail = catalogRepository.getPublicProductDetail(productApiMatch[1], locale, {
        sizeAssistantFeatureFlag: process.env.FEATURE_SIZE_ASSISTANT_AUTO === "true",
        workshopChartApproved: false,
      });
      if (!detail) {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "PRODUCT_NOT_FOUND" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(detail));
      return;
    }

    // 4. Customer Auth (Optional Accounts + Automatic Transactional Guest Cart & Wishlist Merge)
    if (req.method === "POST" && pathname === "/api/customer/auth/login") {
      const rate = loginLimiter.consume(req.socket.remoteAddress || "local");
      if (!rate.allowed) {
        res.writeHead(429, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "RATE_LIMITED" }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const email = String(body.email ?? "").trim().toLowerCase();
        const password = String(body.password ?? "");
        const locale = resolveLocale(body.locale);
        const customer = customerMap.get(email);
        if (!customer || !customer.isActive || !verifyPassword(password, customer.passwordHash)) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "INVALID_CREDENTIALS" }));
          return;
        }
        const sid = randomBytes(16).toString("hex");
        const token = signSessionToken(
          {
            sid,
            actorType: "CUSTOMER",
            sub: customer.id,
            email: customer.email,
            isActive: customer.isActive,
          },
          sessionSecret,
        );
        const csrfToken = createCsrfToken(sid, csrfSecret);

        const cartMerge = cService.mergeGuestCartIntoCustomer({
          guestToken: cookies.afaf_guest_cart || null,
          customerId: customer.id,
          locale,
        });
        const wishlistMerge = wService.mergeGuestWishlistIntoCustomer({
          guestToken: cookies.afaf_guest_wishlist || null,
          customerId: customer.id,
          locale,
        });

        const setCookies = [buildCookieString("afaf_customer_session", token)];
        if (cookies.afaf_guest_cart) {
          setCookies.push(buildCookieString("afaf_guest_cart", "", { maxAge: 0 }));
        }
        if (cookies.afaf_guest_wishlist) {
          setCookies.push(buildCookieString("afaf_guest_wishlist", "", { maxAge: 0 }));
        }

        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Set-Cookie": setCookies,
        });
        res.end(
          JSON.stringify({
            ok: true,
            customerId: customer.id,
            email: customer.email,
            csrfToken,
            cartMerge,
            wishlistMerge,
          }),
        );
        return;
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "BAD_REQUEST" }));
        return;
      }
    }

    if (req.method === "GET" && pathname === "/api/customer/auth/me") {
      const customer = getAuthenticatedCustomer(req);
      if (!customer) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          customerId: customer.sub,
          email: customer.email,
          csrfToken: createCsrfToken(customer.sid, csrfSecret),
        }),
      );
      return;
    }

    if (req.method === "POST" && pathname === "/api/customer/auth/logout") {
      const customer = getAuthenticatedCustomer(req);
      if (customer && !requireCsrf(req, customer)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      if (customer?.sid) revokedSessionIds.add(customer.sid);
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Set-Cookie": buildCookieString("afaf_customer_session", "", { maxAge: 0 }),
      });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    // 5. Phase 3 Shopping Cart APIs (Guest + Authenticated Customer; Ownership Enforced)
    if (req.method === "GET" && pathname === "/api/cart") {
      const customer = getAuthenticatedCustomer(req);
      const locale = resolveLocale(url.searchParams.get("locale"));
      const cart = cService.getCartView({
        customerId: customer ? customer.sub : null,
        guestToken: customer ? null : cookies.afaf_guest_cart || null,
        locale,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(cart));
      return;
    }

    if (req.method === "POST" && pathname === "/api/cart/items") {
      const customer = getAuthenticatedCustomer(req);
      if (customer && !requireCsrf(req, customer)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const locale = resolveLocale(body.locale);
        // Strictly ignore any client-supplied price/total/availability
        const cart = cService.addItem({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_cart || null,
          variantId: body.variantId,
          quantity: body.quantity ?? 1,
          locale,
        });
        const headers = { "Content-Type": "application/json; charset=utf-8" };
        if (!customer && cart.guestToken) {
          headers["Set-Cookie"] = buildCookieString("afaf_guest_cart", cart.guestToken);
        }
        res.writeHead(200, headers);
        res.end(JSON.stringify(cart));
      } catch (err) {
        res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "CART_ERROR", message: err.message }));
      }
      return;
    }

    const cartItemMatch = pathname.match(/^\/api\/cart\/items\/([^/]+)$/);
    if (cartItemMatch && (req.method === "PATCH" || req.method === "DELETE")) {
      const customer = getAuthenticatedCustomer(req);
      if (customer && !requireCsrf(req, customer)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      try {
        const variantId = decodeURIComponent(cartItemMatch[1]);
        const body = req.method === "PATCH" ? await readJsonBody(req) : {};
        const locale = resolveLocale(body.locale || url.searchParams.get("locale"));
        const cart =
          req.method === "PATCH"
            ? cService.updateItemQuantity({
                customerId: customer ? customer.sub : null,
                guestToken: customer ? null : cookies.afaf_guest_cart || null,
                variantId,
                quantity: body.quantity,
                locale,
              })
            : cService.removeItem({
                customerId: customer ? customer.sub : null,
                guestToken: customer ? null : cookies.afaf_guest_cart || null,
                variantId,
                locale,
              });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(cart));
      } catch (err) {
        res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "CART_ERROR", message: err.message }));
      }
      return;
    }

    if (req.method === "POST" && pathname === "/api/cart/merge") {
      const customer = getAuthenticatedCustomer(req);
      if (!customer) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
        return;
      }
      if (!requireCsrf(req, customer)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      const locale = resolveLocale(url.searchParams.get("locale"));
      const report = cService.mergeGuestCartIntoCustomer({
        guestToken: cookies.afaf_guest_cart || null,
        customerId: customer.sub,
        locale,
      });
      const headers = { "Content-Type": "application/json; charset=utf-8" };
      if (cookies.afaf_guest_cart) {
        headers["Set-Cookie"] = buildCookieString("afaf_guest_cart", "", { maxAge: 0 });
      }
      res.writeHead(200, headers);
      res.end(JSON.stringify(report));
      return;
    }

    // 6. Phase 3 Wishlist APIs (Guest + Authenticated Customer; Deduplicated & Ownership Enforced)
    if (req.method === "GET" && pathname === "/api/wishlist") {
      const customer = getAuthenticatedCustomer(req);
      const locale = resolveLocale(url.searchParams.get("locale"));
      const wl = wService.getWishlistView({
        customerId: customer ? customer.sub : null,
        guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
        locale,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(wl));
      return;
    }

    if (req.method === "POST" && pathname === "/api/wishlist/items") {
      const customer = getAuthenticatedCustomer(req);
      if (customer && !requireCsrf(req, customer)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const locale = resolveLocale(body.locale);
        const result = wService.addItem({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
          productId: body.productId,
          variantId: body.variantId ?? null,
          locale,
        });
        const headers = { "Content-Type": "application/json; charset=utf-8" };
        if (!customer && result.wishlist.guestToken) {
          headers["Set-Cookie"] = buildCookieString("afaf_guest_wishlist", result.wishlist.guestToken);
        }
        res.writeHead(200, headers);
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "WISHLIST_ERROR", message: err.message }));
      }
      return;
    }

    const wishlistItemMatch = pathname.match(/^\/api\/wishlist\/items\/([^/]+)$/);
    if (req.method === "DELETE" && wishlistItemMatch) {
      const customer = getAuthenticatedCustomer(req);
      if (customer && !requireCsrf(req, customer)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      const productId = decodeURIComponent(wishlistItemMatch[1]);
      const locale = resolveLocale(url.searchParams.get("locale"));
      const wl = wService.removeItem({
        customerId: customer ? customer.sub : null,
        guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
        productId,
        variantId: url.searchParams.get("variantId") || null,
        locale,
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(wl));
      return;
    }

    if (req.method === "POST" && pathname === "/api/wishlist/merge") {
      const customer = getAuthenticatedCustomer(req);
      if (!customer) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
        return;
      }
      if (!requireCsrf(req, customer)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      const locale = resolveLocale(url.searchParams.get("locale"));
      const report = wService.mergeGuestWishlistIntoCustomer({
        guestToken: cookies.afaf_guest_wishlist || null,
        customerId: customer.sub,
        locale,
      });
      const headers = { "Content-Type": "application/json; charset=utf-8" };
      if (cookies.afaf_guest_wishlist) {
        headers["Set-Cookie"] = buildCookieString("afaf_guest_wishlist", "", { maxAge: 0 });
      }
      res.writeHead(200, headers);
      res.end(JSON.stringify(report));
      return;
    }

    // 7. Staff Auth: Login, Me, Logout (with CSRF enforcement)
    if (req.method === "POST" && pathname === "/api/auth/login") {
      const rate = loginLimiter.consume(req.socket.remoteAddress || "local");
      if (!rate.allowed) {
        res.writeHead(429, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "RATE_LIMITED" }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const email = String(body.email ?? "").trim().toLowerCase();
        const password = String(body.password ?? "");
        const dbStaff = await admService.findStaffByEmail(email);
        const staff = dbStaff || staffMap.get(email);
        if (!staff || !staff.isActive || !verifyPassword(password, staff.passwordHash)) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "INVALID_CREDENTIALS" }));
          return;
        }
        revokedStaffIds.delete(staff.id);
        const sid = randomBytes(16).toString("hex");
        const token = signSessionToken(
          {
            sid,
            actorType: "STAFF",
            sub: staff.id,
            email: staff.email,
            roles: staff.roles,
            isActive: staff.isActive,
          },
          sessionSecret,
        );
        const csrfToken = createCsrfToken(sid, csrfSecret);
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Set-Cookie": buildCookieString("afaf_session", token),
        });
        res.end(JSON.stringify({ ok: true, roles: staff.roles, csrfToken }));
        return;
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "BAD_REQUEST" }));
        return;
      }
    }

    if (req.method === "GET" && pathname === "/api/auth/me") {
      const actor = getAuthenticatedStaff(req);
      if (!actor) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          sub: actor.sub,
          email: actor.email,
          roles: actor.roles,
          csrfToken: createCsrfToken(actor.sid, csrfSecret),
        }),
      );
      return;
    }

    if (req.method === "POST" && pathname === "/api/auth/logout") {
      const actor = getAuthenticatedStaff(req);
      if (actor && !requireCsrf(req, actor)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      if (actor?.sid) revokedSessionIds.add(actor.sid);
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Set-Cookie": buildCookieString("afaf_session", "", { maxAge: 0 }),
      });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    // 8. RBAC-Protected Admin Endpoints (Audit, Products, Transactional Inventory)
    if (req.method === "GET" && pathname === "/api/admin/audit-check") {
      const actor = getAuthenticatedStaff(req);
      if (!actor) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
        return;
      }
      if (!hasPermission(actor, PERMISSIONS.AUDIT_LOG_READ)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.AUDIT_LOG_READ }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          actor: actor.email,
          roles: actor.roles,
          inventoryAuditCount: invService.listAuditLogs().length,
        }),
      );
      return;
    }

    if (req.method === "POST" && pathname === "/api/admin/products") {
      const actor = getAuthenticatedStaff(req);
      if (!actor) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
        return;
      }
      if (!hasPermission(actor, PERMISSIONS.PRODUCTS_WRITE)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.PRODUCTS_WRITE }));
        return;
      }
      if (!requireCsrf(req, actor)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const created = catalogRepository.createProduct(body, { actorStaffId: actor.sub });
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, id: created.id, slug: created.slug }));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }

    // Admin Inventory: Read stock & movements
    const invReadMatch = pathname.match(/^\/api\/admin\/inventory\/([^/]+)(\/movements)?$/);
    if (req.method === "GET" && invReadMatch) {
      const actor = getAuthenticatedStaff(req);
      if (!actor) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
        return;
      }
      if (!hasPermission(actor, PERMISSIONS.INVENTORY_READ)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.INVENTORY_READ }));
        return;
      }
      const sku = decodeURIComponent(invReadMatch[1]);
      if (invReadMatch[2] === "/movements") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ sku: sku.toUpperCase(), movements: invService.listMovements(sku) }));
        return;
      }
      const stock = invService.getStockBySku(sku);
      if (!stock) {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "SKU_NOT_FOUND" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(stock));
      return;
    }

    // Admin Inventory: Adjust stock / Explicit Reserve
    const invMutateMatch = pathname.match(/^\/api\/admin\/inventory\/([^/]+)\/(adjust|reserve)$/);
    if (req.method === "POST" && invMutateMatch) {
      const actor = getAuthenticatedStaff(req);
      if (!actor) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
        return;
      }
      if (!hasPermission(actor, PERMISSIONS.INVENTORY_ADJUST)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.INVENTORY_ADJUST }));
        return;
      }
      if (!requireCsrf(req, actor)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      try {
        const sku = decodeURIComponent(invMutateMatch[1]);
        const action = invMutateMatch[2];
        const body = await readJsonBody(req);
        const result =
          action === "adjust"
            ? await invService.adjustStock({
                sku,
                delta: body.delta,
                movementType: body.movementType || "ADJUSTMENT",
                reason: body.reason,
                actorStaff: actor,
                idempotencyKey: body.idempotencyKey || null,
              })
            : await invService.reserveStock({
                sku,
                quantity: body.quantity,
                reason: body.reason || "Admin reservation",
                actorStaffId: actor.sub,
                idempotencyKey: body.idempotencyKey || null,
              });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "INVENTORY_ERROR", message: err.message }));
      }
      return;
    }

    // Admin Inventory: Release reservation
    const invReleaseMatch = pathname.match(/^\/api\/admin\/inventory\/reservations\/([^/]+)\/release$/);
    if (req.method === "POST" && invReleaseMatch) {
      const actor = getAuthenticatedStaff(req);
      if (!actor) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "UNAUTHENTICATED" }));
        return;
      }
      if (!hasPermission(actor, PERMISSIONS.INVENTORY_ADJUST)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "FORBIDDEN", required: PERMISSIONS.INVENTORY_ADJUST }));
        return;
      }
      if (!requireCsrf(req, actor)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "INVALID_CSRF_TOKEN" }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const result = await invService.releaseReservation({
          reservationId: decodeURIComponent(invReleaseMatch[1]),
          reason: body.reason || "Admin released reservation",
          actorStaff: actor,
          idempotencyKey: body.idempotencyKey || null,
        });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(err.statusCode || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.code || "INVENTORY_ERROR", message: err.message }));
      }
      return;
    }

    if (req.method === "GET" && pathname === "/admin") {
      const actor = getAuthenticatedStaff(req);
      if (!actor || !hasPermission(actor, PERMISSIONS.DASHBOARD_VIEW)) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "ADMIN_AUTH_REQUIRED" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, dashboard: "AFAF EL ASLI Back Office", roles: actor.roles }));
      return;
    }

    // 9. Storefront Bilingual HTML Routes
    if (req.method === "GET" && pathname === "/") {
      const defaultLocale = resolveLocale(process.env.DEFAULT_LOCALE);
      res.writeHead(302, { Location: `/${defaultLocale}` });
      res.end();
      return;
    }

    const productPageMatch = pathname.match(/^\/(ar|fr)\/products\/([a-z0-9-]+)\/?$/);
    if (req.method === "GET" && productPageMatch) {
      const loc = productPageMatch[1];
      const t = getDictionary(loc);
      const detail = catalogRepository.getPublicProductDetail(productPageMatch[2], loc, {
        sizeAssistantFeatureFlag: process.env.FEATURE_SIZE_ASSISTANT_AUTO === "true",
        workshopChartApproved: false,
      });
      if (!detail) {
        res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          renderPageShell({
            locale: loc,
            activeNav: "",
            titleSuffix: "404",
            bodyHtml: `<section class="section"><div class="container"><div class="surface-card"><h1>404</h1><p>${escapeHtml(t.notices.noCatalogYet)}</p></div></div></section>`,
          }),
        );
        return;
      }
      const variantHtml = detail.variants
        .map(
          (v) =>
            `<span class="size-choice">${escapeHtml(v.colorName)}${v.abayaSize ? ` · ${v.abayaSize}` : ""} (${escapeHtml(v.sku)} · ${v.inStock ? v.availableQuantity : 0})</span>`,
        )
        .join("");
      const sizeGateHtml =
        detail.categorySlug === "abayas"
          ? `<div class="field-block"><p class="muted">${escapeHtml(t.notices.sizeAssistantPending)} (${escapeHtml(detail.sizeAssistant.reason)})</p></div>`
          : `<div class="field-block"><p class="muted">${escapeHtml(t.notices.hijabSizeRule)}</p></div>`;
      const bodyHtml = `
        <section class="section">
          <div class="container product-layout">
            <div class="product-gallery-main"><span class="media-note">${escapeHtml(detail.categorySlug.toUpperCase())}</span></div>
            <div class="product-detail">
              <span class="eyebrow">${escapeHtml(detail.categorySlug)}</span>
              <h1>${escapeHtml(detail.name)}</h1>
              <div class="price">${escapeHtml(detail.priceFormatted)}</div>
              <p class="lead">${escapeHtml(detail.description)}</p>
              <div class="field-block">${variantHtml}</div>
              ${sizeGateHtml}
            </div>
          </div>
        </section>`;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderPageShell({ locale: loc, activeNav: detail.categorySlug, titleSuffix: detail.name, bodyHtml }));
      return;
    }

    const sectionMatch = pathname.match(
      /^\/(ar|fr)(?:\/(abayas|hijabs|search|cart|wishlist|story|contact|faq|legal|policies\/(?:terms|privacy|delivery|returns)))?\/?$/,
    );
    if (req.method === "GET" && sectionMatch) {
      const loc = sectionMatch[1];
      const section = sectionMatch[2] || "home";
      const t = getDictionary(loc);
      const customer = getAuthenticatedCustomer(req);

      let bodyHtml = "";
      if (section === "cart") {
        const cartView = cService.getCartView({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_cart || null,
          locale: loc,
        });
        const rowsHtml = cartView.items.length
          ? `<table class="data-table">
              <thead><tr><th>SKU</th><th>${escapeHtml(t.cart.title)}</th><th>Qty</th><th>${escapeHtml(t.cart.subtotal)}</th></tr></thead>
              <tbody>${cartView.items
                .map(
                  (i) => `<tr>
                    <td>${escapeHtml(i.sku || "-")}</td>
                    <td>${escapeHtml(i.productName || "-")} (${escapeHtml(i.colorName || "-")}${i.abayaSize ? ` · ${i.abayaSize}` : ""}) <span class="status-pill">${escapeHtml(i.status)}</span></td>
                    <td>${i.quantity}</td>
                    <td>${escapeHtml(i.lineTotalFormatted)}</td>
                  </tr>`,
                )
                .join("")}</tbody>
            </table>
            <div class="surface-card" style="margin-top:20px">
              <div class="summary-line total"><span>${escapeHtml(t.cart.subtotal)}</span><span>${escapeHtml(cartView.subtotalFormatted)}</span></div>
              <p class="muted">${escapeHtml(t.cart.shippingNote)}</p>
              <p class="muted">${escapeHtml(t.cart.noReservationNote)}</p>
            </div>`
          : `<div class="surface-card"><p>${escapeHtml(t.cart.empty)}</p><p class="muted">${escapeHtml(t.cart.noReservationNote)}</p><a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.cart.continueShopping)}</a></div>`;
        bodyHtml = `
          <section class="section">
            <div class="container">
              <div class="section-heading"><div><span class="eyebrow">CART · DZD</span><h2>${escapeHtml(t.cart.title)}</h2></div></div>
              ${rowsHtml}
            </div>
          </section>`;
      } else if (section === "wishlist") {
        const wlView = wService.getWishlistView({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
          locale: loc,
        });
        const itemsHtml = wlView.items.length
          ? `<table class="data-table">
              <thead><tr><th>${escapeHtml(t.wishlist.title)}</th><th>DZD</th><th>Status</th></tr></thead>
              <tbody>${wlView.items
                .map(
                  (i) => `<tr>
                    <td>${i.slug ? `<a href="/${loc}/products/${escapeHtml(i.slug)}">${escapeHtml(i.name || i.productId)}</a>` : escapeHtml(i.name || i.productId)}</td>
                    <td>${escapeHtml(i.priceFormatted || "-")}</td>
                    <td><span class="status-pill ${i.isAvailable ? "success" : ""}">${escapeHtml(i.isAvailable ? t.wishlist.inStock : t.wishlist.unavailable)}</span></td>
                  </tr>`,
                )
                .join("")}</tbody>
            </table>`
          : `<div class="surface-card"><p>${escapeHtml(t.wishlist.empty)}</p><p class="muted">${escapeHtml(t.wishlist.noReservationNote)}</p><a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.cart.continueShopping)}</a></div>`;
        bodyHtml = `
          <section class="section">
            <div class="container">
              <div class="section-heading"><div><span class="eyebrow">WISHLIST</span><h2>${escapeHtml(t.wishlist.title)}</h2><p>${escapeHtml(t.wishlist.noReservationNote)}</p></div></div>
              ${itemsHtml}
            </div>
          </section>`;
      } else if (section === "abayas" || section === "hijabs") {
        const result = catalogRepository.query({
          category: section,
          color: url.searchParams.get("color") || null,
          size: url.searchParams.get("size"),
          inStockOnly: url.searchParams.get("inStock") === "true",
          sort: url.searchParams.get("sort") || "relevance",
        });
        const ruleNotice =
          section === "abayas"
            ? `${loc === "ar" ? "سلم مقاسات العبايات المعتمد:" : "Tailles Abayas approuvées :"} ${ABAYA_SIZES.join(", ")} · ${t.notices.sizeAssistantPending}`
            : t.notices.hijabSizeRule;
        bodyHtml = `
          <section class="section">
            <div class="container">
              <div class="section-heading">
                <div>
                  <span class="eyebrow">${escapeHtml(section.toUpperCase())}</span>
                  <h2>${escapeHtml(t.nav[section])}</h2>
                  <p>${escapeHtml(ruleNotice)}</p>
                </div>
              </div>
              ${
                result.items.length
                  ? renderProductCards(result.items, loc)
                  : `<div class="surface-card"><p>${escapeHtml(t.notices.noCatalogYet)}</p></div>`
              }
            </div>
          </section>`;
      } else if (section === "search") {
        const q = url.searchParams.get("q") || "";
        const result = catalogRepository.query({ query: q });
        bodyHtml = `
          <section class="section">
            <div class="container">
              <div class="section-heading">
                <div>
                  <span class="eyebrow">SMART SEARCH · AR / FR</span>
                  <h2>${escapeHtml(t.nav.search)}</h2>
                </div>
              </div>
              <form method="GET" action="/${loc}/search" class="form-group" style="display:flex;gap:10px;max-width:560px">
                <input class="form-control" type="search" name="q" value="${escapeHtml(q)}" placeholder="${escapeHtml(loc === "ar" ? "ابحثي عن عباية أو حجاب..." : "Rechercher une abaya ou un hijab...")}" />
                <button class="button button-primary" type="submit">${escapeHtml(t.nav.search)}</button>
              </form>
              ${
                result.items.length
                  ? renderProductCards(result.items, loc)
                  : `<div class="surface-card"><p>${escapeHtml(t.notices.noCatalogYet)}</p></div>`
              }
            </div>
          </section>`;
      } else if (section === "home") {
        const sizeAssistant = evaluateSizeAssistantAvailability({
          featureFlagEnabled: process.env.FEATURE_SIZE_ASSISTANT_AUTO === "true",
          workshopChartApproved: false,
        });
        bodyHtml = `
          <section class="hero container">
            <div class="hero-copy">
              <span class="eyebrow">${escapeHtml(t.hero.eyebrow)}</span>
              <h1>${escapeHtml(t.hero.headline)}</h1>
              <p>${escapeHtml(t.hero.subtitle)}</p>
              <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:24px">
                <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>
                <a class="button button-outline" href="/${loc}/hijabs">${escapeHtml(t.hero.ctaHijabs)}</a>
              </div>
            </div>
            <div class="hero-visual" aria-label="AFAF EL ASLI Visual Frame">
              <div class="hero-stamp">AFAF<br/>DZD</div>
              <div class="visual-caption">${escapeHtml(t.notices.foundationBanner)}</div>
            </div>
          </section>
          <section class="section">
            <div class="container">
              <div class="surface-card">
                <h2>${escapeHtml(loc === "ar" ? "حالة الجاهزية والضوابط المعتمدة" : "État d'avancement & garde-fous")}</h2>
                <p>${escapeHtml(t.notices.guestCheckout)}</p>
                <p>${escapeHtml(t.notices.paymentGate)}</p>
                <p class="muted">${escapeHtml(t.notices.sizeAssistantPending)} (${escapeHtml(sizeAssistant.reason)})</p>
              </div>
            </div>
          </section>`;
      } else {
        bodyHtml = `
          <section class="section">
            <div class="container">
              <div class="surface-card">
                <span class="eyebrow">CMS · PENDING LEGAL / OWNER APPROVAL</span>
                <h2>${escapeHtml(section)}</h2>
                <p>${escapeHtml(t.footer.pendingLegal)}</p>
              </div>
            </div>
          </section>`;
      }

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderPageShell({ locale: loc, activeNav: section, titleSuffix: "", bodyHtml }));
      return;
    }

    const handledPhase4 = await handlePhase4Routes({
      req,
      res,
      url,
      pathname,
      cookies,
      readJsonBody,
      getAuthenticatedStaff,
      getAuthenticatedCustomer,
      requireCsrf,
      renderPageShell,
      cartService: cService,
      checkoutService: coService,
    });
    if (handledPhase4) return;

    const handledPhase5 = await handlePhase5Routes({
      req,
      res,
      url,
      pathname,
      readJsonBody,
      getAuthenticatedStaff,
      getAuthenticatedCustomer,
      requireCsrf,
      renderPageShell,
      paymentService: payService,
    });
    if (handledPhase5) return;

    const handledPhase6 = await handlePhase6Routes({
      req,
      res,
      url,
      pathname,
      readJsonBody,
      getAuthenticatedStaff,
      getAuthenticatedCustomer,
      requireCsrf,
      renderPageShell,
      shipmentService: shipService,
      notificationService: notifService,
    });
    if (handledPhase6) return;

    const handledPhase7 = await handlePhase7Routes({
      req,
      res,
      url,
      pathname,
      readJsonBody,
      getAuthenticatedStaff,
      getAuthenticatedCustomer,
      requireCsrf,
      adminService: admService,
    });
    if (handledPhase7) return;

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "NOT_FOUND" }));
  };

  requestHandler.dbEngine = dbEngine;
  requestHandler.checkoutService = coService;
  requestHandler.paymentService = payService;
  requestHandler.shipmentService = shipService;
  requestHandler.notificationService = notifService;
  requestHandler.adminService = admService;
  return requestHandler;
}

export function createFoundationApp(options = {}) {
  const handler = createRequestHandler(options);
  const server = createServer(handler);
  server.dbEngine = handler.dbEngine;
  server.checkoutService = handler.checkoutService;
  server.paymentService = handler.paymentService;
  server.shipmentService = handler.shipmentService;
  server.notificationService = handler.notificationService;
  server.adminService = handler.adminService;
  return server;
}

export { ROLES };
