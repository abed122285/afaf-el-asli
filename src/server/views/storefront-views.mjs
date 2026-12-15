import {
  formatDzdFromCentimes,
  getDictionary,
  getDirection,
  resolveLocale,
} from "../../lib/i18n/index.mjs";
import { escapeHtml } from "../../lib/security/session.mjs";
import { isSafeExternalUrl, sanitizeHexColor } from "../../lib/security/headers.mjs";
import { ABAYA_SIZES } from "../../lib/domain/state-machines.mjs";

const MASTER_LOGO_PATH = "/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png";

const ICONS = Object.freeze({
  search: `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  heart: `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5s-7.5-4.7-9.3-9.2C1.4 8 3.3 4.8 6.8 4.5c2-.2 3.7.8 5.2 2.5 1.5-1.7 3.2-2.7 5.2-2.5 3.5.3 5.4 3.5 4.1 6.8-1.8 4.5-9.3 9.2-9.3 9.2Z"/></svg>`,
  bag: `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
  user: `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>`,
  globe: `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a13 13 0 0 1 0 18"/><path d="M12 3a13 13 0 0 0 0 18"/></svg>`,
  menu: `<svg class="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`,
  truck: `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h11v10H3z"/><path d="M14 9h4l3 3v4h-7V9z"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>`,
  shield: `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4 6v6c0 5 3.4 8.5 8 9.8 4.6-1.3 8-4.8 8-9.8V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>`,
  lock: `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  rotate360: `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 1-15.5 6.3"/><path d="M3 12a9 9 0 0 1 15.5-6.3"/><path d="M18 3v3.5h-3.5"/><path d="M6 21v-3.5h3.5"/></svg>`,
  star: `<svg class="icon" viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="m12 2.8 2.8 5.7 6.3.9-4.5 4.4 1.1 6.3L12 17.1 6.3 20.1l1.1-6.3-4.5-4.4 6.3-.9L12 2.8Z"/></svg>`,
  info: `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="8" r="0.6" fill="currentColor"/></svg>`,
  alert: `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 10v4"/><circle cx="12" cy="17" r="0.6" fill="currentColor"/></svg>`,
  mapPin: `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s6-5.7 6-11a6 6 0 1 0-12 0c0 5.3 6 11 6 11Z"/><circle cx="12" cy="10" r="2.2"/></svg>`,
  check: `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg>`,
  trash: `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M7 7l1 12h8l1-12"/></svg>`,
  chevronLeft: `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`,
  chevronRight: `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
});

const SITE_ORIGIN = String(
  process.env.PUBLIC_BASE_URL || process.env.SITE_URL || "https://afafelasli.dz",
).replace(/\/+$/, "");

function safeJsonLd(data) {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function toAbsoluteUrl(urlOrPath) {
  if (!urlOrPath || typeof urlOrPath !== "string") return "";
  if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath;
  return `${SITE_ORIGIN}${urlOrPath.startsWith("/") ? "" : "/"}${urlOrPath}`;
}

function resolveCanonicalPathSuffix(activeNav, canonicalPath) {
  if (typeof canonicalPath === "string" && canonicalPath.trim()) {
    let p = canonicalPath.trim();
    if (/^https?:\/\//i.test(p)) {
      try {
        p = new URL(p).pathname;
      } catch (_err) {
        p = "";
      }
    }
    p = p.replace(/^\/(ar|fr)(?=\/|$)/, "");
    p = p.replace(/\/+$/, "");
    return p ? (p.startsWith("/") ? p : `/${p}`) : "";
  }
  const navMap = {
    home: "",
    abayas: "/abayas",
    hijabs: "/hijabs",
    search: "/search",
    cart: "/cart",
    wishlist: "/wishlist",
    checkout: "/checkout",
    account: "/account",
    story: "/story",
    contact: "/contact",
    faq: "/faq",
    legal: "/legal",
    track: "/tracking",
    tracking: "/tracking",
  };
  return navMap[activeNav] ?? "";
}

function renderCodTrustStrip(locale, t) {
  const loc = resolveLocale(locale);
  const codTitle = t.trust?.codTitle || pickText(loc, "الدفع نقداً عند الاستلام", "Paiement à la livraison");
  const deliveryTitle = t.trust?.deliveryTitle || pickText(loc, "التوصيل إلى 69 ولاية", "Livraison 69 wilayas");
  const confirmTitle = t.trust?.confirmTitle || pickText(loc, "تأكيد هاتفي قبل الشحن", "Confirmation téléphonique");
  const ariaLabel = pickText(loc, "ضمانات الدفع عند الاستلام والتوصيل", "Garanties paiement à la livraison et expédition");
  return `<div class="cod-trust-strip" data-cod-trust-strip role="region" aria-label="${escapeHtml(ariaLabel)}">
    <div class="cod-trust-item">${ICONS.shield}<span>${escapeHtml(codTitle)}</span></div>
    <div class="cod-trust-item">${ICONS.truck}<span>${escapeHtml(deliveryTitle)}</span></div>
    <div class="cod-trust-item">${ICONS.check}<span>${escapeHtml(confirmTitle)}</span></div>
  </div>`;
}

function pickText(locale, arText, frText) {
  return resolveLocale(locale) === "ar" ? arText : frText;
}

function safeFormatDzd(centimes, locale, fallback = "—") {
  if (Number.isSafeInteger(centimes)) {
    return formatDzdFromCentimes(centimes, locale);
  }
  return fallback;
}

function resolveProductName(product, locale) {
  if (!product) return "";
  if (typeof product.name === "string" && product.name.trim()) return product.name;
  const loc = resolveLocale(locale);
  return (
    product.translations?.[loc]?.name ||
    product.translations?.ar?.name ||
    product.translations?.fr?.name ||
    product.slug ||
    ""
  );
}

function resolveProductDescription(product, locale) {
  if (!product) return "";
  if (typeof product.description === "string" && product.description.trim()) {
    return product.description;
  }
  const loc = resolveLocale(locale);
  return (
    product.translations?.[loc]?.description ||
    product.translations?.ar?.description ||
    product.translations?.fr?.description ||
    ""
  );
}

function resolveProductPrice(product, locale) {
  if (!product) return "—";
  if (typeof product.priceFormatted === "string" && product.priceFormatted.trim()) {
    return product.priceFormatted;
  }
  const centimes = product.basePriceCentimes ?? product.priceCentimes ?? product.price_centimes;
  return safeFormatDzd(centimes, locale);
}

function resolveVariantStock(variant, stockByVariant = {}) {
  if (!variant) return 0;
  const id = variant.id ?? variant.variantId ?? variant.sku;
  if (stockByVariant && id !== undefined && Object.prototype.hasOwnProperty.call(stockByVariant, id)) {
    const entry = stockByVariant[id];
    if (typeof entry === "number") return Math.max(0, entry);
    if (entry && typeof entry.availableQuantity === "number") return Math.max(0, entry.availableQuantity);
    if (entry && typeof entry.onHand === "number") {
      return Math.max(0, entry.onHand - (entry.reserved || 0));
    }
  }
  if (typeof variant.availableQuantity === "number") return Math.max(0, variant.availableQuantity);
  if (typeof variant.onHand === "number") return Math.max(0, variant.onHand - (variant.reserved || 0));
  return variant.inStock ? 1 : 0;
}

function renderProductCard(product, locale) {
  const loc = resolveLocale(locale);
  const name = resolveProductName(product, loc);
  const price = resolveProductPrice(product, loc);
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const inStock =
    typeof product.inStock === "boolean"
      ? product.inStock
      : variants.length > 0
        ? variants.some((v) => (v.isActive !== false) && resolveVariantStock(v) > 0)
        : false;
  const stockLabel = inStock
    ? pickText(loc, "متوفر", "En stock")
    : pickText(loc, "نفد المخزون", "Rupture de stock");
  const firstMediaImage = Array.isArray(product.media)
    ? product.media.find(
        (m) => (m.mediaType || m.media_type || "IMAGE") === "IMAGE" && (m.url || m.storageKey || m.storage_key),
      )
    : null;
  const primaryImage =
    product.primaryImageUrl ||
    product.imageUrl ||
    (Array.isArray(product.images) && (product.images[0]?.url || product.images[0]?.storageKey)) ||
    firstMediaImage?.url ||
    firstMediaImage?.storageKey ||
    firstMediaImage?.storage_key ||
    null;

  const uniqueColors = [];
  const seenColors = new Set();
  for (const v of variants) {
    const cName = v.colorName || v.color_name || v.color;
    if (cName && !seenColors.has(cName)) {
      seenColors.add(cName);
      uniqueColors.push({ name: cName, hex: v.colorHex || v.color_hex || null });
    }
  }

  const swatchesHtml = uniqueColors.length
    ? `<div class="swatch-row" aria-label="${escapeHtml(pickText(loc, "الألوان المتوفرة", "Couleurs disponibles"))}">${uniqueColors
        .slice(0, 5)
        .map(
          (c) =>
            `<span class="color-swatch" title="${escapeHtml(c.name)}"${c.hex ? ` style="background:${escapeHtml(sanitizeHexColor(c.hex))}"` : ""}></span>`,
        )
        .join("")}</div>`
    : "";

  const mediaHtml = primaryImage
    ? `<img class="product-media-img" src="${escapeHtml(primaryImage)}" alt="${escapeHtml(name)}" width="600" height="800" loading="lazy" decoding="async">`
    : `<div class="product-media-placeholder" aria-hidden="true"><span>${escapeHtml(
        pickText(loc, "صورة الورشة", "Atelier"),
      )}</span></div>`;

  const slug = product.slug || product.id || "";
  const productId = product.id || slug;

  return `<article class="product-card" data-product-card data-product-id="${escapeHtml(String(productId))}">
    <div class="product-media">
      <a class="product-media-link" href="/${loc}/products/${escapeHtml(String(slug))}">
        ${mediaHtml}
        <span class="media-note ${inStock ? "in-stock" : "out-of-stock"}">${escapeHtml(stockLabel)}</span>
      </a>
      <button type="button" class="wish-toggle" data-wishlist-toggle data-product-id="${escapeHtml(String(productId))}" aria-label="${escapeHtml(pickText(loc, "إضافة إلى المفضلة", "Ajouter aux favoris"))}">${ICONS.heart}</button>
    </div>
    <div class="product-info">
      <a class="product-title-link" href="/${loc}/products/${escapeHtml(String(slug))}">
        <h3 class="product-title">${escapeHtml(name)}</h3>
      </a>
      <div class="product-price">${escapeHtml(price)}</div>
      ${swatchesHtml}
    </div>
  </article>`;
}

/**
 * 1. Storefront HTML Shell (AR RTL / FR LTR)
 */
export function renderStorefrontShell({
  locale = "ar",
  activeNav = "home",
  titleSuffix = "",
  metaDescription = "",
  canonicalPath = "",
  ogType = "website",
  ogImage = "",
  structuredData = null,
  csrfToken = "",
  customer = null,
  cartCount = 0,
  bodyHtml = "",
} = {}) {
  const loc = resolveLocale(locale);
  const dir = getDirection(loc);
  const t = getDictionary(loc);
  const otherLocale = loc === "ar" ? "fr" : "ar";
  const safeCartCount = Number.isFinite(Number(cartCount)) && Number(cartCount) > 0 ? Math.floor(Number(cartCount)) : 0;
  const customerHref = customer ? `/${loc}/account` : `/${loc}/account/login`;
  const customerLabel = customer
    ? customer.fullName || customer.name || customer.email || t.nav.account
    : pickText(loc, "تسجيل الدخول", "Connexion");
  const searchPlaceholder = pickText(loc, "ابحثي عن عباية أو حجاب...", "Rechercher une abaya ou un hijab...");
  const pageTitle = `${titleSuffix ? `${titleSuffix} — ` : ""}${t.brand.nameAr} | ${t.brand.nameLatin}`;
  const resolvedDescription =
    (typeof metaDescription === "string" && metaDescription.trim()) ||
    t.seo?.defaultDescription ||
    t.hero.subtitle;
  const pathSuffix = resolveCanonicalPathSuffix(activeNav, canonicalPath);
  const arUrl = `${SITE_ORIGIN}/ar${pathSuffix}`;
  const frUrl = `${SITE_ORIGIN}/fr${pathSuffix}`;
  const canonicalUrl = loc === "ar" ? arUrl : frUrl;
  const resolvedOgImage = toAbsoluteUrl(ogImage || MASTER_LOGO_PATH);
  const ogLocale = loc === "ar" ? "ar_DZ" : "fr_DZ";
  const ogAlternateLocale = loc === "ar" ? "fr_DZ" : "ar_DZ";
  const siteName = `${t.brand.nameLatin} | ${t.brand.nameAr}`;

  const globalGraph = [
    {
      "@type": "Organization",
      "@id": `${SITE_ORIGIN}/#organization`,
      name: t.brand.nameLatin,
      alternateName: t.brand.nameAr,
      url: SITE_ORIGIN,
      logo: toAbsoluteUrl(MASTER_LOGO_PATH),
      areaServed: {
        "@type": "Country",
        name: "Algeria",
      },
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_ORIGIN}/#website`,
      url: SITE_ORIGIN,
      name: siteName,
      inLanguage: [loc === "ar" ? "ar-DZ" : "fr-DZ"],
      publisher: { "@id": `${SITE_ORIGIN}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: `${SITE_ORIGIN}/${loc}/search?q={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
  ];
  if (Array.isArray(structuredData)) {
    globalGraph.push(...structuredData.filter(Boolean));
  } else if (structuredData && typeof structuredData === "object") {
    globalGraph.push(structuredData);
  }
  const globalJsonLd = safeJsonLd({
    "@context": "https://schema.org",
    "@graph": globalGraph,
  });

  return `<!doctype html><html lang="${loc}" dir="${dir}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="csrf-token" content="${escapeHtml(csrfToken || "")}">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(resolvedDescription)}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <link rel="alternate" hreflang="ar" href="${escapeHtml(arUrl)}">
  <link rel="alternate" hreflang="fr" href="${escapeHtml(frUrl)}">
  <link rel="alternate" hreflang="x-default" href="${escapeHtml(arUrl)}">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  <meta property="og:description" content="${escapeHtml(resolvedDescription)}">
  <meta property="og:type" content="${escapeHtml(ogType || "website")}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:locale" content="${ogLocale}">
  <meta property="og:locale:alternate" content="${ogAlternateLocale}">
  <meta property="og:site_name" content="${escapeHtml(siteName)}">
  <meta property="og:image" content="${escapeHtml(resolvedOgImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(pageTitle)}">
  <meta name="twitter:description" content="${escapeHtml(resolvedDescription)}">
  <meta name="twitter:image" content="${escapeHtml(resolvedOgImage)}">
  <script type="application/ld+json">${globalJsonLd}</script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400&family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=Inter:wght@400;500;600;700&display=swap">
  <link rel="stylesheet" href="/assets/design-tokens.css?v=3">
  <link rel="stylesheet" href="/assets/rtl.css?v=3">
  <link rel="stylesheet" href="/assets/components.css?v=3">
  <link rel="stylesheet" href="/assets/vendor/lenis.css">
  <link rel="stylesheet" href="/assets/vendor/photoswipe.css">
  <link rel="stylesheet" href="/assets/atelier-wine-v2.css?v=3">
  <script src="/assets/vendor/lenis.min.js" defer></script>
  <script src="/assets/vendor/embla-carousel.umd.js" defer></script>
  <script src="/assets/atelier-client.js?v=3" defer></script>
</head>
<body class="atelier-body" data-locale="${loc}" data-dir="${dir}">
  <a class="skip-link" href="#main-content">${escapeHtml(pickText(loc, "انتقلي إلى المحتوى الرئيسي", "Aller au contenu principal"))}</a>
  <div class="site-topline" role="region" aria-label="${escapeHtml(pickText(loc, "معلومات التوصيل والعملة", "Informations livraison et devise"))}">
    <div class="container topline-inner">
      <span>${escapeHtml(t.brand.topline)}</span>
    </div>
  </div>
  <header class="site-header" data-site-header>
    <div class="container header-inner">
      <div class="header-brand-group">
        <button type="button" class="icon-action mobile-menu-btn" data-mobile-menu-toggle aria-expanded="false" aria-controls="primary-nav-drawer" aria-label="${escapeHtml(pickText(loc, "فتح القائمة", "Ouvrir le menu"))}">${ICONS.menu}</button>
        <a class="brand-lockup" href="/${loc}" aria-label="${escapeHtml(t.brand.nameLatin)} — ${escapeHtml(t.brand.nameAr)}">
          <img class="brand-mark" src="${MASTER_LOGO_PATH}" alt="${escapeHtml(t.brand.nameLatin)}" width="55" height="58" decoding="async">
          <span class="brand-name">${escapeHtml(t.brand.nameLatin)}<small>${escapeHtml(t.brand.nameAr)}</small></span>
        </a>
      </div>

      <nav id="primary-nav-drawer" class="primary-nav" aria-label="${escapeHtml(pickText(loc, "التنقل الرئيسي", "Navigation principale"))}">
        <a href="/${loc}"${activeNav === "home" ? ' aria-current="page"' : ""}>${escapeHtml(t.nav.home)}</a>
        <a href="/${loc}/abayas"${activeNav === "abayas" ? ' aria-current="page"' : ""}>${escapeHtml(t.nav.abayas)}</a>
        <a href="/${loc}/hijabs"${activeNav === "hijabs" ? ' aria-current="page"' : ""}>${escapeHtml(t.nav.hijabs)}</a>
        <div class="mobile-nav-extra">
          <a href="/${loc}/wishlist"${activeNav === "wishlist" ? ' aria-current="page"' : ""}>${escapeHtml(t.nav.wishlist)}</a>
          <a href="${customerHref}"${activeNav === "account" ? ' aria-current="page"' : ""}>${escapeHtml(customerLabel)}</a>
          <a href="/${loc}/tracking"${activeNav === "tracking" || activeNav === "track" ? ' aria-current="page"' : ""}>${escapeHtml(t.tracking.title)}</a>
        </div>
      </nav>

      <form class="header-search" method="GET" action="/${loc}/search" role="search" data-search-form>
        <label class="sr-only" for="header-search-input">${escapeHtml(t.nav.search)}</label>
        <input id="header-search-input" class="header-search-input" type="search" name="q" autocomplete="off" placeholder="${escapeHtml(searchPlaceholder)}" data-search-input>
        <button type="submit" class="header-search-submit" aria-label="${escapeHtml(t.nav.search)}">${ICONS.search}</button>
        <div class="search-suggestions" data-search-suggestions hidden></div>
      </form>

      <div class="header-actions">
        <a class="icon-action header-wishlist-action" href="/${loc}/wishlist"${activeNav === "wishlist" ? ' aria-current="page"' : ""} aria-label="${escapeHtml(t.nav.wishlist)}" title="${escapeHtml(t.nav.wishlist)}">
          ${ICONS.heart}
        </a>
        <a class="icon-action cart-action" href="/${loc}/cart"${activeNav === "cart" ? ' aria-current="page"' : ""} aria-label="${escapeHtml(t.nav.cart)}" title="${escapeHtml(t.nav.cart)}">
          ${ICONS.bag}
          <span class="cart-badge" data-cart-badge>${safeCartCount}</span>
        </a>
        <a class="button button-soft account-action" href="${customerHref}"${activeNav === "account" ? ' aria-current="page"' : ""}>
          ${ICONS.user}
          <span>${escapeHtml(customerLabel)}</span>
        </a>
        <a class="button button-soft locale-switch" href="/${otherLocale}" hreflang="${otherLocale}" aria-label="${escapeHtml(pickText(loc, "التبديل إلى الفرنسية", "Passer en arabe"))}">
          ${ICONS.globe}
          <span>${escapeHtml(t.nav.switchLocale)}</span>
        </a>
      </div>
    </div>
  </header>

  <main id="main-content" class="site-main">${bodyHtml}</main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand-col">
          <div class="footer-logo-row">
            <img class="footer-brand-mark" src="${MASTER_LOGO_PATH}" alt="${escapeHtml(t.brand.nameLatin)}" width="44" height="46" loading="lazy" decoding="async">
            <div class="footer-title">${escapeHtml(t.brand.nameLatin)} · ${escapeHtml(t.brand.nameAr)}</div>
          </div>
          <p>${escapeHtml(t.footer.pendingLegal)}</p>
        </div>
        <div>
          <div class="footer-title">${escapeHtml(t.footer.collections)}</div>
          <a href="/${loc}/abayas">${escapeHtml(t.nav.abayas)}</a>
          <a href="/${loc}/hijabs">${escapeHtml(t.nav.hijabs)}</a>
          <a href="/${loc}/story">${escapeHtml(t.nav.story)}</a>
        </div>
        <div>
          <div class="footer-title">${escapeHtml(t.footer.legal)}</div>
          <a href="/${loc}/policies/terms">${escapeHtml(t.footer.cgv)}</a>
          <a href="/${loc}/policies/privacy">${escapeHtml(t.footer.privacy)}</a>
          <a href="/${loc}/policies/delivery">${escapeHtml(t.footer.delivery)}</a>
          <a href="/${loc}/policies/returns">${escapeHtml(t.footer.returns)}</a>
        </div>
        <div>
          <div class="footer-title">${escapeHtml(t.nav.contact)}</div>
          <a href="/${loc}/faq">${escapeHtml(t.footer.faq)}</a>
          <a href="/${loc}/legal">${escapeHtml(t.footer.legalNotice)}</a>
          <a href="/${loc}/contact">${escapeHtml(t.nav.contact)}</a>
          <a href="/${loc}/tracking">${escapeHtml(t.tracking.title)}</a>
        </div>
      </div>
      <div class="footer-bottom">
        <span>&copy; ${new Date().getUTCFullYear()} ${escapeHtml(t.brand.nameLatin)}</span>
        <span>AR (RTL) · FR (LTR) · DZD</span>
      </div>
    </div>
  </footer>
  <div class="toast-region" data-toast-region aria-live="polite" aria-atomic="true"></div>
</body>
</html>`;
}

/**
 * 2. Homepage
 */
export function renderHomepage({ locale = "ar", products = [], featuredCategories = [] } = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);
  const safeProducts = Array.isArray(products) ? products : [];

  const defaultCategories = [
    {
      slug: "abayas",
      title: t.nav.abayas,
      eyebrow: pickText(loc, "مقاسات الورشة 40–52", "Tailles atelier 40–52"),
      description: pickText(
        loc,
        "عبايات مفصّلة بعناية في ورشتنا الجزائرية بقصّات محتشمة وخامات مختارة.",
        "Abayas confectionnées dans notre atelier algérien aux coupes modestes et étoffes sélectionnées.",
      ),
      cta: t.hero.ctaAbayas,
    },
    {
      slug: "hijabs",
      title: t.nav.hijabs,
      eyebrow: pickText(loc, "ألوان وخامات مختارة", "Couleurs & matières choisies"),
      description: pickText(
        loc,
        "حجابات ناعمة متناسقة مع لوحة ألوان عفاف الأصلي، متوفرة حسب اللون ونوع القماش.",
        "Hijabs fluides harmonisés à la palette AFAF EL ASLI, disponibles par couleur et matière.",
      ),
      cta: t.hero.ctaHijabs,
    },
  ];

  const categoriesToRender =
    Array.isArray(featuredCategories) && featuredCategories.length > 0
      ? featuredCategories.map((cat) => ({
          slug: cat.slug || "abayas",
          title:
            cat.title ||
            cat.name ||
            cat.translations?.[loc]?.name ||
            (cat.slug === "hijabs" ? t.nav.hijabs : t.nav.abayas),
          eyebrow: cat.eyebrow || (cat.slug === "hijabs" ? "HIJABS" : "ABAYAS"),
          description: cat.description || cat.translations?.[loc]?.description || "",
          cta: cat.cta || pickText(loc, "استكشفي المجموعة", "Explorer la collection"),
        }))
      : defaultCategories;

  const categoriesHtml = categoriesToRender
    .map(
      (cat) => `<article class="category-tile">
        <div class="category-copy">
          <span class="eyebrow">${escapeHtml(cat.eyebrow)}</span>
          <h3>${escapeHtml(cat.title)}</h3>
          ${cat.description ? `<p class="muted">${escapeHtml(cat.description)}</p>` : ""}
          <a class="button button-outline" href="/${loc}/${escapeHtml(cat.slug)}">${escapeHtml(cat.cta)}</a>
        </div>
        <div class="category-visual" aria-hidden="true"></div>
      </article>`,
    )
    .join("");

  const featuredHtml = safeProducts.length
    ? `<div class="product-grid">${safeProducts.map((p) => renderProductCard(p, loc)).join("")}</div>`
    : `<div class="surface-card empty-catalog-card" data-empty-catalog>
        <div class="empty-catalog-icon">${ICONS.info}</div>
        <h3>${escapeHtml(pickText(loc, "الكتالوج قيد التجهيز بالقطع الموثقة", "Catalogue en cours de préparation"))}</h3>
        <p class="muted">${escapeHtml(t.notices.noCatalogYet)}</p>
        <div class="empty-actions">
          <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>
          <a class="button button-outline" href="/${loc}/hijabs">${escapeHtml(t.hero.ctaHijabs)}</a>
        </div>
      </div>`;

  return `<section class="hero container">
    <div class="hero-copy">
      <span class="eyebrow">${escapeHtml(t.hero.eyebrow)}</span>
      <h1>${escapeHtml(t.hero.headline)}</h1>
      <p>${escapeHtml(t.hero.subtitle)}</p>
      <div class="hero-cta-row">
        <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>
        <a class="button button-outline" href="/${loc}/hijabs">${escapeHtml(t.hero.ctaHijabs)}</a>
      </div>
    </div>
    <div class="hero-visual" aria-label="${escapeHtml(pickText(loc, "إطار عفاف الأصلي التحريري", "Cadre éditorial AFAF EL ASLI"))}">
      <div class="hero-stamp">
        <img src="${MASTER_LOGO_PATH}" alt="${escapeHtml(t.brand.nameLatin)}" width="48" height="50" fetchpriority="high" decoding="async">
      </div>
      <div class="visual-caption">${escapeHtml(pickText(loc, "ورشة عفاف الأصلي · الجزائر · DZD", "Atelier AFAF EL ASLI · Algérie · DZD"))}</div>
    </div>
  </section>

  <section class="brand-story-strip" aria-label="${escapeHtml(pickText(loc, "التزامات الورشة", "Engagements de l'atelier"))}">
    <div class="container story-strip-grid">
      <div class="story-pillar">
        <span class="pillar-icon">${ICONS.shield}</span>
        <div>
          <h3>${escapeHtml(t.trust?.craftTitle || pickText(loc, "خياطة ورشة جزائرية", "Savoir-faire d'atelier algérien"))}</h3>
          <p>${escapeHtml(t.trust?.craftDesc || pickText(loc, "تفاصيل موثّقة وخامات مختارة بعناية من ورشة عفاف الأصلي.", "Coupes soignées et matières sélectionnées en toute transparence par AFAF EL ASLI."))}</p>
        </div>
      </div>
      <div class="story-pillar">
        <span class="pillar-icon">${ICONS.truck}</span>
        <div>
          <h3>${escapeHtml(t.trust?.deliveryTitle || pickText(loc, "التوصيل إلى 69 ولاية", "Livraison 69 wilayas"))}</h3>
          <p>${escapeHtml(t.trust?.deliveryDesc || pickText(loc, "توصيل إلى المنزل أو استلام من مكتب الناقل (Stop Desk).", "Livraison à domicile ou retrait en bureau Stop Desk."))}</p>
        </div>
      </div>
      <div class="story-pillar">
        <span class="pillar-icon">${ICONS.check}</span>
        <div>
          <h3>${escapeHtml(t.trust?.codTitle || pickText(loc, "الدفع نقداً عند الاستلام", "Paiement à la livraison"))}</h3>
          <p>${escapeHtml(t.trust?.codDesc || t.notices.guestCheckout)}</p>
        </div>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="section-heading">
        <div>
          <span class="eyebrow">${escapeHtml(pickText(loc, "المجموعات", "COLLECTIONS"))}</span>
          <h2>${escapeHtml(pickText(loc, "استكشفي إبداعات عفاف الأصلي", "Découvrez nos collections"))}</h2>
        </div>
      </div>
      <div class="category-grid">${categoriesHtml}</div>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="section-heading">
        <div>
          <span class="eyebrow">${escapeHtml(pickText(loc, "اختيارات الورشة", "SÉLECTION ATELIER"))}</span>
          <h2>${escapeHtml(pickText(loc, "القطع المميزة", "Pièces mises en avant"))}</h2>
        </div>
        <a class="size-guide-link" href="/${loc}/abayas">${escapeHtml(pickText(loc, "عرض الكل", "Voir tout"))}</a>
      </div>
      ${featuredHtml}
    </div>
  </section>`;
}

