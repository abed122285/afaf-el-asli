function extractCookie(res, name) {
  const raw = res.headers.get("set-cookie") || "";
  const match = raw.match(new RegExp(`${name}=[^;]+`));
  if (!match) throw new Error(`Cookie ${name} not found in Set-Cookie: ${raw}`);
  return match[0];
}

import test from "node:test";
import assert from "node:assert/strict";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";
import { InventoryService } from "../src/lib/inventory/service.mjs";
import { CartService } from "../src/lib/cart/service.mjs";
import { WishlistService } from "../src/lib/wishlist/service.mjs";
import { ForbiddenError, ROLES } from "../src/lib/security/rbac.mjs";
import { createFoundationApp } from "../src/server/app.mjs";

function createTestFixtures() {
  const catalog = new CatalogRepository({
    initialProducts: [
      {
        id: "prod-abaya-p3",
        slug: "abaya-p3-test",
        categorySlug: "abayas",
        status: "PUBLISHED",
        basePriceCentimes: 1400000,
        translations: {
          ar: { name: "عباءة اختبار مرحلة 3", description: "وصف اختباري" },
          fr: { name: "Abaya Test Phase 3", description: "Description test" },
        },
        variants: [
          {
            id: "var-last-unit",
            sku: "AFAF-P3-LAST-44",
            colorCode: "bordeaux",
            colorNameAr: "خمري",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 1,
            reserved: 0,
          },
          {
            id: "var-multi-unit",
            sku: "AFAF-P3-MULTI-46",
            colorCode: "noir",
            colorNameAr: "أسود",
            colorNameFr: "Noir",
            abayaSize: 46,
            onHand: 4,
            reserved: 1, // available = 3
          },
        ],
      },
      {
        id: "prod-hijab-p3",
        slug: "hijab-p3-test",
        categorySlug: "hijabs",
        status: "PUBLISHED",
        basePriceCentimes: 320000,
        translations: {
          ar: { name: "حجاب اختبار مرحلة 3", description: "وصف اختباري" },
          fr: { name: "Hijab Test Phase 3", description: "Description test" },
        },
        variants: [
          {
            id: "var-hijab-1",
            sku: "AFAF-P3-HJ-CHP",
            colorCode: "champagne",
            colorNameAr: "شامبانيا",
            colorNameFr: "Champagne",
            abayaSize: null,
            attributes: { dimensions: "190x75cm" },
            onHand: 2,
            reserved: 0,
          },
        ],
      },
    ],
  });

  const inventory = new InventoryService({ catalogRepository: catalog });
  const cart = new CartService({ catalogRepository: catalog, inventoryService: inventory });
  const wishlist = new WishlistService({ catalogRepository: catalog, inventoryService: inventory });
  return { catalog, inventory, cart, wishlist };
}

test("Concurrent reservation of the final available unit allows strictly 1 winner and prevents overselling", async () => {
  const { inventory } = createTestFixtures();

  const [r1, r2] = await Promise.allSettled([
    inventory.reserveStock({
      sku: "AFAF-P3-LAST-44",
      quantity: 1,
      reason: "Concurrent attempt A",
      idempotencyKey: "conc-a",
    }),
    inventory.reserveStock({
      sku: "AFAF-P3-LAST-44",
      quantity: 1,
      reason: "Concurrent attempt B",
      idempotencyKey: "conc-b",
    }),
  ]);

  const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
  const rejected = [r1, r2].filter((r) => r.status === "rejected");

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, "INSUFFICIENT_STOCK");

  const stock = inventory.getStockBySku("AFAF-P3-LAST-44");
  assert.equal(stock.onHand, 1);
  assert.equal(stock.reserved, 1);
  assert.equal(stock.available, 0);

  // Explicit release restores availability and is idempotent on repeat
  const reservationId = fulfilled[0].value.reservation.id;
  const rel1 = await inventory.releaseReservation({ reservationId, reason: "Released after test" });
  assert.equal(rel1.stock.available, 1);
  assert.equal(rel1.idempotentReplay, false);

  const rel2 = await inventory.releaseReservation({ reservationId, reason: "Duplicate release" });
  assert.equal(rel2.idempotentReplay, true);
  assert.equal(rel2.stock.available, 1);
});

