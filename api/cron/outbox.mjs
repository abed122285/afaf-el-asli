/**
 * AFAF EL ASLI — Vercel Cron Idempotent Notification Outbox Processor (Phase 10 + Audit Hardening)
 *
 * Replaces a persistent background worker loop on Vercel Serverless.
 * - Requires `Authorization: Bearer <CRON_SECRET>` header (rejects unauthenticated calls with 401).
 * - Uses PostgreSQL `FOR UPDATE SKIP LOCKED` via `notif_claim_batch_tx`.
 * - External notification providers (WhatsApp, Email, SMS) remain strictly DISABLED until
 *   official credentials are configured (OPEN-18), so outbox inspection runs in `dryRun: true`
 *   mode and never strands rows in `SENDING`.
 */
import { timingSafeEqual } from "node:crypto";
import { PostgresTransactionalEngine } from "../../src/db/postgres-engine.mjs";
import { createStructuredLogger } from "../../src/lib/observability/logger.mjs";

const logger = createStructuredLogger({ service: "afaf-el-asli-outbox-cron" });

function verifyCronSecret(req, expectedSecret) {
  if (!expectedSecret || expectedSecret.length < 16) return false;
  const auth = String(req.headers.authorization || "");
  if (!auth.startsWith("Bearer ")) return false;
  const provided = auth.slice("Bearer ".length).trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(expectedSecret);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function createOutboxCronHandler({ dbEngine = null, cronSecret = process.env.CRON_SECRET } = {}) {
  return async function outboxCronHandler(req, res) {
    if (req.method !== "GET" && req.method !== "POST") {
      res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "METHOD_NOT_ALLOWED" }));
      return;
    }
    if (!verifyCronSecret(req, cronSecret || process.env.CRON_SECRET)) {
      res.writeHead(401, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "UNAUTHORIZED_CRON" }));
      return;
    }
    try {
      const engine = dbEngine || new PostgresTransactionalEngine({ databaseUrl: process.env.DATABASE_URL });
      // External channels are disabled pending verified credentials (OPEN-18):
      // run dryRun: true so queued rows are inspected without stranding them in SENDING.
      const result = await engine.run("notif_claim_batch_tx", { limit: 20, dryRun: true });
      const claimedCount = Array.isArray(result.claimed) ? result.claimed.length : 0;
      logger.info("OUTBOX_CRON_TICK", { claimedCount, dryRun: true, channelsDisabled: true });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          ok: true,
          claimedCount,
          dryRun: true,
          externalChannelsEnabled: false,
          note: "WhatsApp, Email, and SMS providers remain disabled pending verified credentials (OPEN-18).",
        }),
      );
    } catch (err) {
      logger.error("OUTBOX_CRON_ERROR", { code: err.code || "OUTBOX_ERROR" });
      res.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: err.code || "OUTBOX_UNAVAILABLE" }));
    }
  };
}

export default createOutboxCronHandler();
