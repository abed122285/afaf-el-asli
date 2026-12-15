import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createRequestHandler } from "../src/server/app.mjs";
import { MIGRATION_FILES } from "../scripts/pg-migrate.mjs";
import { createCsrfToken } from "../src/lib/security/session.mjs";

const PROJECT_ROOT = process.cwd();

/**
 * Shared mock PostgreSQL store simulating Supabase PostgreSQL 17 shared across
 * two completely separate Vercel Serverless instances (Instance A & Instance B).
 */
function createSharedMockPgEngine() {
  const products = new Map();
  const customersByEmail = new Map();
  const customersById = new Map();
  const carts = new Map();
  const wishlists = new Map();
  const revokedSessions = new Set();
  const revokedActors = new Map();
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
            const idx = p.media.findIndex((m) => m.id === payload.media.id);
            if (idx >= 0) {
              p.media[idx] = structuredClone(payload.media);
            } else {
              p.media.push(structuredClone(payload.media));
            }
          }
          return { ok: true, id: payload.media?.id };
        }

        case "catalog_get_media_by_id": {
          for (const p of products.values()) {
            const hit = (p.media || []).find((m) => m.id === payload.mediaId);
            if (hit) return { media: structuredClone(hit) };
          }
          return { media: null };
        }

        case "catalog_list_all":
          return { products: Array.from(products.values()).map((p) => structuredClone(p)) };

        case "customer_get_by_email": {
          const c = customersByEmail.get(String(payload.email || "").toLowerCase()) || null;
          return { customer: c ? structuredClone(c) : null };
        }

        case "customer_get_by_id": {
          const c = customersById.get(payload.customerId) || null;
          return { customer: c ? structuredClone(c) : null };
        }

        case "customer_create_tx": {
          const c = structuredClone(payload.customer);
          const email = String(c.email || "").toLowerCase();
          if (customersByEmail.has(email)) {
            return { error: "EMAIL_ALREADY_REGISTERED", statusCode: 409 };
          }
          customersByEmail.set(email, c);
          customersById.set(c.id, c);
          return { ok: true, customer: structuredClone(c) };
        }

        case "cart_load_state": {
          for (const c of carts.values()) {
            if (c.status !== "ACTIVE") continue;
            if (payload.customerId && c.customerId === payload.customerId) return { cart: structuredClone(c) };
            if (payload.guestToken && c.guestToken === payload.guestToken) return { cart: structuredClone(c) };
          }
          return { cart: null };
        }

        case "cart_save_state": {
          const c = structuredClone(payload.cart);
          carts.set(c.id, c);
          return { ok: true, cartId: c.id };
        }

        case "wishlist_load_state": {
          for (const w of wishlists.values()) {
            if (w.status !== "ACTIVE") continue;
            if (payload.customerId && w.customerId === payload.customerId) return { wishlist: structuredClone(w) };
            if (payload.guestToken && w.guestToken === payload.guestToken) return { wishlist: structuredClone(w) };
          }
          return { wishlist: null };
        }

        case "wishlist_save_state": {
          const w = structuredClone(payload.wishlist);
          wishlists.set(w.id, w);
          return { ok: true, wishlistId: w.id };
        }

        case "session_revoke_tx":
          revokedSessions.add(payload.sessionId);
          return { ok: true };

        case "actor_revoke_all_tx":
          revokedActors.set(`${payload.actorType}:${payload.actorId}`, Date.now());
          return { ok: true };

        case "session_check_revoked": {
          if (revokedSessions.has(payload.sessionId)) return { revoked: true };
          const revokedAfter = revokedActors.get(`${payload.actorType}:${payload.actorId}`);
          if (revokedAfter && (!payload.issuedAtMs || payload.issuedAtMs <= revokedAfter)) {
            return { revoked: true };
          }
          return { revoked: false };
        }

        case "rate_limit_consume_tx": {
          const now = Date.now();
          const key = payload.bucketKey;
          const maxReq = Number(payload.maxRequests || 10);
          const winMs = Number(payload.windowMs || 60000);
          let entry = rateBuckets.get(key);
          if (!entry || entry.expiresAt <= now) {
            entry = { count: 1, expiresAt: now + winMs };
          } else {
            entry.count += 1;
          }
          rateBuckets.set(key, entry);
          return {
            allowed: entry.count <= maxReq,
            remaining: Math.max(0, maxReq - entry.count),
            retryAfterMs: entry.count > maxReq ? Math.max(0, entry.expiresAt - now) : 0,
          };
        }

        default:
          return { ok: true };
      }
    },
  };
}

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