test("Inventory adjustments enforce RBAC, record immutable ledger & audit logs, and support idempotency", async () => {
  const { inventory } = createTestFixtures();
  const invManager = { sub: "staff-inv", isActive: true, roles: [ROLES.INVENTORY_MANAGER] };
  const support = { sub: "staff-sup", isActive: true, roles: [ROLES.CUSTOMER_SUPPORT] };

  await assert.rejects(
    () =>
      inventory.adjustStock({
        sku: "AFAF-P3-MULTI-46",
        delta: 2,
        movementType: "RESTOCK",
        reason: "Unauthorized attempt",
        actorStaff: support,
      }),
    ForbiddenError,
  );

  // Cannot reduce on_hand below reserved (reserved=1, onHand=4 -> delta=-4 => onHand=0 < reserved=1)
  await assert.rejects(
    () =>
      inventory.adjustStock({
        sku: "AFAF-P3-MULTI-46",
        delta: -4,
        movementType: "ADJUSTMENT",
        reason: "Below reserved test",
        actorStaff: invManager,
      }),
    (err) => err.code === "INVARIANT_VIOLATION",
  );

  const adj1 = await inventory.adjustStock({
    sku: "AFAF-P3-MULTI-46",
    delta: 5,
    movementType: "RESTOCK",
    reason: "Workshop delivery batch",
    actorStaff: invManager,
    idempotencyKey: "restock-001",
  });
  assert.equal(adj1.stock.onHand, 9);
  assert.equal(adj1.stock.available, 8);
  assert.equal(adj1.idempotentReplay, false);

  // Idempotent replay does NOT double-apply
  const adj2 = await inventory.adjustStock({
    sku: "AFAF-P3-MULTI-46",
    delta: 5,
    movementType: "RESTOCK",
    reason: "Workshop delivery batch",
    actorStaff: invManager,
    idempotencyKey: "restock-001",
  });
  assert.equal(adj2.idempotentReplay, true);
  assert.equal(inventory.getStockBySku("AFAF-P3-MULTI-46").onHand, 9);

  assert.equal(inventory.listMovements("AFAF-P3-MULTI-46").length, 1);
  assert.equal(inventory.listAuditLogs().length, 1);
});

test("Cart operations NEVER reserve stock, compute prices server-side, and handle disabled variants gracefully", () => {
  const { catalog, inventory, cart } = createTestFixtures();

  const added = cart.addItem({ variantId: "var-multi-unit", quantity: 2, locale: "fr" });
  assert.equal(added.reservesInventory, false);
  assert.equal(added.subtotalCentimes, 2800000);
  // Confirm inventory reserved stayed unchanged at 1
  assert.equal(inventory.getStockByVariantId("var-multi-unit").reserved, 1);

  // Exceeding available stock (available=3) is rejected
  assert.throws(
    () => cart.updateItemQuantity({ guestToken: added.guestToken, variantId: "var-multi-unit", quantity: 4 }),
    (err) => err.code === "INSUFFICIENT_STOCK",
  );

  // Disabling a variant degrades gracefully in cart view without crashing
  const product = catalog.products.get("prod-abaya-p3");
  product.variants[1].isActive = false;
  const degraded = cart.getCartView({ guestToken: added.guestToken, locale: "ar" });
  assert.equal(degraded.hasUnavailableItems, true);
  assert.equal(degraded.items[0].status, "UNAVAILABLE");
  assert.equal(degraded.subtotalCentimes, 0);
});

test("Guest-to-account cart merge deduplicates by variant, caps to available stock, reports unavailable items, and is idempotent", () => {
  const { catalog, cart } = createTestFixtures();
  const customerId = "cust-1";

  // Customer already has 2 units of var-multi-unit (available=3)
  cart.addItem({ customerId, variantId: "var-multi-unit", quantity: 2 });

  // Guest has 2 units of var-multi-unit (combined 4 > available 3 -> capped to 3) + 1 unit of var-hijab-1
  const g1 = cart.addItem({ variantId: "var-multi-unit", quantity: 2 });
  cart.addItem({ guestToken: g1.guestToken, variantId: "var-hijab-1", quantity: 1 });

  // Make hijab unavailable right before merge to test explicit unavailable reporting
  catalog.products.get("prod-hijab-p3").status = "ARCHIVED";

  const report = cart.mergeGuestCartIntoCustomer({ guestToken: g1.guestToken, customerId, locale: "ar" });
  assert.equal(report.alreadyMerged, false);
  assert.equal(report.adjustedItems.length, 1);
  assert.equal(report.adjustedItems[0].requestedQuantity, 4);
  assert.equal(report.adjustedItems[0].finalQuantity, 3);
  assert.equal(report.unavailableItems.length, 1);
  assert.equal(report.unavailableItems[0].variantId, "var-hijab-1");
  assert.equal(report.cart.items.length, 1);
  assert.equal(report.cart.items[0].quantity, 3);

  // Repeated merge is safely idempotent (does not double-count)
  const repeat = cart.mergeGuestCartIntoCustomer({ guestToken: g1.guestToken, customerId, locale: "ar" });
  assert.equal(repeat.alreadyMerged, true);
  assert.equal(repeat.cart.items[0].quantity, 3);
});

