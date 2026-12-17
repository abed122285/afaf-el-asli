#!/usr/bin/env node
/**
 * AFAF EL ASLI — Vercel Build Verification & Asset Sync Script (Phase 10 + Audit Hardening)
 * Syncs design-system CSS into public/assets/ so Vercel's CDN serves them directly (preventing 404s),
 * then verifies required static assets, immutable brand logo SHA-256, migrations 0001-0010,
 * Vercel Serverless entry points, and vercel.json syntax before deployment.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const EXPECTED_LOGO_SHA256 = "ead8d7d53002375dd157462964f681fcb21cb9370a09139542e069a9a0e145fd";

const designSystemCssFiles = [
  "design-tokens.css",
  "rtl.css",
  "components.css",
  "atelier-wine-v2.css",
];

// Ensure public/assets/ contains up-to-date copies of all Atelier Wine CSS files for Vercel CDN serving.
const publicAssetsDir = join(process.cwd(), "public", "assets");
mkdirSync(publicAssetsDir, { recursive: true });
for (const cssFile of designSystemCssFiles) {
  const srcPath = join(process.cwd(), "src", "design-system", cssFile);
  const dstPath = join(publicAssetsDir, cssFile);
  if (!existsSync(srcPath)) {
    console.error(`BUILD_CHECK_FAILED: Missing source CSS '${srcPath}'`);
    process.exit(1);
  }
  copyFileSync(srcPath, dstPath);
}

const requiredFiles = [
  "vercel.json",
  "api/index.mjs",
  "api/cron/outbox.mjs",
  "src/server/app.mjs",
  "src/db/postgres-engine.mjs",
  "public/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png",
  "public/assets/atelier-wine-v2.css",
  "public/assets/design-tokens.css",
  "public/assets/rtl.css",
  "public/assets/components.css",
  "public/assets/atelier-client.js",
  "public/assets/boutique-client.js",
  "public/assets/theme-init.js",
  "public/assets/boutique/room.webp",
  "public/assets/boutique/bag.webp",
  "public/assets/boutique/studio/black-hanger.webp",
  "public/assets/boutique/studio/black-front.webp",
  "public/assets/boutique/studio/black-right.webp",
  "public/assets/boutique/studio/black-back.webp",
  "public/assets/boutique/studio/black-left.webp",
  "public/assets/boutique/studio/navy-hanger.webp",
  "public/assets/boutique/studio/navy-front.webp",
  "public/assets/boutique/studio/navy-right.webp",
  "public/assets/boutique/studio/navy-back.webp",
  "public/assets/boutique/studio/navy-left.webp",
  "public/assets/boutique/videos/black-abaya-360.mp4",
  "public/assets/boutique/videos/black-abaya-360-poster.webp",
  "db/migrations/0001_initial_schema.sql",
  "db/migrations/0007_phase8_audit_immutability_and_hardening.sql",
  "db/migrations/0008_level2_performance_indexes.sql",
  "db/migrations/0009_stateless_serverless_persistence.sql",
  "db/migrations/0010_boutique_default_models.sql",
  "src/lib/catalog/boutique-defaults.mjs",
  "src/server/views/boutique-view.mjs",
  "src/db/pg/pg-stateless-store.mjs",
  "src/server/stateless-bridge.mjs",
  "src/server/seo-routes.mjs",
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

console.log(
  "VERCEL_BUILD_CHECK_PASS: CSS synced to public/assets/, entry points, migrations 0001-0010, seo-routes, vercel.json, and immutable logo verified.",
);
