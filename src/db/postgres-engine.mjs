/**
 * AFAF EL ASLI — Serverless-Safe PostgreSQL 17 (16+ compatible) Transactional Engine
 *
 * Designed for Vercel Serverless Functions and managed PostgreSQL (Supabase Supavisor/PgBouncer, Neon, RDS):
 * - Reuses a bounded pg.Pool across warm serverless invocations (default max 5, capped at 10), keyed by DATABASE_URL.
 * - Sets allowExitOnIdle: true so idle sockets never keep Vercel serverless runtimes alive.
 * - Enforces TLS (rejectUnauthorized configurable via PG_SSL_REJECT_UNAUTHORIZED) and strips conflicting sslmode query params.
 * - Automatically detects Supavisor/PgBouncer transaction poolers (:6543 / pgbouncer=true) and omits incompatible session startup params.
 * - Enforces connectionTimeoutMillis (5s), idleTimeoutMillis (20s), query_timeout (15s), and statement_timeout on direct/session pools.
 * - Attaches a pool-level 'error' handler so recycled idle connections never crash the runtime.
 * - NEVER auto-creates schema on startup (migrations run via scripts/pg-migrate.mjs).
 * - NEVER falls back to SQLite in staging or production.
 * - Routes all transactional, catalog, order, payment, shipment, notification, admin & report commands.
 */
import { handleCoreCatalogGeo } from "./pg/pg-core-catalog-geo.mjs";
import { handleOrders } from "./pg/pg-orders.mjs";
import { handlePayments } from "./pg/pg-payments.mjs";
import { handleShippingNotif } from "./pg/pg-shipping-notif.mjs";
import { handleAdminReports } from "./pg/pg-admin-reports.mjs";
import { handleStatelessStore } from "./pg/pg-stateless-store.mjs";

export class PgEngineError extends Error {
  constructor(code, message, statusCode = 500) {
    super(message);
    this.name = "PgEngineError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

function parseBoundedInt(raw, fallback, min, max) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.max(min, Math.min(Math.trunc(parsed), max));
}

function resolveSslCaCert(env = process.env) {
  if (env.PG_SSL_CA_CERT_BASE64 && env.PG_SSL_CA_CERT_BASE64.trim()) {
    return Buffer.from(env.PG_SSL_CA_CERT_BASE64.trim(), "base64").toString("utf8");
  }
  if (env.PG_SSL_CA_CERT && env.PG_SSL_CA_CERT.trim()) {
    return env.PG_SSL_CA_CERT.replace(/\\n/g, "\n");
  }
  return undefined;
}

export function getPoolConfig(databaseUrl, env = process.env) {
  const rejectUnauthorized = String(env.PG_SSL_REJECT_UNAUTHORIZED || "true").toLowerCase() !== "false";
  const allowExitOnIdle = String(env.PG_ALLOW_EXIT_ON_IDLE || "true").toLowerCase() !== "false";
  const isLocal = /localhost|127\.0\.0\.1/.test(databaseUrl);
  const ca = resolveSslCaCert(env);
  let connectionString = databaseUrl;
  let isTransactionPooler = false;

  try {
    const parsed = new URL(databaseUrl);
    if (
      parsed.port === "6543" ||
      String(parsed.searchParams.get("pgbouncer") || "").toLowerCase() === "true"
    ) {
      isTransactionPooler = true;
    }
    if (!isLocal) {
      // Strip sslmode so node-postgres does not override our explicit ssl object.
      parsed.searchParams.delete("sslmode");
      connectionString = parsed.toString();
    }
  } catch {
    connectionString = databaseUrl;
  }

  const ssl = isLocal ? false : ca ? { rejectUnauthorized, ca } : { rejectUnauthorized };
  const statementTimeout = parseBoundedInt(env.PG_STATEMENT_TIMEOUT_MS, 10000, 1000, 60000);
  const config = {
    connectionString,
    max: parseBoundedInt(env.PG_POOL_MAX, 5, 1, 10),
    idleTimeoutMillis: parseBoundedInt(env.PG_IDLE_TIMEOUT_MS, 20000, 1000, 60000),
    connectionTimeoutMillis: parseBoundedInt(env.PG_CONNECT_TIMEOUT_MS, 5000, 1000, 30000),
    query_timeout: parseBoundedInt(env.PG_QUERY_TIMEOUT_MS, Math.max(statementTimeout + 5000, 15000), 2000, 65000),
    allowExitOnIdle,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    application_name: env.PG_APPLICATION_NAME || "afaf-el-asli-serverless",
    ssl,
  };

  // Omit session startup parameters on Supavisor/PgBouncer transaction poolers (:6543 / pgbouncer=true)
  // because unsupported startup parameters can cause connection rejections in transaction mode.
  if (!isTransactionPooler) {
    config.statement_timeout = statementTimeout;
    config.idle_in_transaction_session_timeout = parseBoundedInt(
      env.PG_IDLE_IN_TX_TIMEOUT_MS,
      30000,
      5000,
      120000,
    );
  }

  return config;
}

export class PostgresTransactionalEngine {
  constructor({ databaseUrl = process.env.DATABASE_URL, poolFactory = null } = {}) {
    if (!databaseUrl || !databaseUrl.startsWith("postgres")) {
      throw new PgEngineError(
        "MISSING_DATABASE_URL",
        "A valid PostgreSQL DATABASE_URL is required (SQLite fallback is forbidden in staging/production)",
        500,
      );
    }
    this.databaseUrl = databaseUrl;
    this.poolFactory = poolFactory;
    this.poolConfig = getPoolConfig(databaseUrl);
  }

