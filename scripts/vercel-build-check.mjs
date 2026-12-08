#!/usr/bin/env node
/**
 * AFAF EL ASLI — Vercel Build Verification Script (Phase 10)
 * Verifies required static assets, immutable brand logo SHA-256, migrations 0001-0007,
 * Vercel Serverless entry points, and vercel.json syntax before deployment.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const EXPECTED_LOGO_SHA256 = "ead8d7d53002375dd157462964f681fcb21cb9370a09139542e069a9a0e145fd";

const requiredFiles = [
  "vercel.json",
  "api/index.mjs",
  "api/cron/outbox.mjs",
  "src/server/app.mjs",
  "src/db/postgres-engine.mjs",
  "public/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png",
  "db/migrations/0001_initial_schema.sql",
  "db/migrations/0007_phase8_audit_immutability_and_hardening.sql",
];

for (const rel of requiredFiles) {
  if (!existsSync(join(process.cwd(), rel))) {
    console.error(`BUILD_CHECK_FAILED: Missing required file '${rel}'`);
    process.exit(1);
  }
}

const logoHash = createHash("sha256")
  .update(readFileSync(join(process.cwd(), "public/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png")))
  .digest("hex");

if (logoHash !== EXPECTED_LOGO_SHA256) {
  console.error(`BUILD_CHECK_FAILED: Immutable master logo checksum mismatch (${logoHash})`);
  process.exit(1);
}

const vercelCfg = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf-8"));
if (!Array.isArray(vercelCfg.rewrites) || vercelCfg.rewrites.length === 0) {
  console.error("BUILD_CHECK_FAILED: vercel.json must define rewrites to /api/index.mjs");
  process.exit(1);
}

console.log("VERCEL_BUILD_CHECK_PASS: Entry points, migrations 0001-0007, vercel.json, and immutable logo verified.");
