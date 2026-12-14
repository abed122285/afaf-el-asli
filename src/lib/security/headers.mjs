/**
 * AFAF EL ASLI — Production Security Headers & Request Safety Helpers (Phase 8 + Audit Hardening)
 */

export function isHttpsOrProdLike(req = null, env = process.env) {
  const appEnv = String(env.APP_ENV || env.NODE_ENV || "").trim().toLowerCase();
  if (appEnv === "production" || appEnv === "staging") return true;
  if (String(env.VERCEL || "") === "1") return true;
  if (String(env.FORCE_SECURE_COOKIES || "false").toLowerCase() === "true") return true;
  if (String(env.COOKIE_SECURE || "false").toLowerCase() === "true") return true;
  const proto = String(req?.headers?.["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  if (proto === "https") return true;
  return false;
}

export function getClientIp(req) {
  const vercelFwd = req?.headers?.["x-vercel-forwarded-for"];
  if (typeof vercelFwd === "string" && vercelFwd.trim()) {
    return vercelFwd.split(",")[0].trim();
  }
  const forwarded = req?.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req?.socket?.remoteAddress || "local";
}

export function safeDecodeURIComponent(value) {
  try {
    return decodeURIComponent(String(value ?? ""));
  } catch {
    return String(value ?? "");
  }
}

export function applySecurityHeaders(res, { isProdLike = false, correlationId = null, req = null } = {}) {
  const enforceHsts = Boolean(isProdLike || isHttpsOrProdLike(req));
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "img-src 'self' data: blob: https:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "script-src 'self'",
      "font-src 'self' https://fonts.gstatic.com",
      "connect-src 'self' blob: data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  if (enforceHsts) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  if (correlationId) {
    res.setHeader("X-Correlation-Id", correlationId);
  }
}

export function isSafeRelativeRedirect(target) {
  if (typeof target !== "string" || !target.startsWith("/")) return false;
  // Block protocol-relative URLs like //evil.com or /\evil.com or control characters
  if (target.startsWith("//") || target.startsWith("/\\") || /[\r\n]/.test(target)) return false;
  return true;
}

export function isSafeExternalUrl(target) {
  if (typeof target !== "string" || !target.trim()) return false;
  const trimmed = target.trim();
  if (/[\r\n]/.test(trimmed)) return false;
  if (trimmed.startsWith("/assets/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function sanitizeHexColor(hex, fallback = "#64283E") {
  if (typeof hex === "string" && /^#[0-9a-fA-F]{3,8}$/.test(hex.trim())) {
    return hex.trim();
  }
  return fallback;
}
