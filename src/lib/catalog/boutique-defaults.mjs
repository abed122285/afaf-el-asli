/**
 * AFAF EL ASLI — Boutique Rail Assets & Live Catalog Resolver (V12)
 *
 * Resolves ONLY real PUBLISHED products from PostgreSQL/SQLite onto the interactive boutique rail.
 * Zero hardcoded fake/demo fallback products: when the catalog has no published items, returns [].
 * V12 replaces heavyweight .glb 3D models with lightweight manual-scrub 360° studio videos.
 */

export const BOUTIQUE_RAIL_ASSETS = Object.freeze({
  room: "/assets/boutique/room.webp",
  bag: "/assets/boutique/bag.webp",
  allowlist: Object.freeze([
    "room.webp",
    "bag.webp",
    "model_0.webp",
    "model_1.webp",
    "model_2.webp",
    "model_3.webp",
    "model_4.webp",
    "model_5.webp",
    "model_6.webp",
    "model_7.webp",
    "abaya_0.webp",
    "abaya_1.webp",
    "abaya_2.webp",
    "abaya_3.webp",
    "abaya_4.webp",
    "abaya_5.webp",
    "abaya_6.webp",
    "abaya_7.webp",
  ]),
  studioAllowlist: Object.freeze([
    "black-hanger.webp",
    "black-front.webp",
    "black-right.webp",
    "black-back.webp",
    "black-left.webp",
    "navy-hanger.webp",
    "navy-front.webp",
    "navy-right.webp",
    "navy-back.webp",
    "navy-left.webp",
  ]),
  videoAllowlist: Object.freeze(["black-abaya-360.mp4", "black-abaya-360-poster.webp"]),
});

const VALID_BOUTIQUE_CATS = new Set(["lace", "satin", "cape", "classic"]);

const CAT_LABELS = Object.freeze({
  lace: Object.freeze({ ar: "موديل دونتال", fr: "Modèle Dentelle" }),
  satin: Object.freeze({ ar: "موديل ساتان", fr: "Modèle Satin" }),
  cape: Object.freeze({ ar: "موديل كيمونو وكاب", fr: "Modèle Kimono & Cape" }),
  classic: Object.freeze({ ar: "موديل كلاسيك", fr: "Modèle Classique" }),
});

function inferBoutiqueCat(product, explicitCat = null) {
  const explicit = String(explicitCat || "").trim().toLowerCase();
  if (VALID_BOUTIQUE_CATS.has(explicit)) return explicit;

  const raw = String(
    product?.variants?.[0]?.attributes?.boutiqueCategory ||
      product?.modelName ||
      product?.translations?.ar?.name ||
      product?.translations?.fr?.name ||
      "",
  ).toLowerCase();
  if (VALID_BOUTIQUE_CATS.has(raw)) return raw;
  if (/دونتال|تطريز|سهرة|dentelle|brod|soir/.test(raw)) return "lace";
  if (/ساتان|حرير|satin|soie/.test(raw)) return "satin";
  if (/كيمونو|كاب|kimono|cape/.test(raw)) return "cape";
  return "classic";
}

export function cleanImageUrl(url) {
  if (typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("data:image/")
  ) {
    return trimmed;
  }
  return "";
}

