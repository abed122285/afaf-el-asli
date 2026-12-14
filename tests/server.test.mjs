import test from "node:test";
import assert from "node:assert/strict";
import { createFoundationApp, ROLES } from "../src/server/app.mjs";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";

test("HTTP server enforces CSRF, RBAC, Phase 2 Catalog/Search APIs, and bilingual RTL/LTR pages", async () => {
  const catalogRepository = new CatalogRepository();
  const server = createFoundationApp({
    catalogRepository,
    staffDirectory: [
      {
        id: "staff-owner-1",
        email: "owner@afaf-test.local",
        plainPasswordForTest: "OwnerStrongPass#2026!",
        isActive: true,
        roles: [ROLES.OWNER_SUPER_ADMIN],
      },
      {
        id: "staff-support-1",
        email: "support@afaf-test.local",
        plainPasswordForTest: "SupportStrongPass#2026!",
        isActive: true,
        roles: [ROLES.CUSTOMER_SUPPORT],
      },
    ],
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health & launch gates
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, "ok");
    assert.equal(health.publishedProductCount, 0);
    assert.equal(health.gates.sizeAssistantAuto, false);
    assert.equal(health.gates.cibLive, false);
    assert.equal(health.gates.thirdPartyAnalytics, false);

    // 2. Bilingual RTL/LTR pages & full navigation + legal routes
    const arRes = await fetch(`${baseUrl}/ar`);
    assert.equal(arRes.status, 200);
    const arHtml = await arRes.text();
    assert.match(arHtml, /<html lang="ar" dir="rtl">/);
    assert.match(arHtml, /\/ar\/story/);
    assert.match(arHtml, /\/ar\/policies\/terms/);

    const frLegalRes = await fetch(`${baseUrl}/fr/policies/privacy`);
    assert.equal(frLegalRes.status, 200);
    const frLegalHtml = await frLegalRes.text();
    assert.match(frLegalHtml, /<html lang="fr" dir="ltr">/);

    // 3. Immutable logo asset served as image/png
    const logoRes = await fetch(`${baseUrl}/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png`);
    assert.equal(logoRes.status, 200);
    assert.equal(logoRes.headers.get("content-type"), "image/png");

    // 4. Unauthenticated admin check returns 401
    const unauthAdmin = await fetch(`${baseUrl}/api/admin/audit-check`);
    assert.equal(unauthAdmin.status, 401);

    // 5. Customer Support login -> 403 on audit-check & 403 on POST /api/admin/products
    const supportLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "support@afaf-test.local",
        password: "SupportStrongPass#2026!",
      }),
    });
    assert.equal(supportLogin.status, 200);
    const supportCookie = supportLogin.headers.get("set-cookie");
    assert.match(supportCookie, /HttpOnly/);
    assert.match(supportCookie, /SameSite=Lax/);
    const supportData = await supportLogin.json();

    const supportAudit = await fetch(`${baseUrl}/api/admin/audit-check`, {
      headers: { Cookie: supportCookie.split(";")[0] },
    });
    assert.equal(supportAudit.status, 403);

    const supportCreateProd = await fetch(`${baseUrl}/api/admin/products`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: supportCookie.split(";")[0],
        "X-CSRF-Token": supportData.csrfToken,
      },
      body: JSON.stringify({ slug: "unauthorized-abaya" }),
    });
    assert.equal(supportCreateProd.status, 403);

    // 6. Owner login -> /api/auth/me -> CSRF rejection without token -> create product with CSRF -> public search & PDP
    const ownerLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "owner@afaf-test.local",
        password: "OwnerStrongPass#2026!",
      }),
    });
    assert.equal(ownerLogin.status, 200);
    const ownerCookie = ownerLogin.headers.get("set-cookie").split(";")[0];
    const ownerData = await ownerLogin.json();

    const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: ownerCookie } });
    assert.equal(meRes.status, 200);

    // Missing CSRF must return 403
    const noCsrfProd = await fetch(`${baseUrl}/api/admin/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ slug: "blocked-no-csrf" }),
    });
    assert.equal(noCsrfProd.status, 403);

    // Valid CSRF creates published test product
    const createProdRes = await fetch(`${baseUrl}/api/admin/products`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: ownerCookie,
        "X-CSRF-Token": ownerData.csrfToken,
      },
      body: JSON.stringify({
        slug: "abaya-http-test",
        categorySlug: "abayas",
        status: "PUBLISHED",
        basePriceCentimes: 1180000,
        translations: {
          ar: { name: "عباءة اختبار HTTP", description: "وصف اختباري" },
          fr: { name: "Abaya Test HTTP", description: "Description test" },
        },
        variants: [
          {
            sku: "AFAF-HTTP-BOR-44",
            colorCode: "bordeaux",
            colorNameAr: "خمري",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 3,
            reserved: 0,
          },
        ],
      }),
    });
    assert.equal(createProdRes.status, 201);

    // Public bilingual smart search & autocomplete find the product
    const searchRes = await fetch(`${baseUrl}/api/catalog/search?q=${encodeURIComponent("عباية")}&locale=ar`);
    assert.equal(searchRes.status, 200);
    const searchJson = await searchRes.json();
    assert.equal(searchJson.total, 1);
    assert.equal(searchJson.items[0].slug, "abaya-http-test");

    const suggestRes = await fetch(`${baseUrl}/api/search/suggest?q=abaya&locale=fr`);
    assert.equal(suggestRes.status, 200);
    const suggestJson = await suggestRes.json();
    assert.equal(suggestJson.suggestions.length, 1);

    // Public Product Detail API & HTML page
    const pdpApiRes = await fetch(`${baseUrl}/api/catalog/products/abaya-http-test?locale=ar`);
    assert.equal(pdpApiRes.status, 200);
    const pdpJson = await pdpApiRes.json();
    assert.equal(pdpJson.sizeAssistant.automatedRecommendationEnabled, false);

    const pdpHtmlRes = await fetch(`${baseUrl}/ar/products/abaya-http-test`);
    assert.equal(pdpHtmlRes.status, 200);
    const pdpHtml = await pdpHtmlRes.text();
    assert.match(pdpHtml, /AFAF-HTTP-BOR-44/);

    // 7. Logout requires CSRF and revokes session
    const logoutNoCsrf = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: ownerCookie },
    });
    assert.equal(logoutNoCsrf.status, 403);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: ownerCookie, "X-CSRF-Token": ownerData.csrfToken },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await fetch(`${baseUrl}/api/admin/audit-check`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(afterLogout.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