test("Migration 0009: registered in scripts/pg-migrate.mjs and defines stateless serverless tables", () => {
  assert.ok(MIGRATION_FILES.includes("0009_stateless_serverless_persistence.sql"));
  const sql = readFileSync(join(PROJECT_ROOT, "db", "migrations", "0009_stateless_serverless_persistence.sql"), "utf8");
  assert.ok(sql.includes("ALTER COLUMN phone_e164 DROP NOT NULL"));
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS revoked_sessions"));
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS revoked_actors"));
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS rate_limit_buckets"));
});

test("Multi-Instance Vercel Serverless Parity: Instance A <-> Instance B share catalog, customer auth, cart/wishlist merge, session revocation & distributed rate limiting", async () => {
  const sharedPg = createSharedMockPgEngine();
  const sharedSecrets = {
    sessionSecret: "s".repeat(40),
    csrfSecret: "c".repeat(40),
  };
  const staffDirectory = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      email: "owner@afaf-el-asli.dz",
      fullName: "Super Admin",
      roles: ["OWNER_SUPER_ADMIN"],
      isActive: true,
      plainPasswordForTest: "OwnerStrongPass#2026",
    },
  ];

  // Two completely isolated serverless instances with ZERO shared in-memory state
  const handlerA = createRequestHandler({ ...sharedSecrets, staffDirectory, dbEngine: sharedPg });
  const handlerB = createRequestHandler({ ...sharedSecrets, staffDirectory, dbEngine: sharedPg });

  const serverA = createServer((req, res) => handlerA(req, res));
  const serverB = createServer((req, res) => handlerB(req, res));
  await new Promise((r) => serverA.listen(0, "127.0.0.1", r));
  await new Promise((r) => serverB.listen(0, "127.0.0.1", r));
  const baseA = `http://127.0.0.1:${serverA.address().port}`;
  const baseB = `http://127.0.0.1:${serverB.address().port}`;

  try {
    // 1. Admin logs in on Instance A and creates a PUBLISHED abaya
    const staffLogin = await fetch(`${baseA}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner@afaf-el-asli.dz", password: "OwnerStrongPass#2026" }),
    });
    assert.equal(staffLogin.status, 200);
    const staffCookies = extractCookies(staffLogin);
    const { csrfToken: staffCsrf } = await staffLogin.json();

    const createProd = await fetch(`${baseA}/api/admin/products`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `afaf_session=${staffCookies.afaf_session}`,
        "x-csrf-token": staffCsrf,
      },
      body: JSON.stringify({
        categorySlug: "abayas",
        slug: "abaya-noor-velours",
        status: "PUBLISHED",
        basePriceCentimes: 1250000,
        hasVerifiedDetails: true,
        translations: {
          ar: { name: "عباية نور المخملية", description: "عباية فاخرة من ورشة عفاف الأصلي" },
          fr: { name: "Abaya Noor Velours", description: "Abaya de luxe Atelier Afaf El Asli" },
        },
        variants: [
          {
            id: "22222222-2222-4222-8222-222222222222",
            sku: "ABY-NOOR-44",
            colorCode: "bordeaux",
            colorHex: "#64283E",
            colorNameAr: "عنابي عميق",
            colorNameFr: "Bordeaux profond",
            abayaSize: 44,
            onHand: 5,
            reserved: 0,
          },
        ],
      }),
    });
    assert.equal(createProd.status, 201);
    const { id: prodId } = await createProd.json();

    // Verify Instance B immediately discovers the product from PostgreSQL!
    const searchB = await fetch(`${baseB}/api/catalog/search?locale=ar&q=نور`);
    assert.equal(searchB.status, 200);
    const searchBJson = await searchB.json();
    assert.equal(searchBJson.total, 1);
    assert.equal(searchBJson.items[0].slug, "abaya-noor-velours");

    // 2. Guest adds item to cart & wishlist on Instance A
    const addCartA = await fetch(`${baseA}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId: "22222222-2222-4222-8222-222222222222", quantity: 2, locale: "ar" }),
    });
    assert.equal(addCartA.status, 200);
    const guestCartCookie = extractCookies(addCartA).afaf_guest_cart;
    assert.ok(guestCartCookie);

    const addWlA = await fetch(`${baseA}/api/wishlist/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: prodId, variantId: "22222222-2222-4222-8222-222222222222", locale: "ar" }),
    });
    assert.equal(addWlA.status, 200);
    const guestWlCookie = extractCookies(addWlA).afaf_guest_wishlist;
    assert.ok(guestWlCookie);

    // Verify Instance B sees the exact guest cart before login!
    const guestCartB = await fetch(`${baseB}/api/cart?locale=ar`, {
      headers: { Cookie: `afaf_guest_cart=${guestCartCookie}` },
    });
    assert.equal(guestCartB.status, 200);
    const guestCartBJson = await guestCartB.json();
    assert.equal(guestCartBJson.itemCount, 2);

    // 3. Customer registers on Instance A -> logs in on Instance B with guest cookies -> cart & wishlist merge across instances!
    const publicCsrf = createCsrfToken("public", sharedSecrets.csrfSecret);
    const regA = await fetch(`${baseA}/api/customer/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-csrf-token": publicCsrf },
      body: JSON.stringify({
        fullName: "أمينة بن علي",
        email: "amina@example.dz",
        phone: "0550123456",
        password: "AminaStrongPassword#2026",
        preferredLocale: "ar",
      }),
    });
    assert.equal(regA.status, 201);

    const loginB = await fetch(`${baseB}/api/customer/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `afaf_guest_cart=${guestCartCookie}; afaf_guest_wishlist=${guestWlCookie}`,
      },
      body: JSON.stringify({ email: "amina@example.dz", password: "AminaStrongPassword#2026", locale: "ar" }),
    });
    assert.equal(loginB.status, 200);
    const custCookiesB = extractCookies(loginB);
    const loginBJson = await loginB.json();
    assert.equal(loginBJson.ok, true);
    assert.equal(loginBJson.cartMerge.mergedItems.length, 1);
    assert.equal(loginBJson.wishlistMerge.addedCount, 1);

    // Instance A immediately reads the merged customer cart & wishlist!
    const custCartA = await fetch(`${baseA}/api/cart?locale=ar`, {
      headers: { Cookie: `afaf_customer_session=${custCookiesB.afaf_customer_session}` },
    });
    assert.equal(custCartA.status, 200);
    assert.equal((await custCartA.json()).itemCount, 2);

    // 4. Customer logs out on Instance A -> Instance B immediately rejects the revoked token with 401!
    const logoutA = await fetch(`${baseA}/api/customer/auth/logout`, {
      method: "POST",
      headers: {
        Cookie: `afaf_customer_session=${custCookiesB.afaf_customer_session}`,
        "x-csrf-token": loginBJson.csrfToken,
      },
    });
    assert.equal(logoutA.status, 200);

    const meB = await fetch(`${baseB}/api/customer/auth/me`, {
      headers: { Cookie: `afaf_customer_session=${custCookiesB.afaf_customer_session}` },
    });
    assert.equal(meB.status, 401);

    // 5. Distributed rate limiting across Instance A (5 hits) + Instance B (5 hits) -> 11th hit on Instance B returns 429!
    for (let i = 0; i < 5; i++) {
      const rA = await fetch(`${baseA}/api/customer/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": "198.51.100.77" },
        body: JSON.stringify({ email: "nobody@example.dz", password: "wrong" }),
      });
      assert.equal(rA.status, 401);
      const rB = await fetch(`${baseB}/api/customer/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": "198.51.100.77" },
        body: JSON.stringify({ email: "nobody@example.dz", password: "wrong" }),
      });
      assert.equal(rB.status, 401);
    }
    const blockedB = await fetch(`${baseB}/api/customer/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": "198.51.100.77" },
      body: JSON.stringify({ email: "nobody@example.dz", password: "wrong" }),
    });
    assert.equal(blockedB.status, 429);
  } finally {
    await new Promise((r) => serverA.close(r));
    await new Promise((r) => serverB.close(r));
  }
});