export function cleanVideoUrl(url) {
  if (typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (
    trimmed.startsWith("/assets/boutique/videos/") ||
    trimmed.startsWith("/api/media/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  ) {
    return trimmed;
  }
  return "";
}

function cleanAnglesArray(rawAngles) {
  if (!Array.isArray(rawAngles) || rawAngles.length === 0) return [];
  const cleaned = rawAngles.slice(0, 4).map((entry) => cleanImageUrl(entry));
  if (!cleaned.some(Boolean)) return [];
  while (cleaned.length < 4) cleaned.push("");
  return cleaned;
}

function clampHangerOffsetY(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(-40, Math.min(40, Math.round(num)));
}

function resolveColorImage(media, variant, colorCode) {
  const direct = cleanImageUrl(variant?.imageUrl || variant?.attributes?.imageUrl || "");
  if (direct) return direct;

  if (!Array.isArray(media) || !media.length) return "";
  const byVariant = media.find(
    (m) => m && m.variantId && variant?.id && String(m.variantId) === String(variant.id) && cleanImageUrl(m.url),
  );
  if (byVariant) return cleanImageUrl(byVariant.url);

  const normalizedCode = String(colorCode || "").trim().toLowerCase();
  if (normalizedCode) {
    const byColor = media.find(
      (m) =>
        m &&
        m.colorCode &&
        String(m.colorCode).trim().toLowerCase() === normalizedCode &&
        cleanImageUrl(m.url),
    );
    if (byColor) return cleanImageUrl(byColor.url);
  }
  return "";
}

function resolveProductFallbackImages(live, override = null) {
  const media = Array.isArray(live?.media) ? live.media : [];
  const primaryMediaImg =
    cleanImageUrl(media.find((m) => m?.mediaType === "IMAGE" && cleanImageUrl(m.url))?.url) ||
    cleanImageUrl(media.find((m) => cleanImageUrl(m?.url))?.url);
  const detailMediaImg =
    cleanImageUrl(
      media.find((m) => m?.mediaType === "DETAIL_IMAGE" && String(m.url || "").includes("abaya_") && cleanImageUrl(m.url))
        ?.url,
    ) ||
    cleanImageUrl(media.find((m) => m?.mediaType === "DETAIL_IMAGE" && cleanImageUrl(m.url))?.url) ||
    primaryMediaImg;

  const modelImage = cleanImageUrl(override?.modelImage) || primaryMediaImg || detailMediaImg;
  const hangerImage = cleanImageUrl(override?.hangerImage) || detailMediaImg || modelImage;
  return { media, modelImage, hangerImage };
}

function resolveVideo360Poster(video360Url, overridePoster, fallbackImage) {
  const explicit = cleanImageUrl(overridePoster);
  if (explicit) return explicit;
  if (video360Url === "/assets/boutique/videos/black-abaya-360.mp4") {
    return "/assets/boutique/videos/black-abaya-360-poster.webp";
  }
  return fallbackImage || "";
}

function mapPublishedProductToRailItem(live, loc, override = null) {
  const { media, modelImage, hangerImage } = resolveProductFallbackImages(live, override);
  const video360Url = cleanVideoUrl(override?.video360Url);
  const video360Poster = resolveVideo360Poster(video360Url, override?.video360Poster, hangerImage || modelImage);
  const angles = cleanAnglesArray(override?.angles);
  const hangerOffsetY = clampHangerOffsetY(override?.hangerOffsetY);

  const colorMap = new Map();
  const variants = (Array.isArray(live.variants) ? live.variants : [])
    .filter((v) => v && v.isActive !== false)
    .map((v) => {
      const cKey = String(v.colorCode || "default").trim().toLowerCase() || "default";
      const nameAr = String(v.colorNameAr || "").trim();
      const nameFr = String(v.colorNameFr || "").trim();
      const displayName = loc === "fr" ? nameFr || nameAr || cKey : nameAr || nameFr || cKey;
      const colorImageUrl = resolveColorImage(media, v, cKey);

      if (!colorMap.has(cKey)) {
        colorMap.set(cKey, {
          code: cKey,
          hex: v.colorHex || "#5A1830",
          name: displayName,
          nameAr: nameAr || displayName,
          nameFr: nameFr || displayName,
          imageUrl: colorImageUrl || "",
        });
      } else if (colorImageUrl && !colorMap.get(cKey).imageUrl) {
        colorMap.get(cKey).imageUrl = colorImageUrl;
      }

      return {
        id: v.id,
        sku: v.sku,
        colorCode: cKey,
        abayaSize: v.abayaSize != null ? String(v.abayaSize) : "46",
        priceCentimes: v.priceOverrideCentimes ?? live.basePriceCentimes,
        available: Math.max(0, Number(v.onHand ?? 0) - Number(v.reserved ?? 0)),
      };
    });

  const cat = inferBoutiqueCat(live, override?.cat);
  const defaultCatLabel = CAT_LABELS[cat]?.[loc] || CAT_LABELS.classic[loc];
  const nameAr = String(live.translations?.ar?.name || "").trim();
  const nameFr = String(live.translations?.fr?.name || "").trim();
  const descAr = String(live.translations?.ar?.description || live.translations?.ar?.shortDescription || "").trim();
  const descFr = String(live.translations?.fr?.description || live.translations?.fr?.shortDescription || "").trim();

  const w = Number(override?.w) > 0 ? Number(override.w) : 350;
  const h = Number(override?.h) > 0 ? Number(override.h) : 760;
  const hookX = Number(override?.hookX) > 0 ? Number(override.hookX) : Math.round(w / 2);

  return {
    id: live.id,
    slug: live.slug,
    isLiveDb: true,
    name: loc === "fr" ? nameFr || nameAr : nameAr || nameFr,
    desc: loc === "fr" ? descFr || descAr : descAr || descFr,
    priceCentimes: live.basePriceCentimes,
    cat,
    catLabel: String(live.modelName || "").trim() || defaultCatLabel,
    modelImage,
    hangerImage,
    video360Url,
    video360Poster,
    angles,
    hangerOffsetY,
    w,
    h,
    hookX,
    colors: Array.from(colorMap.values()),
    variants,
  };
}

/**
 * Builds a plain lookup map keyed by both productId and lowercase slug of PUBLISHED products
 * to { video360Url, posterUrl } whenever video360Url is non-empty.
 */
export function buildVideo360Lookup(catalogProducts = [], boutiqueConfig = null) {
  const lookup = {};
  const allProducts = Array.isArray(catalogProducts) ? catalogProducts : [];
  const publishedProducts = allProducts.filter((p) => p && p.status === "PUBLISHED");
  if (!publishedProducts.length) return lookup;

  const configItems =
    boutiqueConfig && Array.isArray(boutiqueConfig.items) && boutiqueConfig.items.length > 0
      ? boutiqueConfig.items
      : [];
  if (!configItems.length) return lookup;

  const byId = new Map(publishedProducts.map((p) => [String(p.id || ""), p]));
  const bySlug = new Map(publishedProducts.map((p) => [String(p.slug || "").trim().toLowerCase(), p]));

  for (const entry of configItems) {
    if (!entry || entry.enabled === false) continue;
    const video360Url = cleanVideoUrl(entry.video360Url);
    if (!video360Url) continue;

    const pid = entry.productId != null ? String(entry.productId) : "";
    const slug = entry.slug != null ? String(entry.slug).trim().toLowerCase() : "";
    const live = (pid && byId.get(pid)) || (slug && bySlug.get(slug)) || null;
    if (!live) continue;

    const { modelImage, hangerImage } = resolveProductFallbackImages(live, entry);
    const posterUrl = resolveVideo360Poster(video360Url, entry.video360Poster, hangerImage || modelImage);
    const record = { video360Url, posterUrl };

    const liveId = live.id != null ? String(live.id) : "";
    const liveSlug = live.slug != null ? String(live.slug).trim().toLowerCase() : "";
    if (liveId) lookup[liveId] = record;
    if (liveSlug) lookup[liveSlug] = record;
  }

  return lookup;
}

/**
 * Resolves live boutique rail items strictly from PUBLISHED catalog products.
 * - If boutiqueConfig.items is provided and non-empty, resolves enabled configured items
 *   matching real PUBLISHED products (by productId or slug), sorted by order.
 * - Otherwise maps up to 12 real PUBLISHED abayas from catalogProducts.
 * - Never injects fake/demo fallback products: returns [] when no published products match.
 */
export function resolveBoutiqueRailItems(catalogProducts = [], locale = "ar", boutiqueConfig = null) {
  const loc = locale === "fr" ? "fr" : "ar";
  const allProducts = Array.isArray(catalogProducts) ? catalogProducts : [];
  const publishedProducts = allProducts.filter((p) => p && p.status === "PUBLISHED");

  if (!publishedProducts.length) {
    return [];
  }

  const configItems =
    boutiqueConfig && Array.isArray(boutiqueConfig.items) && boutiqueConfig.items.length > 0
      ? boutiqueConfig.items
      : null;

  if (configItems) {
    const byId = new Map(publishedProducts.map((p) => [String(p.id || ""), p]));
    const bySlug = new Map(publishedProducts.map((p) => [String(p.slug || "").trim().toLowerCase(), p]));
    const seenIds = new Set();

    const orderedEntries = configItems
      .map((entry, idx) => ({ entry, idx }))
      .filter(({ entry }) => entry && entry.enabled !== false)
      .sort((a, b) => {
        const ao = Number.isFinite(Number(a.entry.order)) ? Number(a.entry.order) : a.idx;
        const bo = Number.isFinite(Number(b.entry.order)) ? Number(b.entry.order) : b.idx;
        return ao - bo || a.idx - b.idx;
      });

    const resolved = [];
    for (const { entry } of orderedEntries) {
      const pid = entry.productId != null ? String(entry.productId) : "";
      const slug = entry.slug != null ? String(entry.slug).trim().toLowerCase() : "";
      const live = (pid && byId.get(pid)) || (slug && bySlug.get(slug)) || null;
      if (!live || seenIds.has(live.id)) continue;
      seenIds.add(live.id);
      resolved.push(mapPublishedProductToRailItem(live, loc, entry));
    }
    return resolved;
  }

  return publishedProducts
    .filter((p) => p.categorySlug === "abayas")
    .slice(0, 12)
    .map((live) => mapPublishedProductToRailItem(live, loc, null));
}
