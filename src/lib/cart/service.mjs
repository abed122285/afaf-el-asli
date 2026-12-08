import { randomBytes, randomUUID } from "node:crypto";
import { formatDzdFromCentimes, resolveLocale } from "../i18n/index.mjs";

const MAX_QUANTITY_PER_LINE = 20;

export class CartError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message);
    this.name = "CartError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Shopping Cart Service (Phase 3).
 *
 * Rules:
 * - Supports guest carts (opaque random guestToken) & authenticated customer carts.
 * - Adding/updating/removing items NEVER reserves or decrements inventory.
 * - Prices, line totals, subtotals, and availability are ALWAYS calculated server-side
 *   from CatalogRepository + InventoryService (client prices/totals are ignored).
 * - Guest-to-account merge is atomic, deduplicates by variantId/SKU, caps to live stock,
 *   never silently discards items, and is idempotent against repeated execution.
 */
export class CartService {
  constructor({ catalogRepository, inventoryService }) {
    if (!catalogRepository || !inventoryService) {
      throw new Error("catalogRepository and inventoryService are required");
    }
    this.catalogRepository = catalogRepository;
    this.inventoryService = inventoryService;
    this.carts = new Map(); // cartId -> cart
    this.guestIndex = new Map(); // guestToken -> cartId
    this.customerIndex = new Map(); // customerId -> cartId
  }

  generateGuestToken() {
    return randomBytes(24).toString("hex");
  }

  _findVariantContext(variantId) {
    for (const product of this.catalogRepository.listAll()) {
      for (const variant of product.variants) {
        if (variant.id === variantId) {
          return { product, variant };
        }
      }
    }
    return null;
  }

