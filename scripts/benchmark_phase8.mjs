#!/usr/bin/env node
/**
 * AFAF EL ASLI — Reproducible Phase 8 Performance & Load Baseline Benchmark
 * Runs against an isolated, explicitly labeled NON-PRODUCTION test dataset.
 * Measures actual p50, p95, p99 latency, throughput (req/s), error rate, and heap memory.
 */
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";

import { CatalogRepository } from "../src/lib/catalog/repository.mjs";
import { ROLES } from "../src/lib/security/rbac.mjs";
import { createFoundationApp } from "../src/server/app.mjs";

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function benchEndpoint(label, iterations, fn) {
  const latencies = [];
  let errors = 0;
  const tStart = performance.now();
  for (let i = 0; i < iterations; i += 1) {
    const t0 = performance.now();
    try {
      const ok = await fn(i);
      if (!ok) errors += 1;
    } catch {
      errors += 1;
    }
    latencies.push(performance.now() - t0);
  }
  const totalMs = performance.now() - tStart;
  latencies.sort((a, b) => a - b);
  return {
    endpoint: label,
    requests: iterations,
    errors,
    errorRatePct: Number(((errors / iterations) * 100).toFixed(2)),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    throughputRps: Number(((iterations / totalMs) * 1000).toFixed(1)),
  };
}

async function main() {
  const dbPath = join(tmpdir(), `afaf-p8-bench-${randomBytes(6).toString("hex")}.sqlite`);
  // Non-production synthetic benchmark dataset: 40 products, 160 variants
  const products = [];
  for (let i = 1; i <= 40; i += 1) {
    const isAbaya = i <= 30;
    const variants = [];
    const sizes = isAbaya ? [42, 44, 46, 48] : [null, null, null, null];
    const colors = [
      ["bordeaux", "خمري", "Bordeaux"],
      ["black", "أسود", "Noir"],
      ["taupe", "رمادي دافئ", "Taupe"],
      ["navy", "كحلي", "Marine"],
    ];
    for (let j = 0; j < 4; j += 1) {
      variants.push({
        id: `bench-v-${i}-${j}`,
        sku: `BENCH-${i}-${j}`,
        colorCode: colors[j][0],
        colorNameAr: colors[j][1],
        colorNameFr: colors[j][2],
        abayaSize: sizes[j],
        onHand: 50,
        reserved: 0,
      });
    }
    products.push({
      id: `bench-p-${i}`,
      slug: `bench-${isAbaya ? "abaya" : "hijab"}-${i}`,
      categorySlug: isAbaya ? "abayas" : "hijabs",
      status: "PUBLISHED",
      basePriceCentimes: isAbaya ? 1100000 + i * 10000 : 250000 + i * 5000,
      translations: {
        ar: { name: `${isAbaya ? "عباءة اختبار" : "حجاب اختبار"} ${i}`, description: "بيانات اختبار أداء غير إنتاجية" },
        fr: { name: `${isAbaya ? "Abaya Benchmark" : "Hijab Benchmark"} ${i}`, description: "Données test performance" },
      },
      variants,
    });
  }

  const staffDirectory = [
    {
      id: "bench-owner",
      email: "bench.owner@afaf-test.local",
      fullName: "Benchmark Owner",
      plainPasswordForTest: "BenchOwnerPass#2026!",
      isActive: true,
      roles: [ROLES.OWNER_SUPER_ADMIN],
    },
  ];

  const server = createFoundationApp({ catalogRepository: new CatalogRepository({ initialProducts: products }), staffDirectory, dbPath });
  await server.checkoutService.ensureInitialized();
  await server.checkoutService.importVerifiedCommunes([
    { code: "1601", wilayaCode: "16", nameAr: "الجزائر الوسطى", nameFr: "Alger Centre", datasetSource: "Bench", datasetVersion: "BENCH" },
  ]);
  await server.checkoutService.configureDeliveryProvider({
    actorStaff: { sub: "bench-owner", isActive: true, roles: [ROLES.OWNER_SUPER_ADMIN] },
    provider: { code: "bench_courier", name: "Bench Courier", supportsHome: true, supportsStopDesk: false, isActive: true },
    zones: [{ wilayaCode: "16", communeCode: "1601", communeName: "Alger Centre", homeServiceable: true, homeFeeCentimes: 50000, isActive: true }],
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "bench.owner@afaf-test.local", password: "BenchOwnerPass#2026!" }),
    });
    const cookie = (loginRes.headers.get("set-cookie") || "").match(/afaf_session=[^;]+/)[0];

    const results = [];
    results.push(await benchEndpoint("GET /ar (Storefront Homepage)", 50, async () => (await fetch(`${base}/ar`)).status === 200));
    results.push(await benchEndpoint("GET /ar/abayas (Catalog Listing)", 50, async () => (await fetch(`${base}/ar/abayas`)).status === 200));
    results.push(await benchEndpoint("GET /api/catalog/search?q=abaya (Smart Search)", 50, async () => (await fetch(`${base}/api/catalog/search?q=abaya`)).status === 200));
    results.push(await benchEndpoint("GET /api/catalog/products/bench-abaya-1 (PDP)", 50, async () => (await fetch(`${base}/api/catalog/products/bench-abaya-1`)).status === 200));
    results.push(await benchEndpoint("GET /api/health (Liveness)", 50, async () => (await fetch(`${base}/api/health`)).status === 200));
    results.push(await benchEndpoint("GET /api/ready (DB Readiness)", 10, async () => (await fetch(`${base}/api/ready`)).status === 200));
    results.push(await benchEndpoint("GET /api/admin/dashboard (SQL Aggregates)", 10, async () => (await fetch(`${base}/api/admin/dashboard`, { headers: { Cookie: cookie } })).status === 200));
    results.push(await benchEndpoint("GET /api/admin/reports/inventory (160 SKUs)", 10, async () => (await fetch(`${base}/api/admin/reports/inventory`, { headers: { Cookie: cookie } })).status === 200));

    const mem = process.memoryUsage();
    console.log(
      JSON.stringify(
        {
          dataset: "NON-PRODUCTION synthetic benchmark (40 products, 160 SKUs, SQLite WAL sandbox)",
          nodeVersion: process.version,
          memoryMb: {
            rss: Number((mem.rss / 1048576).toFixed(1)),
            heapUsed: Number((mem.heapUsed / 1048576).toFixed(1)),
          },
          results,
        },
        null,
        2,
      ),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    for (const suffix of ["", "-wal", "-shm"]) {
      rmSync(`${dbPath}${suffix}`, { force: true });
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