test("Wishlist prevents duplicates, handles unavailable products gracefully, and merges guest-to-account idempotently", () => {
  const { catalog, wishlist } = createTestFixtures();
  const customerId = "cust-w1";

  const g1 = wishlist.addItem({ productId: "prod-abaya-p3" });
  assert.equal(g1.duplicate, false);
  const gDup = wishlist.addItem({ guestToken: g1.wishlist.guestToken, productId: "prod-abaya-p3" });
  assert.equal(gDup.duplicate, true);
  assert.equal(gDup.wishlist.itemCount, 1);

  wishlist.addItem({ guestToken: g1.wishlist.guestToken, productId: "prod-hijab-p3" });
  wishlist.addItem({ customerId, productId: "prod-abaya-p3" }); // overlap to test deduplication

  const merge = wishlist.mergeGuestWishlistIntoCustomer({
    guestToken: g1.wishlist.guestToken,
    customerId,
    locale: "fr",
  });
  assert.equal(merge.alreadyMerged, false);
  assert.equal(merge.addedCount, 1);
  assert.equal(merge.duplicateCount, 1);
  assert.equal(merge.wishlist.itemCount, 2);

  // Repeat merge is idempotent
  const repeat = wishlist.mergeGuestWishlistIntoCustomer({
    guestToken: g1.wishlist.guestToken,
    customerId,
    locale: "fr",
  });
  assert.equal(repeat.alreadyMerged, true);
  assert.equal(repeat.wishlist.itemCount, 2);

  // Deleting/archiving product degrades gracefully
  catalog.products.get("prod-hijab-p3").status = "ARCHIVED";
  const view = wishlist.getWishlistView({ customerId, locale: "ar" });
  const hijabEntry = view.items.find((i) => i.productId === "prod-hijab-p3");
  assert.equal(hijabEntry.isAvailable, false);
  assert.equal(hijabEntry.reason, "PRODUCT_UNPUBLISHED");
});

