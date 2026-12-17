import {
  formatDzdFromCentimes,
  getDictionary,
  getDirection,
  resolveLocale,
} from "../../lib/i18n/index.mjs";
import { escapeHtml } from "../../lib/security/session.mjs";
import { isSafeExternalUrl, sanitizeHexColor, getAnalyticsConfig } from "../../lib/security/headers.mjs";
import { ABAYA_SIZES } from "../../lib/domain/state-machines.mjs";
import { renderHomepageBoutiquePortal } from "./boutique-view.mjs";

const MASTER_LOGO_PATH = "/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png";
const WEB_LOGO_WEBP_PATH = "/assets/brand/afaf-logo-web.webp";
const MONOGRAM_PNG_PATH = "/assets/brand/afaf-monogram-gold.png";
const EDITORIAL_HERO_IMAGE = "/assets/editorial/hero-atelier.webp";
const EDITORIAL_ABAYAS_IMAGE = "/assets/editorial/category-abayas.webp";
const EDITORIAL_HIJABS_IMAGE = "/assets/editorial/category-hijabs.webp";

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
  ruler: `<svg class="icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h18v8H3z"/><path d="M7 8v3M11 8v4M15 8v3M19 8v3"/></svg>`,
  sparkles: `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8-4.8-1.7 4.8-1.7L12 3Z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/></svg>`,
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
    track: "/track",
    tracking: "/track",
  };
  return navMap[activeNav] ?? "";
}

function pickText(locale, arText, frText) {
  return resolveLocale(locale) === "ar" ? arText : frText;
}