/**
 * 3. Category Catalog Page (/abayas or /hijabs)
 */
export function renderCatalogPage({
  locale = "ar",
  categorySlug = "abayas",
  products = [],
  filters = {},
} = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);
  const safeCategory = categorySlug === "hijabs" ? "hijabs" : "abayas";
  const isAbayas = safeCategory === "abayas";
  const safeProducts = Array.isArray(products) ? products : [];
  const activeSize = filters?.size ? String(filters.size) : "";
  const activeColor = filters?.color ? String(filters.color) : "";
  const activeFabric = filters?.fabric ? String(filters.fabric) : "";
  const activeSort = filters?.sort ? String(filters.sort) : "relevance";
  const inStockOnly = Boolean(filters?.inStockOnly || filters?.inStock);

  const availableColors =
    Array.isArray(filters?.availableColors) && filters.availableColors.length > 0
      ? filters.availableColors
      : [
          { value: "wine", label: pickText(loc, "خمري", "Bordeaux") },
          { value: "black", label: pickText(loc, "أسود", "Noir") },
          { value: "taupe", label: pickText(loc, "توب", "Taupe") },
          { value: "champagne", label: pickText(loc, "شامبان", "Champagne") },
        ];

  const availableFabrics =
    Array.isArray(filters?.availableFabrics) && filters.availableFabrics.length > 0
      ? filters.availableFabrics
      : [
          { value: "medina-silk", label: pickText(loc, "حرير المدينة", "Soie de Médine") },
          { value: "chiffon", label: pickText(loc, "شيفون", "Mousseline") },
          { value: "jersey", label: pickText(loc, "جيرسي", "Jersey") },
          { value: "crepe", label: pickText(loc, "كريب", "Crêpe") },
        ];

  // Abayas ONLY: numeric size filter chips (40..52). NEVER rendered for hijabs.
  const sizeFilterHtml = isAbayas
    ? `<div class="filter-group" data-size-filter-group>
        <span class="filter-group-label">${escapeHtml(pickText(loc, "المقاس الرقمي", "Taille numérique"))}</span>
        <div class="chip-row">
          <a class="filter-chip${activeSize === "" ? " active" : ""}" href="/${loc}/abayas${activeColor ? `?color=${encodeURIComponent(activeColor)}` : ""}">${escapeHtml(pickText(loc, "الكل", "Toutes"))}</a>
          ${ABAYA_SIZES.map((sz) => {
            const szStr = String(sz);
            const params = new URLSearchParams();
            params.set("size", szStr);
            if (activeColor) params.set("color", activeColor);
            if (inStockOnly) params.set("inStock", "true");
            if (activeSort && activeSort !== "relevance") params.set("sort", activeSort);
            return `<a class="filter-chip${activeSize === szStr ? " active" : ""}" href="/${loc}/abayas?${escapeHtml(params.toString())}" data-size-chip="${szStr}">${szStr}</a>`;
          }).join("")}
        </div>
      </div>`
    : "";

  // Hijabs ONLY: fabric filter chips.
  const fabricFilterHtml = !isAbayas
    ? `<div class="filter-group" data-fabric-filter-group>
        <span class="filter-group-label">${escapeHtml(pickText(loc, "القماش", "Matière"))}</span>
        <div class="chip-row">
          <a class="filter-chip${activeFabric === "" ? " active" : ""}" href="/${loc}/hijabs${activeColor ? `?color=${encodeURIComponent(activeColor)}` : ""}">${escapeHtml(pickText(loc, "الكل", "Toutes"))}</a>
          ${availableFabrics
            .map((fab) => {
              const val = typeof fab === "string" ? fab : fab.value;
              const lbl = typeof fab === "string" ? fab : fab.label;
              const params = new URLSearchParams();
              params.set("fabric", val);
              if (activeColor) params.set("color", activeColor);
              if (inStockOnly) params.set("inStock", "true");
              if (activeSort && activeSort !== "relevance") params.set("sort", activeSort);
              return `<a class="filter-chip${activeFabric === val ? " active" : ""}" href="/${loc}/hijabs?${escapeHtml(params.toString())}">${escapeHtml(lbl)}</a>`;
            })
            .join("")}
        </div>
      </div>`
    : "";

  const colorFilterHtml = `<div class="filter-group" data-color-filter-group>
    <span class="filter-group-label">${escapeHtml(pickText(loc, "اللون", "Couleur"))}</span>
    <div class="chip-row">
      <a class="filter-chip${activeColor === "" ? " active" : ""}" href="/${loc}/${safeCategory}">${escapeHtml(pickText(loc, "الكل", "Toutes"))}</a>
      ${availableColors
        .map((col) => {
          const val = typeof col === "string" ? col : col.value;
          const lbl = typeof col === "string" ? col : col.label;
          const params = new URLSearchParams();
          params.set("color", val);
          if (isAbayas && activeSize) params.set("size", activeSize);
          if (!isAbayas && activeFabric) params.set("fabric", activeFabric);
          if (inStockOnly) params.set("inStock", "true");
          if (activeSort && activeSort !== "relevance") params.set("sort", activeSort);
          return `<a class="filter-chip${activeColor === val ? " active" : ""}" href="/${loc}/${safeCategory}?${escapeHtml(params.toString())}">${escapeHtml(lbl)}</a>`;
        })
        .join("")}
    </div>
  </div>`;

  const hasActiveFilters = Boolean(activeColor || (isAbayas && activeSize) || (!isAbayas && activeFabric) || inStockOnly);

  const gridHtml = safeProducts.length
    ? `<div class="product-grid">${safeProducts.map((p) => renderProductCard(p, loc)).join("")}</div>`
    : `<div class="surface-card empty-catalog-card">
        <p>${escapeHtml(
          hasActiveFilters
            ? pickText(loc, "لا توجد قطع مطابقة للفلاتر المختارة حالياً.", "Aucune pièce ne correspond aux filtres sélectionnés.")
            : t.notices.noCatalogYet,
        )}</p>
        ${
          hasActiveFilters
            ? `<a class="button button-outline" href="/${loc}/${safeCategory}">${escapeHtml(pickText(loc, "مسح الفلاتر", "Réinitialiser les filtres"))}</a>`
            : ""
        }
      </div>`;

  const categorySubtitle = isAbayas
    ? pickText(
        loc,
        "تصفحي العبايات حسب اللون والمقاس الرقمي المعتمد من الورشة.",
        "Parcourez les abayas par couleur et taille numérique approuvée par l'atelier.",
      )
    : pickText(
        loc,
        "تصفحي الحجابات حسب اللون ونوع القماش المتوفر في الورشة.",
        "Parcourez les hijabs par couleur et matière disponibles à l'atelier.",
      );

  return `<section class="section" data-catalog-page="${safeCategory}">
    <div class="container">
      <nav class="breadcrumb" aria-label="${escapeHtml(pickText(loc, "مسار التنقل", "Fil d'Ariane"))}">
        <a href="/${loc}">${escapeHtml(t.nav.home)}</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">${escapeHtml(t.nav[safeCategory])}</span>
      </nav>

      <div class="section-heading">
        <div>
          <span class="eyebrow">${escapeHtml(safeCategory.toUpperCase())}</span>
          <h1>${escapeHtml(t.nav[safeCategory])}</h1>
          <p>${escapeHtml(categorySubtitle)}</p>
        </div>
        <span class="catalog-count">${escapeHtml(
          pickText(loc, `${safeProducts.length} قطعة`, `${safeProducts.length} pièce(s)`),
        )}</span>
      </div>

      <div class="catalog-toolbar" data-catalog-filters>
        <div class="catalog-filter-groups">
          ${sizeFilterHtml}
          ${fabricFilterHtml}
          ${colorFilterHtml}
        </div>
        <form class="catalog-sort-form" method="GET" action="/${loc}/${safeCategory}">
          ${isAbayas && activeSize ? `<input type="hidden" name="size" value="${escapeHtml(activeSize)}">` : ""}
          ${!isAbayas && activeFabric ? `<input type="hidden" name="fabric" value="${escapeHtml(activeFabric)}">` : ""}
          ${activeColor ? `<input type="hidden" name="color" value="${escapeHtml(activeColor)}">` : ""}
          <label class="checkbox-inline">
            <input type="checkbox" name="inStock" value="true"${inStockOnly ? " checked" : ""} data-filter-autosubmit>
            <span>${escapeHtml(pickText(loc, "المتوفر فقط", "En stock uniquement"))}</span>
          </label>
          <label class="sr-only" for="catalog-sort">${escapeHtml(pickText(loc, "ترتيب حسب", "Trier par"))}</label>
          <select id="catalog-sort" class="form-control form-control-compact" name="sort" data-filter-autosubmit>
            <option value="relevance"${activeSort === "relevance" ? " selected" : ""}>${escapeHtml(pickText(loc, "الأكثر صلة", "Pertinence"))}</option>
            <option value="price_asc"${activeSort === "price_asc" ? " selected" : ""}>${escapeHtml(pickText(loc, "السعر: من الأقل إلى الأعلى", "Prix : croissant"))}</option>
            <option value="price_desc"${activeSort === "price_desc" ? " selected" : ""}>${escapeHtml(pickText(loc, "السعر: من الأعلى إلى الأقل", "Prix : décroissant"))}</option>
          </select>
        </form>
      </div>

      ${gridHtml}
    </div>
  </section>`;
}