test("HTTP Phase 3 end-to-end: guest cart/wishlist -> login auto-merge, CSRF, RBAC, customer isolation & AR/FR pages", async () => {
  const { catalog, inventory, cart, wishlist } = createTestFixtures();
  const server = createFoundationApp({
    catalogRepository: catalog,
    inventoryService: inventory,
    cartService: cart,
    wishlistService: wishlist,
    staffDirectory: [
      {
        id: "staff-inv-1",
        email: "inv@afaf-test.local",
        plainPasswordForTest: "InvStrongPass#2026!",
        isActive: true,
        roles: [ROLES.INVENTORY_MANAGER],
      },
      {
        id: "staff-sup-1",
        email: "sup@afaf-test.local",
        plainPasswordForTest: "SupStrongPass#2026!",
        isActive: true,
        roles: [ROLES.CUSTOMER_SUPPORT],
      },
    ],
    customerDirectory: [
      {
        id: "cust-a",
        email: "amina@customer.local",
        plainPasswordForTest: "AminaStrongPass#2026!",
        isActive: true,
      },
      {
        id: "cust-b",
        email: "sara@customer.local",
        plainPasswordForTest: "SaraStrongPass#2026!",
        isActive: true,
      },
    ],
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Guest adds item to cart with forged client price (must be ignored by server!)
    const addCartRes = await fetch(`${baseUrl}/api/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        variantId: "var-multi-unit",
        quantity: 2,
        unitPriceCentimes: 1, // forged!
        subtotalCentimes: 1, // forged!
        locale: "ar",
      }),
    });
    assert.equal(addCartRes.status, 200);
    const guestCartCookie = addCartRes.headers.get("set-cookie").split(";")[0];
    const guestCartBody = await addCartRes.json();
    assert.equal(guestCartBody.subtotalCentimes, 2800000); // exact server price 2 * 1,400,000

    // 2. Guest adds product to wishlist
    const addWlRes = await fetch(`${baseUrl}/api/wishlist/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "prod-abaya-p3", locale: "ar" }),
    });
    assert.equal(addWlRes.status, 200);
    const guestWlCookie = addWlRes.headers.get("set-cookie").split(";")[0];

    // 3. Bilingual AR RTL & FR LTR Cart & Wishlist storefront pages render with guest cookie
    const arCartPage = await fetch(`${baseUrl}/ar/cart`, { headers: { Cookie: guestCartCookie } });
    assert.equal(arCartPage.status, 200);
    const arCartHtml = await arCartPage.text();
    assert.match(arCartHtml, /<html lang="ar" dir="rtl">/);
    assert.match(arCartHtml, /AFAF-P3-MULTI-46/);

    const frWlPage = await fetch(`${baseUrl}/fr/wishlist`, { headers: { Cookie: guestWlCookie } });
    assert.equal(frWlPage.status, 200);
    const frWlHtml = await frWlPage.text();
    assert.match(frWlHtml, /<html lang="fr" dir="ltr">/);
    assert.match(frWlHtml, /Abaya Test Phase 3/);

    // 4. Customer A logs in with guest cookies -> automatic transactional merge!
    const loginA = await fetch(`${baseUrl}/api/customer/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${guestCartCookie}; ${guestWlCookie}`,
      },
      body: JSON.stringify({
        email: "amina@customer.local",
        password: "AminaStrongPass#2026!",
        locale: "ar",
      }),
    });
    assert.equal(loginA.status, 200);
    const loginAData = await loginA.json();
    assert.equal(loginAData.cartMerge.mergedItems.length, 1);
    assert.equal(loginAData.wishlistMerge.addedCount, 1);
    const custACookie = extractCookie(loginA, "afaf_customer_session");

    // 5. Authenticated customer mutation without CSRF must return 403
    const noCsrfCart = await fetch(`${baseUrl}/api/cart/items/var-multi-unit`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: custACookie },
      body: JSON.stringify({ quantity: 1 }),
    });
    assert.equal(noCsrfCart.status, 403);

    // 6. Customer B cannot see Customer A's private cart or wishlist
    const loginB = await fetch(`${baseUrl}/api/customer/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "sara@customer.local",
        password: "SaraStrongPass#2026!",
      }),
    });
    const custBCookie = extractCookie(loginB, "afaf_customer_session");

    const cartB = await (await fetch(`${baseUrl}/api/cart`, { headers: { Cookie: custBCookie } })).json();
    const wlB = await (await fetch(`${baseUrl}/api/wishlist`, { headers: { Cookie: custBCookie } })).json();
    assert.equal(cartB.items.length, 0);
    assert.equal(wlB.items.length, 0);

    // 7. Admin Inventory RBAC: Customer Support gets 403, Inventory Manager gets 200 with CSRF
    const supLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "sup@afaf-test.local", password: "SupStrongPass#2026!" }),
    });
    const supCookie = supLogin.headers.get("set-cookie").split(";")[0];
    const supData = await supLogin.json();

    const supAdjust = await fetch(`${baseUrl}/api/admin/inventory/AFAF-P3-MULTI-46/adjust`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: supCookie,
        "X-CSRF-Token": supData.csrfToken,
      },
      body: JSON.stringify({ delta: 2, reason: "Should be forbidden" }),
    });
    assert.equal(supAdjust.status, 403);

    const invLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "inv@afaf-test.local", password: "InvStrongPass#2026!" }),
    });
    const invCookie = invLogin.headers.get("set-cookie").split(";")[0];
    const invData = await invLogin.json();

    const invAdjust = await fetch(`${baseUrl}/api/admin/inventory/AFAF-P3-MULTI-46/adjust`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: invCookie,
        "X-CSRF-Token": invData.csrfToken,
      },
      body: JSON.stringify({
        delta: 3,
        movementType: "RESTOCK",
        reason: "Verified workshop batch",
        idempotencyKey: "http-adj-1",
      }),
    });
    assert.equal(invAdjust.status, 200);
    const invAdjustBody = await invAdjust.json();
    assert.equal(invAdjustBody.stock.onHand, 7);
    assert.equal(invAdjustBody.stock.available, 6);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
