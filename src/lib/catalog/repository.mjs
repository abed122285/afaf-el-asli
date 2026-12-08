import { randomUUID } from "node:crypto";
import {
  evaluateSizeAssistantAvailability,
  validateVariantAttributes,
} from "../domain/state-machines.mjs";
import { formatDzdFromCentimes, normalizeSearchText, resolveLocale } from "../i18n/index.mjs";
import { searchAndFilterCatalog, suggestSearchTerms } from "./search.mjs";

const ALLOWED_CATEGORIES = new Set(["abayas", "hijabs"]);

/**
 * Catalog Repository (Phase 2).
 * Starts EMPTY by default (zero fabricated products, prices, or stock).
 * Enforces all PRD FR-010..FR-026, FR-030..FR-037, FR-040..FR-046, FR-150..FR-157 invariants.
 */
export class CatalogRepository {
  constructor({ initialProducts = [] } = {}) {
    this.products = new Map();
    this.skus = new Set();
    this.auditLog = [];
    for (const p of initialProducts) {
      this.createProduct(p, { actorStaffId: "seed-test-fixture", skipAudit: true });
    }
  }

  createProduct(input, { actorStaffId = null, skipAudit = false } = {}) {
    if (!ALLOWED_CATEGORIES.has(input.categorySlug)) {
      throw new Error(`Invalid category '${input.categorySlug}'. Launch MVP allows only 'abayas' and 'hijabs'.`);
    }
    if (!input.slug || typeof input.slug !== "string") {
      throw new Error("Product slug is required");
    }
    if (this.findBySlug(input.slug)) {
      throw new Error(`Duplicate product slug '${input.slug}'`);
    }
    if (!Number.isSafeInteger(input.basePriceCentimes) || input.basePriceCentimes < 0) {
      throw new Error("basePriceCentimes must be a non-negative integer (no floats)");
    }
    if (!input.translations?.ar?.name || !input.translations?.fr?.name) {
      throw new Error("Both Arabic (ar) and French (fr) product names are required (PRD FR-004, FR-012)");
    }

    const id = input.id || randomUUID();
    const product = {
      id,
      slug: input.slug.trim().toLowerCase(),
      categorySlug: input.categorySlug,
      status: input.status || "DRAFT",
      basePriceCentimes: input.basePriceCentimes,
      currencyCode: "DZD",
      hasVerifiedDetails: Boolean(input.hasVerifiedDetails),
      translations: {
        ar: {
          name: input.translations.ar.name,
          shortDescription: input.translations.ar.shortDescription || "",
          description: input.translations.ar.description || "",
          fabricDetails: input.translations.ar.fabricDetails || null,
          careInstructions: input.translations.ar.careInstructions || null,
          searchNormalized: normalizeSearchText(
            `${input.translations.ar.name} ${input.translations.ar.description || ""}`,
          ),
        },
        fr: {
          name: input.translations.fr.name,
          shortDescription: input.translations.fr.shortDescription || "",
          description: input.translations.fr.description || "",
          fabricDetails: input.translations.fr.fabricDetails || null,
          careInstructions: input.translations.fr.careInstructions || null,
          searchNormalized: normalizeSearchText(
            `${input.translations.fr.name} ${input.translations.fr.description || ""}`,
          ),
        },
      },
      media: Array.isArray(input.media) ? input.media : [],
      variants: [],
      createdAt: input.createdAt || new Date().toISOString(),
    };

    this.products.set(id, product);
    if (Array.isArray(input.variants)) {
      for (const v of input.variants) {
        this.addVariant(id, v, { actorStaffId, skipAudit: true });
      }
    }

    if (!skipAudit) {
      this.auditLog.push({
        action: "PRODUCT_CREATED",
        entityType: "product",
        entityId: id,
        actorStaffId,
        createdAt: new Date().toISOString(),
      });
    }
    return product;
  }