function renderCodTrustStrip(locale, t) {
  const loc = resolveLocale(locale);
  const codTitle = t.trust?.codTitle || pickText(loc, "الدفع نقداً عند الاستلام", "Paiement à la livraison");
  const deliveryTitle = t.trust?.deliveryTitle || pickText(loc, "التوصيل إلى 69 ولاية", "Livraison 69 wilayas");
  const confirmTitle = t.trust?.confirmTitle || pickText(loc, "تأكيد هاتفي قبل الشحن", "Confirmation téléphonique");
  const ariaLabel = pickText(loc, "ضمانات الدفع عند الاستلام والتوصيل", "Garanties paiement à la livraison et expédition");
  return `<div class="cod-trust-strip" data-cod-trust-strip data-reveal role="region" aria-label="${escapeHtml(ariaLabel)}">
    <div class="cod-trust-item">${ICONS.shield}<span>${escapeHtml(codTitle)}</span></div>
    <div class="cod-trust-item">${ICONS.truck}<span>${escapeHtml(deliveryTitle)}</span></div>
    <div class="cod-trust-item">${ICONS.check}<span>${escapeHtml(confirmTitle)}</span></div>
  </div>`;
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

function extractProductPrimaryImage(product) {
  if (!product) return null;
  const firstMediaImage = Array.isArray(product.media)
    ? product.media.find(
        (m) => (m.mediaType || m.media_type || "IMAGE") === "IMAGE" && (m.url || m.storageKey || m.storage_key),
      )
    : null;
  return (
    product.primaryImageUrl ||
    product.imageUrl ||
    (Array.isArray(product.images) && (product.images[0]?.url || product.images[0]?.storageKey)) ||
    firstMediaImage?.url ||
    firstMediaImage?.storageKey ||
    firstMediaImage?.storage_key ||
    null
  );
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

function formatCleanStockBadge(loc, anyInStock, availableCount) {
  if (!anyInStock || availableCount <= 0) {
    return pickText(loc, "غير متوفر حالياً", "Actuellement en rupture");
  }
  if (availableCount <= 5) {
    return pickText(loc, `كمية محدودة · متبقي ${availableCount} فقط`, `Stock limité · plus que ${availableCount}`);
  }
  return pickText(loc, "متوفر للطلب", "Disponible");
}

function renderAtelierArchSvg({ variant = "hero" } = {}) {
  if (variant === "hijabs") {
    return `<svg class="category-artwork-svg" viewBox="0 0 420 340" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="hijabBg" x1="0" y1="0" x2="420" y2="340" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#64283E"/>
          <stop offset="55%" stop-color="#4A1D2D"/>
          <stop offset="100%" stop-color="#382B29"/>
        </linearGradient>
        <linearGradient id="hijabSilk" x1="60" y1="30" x2="360" y2="310" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#E4D0AE" stop-opacity="0.55"/>
          <stop offset="50%" stop-color="#C5B2A7" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#B18B56" stop-opacity="0.55"/>
        </linearGradient>
      </defs>
      <rect width="420" height="340" fill="url(#hijabBg)"/>
      <path d="M-20 260 C80 120, 180 280, 290 140 C340 76, 390 95, 440 50 L440 340 L-20 340 Z" fill="url(#hijabSilk)"/>
      <path d="M-10 210 C110 95, 220 240, 430 105" stroke="#E4D0AE" stroke-opacity="0.65" stroke-width="1.3"/>
      <path d="M-10 245 C120 145, 235 280, 430 148" stroke="#B18B56" stroke-opacity="0.55" stroke-width="1"/>
      <path d="M120 300 V135 C120 75 162 42 210 34 C258 42 300 75 300 135 V300" stroke="#E4D0AE" stroke-opacity="0.48" stroke-width="1.2"/>
      <circle cx="210" cy="88" r="22" stroke="#E4D0AE" stroke-opacity="0.5" stroke-width="1"/>
      <path d="M210 73 L214 84 L225 88 L214 92 L210 103 L206 92 L195 88 L206 84 Z" fill="#E4D0AE" fill-opacity="0.7"/>
    </svg>`;
  }

  if (variant === "abayas") {
    return `<svg class="category-artwork-svg" viewBox="0 0 420 340" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="abayaBg" x1="0" y1="0" x2="420" y2="340" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#4A1D2D"/>
          <stop offset="52%" stop-color="#64283E"/>
          <stop offset="100%" stop-color="#382B29"/>
        </linearGradient>
        <linearGradient id="abayaArch" x1="210" y1="26" x2="210" y2="315" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#E4D0AE" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#B18B56" stop-opacity="0.06"/>
        </linearGradient>
      </defs>
      <rect width="420" height="340" fill="url(#abayaBg)"/>
      <path d="M105 320 V142 C105 72 154 34 210 24 C266 34 315 72 315 142 V320 Z" fill="url(#abayaArch)" stroke="#E4D0AE" stroke-opacity="0.6" stroke-width="1.4"/>
      <path d="M126 320 V148 C126 90 164 56 210 48 C256 56 294 90 294 148 V320" stroke="#B18B56" stroke-opacity="0.55" stroke-width="1"/>
      <path d="M210 72 C178 135, 162 218, 148 320" stroke="#E4D0AE" stroke-opacity="0.45" stroke-width="1.2"/>
      <path d="M210 72 C242 135, 258 218, 272 320" stroke="#E4D0AE" stroke-opacity="0.45" stroke-width="1.2"/>
      <path d="M210 72 V320" stroke="#E4D0AE" stroke-opacity="0.28" stroke-width="1"/>
      <path d="M210 58 L215 68 L225 73 L215 78 L210 88 L205 78 L195 73 L205 68 Z" fill="#E4D0AE" fill-opacity="0.8"/>
    </svg>`;
  }

  if (variant === "card") {
    return `<svg class="product-media-artwork" viewBox="0 0 360 480" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="cardBg" x1="0" y1="0" x2="360" y2="480" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#F4EEE7"/>
          <stop offset="55%" stop-color="#E8DAD0"/>
          <stop offset="100%" stop-color="#C5B2A7"/>
        </linearGradient>
        <linearGradient id="cardArch" x1="180" y1="54" x2="180" y2="430" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#64283E" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#64283E" stop-opacity="0.06"/>
        </linearGradient>
      </defs>
      <rect width="360" height="480" fill="url(#cardBg)"/>
      <path d="M68 432 V190 C68 112 118 68 180 54 C242 68 292 112 292 190 V432 Z" fill="url(#cardArch)" stroke="#B18B56" stroke-opacity="0.65" stroke-width="1.4"/>
      <path d="M88 432 V196 C88 128 128 88 180 76 C232 88 272 128 272 196 V432" stroke="#64283E" stroke-opacity="0.26" stroke-width="1"/>
      <path d="M180 120 L185 133 L198 138 L185 143 L180 156 L175 143 L162 138 L175 133 Z" fill="#B18B56" fill-opacity="0.72"/>
      <path d="M40 345 C120 278, 240 375, 320 302" stroke="#B18B56" stroke-opacity="0.55" stroke-width="1.2"/>
    </svg>`;
  }

  return `<svg class="hero-arch-svg" viewBox="0 0 420 560" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="heroWine" x1="0" y1="0" x2="420" y2="560" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#64283E"/>
        <stop offset="52%" stop-color="#4A1D2D"/>
        <stop offset="100%" stop-color="#382B29"/>
      </linearGradient>
      <radialGradient id="heroGlow" cx="50%" cy="28%" r="55%">
        <stop offset="0%" stop-color="#E4D0AE" stop-opacity="0.4"/>
        <stop offset="100%" stop-color="#64283E" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="silkWave" x1="40" y1="220" x2="380" y2="520" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#E4D0AE" stop-opacity="0.34"/>
        <stop offset="55%" stop-color="#C5B2A7" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="#B18B56" stop-opacity="0.38"/>
      </linearGradient>
    </defs>
    <rect width="420" height="560" fill="url(#heroWine)"/>
    <rect width="420" height="560" fill="url(#heroGlow)"/>
    <path d="M58 532 V214 C58 112 126 52 210 38 C294 52 362 112 362 214 V532" stroke="#E4D0AE" stroke-opacity="0.58" stroke-width="1.5"/>
    <path d="M82 532 V222 C82 134 140 80 210 68 C280 80 338 134 338 222 V532" stroke="#B18B56" stroke-opacity="0.46" stroke-width="1"/>
    <path d="M0 420 C95 310, 195 470, 310 335 C355 282, 392 290, 420 264 L420 560 L0 560 Z" fill="url(#silkWave)"/>
    <path d="M0 370 C115 268, 220 430, 420 296" stroke="#E4D0AE" stroke-opacity="0.6" stroke-width="1.3"/>
    <path d="M0 406 C125 314, 232 462, 420 336" stroke="#B18B56" stroke-opacity="0.45" stroke-width="1"/>
    <circle cx="210" cy="182" r="46" stroke="#E4D0AE" stroke-opacity="0.45" stroke-width="1.2"/>
    <circle cx="210" cy="182" r="32" stroke="#B18B56" stroke-opacity="0.45" stroke-width="1"/>
    <path d="M210 156 L217 175 L236 182 L217 189 L210 208 L203 189 L184 182 L203 175 Z" fill="#E4D0AE" fill-opacity="0.82"/>
  </svg>`;
}

function resolveVideo360Entry(product, video360Map = {}) {
  if (!product) return null;
  const map = video360Map && typeof video360Map === "object" ? video360Map : {};
  const idKey = product.id != null ? String(product.id) : "";
  const slugKey = product.slug ? String(product.slug).trim().toLowerCase() : "";
  const rawEntry = (idKey && map[idKey]) || (slugKey && map[slugKey]) || null;
  const video360Url =
    (rawEntry && typeof rawEntry === "object" && typeof rawEntry.video360Url === "string" && rawEntry.video360Url.trim()) ||
    (typeof rawEntry === "string" && rawEntry.trim()) ||
    (typeof product.video360Url === "string" && product.video360Url.trim()) ||
    "";
  if (!video360Url) return null;
  const posterUrl =
    (rawEntry && typeof rawEntry === "object" && typeof rawEntry.posterUrl === "string" && rawEntry.posterUrl.trim()) ||
    extractProductPrimaryImage(product) ||
    "";
  return { video360Url, posterUrl };
}

function renderVideo360Stage({ locale = "ar", video360Url = "", posterUrl = "", productName = "", stageId = "pdp" } = {}) {
  const loc = resolveLocale(locale);
  const sliderId = `v360-slider-${stageId}`;
  const dragHint = pickText(loc, "اسحبي يميناً ويساراً لتدوير العباية 360°", "Glissez horizontalement pour pivoter à 360°");
  return `<div class="v360-stage" data-video360-stage data-video360-src="${escapeHtml(video360Url)}" data-video360-poster="${escapeHtml(posterUrl)}">
    <div class="v360-stage-head">
      <span class="v360-stage-label">${ICONS.rotate360}<span>${escapeHtml(pickText(loc, "معاينة تفاعلية 360°", "Vue interactive 360°"))}</span></span>
      <span class="v360-deg-pill" data-video360-deg aria-live="polite">0°</span>
    </div>
    <div class="v360-viewport" data-video360-viewport aria-label="${escapeHtml(productName ? `${productName} 360°` : "360°")}">
      <video class="v360-video" data-video360-video${video360Url ? ` src="${escapeHtml(video360Url)}"` : ""}${posterUrl ? ` poster="${escapeHtml(posterUrl)}"` : ""} muted playsinline preload="metadata"></video>
      <div class="v360-drag-hint" data-video360-hint aria-hidden="true">${ICONS.rotate360}<span>${escapeHtml(dragHint)}</span></div>
    </div>
    <div class="v360-controls">
      <label class="sr-only" for="${escapeHtml(sliderId)}">${escapeHtml(pickText(loc, "تدوير 360 درجة", "Rotation 360 degrés"))}</label>
      <input id="${escapeHtml(sliderId)}" class="v360-slider" type="range" min="0" max="360" step="1" value="0" data-video360-slider>
      <div class="v360-angle-pills" role="group" aria-label="${escapeHtml(pickText(loc, "زوايا سريعة", "Angles rapides"))}">
        <button type="button" class="v360-angle-btn is-active" data-video360-angle="0">0°</button>
        <button type="button" class="v360-angle-btn" data-video360-angle="90">90°</button>
        <button type="button" class="v360-angle-btn" data-video360-angle="180">180°</button>
        <button type="button" class="v360-angle-btn" data-video360-angle="270">270°</button>
      </div>
    </div>
  </div>`;
}

function renderProductCard(product, locale, video360Map = {}) {
  const loc = resolveLocale(locale);
  const name = resolveProductName(product, loc);
  const price = resolveProductPrice(product, loc);
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const inStock =
    typeof product.inStock === "boolean"
      ? product.inStock
      : variants.length > 0
        ? variants.some((v) => v.isActive !== false && resolveVariantStock(v) > 0)
        : false;
  const stockLabel = inStock
    ? pickText(loc, "متوفر", "En stock")
    : pickText(loc, "نفد المخزون", "Rupture de stock");
  const primaryImage = extractProductPrimaryImage(product);

  const uniqueColors = [];
  const seenColors = new Set();
  for (const v of variants) {
    const cAr = v.colorNameAr || v.color_name_ar || "";
    const cFr = v.colorNameFr || v.color_name_fr || "";
    const cName = v.colorName || v.color_name || v.color || (loc === "fr" ? cFr || cAr : cAr || cFr);
    const cHex = v.colorHex || v.color_hex || v.attributes?.colorHex || v.attributes?.color_hex || null;
    const key = (v.colorCode || v.color_code || cName || cHex || "").toString().trim().toLowerCase();
    if (key && !seenColors.has(key)) {
      seenColors.add(key);
      const titleParts = [];
      if (loc === "fr") {
        if (cFr) titleParts.push(cFr);
        if (cAr && cAr !== cFr) titleParts.push(cAr);
      } else {
        if (cAr) titleParts.push(cAr);
        if (cFr && cFr !== cAr) titleParts.push(cFr);
      }
      const cTitle = titleParts.length ? titleParts.join(" / ") : (cName || "");
      uniqueColors.push({ name: cName || cTitle, title: cTitle, hex: cHex });
    }
  }

  const swatchesHtml = uniqueColors.length
    ? `<div class="card-swatches" aria-label="${escapeHtml(pickText(loc, "الألوان المتوفرة", "Couleurs disponibles"))}">${uniqueColors
        .slice(0, 6)
        .map(
          (c) =>
            `<span class="card-swatch-dot" title="${escapeHtml(c.title || c.name)}" style="background:${escapeHtml(sanitizeHexColor(c.hex))}"></span>`,
        )
        .join("")}</div>`
    : "";

  const mediaHtml = primaryImage
    ? `<img class="product-media-img" src="${escapeHtml(primaryImage)}" alt="${escapeHtml(name)}" width="600" height="800" loading="lazy" decoding="async">`
    : renderAtelierArchSvg({ variant: "card" });

  const slug = product.slug || product.id || "";
  const productId = product.id || slug;
  const productUrl = `/${loc}/products/${slug}`;
  const video360Entry = resolveVideo360Entry(product, video360Map);
  const quick360BtnHtml = video360Entry
    ? `<button type="button" class="card-360-btn" data-quick-360-btn data-video-360-url="${escapeHtml(video360Entry.video360Url)}" data-video-360-poster="${escapeHtml(video360Entry.posterUrl)}" data-product-title="${escapeHtml(name)}" data-product-url="${escapeHtml(productUrl)}" aria-label="${escapeHtml(pickText(loc, `معاينة 360° — ${name}`, `Aperçu 360° — ${name}`))}">360°</button>`
    : "";

  return `<article class="product-card" data-product-card data-product-id="${escapeHtml(String(productId))}" data-tilt-3d data-reveal>
    <div class="product-media">
      <div class="tilt-sheen" aria-hidden="true"></div>
      <a class="product-media-link" href="${escapeHtml(productUrl)}">
        ${mediaHtml}
        <span class="media-note ${inStock ? "in-stock" : "out-of-stock"}">${escapeHtml(stockLabel)}</span>
      </a>
      ${quick360BtnHtml}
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
 * Rich Bilingual Editorial Content for Info / Policy Pages
 * (/story, /faq, /contact, /legal, /policies/terms|privacy|delivery|returns)
 */
export function renderInfoPage({ locale = "ar", slug = "story", cmsPage = null } = {}) {
  const loc = resolveLocale(locale);
  const t = getDictionary(loc);
  const normalizedSlug = String(slug || "story")
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .toLowerCase();

  const publishedBody =
    cmsPage && typeof cmsPage === "object"
      ? cmsPage.bodyHtml || cmsPage.body || cmsPage.content || ""
      : "";
  const publishedTitle =
    cmsPage && typeof cmsPage === "object"
      ? cmsPage.title || cmsPage.heading || ""
      : "";

  if (publishedBody && String(publishedBody).trim()) {
    return `<section class="editorial-page" data-info-page="${escapeHtml(normalizedSlug)}">
      <div class="container">
        <div class="editorial-hero" data-reveal>
          <span class="eyebrow">${escapeHtml(t.brand.nameLatin)}</span>
          <h1>${escapeHtml(publishedTitle || normalizedSlug)}</h1>
        </div>
        <div class="editorial-card" data-reveal>
          <p>${escapeHtml(String(publishedBody))}</p>
        </div>
      </div>
    </section>`;
  }

  if (normalizedSlug === "faq") {
    const faqs = loc === "ar"
      ? [
          {
            q: "هل أحتاج إلى إنشاء حساب لتقديم طلب؟",
            a: "لا على الإطلاق. يمكنك اختيار القطعة والمقاس وإتمام طلبك مباشرة خلال دقيقة واحدة دون إنشاء حساب، مع الدفع نقداً عند الاستلام.",
          },
          {
            q: "هل تتوفر خدمة التوصيل إلى جميع ولايات الجزائر؟",
            a: "نعم، نوفر التوصيل إلى 69 ولاية جزائرية سواء إلى باب المنزل أو عبر مكاتب الاستلام (Stop Desk)، وتُحسب تسعيرة التوصيل بدقة في صفحة إتمام الطلب بمجرد اختيار الولاية والبلدية.",
          },
          {
            q: "كيف أختار مقاس العباية المناسب لي (40–52)؟",
            a: "تعتمد ورشة عفاف الأصلي المقاسات الرقمية من 40 إلى 52. يمكنك الضغط على زر «دليل المقاسات» في صفحة أي عباية للاطلاع على جدول القياسات التفصيلي، كما يتصل بك فريقنا لتأكيد المقاس قبل الشحن.",
          },
          {
            q: "كيف يتم تأكيد الطلب ومتى يتم الشحن؟",
            a: "بعد تسجيل طلبك، يتواصل معك فريق الورشة هاتفياً لتأكيد المقاس والعنوان وطريقة التوصيل قبل تجهيز الطرد وشحنه مباشرة.",
          },
          {
            q: "ما هي سياسة الاستبدال والاسترجاع؟",
            a: "يمكنك معاينة القطعة عند الاستلام، وفي حال الرغبة في استبدال المقاس أو وجود ملاحظة في القطعة يمكنك التواصل معنا خلال 48 ساعة من الاستلام بشرط بقاء القطعة بحالتها الأصلية وغير ملبوسة مع البطاقة.",
          },
          {
            q: "كيف أتتبع حالة طلبي بعد الشحن؟",
            a: "بمجرد تأكيد طلبك تحصلين على مرجع عام (مثال: AFAF-...) يمكنك إدخاله في صفحة تتبع الطلب للاطلاع على جميع مراحل الشحن والتوصيل.",
          },
        ]
      : [
          {
            q: "Dois-je créer un compte pour commander ?",
            a: "Non. Vous pouvez sélectionner votre pièce et valider votre commande directement en quelques instants sans créer de compte, avec paiement en espèces à la livraison (COD).",
          },
          {
            q: "Livrez-vous vers toutes les wilayas d'Algérie ?",
            a: "Oui, nous assurons la livraison vers les 69 wilayas d'Algérie, à domicile ou en point relais Stop Desk. Le tarif exact en DZD s'affiche au passage de commande selon votre wilaya et commune.",
          },
          {
            q: "Comment choisir ma taille d'abaya (40–52) ?",
            a: "L'atelier AFAF EL ASLI confectionne ses abayas en tailles numériques de 40 à 52. Cliquez sur « Guide des tailles » sur chaque fiche produit pour consulter les mensurations détaillées.",
          },
          {
            q: "Comment se déroule la confirmation avant expédition ?",
            a: "Après validation de votre commande, notre équipe vous appelle pour confirmer la taille, l'adresse et le mode de livraison avant la préparation et l'expédition de votre colis.",
          },
          {
            q: "Quelle est votre politique d'échange ?",
            a: "Vous pouvez vérifier votre pièce à la réception. Pour un échange de taille ou toute remarque, contactez-nous sous 48h après livraison ; la pièce doit être non portée, dans son état d'origine avec étiquette.",
          },
          {
            q: "Comment suivre l'acheminement de ma commande ?",
            a: "Utilisez votre référence publique de commande (ex. AFAF-...) sur la page Suivi de commande pour consulter les étapes d'expédition en temps réel.",
          },
        ];

    return `<section class="editorial-page" data-info-page="faq">
      <div class="container">
        <div class="editorial-hero" data-reveal>
          <span class="eyebrow">${escapeHtml(pickText(loc, "الأسئلة الشائعة · عفاف الأصلي", "QUESTIONS FRÉQUENTES · AFAF EL ASLI"))}</span>
          <h1>${escapeHtml(t.footer.faq)}</h1>
          <p>${escapeHtml(
            pickText(
              loc,
              "إجابات واضحة حول الطلب المباشر، المقاسات الرقمية للورشة، التوصيل إلى 69 ولاية، والدفع عند الاستلام.",
              "Toutes les réponses sur la commande directe sans compte, nos tailles atelier 40–52, la livraison 69 wilayas et le paiement à la livraison.",
            ),
          )}</p>
        </div>
        <div class="faq-list" data-reveal>
          ${faqs
            .map(
              (item, idx) => `<details class="faq-item"${idx === 0 ? " open" : ""}>
                <summary>${escapeHtml(item.q)}</summary>
                <div class="faq-answer">${escapeHtml(item.a)}</div>
              </details>`,
            )
            .join("")}
        </div>
        <div class="editorial-cta-bar">
          <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>
          <a class="button button-outline" href="/${loc}/track">${escapeHtml(t.tracking.title)}</a>
          <a class="button button-soft" href="/${loc}/contact">${escapeHtml(t.nav.contact)}</a>
        </div>
      </div>
    </section>`;
  }

  if (normalizedSlug === "story") {
    return `<section class="editorial-page" data-info-page="story">
      <div class="container">
        <div class="editorial-hero editorial-hero--split" data-reveal>
          <div class="editorial-hero-copy">
            <span class="eyebrow">${escapeHtml(pickText(loc, "قصة الدار · الجزائر", "HISTOIRE DE LA MAISON · ALGÉRIE"))}</span>
            <h1>${escapeHtml(pickText(loc, "ورشة عفاف الأصلي للأزياء المحتشمة", "L'Atelier AFAF EL ASLI"))}</h1>
            <p>${escapeHtml(
              pickText(
                loc,
                "وُلدت عفاف الأصلي من شغف بالخياطة الجزائرية الراقية التي تجمع بين الاحتشام الأصيل والقصّات العصرية المتقنة، لتمنح كل امرأة إطلالة هادئة وواثقة في تفاصيلها اليومية والمناسبات.",
                "Née en Algérie, la maison AFAF EL ASLI cultive une mode modeste intemporelle où l'exigence de la coupe, la noblesse du tombé et la sobriété contemporaine se rencontrent.",
              ),
            )}</p>
            <div class="editorial-cta-bar">
              <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>
              <a class="button button-outline" href="/${loc}/hijabs">${escapeHtml(t.hero.ctaHijabs)}</a>
            </div>
          </div>
          <div class="editorial-hero-media" data-tilt-3d>
            <div class="tilt-sheen" aria-hidden="true"></div>
            <img src="${EDITORIAL_HERO_IMAGE}" alt="${escapeHtml(pickText(loc, "ورشة عفاف الأصلي — عباية خمري مطرزة بالذهبي", "Atelier AFAF EL ASLI — Abaya bordeaux brodée or"))}" width="960" height="1200" loading="eager" fetchpriority="high" decoding="async">
          </div>
        </div>
        <div class="editorial-grid">
          <article class="editorial-card editorial-card--media" data-reveal>
            <div class="editorial-card-thumb">
              <img src="${EDITORIAL_ABAYAS_IMAGE}" alt="${escapeHtml(t.nav.abayas)}" width="800" height="560" loading="lazy" decoding="async">
            </div>
            <h2>${escapeHtml(pickText(loc, "حرفية الورشة ودقة المقاسات", "Savoir-faire d'atelier & précision 40–52"))}</h2>
            <p>${escapeHtml(
              pickText(
                loc,
                "تُفصّل كل عباية وفق مقاسات رقمية مدروسة (40 إلى 52) تضمن انسيابية مريحة وحضوراً أنيقاً دون تكلّف، مع عناية فائقة بالتشطيب الداخلي والخارجي.",
                "Chaque abaya est patronnée en tailles numériques (40 à 52) pour garantir une aisance fluide et un tombé impeccable, avec des finitions intérieures soignées.",
              ),
            )}</p>
          </article>
          <article class="editorial-card editorial-card--media" data-reveal>
            <div class="editorial-card-thumb">
              <img src="${EDITORIAL_HIJABS_IMAGE}" alt="${escapeHtml(t.nav.hijabs)}" width="800" height="560" loading="lazy" decoding="async">
            </div>
            <h2>${escapeHtml(pickText(loc, "أقمشة مختارة وتناغم لوني", "Étoffes choisies & harmonie chromatique"))}</h2>
            <p>${escapeHtml(
              pickText(
                loc,
                "نختار خامات تنفسية ناعمة — من حرير المدينة والكريب الراقي إلى الشيفون والجيرسي — ضمن لوحة ألوان هادئة تتكامل فيها العبايات مع الحجابات بسلاسة.",
                "Nous sélectionnons des étoffes respirantes et fluides — soie de Médine, crêpe, mousseline et jersey — dans une palette coordonnée où abayas et hijabs s'accordent naturellement.",
              ),
            )}</p>
          </article>
        </div>
      </div>
    </section>`;
  }

  if (normalizedSlug === "contact") {
    return `<section class="editorial-page" data-info-page="contact">
      <div class="container">
        <div class="editorial-hero" data-reveal>
          <span class="eyebrow">${escapeHtml(pickText(loc, "خدمة العميلات · 69 ولاية", "SERVICE CLIENT · 69 WILAYAS"))}</span>
          <h1>${escapeHtml(t.nav.contact)}</h1>
          <p>${escapeHtml(
            pickText(
              loc,
              "فريق ورشة عفاف الأصلي في خدمتك للإجابة عن استفسارات المقاسات، اختيار الألوان، ومتابعة طلبات التوصيل عبر كافة ولايات الجزائر.",
              "L'équipe AFAF EL ASLI vous accompagne pour vos questions de tailles, d'associations couleurs et le suivi de vos commandes partout en Algérie.",
            ),
          )}</p>
        </div>
        <div class="editorial-grid">
          <article class="editorial-card" data-reveal>
            <h2>${escapeHtml(pickText(loc, "ساعات العمل والتأكيد الهاتفي", "Horaires & confirmation téléphonique"))}</h2>
            <ul>
              <li>${escapeHtml(pickText(loc, "السبت إلى الخميس: 09:00 – 18:00 (بتوقيت الجزائر)", "Samedi au jeudi : 09h00 – 18h00 (heure d'Alger)"))}</li>
              <li>${escapeHtml(pickText(loc, "تأكيد هاتفي مباشر لكل طلب قبل الشحن", "Confirmation téléphonique directe avant chaque expédition"))}</li>
              <li>${escapeHtml(pickText(loc, "التوصيل إلى المنزل أو مكتب Stop Desk في 69 ولاية", "Livraison à domicile ou Stop Desk vers les 69 wilayas"))}</li>
            </ul>
          </article>
          <article class="editorial-card" data-reveal>
            <h2>${escapeHtml(pickText(loc, "روابط سريعة", "Accès rapides"))}</h2>
            <p>${escapeHtml(
              pickText(
                loc,
                "هل قمتِ بتقديم طلب بالفعل؟ يمكنك متابعة شحنتك مباشرة عبر المرجع العام للطلب.",
                "Vous avez déjà passé commande ? Suivez votre colis directement avec votre référence publique.",
              ),
            )}</p>
            <div class="editorial-cta-bar">
              <a class="button button-primary" href="/${loc}/track">${escapeHtml(t.tracking.title)}</a>
              <a class="button button-outline" href="/${loc}/faq">${escapeHtml(t.footer.faq)}</a>
            </div>
          </article>
        </div>
      </div>
    </section>`;
  }

  const policyMap = {
    "policies/delivery": {
      eyebrow: pickText(loc, "التوصيل والشحن · 69 ولاية", "LIVRAISON · 69 WILAYAS"),
      title: t.footer.delivery,
      lead: pickText(
        loc,
        "توصيل موثوق إلى جميع ولايات الجزائر مع الدفع نقداً عند الاستلام (COD) وتأكيد هاتفي مسبق.",
        "Expédition fiable vers les 69 wilayas d'Algérie avec paiement en espèces à la livraison (COD) et confirmation téléphonique.",
      ),
      cards: [
        {
          h: pickText(loc, "خيارات التوصيل", "Modes de livraison"),
          items: [
            pickText(loc, "توصيل إلى باب المنزل في 69 ولاية.", "Livraison à domicile dans les 69 wilayas."),
            pickText(loc, "استلام من مكتب الناقل (Stop Desk) بتسعيرة مخفّضة.", "Retrait en bureau Stop Desk à tarif préférentiel."),
            pickText(loc, "تُعرض التسعيرة النهائية بالدينار الجزائري (DZD) بوضوح قبل تأكيد الطلب.", "Tarif exact en DZD affiché clairement avant validation."),
          ],
        },
        {
          h: pickText(loc, "الآجال والتأكيد", "Délais & confirmation"),
          items: [
            pickText(loc, "تأكيد هاتفي من فريق الورشة قبل الشحن.", "Appel de confirmation de l'atelier avant expédition."),
            pickText(loc, "متوسط التوصيل من 24 إلى 72 ساعة حسب الولاية.", "Délai indicatif de 24h à 72h selon la wilaya."),
            pickText(loc, "تتبع فوري لحالة الشحنة عبر صفحة تتبع الطلب.", "Suivi transparent depuis la page Suivi de commande."),
          ],
        },
      ],
    },
    "policies/returns": {
      eyebrow: pickText(loc, "الاستبدال والاسترجاع", "ÉCHANGES & RETOURS"),
      title: t.footer.returns,
      lead: pickText(
        loc,
        "نحرص على رضاك التام عن كل قطعة تصلك من ورشة عفاف الأصلي.",
        "Votre satisfaction sur chaque pièce confectionnée par AFAF EL ASLI est notre priorité.",
      ),
      cards: [
        {
          h: pickText(loc, "شروط الاستبدال", "Conditions d'échange"),
          items: [
            pickText(loc, "طلب الاستبدال خلال 48 ساعة من استلام الطرد.", "Demande d'échange dans les 48 heures suivant la réception."),
            pickText(loc, "يجب أن تكون القطعة غير ملبوسة، نظيفة، وببطاقتها وتغليفها الأصلي.", "La pièce doit être non portée, intacte, avec étiquette et emballage d'origine."),
            pickText(loc, "استبدال فوري مجاني في حال وجود خطأ في المقاس أو عيب تصنيع.", "Échange pris en charge en cas d'erreur de préparation ou défaut avéré."),
          ],
        },
        {
          h: pickText(loc, "المعاينة عند الاستلام", "Vérification à la réception"),
          items: [
            pickText(loc, "التحقق من سلامة الطرد ومطابقة القطعة عند التسليم.", "Vérifiez l'intégrité du colis et la conformité de votre commande à la livraison."),
            pickText(loc, "للتنسيق السريع، يرجى الاحتفاظ بالمرجع العام للطلب.", "Conservez votre référence publique de commande pour un traitement rapide."),
          ],
        },
      ],
    },
    "policies/privacy": {
      eyebrow: pickText(loc, "الخصوصية وحماية البيانات", "CONFIDENTIALITÉ & DONNÉES"),
      title: t.footer.privacy,
      lead: pickText(
        loc,
        "نجمع فقط البيانات الضرورية لتجهيز طلبك وتوصيله بأمان دون أي استخدام تجاري خارجي.",
        "Nous collectons uniquement les données nécessaires à la préparation et à la livraison sécurisée de votre commande.",
      ),
      cards: [
        {
          h: pickText(loc, "البيانات المستخدمة للطلب", "Données utilisées pour la livraison"),
          items: [
            pickText(loc, "الاسم الكامل، رقم الهاتف، والولاية/البلدية لتأكيد الطلب وتوصيله فقط.", "Nom complet, numéro de téléphone et adresse utilisés uniquement pour confirmer et livrer votre commande."),
            pickText(loc, "لا نطلب بطاقات بنكية — الدفع يتم نقداً عند الاستلام.", "Aucune donnée bancaire collectée — paiement exclusivement à la livraison."),
          ],
        },
        {
          h: pickText(loc, "حماية الخصوصية في التتبع", "Confidentialité du suivi public"),
          items: [
            pickText(loc, "صفحة التتبع العام تعرض حالة الشحنة والولاية فقط ولا تكشف أبداً الاسم أو الهاتف أو العنوان التفصيلي.", "La page de suivi public affiche uniquement le statut et la wilaya, sans jamais exposer nom, téléphone ni adresse détaillée."),
          ],
        },
      ],
    },
    "policies/terms": {
      eyebrow: pickText(loc, "شروط البيع · DZD · COD", "CONDITIONS GÉNÉRALES DE VENTE"),
      title: t.footer.cgv,
      lead: pickText(
        loc,
        "شروط واضحة وشفافة للطلب والدفع عند الاستلام داخل الجزائر.",
        "Conditions claires et transparentes pour vos commandes en Algérie avec paiement à la livraison.",
      ),
      cards: [
        {
          h: pickText(loc, "الأسعار وتأكيد الطلب", "Tarifs & validation"),
          items: [
            pickText(loc, "جميع الأسعار معروضة بالدينار الجزائري (DZD).", "Tous les prix sont exprimés en Dinars Algériens (DZD)."),
            pickText(loc, "يُعتمد الطلب بعد التأكيد الهاتفي وتوفر المخزون الفعلي في الورشة.", "La commande est validée après confirmation téléphonique et vérification du stock atelier."),
          ],
        },
        {
          h: pickText(loc, "الدفع والتسليم", "Paiement & remise"),
          items: [
            pickText(loc, "الدفع نقداً عند الاستلام (COD) لمندوب التوصيل أو في مكتب Stop Desk.", "Paiement en espèces à la livraison (COD) au livreur ou au bureau Stop Desk."),
            pickText(loc, "لا يتم حجز المخزون بمجرد الإضافة إلى السلة قبل تأكيد الطلب.", "L'ajout au panier ne réserve pas le stock avant confirmation finale."),
          ],
        },
      ],
    },
    legal: {
      eyebrow: pickText(loc, "البيانات القانونية", "MENTIONS LÉGALES"),
      title: t.footer.legalNotice,
      lead: pickText(
        loc,
        "منصة التجارة الإلكترونية الرسمية لدار عفاف الأصلي للأزياء المحتشمة بالجزائر.",
        "Plateforme e-commerce officielle de la maison algérienne de mode modeste AFAF EL ASLI.",
      ),
      cards: [
        {
          h: pickText(loc, "الهوية والملكية الفكرية", "Éditeur & propriété intellectuelle"),
          items: [
            pickText(loc, "العلامة التجارية: AFAF EL ASLI (عفاف الأصلي) — الجزائر.", "Marque : AFAF EL ASLI (عفاف الأصلي) — Algérie."),
            pickText(loc, "جميع التصاميم والشعارات والصور محمية بحقوق الملكية الفكرية الخاصة بالدار.", "Les modèles, logos, visuels et contenus sont protégés au titre de la propriété intellectuelle."),
          ],
        },
        {
          h: pickText(loc, "الشفافية وحقوق المستهلك", "Transparence & droits client"),
          items: [
            pickText(loc, "أسعار واضحة بالدينار الجزائري وتوصيل موثق إلى 69 ولاية.", "Tarification transparente en DZD et livraison suivie vers 69 wilayas."),
            pickText(loc, "التزام كامل بسياسات التسليم والاستبدال وحماية الخصوصية.", "Respect strict des politiques de livraison, d'échange et de confidentialité."),
          ],
        },
      ],
    },
  };

  const doc = policyMap[normalizedSlug] || policyMap.legal;
  return `<section class="editorial-page" data-info-page="${escapeHtml(normalizedSlug)}">
    <div class="container">
      <div class="editorial-hero" data-reveal>
        <span class="eyebrow">${escapeHtml(doc.eyebrow)}</span>
        <h1>${escapeHtml(doc.title)}</h1>
        <p>${escapeHtml(doc.lead)}</p>
      </div>
      <div class="editorial-grid">
        ${doc.cards
          .map(
            (card) => `<article class="editorial-card" data-reveal>
              <h2>${escapeHtml(card.h)}</h2>
              <ul>${card.items.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
            </article>`,
          )
          .join("")}
      </div>
      <div class="editorial-cta-bar">
        <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>
        <a class="button button-outline" href="/${loc}/track">${escapeHtml(t.tracking.title)}</a>
      </div>
    </div>
  </section>`;
}

export const renderCmsPage = renderInfoPage;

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
  cartCount = 0,
  copyOverrides = {},
  whatsappProductTitle = "",
  bodyHtml = "",
} = {}) {
  const loc = resolveLocale(locale);
  const dir = getDirection(loc);
  const t = getDictionary(loc);
  const otherLocale = loc === "ar" ? "fr" : "ar";
  const safeCartCount = Number.isFinite(Number(cartCount)) && Number(cartCount) > 0 ? Math.floor(Number(cartCount)) : 0;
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

  // Upgrade raw CMS pending placeholder into polished bilingual editorial content automatically
  let finalBodyHtml = bodyHtml || "";
  if (typeof finalBodyHtml === "string" && finalBodyHtml.includes("CMS · PENDING LEGAL / OWNER APPROVAL")) {
    const headingMatch = finalBodyHtml.match(/<h2[^>]*class="afa-heading"[^>]*>([^<]+)<\/h2>/i);
    const detectedSlug = (headingMatch && headingMatch[1] ? headingMatch[1].trim() : activeNav || "story");
    finalBodyHtml = renderInfoPage({ locale: loc, slug: detectedSlug });
  }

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

  const safeCopy = copyOverrides && typeof copyOverrides === "object" ? copyOverrides : {};
  const footerTagline =
    (loc === "fr" ? safeCopy.footerTaglineFr : safeCopy.footerTaglineAr) ||
    pickText(
      loc,
      "دار جزائرية للأزياء المحتشمة الراقية — عبايات وحجابات مفصّلة بعناية مع توصيل إلى 69 ولاية والدفع نقداً عند الاستلام.",
      "Maison algérienne de mode modeste — abayas et hijabs confectionnés en atelier avec livraison vers 69 wilayas et paiement à la livraison.",
    );

  const { ga4MeasurementId, metaPixelId } = getAnalyticsConfig();
  const analyticsMetaTags = [
    ga4MeasurementId ? `<meta name="afaf-ga4-id" content="${escapeHtml(ga4MeasurementId)}">` : "",
    metaPixelId ? `<meta name="afaf-meta-pixel-id" content="${escapeHtml(metaPixelId)}">` : "",
  ]
    .filter(Boolean)
    .join("\n  ");

  return `<!doctype html><html lang="${loc}" dir="${dir}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="csrf-token" content="${escapeHtml(csrfToken || "")}">
  ${analyticsMetaTags}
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
  <script src="/assets/theme-init.js?v=12"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400&family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=Inter:wght@400;500;600;700&display=swap">
  <link rel="stylesheet" href="/assets/design-tokens.css?v=10">
  <link rel="stylesheet" href="/assets/rtl.css?v=10">
  <link rel="stylesheet" href="/assets/components.css?v=10">
  <link rel="stylesheet" href="/assets/vendor/lenis.css">
  <link rel="stylesheet" href="/assets/vendor/photoswipe.css">
  <link rel="stylesheet" href="/assets/atelier-wine-v2.css?v=12">
  <script src="/assets/vendor/lenis.min.js" defer></script>
  <script src="/assets/vendor/embla-carousel.umd.js" defer></script>
  <script src="/assets/atelier-client.js?v=12" defer></script>
  ${activeNav === "home" ? `<script src="/assets/boutique-client.js?v=2" defer></script>` : ""}
</head>
<body class="atelier-body" data-locale="${loc}" data-dir="${dir}">
  <div class="scroll-progress-bar" data-scroll-progress aria-hidden="true"></div>
  <a class="skip-link" href="#main-content">${escapeHtml(pickText(loc, "انتقلي إلى المحتوى الرئيسي", "Aller au contenu principal"))}</a>
  <header class="site-header" data-site-header>
    <div class="container header-inner">
      <div class="header-brand-group">
        <button type="button" class="icon-action mobile-menu-btn" data-mobile-menu-toggle aria-expanded="false" aria-controls="primary-nav-drawer" aria-label="${escapeHtml(pickText(loc, "فتح القائمة", "Ouvrir le menu"))}">${ICONS.menu}</button>
        <a class="brand-lockup" href="/${loc}" aria-label="${escapeHtml(t.brand.nameLatin)} — ${escapeHtml(t.brand.nameAr)}">
          <picture class="brand-monogram-pic"><source srcset="${WEB_LOGO_WEBP_PATH}" type="image/webp"><img class="brand-mark" src="${MONOGRAM_PNG_PATH}" alt="AF" width="56" height="38" fetchpriority="high" decoding="async"></picture><span class="brand-wordmark-side"><span class="brand-name-primary">${escapeHtml(pickText(loc, "عفاف الأصلي", "AFAF EL ASLI"))}</span><span class="brand-name-secondary">${escapeHtml(pickText(loc, "AFAF EL ASLI", "عفاف الأصلي"))}</span></span>
        </a>
      </div>

      <nav id="primary-nav-drawer" class="primary-nav" aria-label="${escapeHtml(pickText(loc, "التنقل الرئيسي", "Navigation principale"))}">
        <a href="/${loc}"${activeNav === "home" ? ' aria-current="page"' : ""}>${escapeHtml(t.nav.home)}</a>
        <a href="/${loc}/abayas"${activeNav === "abayas" ? ' aria-current="page"' : ""}>${escapeHtml(t.nav.abayas)}</a>
        <a href="/${loc}/hijabs"${activeNav === "hijabs" ? ' aria-current="page"' : ""}>${escapeHtml(t.nav.hijabs)}</a>
        <a href="/${loc}/story"${activeNav === "story" ? ' aria-current="page"' : ""}>${escapeHtml(t.nav.story)}</a>
        <div class="mobile-nav-extra">
          <a href="/${loc}/wishlist"${activeNav === "wishlist" ? ' aria-current="page"' : ""}>${escapeHtml(t.nav.wishlist)}</a>
          <a href="/${loc}/track"${activeNav === "tracking" || activeNav === "track" ? ' aria-current="page"' : ""}>${escapeHtml(t.tracking.title)}</a>
          <a href="/${loc}/faq"${activeNav === "faq" ? ' aria-current="page"' : ""}>${escapeHtml(t.footer.faq)}</a>
        </div>
      </nav>

      <form class="header-search" method="GET" action="/${loc}/search" role="search" data-search-form>
        <label class="sr-only" for="header-search-input">${escapeHtml(t.nav.search)}</label>
        <input id="header-search-input" class="header-search-input" type="search" name="q" autocomplete="off" placeholder="${escapeHtml(searchPlaceholder)}" data-search-input>
        <button type="submit" class="header-search-submit" aria-label="${escapeHtml(t.nav.search)}">${ICONS.search}</button>
        <div class="search-suggestions" data-search-suggestions hidden></div>
      </form>

      <div class="header-actions">
        <button type="button" class="icon-action theme-toggle-btn" data-theme-toggle aria-label="${escapeHtml(pickText(loc, "تبديل الوضع الداكن والفاتح", "Basculer le mode sombre / clair"))}" title="${escapeHtml(pickText(loc, "الوضع الداكن / الفاتح", "Mode sombre / clair"))}">
          <svg class="theme-icon-moon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
          <svg class="theme-icon-sun" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
        </button>
        <a class="icon-action header-wishlist-action" href="/${loc}/wishlist"${activeNav === "wishlist" ? ' aria-current="page"' : ""} aria-label="${escapeHtml(t.nav.wishlist)}" title="${escapeHtml(t.nav.wishlist)}">
          ${ICONS.heart}
        </a>
        <a class="icon-action cart-action" href="/${loc}/cart"${activeNav === "cart" ? ' aria-current="page"' : ""} aria-label="${escapeHtml(t.nav.cart)}" title="${escapeHtml(t.nav.cart)}">
          ${ICONS.bag}
          <span class="cart-badge" data-cart-badge>${safeCartCount}</span>
        </a>
        <a class="button button-soft locale-switch" href="/${otherLocale}" hreflang="${otherLocale}" aria-label="${escapeHtml(pickText(loc, "التبديل إلى الفرنسية", "Passer en arabe"))}">
          ${ICONS.globe}
          <span>${escapeHtml(t.nav.switchLocale)}</span>
        </a>
      </div>
    </div>
  </header>

  <main id="main-content" class="site-main">${finalBodyHtml}</main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand-col">
          <div class="footer-logo-row">
            <a class="footer-brand-link" href="/${loc}" aria-label="${escapeHtml(t.brand.nameLatin)} — ${escapeHtml(t.brand.nameAr)}">
              <span class="footer-brand-lockup"><picture class="brand-monogram-pic"><source srcset="${WEB_LOGO_WEBP_PATH}" type="image/webp"><img class="footer-brand-mark" src="${MONOGRAM_PNG_PATH}" alt="AF" width="56" height="38" loading="lazy" decoding="async"></picture><span class="brand-wordmark-side brand-wordmark-side--footer"><span class="brand-name-primary">${escapeHtml(pickText(loc, "عفاف الأصلي", "AFAF EL ASLI"))}</span><span class="brand-name-secondary">${escapeHtml(pickText(loc, "AFAF EL ASLI", "عفاف الأصلي"))}</span></span></span>
            </a>
          </div>
          <p>${escapeHtml(footerTagline)}</p>
        </div>
        <div>
          <div class="footer-title">${escapeHtml(t.footer.collections)}</div>
          <a href="/${loc}/boutique">${escapeHtml(pickText(loc, "بوتيك الورشة التفاعلي", "Showroom interactif"))}</a>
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
          <a href="/${loc}/track">${escapeHtml(t.tracking.title)}</a>
        </div>
      </div>
      <div class="footer-bottom">
        <span>&copy; ${new Date().getUTCFullYear()} ${escapeHtml(t.brand.nameLatin)}</span>
        <span>AR (RTL) · FR (LTR) · DZD</span>
      </div>
    </div>
  </footer>
  <div class="quick-360-modal" data-quick-360-modal role="dialog" aria-modal="true" aria-labelledby="quick-360-modal-title" hidden>
    <div class="quick-360-backdrop" data-quick-360-close></div>
    <div class="quick-360-dialog">
      <div class="quick-360-head">
        <div class="quick-360-title-wrap">
          <span class="quick-360-eyebrow">${escapeHtml(pickText(loc, "معاينة سريعة 360°", "APERÇU RAPIDE 360°"))}</span>
          <h2 id="quick-360-modal-title" class="quick-360-title" data-quick-360-title></h2>
        </div>
        <button type="button" class="quick-360-close" data-quick-360-close aria-label="${escapeHtml(pickText(loc, "إغلاق المعاينة", "Fermer l'aperçu"))}">&times;</button>
      </div>
      <div class="quick-360-body">
        ${renderVideo360Stage({ locale: loc, stageId: "quick-modal" })}
      </div>
      <div class="quick-360-footer">
        <a class="button button-primary quick-360-cta" data-quick-360-cta href="#">${escapeHtml(pickText(loc, "عرض التفاصيل والطلب", "Voir & Commander"))}</a>
      </div>
    </div>
  </div>
  <div class="toast-region" data-toast-region aria-live="polite" aria-atomic="true"></div>
</body>
</html>`;
}

/**
 * 2. Homepage
 */
export function renderHomepage({ locale = "ar", products = [], featuredCategories = [], copyOverrides = {}, railItems = [], roomImage = "", video360Map = {} } = {}) {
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
      coverImage: EDITORIAL_ABAYAS_IMAGE,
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
      coverImage: EDITORIAL_HIJABS_IMAGE,
    },
  ];

  const categoriesToRender =
    Array.isArray(featuredCategories) && featuredCategories.length > 0
      ? featuredCategories.map((cat) => {
          const slug = cat.slug || "abayas";
          const editorialCover = slug === "hijabs" ? EDITORIAL_HIJABS_IMAGE : EDITORIAL_ABAYAS_IMAGE;
          return {
            slug,
            title:
              cat.title ||
              cat.name ||
              cat.translations?.[loc]?.name ||
              (slug === "hijabs" ? t.nav.hijabs : t.nav.abayas),
            eyebrow: cat.eyebrow || (slug === "hijabs" ? "HIJABS" : "ABAYAS"),
            description: cat.description || cat.translations?.[loc]?.description || "",
            cta: cat.cta || pickText(loc, "استكشفي المجموعة", "Explorer la collection"),
            coverImage: cat.imageUrl || cat.coverImage || editorialCover,
          };
        })
      : defaultCategories;

  const categoriesHtml = categoriesToRender
    .map(
      (cat, idx) => `<article class="category-tile" data-tilt-3d data-reveal data-reveal-delay="${idx * 100}">
        <div class="tilt-sheen" aria-hidden="true"></div>
        <div class="category-copy">
          <span class="eyebrow">${escapeHtml(cat.eyebrow)}</span>
          <h3>${escapeHtml(cat.title)}</h3>
          ${cat.description ? `<p class="muted">${escapeHtml(cat.description)}</p>` : ""}
          <a class="button button-outline" href="/${loc}/${escapeHtml(cat.slug)}">${escapeHtml(cat.cta)}</a>
        </div>
        <div class="category-visual" aria-hidden="true">
          ${
            cat.coverImage
              ? `<img class="category-cover-img" src="${escapeHtml(cat.coverImage)}" alt="${escapeHtml(cat.title)}" width="520" height="640" loading="lazy" decoding="async"><div class="category-visual-vignette"></div>`
              : renderAtelierArchSvg({ variant: cat.slug === "hijabs" ? "hijabs" : "abayas" })
          }
        </div>
      </article>`,
    )
    .join("");

  const featuredHtml = safeProducts.length
    ? `<div class="product-grid">${safeProducts.map((p) => renderProductCard(p, loc, video360Map)).join("")}</div>`
    : `<div class="surface-card empty-catalog-card" data-empty-catalog data-reveal>
        <div class="empty-catalog-icon">${ICONS.sparkles}</div>
        <h3>${escapeHtml(pickText(loc, "تشكيلة الورشة قيد التجهيز", "Collection atelier en préparation"))}</h3>
        <p class="muted">${escapeHtml(t.notices.noCatalogYet)}</p>
        <div class="empty-actions">
          <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>
          <a class="button button-outline" href="/${loc}/hijabs">${escapeHtml(t.hero.ctaHijabs)}</a>
        </div>
      </div>`;

  const heroArchInnerHtml = `<img class="hero-arch-img" src="${EDITORIAL_HERO_IMAGE}" alt="${escapeHtml(
    pickText(loc, "عفاف الأصلي — عباية حرير خمري مطرزة بالذهبي في فناء جزائري", "AFAF EL ASLI — Abaya en soie bordeaux brodée or dans un patio algérien"),
  )}" width="960" height="1200" loading="eager" fetchpriority="high" decoding="async">`;

  const heroCaptionHtml = `<div class="visual-caption">${escapeHtml(pickText(loc, "ورشة عفاف الأصلي · الجزائر · DZD", "Atelier AFAF EL ASLI · Algérie · DZD"))}</div>`;

  const safeCopy = copyOverrides && typeof copyOverrides === "object" ? copyOverrides : {};
  const heroEyebrow = (loc === "fr" ? safeCopy.heroEyebrowFr : safeCopy.heroEyebrowAr) || t.hero.eyebrow;
  const heroHeadline = (loc === "fr" ? safeCopy.heroHeadlineFr : safeCopy.heroHeadlineAr) || t.hero.headline;
  const heroSubtitle = (loc === "fr" ? safeCopy.heroSubtitleFr : safeCopy.heroSubtitleAr) || t.hero.subtitle;
  const ctaAbayas = (loc === "fr" ? safeCopy.ctaAbayasFr : safeCopy.ctaAbayasAr) || t.hero.ctaAbayas;
  const ctaHijabs = (loc === "fr" ? safeCopy.ctaHijabsFr : safeCopy.ctaHijabsAr) || t.hero.ctaHijabs;

  return `<section class="hero container">
    <div class="hero-copy" data-reveal>
      <span class="eyebrow">${escapeHtml(heroEyebrow)}</span>
      <h1>${escapeHtml(heroHeadline)}</h1>
      <p>${escapeHtml(heroSubtitle)}</p>
      <div class="hero-cta-row">
        <a class="button button-primary" href="/${loc}/abayas">${escapeHtml(ctaAbayas)}</a>
        <a class="button button-outline" href="/${loc}/hijabs">${escapeHtml(ctaHijabs)}</a>
      </div>
    </div>
    <div class="hero-visual hero-arch-stage" data-tilt-3d data-reveal aria-label="${escapeHtml(pickText(loc, "إطار عفاف الأصلي التحريري", "Cadre éditorial AFAF EL ASLI"))}">
      <div class="tilt-sheen" aria-hidden="true"></div>
      <div class="hero-arch-frame">
        ${heroArchInnerHtml}
      </div>
      <div class="hero-stamp">
        <picture><source srcset="${WEB_LOGO_WEBP_PATH}" type="image/webp"><img src="${MONOGRAM_PNG_PATH}" alt="AF" width="44" height="30" fetchpriority="high" decoding="async"></picture>
      </div>
      ${heroCaptionHtml}
      <div class="hero-cod-pill">
        ${ICONS.truck}
        <span>${escapeHtml(pickText(loc, "توصيل 69 ولاية · COD", "Livraison 69 wilayas · COD"))}</span>
      </div>
    </div>
  </section>

  ${Array.isArray(railItems) && railItems.length ? renderHomepageBoutiquePortal({ locale: loc, railItems, roomImage }) : ""}

  <section class="brand-story-strip" aria-label="${escapeHtml(pickText(loc, "التزامات الورشة", "Engagements de l'atelier"))}">
    <div class="container story-strip-grid">
      <div class="story-pillar" data-reveal data-reveal-delay="0">
        <span class="pillar-icon">${ICONS.sparkles}</span>
        <div>
          <h3>${escapeHtml(t.trust?.craftTitle || pickText(loc, "خياطة ورشة جزائرية", "Savoir-faire d'atelier algérien"))}</h3>
          <p>${escapeHtml(t.trust?.craftDesc || pickText(loc, "تفاصيل موثّقة وخامات مختارة بعناية من ورشة عفاف الأصلي.", "Coupes soignées et matières sélectionnées en toute transparence par AFAF EL ASLI."))}</p>
        </div>
      </div>
      <div class="story-pillar" data-reveal data-reveal-delay="100">
        <span class="pillar-icon">${ICONS.truck}</span>
        <div>
          <h3>${escapeHtml(t.trust?.deliveryTitle || pickText(loc, "التوصيل إلى 69 ولاية", "Livraison 69 wilayas"))}</h3>
          <p>${escapeHtml(t.trust?.deliveryDesc || pickText(loc, "توصيل إلى المنزل أو استلام من مكتب الناقل (Stop Desk).", "Livraison à domicile ou retrait en bureau Stop Desk."))}</p>
        </div>
      </div>
      <div class="story-pillar" data-reveal data-reveal-delay="200">
        <span class="pillar-icon">${ICONS.shield}</span>
        <div>
          <h3>${escapeHtml(t.trust?.codTitle || pickText(loc, "الدفع نقداً عند الاستلام", "Paiement à la livraison"))}</h3>
          <p>${escapeHtml(t.trust?.codDesc || t.notices.guestCheckout)}</p>
        </div>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="section-heading" data-reveal>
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
      <div class="section-heading" data-reveal>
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
  allCategoryProducts = [],
  activeModel = "",
  video360Map = {},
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
    ? `<div class="product-grid">${safeProducts.map((p) => renderProductCard(p, loc, video360Map)).join("")}</div>`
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

  // Abaya Models division bar & selected model details showcase
  const modelSourceProducts = Array.isArray(allCategoryProducts) && allCategoryProducts.length > 0 ? allCategoryProducts : safeProducts;
  const currentModel = String(activeModel || filters?.model || "").trim();
  const modelGroupsMap = new Map();
  if (isAbayas) {
    for (const prod of modelSourceProducts) {
      const mName = String(
        prod.modelName ||
          (Array.isArray(prod.variants) && prod.variants.find((v) => v?.attributes?.modelName)?.attributes?.modelName) ||
          "",
      ).trim();
      if (!mName) continue;
      const key = mName.toLowerCase();
      if (!modelGroupsMap.has(key)) {
        modelGroupsMap.set(key, { name: mName, products: [] });
      }
      modelGroupsMap.get(key).products.push(prod);
    }
  }
  const modelGroups = [...modelGroupsMap.values()];

  const modelsDivisionHtml =
    isAbayas && modelGroups.length > 0
      ? `<div class="models-division-bar" data-models-division>
          <span class="models-division-label">${escapeHtml(pickText(loc, "موديلات العبايات", "Modèles d'abayas"))}</span>
          <div class="models-pill-row">
            <a class="model-pill${!currentModel ? " active" : ""}" href="/${loc}/abayas">${escapeHtml(pickText(loc, "جميع الموديلات", "Tous les modèles"))} <span class="model-pill-count">${modelSourceProducts.length}</span></a>
            ${modelGroups
              .map((mg) => {
                const isSel = currentModel.toLowerCase() === mg.name.toLowerCase();
                return `<a class="model-pill${isSel ? " active" : ""}" href="/${loc}/abayas?model=${encodeURIComponent(mg.name)}">${escapeHtml(mg.name)} <span class="model-pill-count">${mg.products.length}</span></a>`;
              })
              .join("")}
          </div>
        </div>`
      : "";

  let modelShowcaseHtml = "";
  if (isAbayas && currentModel) {
    const matchedGroup = modelGroupsMap.get(currentModel.toLowerCase());
    const showcaseProducts = matchedGroup ? matchedGroup.products : safeProducts;
    const colorMap = new Map();
    const sizeSet = new Set();
    let minPrice = Infinity;
    let maxPrice = 0;

    for (const prod of showcaseProducts) {
      const baseP = Number(prod.basePriceCentimes ?? prod.priceCentimes ?? 0);
      if (baseP > 0) {
        if (baseP < minPrice) minPrice = baseP;
        if (baseP > maxPrice) maxPrice = baseP;
      }
      const pVariants = Array.isArray(prod.variants) ? prod.variants : [];
      for (const v of pVariants) {
        const cName = String(v.colorName || v.color_name || "").trim();
        const cHex = String(v.colorHex || v.color_hex || "#64283E").trim();
        if (cName && !colorMap.has(cName.toLowerCase())) {
          colorMap.set(cName.toLowerCase(), { name: cName, hex: cHex });
        }
        const sz = Number(v.abayaSize ?? v.abaya_size);
        if (Number.isInteger(sz) && sz >= 40 && sz <= 52) {
          sizeSet.add(sz);
        }
        const vp = Number(v.priceCentimes ?? v.price_centimes ?? 0);
        if (vp > 0) {
          if (vp < minPrice) minPrice = vp;
          if (vp > maxPrice) maxPrice = vp;
        }
      }
    }

    const sortedSizes = [...sizeSet].sort((a, b) => a - b);
    const colorsArr = [...colorMap.values()];
    const priceRangeText =
      Number.isFinite(minPrice) && maxPrice > 0
        ? minPrice === maxPrice
          ? safeFormatDzd(minPrice, loc)
          : `${safeFormatDzd(minPrice, loc)} – ${safeFormatDzd(maxPrice, loc)}`
        : "";

    modelShowcaseHtml = `<section class="model-showcase-card" data-model-showcase="${escapeHtml(currentModel)}">
      <div class="model-showcase-head">
        <div>
          <span class="eyebrow">${escapeHtml(pickText(loc, "تفاصيل الموديل المختار", "DÉTAILS DU MODÈLE"))}</span>
          <h2>${escapeHtml(pickText(loc, `موديل: ${currentModel}`, `Modèle : ${currentModel}`))}</h2>
          <p class="muted">${escapeHtml(
            pickText(
              loc,
              `${showcaseProducts.length} قطعة متوفرة ضمن هذا الموديل${priceRangeText ? ` · السعر: ${priceRangeText}` : ""}`,
              `${showcaseProducts.length} pièce(s) dans ce modèle${priceRangeText ? ` · Prix : ${priceRangeText}` : ""}`,
            ),
          )}</p>
        </div>
        <a class="button button-outline" href="/${loc}/abayas">${escapeHtml(pickText(loc, "عرض كل الموديلات", "Tous les modèles"))}</a>
      </div>
      <div class="model-showcase-meta">
        <div class="model-meta-block">
          <span class="model-meta-label">${escapeHtml(pickText(loc, "الألوان المتوفرة في هذا الموديل", "Couleurs disponibles"))}</span>
          <div class="model-swatches-row">
            ${
              colorsArr.length > 0
                ? colorsArr
                    .map(
                      (c) => `<span class="model-color-chip"><span class="model-color-dot" style="background:${escapeHtml(c.hex)}"></span>${escapeHtml(c.name)}</span>`,
                    )
                    .join("")
                : `<span class="muted">${escapeHtml(pickText(loc, "حسب القطع المعروضة أدناه", "Selon les pièces ci-dessous"))}</span>`
            }
          </div>
        </div>
        <div class="model-meta-block">
          <span class="model-meta-label">${escapeHtml(pickText(loc, "المقاسات المتوفرة (40–52)", "Tailles disponibles (40–52)"))}</span>
          <div class="model-sizes-row">
            ${
              sortedSizes.length > 0
                ? sortedSizes.map((sz) => `<span class="model-size-pill">${sz}</span>`).join("")
                : `<span class="muted">${escapeHtml(pickText(loc, "40 – 52", "40 – 52"))}</span>`
            }
          </div>
        </div>
      </div>
    </section>`;
  }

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

      ${modelsDivisionHtml}
      ${modelShowcaseHtml}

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
  wilayas = [],
  matchingHijabs = [],
  copyOverrides = {},
  video360Map = {},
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
    const active = v.isActive !== false;
    const cAr = v.colorNameAr || v.color_name_ar || "";
    const cFr = v.colorNameFr || v.color_name_fr || "";
    const resolvedColorName = v.colorName || v.color_name || v.color || (loc === "fr" ? cFr || cAr : cAr || cFr);
    return {
      id: v.id ?? v.variantId ?? v.sku ?? "",
      sku: v.sku || "",
      colorCode: v.colorCode || v.color_code || "",
      colorName: resolvedColorName,
      colorNameAr: cAr,
      colorNameFr: cFr,
      colorHex: v.colorHex || v.color_hex || v.attributes?.colorHex || v.attributes?.color_hex || "",
      imageUrl: v.imageUrl || v.image_url || v.attributes?.imageUrl || v.attributes?.image_url || "",
      abayaSize: isAbaya ? (v.abayaSize ?? v.abaya_size ?? null) : null,
      fabric: v.fabric || v.attributes?.fabric || "",
      priceFormatted:
        v.priceFormatted ||
        (Number.isSafeInteger(v.priceCentimes ?? v.price_centimes)
          ? safeFormatDzd(v.priceCentimes ?? v.price_centimes, loc)
          : priceText),
      availableQuantity: qty,
      isActive: active,
      inStock: active && qty > 0,
    };
  });

  const activeVariants = enrichedVariants.filter((v) => v.isActive);
  const totalAvailable = activeVariants.reduce((sum, v) => sum + (v.inStock ? v.availableQuantity : 0), 0);
  const firstInStock = activeVariants.find((v) => v.inStock) || activeVariants[0] || null;
  const anyInStock = totalAvailable > 0;
  const stockBadgeText = formatCleanStockBadge(loc, anyInStock, totalAvailable);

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
      colorTag: img.colorCode || img.color_code || img.colorName || img.color_name || img.attributes?.colorCode || img.attributes?.colorName || "",
      variantId: img.variantId || img.variant_id || "",
    }))
    .filter((img) => Boolean(img.url));

  const frames360 = Array.isArray(product.frames360)
    ? product.frames360
    : Array.isArray(product.viewer360Frames)
      ? product.viewer360Frames
      : [];
  const has360 = frames360.length > 0;

  // Hide carousel prev/next arrows completely when product has <= 1 image
  const carouselControlsHtml =
    images.length > 1
      ? `<div class="embla-controls">
          <button type="button" class="embla-btn embla-prev" data-embla-prev aria-label="${escapeHtml(pickText(loc, "الصورة السابقة", "Image précédente"))}">${ICONS.chevronLeft}</button>
          <button type="button" class="embla-btn embla-next" data-embla-next aria-label="${escapeHtml(pickText(loc, "الصورة التالية", "Image suivante"))}">${ICONS.chevronRight}</button>
        </div>`
      : "";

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
                const colorTagAttr = img.colorTag ? ` data-color-tag="${escapeHtml(String(img.colorTag))}"` : "";
                return `<div class="embla-slide"${colorTagAttr}>
                  <a class="pdp-gallery-zoom-link" href="${escapeHtml(img.url)}" data-pswp-width="${imgW}" data-pswp-height="${imgH}" target="_blank" rel="noopener noreferrer">
                    <img class="product-gallery-img" src="${escapeHtml(img.url)}" alt="${escapeHtml(img.alt || name)}" width="${imgW}" height="${imgH}" ${priorityAttrs}>
                  </a>
                </div>`;
              })
              .join("")}
          </div>
        </div>
        ${carouselControlsHtml}
      </div>`
    : `<div class="product-gallery-placeholder">
        ${renderAtelierArchSvg({ variant: "card" })}
      </div>`;

  const thumbsHtml = images.length > 1
    ? `<div class="product-thumbs">${images
        .map(
          (img, idx) =>
            `<button type="button" class="product-thumb${idx === 0 ? " active" : ""}" data-gallery-thumb="${escapeHtml(img.url)}" data-embla-index="${idx}"${img.colorTag ? ` data-color-tag="${escapeHtml(String(img.colorTag))}"` : ""} aria-label="${escapeHtml(pickText(loc, `صورة ${idx + 1}`, `Image ${idx + 1}`))}">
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

  const pdpVideo360Entry = resolveVideo360Entry(product, video360Map);
  const pdpMediaSwitcherHtml = pdpVideo360Entry
    ? `<div class="pdp-media-switcher" data-pdp-media-switcher role="tablist" aria-label="${escapeHtml(pickText(loc, "طريقة عرض المنتج", "Mode d'affichage produit"))}">
        <button type="button" class="pdp-media-tab is-active" data-pdp-media-tab="photos" role="tab" aria-selected="true" aria-pressed="true">${escapeHtml(pickText(loc, "الصور", "Photos"))}</button>
        <button type="button" class="pdp-media-tab" data-pdp-media-tab="360" role="tab" aria-selected="false" aria-pressed="false">${ICONS.rotate360}<span>${escapeHtml(pickText(loc, "عرض 360°", "Vue 360°"))}</span></button>
      </div>`
    : "";
  const pdpVideo360PanelHtml = pdpVideo360Entry
    ? `<div class="pdp-media-panel pdp-media-panel--360" data-pdp-media-panel="360" hidden>
        ${renderVideo360Stage({
          locale: loc,
          video360Url: pdpVideo360Entry.video360Url,
          posterUrl: pdpVideo360Entry.posterUrl,
          productName: name,
          stageId: "pdp",
        })}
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

  // Unique colors from active variants
  const colorMap = new Map();
  for (const v of activeVariants) {
    const cName = v.colorName || (loc === "fr" ? v.colorNameFr || v.colorNameAr : v.colorNameAr || v.colorNameFr);
    if (cName && !colorMap.has(cName)) {
      const matchedImg =
        v.imageUrl ||
        images.find((img) => {
          const tag = String(img.colorTag || "").trim().toLowerCase();
          if (!tag) return false;
          return (
            tag === String(v.colorCode || "").trim().toLowerCase() ||
            tag === cName.trim().toLowerCase() ||
            tag === String(v.colorNameFr || "").trim().toLowerCase() ||
            tag === String(v.colorNameAr || "").trim().toLowerCase()
          );
        })?.url ||
        "";
      colorMap.set(cName, {
        hex: v.colorHex,
        code: v.colorCode,
        imageUrl: matchedImg,
        variant: v,
      });
    }
  }
  const colorSwatchesHtml = colorMap.size
    ? `<div class="field-block" data-pdp-color-selector>
        <div class="field-label">
          <span>${escapeHtml(pickText(loc, "اللون", "Couleur"))}</span>
          <span class="selected-color-name" data-selected-color-label>${escapeHtml(firstInStock?.colorName || "")}</span>
        </div>
        <div class="swatch-group" role="radiogroup" aria-label="${escapeHtml(pickText(loc, "اختيار اللون", "Choix de la couleur"))}">
          ${Array.from(colorMap.entries())
            .map(([cName, meta], idx) => {
              const isSelected = firstInStock ? firstInStock.colorName === cName : idx === 0;
              const safeHex = sanitizeHexColor(meta.hex);
              return `<button type="button" class="color-swatch-btn${isSelected ? " is-active active" : ""}" data-color-option="${escapeHtml(cName)}" data-color-code="${escapeHtml(meta.code || "")}" data-color-hex="${escapeHtml(safeHex)}"${meta.imageUrl ? ` data-color-image="${escapeHtml(meta.imageUrl)}"` : ""} data-variant-btn data-variant-group="color" data-variant-id="${escapeHtml(String(meta.variant?.id || ""))}" data-price="${escapeHtml(meta.variant?.priceFormatted || priceText)}" title="${escapeHtml(cName)}" aria-label="${escapeHtml(cName)}" aria-pressed="${isSelected ? "true" : "false"}">
                <span class="color-swatch-circle" style="background:${escapeHtml(safeHex)}"></span>
              </button>`;
            })
            .join("")}
        </div>
      </div>`
    : "";

  // Abaya sizes 40–52 ONLY when categorySlug === "abayas" AND ONLY render sizes present on active variants!
  const existingAbayaSizes = isAbaya
    ? ABAYA_SIZES.filter((sz) => activeVariants.some((v) => Number(v.abayaSize) === sz))
    : [];

  const pdpSizeAssistantToggleHtml = `<button type="button" class="pdp-size-toggle-btn" data-pdp-size-toggle aria-expanded="false" aria-controls="pdp-size-assistant-panel">${escapeHtml(pickText(loc, "أي مقاس يناسبني؟", "Quelle taille me convient ?"))}</button>`;

  const pdpSizeAssistantPanelHtml = `<div id="pdp-size-assistant-panel" class="pdp-size-panel" data-pdp-size-panel hidden>
          <div class="pdp-size-panel-grid">
            <label class="pdp-size-field">
              <span>${escapeHtml(pickText(loc, "الطول (سم)", "Taille (cm)"))}</span>
              <input type="number" class="pdp-size-input" data-pdp-size-height value="165" min="140" max="195" step="1" inputmode="numeric">
            </label>
            <label class="pdp-size-field">
              <span>${escapeHtml(pickText(loc, "الوزن (كغ)", "Poids (kg)"))}</span>
              <input type="number" class="pdp-size-input" data-pdp-size-weight value="65" min="40" max="130" step="1" inputmode="numeric">
            </label>
            <button type="button" class="button button-primary pdp-size-calc-btn" data-pdp-size-calc>${escapeHtml(pickText(loc, "اقترح المقاس", "Suggérer ma taille"))}</button>
          </div>
          <div class="pdp-size-result" data-pdp-size-result aria-live="polite" hidden></div>
        </div>`;

  const abayaSizeSectionHtml =
    isAbaya && existingAbayaSizes.length > 0
      ? `<div class="field-block" data-abaya-size-selector>
          <div class="field-label">
            <span>${escapeHtml(pickText(loc, "اختاري المقاس الجزائري", "Choisissez votre taille (Abayas)"))}</span>
            <div class="size-label-actions">
              ${pdpSizeAssistantToggleHtml}
              <button type="button" class="size-guide-link" data-size-guide-open aria-haspopup="dialog" aria-controls="afaf-size-guide-modal">${ICONS.ruler}<span>${escapeHtml(pickText(loc, "دليل المقاسات", "Guide des tailles"))}</span></button>
            </div>
          </div>
          ${pdpSizeAssistantPanelHtml}
          <div class="option-row" role="radiogroup" aria-label="${escapeHtml(pickText(loc, "اختيار مقاس العباية", "Choix de la taille d'abaya"))}">
            ${existingAbayaSizes
              .map((sz) => {
                const matchingVariant =
                  activeVariants.find((v) => Number(v.abayaSize) === sz && v.colorName === firstInStock?.colorName && v.inStock) ||
                  activeVariants.find((v) => Number(v.abayaSize) === sz && v.inStock) ||
                  activeVariants.find((v) => Number(v.abayaSize) === sz);
                const isAvailable = Boolean(matchingVariant && matchingVariant.inStock);
                const isSelected = firstInStock && Number(firstInStock.abayaSize) === sz;
                const vStockLabel = formatCleanStockBadge(loc, isAvailable, matchingVariant?.availableQuantity || 0);
                return `<button type="button" class="size-choice${isSelected ? " is-active active" : ""}" data-size-option="${sz}" data-variant-id="${escapeHtml(String(matchingVariant?.id || ""))}" data-price="${escapeHtml(matchingVariant?.priceFormatted || priceText)}" data-stock="${escapeHtml(String(matchingVariant?.availableQuantity ?? 0))}" data-stock-label="${escapeHtml(vStockLabel)}"${!isAvailable ? " disabled" : ""} aria-pressed="${isSelected ? "true" : "false"}">${sz}</button>`;
              })
              .join("")}
          </div>
        </div>`
      : isAbaya
        ? `<div class="field-block" data-abaya-size-selector>
            <div class="field-label">
              <span>${escapeHtml(pickText(loc, "اختاري المقاس الجزائري", "Choisissez votre taille (Abayas)"))}</span>
              <div class="size-label-actions">
                ${pdpSizeAssistantToggleHtml}
                <button type="button" class="size-guide-link" data-size-guide-open aria-haspopup="dialog" aria-controls="afaf-size-guide-modal">${ICONS.ruler}<span>${escapeHtml(pickText(loc, "دليل المقاسات", "Guide des tailles"))}</span></button>
              </div>
            </div>
            ${pdpSizeAssistantPanelHtml}
          </div>`
        : "";

  const variantMatrixJson = JSON.stringify(
    activeVariants.map((v) => ({
      id: String(v.id || ""),
      colorName: v.colorName || "",
      colorCode: v.colorCode || "",
      colorHex: v.colorHex ? sanitizeHexColor(v.colorHex) : "",
      abayaSize: v.abayaSize != null ? String(v.abayaSize) : "",
      priceFormatted: v.priceFormatted || priceText,
      availableQuantity: v.availableQuantity,
      inStock: v.inStock,
      stockLabel: formatCleanStockBadge(loc, v.inStock, v.availableQuantity),
      imageUrl: v.imageUrl || "",
    })),
  );

  const sizeGuideRows = [
    { size: "40", chest: "90 – 94", hips: "98 – 102", length: "138 – 140" },
    { size: "42", chest: "94 – 98", hips: "102 – 106", length: "140 – 142" },
    { size: "44", chest: "98 – 102", hips: "106 – 110", length: "142 – 144" },
    { size: "46", chest: "102 – 106", hips: "110 – 114", length: "144 – 146" },
    { size: "48", chest: "106 – 112", hips: "114 – 120", length: "146 – 148" },
    { size: "50", chest: "112 – 118", hips: "120 – 126", length: "148 – 150" },
    { size: "52", chest: "118 – 124", hips: "126 – 132", length: "150 – 152" },
  ];

  const sizeGuideModalHtml = isAbaya
    ? `<div id="afaf-size-guide-modal" class="size-guide-modal" data-size-guide-modal role="dialog" aria-modal="true" aria-labelledby="size-guide-modal-title" hidden>
        <div class="size-guide-backdrop" data-size-guide-close></div>
        <div class="size-guide-dialog">
          <div class="size-guide-header">
            <div>
              <span class="eyebrow">${escapeHtml(pickText(loc, "ورشة عفاف الأصلي · 40–52", "ATELIER AFAF EL ASLI · 40–52"))}</span>
              <h2 id="size-guide-modal-title">${escapeHtml(pickText(loc, "دليل مقاسات العبايات", "Guide des tailles Abayas"))}</h2>
            </div>
            <button type="button" class="size-guide-close" data-size-guide-close aria-label="${escapeHtml(pickText(loc, "إغلاق دليل المقاسات", "Fermer le guide des tailles"))}">&times;</button>
          </div>
          <p class="muted">${escapeHtml(
            pickText(
              loc,
              "القياسات التالية بالسنتيمتر (سم) لقصّة العبايات المحتشمة الانسيابية في ورشة عفاف الأصلي.",
              "Mesures indicatives en centimètres (cm) pour la coupe fluide et modeste de l'atelier AFAF EL ASLI.",
            ),
          )}</p>
          <div class="size-guide-table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>${escapeHtml(pickText(loc, "المقاس", "Taille"))}</th>
                  <th>${escapeHtml(pickText(loc, "محيط الصدر (سم)", "Poitrine (cm)"))}</th>
                  <th>${escapeHtml(pickText(loc, "محيط الأرداف (سم)", "Hanches (cm)"))}</th>
                  <th>${escapeHtml(pickText(loc, "الطول التقريبي (سم)", "Longueur (cm)"))}</th>
                </tr>
              </thead>
              <tbody>
                ${sizeGuideRows
                  .map(
                    (row) => `<tr>
                      <td><strong>${row.size}</strong></td>
                      <td>${row.chest}</td>
                      <td>${row.hips}</td>
                      <td>${row.length}</td>
                    </tr>`,
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
          <div class="size-guide-tip">
            ${escapeHtml(
              pickText(
                loc,
                "نصيحة الورشة: إذا كنتِ بين مقاسين أو تفضّلين قصّة أكثر اتساعاً، يُنصح باختيار المقاس الأكبر. كما يتأكد فريقنا من مقاسك هاتفياً قبل الشحن.",
                "Conseil d'atelier : si vous hésitez entre deux tailles ou préférez une aisance plus ample, choisissez la taille supérieure. Notre équipe confirme votre taille par téléphone avant expédition.",
              ),
            )}
          </div>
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

  return `<section class="section" data-product-detail data-pdp-root data-product-id="${escapeHtml(String(productId))}" data-category="${categorySlug}" data-variants-json="${escapeHtml(variantMatrixJson)}">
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
          ${pdpMediaSwitcherHtml}
          <div class="pdp-media-panel" data-pdp-media-panel="photos">
            <div class="product-gallery-main">${mainGalleryHtml}</div>
            ${thumbsHtml}
          </div>
          ${pdpVideo360PanelHtml}
          ${pdpVideo360Entry && !has360 ? "" : viewer360Html}
          ${modelViewerHtml}
        </div>

        <div class="product-detail">
          <span class="eyebrow">${escapeHtml(t.nav[categorySlug])}${product.modelName ? ` · ${escapeHtml(pickText(loc, `موديل ${product.modelName}`, `Modèle ${product.modelName}`))}` : ""}</span>
          <h1>${escapeHtml(name)}</h1>
          <div class="price" data-product-price data-variant-price>${escapeHtml(priceText)}</div>

          <div class="stock-line ${anyInStock ? "in-stock" : "out-of-stock"}" data-stock-badge>
            <span class="status-pill ${anyInStock ? "success" : ""}" data-variant-stock>${escapeHtml(stockBadgeText)}</span>
          </div>

          ${description ? `<p class="lead">${escapeHtml(description)}</p>` : ""}

          <input type="hidden" name="variantId" value="${escapeHtml(String(defaultVariantId))}" data-variant-input>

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
          <div data-pdp-feedback hidden></div>
          <p class="muted field-hint">${escapeHtml(t.cart.noReservationNote)}</p>

          ${
            anyInStock
              ? `<section id="direct-cod-order" class="direct-cod-card" data-direct-cod-card>
                  <div class="direct-cod-header">
                    <div>
                      <span class="eyebrow">${escapeHtml(pickText(loc, "طلب سريع بدون سلة", "COMMANDE EXPRESS SANS PANIER"))}</span>
                      <h2>${escapeHtml(pickText(loc, "اطلبي الآن مباشرة", "Commander directement"))}</h2>
                    </div>
                    <span class="status-pill success">${escapeHtml(pickText(loc, "الدفع عند الاستلام", "Paiement à la livraison"))}</span>
                  </div>
                  <form class="direct-cod-form" data-direct-cod-form data-unit-price-centimes="${escapeHtml(String(Number.isSafeInteger(priceCentimes) ? priceCentimes : 0))}" novalidate>
                    <div class="direct-cod-grid">
                      <div class="form-group">
                        <label for="direct-full-name">${escapeHtml(pickText(loc, "الاسم الكامل *", "Nom complet *"))}</label>
                        <input id="direct-full-name" class="form-control" type="text" name="fullName" required autocomplete="name" placeholder="${escapeHtml(pickText(loc, "مثال: أمينة بن علي", "Ex : Amina Benali"))}">
                      </div>
                      <div class="form-group">
                        <label for="direct-phone">${escapeHtml(pickText(loc, "رقم الهاتف *", "Téléphone *"))}</label>
                        <input id="direct-phone" class="form-control" type="tel" name="phone" required autocomplete="tel" inputmode="tel" placeholder="05 / 06 / 07 ...">
                      </div>
                      <div class="form-group">
                        <label for="direct-wilaya">${escapeHtml(pickText(loc, "الولاية (69 ولاية) *", "Wilaya (69 wilayas) *"))}</label>
                        <select id="direct-wilaya" class="form-control" name="wilayaCode" required data-direct-wilaya>
                          <option value="">${escapeHtml(pickText(loc, "اختاري الولاية...", "Choisir la wilaya..."))}</option>
                          ${(Array.isArray(wilayas) ? wilayas : [])
                            .map((w) => {
                              const code = escapeHtml(String(w.code || "").padStart(2, "0"));
                              const wLabel = loc === "fr" ? w.nameFr || w.nameAr : w.nameAr || w.nameFr;
                              return `<option value="${code}">${code} — ${escapeHtml(wLabel)}</option>`;
                            })
                            .join("")}
                        </select>
                      </div>
                      <div class="form-group">
                        <label for="direct-commune">${escapeHtml(pickText(loc, "البلدية *", "Commune *"))}</label>
                        <select id="direct-commune" class="form-control" name="communeCode" required data-direct-commune disabled>
                          <option value="">${escapeHtml(pickText(loc, "اختاري الولاية أولاً", "Choisissez d'abord la wilaya"))}</option>
                        </select>
                      </div>
                    </div>

                    <div class="direct-delivery-modes" role="radiogroup" aria-label="${escapeHtml(pickText(loc, "طريقة التوصيل", "Mode de livraison"))}">
                      <label class="delivery-mode-pill">
                        <input type="radio" name="deliveryMode" value="HOME" checked data-direct-delivery-mode>
                        <span>${escapeHtml(pickText(loc, "التوصيل إلى المنزل", "Livraison à domicile"))}</span>
                        <strong data-direct-home-fee>—</strong>
                      </label>
                      <label class="delivery-mode-pill">
                        <input type="radio" name="deliveryMode" value="STOP_DESK" data-direct-delivery-mode>
                        <span>${escapeHtml(pickText(loc, "مكتب الاستلام (Stop Desk)", "Bureau Stop Desk"))}</span>
                        <strong data-direct-desk-fee>—</strong>
                      </label>
                    </div>

                    <div class="direct-cod-grid direct-cod-grid--compact">
                      <div class="form-group">
                        <label for="direct-address">${escapeHtml(pickText(loc, "العنوان (اختياري لمكتب الاستلام)", "Adresse (facultative en Stop Desk)"))}</label>
                        <input id="direct-address" class="form-control" type="text" name="addressLine" autocomplete="street-address" placeholder="${escapeHtml(pickText(loc, "الحي، الشارع، رقم العمارة...", "Quartier, rue..."))}">
                      </div>
                      <div class="form-group">
                        <label for="direct-qty">${escapeHtml(pickText(loc, "الكمية", "Quantité"))}</label>
                        <select id="direct-qty" class="form-control" name="quantity" data-direct-qty>
                          <option value="1" selected>1</option>
                          <option value="2">2</option>
                          <option value="3">3</option>
                          <option value="4">4</option>
                          <option value="5">5</option>
                        </select>
                      </div>
                    </div>

                    <div class="direct-cod-summary">
                      <div class="direct-summary-row">
                        <span>${escapeHtml(pickText(loc, "سعر القطعة", "Sous-total"))}</span>
                        <strong data-direct-subtotal>${escapeHtml(priceText)}</strong>
                      </div>
                      <div class="direct-summary-row">
                        <span>${escapeHtml(pickText(loc, "سعر التوصيل", "Livraison"))}</span>
                        <strong data-direct-delivery>${escapeHtml(pickText(loc, "اختاري الولاية", "Choisir wilaya"))}</strong>
                      </div>
                      <div class="direct-summary-row direct-summary-row--total">
                        <span>${escapeHtml(pickText(loc, "المجموع عند الاستلام", "Total à la livraison"))}</span>
                        <strong data-direct-total>${escapeHtml(priceText)}</strong>
                      </div>
                    </div>

                    <button type="submit" class="button button-primary direct-cod-submit-btn" data-direct-submit>
                      ${ICONS.check}
                      <span>${escapeHtml(pickText(loc, "تأكيد الطلب السريع — الدفع عند الاستلام", "Confirmer la commande — Paiement à la livraison"))}</span>
                    </button>

                    <div class="direct-trust-pills" aria-label="${escapeHtml(pickText(loc, "ضمانات الطلب", "Garanties"))}">
                      <span class="trust-mini-pill">${ICONS.shield} ${escapeHtml(pickText(loc, "الدفع عند الاستلام", "Paiement à la livraison"))}</span>
                      <span class="trust-mini-pill">${ICONS.check} ${escapeHtml(pickText(loc, "معاينة قبل الدفع", "Vérification à réception"))}</span>
                      <span class="trust-mini-pill">${ICONS.truck} ${escapeHtml(pickText(loc, "توصيل 69 ولاية", "Livraison 69 wilayas"))}</span>
                    </div>

                    <div class="direct-cod-result" data-direct-result hidden></div>
                  </form>
                </section>`
              : ""
          }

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

      ${
        isAbaya && Array.isArray(matchingHijabs) && matchingHijabs.length > 0
          ? `<section class="section complete-look-section" data-complete-look aria-label="${escapeHtml(pickText(loc, "أكملي إطلالتك بحجابات متناسقة", "Complétez votre tenue"))}">
              <div class="section-heading">
                <div>
                  <span class="eyebrow">${escapeHtml(pickText(loc, "تنسيق الورشة", "ASSORTIMENT ATELIER"))}</span>
                  <h2>${escapeHtml(pickText(loc, "أكملي إطلالتك بحجاب متناسق", "Complétez votre tenue"))}</h2>
                </div>
                <a class="size-guide-link" href="/${loc}/hijabs">${escapeHtml(pickText(loc, "عرض كل الحجابات", "Voir tous les hijabs"))}</a>
              </div>
              <div class="product-grid">${matchingHijabs.map((h) => renderProductCard(h, loc, video360Map)).join("")}</div>
            </section>`
          : ""
      }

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

    ${sizeGuideModalHtml}

    <div class="pdp-sticky-bar" data-pdp-sticky-bar role="region" aria-label="${escapeHtml(pickText(loc, "إضافة سريعة إلى السلة", "Ajout rapide au panier"))}">
      <div class="pdp-sticky-bar-inner">
        <div class="pdp-sticky-info pdp-sticky-bar-info">
          <strong class="pdp-sticky-title pdp-sticky-bar-title">${escapeHtml(name)}</strong>
          <span class="pdp-sticky-price pdp-sticky-bar-price" data-sticky-price data-variant-price>${escapeHtml(priceText)}</span>
        </div>
        <div class="pdp-sticky-bar-actions">
          <button type="button" class="button button-primary pdp-sticky-cta" data-scroll-direct-order${!anyInStock ? " disabled" : ""}>
            ${ICONS.check}
            <span>${escapeHtml(
              anyInStock
                ? pickText(loc, "اطلبي الآن", "Commander")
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
export function renderSearchPage({ locale = "ar", query = "", results = [], video360Map = {} } = {}) {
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
      <div class="product-grid">${safeResults.map((p) => renderProductCard(p, loc, video360Map)).join("")}</div>`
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
                  return `<tr data-cart-item-id="${escapeHtml(String(itemId))}" data-sku="${escapeHtml(String(item.sku || ""))}">
                    <td>
                      <strong>${escapeHtml(item.productName || item.name || "-")}</strong>
                      <div class="muted small-meta">
                        ${escapeHtml(item.colorName || "")}${item.abayaSize ? ` · ${escapeHtml(String(item.abayaSize))}` : ""}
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
 * 8. Checkout Page (/checkout) — Frictionless Direct COD Guest Checkout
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
  const checkoutSubtitle = pickText(
    loc,
    "طلب مباشر وسريع دون الحاجة لإنشاء حساب — الدفع نقداً عند الاستلام.",
    "Commande directe sans création de compte — paiement en espèces à la livraison.",
  );

  return `<section class="section" data-checkout-page>
    <div class="container">
      <div class="section-heading">
        <div>
          <span class="eyebrow">CHECKOUT · 69 WILAYAS · COD · DZD</span>
          <h1>${escapeHtml(t.checkout.title)}</h1>
          <p>${escapeHtml(checkoutSubtitle)}</p>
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
              "يرجى التأكد من المرجع العام للطلب والمحاولة مجدداً عبر صفحة التتبع.",
              "Veuillez vérifier la référence publique de votre commande sur la page de suivi.",
            ),
          )}</p>
          <a class="button button-primary" href="/${loc}/track">${escapeHtml(t.tracking.title)}</a>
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
            "حمايةً لخصوصيتك، تبقى البيانات الشخصية (الاسم الكامل، الهاتف، العنوان التفصيلي) محجوبة دون رمز وصول ضيف موقّع أو تحقق مفعّل. آخر 4 أرقام من الهاتف وحدها لا تكفي أبداً لكشف البيانات الشخصية.",
            "Pour protéger votre vie privée, les données personnelles (nom complet, téléphone, adresse détaillée) restent masquées sans jeton invité signé ou vérification activée. Les 4 derniers chiffres du téléphone seuls ne permettent jamais d'accéder aux données personnelles.",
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
          <a class="button button-primary" href="/${loc}/track?ref=${encodeURIComponent(publicRef)}">${escapeHtml(t.tracking.title)}</a>
          <a class="button button-outline" href="/${loc}/abayas">${escapeHtml(t.cart.continueShopping)}</a>
        </div>
      </div>
    </div>
  </section>`;
}

/**
 * 10. Order Tracking Page (/track)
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
        "سياسة الخصوصية للتتبع: يعرض التتبع العام حالة الطلب والمراحل الزمنية والولاية فقط. كشف البيانات الشخصية يتطلب رمز وصول ضيف موقّع أو تحقق OTP عند تفعيله — ولا يُطلب أو يُعتمد على آخر 4 أرقام من الهاتف أبداً.",
        "Confidentialité du suivi : l'accès public affiche uniquement le statut, les étapes et la wilaya. L'accès aux données personnelles exige un jeton invité signé ou un OTP activé — les 4 derniers chiffres du téléphone ne sont jamais demandés ni suffisants.",
      ),
    )}</p>
  </div>`;

  const lookupFormHtml = `<form class="search-page-form" method="GET" action="/${loc}/track" data-tracking-lookup-form>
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
 * 11. Customer Auth Page (retained for direct route compatibility)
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
 * 12. Customer Account Page (retained for direct route compatibility)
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
          <h1>${escapeHtml(pickText(loc, "تتبع الطلبات مباشر دون حساب", "Commandes directes sans compte"))}</h1>
          <p class="muted">${escapeHtml(pickText(loc, "يمكنك التسوق وتتبع طلباتك مباشرة باستخدام المرجع العام للطلب.", "Vous pouvez commander et suivre vos colis directement grâce à votre référence publique."))}</p>
          <div class="empty-actions">
            <a class="button button-primary" href="/${loc}/track">${escapeHtml(t.tracking.title)}</a>
            <a class="button button-outline" href="/${loc}/abayas">${escapeHtml(t.hero.ctaAbayas)}</a>
          </div>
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
                      <td><a class="size-guide-link" href="/${loc}/track?ref=${encodeURIComponent(ref)}">${escapeHtml(pickText(loc, "تتبع", "Suivre"))}</a></td>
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
