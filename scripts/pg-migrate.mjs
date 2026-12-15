#!/usr/bin/env node
/**
 * AFAF EL ASLI — Controlled, Idempotent PostgreSQL 16+ Migration Runner (Phase 10 + Level 2)
 *
 * Applies db/migrations/0001..0008 in strict numerical order inside transactions,
 * tracking applied versions in `schema_migrations`.
 * - Safe to re-run (skips already-applied migrations).
 * - Never executes destructive rollbacks automatically.
 * - Requires explicit DATABASE_URL pointing to PostgreSQL 16+.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = join(__dirname, "..", "db", "migrations");

export const MIGRATION_FILES = [
  "0001_initial_schema.sql",
  "0002_phase3_inventory_cart_wishlist.sql",
  "0003_phase4_checkout_orders_algeria.sql",
  "0004_phase5_payments_reconciliation.sql",
  "0005_phase6_shipments_notifications.sql",
  "0006_phase7_admin_reviews_cms_audit.sql",
  "0007_phase8_audit_immutability_and_hardening.sql",
  "0008_level2_performance_indexes.sql",
  "0009_stateless_serverless_persistence.sql",
  "0010_boutique_default_models.sql",
];

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !databaseUrl.startsWith("postgres")) {
    console.error("ERROR: DATABASE_URL (postgresql://...) is required to run migrations.");
    process.exit(1);
  }
  const { Client } = await import("pg");
  const isLocal = /localhost|127\.0\.0\.1/.test(databaseUrl);
  const rejectUnauthorized = String(process.env.PG_SSL_REJECT_UNAUTHORIZED || "true").toLowerCase() !== "false";

  let connectionString = databaseUrl;
  if (!isLocal) {
    try {
      const parsed = new URL(databaseUrl);
      parsed.searchParams.delete("sslmode");
      connectionString = parsed.toString();
    } catch {
      connectionString = databaseUrl;
    }
  }

  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 10000,
    ssl: isLocal ? false : { rejectUnauthorized },
  });

  await client.connect();
  try {
    const ver = await client.query("SELECT version()");
    console.log("Connected to:", ver.rows[0].version);

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const appliedRes = await client.query("SELECT version FROM schema_migrations");
    const applied = new Set(appliedRes.rows.map((r) => r.version));

    for (const filename of MIGRATION_FILES) {
      if (applied.has(filename)) {
        console.log(`SKIP (already applied): ${filename}`);
        continue;
      }
      const sql = readFileSync(join(MIGRATIONS_DIR, filename), "utf-8");
      console.log(`APPLYING: ${filename}`);
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [filename]);
      console.log(`APPLIED: ${filename}`);
    }

    console.log("PASS: All migrations 0001-0010 are up to date.");
  } finally {
    await client.end();
  }
}

const isDirectExecution = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectExecution) {
  main().catch((err) => {
    console.error("MIGRATION_FAILED:", err.message);
    process.exit(1);
  });
}
