import { createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { validateVariantAttributes } from "../lib/domain/state-machines.mjs";
import { normalizeAlgerianPhone } from "../lib/geo/algeria.mjs";
import { normalizeSearchText } from "../lib/i18n/index.mjs";
import { hashPassword } from "../lib/security/password.mjs";
import { hasPermission, PERMISSIONS } from "../lib/security/rbac.mjs";
import { signSessionToken } from "../lib/security/session.mjs";
import { getClientIp, isHttpsOrProdLike } from "../lib/security/headers.mjs";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SUPPORTED_LOCALES = new Set(["ar", "fr"]);
const ALLOWED_PRODUCT_STATUSES = new Set(["DRAFT", "PUBLISHED", "ARCHIVED"]);
const ALLOWED_CATEGORIES = new Set(["abayas", "hijabs"]);
const ALLOWED_MEDIA_TYPES = new Set(["IMAGE", "DETAIL_IMAGE", "VIDEO", "SEQ_360"]);
const ALLOWED_IMAGE_DATA_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BINARY_BYTES = Math.floor(2.5 * 1024 * 1024); // 2.5 MB decoded image limit
const MEDIA_UPLOAD_MAX_BODY_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB JSON body limit for base64 upload
const ORDER_REF_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,63}$/i;

const CATALOG_READ_PERMISSION = PERMISSIONS.CATALOG_READ ?? PERMISSIONS.PRODUCTS_READ;
const CATALOG_WRITE_PERMISSION = PERMISSIONS.CATALOG_WRITE ?? PERMISSIONS.PRODUCTS_WRITE;

const SCRYPT_FALLBACK_PARAMS = { N: 16384, r: 8, p: 1 };
const SCRYPT_KEY_LENGTH = 64;

function respondJson(res, sendJson, statusCode, payload) {
  if (res.writableEnded) return;
  if (typeof sendJson === "function") {
    if (sendJson.length >= 3) {
      sendJson(res, statusCode, payload);
    } else {
      sendJson(statusCode, payload);
    }
    return;
  }
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function applySessionCookie(res, setCookie, name, value, options = {}) {
  if (typeof setCookie === "function") {
    if (setCookie.length >= 3) {
      setCookie(res, name, value, options);
    } else {
      setCookie(name, value, options);
    }
    return;
  }
  const isProdLike = isHttpsOrProdLike(options.req || null);
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
  ];
  if (Number.isInteger(options.maxAge)) {
    parts.push(`Max-Age=${options.maxAge}`);
  }
  if (isProdLike || options.secure) {
    parts.push("Secure");
  }
  const existing = res.getHeader?.("Set-Cookie");
  const cookieStr = parts.join("; ");
  if (!existing) {
    res.setHeader?.("Set-Cookie", [cookieStr]);
  } else if (Array.isArray(existing)) {
    res.setHeader?.("Set-Cookie", [...existing, cookieStr]);
  } else {
    res.setHeader?.("Set-Cookie", [String(existing), cookieStr]);
  }
}

function getClientKey(req) {
  return getClientIp(req);
}

function checkRateLimit(authLimiter, req, res, sendJson) {
  if (!authLimiter || typeof authLimiter.consume !== "function") {
    return true;
  }
  const rate = authLimiter.consume(getClientKey(req));
  if (!rate.allowed) {
    if (Number.isFinite(rate.retryAfterMs) && rate.retryAfterMs > 0) {
      res.setHeader?.("Retry-After", String(Math.ceil(rate.retryAfterMs / 1000)));
    }
    respondJson(res, sendJson, 429, {
      error: "RATE_LIMITED",
      retryAfterMs: rate.retryAfterMs ?? 0,
      messageAr: "تم تجاوز عدد المحاولات المسموح به. يرجى المحاولة لاحقاً.",
      messageFr: "Trop de tentatives. Veuillez réessayer ultérieurement.",
    });
    return false;
  }
  return true;
}

async function verifyCsrfGuard(requireCsrf, req, res, sendJson, actor = null) {
  if (typeof requireCsrf !== "function") {
    respondJson(res, sendJson, 403, {
      error: "INVALID_CSRF_TOKEN",
      messageAr: "رمز الحماية CSRF غير صالح أو مفقود.",
      messageFr: "Jeton CSRF invalide ou manquant.",
    });
    return false;
  }
  try {
    const ok = actor ? await requireCsrf(req, actor) : await requireCsrf(req);
    if (!ok) {
      respondJson(res, sendJson, 403, {
        error: "INVALID_CSRF_TOKEN",
        messageAr: "رمز الحماية CSRF غير صالح أو مفقود.",
        messageFr: "Jeton CSRF invalide ou manquant.",
      });
      return false;
    }
    return true;
  } catch {
    respondJson(res, sendJson, 403, {
      error: "INVALID_CSRF_TOKEN",
      messageAr: "رمز الحماية CSRF غير صالح أو مفقود.",
      messageFr: "Jeton CSRF invalide ou manquant.",
    });
    return false;
  }
}

async function verifyStaffGuard(requireStaff, req, res, sendJson, permission) {
  if (typeof requireStaff !== "function") {
    respondJson(res, sendJson, 401, { error: "UNAUTHENTICATED" });
    return null;
  }
  try {
    let staff;
    if (requireStaff.length >= 3) {
      staff = await requireStaff(req, res, permission);
    } else if (requireStaff.length === 2) {
      staff = await requireStaff(req, permission);
    } else {
      staff = await requireStaff(permission);
    }
    if (!staff) {
      respondJson(res, sendJson, 401, { error: "UNAUTHENTICATED" });
      return null;
    }
    if (Array.isArray(staff.roles) && !hasPermission(staff, permission)) {
      respondJson(res, sendJson, 403, {
        error: "FORBIDDEN",
        permission,
      });
      return null;
    }
    return staff;
  } catch (err) {
    const statusCode = err?.statusCode === 403 ? 403 : 401;
    respondJson(res, sendJson, statusCode, {
      error: statusCode === 403 ? "FORBIDDEN" : "UNAUTHENTICATED",
      message: err?.message || (statusCode === 403 ? "Forbidden" : "Unauthenticated"),
    });
    return null;
  }
}

async function resolveOptionalCustomer(requireCustomer, req) {
  if (typeof requireCustomer !== "function") return null;
  try {
    const customer = await requireCustomer(req);
    if (!customer || typeof customer !== "object") return null;
    return customer;
  } catch {
    return null;
  }
}

