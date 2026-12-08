import { randomBytes, randomUUID } from "node:crypto";
import { formatDzdFromCentimes, resolveLocale } from "../i18n/index.mjs";

export class WishlistError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message);
    this.name = "WishlistError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Wishlist Service (Phase 3).
 *
 * Rules:
 * - Supports guest wishlists & authenticated customer wishlists.
 * - Prevents duplicate entries (including when variantId is null).
 * - NEVER reserves inventory.
 * - Handles deleted, unpublished, or out-of-stock products gracefully.
 * - Guest-to-account merge is deduplicated and idempotent.
 */
export class WishlistService {
  constructor({ catalogRepository, inventoryService }) {
    if (!catalogRepository || !inventoryService) {
      throw new Error("catalogRepository and inventoryService are required");
    }
    this.catalogRepository = catalogRepository;
    this.inventoryService = inventoryService;
    this.wishlists = new Map();
    this.guestIndex = new Map();
    this.customerIndex = new Map();
  }

  generateGuestToken() {
    return randomBytes(24).toString("hex");
  }

  _itemKey(productId, variantId = null) {
    return `${productId}::${variantId || "NONE"}`;
  }

  _getOrCreateWishlist({ customerId = null, guestToken = null }) {
    if (customerId) {
      const id = this.customerIndex.get(customerId);
      if (id && this.wishlists.has(id)) return this.wishlists.get(id);
      const wl = {
        id: randomUUID(),
        customerId,
        guestToken: null,
        status: "ACTIVE",
        items: new Map(),
        mergedIntoWishlistId: null,
        mergedAt: null,
        createdAt: new Date().toISOString(),
      };
      this.wishlists.set(wl.id, wl);
      this.customerIndex.set(customerId, wl.id);
      return wl;
    }

    const token = guestToken || this.generateGuestToken();
    const id = this.guestIndex.get(token);
    if (id && this.wishlists.has(id)) {
      const existing = this.wishlists.get(id);
      if (existing.status === "ACTIVE") return existing;
    }
    const wl = {
      id: randomUUID(),
      customerId: null,
      guestToken: token,
      status: "ACTIVE",
      items: new Map(),
      mergedIntoWishlistId: null,
      mergedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.wishlists.set(wl.id, wl);
    this.guestIndex.set(token, wl.id);
    return wl;
  }

  getWishlistView({ customerId = null, guestToken = null, locale = "ar" }) {
    const loc = resolveLocale(locale);
    let wl = null;
    if (customerId) {
      const id = this.customerIndex.get(customerId);
      wl = id ? this.wishlists.get(id) : null;
    } else if (guestToken) {
      const id = this.guestIndex.get(guestToken);
      const candidate = id ? this.wishlists.get(id) : null;
      wl = candidate && candidate.status === "ACTIVE" ? candidate : null;
    }

    if (!wl) {
      return {
        wishlistId: null,
        ownerType: customerId ? "CUSTOMER" : "GUEST",
        guestToken: customerId ? null : guestToken,
        locale: loc,
        items: [],
        itemCount: 0,
        reservesInventory: false,
      };
    }

    const items = [];
    for (const entry of wl.items.values()) {
      const product = this.catalogRepository.products.get(entry.productId) || null;
      if (!product || product.status !== "PUBLISHED") {
        items.push({
          productId: entry.productId,
          variantId: entry.variantId,
          slug: product?.slug ?? null,
          name: product ? product.translations[loc]?.name || product.translations.ar.name : null,
          priceFormatted: null,
          isAvailable: false,
          reason: !product ? "PRODUCT_DELETED" : "PRODUCT_UNPUBLISHED",
          addedAt: entry.addedAt,
        });
        continue;
      }

      const activeVariants = product.variants.filter((v) => v.isActive !== false);
      const inStock = activeVariants.some((v) => {
        const s = this.inventoryService.getStockByVariantId(v.id);
        return Boolean(s && s.available > 0);
      });

      items.push({
        productId: product.id,
        variantId: entry.variantId,
        slug: product.slug,
        categorySlug: product.categorySlug,
        name: product.translations[loc]?.name || product.translations.ar.name,
        basePriceCentimes: product.basePriceCentimes,
        priceFormatted: formatDzdFromCentimes(product.basePriceCentimes, loc),
        isAvailable: inStock,
        reason: inStock ? null : "OUT_OF_STOCK",
        addedAt: entry.addedAt,
      });
    }

    return {
      wishlistId: wl.id,
      ownerType: wl.customerId ? "CUSTOMER" : "GUEST",
      guestToken: wl.guestToken,
      locale: loc,
      items,
      itemCount: items.length,
      reservesInventory: false,
    };
  }

  addItem({ customerId = null, guestToken = null, productId, variantId = null, locale = "ar" }) {
    if (!productId || typeof productId !== "string") {
      throw new WishlistError("INVALID_PRODUCT", "productId is required");
    }
    const product = this.catalogRepository.products.get(productId);
    if (!product || product.status !== "PUBLISHED") {
      throw new WishlistError("PRODUCT_NOT_FOUND", "Product not found or unavailable", 404);
    }
    if (variantId) {
      const foundVariant = product.variants.find((v) => v.id === variantId && v.isActive !== false);
      if (!foundVariant) {
        throw new WishlistError("VARIANT_NOT_FOUND", "Variant does not belong to product", 404);
      }
    }

    const wl = this._getOrCreateWishlist({ customerId, guestToken });
    const key = this._itemKey(productId, variantId);
    const isDuplicate = wl.items.has(key);
    if (!isDuplicate) {
      wl.items.set(key, { productId, variantId, addedAt: new Date().toISOString() });
    }

    return {
      duplicate: isDuplicate,
      wishlist: this.getWishlistView({ customerId, guestToken: wl.guestToken, locale }),
    };
  }

  removeItem({ customerId = null, guestToken = null, productId, variantId = null, locale = "ar" }) {
    const wl = this._getOrCreateWishlist({ customerId, guestToken });
    if (variantId) {
      wl.items.delete(this._itemKey(productId, variantId));
    } else {
      for (const [key, entry] of wl.items.entries()) {
        if (entry.productId === productId) {
          wl.items.delete(key);
        }
      }
    }
    return this.getWishlistView({ customerId, guestToken: wl.guestToken, locale });
  }

  mergeGuestWishlistIntoCustomer({ guestToken, customerId, locale = "ar" }) {
    if (!customerId) throw new WishlistError("UNAUTHORIZED", "customerId is required", 401);
    const customerWl = this._getOrCreateWishlist({ customerId });

    if (!guestToken || !this.guestIndex.has(guestToken)) {
      return {
        alreadyMerged: false,
        addedCount: 0,
        duplicateCount: 0,
        unavailableItems: [],
        wishlist: this.getWishlistView({ customerId, locale }),
      };
    }

    const guestWl = this.wishlists.get(this.guestIndex.get(guestToken));
    if (!guestWl || guestWl.status === "MERGED") {
      return {
        alreadyMerged: true,
        addedCount: 0,
        duplicateCount: 0,
        unavailableItems: [],
        wishlist: this.getWishlistView({ customerId, locale }),
      };
    }

    let addedCount = 0;
    let duplicateCount = 0;
    const unavailableItems = [];

    for (const [key, entry] of guestWl.items.entries()) {
      const product = this.catalogRepository.products.get(entry.productId);
      if (!product || product.status !== "PUBLISHED") {
        unavailableItems.push({
          productId: entry.productId,
          reason: !product ? "PRODUCT_DELETED" : "PRODUCT_UNPUBLISHED",
        });
      }
      if (customerWl.items.has(key)) {
        duplicateCount += 1;
      } else {
        customerWl.items.set(key, { ...entry });
        addedCount += 1;
      }
    }

    guestWl.status = "MERGED";
    guestWl.mergedIntoWishlistId = customerWl.id;
    guestWl.mergedAt = new Date().toISOString();
    guestWl.items.clear();

    return {
      alreadyMerged: false,
      addedCount,
      duplicateCount,
      unavailableItems,
      wishlist: this.getWishlistView({ customerId, locale }),
    };
  }
}
