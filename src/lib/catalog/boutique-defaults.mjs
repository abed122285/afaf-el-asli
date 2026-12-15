/**
 * AFAF EL ASLI — Boutique Rail Default Models & Rail Resolver
 *
 * Defines the 8 signature atelier abaya models (matching migration 0010_boutique_default_models.sql)
 * and resolves live catalog products from PostgreSQL/SQLite onto the interactive boutique rail.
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
});

export const BOUTIQUE_DEFAULT_MODELS = Object.freeze([
  {
    index: 0,
    slug: "abaya-dentelle-royale",
    skuPrefix: "AF-DNT",
    basePriceCentimes: 980000,
    cat: "lace",
    modelName: "دونتال ملكي",
    catLabelAr: "موديل دونتال",
    catLabelFr: "Modèle Dentelle",
    nameAr: "عباية دونتال ملكي",
    nameFr: "Abaya Dentelle Royale",
    descAr: "عباية ساتان حريري باللون العنابي المميز لورشة عفاف، مزينة بدونتال ذهبي فاخر على الأكمام بقصّة محتشمة للمناسبات.",
    descFr: "Abaya en satin soyeux bordeaux signature de l'atelier Afaf, ornée de dentelle dorée aux poignets avec une coupe modeste de cérémonie.",
    modelImage: "/assets/boutique/model_0.webp",
    hangerImage: "/assets/boutique/abaya_0.webp",
    w: 356,
    h: 760,
    hookX: 175.4,
    colors: [
      { code: "burgundy", hex: "#5A1830", ar: "عنابي ملكي", fr: "Bordeaux Royal" },
      { code: "noir", hex: "#19181A", ar: "أسود", fr: "Noir" },
      { code: "mocha", hex: "#8C6D5E", ar: "موكا", fr: "Moka" },
    ],
  },
  {
    index: 1,
    slug: "abaya-sultana-ivoire",
    skuPrefix: "AF-SLT",
    basePriceCentimes: 1150000,
    cat: "lace",
    modelName: "تطريز سلطانة",
    catLabelAr: "موديل تطريز",
    catLabelFr: "Modèle Brodé",
    nameAr: "عباية سلطانة العاج",
    nameFr: "Abaya Sultana Ivoire",
    descAr: "تصميم عاجي دافئ من الكريب الحريري بتطريز ذهبي شامبانيا على الصدر، يمنح إطلالة راقية في الأعياد.",
    descFr: "Création ivoire chaleureuse en crêpe soyeux rehaussée d'une broderie or champagne sur le buste pour une allure distinguée.",
    modelImage: "/assets/boutique/model_1.webp",
    hangerImage: "/assets/boutique/abaya_1.webp",
    w: 347,
    h: 760,
    hookX: 170.9,
    colors: [
      { code: "ivory", hex: "#EFE6D8", ar: "عاجي لؤلؤي", fr: "Ivoire Nacré" },
      { code: "champagne", hex: "#D4BE9E", ar: "شامبانيا", fr: "Champagne" },
      { code: "blush", hex: "#C9A5A7", ar: "وردي هادئ", fr: "Rose Poudré" },
    ],
  },
  {
    index: 2,
    slug: "abaya-yasmine-tlemcen",
    skuPrefix: "AF-YSM",
    basePriceCentimes: 920000,
    cat: "satin",
    modelName: "ساتان ياسمين",
    catLabelAr: "موديل ساتان",
    catLabelFr: "Modèle Satin",
    nameAr: "عباية ياسمين تلمسان",
    nameFr: "Abaya Yasmine Tlemcen",
    descAr: "عباية ناعمة بلون الوردي البودري الهادئ مع أزرار لؤلؤية على المعصم وتفصيل واسع مريح.",
    descFr: "Abaya fluide rose poudré agrémentée de boutons nacrés aux poignets et d'une coupe ample très confortable.",
    modelImage: "/assets/boutique/model_2.webp",
    hangerImage: "/assets/boutique/abaya_2.webp",
    w: 326,
    h: 760,
    hookX: 160.8,
    colors: [
      { code: "blush", hex: "#C59B9D", ar: "وردي بودري", fr: "Rose Poudré" },
      { code: "ivory", hex: "#EDE3D6", ar: "عاجي", fr: "Ivoire" },
      { code: "burgundy", hex: "#5A1830", ar: "عنابي", fr: "Bordeaux" },
    ],
  },
  {
    index: 3,
    slug: "abaya-nuit-alger",
    skuPrefix: "AF-NUI",
    basePriceCentimes: 1040000,
    cat: "classic",
    modelName: "كلاسيك ليل",
    catLabelAr: "موديل كلاسيك",
    catLabelFr: "Modèle Classique",
    nameAr: "عباية ليل الجزائر",
    nameFr: "Abaya Nuit d'Alger",
    descAr: "عباية سوداء فاخرة بخطوط ذهبية رفيعة على الأكمام، قطعة أساسية أنيقة للعمل والخروجات المسائية.",
    descFr: "Abaya noire raffinée soulignée de fins liserés dorés aux manches, une pièce maîtresse du quotidien aux soirées.",
    modelImage: "/assets/boutique/model_3.webp",
    hangerImage: "/assets/boutique/abaya_3.webp",
    w: 356,
    h: 760,
    hookX: 175.4,
    colors: [
      { code: "noir", hex: "#19181A", ar: "أسود فاحم", fr: "Noir Profond" },
      { code: "navy", hex: "#1C2438", ar: "كحلي ليلي", fr: "Bleu Nuit" },
      { code: "emerald", hex: "#14473A", ar: "زمردي", fr: "Émeraude" },
    ],
  },
  {
    index: 4,
    slug: "abaya-ambre-sahara",
    skuPrefix: "AF-AMB",
    basePriceCentimes: 890000,
    cat: "cape",
    modelName: "كيمونو عنبر",
    catLabelAr: "موديل كيمونو",
    catLabelFr: "Modèle Kimono",
    nameAr: "عباية عنبر الصحراء",
    nameFr: "Abaya Ambre du Sahara",
    descAr: "كيمونو ساتان بلون الرمل الدافئ مع حزام قابل للربط يمنحك حرية التنسيق بين القصّة الواسعة أو المحددة.",
    descFr: "Kimono en satin ton sable chaleureux avec ceinture nouable offrant une silhouette fluide ou structurée.",
    modelImage: "/assets/boutique/model_4.webp",
    hangerImage: "/assets/boutique/abaya_4.webp",
    w: 378,
    h: 760,
    hookX: 187.2,
    colors: [
      { code: "sand", hex: "#CCB39B", ar: "رملي شامبانيا", fr: "Sable Champagne" },
      { code: "mocha", hex: "#917263", ar: "موكا", fr: "Moka" },
      { code: "noir", hex: "#19181A", ar: "أسود", fr: "Noir" },
    ],
  },
  {
    index: 5,
    slug: "abaya-emeraude-casbah",
    skuPrefix: "AF-EMR",
    basePriceCentimes: 1220000,
    cat: "lace",
    modelName: "سهرة زمرد",
    catLabelAr: "موديل سهرة",
    catLabelFr: "Modèle Soirée",
    nameAr: "عباية زمرد القصبة",
    nameFr: "Abaya Émeraude Casbah",
    descAr: "عباية سهرة فاخرة باللون الزمردي العميق مطرزة بخيوط ذهبية متناسقة على الطول والأكمام.",
    descFr: "Abaya de soirée vert émeraude profond délicatement brodée de fils dorés sur la longueur et les manches.",
    modelImage: "/assets/boutique/model_5.webp",
    hangerImage: "/assets/boutique/abaya_5.webp",
    w: 363,
    h: 760,
    hookX: 181.0,
    colors: [
      { code: "emerald", hex: "#14473A", ar: "أخضر زمردي", fr: "Vert Émeraude" },
      { code: "burgundy", hex: "#5A1830", ar: "عنابي ملكي", fr: "Bordeaux Royal" },
      { code: "noir", hex: "#19181A", ar: "أسود", fr: "Noir" },
    ],
  },
  {
    index: 6,
    slug: "abaya-rose-blida",
    skuPrefix: "AF-BLD",
    basePriceCentimes: 1100000,
    cat: "cape",
    modelName: "كاب وردة",
    catLabelAr: "موديل كاب",
    catLabelFr: "Modèle Cape",
    nameAr: "عباية وردة البليدة",
    nameFr: "Abaya Rose de Blida",
    descAr: "تصميم كاب بطبقات شيفون متدرجة تمنح حركة انسيابية ساحرة مع ثبات وحشمة تامة.",
    descFr: "Coupe cape à volants en mousseline fluide offrant un mouvement gracieux et une couvrance impeccable.",
    modelImage: "/assets/boutique/model_6.webp",
    hangerImage: "/assets/boutique/abaya_6.webp",
    w: 332,
    h: 760,
    hookX: 164.6,
    colors: [
      { code: "plum", hex: "#531B36", ar: "برغندي بنفسجي", fr: "Prune Bordeaux" },
      { code: "noir", hex: "#19181A", ar: "أسود", fr: "Noir" },
      { code: "sand", hex: "#C9B199", ar: "رملي", fr: "Sable" },
    ],
  },
  {
    index: 7,
    slug: "abaya-perle-orient",
    skuPrefix: "AF-PRL",
    basePriceCentimes: 960000,
    cat: "classic",
    modelName: "بليسيه لؤلؤة",
    catLabelAr: "موديل بليسيه",
    catLabelFr: "Modèle Plissé",
    nameAr: "عباية لؤلؤة الشرق",
    nameFr: "Abaya Perle d'Orient",
    descAr: "عباية بليسيه ناعمة بلون الموكا الهادئ مزينة بأزرار لؤلؤية أمامية لإطلالة يومية متجددة.",
    descFr: "Abaya plissée ton moka doux ornée de boutons perlés sur le devant pour une élégance quotidienne.",
    modelImage: "/assets/boutique/model_7.webp",
    hangerImage: "/assets/boutique/abaya_7.webp",
    w: 337,
    h: 760,
    hookX: 167.4,
    colors: [
      { code: "mocha", hex: "#917263", ar: "موكا دافئ", fr: "Moka Chaleureux" },
      { code: "blush", hex: "#C59B9D", ar: "وردي بودري", fr: "Rose Poudré" },
      { code: "noir", hex: "#19181A", ar: "أسود", fr: "Noir" },
    ],
  },
]);

function inferBoutiqueCat(product, fallbackCat = "classic") {
  const raw = String(
    product?.variants?.[0]?.attributes?.boutiqueCategory ||
      product?.modelName ||
      product?.translations?.ar?.name ||
      product?.translations?.fr?.name ||
      "",
  ).toLowerCase();
  if (raw === "lace" || raw === "satin" || raw === "cape" || raw === "classic") return raw;
  if (/دونتال|تطريز|سهرة|dentelle|brod|soir/.test(raw)) return "lace";
  if (/ساتان|حرير|satin|soie/.test(raw)) return "satin";
  if (/كيمونو|كاب|kimono|cape/.test(raw)) return "cape";
  return fallbackCat;
}

/**
 * Resolves up to 8 boutique rail items by merging live published DB abayas
 * with the bespoke high-resolution boutique assets (and falling back cleanly
 * to the 8 default atelier models if migration 0010 has not been applied yet).
 */
