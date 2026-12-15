import { createHash, randomBytes } from "node:crypto";
import { assertPermission, PERMISSIONS } from "../security/rbac.mjs";
import { generatePublicOrderReference } from "../security/session.mjs";
import { resolveLocale } from "../i18n/index.mjs";
import {
  normalizeAlgerianPhone,
  VERIFIED_ALGERIA_WILAYAS,
  VERIFIED_WILAYA_CHIEF_COMMUNES,
  DEFAULT_COD_PROVIDER,
  DEFAULT_COD_DELIVERY_ZONES,
} from "../geo/algeria.mjs";

export class CheckoutError extends Error {
  constructor(code, message, statusCode = 400, details = {}) {
    super(message);
    this.name = "CheckoutError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

function sha256Hex(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

/**
 * Phase 4 Checkout, Addresses, Algeria Delivery, Transactional Order Creation & COD Confirmation Service.
 * Backed by persistent SQLite 3.40 WAL BEGIN IMMEDIATE transactions (SqliteTransactionalEngine).
 */
export class CheckoutOrderService {
  constructor({ dbEngine, catalogRepository, cartService }) {
    if (!dbEngine || !catalogRepository || !cartService) {
      throw new Error("dbEngine, catalogRepository, and cartService are required");
    }
    this.db = dbEngine;
    this.catalogRepository = catalogRepository;
    this.cartService = cartService;
    this._initialized = false;
  }

  async ensureInitialized() {
    if (this._initialized) return;
    await this.db.init();
    const isTestEnv = String(process.env.NODE_ENV || "").toLowerCase() === "test";
    const isPostgres = String(process.env.DATABASE_URL || "").startsWith("postgres");
    let skipGeoImport = false;
    if (isPostgres) {
      try {
        const existing16 = await this.db.run("list_communes", { wilayaCode: "16" });
        if (existing16 && Array.isArray(existing16.communes) && existing16.communes.length >= 50) {
          skipGeoImport = true;
        }
      } catch {
        skipGeoImport = false;
      }
    }
    if (!skipGeoImport) {
      await this.db.run("import_geo", {
        wilayas: VERIFIED_ALGERIA_WILAYAS,
        communes: VERIFIED_WILAYA_CHIEF_COMMUNES,
      });
    }
    await this.syncCatalogToDb();
    if (!isTestEnv && isPostgres) {
      await this.ensureDefaultCodDeliveryZones();
    }
    this._initialized = true;
  }

  async ensureDefaultCodDeliveryZones() {
    try {
      const sample = await this.db.run("delivery_quote", { wilayaCode: "16", communeCode: "1601" });
      if (sample && Array.isArray(sample.options) && sample.options.length > 0) {
        return { seeded: false, reason: "already_configured" };
      }
      const res = await this.db.run("delivery_upsert", {
        provider: DEFAULT_COD_PROVIDER,
        zones: DEFAULT_COD_DELIVERY_ZONES,
      });
      return { seeded: true, zonesUpserted: res?.zonesUpserted || DEFAULT_COD_DELIVERY_ZONES.length };
    } catch {
      return { seeded: false, reason: "skipped" };
    }
  }

  async syncCatalogToDb() {
    for (const product of this.catalogRepository.listAll()) {
      await this.db.run("sync_catalog_item", { product });
    }
  }

  async syncActorToDb(actorType, actor) {
    await this.ensureInitialized();
    await this.db.run("sync_actor", { actorType, actor });
  }

  async syncVariantStockFromDb(variantIds) {
    for (const vid of variantIds) {
      const res = await this.db.run("get_variant_stock", { variantId: vid });
      if (!res.stock) continue;
      for (const product of this.catalogRepository.listAll()) {
        for (const variant of product.variants) {
          if (variant.id === vid) {
            variant.onHand = res.stock.on_hand;
            variant.reserved = res.stock.reserved;
          }
        }
      }
    }
  }

  // --- Algeria Geo ---
  async importVerifiedCommunes(communes) {
    await this.ensureInitialized();
    return this.db.run("import_geo", { wilayas: [], communes });
  }

  async listWilayas() {
    await this.ensureInitialized();
    return this.db.run("list_wilayas");
  }

  async listCommunes(wilayaCode) {
    await this.ensureInitialized();
    return this.db.run("list_communes", { wilayaCode });
  }

  // --- Customer Addresses ---
  _validateAddressInput(input) {
    if (!input || typeof input !== "object") {
      throw new CheckoutError("INVALID_ADDRESS", "Address payload is required");
    }
    const recipientName = String(input.recipientName || "").trim();
    const streetLine = String(input.streetLine || "").trim();
    const wilayaCode = String(input.wilayaCode || "").trim();
    const communeCode = String(input.communeCode || "").trim();

    if (recipientName.length < 2) {
      throw new CheckoutError("INVALID_ADDRESS", "Recipient full name is required");
    }
    if (streetLine.length < 4) {
      throw new CheckoutError("INVALID_ADDRESS", "Detailed street/address description is required");
    }
    if (!/^(0[1-9]|[1-6][0-9])$/.test(wilayaCode)) {
      throw new CheckoutError("INVALID_WILAYA", "Invalid Algerian wilaya code");
    }
    if (!communeCode) {
      throw new CheckoutError("INVALID_COMMUNE", "Commune selection is required");
    }

    let phoneE164;
    try {
      phoneE164 = normalizeAlgerianPhone(input.phone || input.phoneE164);
    } catch (err) {
      throw new CheckoutError("INVALID_PHONE", err.message);
    }

    return {
      label: input.label ? String(input.label).trim() : null,
      recipientName,
      phoneE164,
      email: input.email ? String(input.email).trim().toLowerCase() : null,
      wilayaCode,
      communeCode,
      streetLine,
      postalCode: input.postalCode ? String(input.postalCode).trim() : null,
      neighborhoodLandmark: input.neighborhoodLandmark
        ? String(input.neighborhoodLandmark).trim()
        : null,
      deliveryNotes: input.deliveryNotes ? String(input.deliveryNotes).trim() : null,
      isDefault: Boolean(input.isDefault),
    };
  }

  async listAddresses(customerId) {
    await this.ensureInitialized();
    return this.db.run("address_list", { customerId });
  }

  async createAddress(customerId, input) {
    await this.ensureInitialized();
    const address = this._validateAddressInput(input);
    return this.db.run("address_create", { customerId, address });
  }

  async updateAddress(customerId, addressId, input) {
    await this.ensureInitialized();
    const address = this._validateAddressInput(input);
    return this.db.run("address_update", { customerId, addressId, address });
  }

  async deleteAddress(customerId, addressId) {
    await this.ensureInitialized();
    return this.db.run("address_delete", { customerId, addressId });
  }

  // --- Delivery Configuration & Verified Quotes ---
  async configureDeliveryProvider({ actorStaff, provider, zones }) {
    assertPermission(actorStaff, PERMISSIONS.DELIVERY_CONFIGURE);
    await this.ensureInitialized();
    return this.db.run("delivery_upsert", { provider, zones });
  }

  async getDeliveryQuotes({ wilayaCode, communeCode }) {
    await this.ensureInitialized();
    return this.db.run("delivery_quote", { wilayaCode, communeCode });
  }

  // --- Transactional COD Order Creation ---
  async submitCodOrder({
    customerId = null,
    guestCartToken = null,
    idempotencyKey,
    paymentMethod = "COD",
    deliveryServiceType,
    deliveryProviderCode = null,
    addressInput,
    savedAddressId = null,
    acceptTerms = false,
    acceptPrivacy = false,
    cgvVersion = "v1.0-pending-legal",
    privacyVersion = "v1.0-pending-legal",
    expectedUnitPrices = null,
    locale = "ar",
  }) {
    await this.ensureInitialized();

    if (!idempotencyKey || typeof idempotencyKey !== "string" || idempotencyKey.trim().length < 8) {
      throw new CheckoutError("IDEMPOTENCY_KEY_REQUIRED", "A unique idempotencyKey (>= 8 chars) is required");
    }
    if (paymentMethod !== "COD") {
      throw new CheckoutError(
        "PAYMENT_METHOD_DISABLED",
        "Only Cash on Delivery (COD) is accepted; electronic payment is disabled.",
        400,
      );
    }
    if (!["HOME", "STOP_DESK"].includes(deliveryServiceType)) {
      throw new CheckoutError("INVALID_DELIVERY_METHOD", "deliveryServiceType must be HOME or STOP_DESK");
    }
    if (acceptTerms !== true || acceptPrivacy !== true) {
      throw new CheckoutError(
        "CONSENT_REQUIRED",
        "Explicit acceptance of Terms (CGV) and Privacy Policy is required before submitting an order",
      );
    }

    // Resolve address (either saved customer address with ownership check or inline guest/checkout address)
    let resolvedAddress;
    if (savedAddressId) {
      if (!customerId) {
        throw new CheckoutError("UNAUTHORIZED", "Saved addresses require an authenticated customer", 401);
      }
      const { addresses } = await this.listAddresses(customerId);
      const match = addresses.find((a) => a.id === savedAddressId);
      if (!match) {
        throw new CheckoutError("ADDRESS_NOT_FOUND", "Saved address not found for customer", 404);
      }
      resolvedAddress = {
        recipientName: match.recipient_name,
        phoneE164: match.phone_e164,
        email: null,
        wilayaCode: match.wilaya_code,
        communeCode: match.commune_code,
        streetLine: match.street_line,
        postalCode: match.postal_code,
        neighborhoodLandmark: match.neighborhood_landmark,
        deliveryNotes: match.delivery_notes,
      };
    } else {
      resolvedAddress = this._validateAddressInput(addressInput);
    }

    // Retrieve cart from CartService (server-side ownership & items; ignore any client totals/prices)
    const loc = resolveLocale(locale);
    const cartView = this.cartService.getCartView({
      customerId,
      guestToken: customerId ? null : guestCartToken,
      locale: loc,
    });
    if (!cartView.items.length) {
      throw new CheckoutError("EMPTY_CART", "Cart is empty", 400);
    }

    const rawGuestToken = customerId ? null : randomBytes(24).toString("hex");
    const guestAccessTokenHash = rawGuestToken ? sha256Hex(rawGuestToken) : null;
    const publicReference = generatePublicOrderReference();

    // Execute full atomic BEGIN IMMEDIATE DB transaction (validates geo, delivery quote, prices, reserves stock, creates order & snapshots)
    const txResult = await this.db.run("order_create_cod_tx", {
      idempotencyKey: idempotencyKey.trim(),
      locale: loc,
      customerId,
      cartItems: cartView.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      expectedUnitPrices: expectedUnitPrices || {},
      address: resolvedAddress,
      deliveryServiceType,
      deliveryProviderCode,
      publicReference,
      guestAccessTokenHash,
      cgvVersion,
      privacyVersion,
    });

    // Sync persisted reserved counts back to in-memory catalog projection & clear cart on fresh order
    const variantIds = cartView.items.map((i) => i.variantId);
    await this.syncVariantStockFromDb(variantIds);

    if (!txResult.idempotentReplay) {
      for (const item of cartView.items) {
        this.cartService.removeItem({
          customerId,
          guestToken: customerId ? null : guestCartToken,
          variantId: item.variantId,
          locale: loc,
        });
      }
    }

    return {
      ...txResult,
      guestAccessToken: txResult.idempotentReplay ? null : rawGuestToken,
    };
  }

  // --- Order Lookup (Guest & Customer) ---
  async getGuestOrder({ publicReference, guestAccessToken }) {
    await this.ensureInitialized();
    if (!publicReference || !guestAccessToken) {
      throw new CheckoutError("ACCESS_TOKEN_REQUIRED", "Order reference and guest access token are required", 401);
    }
    return this.db.run("order_get_guest", {
      publicReference,
      guestAccessTokenHash: sha256Hex(guestAccessToken),
    });
  }

  async listCustomerOrders(customerId) {
    await this.ensureInitialized();
    return this.db.run("order_list_customer", { customerId });
  }

  async getCustomerOrder({ customerId, publicReference }) {
    await this.ensureInitialized();
    return this.db.run("order_get_customer", { customerId, publicReference });
  }

  // --- Admin Order Management & COD Confirmation ---
  async listAdminOrders({ actorStaff, status = null, q = null, dateFrom = null, dateTo = null }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_READ);
    await this.ensureInitialized();
    return this.db.run("order_list_admin", { status, q, dateFrom, dateTo });
  }

  async getAdminOrder({ actorStaff, orderIdOrRef }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_READ);
    await this.ensureInitialized();
    return this.db.run("order_get_admin", { orderIdOrRef });
  }

  async recordConfirmationAttempt({ actorStaff, orderIdOrRef, channel, outcome, notes = "" }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_CONFIRM_COD);
    await this.ensureInitialized();
    return this.db.run("order_record_attempt", {
      orderIdOrRef,
      staffId: actorStaff.sub || actorStaff.id,
      channel,
      outcome,
      notes,
    });
  }

  async confirmCodOrder({ actorStaff, orderIdOrRef, channel = "PHONE", notes = "Confirmed manually with customer" }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_CONFIRM_COD);
    await this.ensureInitialized();
    return this.db.run("order_confirm_cod_tx", {
      orderIdOrRef,
      staffId: actorStaff.sub || actorStaff.id,
      channel,
      notes,
    });
  }

  async cancelCodOrder({ actorStaff, orderIdOrRef, reason }) {
    assertPermission(actorStaff, PERMISSIONS.ORDERS_CANCEL);
    await this.ensureInitialized();
    const result = await this.db.run("order_cancel_cod_tx", {
      orderIdOrRef,
      staffId: actorStaff.sub || actorStaff.id,
      reason,
    });
    const variantIds = (result.items || []).map((i) => i.variant_id).filter(Boolean);
    await this.syncVariantStockFromDb(variantIds);
    return result;
  }
}
