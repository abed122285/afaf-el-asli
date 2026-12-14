import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";
import { createFoundationApp } from "../src/server/app.mjs";

function startServer(options = {}) {
  const dbPath = join(tmpdir(), `afaf-l2-${randomBytes(6).toString("hex")}.sqlite`);
  const catalogRepository = options.catalogRepository || new CatalogRepository();
  const server = createFoundationApp({ ...options, catalogRepository, dbPath });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        catalogRepository,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        cleanup: async () => {
          await new Promise((r) => server.close(r));
          try {
            rmSync(dbPath, { force: true });
          } catch {}
        },
      });
    });
  });
}

test("Level 2 E2E: /robots.txt, /sitemap.xml (bilingual hreflang & published-only), and Admin noindex", async () => {
  const { baseUrl, catalogRepository, cleanup } = await startServer();
  try {
    catalogRepository.createProduct({
      slug: "level2-silk-abaya",
      categorySlug: "abayas",
      status: "PUBLISHED",
      basePriceCentimes: 2100000,
      hasVerifiedDetails: true,
      translations: {
        ar: { name: "عباية حريرية للمستوى الثاني", fabricDetails: "حرير فاخر" },
        fr: { name: "Abaya Soie Niveau 2", fabricDetails: "Soie noble" },
      },
      variants: [{ sku: "AF-L2-44", abayaSize: 44, colorAr: "عنابي", colorFr: "Bordeaux", stockQuantity: 4 }],
    });
    catalogRepository.createProduct({
      slug: "level2-draft-abaya",
      categorySlug: "abayas",
      status: "DRAFT",
      basePriceCentimes: 1500000,
      translations: {
        ar: { name: "مسودة غير منشورة" },
        fr: { name: "Brouillon" },
      },
      variants: [{ sku: "AF-L2-DRAFT", abayaSize: 42, colorAr: "أسود", colorFr: "Noir", stockQuantity: 2 }],
    });

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    const robots = await robotsRes.text();
    assert.match(robots, /Disallow:\s*\/admin\//);
    assert.match(robots, /Disallow:\s*\/api\//);
    assert.match(robots, /Sitemap:\s*https?:\/\/.+\/sitemap\.xml/);

    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    assert.match(sitemapRes.headers.get("content-type") || "", /application\/xml/);
    const xml = await sitemapRes.text();
    assert.match(xml, /xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/);
    assert.match(xml, /level2-silk-abaya/);
    assert.ok(!xml.includes("level2-draft-abaya"), "DRAFT products must never appear in sitemap.xml");
    assert.match(xml, /hreflang="ar"/);
    assert.match(xml, /hreflang="fr"/);

    const loginRes = await fetch(`${baseUrl}/admin/login?locale=ar`);
    assert.equal(loginRes.status, 200);
    const loginHtml = await loginRes.text();
    assert.match(loginHtml, /<meta name="robots" content="noindex,\s*nofollow"/);
  } finally {
    await cleanup();
  }
});

test("Level 2 E2E: Storefront SEO JSON-LD, Luxury Plugins (Vendor Allowlist + Path Traversal Block), CRO & COD-only", async () => {
  const { baseUrl, catalogRepository, cleanup } = await startServer();
  try {
    catalogRepository.createProduct({
      slug: "abaya-atelier-bordeaux",
      categorySlug: "abayas",
      status: "PUBLISHED",
      basePriceCentimes: 1950000,
      hasVerifiedDetails: true,
      translations: {
        ar: { name: "عباية أتيليه بوردو", fabricDetails: "كريب ملكي" },
        fr: { name: "Abaya Atelier Bordeaux", fabricDetails: "Crêpe royal" },
      },
      media: [{ url: "/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png", storageKey: "/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png", mediaType: "IMAGE", altAr: "صورة" }],
      variants: [{ sku: "AF-AT-46", abayaSize: 46, colorAr: "بوردو", colorFr: "Bordeaux", stockQuantity: 5 }],
    });

    // Homepage SEO + Vendor links
    const homeRes = await fetch(`${baseUrl}/ar`);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /<meta name="description"/);
    assert.match(homeHtml, /<link rel="canonical"/);
    assert.match(homeHtml, /hreflang="ar"/);
    assert.match(homeHtml, /hreflang="fr"/);
    assert.match(homeHtml, /property="og:title"/);
    assert.match(homeHtml, /application\/ld\+json/);
    assert.match(homeHtml, /"@type":"Organization"/);
    assert.match(homeHtml, /\/assets\/vendor\/lenis\.min\.js/);
    assert.match(homeHtml, /\/assets\/vendor\/embla-carousel\.umd\.js/);
    assert.match(homeHtml, /\/assets\/vendor\/photoswipe\.css/);

    // PDP SEO JSON-LD + Embla + PhotoSwipe + COD trust strip + sticky bar
    const pdpRes = await fetch(`${baseUrl}/ar/products/abaya-atelier-bordeaux`);
    assert.equal(pdpRes.status, 200);
    const pdpHtml = await pdpRes.text();
    assert.match(pdpHtml, /"@type":"Product"/);
    assert.match(pdpHtml, /"@type":"BreadcrumbList"/);
    assert.match(pdpHtml, /data-embla-root/);
    assert.match(pdpHtml, /data-pswp-gallery/);
    assert.match(pdpHtml, /cod-trust-strip/);
    assert.match(pdpHtml, /pdp-sticky-bar/);

    // Checkout must be strictly COD-only (no CIB / EDAHABIA)
    const checkoutRes = await fetch(`${baseUrl}/ar/checkout`);
    assert.equal(checkoutRes.status, 200);
    const checkoutHtml = await checkoutRes.text();
    assert.match(checkoutHtml, /value="COD"/);
    assert.ok(!checkoutHtml.includes("CIB_EDAHABIA"), "Checkout must not show CIB/EDAHABIA");
    assert.ok(!checkoutHtml.includes('value="CIB"'), "Checkout must not include CIB radio input");

    // Self-hosted vendor bundle serves 200 + strict path traversal rejection
    const lenisRes = await fetch(`${baseUrl}/assets/vendor/lenis.min.js`);
    assert.equal(lenisRes.status, 200);
    assert.match(lenisRes.headers.get("content-type") || "", /application\/javascript/);

    const traversalRes = await fetch(`${baseUrl}/assets/vendor/..%2Fapp.mjs`);
    assert.equal(traversalRes.status, 404);

    // Migration 0008 exists and uses idempotent CREATE INDEX IF NOT EXISTS
    const sql0008 = readFileSync(join(process.cwd(), "db/migrations/0008_level2_performance_indexes.sql"), "utf-8");
    assert.match(sql0008, /CREATE INDEX IF NOT EXISTS idx_orders_cod_pending_confirmation/);
    assert.match(sql0008, /CREATE INDEX IF NOT EXISTS idx_notifications_outbox_pending_claim/);
  } finally {
    await cleanup();
  }
});
