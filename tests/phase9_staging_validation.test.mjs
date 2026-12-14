import test from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";

import { CatalogRepository } from "../src/lib/catalog/repository.mjs";
import { ROLES } from "../src/lib/security/rbac.mjs";
import { createFoundationApp } from "../src/server/app.mjs";

test("Phase 9 Security: Secure cookie flag auto-enforced in staging/production & explicit CORS allowlist", async () => {
  const prevAppEnv = process.env.APP_ENV;
  const prevCors = process.env.CORS_ALLOWED_ORIGINS;
  const dbPath = join(tmpdir(), `afaf-p9-sec-${randomBytes(6).toString("hex")}.sqlite`);
  const server = createFoundationApp({
    catalogRepository: new CatalogRepository(),
    staffDirectory: [
      {
        id: "staff-p9-1",
        email: "p9.owner@afaf-test.local",
        fullName: "P9 Owner",
        plainPasswordForTest: "P9StrongPass#2026!",
        isActive: true,
        roles: [ROLES.OWNER_SUPER_ADMIN],
      },
    ],
    dbPath,
  });

  process.env.APP_ENV = "staging";
  process.env.CORS_ALLOWED_ORIGINS = "https://staging.afafelasli.dz";
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Login under APP_ENV=staging must emit Secure cookie + HSTS header automatically
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://staging.afafelasli.dz",
      },
      body: JSON.stringify({ email: "p9.owner@afaf-test.local", password: "P9StrongPass#2026!" }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get("set-cookie") || "";
    assert.match(setCookie, /;\s*HttpOnly/i);
    assert.match(setCookie, /;\s*Secure/i);
    assert.match(loginRes.headers.get("strict-transport-security") || "", /max-age=31536000/);
    assert.equal(loginRes.headers.get("access-control-allow-origin"), "https://staging.afafelasli.dz");
    assert.equal(loginRes.headers.get("vary"), "Origin");

    // Untrusted origin must NOT receive Access-Control-Allow-Origin
    const evilRes = await fetch(`${base}/api/health`, {
      headers: { Origin: "https://evil.example" },
    });
    assert.equal(evilRes.status, 200);
    assert.equal(evilRes.headers.get("access-control-allow-origin"), null);
  } finally {
    process.env.APP_ENV = prevAppEnv;
    if (prevCors === undefined) delete process.env.CORS_ALLOWED_ORIGINS;
    else process.env.CORS_ALLOWED_ORIGINS = prevCors;
    await new Promise((resolve) => server.close(resolve));
    for (const suffix of ["", "-wal", "-shm"]) rmSync(`${dbPath}${suffix}`, { force: true });
  }
});

test("Phase 9 Reliability: /api/ready fails (503) when DB is unreachable & durable outbox survives restart", async () => {
  // 1. Unreachable DB path -> /api/ready MUST return 503 (never false 200)
  const badServer = createFoundationApp({
    catalogRepository: new CatalogRepository(),
    dbPath: "/nonexistent_root_dir_p9/cannot_open.sqlite",
  });
  await new Promise((resolve) => badServer.listen(0, "127.0.0.1", resolve));
  const badPort = badServer.address().port;
  try {
    const res = await fetch(`http://127.0.0.1:${badPort}/api/ready`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.ready, false);
  } finally {
    await new Promise((resolve) => badServer.close(resolve));
  }

  // 2. Durable outbox survives server stop & restart on persistent DB
  const sharedDb = join(tmpdir(), `afaf-p9-restart-${randomBytes(6).toString("hex")}.sqlite`);
  const s1 = createFoundationApp({ catalogRepository: new CatalogRepository(), dbPath: sharedDb });
  try {
    await s1.checkoutService.ensureInitialized();
    await s1.notificationService.enqueueTransactional({
      eventType: "ORDER_CREATED",
      channel: "EMAIL",
      locale: "ar",
      recipient: "restart-test@afaf-test.local",
      templateCode: "ORDER_CREATED",
      variables: { orderReference: "AFAF-RESTART-1", totalDzd: "12 500 DZD" },
      idempotencyKey: "p9-restart-idem-1",
    });
  } finally {
    // Simulate process stop (server1 closed)
    s1.close();
  }

  // Start second independent server instance pointing to same persistent DB
  const s2 = createFoundationApp({ catalogRepository: new CatalogRepository(), dbPath: sharedDb });
  await new Promise((resolve) => s2.listen(0, "127.0.0.1", resolve));
  try {
    const readyRes = await fetch(`http://127.0.0.1:${s2.address().port}/api/ready`);
    assert.equal(readyRes.status, 200);
    const readyBody = await readyRes.json();
    assert.equal(readyBody.checks.outboxBacklogCount, 1);
  } finally {
    await new Promise((resolve) => s2.close(resolve));
    for (const suffix of ["", "-wal", "-shm"]) rmSync(`${sharedDb}${suffix}`, { force: true });
  }
});

test("Phase 9 Deployment Runtime: graceful SIGTERM shutdown emits structured logs & exits cleanly (code 0)", async () => {
  const child = spawn(process.execPath, ["src/server/start.mjs"], {
    env: { ...process.env, PORT: "3469", HOST: "127.0.0.1", APP_ENV: "development" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  child.stdout.on("data", (d) => {
    stdout += d.toString();
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Server failed to start within 4s")), 4000);
    child.stdout.on("data", () => {
      if (stdout.includes("SERVER_STARTED")) {
        clearTimeout(timer);
        resolve();
      }
    });
  });

  const health = await fetch("http://127.0.0.1:3469/api/health");
  assert.equal(health.status, 200);

  child.kill("SIGTERM");
  const exitCode = await new Promise((resolve) => child.on("exit", (code) => resolve(code)));
  assert.equal(exitCode, 0);
  assert.match(stdout, /"event":"SERVER_SHUTDOWN_INITIATED"/);
  assert.match(stdout, /"event":"SERVER_SHUTDOWN_COMPLETE"/);
});