async function parseBodySafe(readJsonBody, req, res, sendJson, maxBytes = undefined) {
  try {
    const body = maxBytes !== undefined ? await readJsonBody(req, maxBytes) : await readJsonBody(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      respondJson(res, sendJson, 400, {
        error: "INVALID_JSON",
        messageAr: "صيغة الطلب غير صالحة.",
        messageFr: "Format de requête JSON invalide.",
      });
      return null;
    }
    return body;
  } catch (err) {
    const statusCode = err?.statusCode === 413 || err?.code === "PAYLOAD_TOO_LARGE" ? 413 : 400;
    respondJson(res, sendJson, statusCode, {
      error: statusCode === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON",
      message: err?.message || "Invalid request body",
    });
    return null;
  }
}

function hashCustomerPassword(plainPassword) {
  // Delegate to canonical hashPassword when >= 12 chars; for 10-11 char customer
  // passwords, emit the exact scrypt format verified by verifyPassword().
  if (plainPassword.length >= 12) {
    return hashPassword(plainPassword);
  }
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(
    plainPassword,
    salt,
    SCRYPT_KEY_LENGTH,
    SCRYPT_FALLBACK_PARAMS,
  ).toString("hex");
  return `scrypt$${SCRYPT_FALLBACK_PARAMS.N}$${SCRYPT_FALLBACK_PARAMS.r}$${SCRYPT_FALLBACK_PARAMS.p}$${salt}$${derived}`;
}

function sanitizeCustomer(customer) {
  return {
    id: customer.id,
    fullName: customer.fullName,
    email: customer.email,
    phoneE164: customer.phoneE164,
    preferredLocale: customer.preferredLocale,
    isActive: customer.isActive !== false,
    createdAt: customer.createdAt,
  };
}

function validateSafeStorageKey(rawKey) {
  if (typeof rawKey !== "string") {
    return { ok: false, reason: "storageKey must be a string" };
  }
  const key = rawKey.trim();
  if (!key || key.length > 512) {
    return { ok: false, reason: "storageKey must be a non-empty string up to 512 characters" };
  }
  // Block control characters, backslashes, and dangerous URI schemes
  if (/[\x00-\x1f\x7f\\]/.test(key)) {
    return { ok: false, reason: "storageKey contains forbidden characters" };
  }
  const lower = key.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("file:")
  ) {
    return { ok: false, reason: "storageKey uses a forbidden URI scheme" };
  }
  // Block raw or URL-encoded path traversal
  let decoded = key;
  try {
    decoded = decodeURIComponent(key);
  } catch {
    return { ok: false, reason: "storageKey contains malformed URL encoding" };
  }
  if (key.includes("..") || decoded.includes("..") || decoded.includes("\\")) {
    return { ok: false, reason: "storageKey path traversal is not allowed" };
  }

  if (key.startsWith("/assets/")) {
    if (!/^\/assets\/[a-zA-Z0-9._/-]+$/.test(key) || key.includes("//")) {
      return { ok: false, reason: "Relative storageKey must be a clean path under /assets/" };
    }
    return { ok: true, value: key };
  }

  if (lower.startsWith("https://")) {
    try {
      const parsed = new URL(key);
      if (parsed.protocol !== "https:" || !parsed.hostname) {
        return { ok: false, reason: "External storageKey must be a valid https:// URL" };
      }
      if (parsed.username || parsed.password) {
        return { ok: false, reason: "External storageKey must not contain credentials" };
      }
      const segments = parsed.pathname.split("/");
      if (segments.some((s) => s === "..")) {
        return { ok: false, reason: "External storageKey path traversal is not allowed" };
      }
      return { ok: true, value: parsed.toString() };
    } catch {
      return { ok: false, reason: "External storageKey is not a valid https:// URL" };
    }
  }

  return {
    ok: false,
    reason: "storageKey must start with /assets/ or https://",
  };
}

