import test from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

import { CatalogRepository } from "../src/lib/catalog/repository.mjs";
import { ROLES } from "../src/lib/security/rbac.mjs";
import { createFoundationApp } from "../src/server/app.mjs";

function extractCookie(res, name) {
  const raw = res.headers.get("set-cookie") || "";
  const match = raw.match(new RegExp(`${name}=[^;]+`));
  if (!match) {
    throw new Error(`Cookie ${name} not found in Set-Cookie header: ${raw}`);
  }
  return match[0];
}

function extractMetaCsrf(html) {
  const match = html.match(/<meta\s+name="csrf-token"\s+content="([^"]+)"\s*\/?>/i);
  assert.ok(match && match[1], "Expected <meta name=\"csrf-token\" content=\"...\"> in HTML");
  return match[1];
}

async function createPlatformHarness() {
  const dbPath = join(tmpdir(), `afaf-e2e-p3to7-${randomBytes(6).toString("hex")}.sqlite`);
  const catalogRepository = new CatalogRepository();

  const staffDirectory = [
    {
      id: "staff-owner-e2e",
      email: "owner-e2e@afaf-test.local",
      fullName: "Owner Super Admin E2E",
      plainPasswordForTest: "OwnerE2EStrongPass#2026!",
      isActive: true,
      roles: [ROLES.OWNER_SUPER_ADMIN],
    },
    {
      id: "staff-support-e2e",
      email: "support-e2e@afaf-test.local",
      fullName: "Customer Support E2E",
      plainPasswordForTest: "SupportE2EStrongPass#2026!",
      isActive: true,
      roles: [ROLES.CUSTOMER_SUPPORT],
    },
  ];

  const server = createFoundationApp({
    catalogRepository,
    staffDirectory,
    customerDirectory: [],
    dbPath,
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function loginStaff(email, password) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(res.status, 200, `Staff login failed for ${email}`);
    const body = await res.json();
    return {
      cookie: extractCookie(res, "afaf_session"),
      csrfToken: body.csrfToken,
      roles: body.roles,
    };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    for (const suffix of ["", "-wal", "-shm"]) {
      rmSync(`${dbPath}${suffix}`, { force: true });
    }
  }

  return { baseUrl, server, loginStaff, close };
}

test("Phase 3-7 E2E: Static assets, CSP headers, and bilingual AR/FR storefront SSR", async () => {
  const { baseUrl, close } = await createPlatformHarness();

  try {
    // 1. Static CSS asset & CSP security headers
    const cssRes = await fetch(`${baseUrl}/assets/atelier-wine-v2.css`);
    assert.equal(cssRes.status, 200);
    const cssText = await cssRes.text();
    assert.ok(cssText.includes("#64283E"), "atelier-wine-v2.css must include Atelier Wine #64283E token");
    const cspCss = cssRes.headers.get("content-security-policy") || "";
    assert.ok(cspCss.includes("script-src 'self'"), `Expected script-src 'self' in CSP: ${cspCss}`);
    assert.ok(cspCss.includes("frame-ancestors 'none'"), `Expected frame-ancestors 'none' in CSP: ${cspCss}`);

    // 2. Static JS asset & CSP security headers
    const jsRes = await fetch(`${baseUrl}/assets/atelier-client.js`);
    assert.equal(jsRes.status, 200);
    const jsText = await jsRes.text();
    assert.ok(jsText.includes("AtelierClient"), "atelier-client.js must expose AtelierClient");
    const cspJs = jsRes.headers.get("content-security-policy") || "";
    assert.ok(cspJs.includes("script-src 'self'"), `Expected script-src 'self' in CSP: ${cspJs}`);
    assert.ok(cspJs.includes("frame-ancestors 'none'"), `Expected frame-ancestors 'none' in CSP: ${cspJs}`);

    // 3. Bilingual Home SSR: AR RTL & FR LTR
    const arHome = await fetch(`${baseUrl}/ar`);
    assert.equal(arHome.status, 200);
    const arHomeHtml = await arHome.text();
    assert.ok(arHomeHtml.includes('dir="rtl"'), "Arabic home page must render dir=\"rtl\"");
    const cspHome = arHome.headers.get("content-security-policy") || "";
    assert.ok(cspHome.includes("script-src 'self'"));
    assert.ok(cspHome.includes("frame-ancestors 'none'"));

    const frHome = await fetch(`${baseUrl}/fr`);
    assert.equal(frHome.status, 200);
    const frHomeHtml = await frHome.text();
    assert.ok(frHomeHtml.includes('dir="ltr"'), "French home page must render dir=\"ltr\"");

    // 4. Abayas catalog includes numeric sizes 40-52
    const arAbayas = await fetch(`${baseUrl}/ar/abayas`);
    assert.equal(arAbayas.status, 200);
    const arAbayasHtml = await arAbayas.text();
    assert.ok(arAbayasHtml.includes('dir="rtl"'));
    for (const size of ["40", "42", "44", "46", "48", "50", "52"]) {
      assert.ok(
        arAbayasHtml.includes(`data-size-chip="${size}"`),
        `Expected Abaya size chip ${size} on /ar/abayas`,
      );
    }

    // 5. Hijabs catalog must NOT include Abaya numeric size selector
    const frHijabs = await fetch(`${baseUrl}/fr/hijabs`);
    assert.equal(frHijabs.status, 200);
    const frHijabsHtml = await frHijabs.text();
    assert.ok(frHijabsHtml.includes('dir="ltr"'));
    assert.equal(
      frHijabsHtml.includes("data-size-chip="),
      false,
      "Hijabs catalog must not render Abaya numeric size filter chips",
    );
    assert.equal(
      frHijabsHtml.includes("data-abaya-size-selector"),
      false,
      "Hijabs catalog must not render Abaya size selector",
    );

    // 6. Account Register, Forgot Password (disabled provider notice), and Public Track SSR
    const arRegister = await fetch(`${baseUrl}/ar/account/register`);
    assert.equal(arRegister.status, 200);
    const arRegisterHtml = await arRegister.text();
    assert.ok(arRegisterHtml.includes('dir="rtl"'));
    const publicCsrf = extractMetaCsrf(arRegisterHtml);
    assert.ok(publicCsrf.length > 10);

    const arForgot = await fetch(`${baseUrl}/ar/account/forgot-password`);
    assert.equal(arForgot.status, 200);
    const arForgotHtml = await arForgot.text();
    assert.ok(
      arForgotHtml.includes('aria-disabled="true"') || arForgotHtml.includes("غير متاح"),
      "Forgot-password page must clearly indicate disabled email/SMS provider",
    );

    const arTrack = await fetch(`${baseUrl}/ar/track`);
    assert.equal(arTrack.status, 200);
    const arTrackHtml = await arTrack.text();
    assert.ok(arTrackHtml.includes('dir="rtl"'));
  } finally {
    await close();
  }
});

test("Phase 3-7 E2E: Customer registration, CSRF, disabled password reset, and zero-PII tracking guard", async () => {
  const { baseUrl, close } = await createPlatformHarness();

  try {
    // Extract public CSRF token from GET /ar/account/register
    const registerPageRes = await fetch(`${baseUrl}/ar/account/register`);
    assert.equal(registerPageRes.status, 200);
    const registerPageHtml = await registerPageRes.text();
    const publicCsrf = extractMetaCsrf(registerPageHtml);

    const newCustomerPayload = {
      fullName: "مريم بن يوسف",
      email: "meriem.e2e@afaf-test.local",
      phone: "0555123456",
      password: "MeriemStrongPass#2026!",
      preferredLocale: "ar",
    };

    // 1. Missing CSRF token -> 403
    const noCsrfRes = await fetch(`${baseUrl}/api/customer/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newCustomerPayload),
    });
    assert.equal(noCsrfRes.status, 403);

    // 2. Valid CSRF + Algerian phone 0555123456 -> 201 and zero passwordHash leakage
    const regRes = await fetch(`${baseUrl}/api/customer/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": publicCsrf,
      },
      body: JSON.stringify(newCustomerPayload),
    });
    assert.equal(regRes.status, 201);
    const regRaw = await regRes.text();
    assert.equal(regRaw.includes("passwordHash"), false, "Response must not leak passwordHash");
    assert.equal(regRaw.includes("scrypt$"), false, "Response must not leak scrypt$ hash");
    const regBody = JSON.parse(regRaw);
    assert.equal(regBody.ok, true);
    assert.equal(regBody.customer.email, "meriem.e2e@afaf-test.local");
    assert.equal(regBody.customer.phoneE164, "+213555123456");
    assert.equal("passwordHash" in regBody.customer, false);

    // 3. Duplicate email -> 409
    const dupRes = await fetch(`${baseUrl}/api/customer/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": publicCsrf,
      },
      body: JSON.stringify(newCustomerPayload),
    });
    assert.equal(dupRes.status, 409);
    const dupBody = await dupRes.json();
    assert.equal(dupBody.error, "EMAIL_ALREADY_REGISTERED");

    // 4. Password reset request with valid CSRF -> 503 PASSWORD_RESET_PROVIDER_DISABLED
    const resetRes = await fetch(`${baseUrl}/api/customer/auth/password-reset/request`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": publicCsrf,
      },
      body: JSON.stringify({ email: "meriem.e2e@afaf-test.local" }),
    });
    assert.equal(resetRes.status, 503);
    const resetBody = await resetRes.json();
    assert.equal(resetBody.error, "PASSWORD_RESET_PROVIDER_DISABLED");
    assert.equal(resetBody.disabledProvider, true);

    // 5. Public tracking without auth or guest token -> 401 TRACKING_VERIFICATION_REQUIRED (zero PII)
    const trackRes = await fetch(`${baseUrl}/api/public/track/AFAF-NONEXISTENT`);
    assert.equal(trackRes.status, 401);
    const trackRaw = await trackRes.text();
    const trackBody = JSON.parse(trackRaw);
    assert.equal(trackBody.error, "TRACKING_VERIFICATION_REQUIRED");
    assert.equal(trackRaw.includes("+213"), false, "Unverified tracking must not leak phone numbers");
    assert.equal(trackRaw.includes("meriem.e2e@afaf-test.local"), false, "Unverified tracking must not leak email");
    assert.equal(trackRaw.includes("address"), false, "Unverified tracking must not leak address fields");
  } finally {
    await close();
  }
});

test("Phase 3-7 E2E: Admin catalog/media CRUD, URL safety, RBAC isolation, Admin HTML views, and 360° PDP", async () => {
  const { baseUrl, loginStaff, close } = await createPlatformHarness();

  try {
    const owner = await loginStaff("owner-e2e@afaf-test.local", "OwnerE2EStrongPass#2026!");
    const support = await loginStaff("support-e2e@afaf-test.local", "SupportE2EStrongPass#2026!");

    const abayaSlug = "abaya-atelier-wine-e2e";
    const abayaSku = "AFAF-E2E-WINE-44";

    // 1. OWNER_SUPER_ADMIN creates an Abaya product via POST /api/admin/products
    const createRes = await fetch(`${baseUrl}/api/admin/products`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "X-CSRF-Token": owner.csrfToken,
      },
      body: JSON.stringify({
        slug: abayaSlug,
        categorySlug: "abayas",
        status: "PUBLISHED",
        basePriceCentimes: 1450000,
        hasVerifiedDetails: true,
        translations: {
          ar: {
            name: "عباءة أتيليه خمري فاخرة",
            description: "عباءة جزائرية بتصميم محتشم وقصة انسيابية.",
            fabricDetails: "كريب ملكي فاخر",
            careInstructions: "غسيل لطيف بدرجة 30",
          },
          fr: {
            name: "Abaya Atelier Wine Prestige",
            description: "Abaya algérienne élégante à coupe fluide.",
            fabricDetails: "Crêpe royal",
            careInstructions: "Lavage délicat à 30°C",
          },
        },
        variants: [
          {
            sku: abayaSku,
            colorCode: "wine",
            colorNameAr: "خمري",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 8,
            reserved: 0,
          },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.ok, true);
    assert.ok(created.id);
    assert.equal(created.slug, abayaSlug);
    const productId = created.id;

    // 2. GET /api/admin/products -> 200 and includes created product
    const listRes = await fetch(`${baseUrl}/api/admin/products`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.ok(listBody.total >= 1);
    assert.ok(listBody.products.some((p) => p.id === productId && p.slug === abayaSlug));

    // 3. PATCH /api/admin/products/:id -> 200
    const patchRes = await fetch(`${baseUrl}/api/admin/products/${encodeURIComponent(productId)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "X-CSRF-Token": owner.csrfToken,
      },
      body: JSON.stringify({
        basePriceCentimes: 1500000,
        status: "PUBLISHED",
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchBody = await patchRes.json();
    assert.equal(patchBody.ok, true);
    assert.equal(patchBody.product.basePriceCentimes, 1500000);

    // 4. POST /api/admin/products/:id/media -> 201 for valid /assets/... IMAGE & SEQ_360
    const imgMediaRes = await fetch(`${baseUrl}/api/admin/products/${encodeURIComponent(productId)}/media`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "X-CSRF-Token": owner.csrfToken,
      },
      body: JSON.stringify({
        mediaType: "IMAGE",
        storageKey: "/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png",
        colorCode: "wine",
        altAr: "صورة رئيسية للعباءة الخمرية",
        altFr: "Image principale abaya bordeaux",
        isPrimary: true,
        sortOrder: 0,
      }),
    });
    assert.equal(imgMediaRes.status, 201);
    const imgMediaBody = await imgMediaRes.json();
    assert.equal(imgMediaBody.ok, true);
    assert.equal(imgMediaBody.mediaItem.mediaType, "IMAGE");

    const seq360Res = await fetch(`${baseUrl}/api/admin/products/${encodeURIComponent(productId)}/media`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "X-CSRF-Token": owner.csrfToken,
      },
      body: JSON.stringify({
        mediaType: "SEQ_360",
        storageKey: "/assets/products/abaya-wine-frame-01.webp",
        colorCode: "wine",
        altAr: "إطار 360 درجة للعباءة",
        altFr: "Image 360 degrés abaya",
        isPrimary: false,
        sortOrder: 1,
      }),
    });
    assert.equal(seq360Res.status, 201);
    const seq360Body = await seq360Res.json();
    assert.equal(seq360Body.ok, true);
    assert.equal(seq360Body.mediaItem.mediaType, "SEQ_360");

    // 5. POST /api/admin/products/:id/media -> 400 for javascript:alert(1) and ../secret
    const xssMediaRes = await fetch(`${baseUrl}/api/admin/products/${encodeURIComponent(productId)}/media`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "X-CSRF-Token": owner.csrfToken,
      },
      body: JSON.stringify({
        mediaType: "IMAGE",
        storageKey: "javascript:alert(1)",
      }),
    });
    assert.equal(xssMediaRes.status, 400);
    const xssMediaBody = await xssMediaRes.json();
    assert.equal(xssMediaBody.error, "INVALID_STORAGE_KEY");

    const traversalMediaRes = await fetch(`${baseUrl}/api/admin/products/${encodeURIComponent(productId)}/media`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "X-CSRF-Token": owner.csrfToken,
      },
      body: JSON.stringify({
        mediaType: "IMAGE",
        storageKey: "../secret",
      }),
    });
    assert.equal(traversalMediaRes.status, 400);
    const traversalMediaBody = await traversalMediaRes.json();
    assert.equal(traversalMediaBody.error, "INVALID_STORAGE_KEY");

    // 6. RBAC: CUSTOMER_SUPPORT gets 403 on PATCH products, POST media, GET /admin/staff, GET /admin/settings
    const supportPatch = await fetch(`${baseUrl}/api/admin/products/${encodeURIComponent(productId)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: support.cookie,
        "X-CSRF-Token": support.csrfToken,
      },
      body: JSON.stringify({ basePriceCentimes: 100000 }),
    });
    assert.equal(supportPatch.status, 403);

    const supportMedia = await fetch(`${baseUrl}/api/admin/products/${encodeURIComponent(productId)}/media`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: support.cookie,
        "X-CSRF-Token": support.csrfToken,
      },
      body: JSON.stringify({
        mediaType: "IMAGE",
        storageKey: "/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png",
      }),
    });
    assert.equal(supportMedia.status, 403);

    const supportStaffPage = await fetch(`${baseUrl}/admin/staff`, {
      headers: { Cookie: support.cookie },
    });
    assert.equal(supportStaffPage.status, 403);

    const supportSettingsPage = await fetch(`${baseUrl}/admin/settings`, {
      headers: { Cookie: support.cookie },
    });
    assert.equal(supportSettingsPage.status, 403);

    // 7. OWNER_SUPER_ADMIN gets 200 on /admin/login and all 10 Admin HTML views
    const adminLoginRes = await fetch(`${baseUrl}/admin/login`);
    assert.equal(adminLoginRes.status, 200);

    const ownerAdminPaths = [
      "/admin/dashboard",
      "/admin/products",
      "/admin/inventory",
      "/admin/customers",
      "/admin/reviews",
      "/admin/cms",
      "/admin/reports",
      "/admin/staff",
      "/admin/settings",
      "/admin/audit-logs",
    ];

    for (const path of ownerAdminPaths) {
      const res = await fetch(`${baseUrl}${path}`, {
        headers: { Cookie: owner.cookie },
      });
      assert.equal(res.status, 200, `Expected 200 on ${path} for OWNER_SUPER_ADMIN`);
      const html = await res.text();
      assert.ok(html.length > 200, `Expected non-empty HTML on ${path}`);

      if (path === "/admin/products") {
        assert.ok(
          html.includes("data-media-dropzone"),
          "/admin/products must render data-media-dropzone",
        );
      }
      if (path === "/admin/staff") {
        assert.equal(
          html.includes("scrypt$"),
          false,
          "/admin/staff must NEVER leak scrypt$ password hashes",
        );
      }
    }

    // 8. Storefront PDP GET /ar/products/<slug> renders 200 with data-viewer-360 and SKU
    const pdpRes = await fetch(`${baseUrl}/ar/products/${encodeURIComponent(abayaSlug)}`);
    assert.equal(pdpRes.status, 200);
    const pdpHtml = await pdpRes.text();
    assert.ok(pdpHtml.includes('dir="rtl"'));
    assert.ok(pdpHtml.includes("data-viewer-360"), "PDP must render 360° viewer container");
    assert.ok(pdpHtml.includes(abayaSku), `PDP must display product SKU ${abayaSku}`);
  } finally {
    await close();
  }
});
