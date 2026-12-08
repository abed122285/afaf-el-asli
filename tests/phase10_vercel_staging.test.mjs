import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import { PostgresTransactionalEngine } from "../src/db/postgres-engine.mjs";
import vercelHandler, { resetVercelHandlerForTest } from "../api/index.mjs";
import { createOutboxCronHandler } from "../api/cron/outbox.mjs";

test("Phase 10 PostgresTransactionalEngine: enforces DATABASE_URL, TLS pooling, readiness, outbox SKIP LOCKED, and zero SQLite fallback", async () => {
  // Refuses missing or non-Postgres URL
  assert.throws(() => new PostgresTransactionalEngine({ databaseUrl: "" }), /MISSING_DATABASE_URL|valid PostgreSQL/);
  assert.throws(() => new PostgresTransactionalEngine({ databaseUrl: "sqlite:///tmp/a.db" }), /valid PostgreSQL/);

  // Verifies remote TLS & bounded serverless pool config
  const queries = [];
  const fakePool = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes("SELECT 1 AS ok")) return { rowCount: 1, rows: [{ ok: 1 }] };
      if (sql.includes("SELECT COUNT(*)::int AS cnt")) return { rowCount: 1, rows: [{ cnt: 0 }] };
      if (sql.includes("FROM audit_logs ORDER BY")) return { rowCount: 0, rows: [] };
      return { rowCount: 0, rows: [] };
    },
    async connect() {
      return {
        async query(sql) {
          queries.push(sql);
          if (sql.includes("FOR UPDATE SKIP LOCKED")) return { rowCount: 1, rows: [{ id: "notif-1" }] };
          return { rowCount: 1, rows: [] };
        },
        release() {},
      };
    },
  };

  let capturedPoolCfg = null;
  const pgEngine = new PostgresTransactionalEngine({
    databaseUrl: "postgresql://afaf_stg:secret@ep-paris.neon.tech:5432/afaf_staging",
    poolFactory: (cfg) => {
      capturedPoolCfg = cfg;
      return fakePool;
    },
  });

  const readiness = await pgEngine.run("system_readiness_check");
  assert.equal(readiness.ready, true);
  assert.equal(readiness.databaseEngine, "postgresql-16-pooled");
  assert.equal(capturedPoolCfg.ssl.rejectUnauthorized, true);
  assert.equal(capturedPoolCfg.max, 5);
  assert.equal(capturedPoolCfg.connectionTimeoutMillis, 5000);
  assert.equal(capturedPoolCfg.statement_timeout, 10000);

  const claimed = await pgEngine.run("notif_claim_batch_tx", { limit: 10 });
  assert.equal(claimed.claimed.length, 1);
  assert.ok(queries.some((q) => q.includes("FOR UPDATE SKIP LOCKED")));

  await assert.rejects(
    () => pgEngine.run("unported_command_example"),
    (err) => err.code === "PG_COMMAND_NOT_YET_PORTED" && err.statusCode === 501,
  );
});

test("Phase 10 Vercel Serverless Entry Point (api/index.mjs): fail-fast config validation & route parity without listen()", async () => {
  const prevEnv = {
    APP_ENV: process.env.APP_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    SESSION_SECRET: process.env.SESSION_SECRET,
    CSRF_SECRET: process.env.CSRF_SECRET,
    APP_BASE_URL: process.env.APP_BASE_URL,
  };

  const server = createServer((req, res) => vercelHandler(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Missing mandatory staging secrets -> clean 500 CONFIGURATION_ERROR (no stack trace leaked)
    resetVercelHandlerForTest();
    process.env.APP_ENV = "staging";
    delete process.env.DATABASE_URL;
    delete process.env.SESSION_SECRET;
    delete process.env.CSRF_SECRET;
    delete process.env.APP_BASE_URL;

    const failRes = await fetch(`${base}/api/health`);
    assert.equal(failRes.status, 500);
    const failBody = await failRes.json();
    assert.equal(failBody.error, "CONFIGURATION_ERROR");
    assert.equal("stack" in failBody, false);

    // 2. Valid development config -> serves /api/health and /ar cleanly via serverless handler
    resetVercelHandlerForTest();
    process.env.APP_ENV = "development";
    const okHealth = await fetch(`${base}/api/health`);
    assert.equal(okHealth.status, 200);
    assert.ok(okHealth.headers.get("content-security-policy"));

    const okHome = await fetch(`${base}/ar`);
    assert.equal(okHome.status, 200);
    assert.match(await okHome.text(), /<html lang="ar" dir="rtl">/);
  } finally {
    resetVercelHandlerForTest();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Phase 10 Vercel Cron Outbox Endpoint (api/cron/outbox.mjs): enforces CRON_SECRET & preserves disabled channels", async () => {
  const fakeEngine = {
    async run(cmd) {
      assert.equal(cmd, "notif_claim_batch_tx");
      return { claimed: [{ id: "n-1" }] };
    },
  };
  const handler = createOutboxCronHandler({
    dbEngine: fakeEngine,
    cronSecret: "cron-secret-at-least-16-chars-long",
  });

  const server = createServer((req, res) => handler(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const unauth = await fetch(`${base}/api/cron/outbox`);
    assert.equal(unauth.status, 401);

    const wrongMethod = await fetch(`${base}/api/cron/outbox`, { method: "DELETE" });
    assert.equal(wrongMethod.status, 405);

    const ok = await fetch(`${base}/api/cron/outbox`, {
      headers: { Authorization: "Bearer cron-secret-at-least-16-chars-long" },
    });
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.ok, true);
    assert.equal(body.claimedCount, 1);
    assert.equal(body.externalChannelsEnabled, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
