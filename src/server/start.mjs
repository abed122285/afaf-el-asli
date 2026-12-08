import { createFoundationApp } from "./app.mjs";
import { validateRuntimeConfig } from "../lib/config/env.mjs";
import { createStructuredLogger } from "../lib/observability/logger.mjs";

const logger = createStructuredLogger({ service: "afaf-el-asli-http" });

let config;
try {
  config = validateRuntimeConfig(process.env);
} catch (err) {
  logger.error("STARTUP_CONFIG_INVALID", { code: err.code, errors: err.errors || [err.message] });
  process.exit(1);
}

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";
const server = createFoundationApp();

server.listen(port, host, () => {
  logger.info("SERVER_STARTED", {
    host,
    port,
    appEnv: config.appEnv,
    version: config.appVersion,
  });
});

let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("SERVER_SHUTDOWN_INITIATED", { signal });
  server.close((err) => {
    if (err) {
      logger.error("SERVER_SHUTDOWN_ERROR", { message: err.message });
      process.exit(1);
    }
    logger.info("SERVER_SHUTDOWN_COMPLETE", { signal });
    process.exit(0);
  });
  // Force exit safeguard if keep-alive sockets linger beyond 10s
  setTimeout(() => {
    logger.warn("SERVER_SHUTDOWN_FORCED", { signal });
    process.exit(1);
  }, 10000).unref();
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));
