/**
 * AFAF EL ASLI — Strict Environment & Production Configuration Validator (Phase 8 + Audit Hardening)
 * Separates development, test, staging, and production environments.
 * Fails fast on missing/weak production secrets, debug mode in production, or test mocks in staging/production.
 */

export const VALID_APP_ENVS = Object.freeze(["development", "test", "staging", "production"]);

const INSECURE_DEFAULTS = new Set([
  "dev-session-secret-change-in-production",
  "dev-csrf-secret-change-in-production",
  "changeme",
  "secret",
  "password",
  "test-secret",
]);

export function validateRuntimeConfig(env = process.env) {
  const appEnv = String(env.APP_ENV || env.NODE_ENV || "development").trim().toLowerCase();
  const errors = [];

  if (!VALID_APP_ENVS.includes(appEnv)) {
    errors.push(`APP_ENV must be one of ${VALID_APP_ENVS.join(", ")} (received '${appEnv}')`);
  }

  const isVercel = String(env.VERCEL || "") === "1";
  const isProdLike = appEnv === "production" || appEnv === "staging" || (isVercel && appEnv !== "test");
  const debugEnabled = String(env.DEBUG || "false").toLowerCase() === "true";
  const allowTestMocks = String(env.ALLOW_TEST_MOCK_PROVIDERS || "false").toLowerCase() === "true";
  const paymentMode = String(env.PAYMENT_MODE || "cod_only").trim().toLowerCase();
  const cibEnabled = String(env.FEATURE_CIB_EDAHABIA_ENABLED || "false").toLowerCase() === "true";

  if (appEnv === "production" && debugEnabled) {
    errors.push("DEBUG=true is strictly forbidden when APP_ENV=production");
  }
  if (isProdLike && allowTestMocks) {
    errors.push("ALLOW_TEST_MOCK_PROVIDERS=true is strictly forbidden in staging and production");
  }
  if (appEnv === "production" && cibEnabled && paymentMode === "sandbox") {
    errors.push("PAYMENT_MODE=sandbox cannot be combined with FEATURE_CIB_EDAHABIA_ENABLED=true in production");
  }
  if (isProdLike && cibEnabled && paymentMode === "cod_only") {
    errors.push("FEATURE_CIB_EDAHABIA_ENABLED=true cannot be combined with PAYMENT_MODE=cod_only");
  }

  const sessionSecret = env.SESSION_SECRET || "";
  const csrfSecret = env.CSRF_SECRET || "";
  const cronSecret = env.CRON_SECRET || "";
  const databaseUrl = env.DATABASE_URL || "";
  const appBaseUrl = env.APP_BASE_URL || "";

  if (isProdLike) {
    if (sessionSecret.length < 32 || INSECURE_DEFAULTS.has(sessionSecret)) {
      errors.push("SESSION_SECRET must be at least 32 characters and non-default in staging/production");
    }
    if (csrfSecret.length < 32 || INSECURE_DEFAULTS.has(csrfSecret)) {
      errors.push("CSRF_SECRET must be at least 32 characters and non-default in staging/production");
    }
    if (sessionSecret && csrfSecret && sessionSecret === csrfSecret) {
      errors.push("SESSION_SECRET and CSRF_SECRET must be distinct values in staging/production");
    }
    if (cronSecret && cronSecret.length < 16) {
      errors.push("CRON_SECRET must be at least 16 characters when configured");
    }
    if (!databaseUrl || !databaseUrl.startsWith("postgres")) {
      errors.push("DATABASE_URL must be a valid PostgreSQL connection string in staging/production");
    }
    if (!appBaseUrl || !appBaseUrl.startsWith("https://")) {
      errors.push("APP_BASE_URL must use https:// in staging/production");
    }
  }

  const corsOrigins = String(env.CORS_ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  if (isProdLike && corsOrigins.includes("*")) {
    errors.push("CORS_ALLOWED_ORIGINS cannot contain wildcard '*' in staging/production");
  }

  if (errors.length > 0) {
    const err = new Error(`Invalid runtime configuration (${appEnv}): ${errors.join("; ")}`);
    err.code = "INVALID_RUNTIME_CONFIG";
    err.errors = errors;
    throw err;
  }

  return Object.freeze({
    appEnv,
    isProdLike,
    debugEnabled,
    allowTestMocks,
    secureCookies: isProdLike || String(env.FORCE_SECURE_COOKIES || "false").toLowerCase() === "true",
    paymentMode,
    cibEnabled,
    corsAllowedOrigins: corsOrigins,
    appVersion: env.APP_VERSION || "0.8.0",
    maxJsonBodyBytes: Number(env.MAX_JSON_BODY_BYTES || 1048576),
  });
}