/**
 * 4. Product Detail Page (/products/:slug)
 */
export function renderProductDetailPage({
  locale = "ar",
  product = null,
  variants = [],
  stockByVariant = {},
  reviewsSummary = null,
  sizeAssistantStatus = null,
} = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);

  if (!product) {
    return `<section class="section">
      <div class="container">
        <div class="surface-card empty-catalog-card">
          <span class="eyebrow">404</span>
          <h1>${escapeHtml(pickText(loc, "القطعة غير متوفرة", "Pièce introuvable"))}</h1>
          <p class="muted">${escapeHtml(t.notices.noCatalogYet)}</p>
          <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>
        </div>
      </div>
    </section>`;
  }

  const categorySlug = product.categorySlug === "hijabs" ? "hijabs" : "abayas";
  const isAbaya = categorySlug === "abayas";
  const name = resolveProductName(product, loc);
  const description = resolveProductDescription(product, loc);
  const priceText = resolveProductPrice(product, loc);
  const safeVariants = Array.isArray(variants) && variants.length > 0
    ? variants
    : Array.isArray(product.variants)
      ? product.variants
      : [];

  const enrichedVariants = safeVariants.map((v) => {
    const qty = resolveVariantStock(v, stockByVariant);
    return {
      id: v.id ?? v.variantId ?? v.sku ?? "",
      sku: v.sku || "",
      colorName: v.colorName || v.color_name || v.color || "",
      colorHex: v.colorHex || v.color_hex || "",
      abayaSize: isAbaya ? (v.abayaSize ?? v.abaya_size ?? null) : null,
      fabric: v.fabric || v.attributes?.fabric || "",
      availableQuantity: qty,
      inStock: v.isActive !== false && qty > 0,
    };
  });

  const totalAvailable = enrichedVariants.reduce((sum, v) => sum + (v.inStock ? v.availableQuantity : 0), 0);
  const firstInStock = enrichedVariants.find((v) => v.inStock) || enrichedVariants[0] || null;
  const anyInStock = totalAvailable > 0;

  const rawImages =
    Array.isArray(product.images) && product.images.length > 0
      ? product.images
      : Array.isArray(product.media) && product.media.length > 0
        ? product.media.filter((m) => (m.mediaType || m.media_type || "IMAGE") === "IMAGE")
        : product.primaryImageUrl
          ? [{ url: product.primaryImageUrl, alt: name }]
          : [];
  const images = rawImages
    .map((img) => ({
      ...img,
      url: img.url || img.storageKey || img.storage_key || "",
      alt: img.alt || (loc === "fr" ? img.altFr || img.altAr : img.altAr || img.altFr) || name,
    }))
    .filter((img) => Boolean(img.url));

  const frames360 = Array.isArray(product.frames360)
    ? product.frames360
    : Array.isArray(product.viewer360Frames)
      ? product.viewer360Frames
      : [];
  const has360 = frames360.length > 0;

  const mainGalleryHtml = images.length
    ? `<div class="pdp-gallery-embla" data-embla-root>
        <div class="embla-viewport" data-embla-viewport>
          <div class="embla-container" data-embla-container data-pswp-gallery>
            ${images
              .map((img, idx) => {
                const imgW = Number(img.width) > 0 ? Math.floor(Number(img.width)) : 1200;
                const imgH = Number(img.height) > 0 ? Math.floor(Number(img.height)) : 1600;
                const priorityAttrs =
                  idx === 0
                    ? 'fetchpriority="high" decoding="async" data-gallery-main-img'
                    : 'loading="lazy" decoding="async"';
                return `<div class="embla-slide">
                  <a class="pdp-gallery-zoom-link" href="${escapeHtml(img.url)}" data-pswp-width="${imgW}" data-pswp-height="${imgH}" target="_blank" rel="noopener noreferrer">
                    <img class="product-gallery-img" src="${escapeHtml(img.url)}" alt="${escapeHtml(img.alt || name)}" width="${imgW}" height="${imgH}" ${priorityAttrs}>
                  </a>
                </div>`;
              })
              .join("")}
          </div>
        </div>
        <div class="embla-controls">
          <button type="button" class="embla-btn embla-prev" data-embla-prev aria-label="${escapeHtml(pickText(loc, "الصورة السابقة", "Image précédente"))}"${images.length <= 1 ? " disabled" : ""}>${ICONS.chevronLeft}</button>
          <button type="button" class="embla-btn embla-next" data-embla-next aria-label="${escapeHtml(pickText(loc, "الصورة التالية", "Image suivante"))}"${images.length <= 1 ? " disabled" : ""}>${ICONS.chevronRight}</button>
        </div>
      </div>`
    : `<div class="product-gallery-placeholder">
        <span class="media-note">${escapeHtml(pickText(loc, "بانتظار الصور الموثقة من الورشة", "En attente des photos vérifiées de l'atelier"))}</span>
      </div>`;

  const thumbsHtml = images.length > 1
    ? `<div class="product-thumbs">${images
        .map(
          (img, idx) =>
            `<button type="button" class="product-thumb${idx === 0 ? " active" : ""}" data-gallery-thumb="${escapeHtml(img.url)}" data-embla-index="${idx}" aria-label="${escapeHtml(pickText(loc, `صورة ${idx + 1}`, `Image ${idx + 1}`))}">
              <img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.alt || name)}" width="120" height="160" loading="lazy" decoding="async">
            </button>`,
        )
        .join("")}</div>`
    : "";

  const model3dUrl =
    typeof product.model3dUrl === "string" && product.model3dUrl.trim()
      ? product.model3dUrl.trim()
      : typeof product.glbUrl === "string" && product.glbUrl.trim()
        ? product.glbUrl.trim()
        : typeof product.modelUrl === "string" && product.modelUrl.trim()
          ? product.modelUrl.trim()
          : "";
  const modelViewerHtml = model3dUrl
    ? `<div class="model-viewer-card" data-model-3d-viewer>
        <model-viewer src="${escapeHtml(model3dUrl)}" alt="${escapeHtml(name)} 3D" camera-controls auto-rotate ar loading="lazy" shadow-intensity="1"></model-viewer>
      </div>`
    : "";

  const viewer360Html = `<div class="viewer-360-card" data-viewer-360 data-viewer-has-frames="${has360 ? "true" : "false"}"${
    has360 ? ` data-viewer-frames="${escapeHtml(JSON.stringify(frames360))}"` : ""
  }>
    <div class="viewer-360-header">
      <span class="viewer-360-title">${ICONS.rotate360} <strong>${escapeHtml(pickText(loc, "معاينة تفاعلية 360°", "Vue interactive 360°"))}</strong></span>
      <span class="viewer-360-angle-readout" data-viewer-angle-label>0°</span>
    </div>
    <div class="viewer-360-stage" data-viewer-stage>
      ${
        has360
          ? `<img class="viewer-360-img" src="${escapeHtml(frames360[0])}" alt="${escapeHtml(name)} 360°" width="900" height="1200" loading="lazy" decoding="async" data-viewer-img>`
          : `<p class="muted viewer-360-notice">${escapeHtml(
              pickText(
                loc,
                "معاينة 360° التفاعلية مفعّلة هيكلياً — بانتظار رفع تسلسل الصور الموثق من الورشة لهذه القطعة.",
                "La visionneuse interactive 360° est prête — en attente de la séquence photo vérifiée de l'atelier pour cette pièce.",
              ),
            )}</p>`
      }
    </div>
    <div class="viewer-360-controls">
      <div class="viewer-360-angles" role="group" aria-label="${escapeHtml(pickText(loc, "زوايا العرض", "Angles de vue"))}">
        <button type="button" class="filter-chip active" data-viewer-angle="0">0°</button>
        <button type="button" class="filter-chip" data-viewer-angle="90">90°</button>
        <button type="button" class="filter-chip" data-viewer-angle="180">180°</button>
        <button type="button" class="filter-chip" data-viewer-angle="270">270°</button>
      </div>
      <label class="sr-only" for="viewer-360-slider">${escapeHtml(pickText(loc, "تدوير 360 درجة", "Rotation 360 degrés"))}</label>
      <input id="viewer-360-slider" class="viewer-360-slider" type="range" min="0" max="360" step="15" value="0" data-viewer-slider>
    </div>
  </div>`;

  // Unique colors
  const colorMap = new Map();
  for (const v of enrichedVariants) {
    if (v.colorName && !colorMap.has(v.colorName)) {
      colorMap.set(v.colorName, v.colorHex);
    }
  }
  const colorSwatchesHtml = colorMap.size
    ? `<div class="field-block">
        <div class="field-label"><span>${escapeHtml(pickText(loc, "اللون", "Couleur"))}</span><span data-selected-color-label>${escapeHtml(firstInStock?.colorName || "")}</span></div>
        <div class="option-row" role="radiogroup" aria-label="${escapeHtml(pickText(loc, "اختيار اللون", "Choix de la couleur"))}">
          ${Array.from(colorMap.entries())
            .map(([cName, cHex], idx) => {
              const isSelected = firstInStock ? firstInStock.colorName === cName : idx === 0;
              return `<button type="button" class="swatch-choice${isSelected ? " active" : ""}" data-color-option="${escapeHtml(cName)}" aria-pressed="${isSelected ? "true" : "false"}">
                ${cHex ? `<span class="color-swatch" style="background:${escapeHtml(sanitizeHexColor(cHex))}"></span>` : ""}
                <span>${escapeHtml(cName)}</span>
              </button>`;
            })
            .join("")}
        </div>
      </div>`
    : "";

  // Abaya sizes 40–52 ONLY when categorySlug === "abayas"
  const abayaSizeSectionHtml = isAbaya
    ? `<div class="field-block" data-abaya-size-selector>
        <div class="field-label">
          <span>${escapeHtml(pickText(loc, "المقاس (عبايات)", "Taille (Abayas)"))}</span>
          <span class="muted">${escapeHtml(pickText(loc, "دليل المقاسات الثابت", "Guide des tailles statique"))}</span>
        </div>
        <div class="option-row" role="radiogroup" aria-label="${escapeHtml(pickText(loc, "اختيار مقاس العباية", "Choix de la taille d'abaya"))}">
          ${ABAYA_SIZES.map((sz) => {
            const matchingVariant = enrichedVariants.find((v) => Number(v.abayaSize) === sz);
            const isAvailable = Boolean(matchingVariant && matchingVariant.inStock);
            const isSelected = firstInStock && Number(firstInStock.abayaSize) === sz;
            return `<button type="button" class="size-choice${isSelected ? " active" : ""}${!isAvailable ? " unavailable" : ""}" data-size-option="${sz}" data-variant-id="${escapeHtml(String(matchingVariant?.id || ""))}"${!isAvailable ? " disabled" : ""} aria-pressed="${isSelected ? "true" : "false"}">${sz}</button>`;
          }).join("")}
        </div>
      </div>`
    : "";

  const sizeAssistantReason =
    sizeAssistantStatus?.reason ||
    product.sizeAssistant?.reason ||
    "PENDING_WORKSHOP_MEASUREMENT_CHART_APPROVAL";
  const sizeAssistantEnabled = Boolean(
    sizeAssistantStatus?.automatedRecommendationEnabled ?? product.sizeAssistant?.automatedRecommendationEnabled,
  );
  const sizeGateHtml = isAbaya
    ? `<div class="notice-box" data-size-assistant-gate data-gate-reason="${escapeHtml(sizeAssistantReason)}">
        <span class="notice-icon">${ICONS.info}</span>
        <div>
          <strong>${escapeHtml(pickText(loc, "مساعد اختيار المقاس", "Assistant de taille"))}</strong>
          <p class="muted">${escapeHtml(
            sizeAssistantEnabled
              ? pickText(loc, "مساعد المقاس المعتمد من الورشة مفعّل.", "L'assistant de taille validé par l'atelier est actif.")
              : t.notices.sizeAssistantPending,
          )}</p>
        </div>
      </div>`
    : `<div class="notice-box">
        <span class="notice-icon">${ICONS.info}</span>
        <p class="muted">${escapeHtml(t.notices.hijabSizeRule)}</p>
      </div>`;

  const hasVerifiedDetails = Boolean(product.hasVerifiedDetails);
  const verifiedDetailsHtml = hasVerifiedDetails
    ? `<dl class="details-list">
        ${product.fabric ? `<div class="accordion-row"><dt>${escapeHtml(pickText(loc, "القماش", "Matière"))}</dt><dd>${escapeHtml(product.fabric)}</dd></div>` : ""}
        ${product.careInstructions ? `<div class="accordion-row"><dt>${escapeHtml(pickText(loc, "العناية", "Entretien"))}</dt><dd>${escapeHtml(product.careInstructions)}</dd></div>` : ""}
        ${product.origin ? `<div class="accordion-row"><dt>${escapeHtml(pickText(loc, "المنشأ", "Atelier"))}</dt><dd>${escapeHtml(product.origin)}</dd></div>` : ""}
      </dl>`
    : `<div class="notice-box" data-unverified-details-notice>
        <span class="notice-icon">${ICONS.alert}</span>
        <p class="muted">${escapeHtml(
          pickText(
            loc,
            "المواصفات التفصيلية للقماش والقياسات قيد التوثيق النهائي من ورشة عفاف الأصلي ولن تُعرض أي بيانات غير مؤكدة.",
            "Les spécifications détaillées de matière et de mesures sont en attente de validation finale par l'atelier AFAF EL ASLI.",
          ),
        )}</p>
      </div>`;

  const reviewsList = Array.isArray(reviewsSummary?.reviews) ? reviewsSummary.reviews : [];
  const reviewCount = Number(reviewsSummary?.count ?? reviewsList.length) || 0;
  const avgRating = reviewsSummary?.averageRating != null ? Number(reviewsSummary.averageRating).toFixed(1) : null;

  const reviewsHtml = reviewsList.length
    ? `<div class="reviews-list">${reviewsList
        .map(
          (rev) => `<article class="review-card">
            <div class="review-header">
              <strong>${escapeHtml(rev.authorName || pickText(loc, "عميلة موثقة", "Cliente vérifiée"))}</strong>
              <span class="status-pill success">${escapeHtml(pickText(loc, "شراء موثق", "Achat vérifié"))}</span>
            </div>
            <div class="review-rating" aria-label="${escapeHtml(String(rev.rating || 5))} / 5">${ICONS.star} <span>${escapeHtml(String(rev.rating || 5))}/5</span></div>
            <p>${escapeHtml(rev.comment || rev.body || "")}</p>
          </article>`,
        )
        .join("")}</div>`
    : `<p class="muted">${escapeHtml(
        pickText(
          loc,
          "لا توجد تقييمات بعد. تُنشر التقييمات فقط للطلبات المؤكدة والمستلمة (DELIVERED).",
          "Aucun avis pour le moment. Les avis sont réservés aux achats vérifiés et livrés (DELIVERED).",
        ),
      )}</p>`;

  const productId = product.id || product.slug || "";
  const productSlug = product.slug || productId;
  const defaultVariantId = firstInStock?.id || "";
  const productUrl = `${SITE_ORIGIN}/${loc}/products/${encodeURIComponent(String(productSlug))}`;
  const priceCentimes = product.basePriceCentimes ?? product.priceCentimes ?? product.price_centimes;
  const firstSku = enrichedVariants.find((v) => v.sku)?.sku || "";

  const productSchema = {
    "@type": "Product",
    name,
    url: productUrl,
    category: t.nav[categorySlug],
    brand: {
      "@type": "Brand",
      name: t.brand.nameLatin,
    },
  };
  if (description) productSchema.description = description;
  if (firstSku) productSchema.sku = firstSku;
  if (images.length > 0) {
    productSchema.image = images.map((img) => toAbsoluteUrl(img.url)).filter(Boolean);
  }
  if (Number.isSafeInteger(priceCentimes)) {
    productSchema.offers = {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "DZD",
      price: (priceCentimes / 100).toFixed(2),
      availability: anyInStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
    };
  }
  if (reviewCount > 0 && avgRating != null) {
    productSchema.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: avgRating,
      reviewCount,
    };
  }

  const breadcrumbSchema = {
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: t.nav.home,
        item: `${SITE_ORIGIN}/${loc}`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: t.nav[categorySlug],
        item: `${SITE_ORIGIN}/${loc}/${categorySlug}`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name,
        item: productUrl,
      },
    ],
  };

  const pdpJsonLd = safeJsonLd({
    "@context": "https://schema.org",
    "@graph": [productSchema, breadcrumbSchema],
  });

  return `<section class="section" data-product-detail data-product-id="${escapeHtml(String(productId))}" data-category="${categorySlug}">
    <script type="application/ld+json">${pdpJsonLd}</script>
    <div class="container">
      <nav class="breadcrumb" aria-label="${escapeHtml(pickText(loc, "مسار التنقل", "Fil d'Ariane"))}">
        <a href="/${loc}">${escapeHtml(t.nav.home)}</a>
        <span aria-hidden="true">/</span>
        <a href="/${loc}/${categorySlug}">${escapeHtml(t.nav[categorySlug])}</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">${escapeHtml(name)}</span>
      </nav>

      <div class="product-layout">
        <div class="product-gallery-col">
          <div class="product-gallery-main">${mainGalleryHtml}</div>
          ${thumbsHtml}
          ${viewer360Html}
          ${modelViewerHtml}
        </div>

        <div class="product-detail">
          <span class="eyebrow">${escapeHtml(t.nav[categorySlug])}</span>
          <h1>${escapeHtml(name)}</h1>
          <div class="price" data-product-price>${escapeHtml(priceText)}</div>
          ${variants.length ? `<div class="muted" data-product-skus>SKU: ${variants.map((v) => escapeHtml(v.sku || "")).filter(Boolean).join(" · ")}</div>` : ""}

          <div class="stock-line ${anyInStock ? "in-stock" : "out-of-stock"}" data-stock-badge>
            <span class="status-pill ${anyInStock ? "success" : ""}">${escapeHtml(
              anyInStock
                ? pickText(loc, `متوفر (${totalAvailable} قطعة)`, `En stock (${totalAvailable} disponible(s))`)
                : pickText(loc, "غير متوفر حالياً", "Actuellement en rupture"),
            )}</span>
          </div>

          ${description ? `<p class="lead">${escapeHtml(description)}</p>` : ""}

          ${colorSwatchesHtml}
          ${abayaSizeSectionHtml}

          <div class="product-buy-row">
            <button type="button" class="button button-primary" data-add-to-cart data-product-id="${escapeHtml(String(productId))}" data-variant-id="${escapeHtml(String(defaultVariantId))}"${!anyInStock ? " disabled" : ""}>
              ${ICONS.bag}
              <span>${escapeHtml(
                anyInStock
                  ? pickText(loc, "إضافة إلى السلة", "Ajouter au panier")
                  : pickText(loc, "نفد المخزون", "Indisponible"),
              )}</span>
            </button>
            <button type="button" class="button button-outline" data-wishlist-toggle data-product-id="${escapeHtml(String(productId))}">
              ${ICONS.heart}
              <span>${escapeHtml(pickText(loc, "المفضلة", "Favoris"))}</span>
            </button>
          </div>
          <p class="muted field-hint">${escapeHtml(t.cart.noReservationNote)}</p>

          ${renderCodTrustStrip(loc, t)}

          <div class="surface-card delivery-info-box">
            <div class="delivery-info-row">
              ${ICONS.truck}
              <div>
                <strong>${escapeHtml(pickText(loc, "التوصيل إلى 69 ولاية جزائرية", "Livraison vers les 69 wilayas d'Algérie"))}</strong>
                <p class="muted">${escapeHtml(
                  pickText(
                    loc,
                    "متاح للتوصيل إلى المنزل أو مكتب الاستلام (Stop Desk) حسب تسعيرة الولاية والبلدية.",
                    "Disponible à domicile ou en bureau Stop Desk selon le tarif vérifié de votre wilaya et commune.",
                  ),
                )}</p>
              </div>
            </div>
          </div>

          ${sizeGateHtml}

          <div class="info-accordions">
            <h3>${escapeHtml(pickText(loc, "تفاصيل القطعة الموثقة", "Détails vérifiés de la pièce"))}</h3>
            ${verifiedDetailsHtml}
          </div>
        </div>
      </div>

      <section class="section reviews-section" aria-label="${escapeHtml(pickText(loc, "تقييمات العميلات", "Avis clients vérifiés"))}">
        <div class="section-heading">
          <div>
            <span class="eyebrow">${escapeHtml(pickText(loc, "تقييمات الشراء الموثق", "AVIS VÉRIFIÉS"))}</span>
            <h2>${escapeHtml(pickText(loc, "آراء العميلات", "Avis clients"))}${avgRating ? ` · ${escapeHtml(avgRating)}/5 (${reviewCount})` : ""}</h2>
          </div>
        </div>
        ${reviewsHtml}
      </section>
    </div>

    <div class="pdp-sticky-bar" data-pdp-sticky-bar role="region" aria-label="${escapeHtml(pickText(loc, "إضافة سريعة إلى السلة", "Ajout rapide au panier"))}">
      <div class="pdp-sticky-bar-inner">
        <div class="pdp-sticky-info pdp-sticky-bar-info">
          <strong class="pdp-sticky-title pdp-sticky-bar-title">${escapeHtml(name)}</strong>
          <span class="pdp-sticky-price pdp-sticky-bar-price" data-sticky-price>${escapeHtml(priceText)}</span>
        </div>
        <div class="pdp-sticky-bar-actions">
          <button type="button" class="button button-primary pdp-sticky-cta" data-add-to-cart data-product-id="${escapeHtml(String(productId))}" data-variant-id="${escapeHtml(String(defaultVariantId))}"${!anyInStock ? " disabled" : ""}>
            ${ICONS.bag}
            <span>${escapeHtml(
              anyInStock
                ? pickText(loc, "إضافة إلى السلة", "Ajouter au panier")
                : pickText(loc, "نفد المخزون", "Indisponible"),
            )}</span>
          </button>
        </div>
      </div>
    </div>
  </section>`;
}