  _getOrCreateCart({ customerId = null, guestToken = null, locale = "ar" }) {
    if (customerId) {
      const existingId = this.customerIndex.get(customerId);
      if (existingId && this.carts.has(existingId)) {
        return this.carts.get(existingId);
      }
      const cart = {
        id: randomUUID(),
        customerId,
        guestToken: null,
        status: "ACTIVE",
        locale: resolveLocale(locale),
        items: new Map(), // variantId -> { variantId, quantity, addedAt }
        mergedIntoCartId: null,
        mergedAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.carts.set(cart.id, cart);
      this.customerIndex.set(customerId, cart.id);
      return cart;
    }

    const token = guestToken || this.generateGuestToken();
    const existingId = this.guestIndex.get(token);
    if (existingId && this.carts.has(existingId)) {
      const existing = this.carts.get(existingId);
      if (existing.status === "ACTIVE") return existing;
    }

    const cart = {
      id: randomUUID(),
      customerId: null,
      guestToken: token,
      status: "ACTIVE",
      locale: resolveLocale(locale),
      items: new Map(),
      mergedIntoCartId: null,
      mergedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.carts.set(cart.id, cart);
    this.guestIndex.set(token, cart.id);
    return cart;
  }

  /**
   * Builds a fresh server-validated cart view (recalculating all prices & availability).
   */
  getCartView({ customerId = null, guestToken = null, locale = "ar" }) {
    const loc = resolveLocale(locale);
    let cart = null;
    if (customerId) {
      const id = this.customerIndex.get(customerId);
      cart = id ? this.carts.get(id) : null;
    } else if (guestToken) {
      const id = this.guestIndex.get(guestToken);
      const candidate = id ? this.carts.get(id) : null;
      cart = candidate && candidate.status === "ACTIVE" ? candidate : null;
    }

    if (!cart) {
      return {
        cartId: null,
        ownerType: customerId ? "CUSTOMER" : "GUEST",
        guestToken: customerId ? null : guestToken,
        locale: loc,
        currency: "DZD",
        items: [],
        itemCount: 0,
        subtotalCentimes: 0,
        subtotalFormatted: formatDzdFromCentimes(0, loc),
        hasUnavailableItems: false,
        reservesInventory: false,
      };
    }

    const items = [];
    let subtotalCentimes = 0;
    let itemCount = 0;
    let hasUnavailableItems = false;

    for (const entry of cart.items.values()) {
      const found = this._findVariantContext(entry.variantId);
      if (!found || found.product.status !== "PUBLISHED" || found.variant.isActive === false) {
        hasUnavailableItems = true;
        items.push({
          variantId: entry.variantId,
          sku: found?.variant?.sku ?? null,
          productSlug: found?.product?.slug ?? null,
          productName: found
            ? found.product.translations[loc]?.name || found.product.translations.ar.name
            : null,
          colorName: found
            ? loc === "ar"
              ? found.variant.colorNameAr
              : found.variant.colorNameFr
            : null,
          abayaSize: found?.variant?.abayaSize ?? null,
          quantity: entry.quantity,
          availableQuantity: 0,
          unitPriceCentimes: 0,
          unitPriceFormatted: formatDzdFromCentimes(0, loc),
          lineTotalCentimes: 0,
          lineTotalFormatted: formatDzdFromCentimes(0, loc),
          status: "UNAVAILABLE",
          reason: !found ? "VARIANT_DELETED" : "VARIANT_DISABLED_OR_UNPUBLISHED",
        });
        continue;
      }

      const { product, variant } = found;
      const stock = this.inventoryService.getStockByVariantId(variant.id);
      const available = stock ? stock.available : 0;
      const unitPriceCentimes = variant.priceOverrideCentimes ?? product.basePriceCentimes;

      let status = "AVAILABLE";
      let reason = null;
      if (available <= 0) {
        status = "UNAVAILABLE";
        reason = "OUT_OF_STOCK";
        hasUnavailableItems = true;
      } else if (entry.quantity > available) {
        status = "EXCEEDS_STOCK";
        reason = "INSUFFICIENT_STOCK";
        hasUnavailableItems = true;
      }

      const billableQty = status === "AVAILABLE" ? entry.quantity : 0;
      const lineTotalCentimes = unitPriceCentimes * billableQty;
      subtotalCentimes += lineTotalCentimes;
      itemCount += entry.quantity;

      items.push({
        variantId: variant.id,
        sku: variant.sku,
        productId: product.id,
        productSlug: product.slug,
        categorySlug: product.categorySlug,
        productName: product.translations[loc]?.name || product.translations.ar.name,
        colorCode: variant.colorCode,
        colorName: loc === "ar" ? variant.colorNameAr : variant.colorNameFr,
        abayaSize: variant.abayaSize,
        attributes: variant.attributes,
        quantity: entry.quantity,
        availableQuantity: available,
        unitPriceCentimes,
        unitPriceFormatted: formatDzdFromCentimes(unitPriceCentimes, loc),
        lineTotalCentimes,
        lineTotalFormatted: formatDzdFromCentimes(lineTotalCentimes, loc),
        status,
        reason,
      });
    }

    return {
      cartId: cart.id,
      ownerType: cart.customerId ? "CUSTOMER" : "GUEST",
      guestToken: cart.guestToken,
      locale: loc,
      currency: "DZD",
      items,
      itemCount,
      subtotalCentimes,
      subtotalFormatted: formatDzdFromCentimes(subtotalCentimes, loc),
      hasUnavailableItems,
      reservesInventory: false,
    };
  }

  addItem({ customerId = null, guestToken = null, variantId, quantity = 1, locale = "ar" }) {
    if (!variantId || typeof variantId !== "string") {
      throw new CartError("INVALID_VARIANT", "variantId is required");
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new CartError("INVALID_QUANTITY", "quantity must be a positive integer");
    }

    const found = this._findVariantContext(variantId);
    if (!found || found.product.status !== "PUBLISHED" || found.variant.isActive === false) {
      throw new CartError("VARIANT_UNAVAILABLE", "Variant does not exist or is unavailable", 404);
    }

    const stock = this.inventoryService.getStockByVariantId(variantId);
    const available = stock ? stock.available : 0;
    const cart = this._getOrCreateCart({ customerId, guestToken, locale });
    const existing = cart.items.get(variantId);
    const nextQty = (existing ? existing.quantity : 0) + quantity;
    const maxAllowed = Math.min(available, MAX_QUANTITY_PER_LINE);

    if (available <= 0 || nextQty > maxAllowed) {
      throw new CartError(
        "INSUFFICIENT_STOCK",
        `Requested quantity (${nextQty}) exceeds available stock (${available})`,
        409,
      );
    }

    cart.items.set(variantId, {
      variantId,
      quantity: nextQty,
      addedAt: existing ? existing.addedAt : new Date().toISOString(),
    });
    cart.updatedAt = new Date().toISOString();

    return this.getCartView({ customerId, guestToken: cart.guestToken, locale });
  }

  updateItemQuantity({ customerId = null, guestToken = null, variantId, quantity, locale = "ar" }) {
    if (!Number.isInteger(quantity) || quantity < 0) {
      throw new CartError("INVALID_QUANTITY", "quantity must be a non-negative integer");
    }
    if (quantity === 0) {
      return this.removeItem({ customerId, guestToken, variantId, locale });
    }

    const cart = this._getOrCreateCart({ customerId, guestToken, locale });
    if (!cart.items.has(variantId)) {
      throw new CartError("ITEM_NOT_IN_CART", "Variant is not in cart", 404);
    }

    const found = this._findVariantContext(variantId);
    if (!found || found.product.status !== "PUBLISHED" || found.variant.isActive === false) {
      throw new CartError("VARIANT_UNAVAILABLE", "Variant is no longer available", 409);
    }

    const stock = this.inventoryService.getStockByVariantId(variantId);
    const available = stock ? stock.available : 0;
    const maxAllowed = Math.min(available, MAX_QUANTITY_PER_LINE);
    if (quantity > maxAllowed) {
      throw new CartError(
        "INSUFFICIENT_STOCK",
        `Requested quantity (${quantity}) exceeds available stock (${available})`,
        409,
      );
    }

    const prev = cart.items.get(variantId);
    cart.items.set(variantId, { ...prev, quantity });
    cart.updatedAt = new Date().toISOString();

    return this.getCartView({ customerId, guestToken: cart.guestToken, locale });
  }

  removeItem({ customerId = null, guestToken = null, variantId, locale = "ar" }) {
    const cart = this._getOrCreateCart({ customerId, guestToken, locale });
    cart.items.delete(variantId);
    cart.updatedAt = new Date().toISOString();
    return this.getCartView({ customerId, guestToken: cart.guestToken, locale });
  }

  /**
   * Transactional & idempotent guest-to-account cart merge.
   * - Deduplicates identical variants by variantId/SKU.
   * - Caps merged quantities to live available stock & MAX_QUANTITY_PER_LINE.
   * - Never silently drops items; explicitly reports merged, adjusted, and unavailable items.
   */
  mergeGuestCartIntoCustomer({ guestToken, customerId, locale = "ar" }) {
    if (!customerId) throw new CartError("UNAUTHORIZED", "customerId is required", 401);
    const loc = resolveLocale(locale);
    const customerCart = this._getOrCreateCart({ customerId, locale: loc });

    if (!guestToken || !this.guestIndex.has(guestToken)) {
      return {
        alreadyMerged: false,
        mergedItems: [],
        adjustedItems: [],
        unavailableItems: [],
        cart: this.getCartView({ customerId, locale: loc }),
      };
    }

    const guestCart = this.carts.get(this.guestIndex.get(guestToken));
    if (!guestCart || guestCart.status === "MERGED") {
      return {
        alreadyMerged: true,
        mergedItems: [],
        adjustedItems: [],
        unavailableItems: [],
        cart: this.getCartView({ customerId, locale: loc }),
      };
    }

    // Snapshot customer cart items for atomic rollback if anything unexpected throws
    const backupCustomerItems = new Map(
      Array.from(customerCart.items.entries()).map(([k, v]) => [k, { ...v }]),
    );

    const mergedItems = [];
    const adjustedItems = [];
    const unavailableItems = [];

    try {
      for (const guestItem of guestCart.items.values()) {
        const found = this._findVariantContext(guestItem.variantId);
        if (!found || found.product.status !== "PUBLISHED" || found.variant.isActive === false) {
          unavailableItems.push({
            variantId: guestItem.variantId,
            sku: found?.variant?.sku ?? null,
            requestedQuantity: guestItem.quantity,
            reason: !found ? "VARIANT_DELETED" : "VARIANT_DISABLED_OR_UNPUBLISHED",
          });
          continue;
        }

        const stock = this.inventoryService.getStockByVariantId(guestItem.variantId);
        const available = stock ? stock.available : 0;
        const maxAllowed = Math.min(available, MAX_QUANTITY_PER_LINE);
        const existingCustomerItem = customerCart.items.get(guestItem.variantId);
        const combinedRequested = (existingCustomerItem ? existingCustomerItem.quantity : 0) + guestItem.quantity;

        if (maxAllowed <= 0) {
          unavailableItems.push({
            variantId: guestItem.variantId,
            sku: found.variant.sku,
            requestedQuantity: combinedRequested,
            reason: "OUT_OF_STOCK",
          });
          continue;
        }

        const finalQuantity = Math.min(combinedRequested, maxAllowed);
        customerCart.items.set(guestItem.variantId, {
          variantId: guestItem.variantId,
          quantity: finalQuantity,
          addedAt: existingCustomerItem ? existingCustomerItem.addedAt : guestItem.addedAt,
        });

        if (finalQuantity < combinedRequested) {
          adjustedItems.push({
            variantId: guestItem.variantId,
            sku: found.variant.sku,
            requestedQuantity: combinedRequested,
            finalQuantity,
            reason: "CAPPED_TO_AVAILABLE_STOCK",
          });
        } else {
          mergedItems.push({
            variantId: guestItem.variantId,
            sku: found.variant.sku,
            quantity: finalQuantity,
          });
        }
      }

      guestCart.status = "MERGED";
      guestCart.mergedIntoCartId = customerCart.id;
      guestCart.mergedAt = new Date().toISOString();
      guestCart.items.clear();
      customerCart.updatedAt = new Date().toISOString();
    } catch (err) {
      customerCart.items = backupCustomerItems;
      throw err;
    }

    return {
      alreadyMerged: false,
      mergedItems,
      adjustedItems,
      unavailableItems,
      cart: this.getCartView({ customerId, locale: loc }),
    };
  }
}
