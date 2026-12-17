import { VERIFIED_ALGERIA_WILAYAS } from "../lib/geo/algeria.mjs";
import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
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
import { applySecurityHeaders, getClientIp, isHttpsOrProdLike, safeDecodeURIComponent,
  buildContentSecurityPolicy,
} from "../lib/security/headers.mjs";
import { handleCommerceRoutes } from "./commerce-routes.mjs";
import { handleSeoRoutes } from "./seo-routes.mjs";
import { createStatelessBridge } from "./stateless-bridge.mjs";
import {
  renderStorefrontShell,
  renderHomepage,
  renderCatalogPage,
  renderProductDetailPage,
  renderSearchPage,
  renderCartPage,
  renderWishlistPage,
  renderOrderTrackingPage,
  renderCustomerAuthPage,
  renderCustomerAccountPage,
} from "./views/storefront-views.mjs";
import * as boutiqueDefaults from "../lib/catalog/boutique-defaults.mjs";
const { BOUTIQUE_RAIL_ASSETS, resolveBoutiqueRailItems } = boutiqueDefaults;

function buildVideo360Map(catalogProducts, boutiqueConfig) {
  if (typeof boutiqueDefaults.buildVideo360Lookup === "function") {
    return boutiqueDefaults.buildVideo360Lookup(catalogProducts, boutiqueConfig);
  }
  const map = {};
  const products = Array.isArray(catalogProducts) ? catalogProducts : [];
  const items = Array.isArray(boutiqueConfig?.items) ? boutiqueConfig.items : [];
  const byId = new Map(products.map((p) => [String(p?.id || ""), p]));
  const bySlug = new Map(products.map((p) => [String(p?.slug || "").trim().toLowerCase(), p]));
  for (const item of items) {
    if (!item || typeof item !== "object" || item.enabled === false) continue;
    const url = typeof item.video360Url === "string" ? item.video360Url.trim() : "";
    if (!url) continue;
    const pid = typeof item.productId === "string" ? item.productId.trim() : "";
    const slug = typeof item.slug === "string" ? item.slug.trim().toLowerCase() : "";
    const matched = (pid && byId.get(pid)) || (slug && bySlug.get(slug)) || null;
    if (pid) map[pid] = url;
    if (slug) map[slug] = url;
    if (matched?.id) map[String(matched.id)] = url;
    if (matched?.slug) map[String(matched.slug).trim().toLowerCase()] = url;
  }
  return map;
}
import { renderBoutiquePage } from "./views/boutique-view.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(__dirname, "..", "..");

const LOGO_PATH = join(
  PROJECT_ROOT,
  "public",
  "assets",
  "brand",
  "AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png",
);
const LOGO_WEBP_PATH = join(PROJECT_ROOT, "public", "assets", "brand", "afaf-logo-web.webp");
const LOGO_WEBP_BYTES = existsSync(LOGO_WEBP_PATH) ? readFileSync(LOGO_WEBP_PATH) : null;
const LOGO_MONOGRAM_PNG_PATH = join(PROJECT_ROOT, "public", "assets", "brand", "afaf-monogram-gold.png");
const LOGO_MONOGRAM_PNG_BYTES = existsSync(LOGO_MONOGRAM_PNG_PATH) ? readFileSync(LOGO_MONOGRAM_PNG_PATH) : null;
const TOKENS_CSS = readFileSync(
  join(PROJECT_ROOT, "src", "design-system", "design-tokens.css"),
  "utf8",
);
const RTL_CSS = readFileSync(join(PROJECT_ROOT, "src", "design-system", "rtl.css"), "utf8");
const COMPONENTS_CSS = readFileSync(
  join(PROJECT_ROOT, "src", "design-system", "components.css"),
  "utf8",
);
const ATELIER_V2_CSS = readFileSync(
  join(PROJECT_ROOT, "src", "design-system", "atelier-wine-v2.css"),
  "utf8",
);
const ATELIER_CLIENT_JS = readFileSync(
  join(PROJECT_ROOT, "public", "assets", "atelier-client.js"),
  "utf8",
);
const BOUTIQUE_CLIENT_JS = readFileSync(
  join(PROJECT_ROOT, "public", "assets", "boutique-client.js"),
  "utf8",
);
const THEME_INIT_PATH = join(PROJECT_ROOT, "public", "assets", "theme-init.js");
let THEME_INIT_JS = existsSync(THEME_INIT_PATH) ? readFileSync(THEME_INIT_PATH, "utf8") : "";
const LOGO_BYTES = readFileSync(LOGO_PATH);
const LOGO_SHA256 = createHash("sha256").update(LOGO_BYTES).digest("hex");

function parseCookies(cookieHeader = "") {
  const out = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = safeDecodeURIComponent(v);
  }
  return out;
}