  async _getPool() {
    if (this.poolFactory) {
      return this.poolFactory(this.poolConfig);
    }
    if (!globalThis.__afafPgPools) {
      globalThis.__afafPgPools = new Map();
    }
    let pool = globalThis.__afafPgPools.get(this.databaseUrl);
    if (!pool) {
      let pgMod;
      try {
        pgMod = await import("pg");
      } catch {
        throw new PgEngineError("PG_DRIVER_MISSING", "PostgreSQL driver 'pg' is not installed", 500);
      }
      const Pool = pgMod.Pool || pgMod.default?.Pool;
      pool = new Pool(this.poolConfig);
      // Prevent idle connection resets from Supavisor/PgBouncer from crashing the serverless runtime.
      if (typeof pool.on === "function") {
        pool.on("error", (err) => {
          console.error("[afaf-pg-pool] idle client error:", err?.code || err?.message || "UNKNOWN_POOL_ERROR");
        });
      }
      globalThis.__afafPgPools.set(this.databaseUrl, pool);
    }
    return pool;
  }

  async init() {
    // Strictly read-only connectivity check — NEVER auto-migrates on app startup.
    const pool = await this._getPool();
    await pool.query("SELECT 1");
    return { ok: true, engine: "postgresql" };
  }

  async run(command, payload = {}) {
    const pool = await this._getPool();

    switch (command) {
      case "init":
        await pool.query("SELECT 1");
        return { ok: true, engine: "postgresql" };

      case "system_readiness_check": {
        const ping = await pool.query("SELECT 1 AS ok");
        const [outbox, failedNotifs, failedShips, unknownPay, discrep] = await Promise.all([
          pool.query("SELECT COUNT(*)::int AS cnt FROM notifications WHERE status = 'QUEUED'"),
          pool.query("SELECT COUNT(*)::int AS cnt FROM notifications WHERE status IN ('FAILED', 'REQUIRES_REVIEW')"),
          pool.query(
            "SELECT COUNT(*)::int AS cnt FROM shipments WHERE status IN ('CREATION_FAILED', 'CREATION_PENDING', 'UNKNOWN')",
          ),
          pool.query("SELECT COUNT(*)::int AS cnt FROM payment_attempts WHERE status = 'UNKNOWN'"),
          pool.query(
            "SELECT COUNT(*)::int AS cnt FROM payment_attempts WHERE reconciliation_status IN ('MISMATCH', 'REQUIRES_REVIEW', 'MISSING_PROVIDER_TRANSACTION', 'MISSING_LOCAL_TRANSACTION')",
          ),
        ]);
        return {
          ready: ping.rows[0]?.ok === 1,
          databaseEngine: "postgresql-16-pooled",
          postgresqlVerified: true,
          checks: {
            databaseConnected: ping.rows[0]?.ok === 1,
            outboxBacklogCount: outbox.rows[0].cnt,
            failedNotificationsCount: failedNotifs.rows[0].cnt,
            failedOrPendingShipmentsCount: failedShips.rows[0].cnt,
            unknownPaymentsCount: unknownPay.rows[0].cnt,
            reconciliationDiscrepanciesCount: discrep.rows[0].cnt,
          },
        };
      }

      case "admin_staff_get_by_email": {
        const email = String(payload.email || "").trim().toLowerCase();
        const res = await pool.query(
          "SELECT id, email, full_name, password_hash, is_active FROM staff_users WHERE email = $1",
          [email],
        );
        if (res.rowCount === 0) return { staff: null };
        const row = res.rows[0];
        const rolesRes = await pool.query(
          "SELECT r.code FROM staff_user_roles sur JOIN roles r ON r.id = sur.role_id WHERE sur.staff_user_id = $1",
          [row.id],
        );
        return {
          staff: {
            id: row.id,
            email: row.email,
            fullName: row.full_name,
            passwordHash: row.password_hash,
            isActive: Boolean(row.is_active),
            roles: rolesRes.rows.map((r) => r.code),
          },
        };
      }

      case "admin_staff_sync_directory_tx":
        // Staging/Production staff accounts are managed in PostgreSQL, never auto-seeded from memory.
        return { ok: true, skippedInPostgres: true };

      case "settings_get_all": {
        const res = await pool.query(
          "SELECT key, value_json, updated_by_staff_id, updated_at FROM store_settings ORDER BY key ASC",
        );
        return { settings: res.rows.map((r) => ({ ...r, value: r.value_json })) };
      }

      case "notif_claim_batch_tx": {
        const limit = Math.min(Math.max(1, Number(payload.limit || 10)), 50);
        const dryRun = Boolean(payload.dryRun);
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const sel = await client.query(
            "SELECT * FROM notifications WHERE status = 'QUEUED' AND (next_retry_at IS NULL OR next_retry_at <= NOW()) ORDER BY created_at ASC LIMIT $1 FOR UPDATE SKIP LOCKED",
            [limit],
          );
          const claimed = sel.rows;
          if (!dryRun) {
            for (const row of claimed) {
              // Strictly matches notifications_status_check ('SENDING', not 'PROCESSING')
              await client.query("UPDATE notifications SET status = 'SENDING', updated_at = NOW() WHERE id = $1", [
                row.id,
              ]);
            }
          }
          await client.query("COMMIT");
          return { claimed, dryRun };
        } catch (err) {
          try {
            await client.query("ROLLBACK");
          } catch {
            // Ignore rollback errors if connection already dropped
          }
          throw err;
        } finally {
          client.release();
        }
      }

      default: {
        const handlers = [
          handleCoreCatalogGeo,
          handleOrders,
          handlePayments,
          handleShippingNotif,
          handleAdminReports,
          handleStatelessStore,
        ];
        for (const handler of handlers) {
          const out = await handler(command, payload, pool);
          if (out !== undefined && out !== null) {
            return out;
          }
        }
        throw new PgEngineError(
          "PG_COMMAND_NOT_YET_PORTED",
          `PostgreSQL handler for command '${command}' is not yet ported from sqlite_tx_worker.py (see docs/VERCEL_COMPATIBILITY_AUDIT.md)`,
          501,
        );
      }
    }
  }
}
