import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import { createRequestHandler } from "../src/server/app.mjs";

function extractCookies(res) {
  let raw = [];
  if (typeof res.headers.getSetCookie === "function") {
    raw = res.headers.getSetCookie();
  } else {
    const combined = res.headers.get("set-cookie");
    if (combined) {
      raw = combined.split(/(?:,\s*)(?=[A-Za-z0-9_-]+=)/);
    }
  }
  const map = {};
  for (const header of raw) {
    const [pair] = header.split(";");
    const idx = pair.indexOf("=");
    if (idx > 0) map[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
  }
  return map;
}

// Valid minimal binary payloads with genuine file signatures
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]);
const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
  0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0xff, 0xd9,
]);
const VALID_WEBP_BYTES = Buffer.from([
  0x52, 0x49, 0x46, 0x46, // RIFF
  0x14, 0x00, 0x00, 0x00, // size
  0x57, 0x45, 0x42, 0x50, // WEBP
  0x56, 0x50, 0x38, 0x20, // VP8
  0x08, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00,
]);

function makeDataUrl(mimeType, buf) {
  return `data:${mimeType};base64,${buf.toString("base64")}`;
}

function createSharedMockPgForMedia() {
  const products = new Map();
  const rateBuckets = new Map();

  return {
    isStatelessPg: true,
    async init() {
      return { ok: true, engine: "postgresql" };
    },
    async run(command, payload = {}) {
      switch (command) {
        case "init":
          return { ok: true, engine: "postgresql" };
        case "sync_catalog_item": {
          const p = structuredClone(payload.product);
          products.set(p.id, p);
          return { ok: true };
        }
        case "catalog_sync_media": {
          const p = products.get(payload.productId);
          if (p) {
            p.media = p.media || [];
            const persisted = structuredClone(payload.media);
            const idx = p.media.findIndex((m) => m.id === persisted.id);
            if (idx >= 0) p.media[idx] = persisted;
            else p.media.push(persisted);
          }
          return { ok: true, id: payload.media?.id };
        }
        case "catalog_list_all":
          return { products: Array.from(products.values()).map((p) => structuredClone(p)) };
        case "catalog_get_media_by_id": {
          for (const p of products.values()) {
            const hit = (p.media || []).find((m) => m.id === payload.mediaId);
            if (hit) return { media: structuredClone(hit) };
          }
          return { media: null };
        }
        case "session_check_revoked":
          return { revoked: false };
        case "rate_limit_consume_tx": {
          const key = payload.bucketKey;
          const count = (rateBuckets.get(key) || 0) + 1;
          rateBuckets.set(key, count);
          return { allowed: count <= Number(payload.maxRequests || 60), remaining: 50, retryAfterMs: 0 };
        }
        default:
          return { ok: true };
      }
    },
  };
}