/**
 * 5. Smart Search Page (/search)
 */
export function renderSearchPage({ locale = "ar", query = "", results = [] } = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);
  const safeQuery = typeof query === "string" ? query.trim() : "";
  const safeResults = Array.isArray(results) ? results : [];

  const bodyContent = safeResults.length
    ? `<p class="muted search-meta">${escapeHtml(
        pickText(
          loc,
          `تم العثور على ${safeResults.length} نتيجة لـ «${safeQuery}»`,
          `${safeResults.length} résultat(s) trouvé(s) pour « ${safeQuery} »`,
        ),
      )}</p>
      <div class="product-grid">${safeResults.map((p) => renderProductCard(p, loc)).join("")}</div>`
    : `<div class="surface-card empty-catalog-card">
        <p>${escapeHtml(
          safeQuery
            ? pickText(
                loc,
                `لا توجد نتائج مطابقة لـ «${safeQuery}». جربي كلمات بحث أخرى بالعربية أو الفرنسية.`,
                `Aucun résultat trouvé pour « ${safeQuery} ». Essayez d'autres mots-clés en arabe ou en français.`,
              )
            : pickText(
                loc,
                "اكتبي اسم القطعة أو اللون أو القماش للبحث في كتالوج عفاف الأصلي.",
                "Saisissez un nom de pièce, une couleur ou une matière pour rechercher dans le catalogue AFAF EL ASLI.",
              ),
        )}</p>
        <div class="empty-actions">
          <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>
          <a class="button button-outline" href="/${loc}/hijabs">${escapeHtml(t.hero.ctaHijabs)}</a>
        </div>
      </div>`;

  return `<section class="section" data-search-page>
    <div class="container">
      <div class="section-heading">
        <div>
          <span class="eyebrow">SMART SEARCH · AR / FR</span>
          <h1>${escapeHtml(t.nav.search)}</h1>
        </div>
      </div>
      <form method="GET" action="/${loc}/search" class="search-page-form" role="search">
        <label class="sr-only" for="page-search-input">${escapeHtml(t.nav.search)}</label>
        <input id="page-search-input" class="form-control" type="search" name="q" value="${escapeHtml(safeQuery)}" placeholder="${escapeHtml(pickText(loc, "ابحثي عن عباية، حجاب، لون أو قماش...", "Rechercher une abaya, un hijab, une couleur..."))}" data-search-input>
        <button class="button button-primary" type="submit">${ICONS.search} <span>${escapeHtml(t.nav.search)}</span></button>
      </form>
      ${bodyContent}
    </div>
  </section>`;
}

/**
 * 6. Cart Page (/cart)
 */
export function renderCartPage({ locale = "ar", cart = null } = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);
  const items = Array.isArray(cart?.items) ? cart.items : [];
  const subtotalText =
    cart?.subtotalFormatted ||
    safeFormatDzd(cart?.subtotalCentimes ?? cart?.subtotal_centimes ?? 0, loc);
  const hasBlockingItem = items.some((i) => i.status === "UNAVAILABLE" || i.status === "EXCEEDS_STOCK");

  const contentHtml = items.length
    ? `<div class="checkout-grid">
        <div class="surface-card">
          <table class="data-table cart-table">
            <thead>
              <tr>
                <th>${escapeHtml(pickText(loc, "القطعة", "Article"))}</th>
                <th>${escapeHtml(pickText(loc, "الكمية", "Quantité"))}</th>
                <th>${escapeHtml(t.cart.subtotal)}</th>
                <th><span class="sr-only">${escapeHtml(pickText(loc, "إجراء", "Action"))}</span></th>
              </tr>
            </thead>
            <tbody>
              ${items
                .map((item) => {
                  const lineTotal =
                    item.lineTotalFormatted ||
                    safeFormatDzd(item.lineTotalCentimes ?? item.line_total_centimes, loc);
                  const itemId = item.id || item.variantId || item.sku || "";
                  const statusOk = !item.status || item.status === "AVAILABLE" || item.status === "OK";
                  return `<tr data-cart-item-id="${escapeHtml(String(itemId))}">
                    <td>
                      <strong>${escapeHtml(item.productName || item.name || item.sku || "-")}</strong>
                      <div class="muted small-meta">
                        ${escapeHtml(item.colorName || "")}${item.abayaSize ? ` · ${escapeHtml(String(item.abayaSize))}` : ""}${item.sku ? ` · ${escapeHtml(item.sku)}` : ""}
                      </div>
                      <span class="status-pill ${statusOk ? "success" : ""}">${escapeHtml(
                        statusOk ? t.cart.available : item.status === "EXCEEDS_STOCK" ? t.cart.exceedsStock : t.cart.unavailable,
                      )}</span>
                    </td>
                    <td>
                      <div class="qty-control">
                        <button type="button" class="qty-btn" data-cart-qty-dec data-item-id="${escapeHtml(String(itemId))}" aria-label="${escapeHtml(pickText(loc, "إنقاص الكمية", "Diminuer la quantité"))}">-</button>
                        <span class="qty-value" data-cart-qty-val>${escapeHtml(String(item.quantity ?? 1))}</span>
                        <button type="button" class="qty-btn" data-cart-qty-inc data-item-id="${escapeHtml(String(itemId))}" aria-label="${escapeHtml(pickText(loc, "زيادة الكمية", "Augmenter la quantité"))}">+</button>
                      </div>
                    </td>
                    <td class="cart-line-total">${escapeHtml(lineTotal)}</td>
                    <td>
                      <button type="button" class="icon-action" data-cart-remove data-item-id="${escapeHtml(String(itemId))}" aria-label="${escapeHtml(pickText(loc, "حذف من السلة", "Retirer du panier"))}">${ICONS.trash}</button>
                    </td>
                  </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
        <aside class="surface-card">
          <h2>${escapeHtml(t.checkout.summary)}</h2>
          <div class="summary-line total"><span>${escapeHtml(t.cart.subtotal)}</span><span data-cart-subtotal>${escapeHtml(subtotalText)}</span></div>
          <p class="muted">${escapeHtml(t.cart.shippingNote)}</p>
          <p class="muted">${escapeHtml(t.cart.noReservationNote)}</p>
          ${
            hasBlockingItem
              ? `<p class="error-text">${escapeHtml(pickText(loc, "يرجى إزالة أو تعديل القطع غير المتوفرة قبل إتمام الطلب.", "Veuillez retirer ou ajuster les articles indisponibles avant de commander."))}</p>
                 <button type="button" class="button button-primary button-full" disabled>${escapeHtml(t.checkout.title)}</button>`
              : `<a class="button button-primary button-full" href="/${loc}/checkout">${escapeHtml(t.checkout.title)}</a>`
          }
        </aside>
      </div>`
    : `<div class="surface-card empty-catalog-card">
        <p>${escapeHtml(t.cart.empty)}</p>
        <p class="muted">${escapeHtml(t.cart.noReservationNote)}</p>
        <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.cart.continueShopping)}</a>
      </div>`;

  return `<section class="section" data-cart-page>
    <div class="container">
      <div class="section-heading">
        <div>
          <span class="eyebrow">CART · DZD</span>
          <h1>${escapeHtml(t.cart.title)}</h1>
        </div>
      </div>
      ${contentHtml}
    </div>
  </section>`;
}

/**
 * 7. Wishlist Page (/wishlist)
 */
export function renderWishlistPage({ locale = "ar", wishlist = null } = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);
  const items = Array.isArray(wishlist?.items) ? wishlist.items : [];

  const contentHtml = items.length
    ? `<div class="surface-card">
        <table class="data-table wishlist-table">
          <thead>
            <tr>
              <th>${escapeHtml(t.wishlist.title)}</th>
              <th>DZD</th>
              <th>${escapeHtml(pickText(loc, "التوفر", "Disponibilité"))}</th>
              <th>${escapeHtml(pickText(loc, "إجراءات", "Actions"))}</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map((item) => {
                const itemId = item.id || item.productId || "";
                const priceText =
                  item.priceFormatted ||
                  safeFormatDzd(item.basePriceCentimes ?? item.priceCentimes, loc);
                const available = Boolean(item.isAvailable ?? item.inStock);
                return `<tr data-wishlist-item-id="${escapeHtml(String(itemId))}">
                  <td>${
                    item.slug
                      ? `<a href="/${loc}/products/${escapeHtml(item.slug)}"><strong>${escapeHtml(item.name || item.productName || item.productId)}</strong></a>`
                      : `<strong>${escapeHtml(item.name || item.productName || item.productId || "-")}</strong>`
                  }</td>
                  <td>${escapeHtml(priceText)}</td>
                  <td><span class="status-pill ${available ? "success" : ""}">${escapeHtml(available ? t.wishlist.inStock : t.wishlist.unavailable)}</span></td>
                  <td class="table-actions">
                    <button type="button" class="button button-soft button-sm" data-wishlist-move-cart data-product-id="${escapeHtml(String(item.productId || itemId))}"${!available ? " disabled" : ""}>${escapeHtml(pickText(loc, "نقل للسلة", "Ajouter au panier"))}</button>
                    <button type="button" class="icon-action" data-wishlist-remove data-item-id="${escapeHtml(String(itemId))}" aria-label="${escapeHtml(pickText(loc, "إزالة من المفضلة", "Retirer des favoris"))}">${ICONS.trash}</button>
                  </td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>`
    : `<div class="surface-card empty-catalog-card">
        <p>${escapeHtml(t.wishlist.empty)}</p>
        <p class="muted">${escapeHtml(t.wishlist.noReservationNote)}</p>
        <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.cart.continueShopping)}</a>
      </div>`;

  return `<section class="section" data-wishlist-page>
    <div class="container">
      <div class="section-heading">
        <div>
          <span class="eyebrow">WISHLIST</span>
          <h1>${escapeHtml(t.wishlist.title)}</h1>
          <p>${escapeHtml(t.wishlist.noReservationNote)}</p>
        </div>
      </div>
      ${contentHtml}
    </div>
  </section>`;
}

/**
 * 8. Checkout Page (/checkout)
 */
export function renderCheckoutPage({
  locale = "ar",
  cart = null,
  wilayas = [],
  customer = null,
  addresses = [],
} = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);
  const items = Array.isArray(cart?.items) ? cart.items : [];
  const subtotalText =
    cart?.subtotalFormatted ||
    safeFormatDzd(cart?.subtotalCentimes ?? cart?.subtotal_centimes ?? 0, loc);
  const safeWilayas = Array.isArray(wilayas) ? wilayas : [];
  const safeAddresses = Array.isArray(addresses) ? addresses : [];

  const wilayaOptions = safeWilayas
    .map((w) => {
      const code = String(w.code ?? "");
      const label = loc === "ar" ? w.name_ar || w.nameAr || w.name : w.name_fr || w.nameFr || w.name;
      return `<option value="${escapeHtml(code)}">${escapeHtml(code)} — ${escapeHtml(label || "")}</option>`;
    })
    .join("");

  const savedAddressesHtml =
    customer && safeAddresses.length > 0
      ? `<div class="form-group saved-addresses-box">
          <label class="form-label" for="savedAddressId">${escapeHtml(pickText(loc, "استخدام عنوان محفوظ", "Utiliser une adresse enregistrée"))}</label>
          <select class="form-control" id="savedAddressId" name="savedAddressId" data-saved-address-select>
            <option value="">${escapeHtml(pickText(loc, "إدخال عنوان جديد", "Saisir une nouvelle adresse"))}</option>
            ${safeAddresses
              .map(
                (a) =>
                  `<option value="${escapeHtml(String(a.id || ""))}">${escapeHtml(a.label || a.recipientName || "")} — ${escapeHtml(a.wilayaCode || a.wilaya_code || "")} ${escapeHtml(a.communeName || a.commune || "")}</option>`,
              )
              .join("")}
          </select>
        </div>`
      : "";

  const summaryItemsHtml = items.length
    ? items
        .map(
          (i) =>
            `<div class="summary-line"><span>${escapeHtml(i.productName || i.name || i.sku || "-")} &times; ${escapeHtml(String(i.quantity ?? 1))}</span><span>${escapeHtml(i.lineTotalFormatted || safeFormatDzd(i.lineTotalCentimes, loc))}</span></div>`,
        )
        .join("")
    : `<p class="muted">${escapeHtml(t.cart.empty)}</p>`;

  const defaultName = customer?.fullName || customer?.name || "";
  const defaultPhone = customer?.phone || "";

  return `<section class="section" data-checkout-page>
    <div class="container">
      <div class="section-heading">
        <div>
          <span class="eyebrow">CHECKOUT · 69 WILAYAS · COD · DZD</span>
          <h1>${escapeHtml(t.checkout.title)}</h1>
          <p>${escapeHtml(customer ? pickText(loc, `مرحباً ${defaultName || customer.email}`, `Bonjour ${defaultName || customer.email}`) : t.checkout.guestHint)}</p>
        </div>
      </div>

      ${renderCodTrustStrip(loc, t)}

      <div class="checkout-grid">
        <div class="surface-card">
          <form id="afaf-checkout-form" method="POST" action="/api/checkout/orders" data-checkout-form>
            <h2>${escapeHtml(t.checkout.contactSection)}</h2>
            ${savedAddressesHtml}

            <div class="form-row-2">
              <div class="form-group">
                <label class="form-label" for="recipientName">${escapeHtml(t.checkout.fullName)}</label>
                <input class="form-control" id="recipientName" name="recipientName" value="${escapeHtml(defaultName)}" required>
              </div>
              <div class="form-group">
                <label class="form-label" for="phone">${escapeHtml(t.checkout.phone)}</label>
                <input class="form-control" id="phone" name="phone" type="tel" value="${escapeHtml(defaultPhone)}" placeholder="05 / 06 / 07 ..." required>
              </div>
            </div>

            <div class="form-row-2">
              <div class="form-group">
                <label class="form-label" for="wilayaCode">${escapeHtml(t.checkout.wilaya)} (69)</label>
                <select class="form-control" id="wilayaCode" name="wilayaCode" data-wilaya-select required>
                  <option value="">${escapeHtml(pickText(loc, "اختاري الولاية", "Sélectionner une wilaya"))}</option>
                  ${wilayaOptions}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="communeCode">${escapeHtml(t.checkout.commune)}</label>
                <select class="form-control" id="communeCode" name="communeCode" data-commune-select required>
                  <option value="">${escapeHtml(pickText(loc, "اختاري البلدية بعد الولاية", "Sélectionner une commune"))}</option>
                </select>
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="streetLine">${escapeHtml(t.checkout.street)}</label>
              <input class="form-control" id="streetLine" name="streetLine" required>
            </div>

            <div class="form-row-2">
              <div class="form-group">
                <label class="form-label" for="postalCode">${escapeHtml(t.checkout.postalCode)}</label>
                <input class="form-control" id="postalCode" name="postalCode">
              </div>
              <div class="form-group">
                <label class="form-label" for="neighborhoodLandmark">${escapeHtml(t.checkout.landmark)}</label>
                <input class="form-control" id="neighborhoodLandmark" name="neighborhoodLandmark">
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="deliveryNotes">${escapeHtml(t.checkout.notes)}</label>
              <textarea class="form-control" id="deliveryNotes" name="deliveryNotes" rows="2"></textarea>
            </div>

            <h2>${escapeHtml(t.checkout.deliverySection)}</h2>
            <div class="delivery-quote-box" data-delivery-quote-box>
              <label class="payment-option selected">
                <input type="radio" name="deliveryServiceType" value="HOME_DELIVERY" checked data-delivery-mode>
                <span>${ICONS.truck} <strong>${escapeHtml(t.checkout.homeDelivery)}</strong></span>
                <span class="quote-price" data-quote-home>—</span>
              </label>
              <label class="payment-option">
                <input type="radio" name="deliveryServiceType" value="STOP_DESK" data-delivery-mode>
                <span>${ICONS.mapPin} <strong>${escapeHtml(t.checkout.stopDesk)}</strong></span>
                <span class="quote-price" data-quote-stopdesk>—</span>
              </label>
              <p class="muted small-meta" data-delivery-quote-status>${escapeHtml(t.checkout.deliveryUnavailable)}</p>
            </div>

            <h2>${escapeHtml(t.checkout.paymentSection)}</h2>
            <div class="payment-methods-list">
              <label class="payment-option selected">
                <input type="radio" name="paymentMethod" value="COD" checked>
                <span><strong>${escapeHtml(t.checkout.codLabel)}</strong></span>
              </label>
            </div>

            <div class="consent-block">
              <label class="checkbox-consent">
                <input type="checkbox" name="acceptTerms" value="true" required>
                <span>${escapeHtml(t.checkout.termsConsent)}
                  (<a href="/${loc}/policies/terms">${escapeHtml(t.footer.cgv)}</a> ·
                   <a href="/${loc}/policies/delivery">${escapeHtml(t.footer.delivery)}</a> ·
                   <a href="/${loc}/policies/returns">${escapeHtml(t.footer.returns)}</a>)
                </span>
              </label>
              <label class="checkbox-consent">
                <input type="checkbox" name="acceptPrivacy" value="true" required>
                <span>${escapeHtml(pickText(loc, "أوافق على معالجة بياناتي وفق سياسة الخصوصية", "J'accepte le traitement de mes données selon la Politique de confidentialité"))}
                  (<a href="/${loc}/policies/privacy">${escapeHtml(t.footer.privacy)}</a>)
                </span>
              </label>
            </div>

            <div class="form-error" data-checkout-error role="alert" hidden></div>
            <button class="button button-primary button-full" type="submit" data-checkout-submit${items.length ? "" : " disabled"}>${escapeHtml(t.checkout.submit)}</button>
          </form>
        </div>

        <aside class="surface-card">
          <h2>${escapeHtml(t.checkout.summary)}</h2>
          ${summaryItemsHtml}
          <div class="summary-line"><span>${escapeHtml(t.cart.subtotal)}</span><span data-checkout-subtotal>${escapeHtml(subtotalText)}</span></div>
          <div class="summary-line"><span>${escapeHtml(t.checkout.deliveryFee)}</span><span data-delivery-fee>—</span></div>
          <div class="summary-line total"><span>${escapeHtml(t.checkout.total)}</span><span data-order-total>${escapeHtml(subtotalText)}</span></div>
        </aside>
      </div>
    </div>
  </section>`;
}

/**
 * 9. Order Confirmation Page (/order/:publicReference)
 */
export function renderOrderConfirmationPage({ locale = "ar", order = null } = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);

  if (!order) {
    return `<section class="section">
      <div class="container">
        <div class="surface-card empty-catalog-card">
          <span class="eyebrow">404</span>
          <h1>${escapeHtml(pickText(loc, "تعذر العثور على الطلب", "Commande introuvable"))}</h1>
          <p class="muted">${escapeHtml(
            pickText(
              loc,
              "يرجى التأكد من المرجع العام للطلب أو تسجيل الدخول بحسابك للاطلاع على تفاصيلك.",
              "Veuillez vérifier la référence publique de la commande ou vous connecter à votre compte.",
            ),
          )}</p>
        </div>
      </div>
    </section>`;
  }

  const publicRef = order.public_reference || order.publicReference || "";
  const statusKey = order.order_status || order.orderStatus || "PENDING_CONFIRMATION";
  const statusLabel = t.orderStatus[statusKey] || statusKey;
  const deliveryType = order.delivery_service_type || order.deliveryServiceType || "";
  const wilaya = order.wilaya_code_snapshot || order.wilayaCode || "";
  const commune = order.commune_snapshot || order.commune || "";
  const subtotal = safeFormatDzd(order.subtotal_centimes ?? order.subtotalCentimes, loc);
  const deliveryFee = safeFormatDzd(order.delivery_fee_centimes ?? order.deliveryFeeCentimes, loc);
  const total = safeFormatDzd(order.total_centimes ?? order.totalCentimes, loc);
  const piiAuthorized = Boolean(order.piiAuthorized || order.isAuthenticatedView);

  const piiNoticeHtml = !piiAuthorized
    ? `<div class="notice-box" data-privacy-redaction-notice>
        <span class="notice-icon">${ICONS.lock}</span>
        <p class="muted">${escapeHtml(
          pickText(
            loc,
            "حمايةً لخصوصيتك، تبقى البيانات الشخصية (الاسم الكامل، الهاتف، العنوان التفصيلي) محجوبة دون جلسة عميل موثّقة أو رمز وصول ضيف موقّع / رمز OTP مفعّل. آخر 4 أرقام من الهاتف وحدها لا تكفي أبداً لكشف البيانات الشخصية.",
            "Pour protéger votre vie privée, les données personnelles (nom complet, téléphone, adresse détaillée) restent masquées sans session client authentifiée, jeton invité signé ou code OTP activé. Les 4 derniers chiffres du téléphone seuls ne permettent jamais d'accéder aux données personnelles.",
          ),
        )}</p>
      </div>`
    : "";

  return `<section class="section" data-order-confirmation>
    <div class="container">
      <div class="surface-card order-confirmation-card">
        <span class="eyebrow">${escapeHtml(publicRef)} · ${escapeHtml(order.payment_method || order.paymentMethod || "COD")}</span>
        <h1>${escapeHtml(t.checkout.confirmationTitle)}</h1>
        <p><span class="status-pill">${escapeHtml(statusLabel)}</span></p>
        <p class="muted">${escapeHtml(t.checkout.pendingConfirmationNote)}</p>
        ${piiNoticeHtml}
        <div class="summary-line"><span>${escapeHtml(t.checkout.deliverySection)}</span><span>${escapeHtml(deliveryType)}${wilaya ? ` (${escapeHtml(wilaya)}${commune ? ` · ${escapeHtml(commune)}` : ""})` : ""}</span></div>
        <div class="summary-line"><span>${escapeHtml(t.cart.subtotal)}</span><span>${escapeHtml(subtotal)}</span></div>
        <div class="summary-line"><span>${escapeHtml(t.checkout.deliveryFee)}</span><span>${escapeHtml(deliveryFee)}</span></div>
        <div class="summary-line total"><span>${escapeHtml(t.checkout.total)}</span><span>${escapeHtml(total)}</span></div>
        <div class="empty-actions">
          <a class="button button-primary" href="/${loc}/tracking/${escapeHtml(publicRef)}">${escapeHtml(t.tracking.title)}</a>
          <a class="button button-outline" href="/${loc}/abayas">${escapeHtml(t.cart.continueShopping)}</a>
        </div>
      </div>
    </div>
  </section>`;
}

/**
 * 10. Order Tracking Page (/tracking or /tracking/:publicReference)
 */
export function renderOrderTrackingPage({ locale = "ar", trackingData = null, queryRef = "" } = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);
  const safeRef = typeof queryRef === "string" ? queryRef.trim() : trackingData?.orderReference || "";

  const privacyBannerHtml = `<div class="notice-box" data-tracking-privacy-rule>
    <span class="notice-icon">${ICONS.lock}</span>
    <p class="muted">${escapeHtml(
      pickText(
        loc,
        "سياسة الخصوصية للتتبع: يعرض التتبع العام حالة الطلب والمراحل الزمنية والولاية فقط. كشف البيانات الشخصية يتطلب تسجيل الدخول بحساب العميل أو رمز وصول ضيف موقّع أو تحقق OTP عند تفعيله — ولا يُطلب أو يُعتمد على آخر 4 أرقام من الهاتف أبداً.",
        "Confidentialité du suivi : l'accès public affiche uniquement le statut, les étapes et la wilaya. L'accès aux données personnelles exige une session client authentifiée, un jeton invité signé ou un OTP activé — les 4 derniers chiffres du téléphone ne sont jamais demandés ni suffisants.",
      ),
    )}</p>
  </div>`;

  const lookupFormHtml = `<form class="search-page-form" method="GET" action="/${loc}/tracking" data-tracking-lookup-form>
    <label class="sr-only" for="tracking-ref-input">${escapeHtml(pickText(loc, "المرجع العام للطلب", "Référence publique de commande"))}</label>
    <input id="tracking-ref-input" class="form-control" type="text" name="ref" value="${escapeHtml(safeRef)}" placeholder="${escapeHtml(pickText(loc, "أدخلي المرجع العام للطلب (مثال: AFAF-...)", "Entrez la référence publique (ex: AFAF-...)"))}">
    <button class="button button-primary" type="submit">${ICONS.truck} <span>${escapeHtml(pickText(loc, "تتبع الطلب", "Suivre"))}</span></button>
  </form>`;

  let resultHtml = "";
  if (trackingData) {
    const statusText = trackingData.shipment?.status
      ? trackingData.shipment.status
      : pickText(loc, "بانتظار إنشاء الشحنة", "En attente de création d'expédition");
    const events = Array.isArray(trackingData.events) ? trackingData.events : [];
    const timelineHtml = events.length
      ? `<ol class="tracking-timeline">${events
          .map(
            (ev) => `<li class="timeline-item">
              <div class="timeline-dot" aria-hidden="true"></div>
              <div class="timeline-body">
                <strong>${escapeHtml(ev.normalized_status || ev.status || "")}</strong>
                <div class="muted small-meta">${escapeHtml(ev.event_occurred_at || ev.occurredAt || "")}${ev.location_text || ev.location ? ` · ${escapeHtml(ev.location_text || ev.location)}` : ""}</div>
              </div>
            </li>`,
          )
          .join("")}</ol>`
      : `<p class="muted">${escapeHtml(statusText)}</p>`;

    resultHtml = `<div class="surface-card tracking-result-card">
      <span class="eyebrow">TRACKING · ${escapeHtml(trackingData.orderReference || safeRef)}</span>
      <h2>${escapeHtml(t.tracking.title)}</h2>
      <p><span class="status-pill">${escapeHtml(statusText)}</span></p>
      ${
        trackingData.deliveryServiceType || trackingData.destinationSummary
          ? `<div class="summary-line"><span>${escapeHtml(t.checkout.deliverySection)}</span><span>${escapeHtml(trackingData.deliveryServiceType || "")}${trackingData.destinationSummary ? ` · ${escapeHtml(trackingData.destinationSummary)}` : ""}</span></div>`
          : ""
      }
      ${
        trackingData.pickupPoint
          ? `<div class="summary-line"><span>Stop Desk</span><span>${escapeHtml(trackingData.pickupPoint)}</span></div>`
          : ""
      }
      ${
        isSafeExternalUrl(trackingData.shipment?.trackingUrl)
          ? `<p><a class="size-guide-link" href="${escapeHtml(trackingData.shipment.trackingUrl)}" rel="noopener noreferrer" target="_blank">${escapeHtml(t.tracking.providerLink)}</a></p>`
          : ""
      }
      <h3>${escapeHtml(t.tracking.timeline)}</h3>
      ${timelineHtml}
    </div>`;
  } else if (safeRef) {
    resultHtml = `<div class="surface-card empty-catalog-card">
      <p>${escapeHtml(
        pickText(
          loc,
          "لم يتم العثور على شحنة مطابقة لهذا المرجع. تأكدي من كتابة المرجع العام كاملاً.",
          "Aucune expédition trouvée pour cette référence. Vérifiez la référence publique complète.",
        ),
      )}</p>
    </div>`;
  }

  return `<section class="section" data-tracking-page>
    <div class="container">
      <div class="section-heading">
        <div>
          <span class="eyebrow">TRACKING · 69 WILAYAS</span>
          <h1>${escapeHtml(t.tracking.title)}</h1>
        </div>
      </div>
      ${privacyBannerHtml}
      ${lookupFormHtml}
      ${resultHtml}
    </div>
  </section>`;
}

/**
 * 11. Customer Auth Page (login | register | forgot-password)
 */
export function renderCustomerAuthPage({ locale = "ar", mode = "login" } = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);
  const safeMode = mode === "register" || mode === "forgot-password" ? mode : "login";

  const tabsHtml = `<div class="auth-tabs" role="tablist">
    <a class="auth-tab${safeMode === "login" ? " active" : ""}" href="/${loc}/account/login"${safeMode === "login" ? ' aria-current="page"' : ""}>${escapeHtml(pickText(loc, "تسجيل الدخول", "Connexion"))}</a>
    <a class="auth-tab${safeMode === "register" ? " active" : ""}" href="/${loc}/account/register"${safeMode === "register" ? ' aria-current="page"' : ""}>${escapeHtml(pickText(loc, "إنشاء حساب", "Créer un compte"))}</a>
    <a class="auth-tab${safeMode === "forgot-password" ? " active" : ""}" href="/${loc}/account/forgot-password"${safeMode === "forgot-password" ? ' aria-current="page"' : ""}>${escapeHtml(pickText(loc, "نسيت كلمة المرور", "Mot de passe oublié"))}</a>
  </div>`;

  let formHtml = "";
  if (safeMode === "login") {
    formHtml = `<h1>${escapeHtml(pickText(loc, "تسجيل دخول العميلة", "Connexion cliente"))}</h1>
      <p class="muted">${escapeHtml(
        pickText(
          loc,
          "عند تسجيل الدخول تُدمج سلة التسوق وقائمة المفضلة الخاصة بك تلقائياً.",
          "Votre panier et vos favoris invité seront fusionnés automatiquement lors de la connexion.",
        ),
      )}</p>
      <form method="POST" action="/api/customer/auth/login" data-auth-form="login">
        <div class="form-group">
          <label class="form-label" for="auth-email">${escapeHtml(pickText(loc, "البريد الإلكتروني", "Adresse e-mail"))}</label>
          <input class="form-control" id="auth-email" name="email" type="email" autocomplete="email" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="auth-password">${escapeHtml(pickText(loc, "كلمة المرور", "Mot de passe"))}</label>
          <input class="form-control" id="auth-password" name="password" type="password" autocomplete="current-password" required>
        </div>
        <div class="form-error" data-auth-error role="alert" hidden></div>
        <button class="button button-primary button-full" type="submit">${escapeHtml(pickText(loc, "تسجيل الدخول", "Se connecter"))}</button>
      </form>
      <p class="auth-footer-link"><a class="size-guide-link" href="/${loc}/account/forgot-password">${escapeHtml(pickText(loc, "نسيت كلمة المرور؟", "Mot de passe oublié ?"))}</a></p>`;
  } else if (safeMode === "register") {
    formHtml = `<h1>${escapeHtml(pickText(loc, "إنشاء حساب جديد", "Créer un compte client"))}</h1>
      <div class="notice-box">
        <span class="notice-icon">${ICONS.info}</span>
        <p class="muted">${escapeHtml(
          pickText(
            loc,
            "التحقق التلقائي بالبريد الإلكتروني غير مفعّل حالياً؛ سيُنشأ حسابك مباشرة مع حالة تحقق معلّقة دون إرسال بريد وهمي.",
            "La vérification automatique par e-mail n'est pas encore activée ; votre compte sera créé directement avec le statut de vérification en attente.",
          ),
        )}</p>
      </div>
      <form method="POST" action="/api/customer/auth/register" data-auth-form="register">
        <div class="form-group">
          <label class="form-label" for="reg-name">${escapeHtml(pickText(loc, "الاسم الكامل", "Nom complet"))}</label>
          <input class="form-control" id="reg-name" name="fullName" type="text" autocomplete="name" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="reg-email">${escapeHtml(pickText(loc, "البريد الإلكتروني", "Adresse e-mail"))}</label>
          <input class="form-control" id="reg-email" name="email" type="email" autocomplete="email" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="reg-phone">${escapeHtml(t.checkout.phone)}</label>
          <input class="form-control" id="reg-phone" name="phone" type="tel" autocomplete="tel">
        </div>
        <div class="form-group">
          <label class="form-label" for="reg-password">${escapeHtml(pickText(loc, "كلمة مرور قوية", "Mot de passe sécurisé"))}</label>
          <input class="form-control" id="reg-password" name="password" type="password" autocomplete="new-password" minlength="8" required>
        </div>
        <label class="checkbox-consent">
          <input type="checkbox" name="acceptPrivacy" value="true" required>
          <span>${escapeHtml(pickText(loc, "أوافق على سياسة الخصوصية", "J'accepte la Politique de confidentialité"))} (<a href="/${loc}/policies/privacy">${escapeHtml(t.footer.privacy)}</a>)</span>
        </label>
        <div class="form-error" data-auth-error role="alert" hidden></div>
        <button class="button button-primary button-full" type="submit">${escapeHtml(pickText(loc, "إنشاء الحساب", "Créer mon compte"))}</button>
      </form>`;
  } else {
    formHtml = `<h1>${escapeHtml(pickText(loc, "استعادة كلمة المرور", "Récupération du mot de passe"))}</h1>
      <div class="notice-box notice-warning" data-password-reset-gated>
        <span class="notice-icon">${ICONS.alert}</span>
        <div>
          <strong>${escapeHtml(pickText(loc, "خدمة الاستعادة الآلية غير مفعّلة حالياً", "Réinitialisation automatique non activée"))}</strong>
          <p class="muted">${escapeHtml(
            pickText(
              loc,
              "مزود البريد الإلكتروني / الرسائل القصيرة (Email / SMS) غير مفعّل حالياً في هذه البيئة؛ لذلك تم تعطيل الإرسال التلقائي لروابط الاستعادة. يُرجى التواصل مع دعم عفاف الأصلي للتحقق اليدوي.",
              "Le fournisseur Email / SMS n'est pas encore activé dans cet environnement ; l'envoi automatique de liens de réinitialisation est désactivé. Veuillez contacter le support AFAF EL ASLI pour une vérification manuelle.",
            ),
          )}</p>
        </div>
      </div>
      <form data-auth-form="forgot-password" aria-disabled="true">
        <div class="form-group">
          <label class="form-label" for="forgot-email">${escapeHtml(pickText(loc, "البريد الإلكتروني", "Adresse e-mail"))}</label>
          <input class="form-control" id="forgot-email" name="email" type="email" disabled>
        </div>
        <button class="button button-primary button-full" type="submit" disabled>${escapeHtml(pickText(loc, "إرسال رابط الاستعادة (غير متاح)", "Envoyer le lien (indisponible)"))}</button>
      </form>
      <div class="empty-actions">
        <a class="button button-outline" href="/${loc}/contact">${escapeHtml(t.nav.contact)}</a>
        <a class="button button-soft" href="/${loc}/account/login">${escapeHtml(pickText(loc, "العودة لتسجيل الدخول", "Retour à la connexion"))}</a>
      </div>`;
  }

  return `<section class="section" data-auth-page="${safeMode}">
    <div class="container auth-container">
      <div class="surface-card auth-card">
        ${tabsHtml}
        ${formHtml}
      </div>
    </div>
  </section>`;
}

/**
 * 12. Customer Account Page (/account, /account/orders, /account/addresses)
 */
export function renderCustomerAccountPage({
  locale = "ar",
  customer = null,
  orders = [],
  addresses = [],
  activeTab = "profile",
} = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);
  const safeTab = activeTab === "orders" || activeTab === "addresses" ? activeTab : "profile";
  const safeOrders = Array.isArray(orders) ? orders : [];
  const safeAddresses = Array.isArray(addresses) ? addresses : [];

  if (!customer) {
    return `<section class="section">
      <div class="container auth-container">
        <div class="surface-card empty-catalog-card">
          <h1>${escapeHtml(pickText(loc, "يرجى تسجيل الدخول", "Connexion requise"))}</h1>
          <p class="muted">${escapeHtml(pickText(loc, "سجّلي الدخول للوصول إلى حسابك وطلباتك وعناوينك المحفوظة.", "Connectez-vous pour accéder à votre profil, vos commandes et vos adresses enregistrées."))}</p>
          <a class="button button-primary" href="/${loc}/account/login">${escapeHtml(pickText(loc, "تسجيل الدخول", "Se connecter"))}</a>
        </div>
      </div>
    </section>`;
  }

  const navHtml = `<aside class="surface-card account-sidebar">
    <div class="account-user-header">
      <span class="account-avatar">${ICONS.user}</span>
      <div>
        <strong>${escapeHtml(customer.fullName || customer.name || customer.email || "")}</strong>
        <div class="muted small-meta">${escapeHtml(customer.email || "")}</div>
      </div>
    </div>
    <nav class="account-nav" aria-label="${escapeHtml(pickText(loc, "قائمة الحساب", "Menu du compte"))}">
      <a class="account-nav-link${safeTab === "profile" ? " active" : ""}" href="/${loc}/account">${escapeHtml(pickText(loc, "الملف الشخصي", "Mon profil"))}</a>
      <a class="account-nav-link${safeTab === "orders" ? " active" : ""}" href="/${loc}/account/orders">${escapeHtml(pickText(loc, "طلباتي", "Mes commandes"))} (${safeOrders.length})</a>
      <a class="account-nav-link${safeTab === "addresses" ? " active" : ""}" href="/${loc}/account/addresses">${escapeHtml(pickText(loc, "عناويني", "Mes adresses"))} (${safeAddresses.length})</a>
      <a class="account-nav-link" href="/${loc}/wishlist">${escapeHtml(t.nav.wishlist)}</a>
      <button type="button" class="button button-outline button-full" data-customer-logout>${escapeHtml(pickText(loc, "تسجيل الخروج", "Déconnexion"))}</button>
    </nav>
  </aside>`;

  let panelHtml = "";
  if (safeTab === "orders") {
    panelHtml = `<div class="surface-card">
      <h2>${escapeHtml(pickText(loc, "سجل الطلبات", "Historique des commandes"))}</h2>
      ${
        safeOrders.length
          ? `<table class="data-table orders-table">
              <thead>
                <tr>
                  <th>${escapeHtml(pickText(loc, "المرجع", "Référence"))}</th>
                  <th>${escapeHtml(pickText(loc, "الحالة", "Statut"))}</th>
                  <th>${escapeHtml(t.checkout.total)}</th>
                  <th>${escapeHtml(pickText(loc, "التتبع", "Suivi"))}</th>
                </tr>
              </thead>
              <tbody>
                ${safeOrders
                  .map((o) => {
                    const ref = o.public_reference || o.publicReference || "";
                    const stKey = o.order_status || o.orderStatus || "";
                    const stLabel = t.orderStatus[stKey] || stKey;
                    const tot = safeFormatDzd(o.total_centimes ?? o.totalCentimes, loc);
                    return `<tr>
                      <td><a href="/${loc}/order/${escapeHtml(ref)}"><strong>${escapeHtml(ref)}</strong></a></td>
                      <td><span class="status-pill">${escapeHtml(stLabel)}</span></td>
                      <td>${escapeHtml(tot)}</td>
                      <td><a class="size-guide-link" href="/${loc}/tracking/${escapeHtml(ref)}">${escapeHtml(pickText(loc, "تتبع", "Suivre"))}</a></td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>`
          : `<p class="muted">${escapeHtml(pickText(loc, "لا توجد طلبات مسجلة في حسابك بعد.", "Aucune commande enregistrée sur votre compte pour le moment."))}</p>
             <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>`
      }
    </div>`;
  } else if (safeTab === "addresses") {
    panelHtml = `<div class="surface-card">
      <h2>${escapeHtml(pickText(loc, "العناوين المحفوظة", "Adresses enregistrées"))}</h2>
      ${
        safeAddresses.length
          ? `<div class="address-grid">${safeAddresses
              .map(
                (addr) => `<article class="address-card" data-address-id="${escapeHtml(String(addr.id || ""))}">
                  <div class="address-card-header">
                    <strong>${escapeHtml(addr.label || addr.recipientName || pickText(loc, "عنوان", "Adresse"))}</strong>
                    ${addr.isDefault ? `<span class="status-pill success">${escapeHtml(pickText(loc, "افتراضي", "Par défaut"))}</span>` : ""}
                  </div>
                  <p class="muted">${escapeHtml(addr.streetLine || addr.street_line || "")}</p>
                  <p class="muted small-meta">${escapeHtml(addr.wilayaCode || addr.wilaya_code || "")} · ${escapeHtml(addr.communeName || addr.commune || "")}</p>
                  ${addr.phone ? `<p class="muted small-meta">${escapeHtml(addr.phone)}</p>` : ""}
                </article>`,
              )
              .join("")}</div>`
          : `<p class="muted">${escapeHtml(pickText(loc, "لا توجد عناوين محفوظة حالياً.", "Aucune adresse enregistrée pour le moment."))}</p>`
      }
    </div>`;
  } else {
    const emailVerified = Boolean(customer.emailVerified ?? customer.email_verified);
    panelHtml = `<div class="surface-card">
      <h2>${escapeHtml(pickText(loc, "الملف الشخصي", "Informations du compte"))}</h2>
      <div class="summary-line"><span>${escapeHtml(pickText(loc, "الاسم الكامل", "Nom complet"))}</span><span>${escapeHtml(customer.fullName || customer.name || "—")}</span></div>
      <div class="summary-line"><span>${escapeHtml(pickText(loc, "البريد الإلكتروني", "Adresse e-mail"))}</span><span>${escapeHtml(customer.email || "—")}</span></div>
      <div class="summary-line"><span>${escapeHtml(t.checkout.phone)}</span><span>${escapeHtml(customer.phone || "—")}</span></div>
      <div class="summary-line">
        <span>${escapeHtml(pickText(loc, "حالة التحقق بالبريد", "Vérification e-mail"))}</span>
        <span class="status-pill ${emailVerified ? "success" : ""}">${escapeHtml(
          emailVerified
            ? pickText(loc, "موثّق", "Vérifié")
            : pickText(loc, "بانتظار تفعيل مزود البريد", "En attente du fournisseur e-mail"),
        )}</span>
      </div>
    </div>`;
  }

  return `<section class="section" data-account-page="${safeTab}">
    <div class="container">
      <div class="section-heading">
        <div>
          <span class="eyebrow">ACCOUNT · ${escapeHtml(t.brand.nameLatin)}</span>
          <h1>${escapeHtml(t.nav.account)}</h1>
        </div>
      </div>
      <div class="account-grid">
        ${navHtml}
        <div class="account-main">${panelHtml}</div>
      </div>
    </div>
  </section>`;
}
