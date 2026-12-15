import test from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import {
  VERIFIED_ALGERIA_WILAYAS,
  VERIFIED_WILAYA_CHIEF_COMMUNES,
  DEFAULT_COD_DELIVERY_ZONES,
} from "../src/lib/geo/algeria.mjs";
import { createFoundationApp } from "../src/server/app.mjs";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";

test("All 69 Algerian wilayas have default bilingual communes and default COD delivery zones", () => {
  assert.equal(VERIFIED_ALGERIA_WILAYAS.length, 69);
  assert.equal(DEFAULT_COD_DELIVERY_ZONES.length, 69);

  const coveredWilayas = new Set(VERIFIED_WILAYA_CHIEF_COMMUNES.map((c) => c.wilayaCode));
  assert.equal(coveredWilayas.size, 69);
  for (const w of VERIFIED_ALGERIA_WILAYAS) {
    assert.ok(coveredWilayas.has(w.code), `Missing chief commune for wilaya ${w.code}`);
  }
});

test("Geo APIs, default 69-wilaya COD quotes, Vercel Edge Cache headers, and lightweight WebP logo work end-to-end", async () => {
  const dbPath = join(tmpdir(), `afaf-geo-cache-${randomBytes(6).toString("hex")}.sqlite`);
  const server = createFoundationApp({ catalogRepository: new CatalogRepository(), dbPath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. /api/geo/communes?wilaya=16 returns communes immediately without manual import + Edge Cache header
    const commRes = await fetch(`${baseUrl}/api/geo/communes?wilaya=16`);
    assert.equal(commRes.status, 200);
    assert.ok((commRes.headers.get("cache-control") || "").includes("s-maxage=86400"));
    const commData = await commRes.json();
    assert.ok(commData.communes.length >= 10, `Expected >=10 Algiers communes, got ${commData.communes.length}`);

    // Also verify transition wilaya 69 has its chief commune
    const comm69 = await (await fetch(`${baseUrl}/api/geo/communes?wilaya=69`)).json();
    assert.ok(comm69.communes.length >= 1, 'Expected communes for wilaya 69');
    assert.equal(comm69.communes[0].code, "6901");
    assert.ok(VERIFIED_WILAYA_CHIEF_COMMUNES.length === 1541, 'Expected all 1,541 Algerian communes');

    // 2. Seed default 69-wilaya COD delivery zones and verify quotes for Algiers (16) and Wilaya 69
    const seedRes = await server.checkoutService.ensureDefaultCodDeliveryZones();
    assert.equal(seedRes.seeded, true);
    assert.equal(seedRes.zonesUpserted, 69);

    // Calling again is idempotent
    const seedAgain = await server.checkoutService.ensureDefaultCodDeliveryZones();
    assert.equal(seedAgain.seeded, false);

    const quote16 = await (await fetch(`${baseUrl}/api/delivery/quotes?wilaya=16&commune=1601`)).json();
    assert.equal(quote16.serviceable, true);
    assert.equal(quote16.options.length, 2);

    const quote69 = await (await fetch(`${baseUrl}/api/delivery/quotes?wilaya=69&commune=6901`)).json();
    assert.equal(quote69.serviceable, true);
    assert.equal(quote69.options.length, 2);

    // 3. Anonymous /ar gets Edge Cache s-maxage=60 and uses WebP <picture> logo
    const homeRes = await fetch(`${baseUrl}/ar`);
    assert.equal(homeRes.status, 200);
    assert.ok((homeRes.headers.get("cache-control") || "").includes("s-maxage=60"));
    const homeHtml = await homeRes.text();
    assert.ok(homeHtml.includes('srcset="/assets/brand/afaf-logo-web.webp" type="image/webp"'));
    assert.ok(homeHtml.includes('brand-wordmark-side'));
    assert.ok(!homeHtml.includes('class="site-topline"'));
    assert.ok(homeHtml.includes('/assets/atelier-client.js?v=8'));

    // Cart page and cookie-bearing requests are strictly private, no-store
    const cartRes = await fetch(`${baseUrl}/ar/cart`);
    assert.equal(cartRes.status, 200);
    assert.equal(cartRes.headers.get("cache-control"), "private, no-store");

    const homeWithCookie = await fetch(`${baseUrl}/ar`, { headers: { Cookie: "afaf_guest_cart=abc123" } });
    assert.equal(homeWithCookie.headers.get("cache-control"), "private, no-store");

    // 4. WebP logo is served cleanly under 60 KB with immutable cache
    const logoRes = await fetch(`${baseUrl}/assets/brand/afaf-logo-web.webp`);
    assert.equal(logoRes.status, 200);
    assert.equal(logoRes.headers.get("content-type"), "image/webp");
    assert.ok((logoRes.headers.get("cache-control") || "").includes("immutable"));
    const buf = Buffer.from(await logoRes.arrayBuffer());
    assert.ok(buf.length > 1000 && buf.length < 60000, `Unexpected WebP logo size: ${buf.length}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        rmSync(`${dbPath}${suffix}`, { force: true });
      } catch {
        // ignore
      }
    }
  }
});
