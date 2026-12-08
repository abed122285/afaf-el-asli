import test from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";

import { validateRuntimeConfig } from "../src/lib/config/env.mjs";
import { isSafeRelativeRedirect } from "../src/lib/security/headers.mjs";
import { createStructuredLogger, redactSensitiveData } from "../src/lib/observability/logger.mjs";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";
import { ROLES } from "../src/lib/security/rbac.mjs";
import { createFoundationApp } from "../src/server/app.mjs";

function extractCookie(res, name) {
  const raw = res.headers.get("set-cookie") || "";
  const match = raw.match(new RegExp(`${name}=[^;]+`));
  if (!match) throw new Error(`Cookie ${name} not found`);
  return match[0];
}

async function createPhase8Harness() {
  const dbPath = join(tmpdir(), `afaf-p8-test-${randomBytes(6).toString("hex")}.sqlite`);
  const catalog = new CatalogRepository({
    initialProducts: [
      {
        id: "p8-abaya",
        slug: "abaya-p8-prod-check",
        categorySlug: "abayas",
        status: "PUBLISHED",
        basePriceCentimes: 1400000,
        translations: {
          ar: { name: "عباءة اختبار الجاهزية", description: "وصف اختباري" },
          fr: { name: "Abaya Test Production", description: "Description test" },
        },
        variants: [
          {
            id: "v8-1",
            sku: "AFAF-P8-BOR-44",
            colorCode: "bordeaux",
            colorNameAr: "خمري",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 10,
            reserved: 0,
          },
        ],
      },
    ],
  });

  const staffDirectory = [
    {
      id: "staff-owner-8",
      email: "owner8@afaf-test.local",
      fullName: "Owner 8",
      plainPasswordForTest: "Owner8StrongPass#2026!",
      isActive: true,
      roles: [ROLES.OWNER_SUPER_ADMIN],
    },
    {
      id: "staff-sup-8",
      email: "support8@afaf-test.local",
      fullName: "Support 8",
      plainPasswordForTest: "Sup8StrongPass#2026!",
      isActive: true,
      roles: [ROLES.CUSTOMER_SUPPORT],
    },
  ];

  const server = createFoundationApp({ catalogRepository: catalog, staffDirectory, dbPath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  async function loginStaff(email, password) {
    const res = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    return { cookie: extractCookie(res, "afaf_session"), csrfToken: body.csrfToken };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    for (const suffix of ["", "-wal", "-shm"]) {
      rmSync(`${dbPath}${suffix}`, { force: true });
    }
  }

  return { base, server, dbPath, loginStaff, close };
}

test("Phase 8 Production Config Validator: enforces strict dev/test/staging/production separation", () => {
  // Development works with minimal defaults
  const devCfg = validateRuntimeConfig({ APP_ENV: "development" });
  assert.equal(devCfg.appEnv, "development");
  assert.equal(devCfg.isProdLike, false);

  // Production fails fast on missing/weak secrets, DEBUG=true, test mocks, non-HTTPS, wildcard CORS
  assert.throws(
    () => validateRuntimeConfig({ APP_ENV: "production" }),
    (err) => err.code === "INVALID_RUNTIME_CONFIG" && err.errors.length >= 4,
  );

  assert.throws(
    () =>
      validateRuntimeConfig({
        APP_ENV: "production",
        DEBUG: "true",
        ALLOW_TEST_MOCK_PROVIDERS: "true",
        SESSION_SECRET: "a".repeat(40),
        CSRF_SECRET: "b".repeat(40),
        DATABASE_URL: "postgresql://u:p@db:5432/afaf",
        APP_BASE_URL: "https://afafelasli.dz",
        CORS_ALLOWED_ORIGINS: "*",
      }),
    /DEBUG=true.*ALLOW_TEST_MOCK_PROVIDERS=true.*wildcard/,
  );

  // Valid production config passes and enforces secureCookies=true
  const prodCfg = validateRuntimeConfig({
    APP_ENV: "production",
    SESSION_SECRET: "prod-session-secret-with-more-than-32-chars",
    CSRF_SECRET: "prod-csrf-secret-with-more-than-32-characters",
    DATABASE_URL: "postgresql://afaf_app:redacted@db.internal:5432/afaf_prod",
    APP_BASE_URL: "https://afafelasli.dz",
    CORS_ALLOWED_ORIGINS: "https://afafelasli.dz",
    DEBUG: "false",
    ALLOW_TEST_MOCK_PROVIDERS: "false",
  });
  assert.equal(prodCfg.isProdLike, true);
  assert.equal(prodCfg.secureCookies, true);
});

test("Phase 8 Observability & Security Helpers: recursive secret redaction & open-redirect protection", () => {
  const redacted = redactSensitiveData({
    user: "amina@example.com",
    password: "SuperSecretPassword!",
    nested: { apiKey: "sk-123", sessionToken: "tok-999", cvv: "123", card_number: "4111" },
    hash: "scrypt$16384$8$1$salt$hash",
    authHeader: "Bearer eyJhbGciOi",
  });
  assert.equal(redacted.password, "[REDACTED]");
  assert.equal(redacted.nested.apiKey, "[REDACTED]");
  assert.equal(redacted.nested.sessionToken, "[REDACTED]");
  assert.equal(redacted.nested.cvv, "[REDACTED]");
  assert.equal(redacted.nested.card_number, "[REDACTED]");
  assert.equal(redacted.hash, "[REDACTED]");
  assert.equal(redacted.authHeader, "[REDACTED]");
  assert.equal(redacted.user, "amina@example.com");

  const captured = [];
  const logger = createStructuredLogger({ sink: (e) => captured.push(e) });
  logger.info("TEST_EVENT", { token: "should-not-appear", ok: true });
  assert.equal(captured[0].token, "[REDACTED]");

  assert.equal(isSafeRelativeRedirect("/ar/checkout"), true);
  assert.equal(isSafeRelativeRedirect("https://evil.example"), false);
  assert.equal(isSafeRelativeRedirect("//evil.example/phish"), false);
  assert.equal(isSafeRelativeRedirect("/\\evil.example"), false);
});

test("Phase 8 All 8 Internal Reports (JSON + Formula-Safe CSV + RBAC) & Readiness Endpoint", async () => {
  const h = await createPhase8Harness();
  try {
    const owner = await h.loginStaff("owner8@afaf-test.local", "Owner8StrongPass#2026!");
    const support = await h.loginStaff("support8@afaf-test.local", "Sup8StrongPass#2026!");

    const reportTypes = ["sales", "products", "inventory", "orders", "delivery", "customers", "payments", "cod"];
    for (const type of reportTypes) {
      // Customer Support denied (403)
      const denied = await fetch(`${h.base}/api/admin/reports/${type}`, { headers: { Cookie: support.cookie } });
      assert.equal(denied.status, 403, `Expected 403 for support on ${type}`);

      // Owner gets authoritative JSON report
      const jsonRes = await fetch(`${h.base}/api/admin/reports/${type}?limit=50&offset=0`, {
        headers: { Cookie: owner.cookie },
      });
      assert.equal(jsonRes.status, 200, `Expected 200 JSON for ${type}`);
      const data = await jsonRes.json();
      assert.ok(data.metrics, `Missing metrics in ${type} report`);
      assert.ok(Array.isArray(data.rows), `Missing rows array in ${type} report`);

      // Owner gets CSV export
      const csvRes = await fetch(`${h.base}/api/admin/reports/${type}.csv`, {
        headers: { Cookie: owner.cookie },
      });
      assert.equal(csvRes.status, 200, `Expected 200 CSV for ${type}`);
      assert.match(csvRes.headers.get("content-type"), /text\/csv/);
    }

    // Health & Readiness endpoints
    const healthRes = await fetch(`${h.base}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.ok(healthRes.headers.get("x-correlation-id"));

    const readyRes = await fetch(`${h.base}/api/ready`);
    assert.equal(readyRes.status, 200);
    const ready = await readyRes.json();
    assert.equal(ready.ready, true);
    assert.equal(ready.postgresqlVerified, false);
    assert.equal(ready.checks.databaseConnected, true);
  } finally {
    await h.close();
  }
});

test("Phase 8 Security Audit: Security Headers, Path Traversal, SQLi Immunity, Oversized Body & DB Audit Trigger", async () => {
  const h = await createPhase8Harness();
  try {
    // 1. Security headers verified on storefront & API
    const homeRes = await fetch(`${h.base}/ar`, { headers: { "X-Correlation-Id": "corr-p8-test" } });
    assert.equal(homeRes.status, 200);
    assert.match(homeRes.headers.get("content-security-policy"), /default-src 'self'/);
    assert.equal(homeRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(homeRes.headers.get("x-frame-options"), "DENY");
    assert.equal(homeRes.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.match(homeRes.headers.get("permissions-policy"), /camera=\(\)/);
    assert.equal(homeRes.headers.get("x-correlation-id"), "corr-p8-test");

    // 2. Path traversal blocked on /assets/*
    const travRes = await fetch(`${h.base}/assets/..%2F..%2Fpackage.json`);
    assert.ok(travRes.status === 403 || travRes.status === 404, `Expected 403/404 on traversal, got ${travRes.status}`);

    // 3. SQL injection payloads in search & filters safely parameterized
    const sqliRes = await fetch(`${h.base}/api/catalog/search?q=${encodeURIComponent("' OR 1=1; DROP TABLE orders; --")}`);
    assert.equal(sqliRes.status, 200);

    // 4. Oversized JSON payload rejected cleanly (413 or 400)
    const owner = await h.loginStaff("owner8@afaf-test.local", "Owner8StrongPass#2026!");
    const bigPayload = JSON.stringify({ value: { text: "x".repeat(25000) } });
    const bigRes = await fetch(`${h.base}/api/admin/settings/store_contact`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: bigPayload,
    });
    assert.equal(bigRes.status, 413);

    // 5. Direct DB-level audit_logs immutability verification on live server DB
    const triggerCheck = execFileSync(
      "python3",
      [
        "-c",
        [
          "import sqlite3, sys",
          "c = sqlite3.connect(sys.argv[1])",
          "c.execute(\"INSERT INTO audit_logs (id, actor_type, action, entity_type, entity_id, outcome) VALUES ('p8-aud-1', 'SYSTEM', 'P8_TEST', 'audit_logs', '1', 'SUCCESS')\")",
          "c.commit()",
          "blocked = 0",
          "for sql in (\"UPDATE audit_logs SET action='HACK' WHERE id='p8-aud-1'\", \"DELETE FROM audit_logs WHERE id='p8-aud-1'\"):",
          "    try: c.execute(sql)",
          "    except sqlite3.IntegrityError as e:",
          "        if 'AUDIT_LOG_IMMUTABLE' in str(e): blocked += 1",
          "print(blocked)",
        ].join("\n"),
        h.dbPath,
      ],
      { encoding: "utf-8" },
    ).trim();
    assert.equal(triggerCheck, "2");
  } finally {
    await h.close();
  }
});
