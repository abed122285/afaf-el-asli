/**
 * AFAF EL ASLI — Vercel Serverless Function Entry Point (Phase 10 + Audit Hardening)
 *
 * Adapts the existing zero-duplication Node.js request handler (`createRequestHandler`)
 * for Vercel Serverless Functions without calling `server.listen()`.
 * - Fails fast if mandatory Staging/Production environment variables are missing or invalid.
 * - Caches only deterministic configuration errors (never transient runtime errors).
 * - Reuses the singleton handler and PostgreSQL pool across warm invocations.
 * - Never exposes stack traces or secrets in HTTP responses.
 */
import { createRequestHandler } from "../src/server/app.mjs";
import { validateRuntimeConfig } from "../src/lib/config/env.mjs";
import { createStructuredLogger } from "../src/lib/observability/logger.mjs";

const logger = createStructuredLogger({ service: "afaf-el-asli-vercel" });

let cachedHandler = null;
let startupError = null;

function getOrCreateHandler() {
  if (cachedHandler) return cachedHandler;
  if (startupError) throw startupError;
  try {
    validateRuntimeConfig(process.env);
    cachedHandler = createRequestHandler();
    return cachedHandler;
  } catch (err) {
    // Only cache deterministic configuration errors; transient failures should be retried on next request.
    if (err && err.code === "INVALID_RUNTIME_CONFIG") {
      startupError = err;
    }
    logger.error("VERCEL_COLD_START_CONFIG_ERROR", {
      code: err.code || "STARTUP_ERROR",
      errors: err.errors || [err.message],
    });
    throw err;
  }
}

export function resetVercelHandlerForTest() {
  cachedHandler = null;
  startupError = null;
}

export default async function vercelHandler(req, res) {
  try {
    const handler = getOrCreateHandler();
    await handler(req, res);
  } catch (err) {
    const statusCode = err.code === "INVALID_RUNTIME_CONFIG" ? 500 : err.statusCode || 500;
    logger.error("VERCEL_REQUEST_ERROR", { code: err.code || "INTERNAL_ERROR", statusCode });
    if (!res.headersSent) {
      res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          error: err.code === "INVALID_RUNTIME_CONFIG" ? "CONFIGURATION_ERROR" : "INTERNAL_SERVER_ERROR",
        }),
      );
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
