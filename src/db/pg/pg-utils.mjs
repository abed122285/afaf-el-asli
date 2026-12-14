/**
 * Shared PostgreSQL helpers for AFAF EL ASLI transactional handlers.
 */
import crypto from "node:crypto";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

/**
 * Preserves valid UUIDs verbatim; maps legacy non-UUID string IDs
 * deterministically to a valid RFC-4122 v4-formatted UUID so PostgreSQL
 * UUID columns never fail on test/legacy identifiers.
 */
export function normalizeUuid(value) {
  if (!value) return crypto.randomUUID();
  const str = String(value).trim();
  if (UUID_RE.test(str)) return str.toLowerCase();
  const hash = crypto.createHash("sha256").update(`afaf-uuid:${str}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function utcNowIso() {
  return new Date().toISOString();
}

export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    if (result && result.error && result.statusCode) {
      await client.query("ROLLBACK");
      return result;
    }
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore rollback failure on closed connection
    }
    throw err;
  } finally {
    client.release();
  }
}
