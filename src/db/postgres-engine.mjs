/**
 * AFAF EL ASLI — Serverless-Safe PostgreSQL 16+ Transactional Engine (Phase 10)
 *
 * Designed for Vercel Serverless Functions and managed PostgreSQL 16+ (Neon, Supabase, RDS, etc.):
 * - Reuses a bounded pg.Pool across warm serverless invocations (max 5 connections).
 * - Enforces TLS (rejectUnauthorized configurable via PG_SSL_REJECT_UNAUTHORIZED).
 * - Enforces connectionTimeoutMillis (5s), idleTimeoutMillis (30s), and statement_timeout (10s).
 * - NEVER auto-creates schema on startup (migrations run via scripts/pg-migrate.mjs).
 * - NEVER falls back to SQLite in staging or production.
 */

export class PgEngineError extends Error {
  constructor(code, message, statusCode = 500) {
    super(message);
    this.name = "PgEngineError";
    this.code = code;
    this.statusCode = statusCode;
  }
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

function getPoolConfig(databaseUrl) {
  const rejectUnauthorized = String(process.env.PG_SSL_REJECT_UNAUTHORIZED || "true").toLowerCase() !== "false";
  const isLocal = /localhost|127\.0\.0\.1/.test(databaseUrl);
  const ca = resolveSslCaCert(process.env);
  let connectionString = databaseUrl;
  if (!isLocal && ca) {
    try {
      const parsed = new URL(databaseUrl);
      parsed.searchParams.delete("sslmode");
      connectionString = parsed.toString();
    } catch {
      connectionString = databaseUrl;
    }
  }
  const ssl = isLocal ? false : ca ? { rejectUnauthorized, ca } : { rejectUnauthorized };
  return {
    connectionString,
    max: Math.min(Number(process.env.PG_POOL_MAX || 5), 10),
    idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS || 30000),
    connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 5000),
    statement_timeout: Number(process.env.PG_STATEMENT_TIMEOUT_MS || 10000),
    ssl,
  };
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
    if (!globalThis.__afafPgPool) {
      let pgMod;
      try {
        pgMod = await import("pg");
      } catch {
        throw new PgEngineError("PG_DRIVER_MISSING", "PostgreSQL driver 'pg' is not installed", 500);
      }
      const Pool = pgMod.Pool || pgMod.default?.Pool;
      globalThis.__afafPgPool = new Pool(this.poolConfig);
    }
    return globalThis.__afafPgPool;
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
          pool.query("SELECT COUNT(*)::int AS cnt FROM notifications WHERE status IN ('QUEUED', 'RETRY_SCHEDULED')"),
          pool.query("SELECT COUNT(*)::int AS cnt FROM notifications WHERE status IN ('FAILED', 'REQUIRES_REVIEW')"),
          pool.query("SELECT COUNT(*)::int AS cnt FROM shipments WHERE status IN ('CREATION_FAILED', 'CREATION_PENDING', 'UNKNOWN')"),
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

      case "admin_staff_list": {
        const res = await pool.query(
          "SELECT id, email, full_name, is_active, mfa_enabled, last_login_at, created_at FROM staff_users ORDER BY created_at DESC LIMIT 200",
        );
        return { staff: res.rows };
      }

      case "audit_log_list": {
        const limit = Math.min(Number(payload.limit || 50), 200);
        const offset = Math.max(Number(payload.offset || 0), 0);
        const [rows, total] = await Promise.all([
          pool.query("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1 OFFSET $2", [limit, offset]),
          pool.query("SELECT COUNT(*)::int AS cnt FROM audit_logs"),
        ]);
        return { total: total.rows[0].cnt, limit, offset, events: rows.rows };
      }

      case "settings_get_all": {
        const res = await pool.query("SELECT key, value_json, updated_by_staff_id, updated_at FROM store_settings ORDER BY key ASC");
        return { settings: res.rows.map((r) => ({ ...r, value: r.value_json })) };
      }

      case "notif_claim_batch_tx": {
        const limit = Math.min(Number(payload.limit || 10), 50);
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const sel = await client.query(
            "SELECT * FROM notifications WHERE status IN ('QUEUED', 'RETRY_SCHEDULED') AND (next_retry_at IS NULL OR next_retry_at <= NOW()) ORDER BY created_at ASC LIMIT $1 FOR UPDATE SKIP LOCKED",
            [limit],
          );
          const claimed = sel.rows;
          for (const row of claimed) {
            await client.query("UPDATE notifications SET status = 'PROCESSING', updated_at = NOW() WHERE id = $1", [row.id]);
          }
          await client.query("COMMIT");
          return { claimed };
        } catch (err) {
          await client.query("ROLLBACK");
          throw err;
        } finally {
          client.release();
        }
      }

      default:
        throw new PgEngineError(
          "PG_COMMAND_NOT_YET_PORTED",
          `PostgreSQL handler for command '${command}' is not yet ported from sqlite_tx_worker.py (see docs/VERCEL_COMPATIBILITY_AUDIT.md)`,
          501,
        );
    }
  }
}