test("Direct Product Image Upload (imageDataUrl) & GET /api/media/:mediaId: valid WebP/PNG/JPEG, SVG/XSS/oversize rejected, persists across serverless instances", async () => {
  const sharedPg = createSharedMockPgForMedia();
  const sharedSecrets = {
    sessionSecret: "m".repeat(40),
    csrfSecret: "n".repeat(40),
  };
  const staffDirectory = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      email: "owner@afaf-el-asli.dz",
      fullName: "Atelier Owner",
      roles: ["OWNER_SUPER_ADMIN"],
      isActive: true,
      plainPasswordForTest: "OwnerMediaStrong#2026",
    },
  ];

  // Two completely isolated serverless instances sharing only PostgreSQL
  const handlerA = createRequestHandler({ ...sharedSecrets, staffDirectory, dbEngine: sharedPg });
  const handlerB = createRequestHandler({ ...sharedSecrets, staffDirectory, dbEngine: sharedPg });
  const serverA = createServer((req, res) => handlerA(req, res));
  const serverB = createServer((req, res) => handlerB(req, res));
  await new Promise((r) => serverA.listen(0, "127.0.0.1", r));
  await new Promise((r) => serverB.listen(0, "127.0.0.1", r));
  const baseA = `http://127.0.0.1:${serverA.address().port}`;
  const baseB = `http://127.0.0.1:${serverB.address().port}`;

  try {
    // 1. Login on Instance A & create product
    const loginRes = await fetch(`${baseA}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner@afaf-el-asli.dz", password: "OwnerMediaStrong#2026" }),
    });
    assert.equal(loginRes.status, 200);
    const cookieA = `afaf_session=${extractCookies(loginRes).afaf_session}`;
    const { csrfToken } = await loginRes.json();

    const prodRes = await fetch(`${baseA}/api/admin/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        categorySlug: "abayas",
        slug: "abaya-qamar-direct-media",
        status: "PUBLISHED",
        basePriceCentimes: 1450000,
        hasVerifiedDetails: true,
        translations: {
          ar: { name: "عباية قمر المطرزة", description: "تصميم ورشة عفاف الأصلي" },
          fr: { name: "Abaya Qamar Brodée", description: "Création Atelier Afaf El Asli" },
        },
        variants: [
          {
            id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            sku: "ABY-QAMAR-44",
            colorCode: "wine",
            colorHex: "#64283E",
            colorNameAr: "عنابي",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 6,
            reserved: 0,
          },
        ],
      }),
    });
    assert.equal(prodRes.status, 201);
    const { id: productId } = await prodRes.json();

    // 2. Upload valid WebP, PNG, and JPEG on Instance A
    const uploads = [
      { mime: "image/webp", bytes: VALID_WEBP_BYTES, altFr: "Vue WebP" },
      { mime: "image/png", bytes: VALID_PNG_BYTES, altFr: "Vue PNG" },
      { mime: "image/jpeg", bytes: VALID_JPEG_BYTES, altFr: "Vue JPEG" },
    ];

    const uploadedIds = [];
    for (let i = 0; i < uploads.length; i++) {
      const u = uploads[i];
      const upRes = await fetch(`${baseA}/api/admin/products/${productId}/media`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
        body: JSON.stringify({
          imageDataUrl: makeDataUrl(u.mime, u.bytes),
          altAr: `صورة ${i + 1}`,
          altFr: u.altFr,
          isPrimary: i === 0,
        }),
      });
      assert.equal(upRes.status, 201, `Expected 201 for ${u.mime}`);
      const upJson = await upRes.json();
      assert.equal(upJson.ok, true);
      assert.equal(upJson.mediaItem.url, `/api/media/${upJson.mediaItem.id}`);
      assert.equal(upJson.mediaItem.mimeType, u.mime);
      assert.equal(upJson.mediaItem.imageDataUrl, undefined, "JSON response must not bloat with raw base64");
      uploadedIds.push({ id: upJson.mediaItem.id, mime: u.mime, bytes: u.bytes });
    }

    // 3. Instance B (cold, zero shared memory) serves each binary image via GET /api/media/:mediaId
    for (const item of uploadedIds) {
      const serveB = await fetch(`${baseB}/api/media/${item.id}`);
      assert.equal(serveB.status, 200);
      assert.equal(serveB.headers.get("content-type"), item.mime);
      assert.equal(serveB.headers.get("cache-control"), "public, max-age=86400");
      assert.equal(serveB.headers.get("x-content-type-options"), "nosniff");
      const receivedBytes = Buffer.from(await serveB.arrayBuffer());
      assert.deepEqual(receivedBytes, item.bytes);
    }

    // 4. Reject SVG XSS payload, non-image MIME, spoofed magic bytes, and >2.5MB payload
    const svgRes = await fetch(`${baseA}/api/admin/products/${productId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        imageDataUrl: `data:image/svg+xml;base64,${Buffer.from("<svg onload=alert(1)></svg>").toString("base64")}`,
      }),
    });
    assert.equal(svgRes.status, 400);
    assert.equal((await svgRes.json()).error, "UNSUPPORTED_IMAGE_MIME_TYPE");

    const spoofedPngRes = await fetch(`${baseA}/api/admin/products/${productId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        imageDataUrl: `data:image/png;base64,${Buffer.from("<script>alert(1)</script>").toString("base64")}`,
      }),
    });
    assert.equal(spoofedPngRes.status, 400);
    assert.equal((await spoofedPngRes.json()).error, "INVALID_IMAGE_SIGNATURE");

    // 2.6MB decoded PNG -> must be rejected (413)
    const oversizedPng = Buffer.concat([VALID_PNG_BYTES, Buffer.alloc(2.6 * 1024 * 1024)]);
    const overRes = await fetch(`${baseA}/api/admin/products/${productId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        imageDataUrl: makeDataUrl("image/png", oversizedPng),
      }),
    });
    assert.equal(overRes.status, 413);

    // 1.5MB valid PNG -> must SUCCEED (proves 3.5MB media-specific body limit works!)
    const largeValidPng = Buffer.concat([VALID_PNG_BYTES, Buffer.alloc(1.5 * 1024 * 1024)]);
    const largeRes = await fetch(`${baseA}/api/admin/products/${productId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        imageDataUrl: makeDataUrl("image/png", largeValidPng),
      }),
    });
    assert.equal(largeRes.status, 201);

    // Also verify existing URL alias (`url`) still works cleanly
    const urlAliasRes = await fetch(`${baseA}/api/admin/products/${productId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        url: "https://cdn.afaf-el-asli.dz/products/abaya-qamar.webp",
        altFr: "Photo CDN",
      }),
    });
    assert.equal(urlAliasRes.status, 201);
    const urlAliasJson = await urlAliasRes.json();
    assert.equal(urlAliasJson.mediaItem.url, "https://cdn.afaf-el-asli.dz/products/abaya-qamar.webp");

    // Unknown mediaId returns 404
    const missingRes = await fetch(`${baseB}/api/media/00000000-0000-4000-8000-000000000000`);
    assert.equal(missingRes.status, 404);
  } finally {
    await new Promise((r) => serverA.close(r));
    await new Promise((r) => serverB.close(r));
  }
});

test("Full E2E Flow: Admin Form/JSON Login -> Create Product + Direct Image -> Storefront Visible -> Guest Add to Cart -> COD Checkout -> Admin Order Confirm -> Archive", async () => {
  const staffDirectory = [
    {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      email: "owner-flow@afaf-el-asli.dz",
      fullName: "Owner Flow",
      roles: ["OWNER_SUPER_ADMIN"],
      isActive: true,
      plainPasswordForTest: "FlowStrongPass#2026",
    },
  ];
  const handler = createRequestHandler({
    sessionSecret: "f".repeat(40),
    csrfSecret: "g".repeat(40),
    staffDirectory,
  });
  await handler.checkoutService.ensureInitialized();
  await handler.checkoutService.importVerifiedCommunes([
    { code: "1601", wilayaCode: "16", nameAr: "الجزائر الوسطى", nameFr: "Alger Centre", datasetSource: "TEST_OFFICIAL", datasetVersion: "2026.12-test" },
  ]);
  await handler.checkoutService.syncActorToDb("STAFF", staffDirectory[0]);
  const server = createServer((req, res) => handler(req, res));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Verify HTML form-urlencoded fallback on /api/auth/login
    const formLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      redirect: "manual",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "text/html,application/xhtml+xml",
      },
      body: new URLSearchParams({
        email: "owner-flow@afaf-el-asli.dz",
        password: "FlowStrongPass#2026",
      }).toString(),
    });
    assert.equal(formLogin.status, 303);
    assert.equal(formLogin.headers.get("location"), "/admin/dashboard");
    assert.ok(extractCookies(formLogin).afaf_session);

    // 2. JSON AJAX Admin Login
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner-flow@afaf-el-asli.dz", password: "FlowStrongPass#2026" }),
    });
    assert.equal(loginRes.status, 200);
    const adminCookie = `afaf_session=${extractCookies(loginRes).afaf_session}`;
    const { csrfToken } = await loginRes.json();

    // 3. Verify /api/geo/wilayas & /api/geo/communes and configure delivery provider for Algiers (16)
    const wilayasRes = await fetch(`${baseUrl}/api/geo/wilayas`);
    assert.equal(wilayasRes.status, 200);
    const wilayasJson = await wilayasRes.json();
    assert.ok(wilayasJson.wilayas.length >= 58);

    const communesRes = await fetch(`${baseUrl}/api/geo/communes?wilaya=16`);
    assert.equal(communesRes.status, 200);
    const communesJson = await communesRes.json();
    assert.ok(Array.isArray(communesJson.communes));
    const algiersCommuneCode = "1601";

    const delivRes = await fetch(`${baseUrl}/api/admin/delivery/providers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        provider: {
          code: "manual-atelier",
          name: "Atelier Algiers Courier",
          supportsHome: true,
          supportsStopDesk: true,
          isActive: true,
          configVersion: "2026.12-v1",
        },
        zones: [
          {
            wilayaCode: "16",
            communeCode: algiersCommuneCode,
            communeName: "Alger Centre",
            homeServiceable: true,
            homeFeeCentimes: 60000,
            stopDeskServiceable: true,
            stopDeskFeeCentimes: 40000,
            stopDeskOfficeName: "Bureau Alger Centre",
            stopDeskAddress: "Rue Didouche Mourad",
            estimatedDaysMin: 1,
            estimatedDaysMax: 2,
            isActive: true,
          },
        ],
      }),
    });
    assert.equal(delivRes.status, 200);

    // 4. Admin creates a PUBLISHED Abaya (numeric size 46)
    const variantId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const prodRes = await fetch(`${baseUrl}/api/admin/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        categorySlug: "abayas",
        slug: "abaya-sultana-cod-e2e",
        status: "PUBLISHED",
        basePriceCentimes: 1600000,
        hasVerifiedDetails: true,
        translations: {
          ar: { name: "عباية سلطانة الفاخرة", description: "عباية سوداء مطرزة" },
          fr: { name: "Abaya Sultana Luxe", description: "Abaya noire brodée" },
        },
        variants: [
          {
            id: variantId,
            sku: "ABY-SULTANA-46",
            colorCode: "obsidian",
            colorHex: "#1E1A1D",
            colorNameAr: "أسود ليلي",
            colorNameFr: "Noir Obsidienne",
            abayaSize: 46,
            onHand: 3,
            reserved: 0,
          },
        ],
      }),
    });
    assert.equal(prodRes.status, 201);
    const { id: productId, slug } = await prodRes.json();

    // 5. Attach direct WebP image
    const mediaRes = await fetch(`${baseUrl}/api/admin/products/${productId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        imageDataUrl: makeDataUrl("image/webp", VALID_WEBP_BYTES),
        isPrimary: true,
        altAr: "عباية سلطانة",
        altFr: "Abaya Sultana",
      }),
    });
    assert.equal(mediaRes.status, 201);
    const { mediaItem } = await mediaRes.json();

    // 6. Storefront Visibility: /ar, /ar/abayas, /ar/products/:slug, /api/search/suggest
    const [homeAr, abayasAr, pdpAr, suggestAr, quoteAlias] = await Promise.all([
      fetch(`${baseUrl}/ar`),
      fetch(`${baseUrl}/ar/abayas`),
      fetch(`${baseUrl}/ar/products/${slug}`),
      fetch(`${baseUrl}/api/search/suggest?locale=ar&q=سلطانة`),
      fetch(`${baseUrl}/api/delivery/quote?wilaya=16&commune=${encodeURIComponent(algiersCommuneCode)}`),
    ]);
    assert.equal(homeAr.status, 200);
    assert.equal(abayasAr.status, 200);
    assert.equal(pdpAr.status, 200);
    const pdpHtml = await pdpAr.text();
    assert.ok(pdpHtml.includes(mediaItem.url), "PDP HTML should reference /api/media/:mediaId");
    assert.equal(suggestAr.status, 200);
    assert.ok((await suggestAr.json()).suggestions.length >= 1);
    assert.equal(quoteAlias.status, 200);
    assert.ok((await quoteAlias.json()).options.length >= 1);

    // 7. Guest Add to Cart -> COD Checkout
    const addCart = await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId, quantity: 1, locale: "ar" }),
    });
    assert.equal(addCart.status, 200);
    const guestCartCookie = `afaf_guest_cart=${extractCookies(addCart).afaf_guest_cart}`;

    const idempotencyKey = "idem-cod-e2e-flow-001";
    const checkoutPayload = {
      idempotencyKey,
      paymentMethod: "COD",
      deliveryServiceType: "HOME",
      deliveryProviderCode: "manual-atelier",
      acceptTerms: true,
      acceptPrivacy: true,
      locale: "ar",
      address: {
        recipientName: "خديجة منصوري",
        phone: "0551234567",
        wilayaCode: "16",
        communeCode: algiersCommuneCode,
        streetLine: "شارع ديدوش مراد، الجزائر",
      },
    };
    const orderRes = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCartCookie },
      body: JSON.stringify(checkoutPayload),
    });
    assert.equal(orderRes.status, 201);
    const orderJson = await orderRes.json();
    assert.equal(orderJson.order.payment_method, "COD");
    assert.equal(orderJson.order.order_status, "PENDING_CONFIRMATION");
    assert.equal(orderJson.order.total_centimes, 1660000); // 16000 DZD + 600 DZD delivery

    // Idempotent retry with same idempotencyKey returns 200 with exact same public reference & zero double-reserve
    await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCartCookie },
      body: JSON.stringify({ variantId, quantity: 1, locale: "ar" }),
    });
    const replayRes = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: guestCartCookie },
      body: JSON.stringify(checkoutPayload),
    });
    assert.equal(replayRes.status, 200);
    assert.equal((await replayRes.json()).order.public_reference, orderJson.order.public_reference);

    // 8. Admin Confirms COD Order
    const confirmRes = await fetch(
      `${baseUrl}/api/admin/orders/${encodeURIComponent(orderJson.order.public_reference)}/confirm`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie, "x-csrf-token": csrfToken },
        body: JSON.stringify({ channel: "PHONE", notes: "Confirmed by phone with customer" }),
      },
    );
    assert.equal(confirmRes.status, 200);
    const confirmJson = await confirmRes.json();
    assert.equal(confirmJson.order.order_status, "CONFIRMED");

    // 9. Admin Archives Product via DELETE /api/admin/products/:id
    const archiveRes = await fetch(`${baseUrl}/api/admin/products/${productId}`, {
      method: "DELETE",
      headers: { Cookie: adminCookie, "x-csrf-token": csrfToken },
    });
    assert.equal(archiveRes.status, 200);
    assert.equal((await archiveRes.json()).status, "ARCHIVED");

    const afterArchiveSearch = await fetch(`${baseUrl}/api/catalog/search?locale=ar&q=سلطانة`);
    assert.equal((await afterArchiveSearch.json()).total, 0);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test("Admin Product Edit (GET/PATCH /api/admin/products/:id), /ar/tracking & /fr/tracking, PDP canonical & per-page titles, and delivery quote 400 status", async () => {
  const sharedPg = createSharedMockPgForMedia();
  const baseRun = sharedPg.run.bind(sharedPg);
  sharedPg.run = async (command, payload = {}) => {
    if (command === "delivery_quote") {
      if (payload.wilayaCode === "99" || payload.communeCode === "9999") {
        return {
          error: "INVALID_WILAYA_COMMUNE",
          statusCode: 400,
          message: "Invalid or mismatched Wilaya/Commune combination",
        };
      }
      return {
        wilayaCode: payload.wilayaCode,
        communeCode: payload.communeCode,
        serviceable: false,
        options: [],
      };
    }
    return baseRun(command, payload);
  };

  const sharedSecrets = {
    sessionSecret: "e".repeat(40),
    csrfSecret: "k".repeat(40),
  };
  const staffDirectory = [
    {
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      email: "editor@afaf-el-asli.dz",
      fullName: "Atelier Editor",
      roles: ["OWNER_SUPER_ADMIN"],
      isActive: true,
      plainPasswordForTest: "EditorStrongPass#2026",
    },
  ];

  const handlerA = createRequestHandler({ ...sharedSecrets, staffDirectory, dbEngine: sharedPg });
  const handlerB = createRequestHandler({ ...sharedSecrets, staffDirectory, dbEngine: sharedPg });
  const serverA = createServer((req, res) => handlerA(req, res));
  const serverB = createServer((req, res) => handlerB(req, res));
  await new Promise((r) => serverA.listen(0, "127.0.0.1", r));
  await new Promise((r) => serverB.listen(0, "127.0.0.1", r));
  const baseA = `http://127.0.0.1:${serverA.address().port}`;
  const baseB = `http://127.0.0.1:${serverB.address().port}`;

  try {
    // 1. Admin login
    const loginRes = await fetch(`${baseA}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "editor@afaf-el-asli.dz", password: "EditorStrongPass#2026" }),
    });
    assert.equal(loginRes.status, 200);
    const cookieA = `afaf_session=${extractCookies(loginRes).afaf_session}`;
    const { csrfToken } = await loginRes.json();

    // 2. Create product
    const createRes = await fetch(`${baseA}/api/admin/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        categorySlug: "abayas",
        slug: "abaya-noor-edit-test",
        status: "PUBLISHED",
        basePriceCentimes: 1200000,
        translations: {
          ar: { name: "عباية نور الأصلية", description: "وصف أولي" },
          fr: { name: "Abaya Noor Originale", description: "Description initiale" },
        },
        variants: [
          {
            sku: "ABY-NOOR-42",
            colorCode: "wine",
            colorHex: "#64283E",
            colorNameAr: "عنابي",
            colorNameFr: "Bordeaux",
            abayaSize: 42,
            onHand: 5,
            reserved: 0,
          },
          {
            sku: "ABY-NOOR-44",
            colorCode: "wine",
            colorHex: "#64283E",
            colorNameAr: "عنابي",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 4,
            reserved: 0,
          },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const { id: productId, slug } = await createRes.json();

    // 3. Unauthenticated GET /api/admin/products/:id -> 401
    const unauthGet = await fetch(`${baseA}/api/admin/products/${productId}`);
    assert.equal(unauthGet.status, 401);

    // 4. Authenticated GET /api/admin/products/:id on cold Instance B -> 200 with full product
    const getB = await fetch(`${baseB}/api/admin/products/${productId}`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(getB.status, 200);
    const getBJson = await getB.json();
    assert.equal(getBJson.ok, true);
    assert.equal(getBJson.product.id, productId);
    assert.equal(getBJson.product.variants.length, 2);
    assert.equal(getBJson.product.translations.fr.name, "Abaya Noor Originale");

    // 5. Reject invalid Abaya size (45) without mutating product
    const badSizePatch = await fetch(`${baseA}/api/admin/products/${productId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        variants: [
          { sku: "ABY-NOOR-45", colorCode: "noir", colorHex: "#111111", abayaSize: 45, onHand: 3 },
        ],
      }),
    });
    assert.equal(badSizePatch.status, 400);

    // 6. Reject Hijab with numeric abayaSize (46)
    const badHijabPatch = await fetch(`${baseA}/api/admin/products/${productId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        categorySlug: "hijabs",
        variants: [
          { sku: "HIJ-NOOR-46", colorCode: "noir", colorHex: "#111111", abayaSize: 46, onHand: 3 },
        ],
      }),
    });
    assert.equal(badHijabPatch.status, 400);

    // 7. Full PATCH /api/admin/products/:id (price, translations, sizes 44 & 48, new colorHex & stock, reusing ABY-NOOR-44 without DUPLICATE_SKU)
    const patchRes = await fetch(`${baseA}/api/admin/products/${productId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieA, "x-csrf-token": csrfToken },
      body: JSON.stringify({
        status: "PUBLISHED",
        basePriceCentimes: 1550000,
        translations: {
          ar: { name: "عباية نور المحدّثة", description: "وصف محدث" },
          fr: { name: "Abaya Noor Mise à Jour", description: "Description mise à jour" },
        },
        variants: [
          {
            sku: "ABY-NOOR-44",
            colorCode: "emerald",
            colorHex: "#1B4D3E",
            colorNameAr: "زمردي",
            colorNameFr: "Émeraude",
            abayaSize: 44,
            onHand: 9,
          },
          {
            sku: "ABY-NOOR-48",
            colorCode: "emerald",
            colorHex: "#1B4D3E",
            colorNameAr: "زمردي",
            colorNameFr: "Émeraude",
            abayaSize: 48,
            stock: 7,
          },
        ],
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchJson = await patchRes.json();
    assert.equal(patchJson.ok, true);
    assert.equal(patchJson.product.basePriceCentimes, 1550000);
    assert.equal(patchJson.product.translations.ar.name, "عباية نور المحدّثة");
    assert.deepEqual(
      patchJson.product.variants.map((v) => ({ size: v.abayaSize, hex: v.colorHex, onHand: v.onHand })),
      [
        { size: 44, hex: "#1B4D3E", onHand: 9 },
        { size: 48, hex: "#1B4D3E", onHand: 7 },
      ],
    );

    // Verify cold Instance B sees updated product after sync
    const getAfterPatchB = await fetch(`${baseB}/api/admin/products/${productId}`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(getAfterPatchB.status, 200);
    const afterPatchJson = await getAfterPatchB.json();
    assert.equal(afterPatchJson.product.basePriceCentimes, 1550000);
    assert.deepEqual(afterPatchJson.product.variants.map((v) => v.abayaSize), [44, 48]);

    // 8. /ar/tracking & /fr/tracking never 404
    const [trackAr, trackFr] = await Promise.all([
      fetch(`${baseA}/ar/tracking`),
      fetch(`${baseA}/fr/tracking`),
    ]);
    assert.equal(trackAr.status, 200);
    assert.equal(trackFr.status, 200);
    const trackArHtml = await trackAr.text();
    assert.ok(trackArHtml.includes("<title>تتبع الشحنة والطلب — عفاف الأصلي | AFAF EL ASLI</title>"));

    // 9. PDP canonicalUrl points to exact product URL & unique per-page <title>
    const [pdpAr, pdpFr, abayasFr, hijabsFr, cartFr, faqFr] = await Promise.all([
      fetch(`${baseA}/ar/products/${slug}`),
      fetch(`${baseA}/fr/products/${slug}`),
      fetch(`${baseA}/fr/abayas`),
      fetch(`${baseA}/fr/hijabs`),
      fetch(`${baseA}/fr/cart`),
      fetch(`${baseA}/fr/faq`),
    ]);
    assert.equal(pdpAr.status, 200);
    assert.equal(pdpFr.status, 200);
    const pdpArHtml = await pdpAr.text();
    const pdpFrHtml = await pdpFr.text();
    assert.ok(
      pdpArHtml.includes(`/ar/products/${slug}"`) && pdpArHtml.includes('<link rel="canonical"'),
      "AR PDP canonical link must include exact /ar/products/:slug path",
    );
    assert.ok(
      pdpFrHtml.includes(`/fr/products/${slug}"`) && pdpFrHtml.includes('<link rel="canonical"'),
      "FR PDP canonical link must include exact /fr/products/:slug path",
    );
    assert.ok(pdpArHtml.includes("<title>عباية نور المحدّثة — عفاف الأصلي | AFAF EL ASLI</title>"));
    assert.ok(pdpFrHtml.includes("<title>Abaya Noor Mise à Jour — عفاف الأصلي | AFAF EL ASLI</title>"));
    assert.ok((await abayasFr.text()).includes("<title>Abayas — عفاف الأصلي | AFAF EL ASLI</title>"));
    assert.ok((await hijabsFr.text()).includes("<title>Hijabs — عفاف الأصلي | AFAF EL ASLI</title>"));
    assert.ok((await cartFr.text()).includes("<title>Panier — عفاف الأصلي | AFAF EL ASLI</title>"));
    assert.ok((await faqFr.text()).includes("<title>FAQ — عفاف الأصلي | AFAF EL ASLI</title>"));

    // 10. /api/delivery/quote & /api/delivery/quotes return HTTP 400 when statusCode is 400
    const [badQuote1, badQuote2] = await Promise.all([
      fetch(`${baseA}/api/delivery/quote?wilaya=99&commune=9999`),
      fetch(`${baseA}/api/delivery/quotes?wilaya=99&commune=9999`),
    ]);
    assert.equal(badQuote1.status, 400);
    assert.equal(badQuote2.status, 400);
    assert.equal((await badQuote1.json()).error, "INVALID_WILAYA_COMMUNE");
  } finally {
    await new Promise((r) => serverA.close(r));
    await new Promise((r) => serverB.close(r));
  }
});
