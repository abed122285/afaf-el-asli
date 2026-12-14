import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { createRequestHandler } from "../src/server/app.mjs";
import { getPoolConfig, PostgresTransactionalEngine } from "../src/db/postgres-engine.mjs";
import { MIGRATION_FILES } from "../scripts/pg-migrate.mjs";
import { validateRuntimeConfig } from "../src/lib/config/env.mjs";
import { isSafeExternalUrl, sanitizeHexColor } from "../src/lib/security/headers.mjs";

const PROJECT_ROOT = process.cwd();

test("Audit Fix 1 (CRITICAL): vercel.json has no /assets self-rewrite, includes CSS/i18n files, and public/assets has all 4 CSS files", () => {
  const vercelCfg = JSON.parse(readFileSync(join(PROJECT_ROOT, "vercel.json"), "utf8"));
  assert.equal(
    vercelCfg.rewrites.some((r) => r.source === "/assets/(.*)"),
    false,
    "vercel.json must not contain redundant /assets/(.*) self-rewrite",
  );
  assert.ok(vercelCfg.functions?.["api/index.mjs"]?.includeFiles, "api/index.mjs should declare includeFiles");
  for (const cssFile of ["atelier-wine-v2.css", "design-tokens.css", "rtl.css", "components.css"]) {
    assert.ok(existsSync(join(PROJECT_ROOT, "public", "assets", cssFile)), `Missing public/assets/${cssFile}`);
  }
});

test("Audit Fix 2 (CRITICAL): scripts/pg-migrate.mjs includes 0008_level2_performance_indexes.sql & 0008 uses valid notifications status", () => {
  assert.ok(MIGRATION_FILES.includes("0008_level2_performance_indexes.sql"));
  const sql0008 = readFileSync(join(PROJECT_ROOT, "db", "migrations", "0008_level2_performance_indexes.sql"), "utf8");
  assert.equal(sql0008.includes("RETRY_SCHEDULED"), false, "0008 must not reference invalid RETRY_SCHEDULED status");
  assert.ok(sql0008.includes("WHERE status = 'QUEUED'"));
});

test("Audit Fix 3 (CRITICAL): pg-orders.mjs uses valid TIMESTAMPTZ ('infinity'::timestamptz) instead of 'DISABLED_MANUAL_COD'", () => {
  const pgOrdersSrc = readFileSync(join(PROJECT_ROOT, "src", "db", "pg", "pg-orders.mjs"), "utf8");
  assert.equal(pgOrdersSrc.includes("'DISABLED_MANUAL_COD'"), false);
  assert.ok(pgOrdersSrc.includes("'infinity'::timestamptz"));
});

test("Audit Fix 4 (CRITICAL & HIGH): PostgresTransactionalEngine uses valid 'SENDING' status, supports dryRun, strips sslmode, and omits session startup params on Supavisor :6543", async () => {
  const poolCfg6543 = getPoolConfig(
    "postgresql://postgres.ref:pass@aws-0-eu-west-3.pooler.supabase.com:6543/postgres?sslmode=require",
  );
  assert.equal(poolCfg6543.connectionString.includes("sslmode="), false);
  assert.equal("statement_timeout" in poolCfg6543, false);
  assert.equal("idle_in_transaction_session_timeout" in poolCfg6543, false);
  assert.ok(poolCfg6543.query_timeout >= 15000);

  const queries = [];
  const fakePool = {
    async connect() {
      return {
        async query(sql) {
          queries.push(sql);
          if (sql.includes("FOR UPDATE SKIP LOCKED")) return { rowCount: 1, rows: [{ id: "notif-99" }] };
          return { rowCount: 1, rows: [] };
        },
        release() {},
      };
    },
  };
  const engine = new PostgresTransactionalEngine({
    databaseUrl: "postgresql://user:pass@aws-0-eu-west-3.pooler.supabase.com:6543/postgres",
    poolFactory: () => fakePool,
  });

  // dryRun: true should NOT execute UPDATE
  const dryRes = await engine.run("notif_claim_batch_tx", { limit: 5, dryRun: true });
  assert.equal(dryRes.claimed.length, 1);
  assert.equal(dryRes.dryRun, true);
  assert.equal(queries.some((q) => q.includes("UPDATE notifications")), false);

  // dryRun: false should set status = 'SENDING' (never 'PROCESSING')
  queries.length = 0;
  const liveRes = await engine.run("notif_claim_batch_tx", { limit: 5, dryRun: false });
  assert.equal(liveRes.claimed.length, 1);
  assert.ok(queries.some((q) => q.includes("status = 'SENDING'")));
  assert.equal(queries.some((q) => q.includes("PROCESSING")), false);
  assert.equal(queries.some((q) => q.includes("RETRY_SCHEDULED")), false);
});