export function resolveBoutiqueRailItems(catalogProducts = [], locale = "ar") {
  const loc = locale === "fr" ? "fr" : "ar";
  const publishedAbayas = (Array.isArray(catalogProducts) ? catalogProducts : []).filter(
    (p) => p && p.categorySlug === "abayas" && p.status === "PUBLISHED",
  );

  const bySlug = new Map(publishedAbayas.map((p) => [String(p.slug || "").toLowerCase(), p]));
  const items = [];
  const usedIds = new Set();

  // First: map the 8 default slots to matching live DB products (or default fallback)
  for (const def of BOUTIQUE_DEFAULT_MODELS) {
    const live = bySlug.get(def.slug);
    if (live) {
      usedIds.add(live.id);
      const media = Array.isArray(live.media) ? live.media : [];
      const primaryImg = media.find((m) => m.mediaType === "IMAGE")?.url || media[0]?.url || def.modelImage;
      const hangerImg =
        media.find((m) => m.mediaType === "DETAIL_IMAGE" && String(m.url || "").includes("abaya_"))?.url ||
        def.hangerImage;

      const colorMap = new Map();
      const variants = (live.variants || [])
        .filter((v) => v.isActive !== false)
        .map((v) => {
          const cKey = v.colorCode || "default";
          if (!colorMap.has(cKey)) {
            colorMap.set(cKey, {
              code: cKey,
              hex: v.colorHex || "#5A1830",
              name: loc === "fr" ? v.colorNameFr || v.colorNameAr || cKey : v.colorNameAr || v.colorNameFr || cKey,
            });
          }
          return {
            id: v.id,
            sku: v.sku,
            colorCode: cKey,
            abayaSize: v.abayaSize != null ? String(v.abayaSize) : "46",
            priceCentimes: v.priceOverrideCentimes ?? live.basePriceCentimes,
            available: Math.max(0, (v.onHand ?? 0) - (v.reserved ?? 0)),
          };
        });

      const colors = colorMap.size
        ? Array.from(colorMap.values())
        : def.colors.map((c) => ({ code: c.code, hex: c.hex, name: loc === "fr" ? c.fr : c.ar }));

      items.push({
        id: live.id,
        slug: live.slug,
        isLiveDb: true,
        name: loc === "fr" ? live.translations?.fr?.name || def.nameFr : live.translations?.ar?.name || def.nameAr,
        desc:
          loc === "fr"
            ? live.translations?.fr?.description || live.translations?.fr?.shortDescription || def.descFr
            : live.translations?.ar?.description || live.translations?.ar?.shortDescription || def.descAr,
        priceCentimes: live.basePriceCentimes,
        cat: inferBoutiqueCat(live, def.cat),
        catLabel: live.modelName || (loc === "fr" ? def.catLabelFr : def.catLabelAr),
        modelImage: primaryImg,
        hangerImage: hangerImg,
        w: def.w,
        h: def.h,
        hookX: def.hookX,
        colors,
        variants,
      });
    } else {
      items.push({
        id: null,
        slug: def.slug,
        isLiveDb: false,
        name: loc === "fr" ? def.nameFr : def.nameAr,
        desc: loc === "fr" ? def.descFr : def.descAr,
        priceCentimes: def.basePriceCentimes,
        cat: def.cat,
        catLabel: loc === "fr" ? def.catLabelFr : def.catLabelAr,
        modelImage: def.modelImage,
        hangerImage: def.hangerImage,
        w: def.w,
        h: def.h,
        hookX: def.hookX,
        colors: def.colors.map((c) => ({ code: c.code, hex: c.hex, name: loc === "fr" ? c.fr : c.ar })),
        variants: [],
      });
    }
  }

  return items;
}