  addVariant(productId, variantInput, { actorStaffId = null, skipAudit = false } = {}) {
    const product = this.products.get(productId);
    if (!product) throw new Error(`Product '${productId}' not found`);

    const sku = String(variantInput.sku || "").trim().toUpperCase();
    if (!sku) throw new Error("Unique SKU is required");
    if (this.skus.has(sku)) {
      throw new Error(`DUPLICATE_SKU: '${sku}' already exists`);
    }

    validateVariantAttributes({
      categorySlug: product.categorySlug,
      abayaSize: variantInput.abayaSize ?? null,
      attributes: variantInput.attributes ?? {},
    });

    const onHand = variantInput.onHand ?? 0;
    const reserved = variantInput.reserved ?? 0;
    if (!Number.isInteger(onHand) || onHand < 0 || !Number.isInteger(reserved) || reserved < 0 || reserved > onHand) {
      throw new Error("Invalid inventory counts: require 0 <= reserved <= onHand");
    }

    const variant = {
      id: variantInput.id || randomUUID(),
      productId,
      sku,
      colorCode: String(variantInput.colorCode || "").trim().toLowerCase(),
      colorHex: variantInput.colorHex || null,
      colorNameAr: variantInput.colorNameAr || "",
      colorNameFr: variantInput.colorNameFr || "",
      abayaSize: product.categorySlug === "abayas" ? variantInput.abayaSize : null,
      attributes: variantInput.attributes ?? {},
      priceOverrideCentimes: variantInput.priceOverrideCentimes ?? null,
      onHand,
      reserved,
      isActive: variantInput.isActive !== false,
    };

    this.skus.add(sku);
    product.variants.push(variant);

    if (!skipAudit) {
      this.auditLog.push({
        action: "VARIANT_ADDED",
        entityType: "product_variant",
        entityId: variant.id,
        actorStaffId,
        after: { sku, onHand },
        createdAt: new Date().toISOString(),
      });
    }
    return variant;
  }

  findBySlug(slug) {
    const normalized = String(slug || "").trim().toLowerCase();
    for (const product of this.products.values()) {
      if (product.slug === normalized) return product;
    }
    return null;
  }

  listAll() {
    return Array.from(this.products.values());
  }

  query(options = {}) {
    return searchAndFilterCatalog(this.listAll(), options);
  }

  suggest(rawQuery, locale = "ar", limit = 6) {
    return suggestSearchTerms(this.listAll(), rawQuery, resolveLocale(locale), limit);
  }

  /**
   * Projects a public Product Detail payload enforcing:
   * - Per-SKU real-time availability (FR-015, FR-024, FR-026)
   * - Verified-only fabric/care disclosure (FR-016)
   * - Authentic media filtering (no fake 360/video controls unless real assets exist)
   * - Disabled automated Abaya size recommendation unless workshop chart approved (FR-033)
   */
  getPublicProductDetail(slug, locale = "ar", { sizeAssistantFeatureFlag = false, workshopChartApproved = false } = {}) {
    const product = this.findBySlug(slug);
    if (!product || product.status !== "PUBLISHED") return null;
    const loc = resolveLocale(locale);
    const trans = product.translations[loc];

    const variants = product.variants
      .filter((v) => v.isActive)
      .map((v) => {
        const available = Math.max(0, v.onHand - v.reserved);
        const priceCentimes = v.priceOverrideCentimes ?? product.basePriceCentimes;
        return {
          id: v.id,
          sku: v.sku,
          colorCode: v.colorCode,
          colorHex: v.colorHex,
          colorName: loc === "ar" ? v.colorNameAr : v.colorNameFr,
          abayaSize: v.abayaSize,
          attributes: v.attributes,
          priceCentimes,
          priceFormatted: formatDzdFromCentimes(priceCentimes, loc),
          availableQuantity: available,
          inStock: available > 0,
        };
      });

    const verifiedMedia = product.media
      .filter((m) => m.isVerifiedAuthentic === true)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

    return {
      id: product.id,
      slug: product.slug,
      categorySlug: product.categorySlug,
      locale: loc,
      name: trans.name,
      shortDescription: trans.shortDescription,
      description: trans.description,
      fabricDetails: product.hasVerifiedDetails ? trans.fabricDetails : null,
      careInstructions: product.hasVerifiedDetails ? trans.careInstructions : null,
      basePriceCentimes: product.basePriceCentimes,
      priceFormatted: formatDzdFromCentimes(product.basePriceCentimes, loc),
      inStock: variants.some((v) => v.inStock),
      variants,
      media: verifiedMedia,
      hasVideo: verifiedMedia.some((m) => m.mediaType === "VIDEO"),
      has360: verifiedMedia.some((m) => m.mediaType === "SEQ_360"),
      sizeAssistant:
        product.categorySlug === "abayas"
          ? evaluateSizeAssistantAvailability({
              featureFlagEnabled: sizeAssistantFeatureFlag,
              workshopChartApproved,
            })
          : null,
    };
  }
}
