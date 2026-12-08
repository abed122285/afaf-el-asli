/**
 * AFAF EL ASLI — Production Security Headers & Request Safety Helpers (Phase 8)
 */

export function applySecurityHeaders(res, { isProdLike = false, correlationId = null } = {}) {
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "img-src 'self' data:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "font-src 'self' https://fonts.gstatic.com",
      "connect-src 'self'",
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
  if (isProdLike) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  if (correlationId) {
    res.setHeader("X-Correlation-Id", correlationId);
  }
}

export function isSafeRelativeRedirect(target) {
  if (typeof target !== "string" || !target.startsWith("/")) return false;
  // Block protocol-relative URLs like //evil.com or /\evil.com
  if (target.startsWith("//") || target.startsWith("/\\")) return false;
  return true;
}
