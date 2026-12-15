/**
 * AFAF EL ASLI — Stateless Serverless Persistence Bridge (Migration 0009)
 *
 * Bridges CatalogRepository, CartService, WishlistService, Customer Auth,
 * Session Revocation, and Rate Limiting to Supabase PostgreSQL 17 so every
 * Vercel Serverless instance shares a single authoritative state without
 * relying on local process memory across invocations.
 *
 * When running on local SQLite (dev/test), all operations remain zero-overhead no-ops
 * and preserve 100% existing behavior.
 */
import { PostgresTransactionalEngine } from "../db/postgres-engine.mjs";

const DEFAULT_CATALOG_TTL_MS = 5000;

export function isStatelessPgEngine(dbEngine) {
  return Boolean(
    dbEngine &&
      (dbEngine instanceof PostgresTransactionalEngine || dbEngine.isStatelessPg === true),
  );
}

export function createStatelessBridge({
  dbEngine,
  catalogRepository,
  cartService,
  wishlistService,
  customerMap,
  customersById,
  catalogTtlMs = DEFAULT_CATALOG_TTL_MS,
} = {}) {
  const enabled = isStatelessPgEngine(dbEngine);
  let lastCatalogHydratedAt = 0;
  const mediaDataCache = new Map();

  function normalizeHydratedMedia(mediaItem) {
    if (!mediaItem || typeof mediaItem !== "object") return mediaItem;
    const rawDataUrl =
      typeof mediaItem.imageDataUrl === "string" && mediaItem.imageDataUrl.startsWith("data:image/")
        ? mediaItem.imageDataUrl
        : typeof mediaItem.storageKey === "string" && mediaItem.storageKey.startsWith("data:image/")
          ? mediaItem.storageKey
          : null;
    const normalized = { ...mediaItem };
    delete normalized.imageDataUrl;
    if (rawDataUrl && normalized.id) {
      const publicUrl = `/api/media/${normalized.id}`;
      normalized.url = publicUrl;
      normalized.storageKey = publicUrl;
      Object.defineProperty(normalized, "imageDataUrl", {
        value: rawDataUrl,
        enumerable: false,
        writable: true,
        configurable: true,
      });
      mediaDataCache.set(normalized.id, normalized);
    } else if (!normalized.url && normalized.storageKey) {
      normalized.url = normalized.storageKey;
    }
    return normalized;
  }

  function serializeMediaForDb(mediaItem) {
    if (!mediaItem || typeof mediaItem !== "object") return mediaItem;
    const payload = { ...mediaItem };
    if (typeof mediaItem.imageDataUrl === "string" && mediaItem.imageDataUrl.startsWith("data:image/")) {
      payload.imageDataUrl = mediaItem.imageDataUrl;
    }
    return payload;
  }

  function applyHydratedProducts(products) {
    catalogRepository.products.clear();
    catalogRepository.skus.clear();
    for (const p of products || []) {
      if (Array.isArray(p.media)) {
        p.media = p.media.map(normalizeHydratedMedia);
      }
      catalogRepository.products.set(p.id, p);
      for (const v of p.variants || []) {
        if (v.sku) catalogRepository.skus.add(v.sku);
      }
    }
  }

  async function hydrateCatalogIfStale({ force = false } = {}) {
    if (!enabled) return;
    const now = Date.now();
    if (!force && lastCatalogHydratedAt > 0 && now - lastCatalogHydratedAt < catalogTtlMs) {
      return;
    }
    const res = await dbEngine.run("catalog_list_all", {});
    applyHydratedProducts(res?.products || []);
    lastCatalogHydratedAt = Date.now();
  }

  async function ensureCatalogHydrated(options = {}) {
    return hydrateCatalogIfStale(options);
  }

  function invalidateCatalogCache() {
    lastCatalogHydratedAt = 0;
  }

  async function syncProduct(product) {
    if (!enabled || !product) return;
    await dbEngine.run("sync_catalog_item", { product });
    await dbEngine.run("catalog_sync_product_variants", { product });
    for (const m of product.media || []) {
      const serialized = serializeMediaForDb(m);
      if (serialized.imageDataUrl && serialized.id) {
        mediaDataCache.set(serialized.id, m);
      }
      await dbEngine.run("catalog_sync_media", { productId: product.id, media: serialized });
    }
    invalidateCatalogCache();
  }

  async function syncMedia(productId, media) {
    if (!enabled || !productId || !media) return;
    const serialized = serializeMediaForDb(media);
    if (serialized.imageDataUrl && serialized.id) {
      mediaDataCache.set(serialized.id, media);
    }
    await dbEngine.run("catalog_sync_media", { productId, media: serialized });
    invalidateCatalogCache();
  }

  async function getMediaById(mediaId) {
    if (!mediaId) return null;
    if (mediaDataCache.has(mediaId)) {
      return mediaDataCache.get(mediaId);
    }
    for (const p of catalogRepository.products.values()) {
      const found = (p.media || []).find((m) => m.id === mediaId);
      if (found) return found;
    }
    if (!enabled) return null;
    const res = await dbEngine.run("catalog_get_media_by_id", { mediaId });
    if (res && res.media) {
      return normalizeHydratedMedia(res.media);
    }
    // Fallback: force-hydrate catalog in case the DB engine only implements catalog_list_all
    await hydrateCatalogIfStale({ force: true });
    if (mediaDataCache.has(mediaId)) {
      return mediaDataCache.get(mediaId);
    }
    for (const p of catalogRepository.products.values()) {
      const found = (p.media || []).find((m) => m.id === mediaId);
      if (found) return found;
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Customer Lookup & Registration
  // -------------------------------------------------------------------------
  async function findCustomerByEmail(email) {
    const normalized = String(email || "").trim().toLowerCase();
    if (!normalized) return null;
    if (!enabled) {
      return customerMap?.get(normalized) || null;
    }
    const res = await dbEngine.run("customer_get_by_email", { email: normalized });
    const customer = res?.customer || null;
    if (customer) {
      customerMap?.set(normalized, customer);
      customersById?.set(customer.id, customer);
    }
    return customer;
  }

  async function createCustomer(customer) {
    if (!enabled) return { ok: true, customer };
    const res = await dbEngine.run("customer_create_tx", { customer });
    if (res?.ok && res.customer) {
      const normalized = String(res.customer.email || "").trim().toLowerCase();
      customerMap?.set(normalized, res.customer);
      customersById?.set(res.customer.id, res.customer);
    }
    return res;
  }

  // -------------------------------------------------------------------------
  // Cart Hydration & Write-Through Persistence
  // -------------------------------------------------------------------------
  function _injectCartIntoService(cartData) {
    if (!cartData || !cartService) return null;
    const itemsMap = new Map();
    for (const item of cartData.items || []) {
      itemsMap.set(item.variantId, {
        variantId: item.variantId,
        quantity: item.quantity,
        addedAt: item.addedAt,
      });
    }
    const cartObj = {
      id: cartData.id,
      customerId: cartData.customerId || null,
      guestToken: cartData.guestToken || null,
      status: cartData.status || "ACTIVE",
      locale: cartData.locale || "ar",
      items: itemsMap,
      mergedIntoCartId: cartData.mergedIntoCartId || null,
      mergedAt: cartData.mergedAt || null,
      createdAt: cartData.createdAt || new Date().toISOString(),
      updatedAt: cartData.updatedAt || new Date().toISOString(),
    };
    cartService.carts.set(cartObj.id, cartObj);
    if (cartObj.customerId && cartObj.status === "ACTIVE") {
      cartService.customerIndex.set(cartObj.customerId, cartObj.id);
    }
    if (cartObj.guestToken && cartObj.status === "ACTIVE") {
      cartService.guestIndex.set(cartObj.guestToken, cartObj.id);
    }
    return cartObj;
  }

  async function hydrateCart({ customerId = null, guestToken = null } = {}) {
    if (!enabled || !cartService) return;
    if (customerId) {
      const res = await dbEngine.run("cart_load_state", { customerId });
      if (res?.cart) _injectCartIntoService(res.cart);
    }
    if (guestToken) {
      const res = await dbEngine.run("cart_load_state", { guestToken });
      if (res?.cart) _injectCartIntoService(res.cart);
    }
  }

  async function persistCartObject(cartObj) {
    if (!enabled || !cartObj) return;
    await dbEngine.run("cart_save_state", {
      cart: {
        id: cartObj.id,
        customerId: cartObj.customerId || null,
        guestToken: cartObj.guestToken || null,
        status: cartObj.status || "ACTIVE",
        locale: cartObj.locale || "ar",
        mergedIntoCartId: cartObj.mergedIntoCartId || null,
        mergedAt: cartObj.mergedAt || null,
        items: Array.from(cartObj.items?.values?.() || []),
      },
    });
  }

  async function persistCart({ customerId = null, guestToken = null } = {}) {
    if (!enabled || !cartService) return;
    if (customerId) {
      const id = cartService.customerIndex.get(customerId);
      if (id && cartService.carts.has(id)) {
        await persistCartObject(cartService.carts.get(id));
      }
    }
    if (guestToken) {
      const id = cartService.guestIndex.get(guestToken);
      if (id && cartService.carts.has(id)) {
        await persistCartObject(cartService.carts.get(id));
      }
    }
  }

  // -------------------------------------------------------------------------
  // Wishlist Hydration & Write-Through Persistence
  // -------------------------------------------------------------------------
  function _injectWishlistIntoService(wlData) {
    if (!wlData || !wishlistService) return null;
    const itemsMap = new Map();
    for (const item of wlData.items || []) {
      const key = wishlistService._itemKey(item.productId, item.variantId || null);
      itemsMap.set(key, {
        productId: item.productId,
        variantId: item.variantId || null,
        addedAt: item.addedAt,
      });
    }
    const wlObj = {
      id: wlData.id,
      customerId: wlData.customerId || null,
      guestToken: wlData.guestToken || null,
      status: wlData.status || "ACTIVE",
      items: itemsMap,
      mergedIntoWishlistId: wlData.mergedIntoWishlistId || null,
      mergedAt: wlData.mergedAt || null,
      createdAt: wlData.createdAt || new Date().toISOString(),
    };
    wishlistService.wishlists.set(wlObj.id, wlObj);
    if (wlObj.customerId && wlObj.status === "ACTIVE") {
      wishlistService.customerIndex.set(wlObj.customerId, wlObj.id);
    }
    if (wlObj.guestToken && wlObj.status === "ACTIVE") {
      wishlistService.guestIndex.set(wlObj.guestToken, wlObj.id);
    }
    return wlObj;
  }

  async function hydrateWishlist({ customerId = null, guestToken = null } = {}) {
    if (!enabled || !wishlistService) return;
    if (customerId) {
      const res = await dbEngine.run("wishlist_load_state", { customerId });
      if (res?.wishlist) _injectWishlistIntoService(res.wishlist);
    }
    if (guestToken) {
      const res = await dbEngine.run("wishlist_load_state", { guestToken });
      if (res?.wishlist) _injectWishlistIntoService(res.wishlist);
    }
  }

  async function persistWishlistObject(wlObj) {
    if (!enabled || !wlObj) return;
    await dbEngine.run("wishlist_save_state", {
      wishlist: {
        id: wlObj.id,
        customerId: wlObj.customerId || null,
        guestToken: wlObj.guestToken || null,
        status: wlObj.status || "ACTIVE",
        mergedIntoWishlistId: wlObj.mergedIntoWishlistId || null,
        mergedAt: wlObj.mergedAt || null,
        items: Array.from(wlObj.items?.values?.() || []),
      },
    });
  }

  async function persistWishlist({ customerId = null, guestToken = null } = {}) {
    if (!enabled || !wishlistService) return;
    if (customerId) {
      const id = wishlistService.customerIndex.get(customerId);
      if (id && wishlistService.wishlists.has(id)) {
        await persistWishlistObject(wishlistService.wishlists.get(id));
      }
    }
    if (guestToken) {
      const id = wishlistService.guestIndex.get(guestToken);
      if (id && wishlistService.wishlists.has(id)) {
        await persistWishlistObject(wishlistService.wishlists.get(id));
      }
    }
  }

  // -------------------------------------------------------------------------
  // Distributed Session Revocation & Rate Limiting
  // -------------------------------------------------------------------------
  async function revokeSession({ sessionId, actorType, actorId = null, expiresAt = null }) {
    if (!enabled || !sessionId) return;
    await dbEngine.run("session_revoke_tx", { sessionId, actorType, actorId, expiresAt });
  }

  async function revokeActor({ actorType, actorId }) {
    if (!enabled || !actorId) return;
    await dbEngine.run("actor_revoke_all_tx", { actorType, actorId });
  }

  async function isSessionRevoked(payload) {
    if (!enabled || !payload?.sid) return false;
    const issuedAtMs = payload.iat ? Number(payload.iat) * 1000 : 0;
    const res = await dbEngine.run("session_check_revoked", {
      sessionId: payload.sid,
      actorType: payload.actorType,
      actorId: payload.sub || null,
      issuedAtMs,
    });
    return Boolean(res?.revoked);
  }

  async function consumeRateLimit({ scope, clientIp, maxRequests, windowMs, fallbackLimiter }) {
    if (!enabled) {
      return fallbackLimiter ? fallbackLimiter.consume(clientIp) : { allowed: true, retryAfterMs: 0 };
    }
    return dbEngine.run("rate_limit_consume_tx", {
      bucketKey: `${scope}:${clientIp}`,
      maxRequests,
      windowMs,
    });
  }

  return {
    enabled,
    hydrateCatalogIfStale,
    ensureCatalogHydrated,
    invalidateCatalogCache,
    syncProduct,
    syncMedia,
    getMediaById,
    findCustomerByEmail,
    createCustomer,
    hydrateCart,
    persistCart,
    persistCartObject,
    hydrateWishlist,
    persistWishlist,
    persistWishlistObject,
    revokeSession,
    revokeActor,
    isSessionRevoked,
    consumeRateLimit,
  };
}