function readJsonBody(req, maxBytes = Number(process.env.MAX_JSON_BODY_BYTES || 16384)) {
  if (req && req.body !== undefined && req.body !== null) {
    if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
      const size = Buffer.byteLength(JSON.stringify(req.body), "utf8");
      if (size > maxBytes) {
        const err = new Error("PAYLOAD_TOO_LARGE");
        err.code = "PAYLOAD_TOO_LARGE";
        err.statusCode = 413;
        return Promise.reject(err);
      }
      return Promise.resolve(req.body);
    }
    const text = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body);
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      const err = new Error("PAYLOAD_TOO_LARGE");
      err.code = "PAYLOAD_TOO_LARGE";
      err.statusCode = 413;
      return Promise.reject(err);
    }
    try {
      return Promise.resolve(text ? JSON.parse(text) : {});
    } catch {
      return Promise.reject(new Error("INVALID_JSON"));
    }
  }
  if (req && req.readableEnded) {
    return Promise.resolve({});
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let oversized = false;
    req.on("data", (chunk) => {
      if (oversized) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        oversized = true;
        chunks.length = 0;
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      if (oversized) {
        const err = new Error("PAYLOAD_TOO_LARGE");
        err.code = "PAYLOAD_TOO_LARGE";
        err.statusCode = 413;
        reject(err);
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

async function readAuthBody(req, maxBytes = Number(process.env.MAX_JSON_BODY_BYTES || 16384)) {
  const contentType = String(req.headers["content-type"] || "").toLowerCase();
  if (!contentType.includes("application/x-www-form-urlencoded")) {
    const body = await readJsonBody(req, maxBytes);
    return { body, isForm: false };
  }
  let raw = "";
  if (req && req.body !== undefined && req.body !== null) {
    if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
      return { body: req.body, isForm: true };
    }
    raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body);
    if (Buffer.byteLength(raw, "utf8") > maxBytes) {
      const err = new Error("PAYLOAD_TOO_LARGE");
      err.code = "PAYLOAD_TOO_LARGE";
      err.statusCode = 413;
      throw err;
    }
  } else if (!req.readableEnded) {
    raw = await new Promise((resolve, reject) => {
      const chunks = [];
      let totalBytes = 0;
      let oversized = false;
      req.on("data", (chunk) => {
        if (oversized) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buf.length;
        if (totalBytes > maxBytes) {
          oversized = true;
          chunks.length = 0;
          return;
        }
        chunks.push(buf);
      });
      req.on("end", () => {
        if (oversized) {
          const err = new Error("PAYLOAD_TOO_LARGE");
          err.code = "PAYLOAD_TOO_LARGE";
          err.statusCode = 413;
          reject(err);
          return;
        }
        resolve(Buffer.concat(chunks).toString("utf8"));
      });
      req.on("error", reject);
    });
  }
  const params = new URLSearchParams(raw);
  return {
    body: {
      email: params.get("email") || "",
      password: params.get("password") || "",
    },
    isForm: true,
  };
}

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Content-Security-Policy", buildContentSecurityPolicy());
}

function buildCookieString(name, value, { maxAge = null, req = null } = {}) {
  const secureFlag = isHttpsOrProdLike(req) ? "; Secure" : "";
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
  const isPgEnv = runtimeEnv === "staging" || runtimeEnv === "production" || String(process.env.VERCEL || "") === "1";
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

  const customerMap = new Map(
    (customerDirectory ?? []).map((c) => [
      c.email.toLowerCase(),
      { ...c, passwordHash: c.passwordHash ?? hashPassword(c.plainPasswordForTest) },
    ]),
  );
  const customersById = new Map(Array.from(customerMap.values()).map((c) => [c.id, c]));

  let _cachedStorefrontCopy = { ts: 0, buster: 0, data: {} };
  async function loadStorefrontCopy() {
    const now = Date.now();
    const buster = Number(globalThis.__afafCopyCacheBuster || 0);
    if (now - _cachedStorefrontCopy.ts < 20000 && _cachedStorefrontCopy.buster === buster) {
      return _cachedStorefrontCopy.data;
    }
    try {
      const res = await dbEngine.run("cms_list_admin");
      const row = (res?.pages || []).find((p) => p.slug === "storefront-copy");
      const rawBody = row && (row.body_markdown || row.bodyMarkdown || row.body_ar);
      let parsed = {};
      if (rawBody) {
        try { parsed = JSON.parse(rawBody); } catch { parsed = {}; }
      }
      _cachedStorefrontCopy = { ts: now, buster, data: parsed };
      return parsed;
    } catch {
      return _cachedStorefrontCopy.data || {};
    }
  }

  let _memoryBoutiqueConfig = null;
  let _cachedBoutiqueConfig = { ts: 0, buster: 0, data: null };
  async function loadBoutiqueConfig() {
    const now = Date.now();
    const buster = Number(globalThis.__afafBoutiqueCacheBuster || 0);
    if (
      _cachedBoutiqueConfig.data &&
      now - _cachedBoutiqueConfig.ts < 20000 &&
      _cachedBoutiqueConfig.buster === buster
    ) {
      return _cachedBoutiqueConfig.data;
    }
    try {
      const res = await dbEngine.run("cms_list_admin");
      const row = (res?.pages || []).find((p) => p.slug === "__boutique_config__");
      const rawBody = row && (row.body_markdown || row.bodyMarkdown || row.body_ar);
      if (rawBody) {
        try {
          const parsed = JSON.parse(rawBody);
          if (parsed && typeof parsed === "object") {
            const rawLighting = String(parsed.lightingPreset || "").trim().toLowerCase();
            const lightingPreset = rawLighting === "bright" || rawLighting === "evening" ? rawLighting : "warm";
            const normalized = {
              roomImage: typeof parsed.roomImage === "string" ? parsed.roomImage : "",
              lightingPreset,
              showBag: parsed.showBag !== false,
              items: Array.isArray(parsed.items) ? parsed.items : [],
              ...(parsed.updatedAt ? { updatedAt: parsed.updatedAt } : {}),
            };
            _memoryBoutiqueConfig = normalized;
            _cachedBoutiqueConfig = { ts: now, buster, data: normalized };
            return normalized;
          }
        } catch {
          // fall through to memory / default
        }
      }
    } catch {
      // DB unavailable or uninitialized in local memory mode
    }
    const fallback = _memoryBoutiqueConfig || { roomImage: "", lightingPreset: "warm", showBag: true, items: [] };
    _cachedBoutiqueConfig = { ts: now, buster, data: fallback };
    return fallback;
  }

  async function saveBoutiqueConfig(config, actorStaff = null) {
    const rawLighting = String(config?.lightingPreset || "").trim().toLowerCase();
    const lightingPreset = rawLighting === "bright" || rawLighting === "evening" ? rawLighting : "warm";
    const normalized = {
      roomImage: typeof config?.roomImage === "string" ? config.roomImage : "",
      lightingPreset,
      showBag: config?.showBag !== false,
      items: Array.isArray(config?.items) ? config.items : [],
      updatedAt: config?.updatedAt || new Date().toISOString(),
    };
    _memoryBoutiqueConfig = normalized;
    const serialized = JSON.stringify(normalized);
    try {
      if (typeof admService?.ensureInitialized === "function") {
        await admService.ensureInitialized();
      } else if (typeof dbEngine?.init === "function") {
        await dbEngine.init();
      }
      await dbEngine.run("cms_upsert_draft_tx", {
        slug: "__boutique_config__",
        locale: "ar",
        title: "Boutique Showcase Config",
        bodyMarkdown: serialized,
        seoTitle: null,
        seoDescription: null,
        requiresLegalApproval: false,
        staffId: actorStaff?.sub || actorStaff?.id || null,
      });
    } catch {
      // Retain in-memory config when PostgreSQL/SQLite persistence is disabled
    }
    const buster = Date.now();
    globalThis.__afafBoutiqueCacheBuster = buster;
    _cachedBoutiqueConfig = { ts: buster, buster, data: normalized };
    return normalized;
  }

  const statelessBridge = createStatelessBridge({
    dbEngine,
    catalogRepository,
    cartService: cService,
    wishlistService: wService,
    customerMap,
    customersById,
  });

  const admService = new AdminBackOfficeService({
    dbEngine,
    checkoutService: coService,
    onStaffPrivilegeChanged: (staffId) => {
      revokedStaffIds.add(staffId);
      statelessBridge.revokeActor({ actorType: "STAFF", actorId: staffId }).catch(() => {});
    },
    initialStaffDirectory: Array.from(staffMap.values()),
  });

  function getAuthenticatedStaff(req) {
    if (req?.__afafRevokedStaff) return null;
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies.afaf_session;
    if (!token) return null;
    const payload = verifySessionToken(token, sessionSecret);
    if (!payload || payload.actorType !== "STAFF" || revokedSessionIds.has(payload.sid) || revokedStaffIds.has(payload.sub)) return null;
    return payload;
  }

  function getAuthenticatedCustomer(req) {
    if (req?.__afafRevokedCustomer) return null;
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
    const isProdLike = isHttpsOrProdLike(req);
    applySecurityHeaders(res, { isProdLike, correlationId, req });
    const reqOrigin = req.headers.origin;
    if (reqOrigin && process.env.CORS_ALLOWED_ORIGINS) {
      const allowedOrigins = process.env.CORS_ALLOWED_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean);
      if (allowedOrigins.includes(reqOrigin)) {
        res.setHeader("Access-Control-Allow-Origin", reqOrigin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Vary", "Origin");
      }
    }
    const url = new URL(req.url ?? "/", "http://localhost");
    const pathname = url.pathname;
    const cookies = parseCookies(req.headers.cookie);

    // 1. Static approved immutable logo & Atelier Wine design system CSS
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/assets/brand/afaf-logo-web.webp" && LOGO_WEBP_BYTES) {
      res.writeHead(200, {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      });
      res.end(req.method === "HEAD" ? "" : LOGO_WEBP_BYTES);
      return;
    }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png") {
      res.writeHead(200, {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
      });
      res.end(req.method === "HEAD" ? "" : LOGO_BYTES);
      return;
    }
    if (req.method === "GET" && pathname === "/assets/design-tokens.css") {
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" });
      res.end(TOKENS_CSS);
      return;
    }
    if (req.method === "GET" && pathname === "/assets/rtl.css") {
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" });
      res.end(RTL_CSS);
      return;
    }
    if (req.method === "GET" && pathname === "/assets/components.css") {
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" });
      res.end(COMPONENTS_CSS);
      return;
    }
    if (req.method === "GET" && pathname === "/assets/atelier-wine-v2.css") {
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" });
      res.end(ATELIER_V2_CSS);
      return;
    }
    if (req.method === "GET" && pathname === "/assets/atelier-client.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" });
      res.end(ATELIER_CLIENT_JS);
      return;
    }
    if (req.method === "GET" && pathname === "/assets/boutique-client.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" });
      res.end(BOUTIQUE_CLIENT_JS);
      return;
    }
    if ((req.method === "GET" || req.method === "HEAD") && pathname === "/assets/theme-init.js") {
      if (!THEME_INIT_JS && existsSync(THEME_INIT_PATH)) {
        THEME_INIT_JS = readFileSync(THEME_INIT_PATH, "utf8");
      }
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" });
      res.end(req.method === "HEAD" ? "" : THEME_INIT_JS);
      return;
    }
    if ((req.method === "GET" || req.method === "HEAD") && pathname.startsWith("/assets/boutique/")) {
      const STUDIO_ALLOWLIST = Array.isArray(BOUTIQUE_RAIL_ASSETS.studioAllowlist)
        ? BOUTIQUE_RAIL_ASSETS.studioAllowlist
        : [
            "black-hanger.webp",
            "black-front.webp",
            "black-right.webp",
            "black-back.webp",
            "black-left.webp",
            "navy-hanger.webp",
            "navy-front.webp",
            "navy-right.webp",
            "navy-back.webp",
            "navy-left.webp",
          ];
      const VIDEO_ALLOWLIST = Array.isArray(BOUTIQUE_RAIL_ASSETS.videoAllowlist)
        ? BOUTIQUE_RAIL_ASSETS.videoAllowlist
        : ["black-abaya-360.mp4", "black-abaya-360-poster.webp"];
      if (pathname.startsWith("/assets/boutique/videos/")) {
        const videoFileName = pathname.slice("/assets/boutique/videos/".length);
        if (
          !videoFileName.includes("/") &&
          !videoFileName.includes("\\") &&
          !videoFileName.includes("..") &&
          VIDEO_ALLOWLIST.includes(videoFileName)
        ) {
          const assetPath = join(PROJECT_ROOT, "public", "assets", "boutique", "videos", videoFileName);
          if (existsSync(assetPath)) {
            if (videoFileName.endsWith(".mp4")) {
              const buf = readFileSync(assetPath);
              const total = buf.length;
              const rangeHeader = String(req.headers.range || "").trim();
              if (rangeHeader) {
                const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader);
                if (!match || (match[1] === "" && match[2] === "")) {
                  res.writeHead(416, {
                    "Content-Range": `bytes */${total}`,
                    "Accept-Ranges": "bytes",
                  });
                  res.end();
                  return;
                }
                let start;
                let end;
                if (match[1] === "") {
                  const suffixLen = Number.parseInt(match[2], 10);
                  if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
                    res.writeHead(416, {
                      "Content-Range": `bytes */${total}`,
                      "Accept-Ranges": "bytes",
                    });
                    res.end();
                    return;
                  }
                  start = Math.max(0, total - suffixLen);
                  end = total - 1;
                } else {
                  start = Number.parseInt(match[1], 10);
                  end = match[2] === "" ? total - 1 : Math.min(total - 1, Number.parseInt(match[2], 10));
                }
                if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
                  res.writeHead(416, {
                    "Content-Range": `bytes */${total}`,
                    "Accept-Ranges": "bytes",
                  });
                  res.end();
                  return;
                }
                const chunk = buf.subarray(start, end + 1);
                res.writeHead(206, {
                  "Content-Type": "video/mp4",
                  "Content-Range": `bytes ${start}-${end}/${total}`,
                  "Accept-Ranges": "bytes",
                  "Content-Length": String(chunk.length),
                  "Cache-Control": "public, max-age=86400, immutable",
                });
                res.end(req.method === "HEAD" ? "" : chunk);
                return;
              }
              res.writeHead(200, {
                "Content-Type": "video/mp4",
                "Accept-Ranges": "bytes",
                "Content-Length": String(total),
                "Cache-Control": "public, max-age=86400, immutable",
              });
              res.end(req.method === "HEAD" ? "" : buf);
              return;
            }
            if (videoFileName.endsWith(".webp")) {
              const buf = readFileSync(assetPath);
              res.writeHead(200, {
                "Content-Type": "image/webp",
                "Content-Length": String(buf.length),
                "Cache-Control": "public, max-age=86400, immutable",
              });
              res.end(req.method === "HEAD" ? "" : buf);
              return;
            }
          }
        }
      } else if (pathname.startsWith("/assets/boutique/studio/")) {
        const studioFileName = pathname.slice("/assets/boutique/studio/".length);
        if (
          !studioFileName.includes("/") &&
          !studioFileName.includes("\\") &&
          !studioFileName.includes("..") &&
          STUDIO_ALLOWLIST.includes(studioFileName)
        ) {
          const assetPath = join(PROJECT_ROOT, "public", "assets", "boutique", "studio", studioFileName);
          if (existsSync(assetPath)) {
            res.writeHead(200, { "Content-Type": "image/webp", "Cache-Control": "public, max-age=86400, immutable" });
            res.end(req.method === "HEAD" ? "" : readFileSync(assetPath));
            return;
          }
        }
      } else {
        const fileName = pathname.slice("/assets/boutique/".length);
        if (
          !fileName.includes("/") &&
          !fileName.includes("\\") &&
          !fileName.includes("..") &&
          BOUTIQUE_RAIL_ASSETS.allowlist.includes(fileName)
        ) {
          const assetPath = join(PROJECT_ROOT, "public", "assets", "boutique", fileName);
          if (existsSync(assetPath)) {
            res.writeHead(200, { "Content-Type": "image/webp", "Cache-Control": "public, max-age=86400, immutable" });
            res.end(req.method === "HEAD" ? "" : readFileSync(assetPath));
            return;
          }
        }
      }
    }
    if ((req.method === "GET" || req.method === "HEAD") && pathname.startsWith("/assets/vendor/")) {
      const VENDOR_ALLOWLIST = Object.freeze({
        "photoswipe.css": "text/css; charset=utf-8",
        "photoswipe.esm.min.js": "application/javascript; charset=utf-8",
        "photoswipe-lightbox.esm.min.js": "application/javascript; charset=utf-8",
        "embla-carousel.umd.js": "application/javascript; charset=utf-8",
        "lenis.min.js": "application/javascript; charset=utf-8",
        "lenis.css": "text/css; charset=utf-8",
        "model-viewer.min.js": "application/javascript; charset=utf-8",
      });
      const fileName = pathname.slice("/assets/vendor/".length);
      if (Object.hasOwn(VENDOR_ALLOWLIST, fileName)) {
        const contentType = VENDOR_ALLOWLIST[fileName];
        const assetPath = join(PROJECT_ROOT, "public", "assets", "vendor", fileName);
        res.writeHead(200, { "Content-Type": contentType, "Cache-Control": "public, max-age=86400, immutable" });
        res.end(req.method === "HEAD" ? "" : readFileSync(assetPath));
        return;
      }
    }

    // 1.4 Stateless PostgreSQL hydration & distributed session revocation pre-check
    if (statelessBridge.enabled && pathname !== "/api/health" && pathname !== "/api/ready") {
      await statelessBridge.hydrateCatalogIfStale();
      const rawStaff = getAuthenticatedStaff(req);
      if (rawStaff && (await statelessBridge.isSessionRevoked(rawStaff))) {
        req.__afafRevokedStaff = true;
      }
      const rawCustomer = getAuthenticatedCustomer(req);
      if (rawCustomer && (await statelessBridge.isSessionRevoked(rawCustomer))) {
        req.__afafRevokedCustomer = true;
      }
    }

    // 1.45 Public Read-Only Direct Media Serving (GET /api/media/:mediaId)
    const directMediaMatch = pathname.match(/^\/api\/media\/([a-zA-Z0-9-]{8,64})$/);
    if ((req.method === "GET" || req.method === "HEAD") && directMediaMatch) {
      const mediaId = directMediaMatch[1];
      let mediaItem = null;
      for (const prod of catalogRepository.listAll()) {
        const hit = (prod.media || []).find((m) => m.id === mediaId);
        if (hit) {
          mediaItem = hit;
          break;
        }
      }
      if (!mediaItem || !mediaItem.imageDataUrl) {
        mediaItem = await statelessBridge.getMediaById(mediaId);
      }
      const dataUrl = typeof mediaItem?.imageDataUrl === "string" ? mediaItem.imageDataUrl : "";
      const parsed = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
      if (!parsed) {
        res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
        res.end(req.method === "HEAD" ? "" : JSON.stringify({ error: "MEDIA_NOT_FOUND" }));
        return;
      }
      const contentType = parsed[1].toLowerCase();
      const binary = Buffer.from(parsed[2], "base64");
      res.writeHead(200, {
        "Content-Type": contentType,
        "Content-Length": String(binary.length),
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(req.method === "HEAD" ? "" : binary);
      return;
    }

    // 1.5 Technical SEO endpoints (/robots.txt, /sitemap.xml)
    if (
      handleSeoRoutes({
        req,
        res,
        pathname,
        catalogRepository,
        baseUrl: process.env.APP_BASE_URL || "",
      })
    ) {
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
            cibLive: false,
            edahabiaLive: false,
            paymentMode: "cod_only",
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
      const rate = await statelessBridge.consumeRateLimit({
        scope: "catalog-search",
        clientIp: getClientIp(req),
        maxRequests: 60,
        windowMs: 60000,
        fallbackLimiter: searchLimiter,
      });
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
      const rate = await statelessBridge.consumeRateLimit({
        scope: "customer-login",
        clientIp: getClientIp(req),
        maxRequests: 10,
        windowMs: 60000,
        fallbackLimiter: loginLimiter,
      });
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
        const customer = await statelessBridge.findCustomerByEmail(email);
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

        await statelessBridge.hydrateCart({ customerId: customer.id, guestToken: cookies.afaf_guest_cart || null });
        await statelessBridge.hydrateWishlist({ customerId: customer.id, guestToken: cookies.afaf_guest_wishlist || null });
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
        await statelessBridge.persistCart({ customerId: customer.id, guestToken: cookies.afaf_guest_cart || null });
        await statelessBridge.persistWishlist({ customerId: customer.id, guestToken: cookies.afaf_guest_wishlist || null });

        const setCookies = [buildCookieString("afaf_customer_session", token, { req })];
        if (cookies.afaf_guest_cart) {
          setCookies.push(buildCookieString("afaf_guest_cart", "", { maxAge: 0, req }));
        }
        if (cookies.afaf_guest_wishlist) {
          setCookies.push(buildCookieString("afaf_guest_wishlist", "", { maxAge: 0, req }));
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
      if (customer?.sid) {
        revokedSessionIds.add(customer.sid);
        await statelessBridge.revokeSession({ sessionId: customer.sid, actorType: "CUSTOMER", actorId: customer.sub });
      }
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Set-Cookie": buildCookieString("afaf_customer_session", "", { maxAge: 0, req }),
      });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    // 5. Phase 3 Shopping Cart APIs (Guest + Authenticated Customer; Ownership Enforced)
    if (req.method === "GET" && pathname === "/api/cart") {
      const customer = getAuthenticatedCustomer(req);
      const locale = resolveLocale(url.searchParams.get("locale"));
      await statelessBridge.hydrateCart({
        customerId: customer ? customer.sub : null,
        guestToken: customer ? null : cookies.afaf_guest_cart || null,
      });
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
        await statelessBridge.hydrateCart({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_cart || null,
        });
        const cart = cService.addItem({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_cart || null,
          variantId: body.variantId,
          quantity: body.quantity ?? 1,
          locale,
        });
        await statelessBridge.persistCart({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cart.guestToken || cookies.afaf_guest_cart || null,
        });
        const headers = { "Content-Type": "application/json; charset=utf-8" };
        if (!customer && cart.guestToken) {
          headers["Set-Cookie"] = buildCookieString("afaf_guest_cart", cart.guestToken, { req });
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
        await statelessBridge.hydrateCart({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_cart || null,
        });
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
        await statelessBridge.persistCart({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_cart || null,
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
      await statelessBridge.hydrateCart({
        customerId: customer.sub,
        guestToken: cookies.afaf_guest_cart || null,
      });
      const report = cService.mergeGuestCartIntoCustomer({
        guestToken: cookies.afaf_guest_cart || null,
        customerId: customer.sub,
        locale,
      });
      await statelessBridge.persistCart({
        customerId: customer.sub,
        guestToken: cookies.afaf_guest_cart || null,
      });
      const headers = { "Content-Type": "application/json; charset=utf-8" };
      if (cookies.afaf_guest_cart) {
        headers["Set-Cookie"] = buildCookieString("afaf_guest_cart", "", { maxAge: 0, req });
      }
      res.writeHead(200, headers);
      res.end(JSON.stringify(report));
      return;
    }

    // 6. Phase 3 Wishlist APIs (Guest + Authenticated Customer; Deduplicated & Ownership Enforced)
    if (req.method === "GET" && pathname === "/api/wishlist") {
      const customer = getAuthenticatedCustomer(req);
      const locale = resolveLocale(url.searchParams.get("locale"));
      await statelessBridge.hydrateWishlist({
        customerId: customer ? customer.sub : null,
        guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
      });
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
        await statelessBridge.hydrateWishlist({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
        });
        const result = wService.addItem({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
          productId: body.productId,
          variantId: body.variantId ?? null,
          locale,
        });
        await statelessBridge.persistWishlist({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : result.wishlist.guestToken || cookies.afaf_guest_wishlist || null,
        });
        const headers = { "Content-Type": "application/json; charset=utf-8" };
        if (!customer && result.wishlist.guestToken) {
          headers["Set-Cookie"] = buildCookieString("afaf_guest_wishlist", result.wishlist.guestToken, { req });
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
      await statelessBridge.hydrateWishlist({
        customerId: customer ? customer.sub : null,
        guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
      });
      const wl = wService.removeItem({
        customerId: customer ? customer.sub : null,
        guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
        productId,
        variantId: url.searchParams.get("variantId") || null,
        locale,
      });
      await statelessBridge.persistWishlist({
        customerId: customer ? customer.sub : null,
        guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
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
      await statelessBridge.hydrateWishlist({
        customerId: customer.sub,
        guestToken: cookies.afaf_guest_wishlist || null,
      });
      const report = wService.mergeGuestWishlistIntoCustomer({
        guestToken: cookies.afaf_guest_wishlist || null,
        customerId: customer.sub,
        locale,
      });
      await statelessBridge.persistWishlist({
        customerId: customer.sub,
        guestToken: cookies.afaf_guest_wishlist || null,
      });
      const headers = { "Content-Type": "application/json; charset=utf-8" };
      if (cookies.afaf_guest_wishlist) {
        headers["Set-Cookie"] = buildCookieString("afaf_guest_wishlist", "", { maxAge: 0, req });
      }
      res.writeHead(200, headers);
      res.end(JSON.stringify(report));
      return;
    }

    // 7. Staff Auth: Login, Me, Logout (with CSRF enforcement)
    if (req.method === "POST" && pathname === "/api/auth/login") {
      const rate = await statelessBridge.consumeRateLimit({
        scope: "staff-login",
        clientIp: getClientIp(req),
        maxRequests: 10,
        windowMs: 60000,
        fallbackLimiter: loginLimiter,
      });
      if (!rate.allowed) {
        res.writeHead(429, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "RATE_LIMITED" }));
        return;
      }
      try {
        const { body, isForm } = await readAuthBody(req);
        const acceptHeader = String(req.headers.accept || "").toLowerCase();
        const wantsHtmlRedirect = isForm && acceptHeader.includes("text/html") && !acceptHeader.includes("application/json");
        const email = String(body.email ?? "").trim().toLowerCase();
        const password = String(body.password ?? "");
        const dbStaff = await admService.findStaffByEmail(email);
        const staff = dbStaff || staffMap.get(email);
        if (!staff || !staff.isActive || !verifyPassword(password, staff.passwordHash)) {
          if (wantsHtmlRedirect) {
            res.writeHead(303, { Location: "/admin/login?error=invalid" });
            res.end();
            return;
          }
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
        if (wantsHtmlRedirect) {
          res.writeHead(303, {
            Location: "/admin/dashboard",
            "Set-Cookie": buildCookieString("afaf_session", token, { req }),
          });
          res.end();
          return;
        }
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Set-Cookie": buildCookieString("afaf_session", token, { req }),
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
      if (actor?.sid) {
        revokedSessionIds.add(actor.sid);
        await statelessBridge.revokeSession({ sessionId: actor.sid, actorType: "STAFF", actorId: actor.sub });
      }
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Set-Cookie": buildCookieString("afaf_session", "", { maxAge: 0, req }),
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
        const cleanModelName = typeof body?.modelName === "string" ? body.modelName.trim().slice(0, 80) : "";
        if (
          Array.isArray(body?.colors) &&
          body.colors.length > 0 &&
          (!Array.isArray(body?.variants) || body.variants.length === 0)
        ) {
          const isAbaya = body.categorySlug === "abayas";
          const rawSizes =
            Array.isArray(body.sizes) && body.sizes.length > 0
              ? body.sizes.map((s) => Number(s)).filter((n) => ABAYA_SIZES.includes(n))
              : [42, 44, 46, 48, 50, 52];
          const targetSizes = isAbaya ? (rawSizes.length > 0 ? rawSizes : [42, 44, 46, 48, 50, 52]) : [null];
          const skuPrefix =
            String(body.skuPrefix || body.sku || body.slug || "AFAF")
              .toUpperCase()
              .replace(/[^A-Z0-9-]+/g, "-")
              .replace(/^-+|-+$/g, "")
              .slice(0, 24) || "AFAF";
          const defaultStock = Number.isFinite(Number(body.initialStock ?? body.onHand ?? body.stock))
            ? Math.max(0, Math.trunc(Number(body.initialStock ?? body.onHand ?? body.stock)))
            : 10;
          const generatedVariants = [];
          const usedSkus = new Set();
          body.colors.forEach((rawColor, cIdx) => {
            if (!rawColor || typeof rawColor !== "object") return;
            const colorCode =
              String(rawColor.code || `color-${cIdx + 1}`)
                .trim()
                .toLowerCase()
                .slice(0, 32) || `color-${cIdx + 1}`;
            const colorSkuPart = colorCode.toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 10) || `C${cIdx + 1}`;
            const rawHex = typeof rawColor.hex === "string" ? rawColor.hex.trim() : "";
            const colorHex = /^#[0-9a-fA-F]{3,8}$/.test(rawHex) ? rawHex : null;
            const colorNameAr = String(rawColor.nameAr || colorCode).trim().slice(0, 64);
            const colorNameFr = String(rawColor.nameFr || colorNameAr || colorCode).trim().slice(0, 64);
            const colorStock = Number.isFinite(Number(rawColor.onHand ?? rawColor.stock))
              ? Math.max(0, Math.trunc(Number(rawColor.onHand ?? rawColor.stock)))
              : defaultStock;
            for (const sz of targetSizes) {
              const sizePart = sz !== null ? String(sz) : "STD";
              let sku = `${skuPrefix}-${colorSkuPart}-${sizePart}`;
              if (usedSkus.has(sku)) {
                sku = `${skuPrefix}-${colorSkuPart}${cIdx + 1}-${sizePart}`;
              }
              usedSkus.add(sku);
              generatedVariants.push({
                sku,
                color: colorCode,
                size: sz !== null ? String(sz) : null,
                colorCode,
                colorHex,
                colorNameAr,
                colorNameFr,
                abayaSize: sz,
                onHand: colorStock,
                reserved: 0,
                isActive: true,
                attributes: {
                  colorHex,
                  colorNameAr,
                  colorNameFr,
                  ...(cleanModelName ? { modelName: cleanModelName } : {}),
                },
              });
            }
          });
          if (generatedVariants.length > 0) {
            body.variants = generatedVariants;
          }
        }
        if (cleanModelName && Array.isArray(body?.variants)) {
          body.variants = body.variants.map((v) => ({
            ...v,
            attributes: { ...(v?.attributes && typeof v.attributes === "object" ? v.attributes : {}), modelName: cleanModelName },
          }));
        }
        const created = catalogRepository.createProduct(body, { actorStaffId: actor.sub });
        if (statelessBridge.enabled) {
          await statelessBridge.syncProduct(created);
        } else if (dbEngine && typeof dbEngine.run === "function") {
          if (typeof dbEngine.init === "function") {
            await dbEngine.init();
          }
          await dbEngine.run("sync_catalog_item", { product: created });
        }
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, id: created.id, slug: created.slug, modelName: created.modelName || "", product: created }));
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
        if (statelessBridge.enabled) {
          const upperSku = sku.toUpperCase();
          const affectedProduct = catalogRepository
            .listAll()
            .find((p) => (p.variants || []).some((v) => String(v.sku || "").toUpperCase() === upperSku));
          if (affectedProduct) {
            await statelessBridge.syncProduct(affectedProduct);
          }
        }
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
        if (statelessBridge.enabled && result?.sku) {
          const upperSku = String(result.sku).toUpperCase();
          const affectedProduct = catalogRepository
            .listAll()
            .find((p) => (p.variants || []).some((v) => String(v.sku || "").toUpperCase() === upperSku));
          if (affectedProduct) {
            await statelessBridge.syncProduct(affectedProduct);
          }
        }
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
      const customer = getAuthenticatedCustomer(req);
      const pageCsrf = createCsrfToken(customer ? customer.sid : "public", csrfSecret);
      const detail = catalogRepository.getPublicProductDetail(productPageMatch[2], loc, {
        sizeAssistantFeatureFlag: process.env.FEATURE_SIZE_ASSISTANT_AUTO === "true",
        workshopChartApproved: false,
      });
      if (!detail) {
        res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          renderStorefrontShell({
            locale: loc,
            activeNav: "",
            titleSuffix: "404",
            csrfToken: pageCsrf,
            customer,
            bodyHtml: `<section class="afa-container" style="padding-block:48px"><div class="afa-surface afa-surface-pad"><h1>404</h1><p>${escapeHtml(t.notices.noCatalogYet)}</p></div></section>`,
          }),
        );
        return;
      }
      const rawProduct = catalogRepository.listAll().find((p) => p.slug === detail.slug) || detail;
      const stockByVariant = {};
      for (const v of detail.variants || []) {
        stockByVariant[v.id] = { inStock: v.inStock, available: v.availableQuantity };
      }
      const mergedMedia =
        Array.isArray(detail.media) && detail.media.length > 0
          ? detail.media
          : Array.isArray(rawProduct.media)
            ? rawProduct.media
            : [];
      const copyOverrides = await loadStorefrontCopy();
      const boutiqueConfig = await loadBoutiqueConfig();
      const video360Map = buildVideo360Map(catalogRepository.listAll(), boutiqueConfig);
      const matchingHijabs =
        detail.categorySlug === "abayas"
          ? catalogRepository.query({ category: "hijabs" }).items.slice(0, 4)
          : [];
      const bodyHtml = renderProductDetailPage({
        locale: loc,
        product: { ...rawProduct, ...detail, media: mergedMedia },
        variants: detail.variants || [],
        stockByVariant,
        reviewsSummary: null,
        sizeAssistantStatus: detail.sizeAssistant,
        wilayas: VERIFIED_ALGERIA_WILAYAS,
        matchingHijabs,
        copyOverrides,
        video360Map,
      });
      const isAnonPdp = !customer && !cookies.afaf_guest_cart && !cookies.afaf_guest_wishlist && !cookies.afaf_staff_session;
      res.writeHead(
        200,
        isAnonPdp
          ? {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
              Vary: "Accept-Encoding, Cookie",
            }
          : { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
      );
      res.end(
        renderStorefrontShell({
          locale: loc,
          activeNav: detail.categorySlug,
          titleSuffix: detail.name,
          metaDescription: detail.shortDescription || detail.description || "",
          canonicalPath: `/products/${detail.slug}`,
          ogType: "product",
          ogImage: mergedMedia[0]?.url || mergedMedia[0]?.storageKey || "",
          csrfToken: pageCsrf,
          customer,
          copyOverrides,
          whatsappProductTitle: detail.name,
          bodyHtml,
        }),
      );
      return;
    }

    const sectionMatch = pathname.match(
      /^\/(ar|fr)(?:\/(boutique|abayas|hijabs|search|cart|wishlist|track|tracking|account|account\/(?:login|register|forgot-password|orders|addresses)|story|contact|faq|legal|policies\/(?:terms|privacy|delivery|returns)))?\/?$/,
    );
    if (req.method === "GET" && sectionMatch) {
      const loc = sectionMatch[1];
      const section = sectionMatch[2] || "home";
      const t = getDictionary(loc);
      const customer = getAuthenticatedCustomer(req);
      const pageCsrf = createCsrfToken(customer ? customer.sid : "public", csrfSecret);
      if (statelessBridge.enabled) {
        await statelessBridge.hydrateCart({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_cart || null,
        });
        if (section === "wishlist") {
          await statelessBridge.hydrateWishlist({
            customerId: customer ? customer.sub : null,
            guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
          });
        }
      }
      const cartViewForBadge = cService.getCartView({
        customerId: customer ? customer.sub : null,
        guestToken: customer ? null : cookies.afaf_guest_cart || null,
        locale: loc,
      });
      const cartCount = (cartViewForBadge.items || []).reduce((acc, i) => acc + Number(i.quantity || 0), 0);

      if (section === "boutique") {
        const boutiqueConfig = await loadBoutiqueConfig();
        const railItems = resolveBoutiqueRailItems(catalogRepository.listAll(), loc, boutiqueConfig);
        const isAnonBoutique =
          !customer &&
          !cookies.afaf_guest_cart &&
          !cookies.afaf_guest_wishlist &&
          !cookies.afaf_staff_session;
        res.writeHead(
          200,
          isAnonBoutique
            ? {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
                Vary: "Accept-Encoding, Cookie",
              }
            : { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
        );
        res.end(
          renderBoutiquePage({
            locale: loc,
            railItems,
            roomImage: boutiqueConfig?.roomImage || undefined,
            lightingPreset: boutiqueConfig?.lightingPreset || "warm",
            showBag: boutiqueConfig?.showBag !== false,
            csrfToken: pageCsrf,
            cartCount,
            wilayas: VERIFIED_ALGERIA_WILAYAS,
          }),
        );
        return;
      }

      const copyOverrides = await loadStorefrontCopy();
      let bodyHtml = "";
      if (section === "cart") {
        bodyHtml = renderCartPage({ locale: loc, cart: cartViewForBadge });
      } else if (section === "wishlist") {
        const wlView = wService.getWishlistView({
          customerId: customer ? customer.sub : null,
          guestToken: customer ? null : cookies.afaf_guest_wishlist || null,
          locale: loc,
        });
        bodyHtml = renderWishlistPage({ locale: loc, wishlist: wlView });
      } else if (section === "abayas" || section === "hijabs") {
        const activeModel = String(url.searchParams.get("model") || "").trim();
        const filters = {
          color: url.searchParams.get("color") || null,
          size: url.searchParams.get("size") || null,
          model: activeModel || null,
          inStockOnly: url.searchParams.get("inStock") === "true",
          sort: url.searchParams.get("sort") || "relevance",
        };
        const allCatResult = catalogRepository.query({ category: section });
        const result = catalogRepository.query({
          category: section,
          color: filters.color,
          size: filters.size,
          inStockOnly: filters.inStockOnly,
          sort: filters.sort,
        });
        const filteredItems = activeModel
          ? result.items.filter((item) => {
              const prod = catalogRepository.products.get(item.id);
              const mName = String(prod?.modelName || item.modelName || "").trim();
              return mName.toLowerCase() === activeModel.toLowerCase();
            })
          : result.items;
        const enrichedAll = allCatResult.items.map((item) => {
          const prod = catalogRepository.products.get(item.id);
          return { ...item, modelName: prod?.modelName || "", variants: prod?.variants || [] };
        });
        const enrichedItems = filteredItems.map((item) => {
          const prod = catalogRepository.products.get(item.id);
          return { ...item, modelName: prod?.modelName || "", variants: prod?.variants || [] };
        });
        const boutiqueConfig = await loadBoutiqueConfig();
        const video360Map = buildVideo360Map(catalogRepository.listAll(), boutiqueConfig);
        bodyHtml = renderCatalogPage({
          locale: loc,
          categorySlug: section,
          products: enrichedItems,
          allCategoryProducts: enrichedAll,
          activeModel,
          filters,
          video360Map,
        });
      } else if (section === "search") {
        const q = url.searchParams.get("q") || "";
        const result = catalogRepository.query({ query: q });
        const boutiqueConfig = await loadBoutiqueConfig();
        const video360Map = buildVideo360Map(catalogRepository.listAll(), boutiqueConfig);
        bodyHtml = renderSearchPage({ locale: loc, query: q, results: result.items, video360Map });
      } else if (section === "track" || section === "tracking") {
        const queryRef = url.searchParams.get("ref") || "";
        bodyHtml = renderOrderTrackingPage({ locale: loc, trackingData: null, queryRef });
      } else if (section === "account/login" || section === "account/register" || section === "account/forgot-password") {
        const mode = section.split("/")[1];
        bodyHtml = renderCustomerAuthPage({ locale: loc, mode });
      } else if (section === "account" || section === "account/orders" || section === "account/addresses") {
        const activeTab = section === "account/orders" ? "orders" : section === "account/addresses" ? "addresses" : "profile";
        bodyHtml = renderCustomerAccountPage({ locale: loc, customer, orders: [], addresses: [], activeTab });
      } else if (section === "home") {
        const featured = catalogRepository.query({}).items.slice(0, 8);
        const boutiqueConfig = await loadBoutiqueConfig();
        const railItems = resolveBoutiqueRailItems(catalogRepository.listAll(), loc, boutiqueConfig);
        const video360Map = buildVideo360Map(catalogRepository.listAll(), boutiqueConfig);
        bodyHtml = renderHomepage({
          locale: loc,
          products: featured,
          copyOverrides,
          railItems,
          roomImage: boutiqueConfig?.roomImage || undefined,
          lightingPreset: boutiqueConfig?.lightingPreset || "warm",
          showBag: boutiqueConfig?.showBag !== false,
          video360Map,
        });
      } else {
        bodyHtml = `
          <section class="afa-container" style="padding-block:48px">
            <div class="afa-surface afa-surface-pad">
              <span class="afa-eyebrow">CMS · PENDING LEGAL / OWNER APPROVAL</span>
              <h2 class="afa-heading">${escapeHtml(section)}</h2>
              <p class="afa-muted">${escapeHtml(t.footer.pendingLegal)}</p>
            </div>
          </section>`;
      }

      const sectionTitleMap = {
        home: "",
        abayas: t.nav.abayas,
        hijabs: t.nav.hijabs,
        search: t.nav.search,
        cart: t.cart.title,
        wishlist: t.wishlist.title,
        track: t.tracking.title,
        tracking: t.tracking.title,
        story: t.nav.story,
        contact: t.nav.contact,
        faq: t.footer.faq,
        legal: t.footer.legalNotice,
        "policies/terms": t.footer.cgv,
        "policies/privacy": t.footer.privacy,
        "policies/delivery": t.footer.delivery,
        "policies/returns": t.footer.returns,
        account: t.nav.account,
        "account/login": loc === "ar" ? "تسجيل الدخول" : "Connexion",
        "account/register": loc === "ar" ? "إنشاء حساب" : "Créer un compte",
        "account/forgot-password": loc === "ar" ? "استعادة كلمة المرور" : "Mot de passe oublié",
        "account/orders": loc === "ar" ? "طلباتي" : "Mes commandes",
        "account/addresses": loc === "ar" ? "عناويني" : "Mes adresses",
      };
      const canonicalSectionPath =
        section === "home"
          ? ""
          : section === "track" || section === "tracking"
            ? "/tracking"
            : `/${section}`;

      const CACHEABLE_SECTIONS = new Set([
        "home", "abayas", "hijabs", "story", "contact", "faq", "legal",
        "policies/terms", "policies/privacy", "policies/delivery", "policies/returns",
      ]);
      const isAnonPublicSection =
        CACHEABLE_SECTIONS.has(section) &&
        !customer &&
        !cookies.afaf_guest_cart &&
        !cookies.afaf_guest_wishlist &&
        !cookies.afaf_staff_session;
      res.writeHead(
        200,
        isAnonPublicSection
          ? {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
              Vary: "Accept-Encoding, Cookie",
            }
          : { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
      );
      res.end(
        renderStorefrontShell({
          locale: loc,
          activeNav: section === "track" ? "tracking" : section.split("/")[0],
          titleSuffix: sectionTitleMap[section] ?? "",
          canonicalPath: canonicalSectionPath,
          csrfToken: pageCsrf,
          customer,
          cartCount,
          copyOverrides,
          bodyHtml,
        }),
      );
      return;
    }

    const handledCommerce = await handleCommerceRoutes({
      req,
      res,
      pathname,
      url,
      readJsonBody,
      requireCsrf: (r, actor) => {
        const provided = String(r.headers["x-csrf-token"] || "");
        if (actor && actor.sid) return verifyCsrfToken(provided, actor.sid, csrfSecret);
        return verifyCsrfToken(provided, "public", csrfSecret);
      },
      requireStaff: (perm) => {
        const actor = getAuthenticatedStaff(req);
        if (!actor) return null;
        if (perm && !hasPermission(actor, perm)) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "FORBIDDEN" }));
          return null;
        }
        return actor;
      },
      requireCustomer: () => getAuthenticatedCustomer(req),
      catalog: catalogRepository,
      dbEngine,
      customersByEmail: customerMap,
      customersById,
      authLimiter: loginLimiter,
      sessionSecret,
      setCookie: (r, name, value, opts = {}) => {
        const cookieStr = buildCookieString(name, value, { ...opts, req });
        const existing = r.getHeader("Set-Cookie");
        if (!existing) r.setHeader("Set-Cookie", [cookieStr]);
        else if (Array.isArray(existing)) r.setHeader("Set-Cookie", [...existing, cookieStr]);
        else r.setHeader("Set-Cookie", [String(existing), cookieStr]);
      },
      logger: createStructuredLogger({ service: "afaf-el-asli-commerce" }),
      statelessBridge,
    });
    if (handledCommerce) return;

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
      csrfSecret,
      renderPageShell,
      cartService: cService,
      checkoutService: coService,
      statelessBridge,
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
      catalogRepository,
      csrfSecret,
      loadBoutiqueConfig,
      saveBoutiqueConfig,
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