function hasValidImageMagicBytes(mimeType, buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  if (mimeType === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === "image/webp") {
    return (
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

function validateImageDataUrl(rawDataUrl) {
  if (typeof rawDataUrl !== "string" || !rawDataUrl.trim()) {
    return { ok: false, statusCode: 400, error: "INVALID_IMAGE_DATA_URL", reason: "imageDataUrl must be a non-empty base64 data URI" };
  }
  const trimmed = rawDataUrl.trim();
  const match = trimmed.match(/^data:([a-z0-9.+\/-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    return {
      ok: false,
      statusCode: 400,
      error: "INVALID_IMAGE_DATA_URL",
      reason: "imageDataUrl must be a valid base64 data URI (image/jpeg, image/png, or image/webp)",
    };
  }
  const mimeType = match[1].toLowerCase();
  if (!ALLOWED_IMAGE_DATA_MIMES.has(mimeType)) {
    return {
      ok: false,
      statusCode: 400,
      error: "UNSUPPORTED_IMAGE_MIME_TYPE",
      reason: `Unsupported MIME type '${mimeType}'. Only image/jpeg, image/png, and image/webp are allowed.`,
    };
  }
  const cleanBase64 = match[2].replace(/\s+/g, "");
  if (!cleanBase64 || cleanBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    return {
      ok: false,
      statusCode: 400,
      error: "INVALID_IMAGE_DATA_URL",
      reason: "imageDataUrl contains malformed base64 data",
    };
  }
  const buffer = Buffer.from(cleanBase64, "base64");
  if (!buffer.length) {
    return { ok: false, statusCode: 400, error: "INVALID_IMAGE_DATA_URL", reason: "Decoded image payload is empty" };
  }
  if (buffer.length > MAX_IMAGE_BINARY_BYTES) {
    return {
      ok: false,
      statusCode: 413,
      error: "IMAGE_TOO_LARGE",
      reason: `Decoded image exceeds maximum allowed size of 2.5MB (${MAX_IMAGE_BINARY_BYTES} bytes)`,
    };
  }
  if (!hasValidImageMagicBytes(mimeType, buffer)) {
    return {
      ok: false,
      statusCode: 400,
      error: "INVALID_IMAGE_SIGNATURE",
      reason: `Decoded binary content does not match declared MIME type '${mimeType}'`,
    };
  }
  return {
    ok: true,
    mimeType,
    buffer,
    byteLength: buffer.length,
    normalizedDataUrl: `data:${mimeType};base64,${cleanBase64}`,
  };
}

function listCatalogProducts(catalog) {
  if (!catalog) return [];
  if (typeof catalog.listAll === "function") return catalog.listAll();
  if (catalog.products instanceof Map) return Array.from(catalog.products.values());
  return [];
}

function findProductById(catalog, productId) {
  if (!catalog) return null;
  if (catalog.products instanceof Map && catalog.products.has(productId)) {
    return catalog.products.get(productId);
  }
  return listCatalogProducts(catalog).find((p) => p.id === productId) || null;
}

function formatAdminProduct(p) {
  return {
    id: p.id,
    slug: p.slug,
    categorySlug: p.categorySlug,
    status: p.status,
    basePriceCentimes: p.basePriceCentimes,
    currencyCode: p.currencyCode || "DZD",
    hasVerifiedDetails: Boolean(p.hasVerifiedDetails),
    translations: p.translations,
    variants: Array.isArray(p.variants) ? p.variants : [],
    media: Array.isArray(p.media) ? p.media.map((m) => ({ ...m, url: m.url || m.storageKey })) : [],
    createdAt: p.createdAt,
  };
}

function buildTrackingVerificationError() {
  return {
    error: "TRACKING_VERIFICATION_REQUIRED",
    messageAr:
      "يتطلب تتبع الطلب التحقق عبر جلسة عميل مسجّلة أو رمز الوصول الخاص بالضيف. لا تكفي الأرقام الأربعة الأخيرة للهاتف وحدها لكشف البيانات الشخصية.",
    messageFr:
      "Le suivi de commande exige une session client authentifiée ou le jeton d'accès invité. Les 4 derniers chiffres du téléphone seuls ne déverrouillent jamais les données personnelles.",
    allowedMethods: ["AUTHENTICATED_SESSION", "GUEST_ORDER_TOKEN", "OTP_PENDING_PROVIDER"],
  };
}

/**
 * Modular Commerce APIs & Security Route Handler for AFAF EL ASLI.
 * Returns true if the request matched and was handled, false otherwise.
 */
export async function handleCommerceRoutes(ctx) {
  const {
    req,
    res,
    pathname,
    url,
    sendJson,
    readJsonBody,
    requireCsrf,
    requireStaff,
    requireCustomer,
    catalog,
    dbEngine,
    customersByEmail,
    customersById,
    authLimiter,
    sessionSecret,
    setCookie,
    logger,
    statelessBridge = null,
  } = ctx;

  // ---------------------------------------------------------------------------
  // 1. POST /api/customer/auth/register
  // ---------------------------------------------------------------------------
  if (req.method === "POST" && pathname === "/api/customer/auth/register") {
    if (!checkRateLimit(authLimiter, req, res, sendJson)) return true;
    if (!(await verifyCsrfGuard(requireCsrf, req, res, sendJson, null))) return true;

    const body = await parseBodySafe(readJsonBody, req, res, sendJson);
    if (!body) return true;

    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    if (fullName.length < 2 || fullName.length > 120) {
      respondJson(res, sendJson, 400, {
        error: "VALIDATION_ERROR",
        field: "fullName",
        messageAr: "الاسم الكامل يجب أن يتكون من حرفين على الأقل.",
        messageFr: "Le nom complet doit contenir au moins 2 caractères.",
      });
      return true;
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
      respondJson(res, sendJson, 400, {
        error: "VALIDATION_ERROR",
        field: "email",
        messageAr: "يرجى إدخال بريد إلكتروني صالح.",
        messageFr: "Veuillez saisir une adresse e-mail valide.",
      });
      return true;
    }

    let phoneE164;
    try {
      phoneE164 = normalizeAlgerianPhone(body.phone);
    } catch {
      respondJson(res, sendJson, 400, {
        error: "VALIDATION_ERROR",
        field: "phone",
        messageAr: "يرجى إدخال رقم هاتف جزائري صالح.",
        messageFr: "Veuillez saisir un numéro de téléphone algérien valide.",
      });
      return true;
    }

    const password = typeof body.password === "string" ? body.password : "";
    if (password.length < 10) {
      respondJson(res, sendJson, 400, {
        error: "VALIDATION_ERROR",
        field: "password",
        messageAr: "كلمة المرور يجب أن تحتوي على 10 أحرف على الأقل.",
        messageFr: "Le mot de passe doit contenir au moins 10 caractères.",
      });
      return true;
    }

    const preferredLocaleRaw =
      body.preferredLocale === undefined || body.preferredLocale === null || body.preferredLocale === ""
        ? "ar"
        : String(body.preferredLocale).trim().toLowerCase();
    if (!SUPPORTED_LOCALES.has(preferredLocaleRaw)) {
      respondJson(res, sendJson, 400, {
        error: "VALIDATION_ERROR",
        field: "preferredLocale",
        messageAr: "اللغة المفضلة يجب أن تكون 'ar' أو 'fr'.",
        messageFr: "La langue préférée doit être 'ar' ou 'fr'.",
      });
      return true;
    }

    const existingCustomer = statelessBridge?.enabled
      ? await statelessBridge.findCustomerByEmail(email)
      : customersByEmail?.get(email) || null;
    if (existingCustomer) {
      respondJson(res, sendJson, 409, {
        error: "EMAIL_ALREADY_REGISTERED",
        messageAr: "هذا البريد الإلكتروني مسجل مسبقاً.",
        messageFr: "Cette adresse e-mail est déjà enregistrée.",
      });
      return true;
    }

    const customerId = randomUUID();
    const passwordHash = hashCustomerPassword(password);
    const nowIso = new Date().toISOString();

    const customerRecord = {
      id: customerId,
      fullName,
      email,
      phoneE164,
      preferredLocale: preferredLocaleRaw,
      passwordHash,
      isActive: true,
      createdAt: nowIso,
    };

    try {
      if (statelessBridge?.enabled) {
        const createdRes = await statelessBridge.createCustomer(customerRecord);
        if (createdRes?.error === "EMAIL_ALREADY_REGISTERED") {
          respondJson(res, sendJson, 409, {
            error: "EMAIL_ALREADY_REGISTERED",
            messageAr: "هذا البريد الإلكتروني مسجل مسبقاً.",
            messageFr: "Cette adresse e-mail est déjà enregistrée.",
          });
          return true;
        }
      } else if (dbEngine && typeof dbEngine.run === "function") {
        if (typeof dbEngine.init === "function") {
          await dbEngine.init();
        }
        await dbEngine.run("sync_actor", {
          actorType: "CUSTOMER",
          actor: customerRecord,
          customer: customerRecord,
        });
      }
    } catch (err) {
      logger?.error?.("CUSTOMER_REGISTER_PERSIST_FAILED", {
        customerId,
        message: err?.message || "Database persistence error",
      });
      respondJson(res, sendJson, 500, {
        error: "REGISTRATION_PERSISTENCE_FAILED",
        messageAr: "تعذر حفظ الحساب حالياً. يرجى المحاولة لاحقاً.",
        messageFr: "Impossible d'enregistrer le compte pour le moment.",
      });
      return true;
    }

    customersByEmail?.set(email, customerRecord);
    customersById?.set(customerId, customerRecord);

    const sid = randomBytes(16).toString("hex");
    const sessionToken = signSessionToken(
      {
        sid,
        actorType: "CUSTOMER",
        sub: customerId,
        email,
        isActive: true,
      },
      sessionSecret,
    );
    applySessionCookie(res, setCookie, "afaf_customer_session", sessionToken);

    logger?.info?.("CUSTOMER_REGISTERED", {
      customerId,
      preferredLocale: preferredLocaleRaw,
    });

    respondJson(res, sendJson, 201, {
      ok: true,
      customer: sanitizeCustomer(customerRecord),
    });
    return true;
  }

  // ---------------------------------------------------------------------------
  // 2. POST /api/customer/auth/password-reset/request
  // ---------------------------------------------------------------------------
  if (req.method === "POST" && pathname === "/api/customer/auth/password-reset/request") {
    if (!checkRateLimit(authLimiter, req, res, sendJson)) return true;
    if (!(await verifyCsrfGuard(requireCsrf, req, res, sendJson, null))) return true;

    logger?.info?.("PASSWORD_RESET_PROVIDER_DISABLED_RESPONSE", {
      path: pathname,
    });

    respondJson(res, sendJson, 503, {
      error: "PASSWORD_RESET_PROVIDER_DISABLED",
      disabledProvider: true,
      messageAr:
        "خدمة إرسال روابط أو رموز إعادة تعيين كلمة المرور عبر البريد الإلكتروني أو الرسائل القصيرة غير مفعّلة حالياً. يرجى التواصل مع دعم عفاف الأصلي.",
      messageFr:
        "Le fournisseur externe d'e-mail/SMS pour la réinitialisation du mot de passe est actuellement désactivé. Veuillez contacter le support AFAF EL ASLI.",
    });
    return true;
  }

  // ---------------------------------------------------------------------------
  // 3a. GET /api/admin/products
  // ---------------------------------------------------------------------------
  if (req.method === "GET" && pathname === "/api/admin/products") {
    const staff = await verifyStaffGuard(
      requireStaff,
      req,
      res,
      sendJson,
      CATALOG_READ_PERMISSION,
    );
    if (!staff) return true;

    if (statelessBridge?.enabled) {
      await (statelessBridge.ensureCatalogHydrated?.({ force: true }) ?? statelessBridge.hydrateCatalogIfStale?.({ force: true }));
    }
    const products = listCatalogProducts(catalog).map(formatAdminProduct);

    respondJson(res, sendJson, 200, {
      total: products.length,
      products,
    });
    return true;
  }

  // ---------------------------------------------------------------------------
  // 3a-ii. GET /api/admin/products/:id
  // ---------------------------------------------------------------------------
  const adminProductMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
  if (req.method === "GET" && adminProductMatch) {
    const staff = await verifyStaffGuard(
      requireStaff,
      req,
      res,
      sendJson,
      CATALOG_READ_PERMISSION,
    );
    if (!staff) return true;

    let productId;
    try {
      productId = decodeURIComponent(adminProductMatch[1]);
    } catch {
      respondJson(res, sendJson, 400, { error: "INVALID_PRODUCT_ID" });
      return true;
    }

    if (statelessBridge?.enabled) {
      await (statelessBridge.ensureCatalogHydrated?.({ force: true }) ?? statelessBridge.hydrateCatalogIfStale?.({ force: true }));
    }

    const product = findProductById(catalog, productId);
    if (!product) {
      respondJson(res, sendJson, 404, { error: "PRODUCT_NOT_FOUND" });
      return true;
    }

    respondJson(res, sendJson, 200, {
      ok: true,
      product: formatAdminProduct(product),
    });
    return true;
  }

  // ---------------------------------------------------------------------------
  // 3b. PATCH /api/admin/products/:id
  // ---------------------------------------------------------------------------
  if (req.method === "PATCH" && adminProductMatch) {
    const staff = await verifyStaffGuard(
      requireStaff,
      req,
      res,
      sendJson,
      CATALOG_WRITE_PERMISSION,
    );
    if (!staff) return true;
    if (!(await verifyCsrfGuard(requireCsrf, req, res, sendJson, staff))) return true;

    let productId;
    try {
      productId = decodeURIComponent(adminProductMatch[1]);
    } catch {
      respondJson(res, sendJson, 400, { error: "INVALID_PRODUCT_ID" });
      return true;
    }

    if (statelessBridge?.enabled) {
      await (statelessBridge.ensureCatalogHydrated?.({ force: true }) ?? statelessBridge.hydrateCatalogIfStale?.({ force: true }));
    }

    const product = findProductById(catalog, productId);
    if (!product) {
      respondJson(res, sendJson, 404, { error: "PRODUCT_NOT_FOUND" });
      return true;
    }

    const body = await parseBodySafe(readJsonBody, req, res, sendJson);
    if (!body) return true;

    const updates = {};

    if (body.categorySlug !== undefined) {
      const normalizedCategory =
        typeof body.categorySlug === "string" ? body.categorySlug.trim().toLowerCase() : "";
      if (!ALLOWED_CATEGORIES.has(normalizedCategory)) {
        respondJson(res, sendJson, 400, {
          error: "VALIDATION_ERROR",
          field: "categorySlug",
          message: "categorySlug must be 'abayas' or 'hijabs'",
        });
        return true;
      }
      updates.categorySlug = normalizedCategory;
    }

    if (body.status !== undefined) {
      if (typeof body.status !== "string" || !ALLOWED_PRODUCT_STATUSES.has(body.status)) {
        respondJson(res, sendJson, 400, {
          error: "VALIDATION_ERROR",
          field: "status",
          message: "status must be one of DRAFT, PUBLISHED, ARCHIVED",
        });
        return true;
      }
      updates.status = body.status;
    }

    if (body.basePriceCentimes !== undefined) {
      if (!Number.isSafeInteger(body.basePriceCentimes) || body.basePriceCentimes < 0) {
        respondJson(res, sendJson, 400, {
          error: "VALIDATION_ERROR",
          field: "basePriceCentimes",
          message: "basePriceCentimes must be a non-negative integer",
        });
        return true;
      }
      updates.basePriceCentimes = body.basePriceCentimes;
    }

    if (body.hasVerifiedDetails !== undefined) {
      if (typeof body.hasVerifiedDetails !== "boolean") {
        respondJson(res, sendJson, 400, {
          error: "VALIDATION_ERROR",
          field: "hasVerifiedDetails",
          message: "hasVerifiedDetails must be a boolean",
        });
        return true;
      }
      updates.hasVerifiedDetails = body.hasVerifiedDetails;
    }

    if (body.translations !== undefined) {
      if (!body.translations || typeof body.translations !== "object" || Array.isArray(body.translations)) {
        respondJson(res, sendJson, 400, {
          error: "VALIDATION_ERROR",
          field: "translations",
          message: "translations must be an object containing ar and/or fr keys",
        });
        return true;
      }
      const nextTranslations = {
        ar: { ...(product.translations?.ar || {}) },
        fr: { ...(product.translations?.fr || {}) },
      };
      let touchedTranslation = false;

      for (const loc of ["ar", "fr"]) {
        const patch = body.translations[loc];
        if (patch === undefined) continue;
        if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
          respondJson(res, sendJson, 400, {
            error: "VALIDATION_ERROR",
            field: `translations.${loc}`,
            message: `translations.${loc} must be an object`,
          });
          return true;
        }
        if (patch.name !== undefined) {
          if (typeof patch.name !== "string" || !patch.name.trim()) {
            respondJson(res, sendJson, 400, {
              error: "VALIDATION_ERROR",
              field: `translations.${loc}.name`,
              message: `translations.${loc}.name must be a non-empty string`,
            });
            return true;
          }
          nextTranslations[loc].name = patch.name.trim();
        }
        for (const textField of ["shortDescription", "description"]) {
          if (patch[textField] !== undefined) {
            if (typeof patch[textField] !== "string") {
              respondJson(res, sendJson, 400, {
                error: "VALIDATION_ERROR",
                field: `translations.${loc}.${textField}`,
                message: `translations.${loc}.${textField} must be a string`,
              });
              return true;
            }
            nextTranslations[loc][textField] = patch[textField];
          }
        }
        for (const nullableField of ["fabricDetails", "careInstructions"]) {
          if (patch[nullableField] !== undefined) {
            if (patch[nullableField] !== null && typeof patch[nullableField] !== "string") {
              respondJson(res, sendJson, 400, {
                error: "VALIDATION_ERROR",
                field: `translations.${loc}.${nullableField}`,
                message: `translations.${loc}.${nullableField} must be a string or null`,
              });
              return true;
            }
            nextTranslations[loc][nullableField] = patch[nullableField];
          }
        }
        nextTranslations[loc].searchNormalized = normalizeSearchText(
          `${nextTranslations[loc].name || ""} ${nextTranslations[loc].description || ""}`,
        );
        touchedTranslation = true;
      }

      if (touchedTranslation) {
        updates.translations = nextTranslations;
      }
    }

    const effectiveCategorySlug = updates.categorySlug ?? product.categorySlug;
    const ownOldVariants = Array.isArray(product.variants) ? [...product.variants] : [];
    const ownOldSkus = new Set(
      ownOldVariants.map((v) => String(v.sku || "").trim().toUpperCase()).filter(Boolean),
    );
    const existingById = new Map(ownOldVariants.map((v) => [v.id, v]));
    const existingBySku = new Map(
      ownOldVariants
        .filter((v) => v.sku)
        .map((v) => [String(v.sku).trim().toUpperCase(), v]),
    );

    if (body.variants !== undefined) {
      if (!Array.isArray(body.variants) || body.variants.length === 0) {
        respondJson(res, sendJson, 400, {
          error: "VALIDATION_ERROR",
          field: "variants",
          message: "variants must be a non-empty array",
        });
        return true;
      }

      const preparedVariants = [];
      const seenNewSkus = new Set();

      for (let i = 0; i < body.variants.length; i += 1) {
        const rawV = body.variants[i];
        if (!rawV || typeof rawV !== "object" || Array.isArray(rawV)) {
          respondJson(res, sendJson, 400, {
            error: "VALIDATION_ERROR",
            field: `variants[${i}]`,
            message: "Each variant must be an object",
          });
          return true;
        }

        const colorCode = String(rawV.colorCode ?? "").trim().toLowerCase() || "default";
        let normalizedAbayaSize = null;
        if (effectiveCategorySlug === "abayas") {
          const parsedSize =
            typeof rawV.abayaSize === "string" && rawV.abayaSize.trim() !== ""
              ? Number(rawV.abayaSize)
              : rawV.abayaSize;
          normalizedAbayaSize = parsedSize ?? null;
        } else {
          normalizedAbayaSize =
            rawV.abayaSize === "" || rawV.abayaSize === undefined ? null : rawV.abayaSize;
        }

        const attributes = rawV.attributes ?? {};
        try {
          validateVariantAttributes({
            categorySlug: effectiveCategorySlug,
            abayaSize: normalizedAbayaSize,
            attributes,
          });
        } catch (err) {
          respondJson(res, sendJson, 400, {
            error: "VALIDATION_ERROR",
            field: `variants[${i}].abayaSize`,
            message: err?.message || "Invalid variant attributes",
          });
          return true;
        }

        const rawSkuInput = typeof rawV.sku === "string" ? rawV.sku.trim().toUpperCase() : "";
        const generatedPrefix = `AFAF-${effectiveCategorySlug === "hijabs" ? "HIJ" : "ABY"}-${String(product.slug || "PRD")
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "-")
          .slice(0, 14)}`;
        const sku =
          rawSkuInput ||
          `${generatedPrefix}-${colorCode.toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 8) || "STD"}-${
            effectiveCategorySlug === "abayas" ? normalizedAbayaSize : "UNI"
          }`;

        if (seenNewSkus.has(sku)) {
          respondJson(res, sendJson, 400, {
            error: "DUPLICATE_SKU",
            field: `variants[${i}].sku`,
            message: `DUPLICATE_SKU: '${sku}' appears more than once in variants payload`,
          });
          return true;
        }
        if (catalog?.skus instanceof Set && catalog.skus.has(sku) && !ownOldSkus.has(sku)) {
          respondJson(res, sendJson, 400, {
            error: "DUPLICATE_SKU",
            field: `variants[${i}].sku`,
            message: `DUPLICATE_SKU: '${sku}' already exists on another product`,
          });
          return true;
        }
        seenNewSkus.add(sku);

        const matchedExisting =
          (rawV.id && existingById.get(rawV.id)) || existingBySku.get(sku) || null;
        const onHandRaw =
          rawV.onHand !== undefined
            ? rawV.onHand
            : rawV.stock !== undefined
              ? rawV.stock
              : matchedExisting?.onHand ?? 0;
        const reservedRaw =
          rawV.reserved !== undefined ? rawV.reserved : matchedExisting?.reserved ?? 0;

        if (
          !Number.isInteger(onHandRaw) ||
          onHandRaw < 0 ||
          !Number.isInteger(reservedRaw) ||
          reservedRaw < 0 ||
          reservedRaw > onHandRaw
        ) {
          respondJson(res, sendJson, 400, {
            error: "VALIDATION_ERROR",
            field: `variants[${i}].onHand`,
            message: "Invalid inventory counts: require integers with 0 <= reserved <= onHand",
          });
          return true;
        }

        const priceOverride =
          rawV.priceOverrideCentimes === undefined
            ? matchedExisting?.priceOverrideCentimes ?? null
            : rawV.priceOverrideCentimes;
        if (priceOverride !== null && (!Number.isSafeInteger(priceOverride) || priceOverride < 0)) {
          respondJson(res, sendJson, 400, {
            error: "VALIDATION_ERROR",
            field: `variants[${i}].priceOverrideCentimes`,
            message: "priceOverrideCentimes must be null or a non-negative integer",
          });
          return true;
        }

        preparedVariants.push({
          id: typeof rawV.id === "string" && rawV.id.trim() ? rawV.id.trim() : matchedExisting?.id || randomUUID(),
          sku,
          colorCode,
          colorHex:
            rawV.colorHex !== undefined ? rawV.colorHex || null : matchedExisting?.colorHex ?? null,
          colorNameAr:
            rawV.colorNameAr !== undefined ? String(rawV.colorNameAr || "") : matchedExisting?.colorNameAr || "",
          colorNameFr:
            rawV.colorNameFr !== undefined ? String(rawV.colorNameFr || "") : matchedExisting?.colorNameFr || "",
          abayaSize: effectiveCategorySlug === "abayas" ? normalizedAbayaSize : null,
          attributes,
          priceOverrideCentimes: priceOverride,
          onHand: onHandRaw,
          reserved: reservedRaw,
          isActive: rawV.isActive !== false,
        });
      }

      updates.variants = preparedVariants;
    } else if (updates.categorySlug !== undefined && updates.categorySlug !== product.categorySlug) {
      for (const existingV of ownOldVariants) {
        try {
          validateVariantAttributes({
            categorySlug: effectiveCategorySlug,
            abayaSize: existingV.abayaSize ?? null,
            attributes: existingV.attributes ?? {},
          });
        } catch (err) {
          respondJson(res, sendJson, 400, {
            error: "VALIDATION_ERROR",
            field: "categorySlug",
            message: `Existing variants are incompatible with category '${effectiveCategorySlug}': ${err?.message || "invalid attributes"}. Pass updated variants in the same request.`,
          });
          return true;
        }
      }
    }

    if (Object.keys(updates).length === 0) {
      respondJson(res, sendJson, 400, {
        error: "NO_UPDATABLE_FIELDS",
        message:
          "Provide at least one allowed field: categorySlug, status, basePriceCentimes, hasVerifiedDetails, translations, variants",
      });
      return true;
    }

    const previousCategorySlug = product.categorySlug;
    if (updates.categorySlug !== undefined) product.categorySlug = updates.categorySlug;
    if (updates.status !== undefined) product.status = updates.status;
    if (updates.basePriceCentimes !== undefined) product.basePriceCentimes = updates.basePriceCentimes;
    if (updates.hasVerifiedDetails !== undefined) product.hasVerifiedDetails = updates.hasVerifiedDetails;
    if (updates.translations !== undefined) product.translations = updates.translations;

    if (updates.variants !== undefined) {
      // Release old SKU reservations for this product before re-adding updated variants
      if (catalog?.skus instanceof Set) {
        for (const oldSku of ownOldSkus) {
          catalog.skus.delete(oldSku);
        }
      }
      product.variants = [];
      try {
        for (const v of updates.variants) {
          if (typeof catalog?.addVariant === "function") {
            catalog.addVariant(product.id, v, {
              actorStaffId: staff.sub || staff.id || null,
              skipAudit: true,
            });
          } else {
            product.variants.push({ ...v, productId: product.id });
            if (catalog?.skus instanceof Set) {
              catalog.skus.add(v.sku);
            }
          }
        }
      } catch (err) {
        // Rollback in-memory state if addVariant fails unexpectedly
        product.categorySlug = previousCategorySlug;
        product.variants = ownOldVariants;
        if (catalog?.skus instanceof Set) {
          for (const v of updates.variants) {
            if (!ownOldSkus.has(v.sku)) catalog.skus.delete(v.sku);
          }
          for (const oldSku of ownOldSkus) {
            catalog.skus.add(oldSku);
          }
        }
        respondJson(res, sendJson, 400, {
          error: "VARIANT_UPDATE_FAILED",
          message: err?.message || "Failed to update variants",
        });
        return true;
      }
    }

    try {
      if (statelessBridge?.enabled) {
        await statelessBridge.syncProduct(product);
      } else if (dbEngine && typeof dbEngine.run === "function") {
        if (typeof dbEngine.init === "function") {
          await dbEngine.init();
        }
        await dbEngine.run("sync_catalog_item", { product });
      }
    } catch (err) {
      logger?.error?.("ADMIN_PRODUCT_SYNC_FAILED", {
        productId: product.id,
        staffId: staff.sub || staff.id || null,
        message: err?.message || "Catalog sync failed",
      });
      respondJson(res, sendJson, 500, {
        error: "CATALOG_SYNC_FAILED",
        message: "Product updated in memory but failed to sync to database",
      });
      return true;
    }

    if (Array.isArray(catalog?.auditLog)) {
      catalog.auditLog.push({
        action: "PRODUCT_UPDATED",
        entityType: "product",
        entityId: product.id,
        actorStaffId: staff.sub || staff.id || null,
        updatedFields: Object.keys(updates),
        createdAt: new Date().toISOString(),
      });
    }

    logger?.info?.("ADMIN_PRODUCT_UPDATED", {
      productId: product.id,
      staffId: staff.sub || staff.id || null,
      updatedFields: Object.keys(updates),
    });

    respondJson(res, sendJson, 200, {
      ok: true,
      product: formatAdminProduct(product),
    });
    return true;
  }

  // ---------------------------------------------------------------------------
  // 3c. DELETE /api/admin/products/:id (Safe Archive — Preserves Order History)
  // ---------------------------------------------------------------------------
  if (req.method === "DELETE" && adminProductMatch) {
    const staff = await verifyStaffGuard(
      requireStaff,
      req,
      res,
      sendJson,
      CATALOG_WRITE_PERMISSION,
    );
    if (!staff) return true;
    if (!(await verifyCsrfGuard(requireCsrf, req, res, sendJson, staff))) return true;

    let productId;
    try {
      productId = decodeURIComponent(adminProductMatch[1]);
    } catch {
      respondJson(res, sendJson, 400, { error: "INVALID_PRODUCT_ID" });
      return true;
    }

    const product = findProductById(catalog, productId);
    if (!product) {
      respondJson(res, sendJson, 404, { error: "PRODUCT_NOT_FOUND" });
      return true;
    }

    product.status = "ARCHIVED";

    try {
      if (statelessBridge?.enabled) {
        await statelessBridge.syncProduct(product);
      } else if (dbEngine && typeof dbEngine.run === "function") {
        if (typeof dbEngine.init === "function") {
          await dbEngine.init();
        }
        await dbEngine.run("sync_catalog_item", { product });
      }
    } catch (err) {
      logger?.error?.("ADMIN_PRODUCT_ARCHIVE_SYNC_FAILED", {
        productId: product.id,
        staffId: staff.sub || staff.id || null,
        message: err?.message || "Catalog archive sync failed",
      });
      respondJson(res, sendJson, 500, {
        error: "CATALOG_SYNC_FAILED",
        message: "Product archived in memory but failed to sync to database",
      });
      return true;
    }

    if (Array.isArray(catalog?.auditLog)) {
      catalog.auditLog.push({
        action: "PRODUCT_ARCHIVED",
        entityType: "product",
        entityId: product.id,
        actorStaffId: staff.sub || staff.id || null,
        createdAt: new Date().toISOString(),
      });
    }

    logger?.info?.("ADMIN_PRODUCT_ARCHIVED", {
      productId: product.id,
      staffId: staff.sub || staff.id || null,
    });

    respondJson(res, sendJson, 200, {
      ok: true,
      id: product.id,
      status: product.status,
      product,
    });
    return true;
  }

  // ---------------------------------------------------------------------------
  // 4. POST /api/admin/products/:id/media
  // ---------------------------------------------------------------------------
  const adminMediaMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)\/media$/);
  if (req.method === "POST" && adminMediaMatch) {
    const staff = await verifyStaffGuard(
      requireStaff,
      req,
      res,
      sendJson,
      CATALOG_WRITE_PERMISSION,
    );
    if (!staff) return true;
    if (!(await verifyCsrfGuard(requireCsrf, req, res, sendJson, staff))) return true;

    let productId;
    try {
      productId = decodeURIComponent(adminMediaMatch[1]);
    } catch {
      respondJson(res, sendJson, 400, { error: "INVALID_PRODUCT_ID" });
      return true;
    }

    const product = findProductById(catalog, productId);
    if (!product) {
      respondJson(res, sendJson, 404, { error: "PRODUCT_NOT_FOUND" });
      return true;
    }

    const body = await parseBodySafe(readJsonBody, req, res, sendJson, MEDIA_UPLOAD_MAX_BODY_BYTES);
    if (!body) return true;

    const hasImageDataUrl =
      body.imageDataUrl !== undefined && body.imageDataUrl !== null && body.imageDataUrl !== "";
    const hasUrlAlias = body.url !== undefined && body.url !== null && body.url !== "";

    const rawMediaType =
      body.mediaType === undefined && (hasImageDataUrl || hasUrlAlias)
        ? "IMAGE"
        : typeof body.mediaType === "string"
          ? body.mediaType.trim().toUpperCase()
          : "";
    const mediaType = rawMediaType;
    if (!ALLOWED_MEDIA_TYPES.has(mediaType)) {
      respondJson(res, sendJson, 400, {
        error: "VALIDATION_ERROR",
        field: "mediaType",
        message: "mediaType must be one of IMAGE, DETAIL_IMAGE, VIDEO, SEQ_360",
      });
      return true;
    }

    let resolvedStorageKey = null;
    let resolvedPublicUrl = null;
    let validatedImageData = null;
    const mediaId = randomUUID();

    if (hasImageDataUrl) {
      const imgValidation = validateImageDataUrl(body.imageDataUrl);
      if (!imgValidation.ok) {
        respondJson(res, sendJson, imgValidation.statusCode || 400, {
          error: imgValidation.error || "INVALID_IMAGE_DATA_URL",
          field: "imageDataUrl",
          message: imgValidation.reason,
        });
        return true;
      }
      validatedImageData = imgValidation;
      resolvedPublicUrl = `/api/media/${mediaId}`;
      resolvedStorageKey = resolvedPublicUrl;
    } else {
      const rawKey = body.storageKey !== undefined ? body.storageKey : body.url;
      const keyValidation = validateSafeStorageKey(rawKey);
      if (!keyValidation.ok) {
        respondJson(res, sendJson, 400, {
          error: "INVALID_STORAGE_KEY",
          field: body.storageKey !== undefined ? "storageKey" : "url",
          message: keyValidation.reason,
        });
        return true;
      }
      resolvedStorageKey = keyValidation.value;
      resolvedPublicUrl = keyValidation.value;
    }

    if (body.colorCode !== undefined && body.colorCode !== null && typeof body.colorCode !== "string") {
      respondJson(res, sendJson, 400, {
        error: "VALIDATION_ERROR",
        field: "colorCode",
        message: "colorCode must be a string or null",
      });
      return true;
    }
    const colorCode =
      typeof body.colorCode === "string" && body.colorCode.trim()
        ? body.colorCode.trim().toLowerCase()
        : null;

    if (body.altAr !== undefined && typeof body.altAr !== "string") {
      respondJson(res, sendJson, 400, {
        error: "VALIDATION_ERROR",
        field: "altAr",
        message: "altAr must be a string",
      });
      return true;
    }
    if (body.altFr !== undefined && typeof body.altFr !== "string") {
      respondJson(res, sendJson, 400, {
        error: "VALIDATION_ERROR",
        field: "altFr",
        message: "altFr must be a string",
      });
      return true;
    }

    if (body.isPrimary !== undefined && typeof body.isPrimary !== "boolean") {
      respondJson(res, sendJson, 400, {
        error: "VALIDATION_ERROR",
        field: "isPrimary",
        message: "isPrimary must be a boolean",
      });
      return true;
    }
    const isPrimary = Boolean(body.isPrimary);

    if (!Array.isArray(product.media)) {
      product.media = [];
    }

    let sortOrder = product.media.length;
    if (body.sortOrder !== undefined) {
      if (!Number.isInteger(body.sortOrder) || body.sortOrder < 0) {
        respondJson(res, sendJson, 400, {
          error: "VALIDATION_ERROR",
          field: "sortOrder",
          message: "sortOrder must be a non-negative integer",
        });
        return true;
      }
      sortOrder = body.sortOrder;
    }

    if (isPrimary) {
      for (const existing of product.media) {
        if (existing.colorCode === colorCode) {
          existing.isPrimary = false;
        }
      }
    }

    const mediaEntry = {
      id: mediaId,
      productId: product.id,
      mediaType,
      url: resolvedPublicUrl,
      storageKey: resolvedStorageKey,
      ...(validatedImageData ? { mimeType: validatedImageData.mimeType, byteLength: validatedImageData.byteLength } : {}),
      colorCode,
      altAr: (body.altAr || "").trim(),
      altFr: (body.altFr || "").trim(),
      isPrimary,
      sortOrder,
      isVerifiedAuthentic: true,
      createdAt: new Date().toISOString(),
    };

    if (validatedImageData) {
      Object.defineProperty(mediaEntry, "imageDataUrl", {
        value: validatedImageData.normalizedDataUrl,
        enumerable: false,
        writable: true,
        configurable: true,
      });
    }

    product.media.push(mediaEntry);
    product.media.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    if (statelessBridge?.enabled) {
      await statelessBridge.syncMedia(product.id, mediaEntry);
    }

    if (Array.isArray(catalog?.auditLog)) {
      catalog.auditLog.push({
        action: "PRODUCT_MEDIA_ATTACHED",
        entityType: "product_media",
        entityId: mediaEntry.id,
        productId: product.id,
        actorStaffId: staff.sub || staff.id || null,
        createdAt: mediaEntry.createdAt,
      });
    }

    logger?.info?.("ADMIN_PRODUCT_MEDIA_ATTACHED", {
      productId: product.id,
      mediaId: mediaEntry.id,
      mediaType,
      staffId: staff.sub || staff.id || null,
    });

    respondJson(res, sendJson, 201, {
      ok: true,
      mediaItem: mediaEntry,
      media: product.media,
    });
    return true;
  }

  // ---------------------------------------------------------------------------
  // 5. GET /api/public/track/:ref
  // ---------------------------------------------------------------------------
  const publicTrackMatch = pathname.match(/^\/api\/public\/track\/([^/]+)$/);
  if (req.method === "GET" && publicTrackMatch) {
    let orderRef;
    try {
      orderRef = decodeURIComponent(publicTrackMatch[1]).trim();
    } catch {
      respondJson(res, sendJson, 400, { error: "INVALID_ORDER_REFERENCE" });
      return true;
    }

    if (!ORDER_REF_PATTERN.test(orderRef)) {
      respondJson(res, sendJson, 400, { error: "INVALID_ORDER_REFERENCE" });
      return true;
    }

    // Security rule: last 4 phone digits alone NEVER unlock personal data (PII).
    // Only an authenticated customer session owning the order OR a valid
    // X-Guest-Order-Token / ?token matching guestAccessTokenHash (SHA-256) is accepted.
    const customer = await resolveOptionalCustomer(requireCustomer, req);
    const customerId = customer?.sub || customer?.id || null;

    const rawGuestTokenHeader = req.headers?.["x-guest-order-token"];
    const rawGuestTokenQuery = url?.searchParams?.get("token");
    const rawGuestToken =
      typeof rawGuestTokenHeader === "string" && rawGuestTokenHeader.trim()
        ? rawGuestTokenHeader.trim()
        : typeof rawGuestTokenQuery === "string" && rawGuestTokenQuery.trim()
          ? rawGuestTokenQuery.trim()
          : null;

    const guestAccessTokenHash = rawGuestToken
      ? createHash("sha256").update(rawGuestToken).digest("hex")
      : null;

    if (!customerId && !guestAccessTokenHash) {
      respondJson(res, sendJson, 401, buildTrackingVerificationError());
      return true;
    }

    if (!dbEngine || typeof dbEngine.run !== "function") {
      respondJson(res, sendJson, 503, { error: "TRACKING_ENGINE_UNAVAILABLE" });
      return true;
    }

    try {
      if (typeof dbEngine.init === "function") {
        await dbEngine.init();
      }
      let result = null;

      if (customerId) {
        result = await dbEngine.run("shipment_tracking_view", {
          publicReference: orderRef,
          customerId,
        });
      }

      // If authenticated customer did not own the order but a guest token was also provided,
      // allow verification via the guest token hash.
      if ((!result || result.error === "FORBIDDEN") && guestAccessTokenHash) {
        result = await dbEngine.run("shipment_tracking_view", {
          publicReference: orderRef,
          guestAccessTokenHash,
        });
      }

      if (!result || result.error) {
        // Never leak whether an order exists or any PII when verification fails.
        respondJson(res, sendJson, 401, buildTrackingVerificationError());
        return true;
      }

      respondJson(res, sendJson, 200, {
        verified: true,
        ...result,
      });
      return true;
    } catch (err) {
      logger?.error?.("PUBLIC_TRACKING_ERROR", {
        orderRef,
        message: err?.message || "Tracking lookup failed",
      });
      respondJson(res, sendJson, 401, buildTrackingVerificationError());
      return true;
    }
  }

  return false;
}