test("Audit Fix 5 (HIGH & MEDIUM): Server security hardening — prototype lookup, malformed cookie, checkout CSRF, customer auth form actions, Host injection on /robots.txt, HSTS behind proxy", async () => {
  const handler = createRequestHandler({
    sessionSecret: "a".repeat(40),
    csrfSecret: "b".repeat(40),
  });
  const server = createServer((req, res) => handler(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Prototype lookup /assets/vendor/constructor -> 404 (not 500 ENOENT)
    const protoRes = await fetch(`${base}/assets/vendor/constructor`);
    assert.equal(protoRes.status, 404);

    // 2. Malformed percent-encoded cookie -> 200 (no URIError crash)
    const badCookieRes = await fetch(`${base}/api/health`, {
      headers: { Cookie: "afaf_guest_cart=%E0%A4%A; broken=%ZZ" },
    });
    assert.equal(badCookieRes.status, 200);

    // 3. Checkout page includes non-empty CSRF meta token
    const checkoutRes = await fetch(`${base}/ar/checkout`);
    assert.equal(checkoutRes.status, 200);
    const checkoutHtml = await checkoutRes.text();
    assert.match(checkoutHtml, /<meta name="csrf-token" content="[0-9a-f]{32,}">/);

    // 4. Customer login & register forms point to /api/customer/auth/* (not /api/auth/customer/*)
    const loginHtml = await (await fetch(`${base}/ar/account/login`)).text();
    assert.ok(loginHtml.includes('action="/api/customer/auth/login"'));
    assert.equal(loginHtml.includes('action="/api/auth/customer/login"'), false);

    const regHtml = await (await fetch(`${base}/fr/account/register`)).text();
    assert.ok(regHtml.includes('action="/api/customer/auth/register"'));
    assert.equal(regHtml.includes('action="/api/auth/customer/register"'), false);

    // 5. /robots.txt ignores untrusted X-Forwarded-Host injection
    const robotsRes = await fetch(`${base}/robots.txt`, {
      headers: { "X-Forwarded-Host": "evil.example.com" },
    });
    assert.equal(robotsRes.status, 200);
    const robotsTxt = await robotsRes.text();
    assert.equal(robotsTxt.includes("evil.example.com"), false);

    // 6. HSTS & canonical CSP applied when x-forwarded-proto: https
    const httpsProxyRes = await fetch(`${base}/api/health`, {
      headers: { "x-forwarded-proto": "https" },
    });
    assert.equal(httpsProxyRes.status, 200);
    assert.match(httpsProxyRes.headers.get("strict-transport-security") || "", /max-age=31536000/);
    assert.match(httpsProxyRes.headers.get("content-security-policy") || "", /fonts\.googleapis\.com/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Audit Fix 6 (MEDIUM): env.mjs validates VERCEL=1, distinct secrets, and URL/hex sanitizers reject XSS payloads", () => {
  assert.throws(
    () =>
      validateRuntimeConfig({
        APP_ENV: "staging",
        DATABASE_URL: "postgresql://u:p@host/db",
        APP_BASE_URL: "https://afaf-el-asli-staging.vercel.app",
        SESSION_SECRET: "x".repeat(40),
        CSRF_SECRET: "x".repeat(40),
      }),
    /distinct values/,
  );

  assert.equal(isSafeExternalUrl("javascript:alert(1)"), false);
  assert.equal(isSafeExternalUrl("https://yalidine.com/track/123"), true);
  assert.equal(sanitizeHexColor("#64283E"), "#64283E");
  assert.equal(sanitizeHexColor("red;background-image:url(x)"), "#64283E");
});
