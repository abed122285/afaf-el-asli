import test from "node:test";
import assert from "node:assert/strict";
import { getAnalyticsConfig, buildContentSecurityPolicy } from "../src/lib/security/headers.mjs";
import { createFoundationApp } from "../src/server/app.mjs";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";

async function withServer(fn) {
  const server = createFoundationApp({ catalogRepository: new CatalogRepository() });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("Analytics config strictly validates GA4 & Meta Pixel IDs and rejects XSS/invalid inputs", () => {
  assert.deepEqual(getAnalyticsConfig({}), { ga4MeasurementId: "", metaPixelId: "" });

  assert.deepEqual(
    getAnalyticsConfig({ GA4_MEASUREMENT_ID: "g-ab12cd34ef", META_PIXEL_ID: "123456789012345" }),
    { ga4MeasurementId: "G-AB12CD34EF", metaPixelId: "123456789012345" },
  );

  // Reject XSS / malformed IDs
  assert.deepEqual(
    getAnalyticsConfig({
      GA4_MEASUREMENT_ID: 'G-1234"><script>alert(1)</script>',
      META_PIXEL_ID: "12345abc",
    }),
    { ga4MeasurementId: "", metaPixelId: "" },
  );
});

test("CSP allows GA4 and Meta Pixel only when configured, and never enables script-src unsafe-inline", () => {
  const cspEmpty = buildContentSecurityPolicy({});
  assert.ok(cspEmpty.includes("script-src 'self';"));
  assert.ok(!cspEmpty.includes("googletagmanager.com"));
  assert.ok(!cspEmpty.includes("connect.facebook.net"));
  assert.ok(!cspEmpty.includes("script-src 'self' 'unsafe-inline'"));

  const cspBoth = buildContentSecurityPolicy({
    GA4_MEASUREMENT_ID: "G-AFAF2026DZ",
    META_PIXEL_ID: "987654321098765",
  });
  assert.ok(cspBoth.includes("script-src 'self' https://www.googletagmanager.com https://connect.facebook.net"));
  assert.ok(cspBoth.includes("https://www.google-analytics.com"));
  assert.ok(cspBoth.includes("https://www.facebook.com"));
  assert.ok(!cspBoth.includes("script-src 'self' 'unsafe-inline'"));
});

test("Storefront injects analytics meta tags when configured, while Admin pages remain excluded", async () => {
  const prevGa4 = process.env.GA4_MEASUREMENT_ID;
  const prevPixel = process.env.META_PIXEL_ID;
  process.env.GA4_MEASUREMENT_ID = "G-AFAF2026DZ";
  process.env.META_PIXEL_ID = "987654321098765";

  try {
    await withServer(async (baseUrl) => {
      const homeRes = await fetch(`${baseUrl}/ar`);
      assert.equal(homeRes.status, 200);
      const csp = homeRes.headers.get("content-security-policy") || "";
      assert.ok(csp.includes("https://www.googletagmanager.com"));
      assert.ok(csp.includes("https://connect.facebook.net"));
      const html = await homeRes.text();
      assert.ok(html.includes('<meta name="afaf-ga4-id" content="G-AFAF2026DZ">'));
      assert.ok(html.includes('<meta name="afaf-meta-pixel-id" content="987654321098765">'));
      assert.ok(html.includes('/assets/atelier-client.js?v=8'));

      const adminRes = await fetch(`${baseUrl}/admin/login`);
      assert.equal(adminRes.status, 200);
      const adminHtml = await adminRes.text();
      assert.ok(!adminHtml.includes("afaf-ga4-id"));
      assert.ok(!adminHtml.includes("afaf-meta-pixel-id"));
    });
  } finally {
    if (prevGa4 === undefined) delete process.env.GA4_MEASUREMENT_ID;
    else process.env.GA4_MEASUREMENT_ID = prevGa4;
    if (prevPixel === undefined) delete process.env.META_PIXEL_ID;
    else process.env.META_PIXEL_ID = prevPixel;
  }
});
