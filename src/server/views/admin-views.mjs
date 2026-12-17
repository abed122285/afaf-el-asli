/**
 * AFAF EL ASLI (عفاف الأصلي) — Admin Dashboard & RBAC SSR Views
 * Modern Minimalist Atelier Wine v2.0
 *
 * Pure, XSS-safe server-rendered HTML view builders with strict 6-role RBAC
 * visibility, full Arabic (RTL) and French (LTR) localization, hairline SVG
 * iconography (zero emojis), and zero secret/hash exposure.
 */

import { formatDzdFromCentimes, getDirection, resolveLocale } from "../../lib/i18n/index.mjs";
import { escapeHtml } from "../../lib/security/session.mjs";
import { hasPermission, PERMISSIONS, ROLES } from "../../lib/security/rbac.mjs";

const BRAND_LOGO_URL = "/assets/brand/AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png";
const DEFAULT_BOUTIQUE_ROOM_IMAGE = "/assets/boutique/room.webp";
const ABAYA_SIZES = ["42", "44", "46", "48", "50", "52"];
const DEFAULT_ABAYA_SIZES = new Set(["42", "44", "46", "48", "50", "52"]);
const LUXURY_COLOR_PRESETS = [
  { hex: "#5A1830", ar: "عنابي ملكي", fr: "Bordeaux Royal" },
  { hex: "#19181A", ar: "أسود ملكي", fr: "Noir Royal" },
  { hex: "#14473A", ar: "أخضر زمردي", fr: "Vert Émeraude" },
  { hex: "#917263", ar: "موكا دافئ", fr: "Moka Chaleureux" },
  { hex: "#C9B199", ar: "رملي ناعم", fr: "Sable Doux" },
  { hex: "#C59B9D", ar: "وردي بودري", fr: "Rose Poudré" },
  { hex: "#F4EFEA", ar: "أبيض عاجي", fr: "Blanc Ivoire" },
];
const BOUTIQUE_CATEGORY_OPTIONS = [
  { value: "lace", ar: "دونتال وتطريز (Lace)", fr: "Dentelle & Brodé (lace)" },
  { value: "satin", ar: "ساتان وحرير (Satin)", fr: "Satin & Soie (satin)" },
  { value: "cape", ar: "كاب وكيمونو (Cape)", fr: "Cape & Kimono (cape)" },
  { value: "classic", ar: "كلاسيك وبليسيه (Classic)", fr: "Classique & Plissé (classic)" },
];

const ALL_ROLES = [
  ROLES.OWNER_SUPER_ADMIN,
  ROLES.ADMIN,
  ROLES.ORDER_MANAGER,
  ROLES.INVENTORY_MANAGER,
  ROLES.MARKETING_MANAGER,
  ROLES.CUSTOMER_SUPPORT,
];

const ROLE_LABELS = {
  [ROLES.OWNER_SUPER_ADMIN]: { ar: "المالك / المشرف الأعلى", fr: "Propriétaire / Super Admin" },
  [ROLES.ADMIN]: { ar: "مدير المتجر", fr: "Administrateur" },
  [ROLES.ORDER_MANAGER]: { ar: "مسؤول الطلبات", fr: "Responsable Commandes" },
  [ROLES.INVENTORY_MANAGER]: { ar: "مسؤول المخزون", fr: "Responsable Stock" },
  [ROLES.MARKETING_MANAGER]: { ar: "مسؤول المحتوى والتسويق", fr: "Responsable Marketing & Contenu" },
  [ROLES.CUSTOMER_SUPPORT]: { ar: "خدمة العملاء", fr: "Support Client" },
};

const REPORT_CATALOG = [
  {
    key: "sales",
    arTitle: "تقرير المبيعات",
    frTitle: "Rapport des ventes",
    arDesc: "ملخص الطلبات غير الملغاة، القيم الإجمالية، رسوم التوصيل وتوزيع الولايات.",
    frDesc: "Synthèse des commandes non annulées, montants totaux, frais de livraison et répartition par wilaya.",
  },
  {
    key: "products",
    arTitle: "تقرير المنتجات",
    frTitle: "Rapport produits",
    arDesc: "أداء المبيعات حسب المنتج، الوحدات المباعة والملغاة، الإيرادات ومتوسط التقييم.",
    frDesc: "Performance par produit, unités vendues et annulées, revenus bruts et note moyenne.",
  },
  {
    key: "inventory",
    arTitle: "تقرير المخزون",
    frTitle: "Rapport des stocks",
    arDesc: "مستويات المخزون حسب SKU (المتوفر، المحجوز، القابل للبيع) وتنبيهات النفاد.",
    frDesc: "Niveaux de stock par SKU (en stock, réservé, disponible) et alertes de seuil bas.",
  },
  {
    key: "orders",
    arTitle: "تقرير الطلبات",
    frTitle: "Rapport des commandes",
    arDesc: "سجل الطلبات وحالاتها، نوع التوصيل، الدفع، وطلبيات الضيوف مقابل الحسابات.",
    frDesc: "Journal des commandes, statuts, modes de livraison, paiements et commandes invitées.",
  },
  {
    key: "delivery",
    arTitle: "تقرير التوصيل والشحن",
    frTitle: "Rapport de livraison",
    arDesc: "حالات الشحنات، شركات النقل، أرقام التتبع، الرسوم وحالة تحصيل COD.",
    frDesc: "Statuts d'expédition, transporteurs, numéros de suivi, frais et collecte COD.",
  },
  {
    key: "customers",
    arTitle: "تقرير العملاء",
    frTitle: "Rapport clients",
    arDesc: "دليل العملاء المسجلين، اللغة المفضلة، عدد الطلبات وإجمالي الإنفاق.",
    frDesc: "Répertoire clients, langue préférée, volume de commandes et dépenses cumulées.",
  },
  {
    key: "payments",
    arTitle: "تقرير المدفوعات",
    frTitle: "Rapport des paiements",
    arDesc: "محاولات الدفع، المزود، البيئة، حالة التحقق وحالة التسوية المحاسبية.",
    frDesc: "Tentatives de paiement, fournisseur, environnement, vérification et rapprochement.",
  },
  {
    key: "cod",
    arTitle: "تقرير الدفع عند الاستلام (COD)",
    frTitle: "Rapport COD",
    arDesc: "تتبع مبالغ COD المطلوبة والمحصلة من الناقل والمحوّلة إلى المتجر.",
    frDesc: "Suivi des montants COD demandés, collectés par le transporteur et reversés.",
  },
];

const BLOCKED_INTEGRATIONS_CANONICAL = [
  {
    code: "COURIER_APIS_PENDING_CONTRACTS_AND_CREDENTIALS",
    arLabel: "واجهات شركات التوصيل (Courier APIs)",
    frLabel: "APIs des transporteurs (Courier APIs)",
    arReason: "بانتظار توقيع العقود ومفاتيح الربط الرسمية — الإرسال اليدوي والتتبع متاحان.",
    frReason: "En attente des contrats et identifiants API — l'expédition et le suivi manuels sont actifs.",
  },
  {
    code: "WHATSAPP_EMAIL_SMS_CHANNELS_DISABLED",
    arLabel: "قنوات الإشعارات (Email / SMS / WhatsApp)",
    frLabel: "Canaux de notification (Email / SMS / WhatsApp)",
    arReason: "معطّلة مؤقتاً بانتظار مزودي الإرسال المعتمدين — يتم تسجيل الإشعارات في صندوق الصادر.",
    frReason: "Désactivés en attente de fournisseurs agréés — les événements sont journalisés en boîte d'envoi.",
  },
];

const ALLOWED_SETTING_KEYS = [
  {
    key: "store_identity",
    arTitle: "هوية المتجر",
    frTitle: "Identité de la boutique",
    arDesc: "الاسم التجاري، الشعار الوصفي والبيانات العامة الظاهرة للعملاء.",
    frDesc: "Nom commercial, signature éditoriale et informations publiques de la maison.",
  },
  {
    key: "store_contact",
    arTitle: "بيانات التواصل",
    frTitle: "Coordonnées de contact",
    arDesc: "البريد الإلكتروني للدعم، أرقام الهاتف وساعات العمل في الجزائر.",
    frDesc: "E-mail de support, numéros de téléphone et horaires d'ouverture en Algérie.",
  },
  {
    key: "storefront_locale",
    arTitle: "إعدادات اللغة الافتراضية",
    frTitle: "Langue par défaut de la boutique",
    arDesc: "اللغة الأساسية للواجهة (العربية RTL أو الفرنسية LTR).",
    frDesc: "Langue par défaut de la vitrine (Arabe RTL ou Français LTR).",
  },
  {
    key: "inventory_low_stock_threshold",
    arTitle: "عتبة تنبيه انخفاض المخزون",
    frTitle: "Seuil d'alerte de stock bas",
    arDesc: "الحد الأدنى للوحدات المتاحة قبل إظهار تنبيه انخفاض المخزون.",
    frDesc: "Nombre minimal d'unités disponibles avant déclenchement d'une alerte stock bas.",
  },
  {
    key: "cod_operational_policy",
    arTitle: "سياسة تشغيل الدفع عند الاستلام (COD)",
    frTitle: "Politique opérationnelle COD",
    arDesc: "قواعد التأكيد الهاتفي، مهلة الإلغاء وحدود طلبات COD.",
    frDesc: "Règles de confirmation téléphonique, délais d'annulation et limites COD.",
  },
];

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function t(locale, ar, fr) {
  return resolveLocale(locale) === "ar" ? ar : fr;
}

function can(actor, permission) {
  return hasPermission(actor, permission);
}

function canPublishCms(actor) {
  return Boolean(
    actor &&
      actor.isActive === true &&
      Array.isArray(actor.roles) &&
      (actor.roles.includes(ROLES.OWNER_SUPER_ADMIN) || actor.roles.includes(ROLES.ADMIN)),
  );
}

function safeInt(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.trunc(num);
}

function safeMoney(centimes, locale) {
  const safe = safeInt(centimes, 0);
  try {
    return formatDzdFromCentimes(safe, resolveLocale(locale));
  } catch {
    return resolveLocale(locale) === "ar" ? "0 د.ج" : "0 DA";
  }
}

function safeDate(value) {
  if (!value) return "—";
  const str = String(value);
  if (str.length >= 16 && str.includes("T")) {
    return `${str.slice(0, 10)} ${str.slice(11, 16)}`;
  }
  return str.slice(0, 19);
}

function normalizeList(input, ...keys) {
  if (Array.isArray(input)) return input;
  if (input && typeof input === "object") {
    for (const k of keys) {
      if (Array.isArray(input[k])) return input[k];
    }
    if (Array.isArray(input.rows)) return input.rows;
    if (Array.isArray(input.items)) return input.items;
    if (Array.isArray(input.data)) return input.data;
  }
  return [];
}

function statusTone(status) {
  const s = String(status || "").toUpperCase();
  if (
    [
      "ACTIVE",
      "APPROVED",
      "CONFIRMED",
      "DELIVERED",
      "PUBLISHED",
      "SUCCEEDED",
      "PAID",
      "REMITTED_TO_MERCHANT",
      "MATCHED",
      "SUCCESS",
      "ALLOW",
    ].includes(s)
  ) {
    return "success";
  }
  if (
    [
      "PENDING",
      "PENDING_CONFIRMATION",
      "PENDING_COLLECTION",
      "COLLECTED_BY_COURIER",
      "IN_TRANSIT",
      "OUT_FOR_DELIVERY",
      "AT_DESTINATION",
      "AVAILABLE_AT_STOP_DESK",
      "DRAFT",
      "PROCESSING",
      "READY_FOR_SHIPMENT",
      "REQUIRES_REVIEW",
      "CREATION_PENDING",
      "UNKNOWN",
    ].includes(s)
  ) {
    return "warning";
  }
  if (
    [
      "CANCELLED",
      "REJECTED",
      "HIDDEN",
      "FLAGGED",
      "FAILED",
      "DELIVERY_FAILED",
      "DELIVERY_ATTEMPT_FAILED",
      "CREATION_FAILED",
      "RETURNED",
      "RETURN_IN_PROGRESS",
      "MISMATCH",
      "MISSING_PROVIDER_TRANSACTION",
      "MISSING_LOCAL_TRANSACTION",
      "INACTIVE",
      "DENY",
      "ERROR",
      "LOW_STOCK",
      "OUT_OF_STOCK",
    ].includes(s)
  ) {
    return "danger";
  }
  return "neutral";
}

function renderStatusDot(status, labelOverride = null) {
  const tone = statusTone(status);
  const label = labelOverride || String(status || "—");
  return `<span class="aw-status aw-status--${tone}"><span class="aw-status-dot" aria-hidden="true"></span><span>${escapeHtml(label)}</span></span>`;
}

function renderRoleBadge(role, locale) {
  const meta = ROLE_LABELS[role];
  const label = meta ? t(locale, meta.ar, meta.fr) : String(role);
  const isOwner = role === ROLES.OWNER_SUPER_ADMIN;
  return `<span class="aw-badge ${isOwner ? "aw-badge--wine" : "aw-badge--stone"}" title="${escapeHtml(role)}">${escapeHtml(label)}</span>`;
}

/**
 * Crisp inline hairline SVG icons (16x16, 1.5px stroke, zero emojis).
 */
function icon(name) {
  const base =
    'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  switch (name) {
    case "dashboard":
      return `<svg ${base}><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>`;
    case "orders":
      return `<svg ${base}><path d="M6 2h12l2 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7l2-5z"/><path d="M4 7h16"/><path d="M10 11h4"/></svg>`;
    case "shipments":
      return `<svg ${base}><path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`;
    case "payments":
      return `<svg ${base}><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/></svg>`;
    case "products":
      return `<svg ${base}><path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.2"/></svg>`;
    case "inventory":
      return `<svg ${base}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05"/><path d="M12 22.08V12"/></svg>`;
    case "customers":
      return `<svg ${base}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;
    case "reviews":
      return `<svg ${base}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
    case "cms":
      return `<svg ${base}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`;
    case "reports":
      return `<svg ${base}><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`;
    case "staff":
      return `<svg ${base}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
    case "settings":
      return `<svg ${base}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
    case "audit":
      return `<svg ${base}><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`;
    case "alert":
      return `<svg ${base}><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
    case "upload":
      return `<svg ${base}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`;
    case "cube":
      return `<svg ${base}><path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>`;
    case "download":
      return `<svg ${base}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
    case "lock":
      return `<svg ${base}><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
    case "globe":
      return `<svg ${base}><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`;
    case "logout":
      return `<svg ${base}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`;
    case "plus":
      return `<svg ${base}><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`;
    case "check":
      return `<svg ${base}><polyline points="20 6 9 17 4 12"/></svg>`;
    case "x":
      return `<svg ${base}><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
    case "menu":
      return `<svg ${base}><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`;
    case "edit":
      return `<svg ${base}><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>`;
    case "archive":
      return `<svg ${base}><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5" rx="1"/><line x1="10" y1="12" x2="14" y2="12"/></svg>`;
    case "sparkles":
      return `<svg ${base}><path d="m12 3 1.8 4.9L18.7 9.7l-4.9 1.8L12 16.4l-1.8-4.9-4.9-1.8 4.9-1.8L12 3Z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/></svg>`;
    case "trash":
      return `<svg ${base}><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`;
    default:
      return `<svg ${base}><circle cx="12" cy="12" r="4"/></svg>`;
  }
}

const ADMIN_LUXURY_STYLES = `
  :root {
    --aw-base: #EFE7DF;
    --aw-porcelain: #EFE7DF;
    --aw-ivory: #F5EFE8;
    --aw-surface: #EFE7DF;
    --aw-surface-alt: #E7DDD3;
    --aw-wine: #5A1830;
    --aw-wine-hover: #461124;
    --aw-wine-soft: rgba(90, 24, 48, 0.10);
    --aw-wine-border: rgba(90, 24, 48, 0.28);
    --aw-gold: #C59A4B;
    --aw-gold-hover: #B28638;
    --aw-gold-ink: #241418;
    --aw-stone: #C5B2A7;
    --aw-border: rgba(74, 29, 45, 0.11);
    --aw-espresso: #322325;
    --aw-muted: #5F4D49;
    --aw-champagne: #E4D0AE;
    --aw-champagne-soft: rgba(197, 154, 75, 0.18);
    --aw-topbar-bg: rgba(239, 231, 223, 0.92);
    --aw-table-hover: rgba(90, 24, 48, 0.05);
    --aw-success: #245B3E;
    --aw-success-soft: rgba(36, 91, 62, 0.12);
    --aw-warning: #7D5211;
    --aw-warning-soft: rgba(197, 154, 75, 0.2);
    --aw-danger: #8E2525;
    --aw-danger-soft: rgba(142, 37, 37, 0.11);
    --aw-shadow-raised: 10px 10px 22px rgba(74, 29, 45, 0.14), -8px -8px 20px rgba(255, 253, 250, 0.92);
    --aw-shadow-raised-sm: 6px 6px 14px rgba(74, 29, 45, 0.13), -5px -5px 12px rgba(255, 253, 250, 0.88);
    --aw-shadow-inset: inset 5px 5px 10px rgba(74, 29, 45, 0.14), inset -4px -4px 10px rgba(255, 253, 250, 0.88);
    --aw-shadow-pressed: inset 4px 4px 9px rgba(74, 29, 45, 0.2), inset -3px -3px 8px rgba(255, 253, 250, 0.78);
    --aw-btn-wine-shadow: 6px 6px 14px rgba(74, 29, 45, 0.28), -4px -4px 12px rgba(255, 253, 250, 0.82);
    --aw-btn-wine-pressed: inset 4px 4px 9px rgba(24, 5, 12, 0.55), inset -3px -3px 7px rgba(154, 62, 94, 0.3);
    --aw-btn-gold-shadow: 6px 6px 14px rgba(74, 29, 45, 0.2), -4px -4px 12px rgba(255, 253, 250, 0.86);
    --aw-btn-gold-pressed: inset 4px 4px 9px rgba(102, 73, 20, 0.45), inset -3px -3px 7px rgba(247, 224, 170, 0.45);
    --aw-ink-on-wine: #FFFCF8;
  }

  html[data-theme="dark"] {
    --aw-base: #1B1216;
    --aw-porcelain: #1B1216;
    --aw-ivory: #21161B;
    --aw-surface: #1B1216;
    --aw-surface-alt: #24181D;
    --aw-wine: #A84B6B;
    --aw-wine-hover: #BF5D7F;
    --aw-wine-soft: rgba(168, 75, 107, 0.18);
    --aw-wine-border: rgba(228, 196, 139, 0.26);
    --aw-gold: #E4C48B;
    --aw-gold-hover: #F0D5A2;
    --aw-gold-ink: #1B1216;
    --aw-stone: #5A454C;
    --aw-border: rgba(228, 196, 139, 0.12);
    --aw-espresso: #F4EEE7;
    --aw-muted: #C2B2A9;
    --aw-champagne: #4B3B2B;
    --aw-champagne-soft: rgba(228, 196, 139, 0.14);
    --aw-topbar-bg: rgba(27, 18, 22, 0.92);
    --aw-table-hover: rgba(168, 75, 107, 0.1);
    --aw-success: #7DB874;
    --aw-success-soft: rgba(125, 184, 116, 0.16);
    --aw-warning: #E4C48B;
    --aw-warning-soft: rgba(228, 196, 139, 0.16);
    --aw-danger: #F08B8B;
    --aw-danger-soft: rgba(240, 139, 139, 0.16);
    --aw-shadow-raised: 10px 10px 22px rgba(0, 0, 0, 0.62), -6px -6px 16px rgba(100, 40, 62, 0.22);
    --aw-shadow-raised-sm: 6px 6px 14px rgba(0, 0, 0, 0.56), -4px -4px 11px rgba(100, 40, 62, 0.2);
    --aw-shadow-inset: inset 5px 5px 12px rgba(0, 0, 0, 0.65), inset -3px -3px 8px rgba(143, 45, 80, 0.18);
    --aw-shadow-pressed: inset 5px 5px 12px rgba(0, 0, 0, 0.72), inset -3px -3px 8px rgba(143, 45, 80, 0.2);
    --aw-btn-wine-shadow: 6px 6px 15px rgba(0, 0, 0, 0.6), -4px -4px 10px rgba(143, 45, 80, 0.24);
    --aw-btn-wine-pressed: inset 4px 4px 10px rgba(0, 0, 0, 0.68), inset -3px -3px 7px rgba(191, 93, 127, 0.24);
    --aw-btn-gold-shadow: 6px 6px 15px rgba(0, 0, 0, 0.58), -4px -4px 10px rgba(228, 196, 139, 0.16);
    --aw-btn-gold-pressed: inset 4px 4px 9px rgba(96, 70, 22, 0.55), inset -2px -2px 6px rgba(255, 240, 200, 0.35);
    --aw-ink-on-wine: #FFFCF8;
  }

  .aw-body {
    margin: 0;
    overflow-x: clip;
    background: var(--aw-base);
    color: var(--aw-espresso);
    font-family: var(--font-ar, "IBM Plex Sans Arabic", "Inter", system-ui, -apple-system, sans-serif);
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .aw-body *, .aw-body *::before, .aw-body *::after { box-sizing: border-box; }
  .aw-body :is(a, button, input, select, textarea, summary):focus-visible {
    outline: 2px solid var(--aw-gold);
    outline-offset: 2px;
  }
  .aw-skip-link {
    position: absolute;
    inset-inline-start: 16px;
    inset-block-start: -48px;
    z-index: 100;
    padding: 10px 16px;
    border-radius: 10px;
    background: var(--aw-wine);
    color: var(--aw-ink-on-wine);
    font-size: 0.875rem;
    font-weight: 600;
    text-decoration: none;
    transition: inset-block-start 160ms ease;
  }
  .aw-skip-link:focus { inset-block-start: 16px; }

  /* Login Page — Deep Sculpted Neumorphism */
  .aw-admin-login-page {
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 24px;
    background: var(--aw-base);
  }
  .aw-login-shell { width: 100%; max-width: 450px; }
  .aw-login-card {
    background: var(--aw-surface);
    border: 1px solid var(--aw-border);
    border-radius: 24px;
    padding: 38px 34px;
    box-shadow: var(--aw-shadow-raised);
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .aw-login-logo-wrap { display: flex; align-items: center; justify-content: center; padding: 4px 0 2px; background: transparent; border: none; box-shadow: none; }
  .aw-brand-logo { display: block; object-fit: contain; flex-shrink: 0; background: transparent; border: none; box-shadow: none; padding: 0; }
  .aw-brand-logo--login { height: 64px; width: auto; max-width: 220px; }
  .aw-brand-logo--sidebar { height: 46px; width: auto; max-width: 184px; }
  .aw-login-title {
    margin: 0;
    font-size: 1.48rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--aw-espresso);
    line-height: 1.25;
  }
  .aw-login-subtitle { margin: 0; font-size: 0.9rem; color: var(--aw-muted); }
  .aw-login-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    padding-top: 16px;
    border-top: 1px solid var(--aw-border);
    font-size: 0.875rem;
  }

  /* Admin Shell */
  .aw-admin-layout {
    min-height: 100vh;
    display: grid;
    grid-template-columns: 274px minmax(0, 1fr);
    background: var(--aw-base);
  }
  .aw-sidebar {
    background: var(--aw-surface);
    border-inline-end: 1px solid var(--aw-border);
    box-shadow: var(--aw-shadow-raised);
    padding: 24px 16px 20px;
    display: flex;
    flex-direction: column;
    gap: 22px;
    position: sticky;
    inset-block-start: 0;
    height: 100vh;
    overflow-y: auto;
    z-index: 30;
  }
  .aw-sidebar-brand {
    padding: 0 8px 16px;
    border-bottom: 1px solid var(--aw-border);
  }
  .aw-brand-lockup {
    display: flex;
    align-items: center;
    gap: 12px;
    text-decoration: none;
    color: var(--aw-espresso);
  }
  .aw-brand-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .aw-brand-title { font-size: 0.95rem; font-weight: 700; letter-spacing: 0.04em; color: var(--aw-wine); }
  .aw-brand-sub { font-size: 0.78rem; color: var(--aw-muted); }
  .aw-sidebar-nav { display: flex; flex-direction: column; gap: 20px; flex: 1; }
  .aw-nav-group { display: flex; flex-direction: column; gap: 6px; }
  .aw-nav-group-label {
    padding: 0 12px 4px;
    font-size: 0.73rem;
    font-weight: 700;
    color: var(--aw-gold);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .aw-nav-link {
    display: flex;
    align-items: center;
    gap: 11px;
    min-height: 44px;
    padding: 8px 14px;
    border-radius: 14px;
    border: 1px solid transparent;
    color: var(--aw-espresso);
    text-decoration: none;
    font-size: 0.89rem;
    font-weight: 500;
    transition: transform 150ms ease, box-shadow 150ms ease, color 150ms ease, background-color 150ms ease;
  }
  .aw-nav-link:hover {
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-raised-sm);
    color: var(--aw-wine);
  }
  .aw-nav-link.is-active,
  .aw-nav-link[aria-current="page"] {
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    border-color: var(--aw-wine-border);
    color: var(--aw-wine);
    font-weight: 700;
  }
  html[data-theme="dark"] .aw-nav-link.is-active,
  html[data-theme="dark"] .aw-nav-link[aria-current="page"] {
    color: var(--aw-gold);
  }
  .aw-nav-icon { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; opacity: 0.9; }
  .aw-nav-link[aria-current="page"] .aw-nav-icon { opacity: 1; }
  .aw-sidebar-footer {
    padding-top: 16px;
    border-top: 1px solid var(--aw-border);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .aw-actor-card {
    padding: 14px;
    border-radius: 16px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    border: 1px solid var(--aw-border);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .aw-actor-name { font-size: 0.875rem; font-weight: 600; color: var(--aw-espresso); }
  .aw-actor-email { font-size: 0.78rem; color: var(--aw-muted); word-break: break-all; }
  .aw-actor-roles { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
  .aw-sidebar-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }

  /* Topbar & Main Content */
  .aw-admin-content { min-width: 0; display: flex; flex-direction: column; background: var(--aw-base); }
  .aw-topbar {
    position: sticky;
    inset-block-start: 0;
    z-index: 20;
    background: var(--aw-topbar-bg);
    backdrop-filter: blur(10px);
    border-bottom: 1px solid var(--aw-border);
    box-shadow: var(--aw-shadow-raised-sm);
    padding: 16px 32px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .aw-topbar-heading { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .aw-page-title {
    margin: 0;
    font-size: 1.35rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--aw-espresso);
    line-height: 1.25;
  }
  .aw-topbar-subtitle { margin: 0; font-size: 0.82rem; color: var(--aw-muted); }
  .aw-topbar-meta { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
  .aw-main {
    width: 100%;
    max-width: 1440px;
    margin-inline: auto;
    padding: 28px 32px 52px;
    display: flex;
    flex-direction: column;
    gap: 26px;
  }
  .aw-section { display: flex; flex-direction: column; gap: 18px; }
  .aw-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; }

  /* Sculpted KPI Cards */
  .aw-kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(235px, 1fr));
    gap: 18px;
  }
  .aw-kpi-card {
    background: var(--aw-surface);
    border: 1px solid var(--aw-border);
    border-radius: 20px;
    padding: 22px;
    box-shadow: var(--aw-shadow-raised);
    display: flex;
    flex-direction: column;
    gap: 12px;
    transition: transform 180ms ease, box-shadow 180ms ease;
  }
  .aw-kpi-card:hover { transform: translateY(-2px); }
  .aw-kpi-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .aw-kpi-label { font-size: 0.82rem; font-weight: 600; color: var(--aw-muted); }
  .aw-kpi-icon {
    width: 38px;
    height: 38px;
    border-radius: 12px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    color: var(--aw-wine);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  html[data-theme="dark"] .aw-kpi-icon { color: var(--aw-gold); }
  .aw-kpi-value {
    font-size: 1.65rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    color: var(--aw-espresso);
    line-height: 1.15;
  }
  .aw-kpi-value small { font-size: 0.85rem; font-weight: 500; color: var(--aw-muted); }
  .aw-kpi-sub {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px 14px;
    padding-top: 12px;
    border-top: 1px solid var(--aw-border);
    font-size: 0.8rem;
    color: var(--aw-muted);
    font-variant-numeric: tabular-nums;
  }
  .aw-kpi-sub strong { color: var(--aw-espresso); font-weight: 600; }

  /* Sculpted Cards & Headers */
  .aw-card {
    background: var(--aw-surface);
    border: 1px solid var(--aw-border);
    border-radius: 22px;
    padding: 26px;
    box-shadow: var(--aw-shadow-raised);
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .aw-card--subtle { background: var(--aw-surface); box-shadow: var(--aw-shadow-raised-sm); }
  .aw-card--alert { border-color: var(--aw-wine-border); }
  .aw-card-header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 14px 20px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--aw-border);
  }
  .aw-card-header h2, .aw-card-header h3 {
    margin: 0;
    font-size: 1.1rem;
    font-weight: 700;
    letter-spacing: -0.015em;
    color: var(--aw-espresso);
    line-height: 1.3;
  }
  .aw-card-header p { margin: 4px 0 0; font-size: 0.86rem; }
  .aw-card-title-row { display: inline-flex; align-items: center; gap: 10px; color: var(--aw-wine); }
  html[data-theme="dark"] .aw-card-title-row { color: var(--aw-gold); }
  .aw-card-title-row h2, .aw-card-title-row h3 { color: var(--aw-espresso); }

  /* Quick Links & Alerts */
  .aw-quick-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(215px, 1fr)); gap: 14px; }
  .aw-quick-link {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 12px 14px;
    border-radius: 16px;
    border: 1px solid var(--aw-border);
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-raised-sm);
    color: var(--aw-espresso);
    text-decoration: none;
    font-size: 0.875rem;
    font-weight: 600;
    transition: transform 150ms ease, box-shadow 150ms ease, color 150ms ease;
  }
  .aw-quick-link:hover { transform: translateY(-2px); color: var(--aw-wine); }
  .aw-quick-link:active { box-shadow: var(--aw-shadow-pressed); transform: translateY(0); }
  html[data-theme="dark"] .aw-quick-link:hover { color: var(--aw-gold); }
  .aw-quick-link-icon {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    color: var(--aw-wine);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  html[data-theme="dark"] .aw-quick-link-icon { color: var(--aw-gold); }
  .aw-alert-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
  .aw-alert-item {
    padding: 14px 16px;
    border-radius: 16px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    border: 1px solid var(--aw-border);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .aw-alert-item-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
  .aw-alert-item p { margin: 0; font-size: 0.84rem; }

  /* Sculpted Tables & Empty States */
  .aw-table-wrap {
    width: 100%;
    overflow-x: auto;
    border-radius: 18px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    border: 1px solid var(--aw-border);
    padding: 6px;
  }
  .aw-table { width: 100%; border-collapse: collapse; text-align: start; font-size: 0.875rem; background: transparent; }
  .aw-table th {
    padding: 13px 16px;
    background: var(--aw-surface-alt);
    color: var(--aw-muted);
    font-size: 0.78rem;
    font-weight: 700;
    border-bottom: 1px solid var(--aw-border);
    white-space: nowrap;
  }
  html[data-theme="dark"] .aw-table th { color: var(--aw-gold); }
  .aw-table td {
    padding: 14px 16px;
    border-bottom: 1px solid var(--aw-border);
    vertical-align: middle;
    color: var(--aw-espresso);
  }
  .aw-table tbody tr:last-child td { border-bottom: none; }
  .aw-table tbody tr:hover td { background: var(--aw-table-hover); }
  .aw-num { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .aw-cell-primary { font-weight: 600; color: var(--aw-espresso); }
  .aw-cell-secondary { font-size: 0.78rem; color: var(--aw-muted); margin-top: 2px; }
  .aw-actions-cell { white-space: nowrap; }
  .aw-comment-cell { max-width: 320px; }
  .aw-empty-cell { padding: 40px 24px !important; text-align: center; background: transparent !important; }
  .aw-empty-state { max-width: 420px; margin: 0 auto; display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .aw-empty-icon {
    width: 48px;
    height: 48px;
    border-radius: 14px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-raised-sm);
    border: 1px solid var(--aw-border);
    color: var(--aw-wine);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 4px;
  }
  html[data-theme="dark"] .aw-empty-icon { color: var(--aw-gold); }
  .aw-empty-title { margin: 0; font-size: 0.94rem; font-weight: 600; color: var(--aw-espresso); }
  .aw-empty-desc { margin: 0; font-size: 0.83rem; color: var(--aw-muted); }

  /* Tactile Buttons, Badges, Status & Notices */
  .aw-muted { color: var(--aw-muted); }
  .aw-link { display: inline-flex; align-items: center; gap: 6px; color: var(--aw-wine); text-decoration: none; font-weight: 600; }
  html[data-theme="dark"] .aw-link { color: var(--aw-gold); }
  .aw-link:hover { text-decoration: underline; text-underline-offset: 3px; }
  .aw-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 18px;
    border-radius: 14px;
    border: 1px solid transparent;
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    transition: transform 140ms ease, box-shadow 140ms ease, background-color 140ms ease, color 140ms ease;
  }
  .aw-btn--sm { min-height: 38px; padding: 0 14px; font-size: 0.82rem; border-radius: 12px; }
  .aw-btn--xs { min-height: 32px; padding: 0 11px; font-size: 0.78rem; border-radius: 10px; }
  .aw-btn--full { width: 100%; }
  .aw-btn--primary {
    background: linear-gradient(145deg, #6B1F3A, #5A1830);
    color: var(--aw-ink-on-wine);
    box-shadow: var(--aw-btn-wine-shadow);
    border-color: rgba(197, 154, 75, 0.25);
  }
  .aw-btn--primary:hover:not(:disabled) { background: linear-gradient(145deg, #7A2544, #4D1429); transform: translateY(-1px); }
  .aw-btn--primary:active:not(:disabled) { box-shadow: var(--aw-btn-wine-pressed); transform: translateY(1px); }
  .aw-btn--gold {
    background: linear-gradient(145deg, #D3A85A, #C59A4B);
    color: var(--aw-gold-ink);
    box-shadow: var(--aw-btn-gold-shadow);
  }
  .aw-btn--gold:hover:not(:disabled) { background: linear-gradient(145deg, #DFB66A, #B98D3E); transform: translateY(-1px); }
  .aw-btn--gold:active:not(:disabled) { box-shadow: var(--aw-btn-gold-pressed); transform: translateY(1px); }
  .aw-btn--soft {
    background: var(--aw-surface);
    border-color: var(--aw-border);
    box-shadow: var(--aw-shadow-raised-sm);
    color: var(--aw-espresso);
  }
  .aw-btn--soft:hover:not(:disabled) { color: var(--aw-wine); transform: translateY(-1px); }
  .aw-btn--soft:active:not(:disabled) { box-shadow: var(--aw-shadow-pressed); transform: translateY(0); }
  html[data-theme="dark"] .aw-btn--soft:hover:not(:disabled) { color: var(--aw-gold); }
  .aw-btn--ghost {
    background: var(--aw-surface);
    border-color: var(--aw-border);
    box-shadow: var(--aw-shadow-raised-sm);
    color: var(--aw-espresso);
  }
  .aw-btn--ghost:hover:not(:disabled) { color: var(--aw-wine); }
  .aw-btn--ghost:active:not(:disabled) { box-shadow: var(--aw-shadow-pressed); }
  .aw-btn--danger {
    background: var(--aw-danger-soft);
    border-color: rgba(142, 37, 37, 0.28);
    box-shadow: var(--aw-shadow-raised-sm);
    color: var(--aw-danger);
  }
  .aw-btn--danger:hover:not(:disabled) { background: var(--aw-danger); color: #FFFCF8; }
  .aw-btn--danger:active:not(:disabled) { box-shadow: var(--aw-shadow-pressed); }
  .aw-btn:disabled { opacity: 0.5; cursor: not-allowed; }

  .aw-badge-list { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .aw-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 11px;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 600;
    border: 1px solid var(--aw-border);
    box-shadow: var(--aw-shadow-raised-sm);
  }
  .aw-badge--wine { background: var(--aw-wine-soft); border-color: var(--aw-wine-border); color: var(--aw-wine); }
  html[data-theme="dark"] .aw-badge--wine { color: var(--aw-gold); }
  .aw-badge--stone { background: var(--aw-surface); color: var(--aw-espresso); }
  .aw-badge--success { background: var(--aw-success-soft); color: var(--aw-success); }
  .aw-badge--warning { background: var(--aw-warning-soft); color: var(--aw-warning); }
  .aw-badge--danger { background: var(--aw-danger-soft); color: var(--aw-danger); }

  .aw-status { display: inline-flex; align-items: center; gap: 7px; font-size: 0.8rem; font-weight: 600; white-space: nowrap; }
  .aw-status-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--aw-stone); flex-shrink: 0; }
  .aw-status--success { color: var(--aw-success); }
  .aw-status--success .aw-status-dot { background: var(--aw-success); }
  .aw-status--warning { color: var(--aw-warning); }
  .aw-status--warning .aw-status-dot { background: var(--aw-gold); }
  .aw-status--danger { color: var(--aw-danger); }
  .aw-status--danger .aw-status-dot { background: var(--aw-danger); }

  .aw-code-tag {
    display: inline-block;
    padding: 3px 9px;
    border-radius: 8px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    border: 1px solid var(--aw-border);
    font-size: 0.75rem;
    color: var(--aw-espresso);
  }
  .aw-notice {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    padding: 18px 22px;
    border-radius: 18px;
    border: 1px solid var(--aw-border);
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-raised-sm);
  }
  .aw-notice--wine { border-color: var(--aw-wine-border); color: var(--aw-wine); }
  html[data-theme="dark"] .aw-notice--wine { color: var(--aw-gold); }
  .aw-notice--wine strong { color: var(--aw-espresso); }
  .aw-notice p { margin: 4px 0 0; font-size: 0.85rem; }

  /* Deeply Inset Sculpted Forms, Inputs & Fieldsets */
  .aw-form { display: flex; flex-direction: column; gap: 18px; }
  .aw-form--compact { gap: 10px; padding-top: 10px; }
  .aw-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .aw-field { display: flex; flex-direction: column; gap: 7px; }
  .aw-label { font-size: 0.83rem; font-weight: 600; color: var(--aw-espresso); }
  .aw-input, .aw-select, .aw-textarea {
    width: 100%;
    min-height: 44px;
    padding: 10px 14px;
    border-radius: 14px;
    border: 1px solid var(--aw-border);
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    color: var(--aw-espresso);
    font: inherit;
    font-size: 0.9rem;
    transition: border-color 150ms ease, box-shadow 150ms ease;
  }
  .aw-input::placeholder, .aw-textarea::placeholder { color: var(--aw-muted); opacity: 0.85; }
  .aw-input:focus, .aw-select:focus, .aw-textarea:focus { border-color: var(--aw-gold); }
  .aw-input--sm, .aw-select--sm { min-height: 38px; padding: 7px 11px; font-size: 0.84rem; width: auto; }
  .aw-input--xs { min-height: 34px; padding: 5px 9px; font-size: 0.8rem; width: 108px; }
  .aw-textarea { min-height: 96px; resize: vertical; }
  .aw-code-input, .aw-code-block { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.8rem; }
  .aw-code-block {
    margin: 0;
    padding: 14px;
    border-radius: 14px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    border: 1px solid var(--aw-border);
    overflow-x: auto;
  }
  .aw-fieldset {
    border: 1px solid var(--aw-border);
    border-radius: 18px;
    padding: 16px 18px;
    margin: 0;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-raised-sm);
  }
  .aw-size-grid { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
  .aw-size-chip, .aw-checkbox-inline { display: inline-flex; align-items: center; gap: 7px; font-size: 0.85rem; cursor: pointer; color: var(--aw-espresso); }
  .aw-size-chip {
    padding: 8px 14px;
    border-radius: 12px;
    border: 1px solid var(--aw-border);
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-raised-sm);
    font-weight: 600;
  }
  .aw-size-chip:has(input:checked) {
    box-shadow: var(--aw-shadow-inset);
    border-color: var(--aw-gold);
    color: var(--aw-wine);
  }
  html[data-theme="dark"] .aw-size-chip:has(input:checked) { color: var(--aw-gold); }
  .aw-filter-bar, .aw-inline-form, .aw-report-actions, .aw-form-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .aw-media-section { display: flex; flex-direction: column; gap: 14px; }
  .aw-subsection-title { margin: 0; font-size: 0.96rem; font-weight: 700; color: var(--aw-espresso); }
  .aw-dropzone {
    padding: 20px;
    border-radius: 18px;
    border: 1.5px dashed var(--aw-gold);
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
  }
  .aw-dropzone-inner { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
  .aw-report-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 18px; }
  .aw-role-check-list { display: flex; flex-wrap: wrap; gap: 10px 16px; margin-top: 8px; }
  .aw-form-feedback {
    padding: 12px 16px;
    border-radius: 14px;
    border: 1px solid rgba(142, 37, 37, 0.3);
    background: var(--aw-danger-soft);
    color: var(--aw-danger);
    font-size: 0.86rem;
  }

  /* Segmented Model Mode Toggle & Multi-Color Swatch Builder */
  .aw-model-mode-bar { display: flex; flex-direction: column; gap: 10px; }
  .aw-segmented-toggle {
    display: inline-grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    padding: 6px;
    border-radius: 16px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    border: 1px solid var(--aw-border);
    max-width: 480px;
  }
  .aw-segmented-btn {
    min-height: 40px;
    padding: 8px 14px;
    border-radius: 12px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--aw-muted);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
    transition: box-shadow 150ms ease, background-color 150ms ease, color 150ms ease;
  }
  .aw-segmented-btn.is-active,
  .aw-segmented-btn[aria-pressed="true"] {
    background: linear-gradient(145deg, #6B1F3A, #5A1830);
    color: #FFFCF8;
    box-shadow: var(--aw-btn-wine-shadow);
    border-color: rgba(197, 154, 75, 0.3);
  }
  .aw-color-palette-builder { display: flex; flex-direction: column; gap: 14px; }
  .aw-color-rows { display: flex; flex-direction: column; gap: 10px; }
  .aw-color-row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr) auto;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 14px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-raised-sm);
    border: 1px solid var(--aw-border);
  }
  .aw-color-row-swatch { display: inline-flex; align-items: center; gap: 8px; }

  /* Boutique Manager View */
  .aw-boutique-room-grid { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 20px; align-items: start; }
  .aw-boutique-room-preview {
    border-radius: 18px;
    overflow: hidden;
    aspect-ratio: 16 / 10;
    background: var(--aw-surface-alt);
    box-shadow: var(--aw-shadow-inset);
    border: 1px solid var(--aw-border);
  }
  .aw-boutique-room-preview img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .aw-boutique-items-list { display: flex; flex-direction: column; gap: 16px; }
  .aw-boutique-item-card {
    padding: 18px;
    border-radius: 18px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-raised-sm);
    border: 1px solid var(--aw-border);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .aw-boutique-item-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--aw-border);
  }
  .aw-boutique-item-controls {
    display: grid;
    grid-template-columns: 110px minmax(180px, 1fr);
    gap: 12px;
  }
  .aw-boutique-media-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
  .aw-boutique-media-box {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 12px;
    border-radius: 14px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    border: 1px solid var(--aw-border);
  }
  .aw-boutique-thumb {
    width: 64px;
    height: 84px;
    border-radius: 10px;
    object-fit: cover;
    background: var(--aw-surface-alt);
    flex-shrink: 0;
    border: 1px solid var(--aw-border);
  }
  .aw-boutique-thumb--hanger { object-fit: contain; padding: 4px; }
  .aw-boutique-media-inputs { display: flex; flex-direction: column; gap: 8px; min-width: 0; flex: 1; }
  .aw-neo-switch {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--aw-espresso);
  }
  .aw-neo-switch input {
    appearance: none;
    -webkit-appearance: none;
    width: 48px;
    height: 26px;
    border-radius: 999px;
    background: var(--aw-surface);
    box-shadow: var(--aw-shadow-inset);
    border: 1px solid var(--aw-border);
    position: relative;
    cursor: pointer;
    transition: background-color 180ms ease;
    flex-shrink: 0;
  }
  .aw-neo-switch input::after {
    content: "";
    position: absolute;
    top: 3px;
    inset-inline-start: 3px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--aw-muted);
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.25);
    transition: transform 180ms ease, background-color 180ms ease;
  }
  .aw-neo-switch input:checked {
    background: var(--aw-wine);
    border-color: var(--aw-gold);
  }
  .aw-neo-switch input:checked::after {
    transform: translateX(22px);
    background: #E4C48B;
  }
  html[dir="rtl"] .aw-neo-switch input:checked::after {
    transform: translateX(-22px);
  }

  @media (max-width: 1024px) {
    .aw-admin-layout { grid-template-columns: 1fr; }
    .aw-grid-2, .aw-form-grid, .aw-boutique-room-grid, .aw-boutique-media-grid { grid-template-columns: 1fr; }
    .aw-topbar, .aw-main { padding-inline: 18px; }
  }
  @media (max-width: 768px) {
    .aw-input, .aw-select, .aw-textarea, .aw-input--sm, .aw-select--sm, .aw-input--xs {
      font-size: 16px;
      min-height: 44px;
    }
    .aw-btn, .aw-btn--sm, .aw-btn--xs { min-height: 44px; }
    .aw-color-row { grid-template-columns: 1fr; }
    .aw-boutique-item-controls { grid-template-columns: 1fr; }
  }
  @media (max-width: 640px) {
    .aw-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .aw-kpi-card { padding: 14px 12px; border-radius: 16px; }
    .aw-kpi-value { font-size: 1.2rem; }
    .aw-topbar { padding: 12px 14px; }
    .aw-main { padding: 16px 12px 44px; gap: 16px; }
    .aw-card { padding: 18px 14px; border-radius: 18px; }
    .aw-segmented-toggle { grid-template-columns: 1fr; max-width: 100%; }
  }
  @media (prefers-reduced-motion: reduce) {
    .aw-body * { transition-duration: 0.01ms !important; }
  }
`;

function renderEmptyRow(colspan, iconName, title, subtitle = "") {
  return `<tr><td colspan="${colspan}" class="aw-empty-cell">
    <div class="aw-empty-state">
      <span class="aw-empty-icon">${icon(iconName)}</span>
      <p class="aw-empty-title">${escapeHtml(title)}</p>
      ${subtitle ? `<p class="aw-empty-desc">${escapeHtml(subtitle)}</p>` : ""}
    </div>
  </td></tr>`;
}

// ---------------------------------------------------------------------------
// 1. Admin Login Page
// ---------------------------------------------------------------------------

export function renderAdminLoginPage({ locale = "ar", csrfToken = "" } = {}) {
  const loc = resolveLocale(locale);
  const dir = getDirection(loc);
  const otherLocale = loc === "ar" ? "fr" : "ar";

  return `<!DOCTYPE html>
<html lang="${loc}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="csrf-token" content="${escapeHtml(csrfToken)}" />
  <title>${escapeHtml(t(loc, "تسجيل دخول الإدارة — عفاف الأصلي", "Connexion Administration — AFAF EL ASLI"))}</title>
  <script src="/assets/theme-init.js?v=12"></script>
  <link rel="stylesheet" href="/assets/atelier-wine-v2.css?v=12" />
  <style>${ADMIN_LUXURY_STYLES}</style>
  <script src="/assets/atelier-client.js?v=12" defer></script>
</head>
<body class="aw-body aw-admin-login-page">
  <main class="aw-login-shell" aria-label="${escapeHtml(t(loc, "بوابة الإدارة", "Portail d'administration"))}">
    <section class="aw-login-card">
      <div class="aw-login-logo-wrap">
        <img class="aw-brand-logo aw-brand-logo--login" src="${BRAND_LOGO_URL}" alt="AFAF EL ASLI" />
      </div>
      <h1 class="aw-login-title">${escapeHtml(t(loc, "دخول فريق الإدارة", "Accès Équipe & Direction"))}</h1>

      <p class="aw-muted aw-login-subtitle">
        ${escapeHtml(
          t(
            loc,
            "تسجيل دخول آمن محمي بصلاحيات الأدوار الستة (RBAC) وسجل التدقيق غير القابل للتعديل.",
            "Authentification sécurisée protégée par contrôle d'accès à 6 rôles (RBAC) et journal d'audit immuable.",
          ),
        )}
      </p>

      <div class="aw-form-feedback" data-login-feedback role="alert" aria-live="polite" hidden></div>

      <form class="aw-form" method="post" action="/api/auth/login" data-admin-login-form data-redirect="/admin/dashboard?locale=${loc}">
        <input type="hidden" name="csrfToken" value="${escapeHtml(csrfToken)}" />
        <div class="aw-field">
          <label class="aw-label" for="admin-login-email">${escapeHtml(t(loc, "البريد الإلكتروني المهني", "Adresse e-mail professionnelle"))}</label>
          <input
            id="admin-login-email"
            class="aw-input"
            type="email"
            name="email"
            autocomplete="username"
            required
            placeholder="owner@afaf-el-asli.dz"
          />
        </div>
        <div class="aw-field">
          <label class="aw-label" for="admin-login-password">${escapeHtml(t(loc, "كلمة المرور", "Mot de passe"))}</label>
          <input
            id="admin-login-password"
            class="aw-input"
            type="password"
            name="password"
            autocomplete="current-password"
            required
          />
        </div>
        <button type="submit" class="aw-btn aw-btn--primary aw-btn--full">
          ${icon("lock")}
          <span>${escapeHtml(t(loc, "تسجيل الدخول إلى لوحة التحكم", "Se connecter au Back-Office"))}</span>
        </button>
      </form>

      <div class="aw-login-footer">
        <a class="aw-link" href="/admin/login?locale=${otherLocale}">
          ${icon("globe")}
          <span>${loc === "ar" ? "Français" : "العربية"}</span>
        </a>
        <button type="button" class="aw-btn aw-btn--soft aw-btn--xs theme-toggle-btn" data-theme-toggle aria-label="${escapeHtml(t(loc, "تبديل الوضع الداكن والفاتح", "Basculer mode sombre / clair"))}">
          <svg class="theme-icon-moon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
          <svg class="theme-icon-sun" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
          <span>${escapeHtml(t(loc, "المظهر", "Thème"))}</span>
        </button>
        <a class="aw-link" href="/${loc}">${escapeHtml(t(loc, "العودة إلى المتجر", "Retour à la boutique"))}</a>
      </div>
    </section>
  </main>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// 2. Admin Shell (Light Architectural Sidebar Rail #FFFCF8 + 3 Nav Groups)
// ---------------------------------------------------------------------------

export function renderAdminShell({
  locale = "ar",
  activeNav = "dashboard",
  title = "",
  actor = null,
  csrfToken = "",
  contentHtml = "",
} = {}) {
  const loc = resolveLocale(locale);
  const dir = getDirection(loc);
  const otherLocale = loc === "ar" ? "fr" : "ar";
  const resolvedTitle = title || t(loc, "لوحة المؤشرات", "Tableau de bord");

  const navGroups = [
    {
      id: "operations",
      ar: "العمليات",
      fr: "Operations",
      items: [
        { key: "dashboard", href: `/admin/dashboard?locale=${loc}`, ar: "لوحة المؤشرات", fr: "Tableau de bord", icon: "dashboard", perm: PERMISSIONS.DASHBOARD_VIEW },
        { key: "orders", href: `/admin/orders?locale=${loc}`, ar: "الطلبات وCOD", fr: "Commandes", icon: "orders", perm: PERMISSIONS.ORDERS_READ },
        { key: "shipments", href: `/admin/shipments?locale=${loc}`, ar: "الشحن والتوصيل", fr: "Expéditions", icon: "shipments", perm: PERMISSIONS.ORDERS_READ },
        { key: "payments", href: `/admin/payments?locale=${loc}`, ar: "المدفوعات", fr: "Paiements", icon: "payments", perm: PERMISSIONS.PAYMENTS_READ },
      ],
    },
    {
      id: "catalog",
      ar: "الكتالوج والتجربة",
      fr: "Catalog & Experience",
      items: [
        { key: "products", href: `/admin/products?locale=${loc}`, ar: "المنتجات", fr: "Produits", icon: "products", perm: PERMISSIONS.PRODUCTS_READ },
        { key: "boutique", href: `/admin/boutique?locale=${loc}`, ar: "البوتيك التفاعلي", fr: "Showroom Boutique", icon: "sparkles", perm: PERMISSIONS.PRODUCTS_WRITE },
        { key: "inventory", href: `/admin/inventory?locale=${loc}`, ar: "المخزون", fr: "Inventaire", icon: "inventory", perm: PERMISSIONS.INVENTORY_READ },
        { key: "customers", href: `/admin/customers?locale=${loc}`, ar: "العملاء", fr: "Clients", icon: "customers", perm: PERMISSIONS.CUSTOMERS_READ },
        { key: "reviews", href: `/admin/reviews?locale=${loc}`, ar: "التقييمات", fr: "Avis clients", icon: "reviews", perm: PERMISSIONS.REVIEWS_MODERATE },
        { key: "cms", href: `/admin/cms?locale=${loc}`, ar: "المحتوى CMS", fr: "CMS", icon: "cms", perm: PERMISSIONS.CONTENT_WRITE },
      ],
    },
    {
      id: "governance",
      ar: "الحوكمة",
      fr: "Governance",
      items: [
        { key: "reports", href: `/admin/reports?locale=${loc}`, ar: "التقارير", fr: "Rapports", icon: "reports", perm: PERMISSIONS.REPORTS_READ },
        { key: "staff", href: `/admin/staff?locale=${loc}`, ar: "الفريق والأدوار", fr: "Équipe & Rôles", icon: "staff", perm: PERMISSIONS.USERS_MANAGE_ROLES },
        { key: "settings", href: `/admin/settings?locale=${loc}`, ar: "الإعدادات", fr: "Paramètres", icon: "settings", perm: PERMISSIONS.SETTINGS_WRITE },
        { key: "audit-logs", href: `/admin/audit-logs?locale=${loc}`, ar: "سجل التدقيق", fr: "Journal d'audit", icon: "audit", perm: PERMISSIONS.AUDIT_LOG_READ },
      ],
    },
  ];

  const sidebarNavHtml = navGroups
    .map((group) => {
      const visibleItems = group.items.filter((item) => can(actor, item.perm));
      if (visibleItems.length === 0) return "";
      const linksHtml = visibleItems
        .map((item) => {
          const isActive = activeNav === item.key || (activeNav === "audit" && item.key === "audit-logs") || (activeNav === "users" && item.key === "staff");
          return `<a class="aw-nav-link ${isActive ? "is-active" : ""}" href="${escapeHtml(item.href)}" ${isActive ? 'aria-current="page"' : ""}>
            <span class="aw-nav-icon">${icon(item.icon)}</span>
            <span class="aw-nav-label">${escapeHtml(t(loc, item.ar, item.fr))}</span>
          </a>`;
        })
        .join("");
      const groupLabelId = `aw-nav-group-${escapeHtml(group.id)}`;
      return `<div class="aw-nav-group" role="group" aria-labelledby="${groupLabelId}" data-nav-group="${escapeHtml(group.id)}">
        <div class="aw-nav-group-label" id="${groupLabelId}">${escapeHtml(t(loc, group.ar, group.fr))}</div>
        ${linksHtml}
      </div>`;
    })
    .filter(Boolean)
    .join("");

  const actorRoles = Array.isArray(actor?.roles) ? actor.roles : [];
  const actorEmail = actor?.email ? String(actor.email) : "";
  const actorName = actor?.fullName || actor?.full_name || actorEmail;

  return `<!DOCTYPE html>
<html lang="${loc}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="csrf-token" content="${escapeHtml(csrfToken)}" />
  <title>${escapeHtml(resolvedTitle)} — AFAF EL ASLI</title>
  <script src="/assets/theme-init.js?v=12"></script>
  <link rel="stylesheet" href="/assets/atelier-wine-v2.css?v=12" />
  <style>${ADMIN_LUXURY_STYLES}</style>
  <script src="/assets/atelier-client.js?v=12" defer></script>
</head>
<body class="aw-body aw-admin-body">
  <a class="aw-skip-link" href="#admin-main-content">${escapeHtml(t(loc, "تخطي إلى المحتوى الرئيسي", "Aller au contenu principal"))}</a>
  <div class="aw-admin-layout">
    <div class="aw-sidebar-backdrop" data-admin-sidebar-backdrop aria-hidden="true"></div>
    <aside id="aw-admin-sidebar" class="aw-sidebar" data-admin-sidebar aria-label="${escapeHtml(t(loc, "قائمة الإدارة", "Navigation Administration"))}">
      <div class="aw-sidebar-brand">
        <div class="aw-sidebar-brand-row">
          <a class="aw-brand-lockup aw-brand-lockup--logo-only" href="/admin/dashboard?locale=${loc}" aria-label="AFAF EL ASLI">
            <img class="aw-brand-logo aw-brand-logo--sidebar" src="${BRAND_LOGO_URL}" alt="AFAF EL ASLI" />
          </a>
          <button type="button" class="aw-sidebar-close" data-admin-menu-close aria-label="${escapeHtml(t(loc, "إغلاق القائمة", "Fermer le menu"))}">
            ${icon("x")}
          </button>
        </div>
      </div>

      <nav class="aw-sidebar-nav">
        ${sidebarNavHtml}
      </nav>

      <div class="aw-sidebar-footer">
        <div class="aw-actor-card">
          <div class="aw-actor-name">${escapeHtml(actorName)}</div>
          ${actorEmail && actorEmail !== actorName ? `<div class="aw-actor-email">${escapeHtml(actorEmail)}</div>` : ""}
          <div class="aw-actor-roles">
            ${actorRoles.map((r) => renderRoleBadge(r, loc)).join("")}
          </div>
        </div>
        <div class="aw-sidebar-actions">
          <a class="aw-btn aw-btn--ghost aw-btn--sm" href="?locale=${otherLocale}">
            ${icon("globe")}
            <span>${loc === "ar" ? "Français" : "العربية"}</span>
          </a>
          <button type="button" class="aw-btn aw-btn--ghost aw-btn--sm" data-admin-logout data-endpoint="/api/auth/logout">
            ${icon("logout")}
            <span>${escapeHtml(t(loc, "خروج", "Déconnexion"))}</span>
          </button>
        </div>
      </div>
    </aside>

    <div class="aw-admin-content">
      <header class="aw-topbar">
        <div class="aw-topbar-start">
          <button type="button" class="aw-menu-toggle" data-admin-menu-toggle aria-expanded="false" aria-controls="aw-admin-sidebar" aria-label="${escapeHtml(t(loc, "فتح القائمة", "Ouvrir le menu"))}">
            ${icon("menu")}
          </button>
          <div class="aw-topbar-heading">
            <h1 class="aw-page-title">${escapeHtml(resolvedTitle)}</h1>
            <p class="aw-topbar-subtitle">AFAF EL ASLI · ${escapeHtml(t(loc, "لوحة الإدارة المركزية", "Console d'administration"))}</p>
          </div>
        </div>
        <div class="aw-topbar-meta">
          <button type="button" class="aw-btn aw-btn--soft aw-btn--sm theme-toggle-btn" data-theme-toggle aria-label="${escapeHtml(t(loc, "تبديل الوضع الداكن والفاتح", "Basculer mode sombre / clair"))}">
            <svg class="theme-icon-moon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
            <svg class="theme-icon-sun" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
            <span>${escapeHtml(t(loc, "المظهر", "Thème"))}</span>
          </button>
          <a class="aw-btn aw-btn--soft aw-btn--sm" href="/${loc}" target="_blank" rel="noopener noreferrer">
            ${icon("globe")}
            <span>${escapeHtml(t(loc, "عرض المتجر", "Voir la boutique"))}</span>
          </a>
        </div>
      </header>

      <main class="aw-main" id="admin-main-content">
        ${contentHtml}
      </main>
    </div>
  </div>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// 3. Admin Dashboard View
// ---------------------------------------------------------------------------

export function renderAdminDashboardView({ locale = "ar", summary = {}, actor = null } = {}) {
  const loc = resolveLocale(locale);
  const orders = summary?.orders || {};
  const rev = summary?.revenueAndPayments || {};
  const inv = summary?.inventory || {};
  const ship = summary?.shipments || {};
  const cr = summary?.customersAndReviews || {};
  const alerts = summary?.alerts || {};

  const blockedCodes = Array.isArray(alerts.blockedIntegrations) && alerts.blockedIntegrations.length > 0
    ? alerts.blockedIntegrations
    : BLOCKED_INTEGRATIONS_CANONICAL.map((b) => b.code);

  const blockedRows = BLOCKED_INTEGRATIONS_CANONICAL.map((item) => {
    const isListed = blockedCodes.some((c) => String(c).includes(item.code.split("_")[0]));
    return `<li class="aw-alert-item">
      <div class="aw-alert-item-head">
        <strong>${escapeHtml(t(loc, item.arLabel, item.frLabel))}</strong>
        ${renderStatusDot(isListed ? "BLOCKED" : "INACTIVE", t(loc, "معلّق خارجياً", "Bloqué en externe"))}
      </div>
      <p class="aw-muted">${escapeHtml(t(loc, item.arReason, item.frReason))}</p>
      <code class="aw-code-tag">${escapeHtml(item.code)}</code>
    </li>`;
  }).join("");

  const quickLinks = [
    { href: `/admin/orders?locale=${loc}`, ar: "إدارة الطلبات وتأكيد COD", fr: "Gérer les commandes & COD", icon: "orders", perm: PERMISSIONS.ORDERS_READ },
    { href: `/admin/products?locale=${loc}`, ar: "إدارة المنتجات والوسائط", fr: "Gérer les produits & médias", icon: "products", perm: PERMISSIONS.PRODUCTS_READ },
    { href: `/admin/boutique?locale=${loc}`, ar: "إدارة البوتيك التفاعلي", fr: "Gérer le Showroom Boutique", icon: "sparkles", perm: PERMISSIONS.PRODUCTS_WRITE },
    { href: `/admin/inventory?locale=${loc}`, ar: "تعديل المخزون وSKUs", fr: "Ajuster les stocks SKU", icon: "inventory", perm: PERMISSIONS.INVENTORY_READ },
    { href: `/admin/shipments?locale=${loc}`, ar: "تتبع الشحنات والناقلين", fr: "Suivre les expéditions", icon: "shipments", perm: PERMISSIONS.ORDERS_READ },
    { href: `/admin/reviews?locale=${loc}`, ar: "مراجعة تقييمات العملاء", fr: "Modérer les avis clients", icon: "reviews", perm: PERMISSIONS.REVIEWS_MODERATE },
    { href: `/admin/reports?locale=${loc}`, ar: "التقارير وتصدير CSV", fr: "Rapports & exports CSV", icon: "reports", perm: PERMISSIONS.REPORTS_READ },
    { href: `/admin/staff?locale=${loc}`, ar: "الفريق وصلاحيات الأدوار", fr: "Équipe & rôles RBAC", icon: "staff", perm: PERMISSIONS.USERS_MANAGE_ROLES },
    { href: `/admin/audit-logs?locale=${loc}`, ar: "سجل التدقيق غير القابل للتعديل", fr: "Journal d'audit immuable", icon: "audit", perm: PERMISSIONS.AUDIT_LOG_READ },
  ]
    .filter((q) => can(actor, q.perm))
    .map(
      (q) => `<a class="aw-quick-link" href="${escapeHtml(q.href)}">
        <span class="aw-quick-link-icon">${icon(q.icon)}</span>
        <span>${escapeHtml(t(loc, q.ar, q.fr))}</span>
      </a>`,
    )
    .join("");

  return `
  <section class="aw-section" aria-label="${escapeHtml(t(loc, "مؤشرات الأداء الرئيسية", "Indicateurs clés de performance"))}">
    <div class="aw-kpi-grid">
      <article class="aw-kpi-card">
        <div class="aw-kpi-head">
          <span class="aw-kpi-label">${escapeHtml(t(loc, "الطلبات", "Commandes"))}</span>
          <span class="aw-kpi-icon">${icon("orders")}</span>
        </div>
        <div class="aw-kpi-value">${safeInt(orders.total)}</div>
        <div class="aw-kpi-sub">
          <span>${escapeHtml(t(loc, "اليوم", "Aujourd'hui"))}: <strong>${safeInt(orders.today)}</strong></span>
          <span>${escapeHtml(t(loc, "بانتظار COD", "COD à confirmer"))}: <strong>${safeInt(orders.awaitingCodConfirmation)}</strong></span>
        </div>
      </article>

      <article class="aw-kpi-card">
        <div class="aw-kpi-head">
          <span class="aw-kpi-label">${escapeHtml(t(loc, "الإيرادات وتحصيل COD", "Revenus & Collecte COD"))}</span>
          <span class="aw-kpi-icon">${icon("payments")}</span>
        </div>
        <div class="aw-kpi-value">${escapeHtml(safeMoney(rev.grossNonCancelledOrderValueCentimes, loc))}</div>
        <div class="aw-kpi-sub">
          <span>${escapeHtml(t(loc, "COD محصّل", "COD collecté"))}: <strong>${escapeHtml(safeMoney(rev.codCollectedByCourierCentimes ?? 0, loc))}</strong></span>
          <span>${escapeHtml(t(loc, "COD محوّل", "COD reversé"))}: <strong>${escapeHtml(safeMoney(rev.codRemittedToMerchantCentimes, loc))}</strong></span>
        </div>
      </article>

      <article class="aw-kpi-card">
        <div class="aw-kpi-head">
          <span class="aw-kpi-label">${escapeHtml(t(loc, "المخزون", "Inventaire"))}</span>
          <span class="aw-kpi-icon">${icon("inventory")}</span>
        </div>
        <div class="aw-kpi-value">${safeInt(inv.activeSkus)} <small>${escapeHtml(t(loc, "SKU نشط", "SKU actifs"))}</small></div>
        <div class="aw-kpi-sub">
          <span>${escapeHtml(t(loc, "نفد المخزون", "Rupture"))}: <strong>${safeInt(inv.zeroStockSkus)}</strong></span>
          <span>${escapeHtml(t(loc, "محجوز", "Réservé"))}: <strong>${safeInt(inv.totalReservedUnits)}</strong></span>
        </div>
      </article>

      <article class="aw-kpi-card">
        <div class="aw-kpi-head">
          <span class="aw-kpi-label">${escapeHtml(t(loc, "الشحنات والتوصيل", "Expéditions & Livraison"))}</span>
          <span class="aw-kpi-icon">${icon("shipments")}</span>
        </div>
        <div class="aw-kpi-value">${safeInt(ship.delivered)} <small>${escapeHtml(t(loc, "مُسلّمة", "livrées"))}</small></div>
        <div class="aw-kpi-sub">
          <span>${escapeHtml(t(loc, "قيد النقل", "En transit"))}: <strong>${safeInt(ship.inTransit)}</strong></span>
          <span>${escapeHtml(t(loc, "تحتاج متابعة", "Attention"))}: <strong>${safeInt(ship.attentionNeeded)}</strong></span>
        </div>
      </article>

      <article class="aw-kpi-card">
        <div class="aw-kpi-head">
          <span class="aw-kpi-label">${escapeHtml(t(loc, "العملاء والتقييمات", "Clients & Avis"))}</span>
          <span class="aw-kpi-icon">${icon("customers")}</span>
        </div>
        <div class="aw-kpi-value">${safeInt(cr.registeredCustomers)} <small>${escapeHtml(t(loc, "عميل", "clients"))}</small></div>
        <div class="aw-kpi-sub">
          <span>${escapeHtml(t(loc, "تقييمات معلّقة", "Avis en attente"))}: <strong>${safeInt(cr.pendingReviews)}</strong></span>
          <span>${escapeHtml(t(loc, "معتمدة", "Approuvés"))}: <strong>${safeInt(cr.approvedReviews)}</strong></span>
        </div>
      </article>
    </div>
  </section>

  <section class="aw-section aw-grid-2">
    <article class="aw-card aw-card--alert" aria-label="${escapeHtml(t(loc, "التكاملات الخارجية المعلّقة", "Intégrations externes bloquées"))}">
      <div class="aw-card-header">
        <div class="aw-card-title-row">
          ${icon("alert")}
          <h2>${escapeHtml(t(loc, "التكاملات الخارجية المعلّقة", "Intégrations externes bloquées"))}</h2>
        </div>
        <span class="aw-badge aw-badge--warning">${escapeHtml(t(loc, "بانتظار الاعتماد الخارجي", "En attente externe"))}</span>
      </div>
      <ul class="aw-alert-list">
        ${blockedRows}
      </ul>
    </article>

    <article class="aw-card">
      <div class="aw-card-header">
        <h2>${escapeHtml(t(loc, "روابط الوصول السريع", "Accès rapides"))}</h2>
      </div>
      ${
        quickLinks
          ? `<div class="aw-quick-grid">${quickLinks}</div>`
          : `<p class="aw-muted">${escapeHtml(t(loc, "لا توجد إجراءات سريعة إضافية متاحة لدورك الحالي.", "Aucun raccourci supplémentaire disponible pour votre rôle actuel."))}</p>`
      }
    </article>
  </section>`;
}

// ---------------------------------------------------------------------------
// 4. Admin Products View (Category Abayas vs Hijabs + Multi-image + 360°/.GLB)
// ---------------------------------------------------------------------------

export function renderAdminProductsView({ locale = "ar", products = [], actor = null } = {}) {
  const loc = resolveLocale(locale);
  const items = normalizeList(products, "products", "items");
  const canWrite = can(actor, PERMISSIONS.PRODUCTS_WRITE);

  const rowsHtml =
    items.length === 0
      ? renderEmptyRow(6, "products", t(loc, "لا توجد منتجات مسجلة حالياً", "Aucun produit enregistré pour le moment"), t(loc, "ابدأ بإضافة عباية أو حجاب جديد من محرر الكتالوج أدناه.", "Ajoutez une nouvelle Abaya ou un Hijab depuis l'éditeur ci-dessous."))
      : items
          .map((p) => {
            const id = p.id || p.product_id || "";
            const slug = p.slug || "";
            const nameAr = p.translations?.ar?.name || p.name_ar || p.nameAr || slug;
            const nameFr = p.translations?.fr?.name || p.name_fr || p.nameFr || slug;
            const category = (p.categorySlug || p.category_slug || p.category || "abayas").toLowerCase();
            const priceCentimes = p.basePriceCentimes ?? p.base_price_centimes ?? 0;
            const status = p.status || (p.isActive === false ? "INACTIVE" : "ACTIVE");
            const variantCount = Array.isArray(p.variants) ? p.variants.length : safeInt(p.variants_count, 0);

            return `<tr data-product-row data-product-id="${escapeHtml(id)}" data-category="${escapeHtml(category)}">
              <td>
                <div class="aw-cell-primary">${escapeHtml(loc === "ar" ? nameAr : nameFr)}</div>
                <div class="aw-cell-secondary">${escapeHtml(loc === "ar" ? nameFr : nameAr)} · <code>${escapeHtml(slug)}</code></div>
              </td>
              <td><span class="aw-badge aw-badge--stone">${escapeHtml(category === "hijabs" ? t(loc, "حجاب", "Hijab") : t(loc, "عباية", "Abaya"))}</span></td>
              <td class="aw-num">${escapeHtml(safeMoney(priceCentimes, loc))}</td>
              <td class="aw-num">${variantCount}</td>
              <td>${renderStatusDot(status)}</td>
              <td class="aw-actions-cell">
                ${
                  canWrite
                    ? `<div class="aw-row-actions">
                        <button type="button" class="aw-btn aw-btn--soft aw-btn--sm" data-edit-product="${escapeHtml(id)}">${icon("edit")}<span>${escapeHtml(t(loc, "تعديل", "Modifier"))}</span></button>
                        <button type="button" class="aw-btn aw-btn--danger aw-btn--sm" data-archive-product="${escapeHtml(id)}"${String(status).toUpperCase() === "ARCHIVED" ? " disabled" : ""}>${icon("archive")}<span>${escapeHtml(t(loc, "أرشفة", "Archiver"))}</span></button>
                      </div>`
                    : `<span class="aw-muted">${escapeHtml(t(loc, "عرض فقط", "Lecture seule"))}</span>`
                }
              </td>
            </tr>`;
          })
          .join("");

  const sizeCheckboxesHtml = ABAYA_SIZES.map(
    (sz) => `<label class="aw-size-chip" data-abaya-size-chip>
      <input type="checkbox" name="abayaSizes" value="${sz}" data-abaya-size-input${DEFAULT_ABAYA_SIZES.has(sz) ? " checked" : ""} />
      <span>${sz}</span>
    </label>`,
  ).join("");

  const colorPresetsHtml = LUXURY_COLOR_PRESETS.map(
    (preset, idx) => `<button
      type="button"
      class="aw-color-preset-btn${idx === 0 ? " is-active" : ""}"
      data-color-preset
      data-hex="${preset.hex}"
      data-name-ar="${escapeHtml(preset.ar)}"
      data-name-fr="${escapeHtml(preset.fr)}"
      aria-pressed="${idx === 0 ? "true" : "false"}"
    >
      <span class="aw-color-swatch-dot" style="background-color:${preset.hex}" aria-hidden="true"></span>
      <span>${escapeHtml(t(loc, preset.ar, preset.fr))}</span>
    </button>`,
  ).join("");

  const editorDrawerHtml = canWrite
    ? `<aside class="aw-card aw-drawer-panel" id="product-editor-panel" data-product-editor aria-label="${escapeHtml(t(loc, "محرر المنتج", "Éditeur de produit"))}">
        <div class="aw-card-header">
          <div>
            <h2>${escapeHtml(t(loc, "إضافة / تعديل منتج", "Créer / Modifier un produit"))}</h2>
            <p class="aw-muted">${escapeHtml(t(loc, "إدارة بيانات المنتج والوسائط ثنائية اللغة", "Fiche produit et médias bilingues AR / FR"))}</p>
          </div>
          <span class="aw-badge aw-badge--wine">${escapeHtml(t(loc, "ثنائي اللغة AR / FR", "Bilingue AR / FR"))}</span>
        </div>

        <form class="aw-form" method="post" action="/api/admin/products" data-product-form>
          <input type="hidden" name="productId" value="" data-product-id-field />

          <div class="aw-edit-banner" data-product-edit-banner hidden>
            <div class="aw-edit-banner-info">
              <span class="aw-badge aw-badge--wine">${escapeHtml(t(loc, "وضع التعديل", "Mode édition"))}</span>
              <strong data-product-edit-label></strong>
            </div>
            <button type="button" class="aw-btn aw-btn--soft aw-btn--sm" data-product-form-reset hidden>
              ${icon("x")}
              <span>${escapeHtml(t(loc, "إلغاء التعديل / منتج جديد", "Annuler / Nouveau produit"))}</span>
            </button>
          </div>

          <div class="aw-form-grid">
            <div class="aw-field">
              <label class="aw-label" for="prod-category">${escapeHtml(t(loc, "الفئة", "Catégorie"))}</label>
              <select id="prod-category" class="aw-select" name="categorySlug" data-category-selector required>
                <option value="abayas">${escapeHtml(t(loc, "عبايات (مقاسات 42–52)", "Abayas (tailles 42–52)"))}</option>
                <option value="hijabs">${escapeHtml(t(loc, "حجابات (مقاس موحّد — بدون مقاسات عباية)", "Hijabs (taille unique — tailles Abaya désactivées)"))}</option>
              </select>
            </div>

            <div class="aw-field">
              <label class="aw-label" for="prod-price-dzd">${escapeHtml(t(loc, "السعر بالدينار الجزائري (عدد صحيح DZD)", "Prix en Dinars Algériens (entier DZD)"))}</label>
              <input id="prod-price-dzd" class="aw-input" type="number" name="priceDzd" min="100" step="1" inputmode="numeric" required placeholder="12500" />
            </div>
          </div>

          <div class="aw-fieldset aw-model-mode-bar" data-model-selector-group>
            <span class="aw-label">${escapeHtml(t(loc, "الموديل (اختيار موديل موجود أو إنشاء موديل جديد)", "Modèle (existant ou nouveau)"))}</span>
            <div class="aw-segmented-toggle" data-model-mode role="group" aria-label="${escapeHtml(t(loc, "وضع اختيار الموديل", "Mode de sélection du modèle"))}">
              <button type="button" class="aw-segmented-btn is-active" data-model-mode-btn="existing" aria-pressed="true">
                ${escapeHtml(t(loc, "اختيار موديل موجود", "Modèle existant"))}
              </button>
              <button type="button" class="aw-segmented-btn" data-model-mode-btn="new" aria-pressed="false">
                ${escapeHtml(t(loc, "إنشاء موديل جديد", "Nouveau modèle"))}
              </button>
            </div>
            <input type="hidden" name="modelMode" value="existing" data-model-mode-input />

            <div class="aw-form-grid">
              <div class="aw-field" data-model-existing-wrap>
                <label class="aw-label" for="prod-model-select">${escapeHtml(t(loc, "الموديلات الموجودة في الكتالوج", "Modèles existants au catalogue"))}</label>
                <select id="prod-model-select" class="aw-select" name="modelNameSelect" data-model-select>
                  <option value="">${escapeHtml(t(loc, "— اختاري موديلاً موجوداً —", "— Choisir un modèle existant —"))}</option>
                  ${(() => {
                    const existingModels = [
                      ...new Set(
                        items
                          .map((item) =>
                            String(
                              item.modelName ||
                                item.model_name ||
                                item.variants?.[0]?.attributes?.modelName ||
                                "",
                            ).trim(),
                          )
                          .filter(Boolean),
                      ),
                    ];
                    return existingModels
                      .map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`)
                      .join("");
                  })()}
                </select>
              </div>
              <div class="aw-field" data-model-custom-wrap hidden>
                <label class="aw-label" for="prod-model-custom">${escapeHtml(t(loc, "اسم الموديل الجديد", "Nom du nouveau modèle"))}</label>
                <input id="prod-model-custom" class="aw-input" type="text" name="modelNameCustom" placeholder="${escapeHtml(t(loc, "مثال: دونتال ملكي / كيمونو عنبر", "Ex : Dentelle Royale / Kimono Ambre"))}" data-model-custom-input />
              </div>
            </div>
          </div>

          <div class="aw-form-grid">
            <div class="aw-field">
              <label class="aw-label" for="prod-status">${escapeHtml(t(loc, "حالة النشر", "Statut de publication"))}</label>
              <select id="prod-status" class="aw-select" name="status">
                <option value="PUBLISHED" selected>${escapeHtml(t(loc, "منشور (ظاهر في المتجر)", "Publié (visible en boutique)"))}</option>
                <option value="DRAFT">${escapeHtml(t(loc, "مسودة (مخفي مؤقتاً)", "Brouillon (masqué)"))}</option>
                <option value="ARCHIVED">${escapeHtml(t(loc, "مؤرشف (مخفي مع حفظ الطلبات)", "Archivé (masqué, historique conservé)"))}</option>
              </select>
            </div>

            <div class="aw-field aw-stock-panel">
              <label class="aw-checkbox-inline aw-stock-toggle" for="prod-track-stock">
                <input id="prod-track-stock" type="checkbox" name="trackStock" value="true" data-track-stock-toggle />
                <span>${escapeHtml(t(loc, "تحديد كمية المخزون (اختياري)", "Gérer la quantité en stock (optionnel)"))}</span>
              </label>
              <p class="aw-field-hint aw-muted" data-unlimited-stock-hint>
                ${escapeHtml(t(loc, "بدون تحديد كمية: متوفر بشكل مفتوح بدون إلزام إدخال عدد.", "Sans limite : disponible sans restriction de quantité."))}
              </p>
              <div class="aw-stock-input-wrap" data-initial-stock-wrap hidden>
                <label class="aw-label" for="prod-initial-stock">${escapeHtml(t(loc, "المخزون لكل مقاس", "Stock par variante"))}</label>
                <input id="prod-initial-stock" class="aw-input" type="number" name="initialStock" min="0" step="1" value="" inputmode="numeric" placeholder="10" data-initial-stock-input />
              </div>
            </div>
          </div>

          <fieldset class="aw-fieldset aw-color-fieldset aw-color-palette-builder" data-color-palette-builder>
            <legend class="aw-label">${escapeHtml(t(loc, "لوحة ألوان الموديل (إضافة عدة ألوان ودرجات الورشة)", "Palette multi-couleurs du modèle (nuances atelier)"))}</legend>
            <div class="aw-color-presets" role="group" aria-label="${escapeHtml(t(loc, "إضافة سريعة لألوان الورشة", "Ajout rapide des nuances atelier"))}">
              ${colorPresetsHtml}
            </div>
            <div class="aw-color-rows" data-color-rows>
              <div class="aw-color-row" data-color-row>
                <label class="aw-color-row-swatch">
                  <input id="prod-color-hex" class="aw-color-input" type="color" name="colorHex" value="#5A1830" data-color-hex-input data-color-row-hex aria-label="${escapeHtml(t(loc, "رمز اللون", "Couleur Hex"))}" />
                  <span class="aw-color-hex-readout" data-color-hex-readout data-color-row-hex-label>#5A1830</span>
                </label>
                <input id="prod-color-ar" class="aw-input aw-input--sm" type="text" name="colorNameAr" dir="rtl" value="عنابي ملكي" placeholder="${escapeHtml(t(loc, "اسم اللون بالعربية", "Nom (AR)"))}" data-color-row-ar required />
                <input id="prod-color-fr" class="aw-input aw-input--sm" type="text" name="colorNameFr" dir="ltr" value="Bordeaux Royal" placeholder="${escapeHtml(t(loc, "اسم اللون بالفرنسية", "Nom (FR)"))}" data-color-row-fr required />
                <button type="button" class="aw-btn aw-btn--danger aw-btn--xs" data-color-row-remove aria-label="${escapeHtml(t(loc, "حذف اللون", "Supprimer la couleur"))}">
                  ${icon("trash")}
                </button>
              </div>
            </div>
            <div class="aw-form-actions">
              <button type="button" class="aw-btn aw-btn--gold aw-btn--sm" data-color-add-row>
                ${icon("plus")}
                <span>${escapeHtml(t(loc, "إضافة لون آخر للموديل", "Ajouter une couleur"))}</span>
              </button>
            </div>
            <template data-color-row-template>
              <div class="aw-color-row" data-color-row>
                <label class="aw-color-row-swatch">
                  <input class="aw-color-input" type="color" value="#5A1830" data-color-row-hex aria-label="${escapeHtml(t(loc, "رمز اللون", "Couleur Hex"))}" />
                  <span class="aw-color-hex-readout" data-color-row-hex-label>#5A1830</span>
                </label>
                <input class="aw-input aw-input--sm" type="text" dir="rtl" value="" placeholder="${escapeHtml(t(loc, "اسم اللون بالعربية", "Nom (AR)"))}" data-color-row-ar required />
                <input class="aw-input aw-input--sm" type="text" dir="ltr" value="" placeholder="${escapeHtml(t(loc, "اسم اللون بالفرنسية", "Nom (FR)"))}" data-color-row-fr required />
                <button type="button" class="aw-btn aw-btn--danger aw-btn--xs" data-color-row-remove aria-label="${escapeHtml(t(loc, "حذف اللون", "Supprimer la couleur"))}">
                  ${icon("trash")}
                </button>
              </div>
            </template>
          </fieldset>

          <fieldset class="aw-fieldset" data-abaya-sizes-group>
            <legend class="aw-label">${escapeHtml(t(loc, "المقاسات الجزائرية للعباية (42 إلى 52 — محددة افتراضياً)", "Tailles algériennes Abaya (42 à 52 — cochées par défaut)"))}</legend>
            <div class="aw-size-grid" data-abaya-size-grid>
              ${sizeCheckboxesHtml}
            </div>
            <p class="aw-field-hint" data-hijab-size-notice hidden>
              ${escapeHtml(t(loc, "مقاسات العباية (42–52) مخفية ومعطّلة تلقائياً لفئة الحجابات.", "Les tailles Abaya (42–52) sont automatiquement masquées et désactivées pour la catégorie Hijabs."))}
            </p>
          </fieldset>

          <div class="aw-form-grid">
            <div class="aw-field">
              <label class="aw-label" for="prod-name-ar">${escapeHtml(t(loc, "الاسم بالعربية", "Nom en arabe"))}</label>
              <input id="prod-name-ar" class="aw-input" type="text" name="nameAr" dir="rtl" required placeholder="عباية حرير ندى عنابي" />
            </div>
            <div class="aw-field">
              <label class="aw-label" for="prod-name-fr">${escapeHtml(t(loc, "الاسم بالفرنسية", "Nom en français"))}</label>
              <input id="prod-name-fr" class="aw-input" type="text" name="nameFr" dir="ltr" required placeholder="Abaya Soie Nada Bordeaux" />
            </div>
          </div>

          <div class="aw-form-grid">
            <div class="aw-field">
              <label class="aw-label" for="prod-desc-ar">${escapeHtml(t(loc, "الوصف بالعربية", "Description en arabe"))}</label>
              <textarea id="prod-desc-ar" class="aw-textarea" name="descriptionAr" dir="rtl" rows="3"></textarea>
            </div>
            <div class="aw-field">
              <label class="aw-label" for="prod-desc-fr">${escapeHtml(t(loc, "الوصف بالفرنسية", "Description en français"))}</label>
              <textarea id="prod-desc-fr" class="aw-textarea" name="descriptionFr" dir="ltr" rows="3"></textarea>
            </div>
          </div>

          <div class="aw-media-section">
            <div class="aw-media-header">
              <h3 class="aw-subsection-title">${escapeHtml(t(loc, "معرض الصور والغلاف الرئيسي", "Galerie d'images & couverture principale"))}</h3>
              <span class="aw-muted">${escapeHtml(t(loc, "اسحب وأفلت الصور أو اخترها من جهازك", "Glissez-déposez vos images ou sélectionnez-les"))}</span>
            </div>

            <div
              class="aw-dropzone"
              data-media-dropzone
              data-upload-endpoint-template="/api/admin/products/:id/media"
              data-media-kind="image"
            >
              <div class="aw-dropzone-inner">
                ${icon("upload")}
                <p>${escapeHtml(t(loc, "اسحب عدة صور هنا (WebP / PNG / JPG) وحدد الصورة الرئيسية للغلاف", "Déposez plusieurs images ici (WebP / PNG / JPG) et choisissez la couverture principale"))}</p>
                <input type="file" name="mediaFiles" accept="image/jpeg,image/png,image/webp,image/*" multiple data-media-file-input />
                <label class="aw-checkbox-inline">
                  <input type="checkbox" name="isPrimaryCover" value="true" checked data-primary-cover-toggle />
                  <span>${escapeHtml(t(loc, "تعيين الصورة الأولى كغلاف رئيسي", "Définir la première image comme couverture principale"))}</span>
                </label>
              </div>
              <div class="aw-media-preview-list" data-media-preview-list></div>
            </div>

            <div
              class="aw-dropzone aw-dropzone--3d"
              data-media-dropzone
              data-media-kind="3d_glb"
              data-feature-flag="PRODUCT_360_GLB_MEDIA"
              data-upload-endpoint-template="/api/admin/products/:id/media"
            >
              <div class="aw-dropzone-inner">
                ${icon("cube")}
                <div>
                  <strong>${escapeHtml(t(loc, "منفذ العرض 360° / نموذج ثلاثي الأبعاد (.GLB)", "Emplacement 360° / Modèle 3D (.GLB)"))}</strong>
                  <span class="aw-badge aw-badge--stone">Feature Flag</span>
                </div>
                <p class="aw-muted">${escapeHtml(t(loc, "مرتبط بمسار POST /api/admin/products/:id/media لدعم المعاينة التفاعلية 360°.", "Connecté à POST /api/admin/products/:id/media pour l'aperçu interactif 360°."))}</p>
                <input type="file" name="glbFile" accept=".glb,model/gltf-binary" data-glb-file-input />
              </div>
            </div>
          </div>

          <div class="aw-form-feedback" data-form-feedback role="alert" aria-live="polite" hidden></div>

          <div class="aw-form-actions">
            <button type="submit" class="aw-btn aw-btn--primary" data-product-submit-btn>
              ${icon("plus")}
              <span data-product-submit-label>${escapeHtml(t(loc, "حفظ المنتج", "Enregistrer le produit"))}</span>
            </button>
          </div>
        </form>
      </aside>`
    : "";

  return `
  <section class="aw-section">
    <div class="aw-card">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "كتالوج المنتجات", "Catalogue Produits"))}</h2>
          <p class="aw-muted">${escapeHtml(t(loc, "إدارة العبايات (42–52) والحجابات بالأسعار الجزائرية (DZD).", "Gestion des Abayas (42–52) et Hijabs avec tarification entière en DZD."))}</p>
        </div>
        ${
          canWrite
            ? `<a class="aw-btn aw-btn--primary aw-btn--sm" href="#product-editor-panel" data-product-new-trigger>${icon("plus")}<span>${escapeHtml(t(loc, "منتج جديد", "Nouveau produit"))}</span></a>`
            : ""
        }
      </div>
      <div class="aw-table-wrap">
        <table class="aw-table">
          <thead>
            <tr>
              <th>${escapeHtml(t(loc, "المنتج", "Produit"))}</th>
              <th>${escapeHtml(t(loc, "الفئة", "Catégorie"))}</th>
              <th class="aw-num">${escapeHtml(t(loc, "السعر", "Prix"))}</th>
              <th class="aw-num">${escapeHtml(t(loc, "المتغيرات", "Variantes"))}</th>
              <th>${escapeHtml(t(loc, "الحالة", "Statut"))}</th>
              <th>${escapeHtml(t(loc, "الإجراءات", "Actions"))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </section>
  ${editorDrawerHtml}`;
}

// ---------------------------------------------------------------------------
// 5. Admin Orders View (Filterable + Status Dots + RBAC COD Confirm/Cancel)
// ---------------------------------------------------------------------------

export function renderAdminOrdersView({ locale = "ar", orders = [], actor = null } = {}) {
  const loc = resolveLocale(locale);
  const items = normalizeList(orders, "orders", "rows");
  const canConfirm = can(actor, PERMISSIONS.ORDERS_CONFIRM_COD);
  const canCancel = can(actor, PERMISSIONS.ORDERS_CANCEL);

  const rowsHtml =
    items.length === 0
      ? renderEmptyRow(7, "orders", t(loc, "لا توجد طلبات مطابقة", "Aucune commande trouvée"), t(loc, "ستظهر طلبات الدفع عند الاستلام (COD) الجديدة هنا فور تسجيلها.", "Les nouvelles commandes en paiement à la livraison (COD) apparaîtront ici."))
      : items
          .map((o) => {
            const ref = o.public_reference || o.publicReference || o.id || "";
            const status = o.order_status || o.orderStatus || o.status || "PENDING_CONFIRMATION";
            const paymentMethod = o.payment_method || o.paymentMethod || "COD";
            const paymentStatus = o.payment_status || o.paymentStatus || "PENDING";
            const totalCentimes = o.total_centimes ?? o.totalCentimes ?? 0;
            const wilaya = o.wilaya_code_snapshot || o.wilayaCode || "—";
            const createdAt = safeDate(o.created_at || o.createdAt);
            const isPendingCod = paymentMethod === "COD" && status === "PENDING_CONFIRMATION";
            const isCancellable = !["CANCELLED", "DELIVERED"].includes(String(status).toUpperCase());

            const actions = [];
            if (canConfirm && isPendingCod) {
              actions.push(
                `<button type="button" class="aw-btn aw-btn--primary aw-btn--xs" data-order-action="confirm" data-endpoint="/api/admin/orders/${escapeHtml(encodeURIComponent(ref))}/confirm">${icon("check")}<span>${escapeHtml(t(loc, "تأكيد COD", "Confirmer COD"))}</span></button>`,
              );
            }
            if (canCancel && isCancellable) {
              actions.push(
                `<button type="button" class="aw-btn aw-btn--danger aw-btn--xs" data-order-action="cancel" data-endpoint="/api/admin/orders/${escapeHtml(encodeURIComponent(ref))}/cancel">${icon("x")}<span>${escapeHtml(t(loc, "إلغاء", "Annuler"))}</span></button>`,
              );
            }

            return `<tr data-order-row data-status="${escapeHtml(status)}" data-payment="${escapeHtml(paymentMethod)}">
              <td><code>${escapeHtml(ref)}</code></td>
              <td>${renderStatusDot(status)}</td>
              <td><span class="aw-badge aw-badge--stone">${escapeHtml(paymentMethod)}</span> <small class="aw-muted">${escapeHtml(paymentStatus)}</small></td>
              <td>${escapeHtml(wilaya)}</td>
              <td class="aw-num">${escapeHtml(safeMoney(totalCentimes, loc))}</td>
              <td>${escapeHtml(createdAt)}</td>
              <td class="aw-actions-cell">${actions.length > 0 ? actions.join(" ") : `<span class="aw-muted">—</span>`}</td>
            </tr>`;
          })
          .join("");

  return `
  <section class="aw-section">
    <div class="aw-card">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "إدارة الطلبات والدفع عند الاستلام", "Gestion des commandes & COD"))}</h2>
          <p class="aw-muted">${escapeHtml(t(loc, "تصفية الطلبات وتأكيدها أو إلغاؤها وفق صلاحيات الدور.", "Filtrer, confirmer les commandes COD ou annuler selon vos droits RBAC."))}</p>
        </div>
        <div class="aw-filter-bar" data-table-filters>
          <input type="search" class="aw-input aw-input--sm" placeholder="${escapeHtml(t(loc, "بحث بالمرجع...", "Rechercher par référence..."))}" data-filter-search />
          <select class="aw-select aw-select--sm" data-filter-status aria-label="${escapeHtml(t(loc, "تصفية حسب الحالة", "Filtrer par statut"))}">
            <option value="">${escapeHtml(t(loc, "كل الحالات", "Tous les statuts"))}</option>
            <option value="PENDING_CONFIRMATION">PENDING_CONFIRMATION</option>
            <option value="CONFIRMED">CONFIRMED</option>
            <option value="SHIPPED">SHIPPED</option>
            <option value="DELIVERED">DELIVERED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        </div>
      </div>
      <div class="aw-table-wrap">
        <table class="aw-table" data-filterable-table>
          <thead>
            <tr>
              <th>${escapeHtml(t(loc, "المرجع", "Référence"))}</th>
              <th>${escapeHtml(t(loc, "الحالة", "Statut"))}</th>
              <th>${escapeHtml(t(loc, "الدفع", "Paiement"))}</th>
              <th>${escapeHtml(t(loc, "الولاية", "Wilaya"))}</th>
              <th class="aw-num">${escapeHtml(t(loc, "الإجمالي", "Total"))}</th>
              <th>${escapeHtml(t(loc, "التاريخ", "Date"))}</th>
              <th>${escapeHtml(t(loc, "الإجراءات", "Actions"))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// 6. Admin Inventory View (SKU Stock Levels + RBAC Restock/Adjust Form)
// ---------------------------------------------------------------------------

export function renderAdminInventoryView({ locale = "ar", inventoryReport = {}, actor = null } = {}) {
  const loc = resolveLocale(locale);
  const rows = normalizeList(inventoryReport, "rows", "variants", "skus", "items");
  const canAdjust = can(actor, PERMISSIONS.INVENTORY_ADJUST);

  const rowsHtml =
    rows.length === 0
      ? renderEmptyRow(7, "inventory", t(loc, "لا توجد بيانات مخزون حالياً", "Aucune donnée d'inventaire disponible"), t(loc, "أضف متغيرات SKU للمنتجات لمتابعة المتوفر والمحجوز بدقة.", "Ajoutez des variantes SKU aux produits pour suivre les niveaux de stock."))
      : rows
          .map((item) => {
            const variantId = item.variant_id || item.variantId || item.id || "";
            const sku = item.sku || variantId;
            const slug = item.product_slug || item.productSlug || "—";
            const size = item.abaya_size || item.abayaSize || "—";
            const onHand = safeInt(item.on_hand ?? item.onHand, 0);
            const reserved = safeInt(item.reserved, 0);
            const available = safeInt(item.available ?? onHand - reserved, 0);
            const stockStatus = available <= 0 ? "OUT_OF_STOCK" : item.is_low_stock || item.isLowStock ? "LOW_STOCK" : "ACTIVE";

            return `<tr>
              <td><code>${escapeHtml(sku)}</code></td>
              <td>${escapeHtml(slug)} <small class="aw-muted">${escapeHtml(size !== "—" ? `${t(loc, "مقاس", "Taille")} ${size}` : "")}</small></td>
              <td class="aw-num">${onHand}</td>
              <td class="aw-num">${reserved}</td>
              <td class="aw-num"><strong>${available}</strong></td>
              <td>${renderStatusDot(stockStatus)}</td>
              <td class="aw-actions-cell">
                ${
                  canAdjust
                    ? `<form class="aw-inline-form" method="post" action="/api/admin/inventory/${escapeHtml(encodeURIComponent(variantId))}/adjust" data-inventory-adjust-form>
                        <input type="number" class="aw-input aw-input--xs" name="delta" step="1" required placeholder="+5 / -2" aria-label="${escapeHtml(t(loc, "التعديل", "Ajustement"))}" />
                        <input type="text" class="aw-input aw-input--xs" name="reason" required placeholder="${escapeHtml(t(loc, "السبب", "Motif"))}" aria-label="${escapeHtml(t(loc, "السبب", "Motif"))}" />
                        <button type="submit" class="aw-btn aw-btn--soft aw-btn--xs">${escapeHtml(t(loc, "تطبيق", "Appliquer"))}</button>
                      </form>`
                    : `<span class="aw-muted">${escapeHtml(t(loc, "عرض فقط", "Lecture seule"))}</span>`
                }
              </td>
            </tr>`;
          })
          .join("");

  return `
  <section class="aw-section">
    <div class="aw-card">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "مستويات المخزون حسب SKU", "Niveaux de stock par SKU"))}</h2>
          <p class="aw-muted">${escapeHtml(t(loc, "متابعة المتوفر والمحجوز والقابل للبيع مع دفتر حركات المخزون.", "Suivi du stock physique (on_hand), réservé et disponible avec journal de mouvements."))}</p>
        </div>
      </div>
      <div class="aw-table-wrap">
        <table class="aw-table">
          <thead>
            <tr>
              <th>SKU</th>
              <th>${escapeHtml(t(loc, "المنتج / المقاس", "Produit / Taille"))}</th>
              <th class="aw-num">${escapeHtml(t(loc, "المتوفر (on_hand)", "En stock (on_hand)"))}</th>
              <th class="aw-num">${escapeHtml(t(loc, "المحجوز (reserved)", "Réservé (reserved)"))}</th>
              <th class="aw-num">${escapeHtml(t(loc, "القابل للبيع (available)", "Disponible (available)"))}</th>
              <th>${escapeHtml(t(loc, "الحالة", "Statut"))}</th>
              <th>${escapeHtml(t(loc, "تزويد / تعديل", "Réappro / Ajuster"))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// 7. Admin Shipments View
// ---------------------------------------------------------------------------

export function renderAdminShipmentsView({ locale = "ar", shipments = [], actor = null } = {}) {
  const loc = resolveLocale(locale);
  const items = normalizeList(shipments, "shipments", "rows");
  const canUpdateShipment = can(actor, PERMISSIONS.ORDERS_UPDATE_STATUS) || can(actor, PERMISSIONS.DELIVERY_CONFIGURE);

  const rowsHtml =
    items.length === 0
      ? renderEmptyRow(7, "shipments", t(loc, "لا توجد شحنات مسجلة حالياً", "Aucune expédition enregistrée pour le moment"), t(loc, "تُنشأ الشحنات تلقائياً بعد تأكيد الطلبات الجاهزة للإرسال.", "Les expéditions apparaîtront ici dès la confirmation des commandes prêtes à partir."))
      : items
          .map((s) => {
            const id = s.id || s.shipment_id || "";
            const orderRef = s.order_reference || s.orderReference || "—";
            const provider = s.provider_code || s.providerCode || "MANUAL";
            const serviceType = s.service_type || s.serviceType || "HOME_DELIVERY";
            const tracking = s.tracking_number || s.trackingNumber || "—";
            const status = s.status || "CREATION_PENDING";
            const codStatus = s.cod_collection_status || s.codCollectionStatus || "NOT_APPLICABLE";

            return `<tr>
              <td><code>${escapeHtml(orderRef)}</code></td>
              <td>${escapeHtml(provider)} <small class="aw-muted">(${escapeHtml(serviceType)})</small></td>
              <td><code>${escapeHtml(tracking)}</code></td>
              <td>${renderStatusDot(status)}</td>
              <td>${renderStatusDot(codStatus)}</td>
              <td>${escapeHtml(safeDate(s.created_at || s.createdAt))}</td>
              <td class="aw-actions-cell">
                ${
                  canUpdateShipment && id
                    ? `<button type="button" class="aw-btn aw-btn--soft aw-btn--xs" data-shipment-event="${escapeHtml(id)}" data-endpoint="/api/admin/shipments/${escapeHtml(encodeURIComponent(id))}/manual-event">${escapeHtml(t(loc, "تحديث التتبع", "Maj suivi"))}</button>
                       <button type="button" class="aw-btn aw-btn--ghost aw-btn--xs" data-shipment-cod="${escapeHtml(id)}" data-endpoint="/api/admin/shipments/${escapeHtml(encodeURIComponent(id))}/cod-collection">${escapeHtml(t(loc, "تحصيل COD", "Collecte COD"))}</button>`
                    : `<span class="aw-muted">—</span>`
                }
              </td>
            </tr>`;
          })
          .join("");

  return `
  <section class="aw-section">
    <div class="aw-card">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "الشحنات والتتبع", "Expéditions & Suivi"))}</h2>
          <p class="aw-muted">${escapeHtml(t(loc, "متابعة الطرود والتوصيل المنزلي ونقاط الاستلام (Stop-Desk) وتحصيل COD.", "Suivi des colis, livraisons à domicile, Stop-Desk et encaissements COD."))}</p>
        </div>
      </div>
      <div class="aw-table-wrap">
        <table class="aw-table">
          <thead>
            <tr>
              <th>${escapeHtml(t(loc, "مرجع الطلب", "Réf. commande"))}</th>
              <th>${escapeHtml(t(loc, "الناقل / الخدمة", "Transporteur / Service"))}</th>
              <th>${escapeHtml(t(loc, "رقم التتبع", "N° de suivi"))}</th>
              <th>${escapeHtml(t(loc, "حالة الشحنة", "Statut colis"))}</th>
              <th>${escapeHtml(t(loc, "تحصيل COD", "Collecte COD"))}</th>
              <th>${escapeHtml(t(loc, "التاريخ", "Date"))}</th>
              <th>${escapeHtml(t(loc, "الإجراءات", "Actions"))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// 8. Admin Payments View
// ---------------------------------------------------------------------------

export function renderAdminPaymentsView({ locale = "ar", payments = [], actor = null } = {}) {
  const loc = resolveLocale(locale);
  const items = normalizeList(payments, "payments", "attempts", "rows");
  const canReconcile = can(actor, PERMISSIONS.PAYMENTS_RECONCILE);

  const rowsHtml =
    items.length === 0
      ? renderEmptyRow(7, "payments", t(loc, "لا توجد عمليات دفع مسجلة", "Aucune transaction de paiement enregistrée"), t(loc, "ستظهر سجلات تحصيل COD والتسويات المالية هنا فور توفرها.", "Les encaissements COD et rapprochements financiers s'afficheront ici."))
      : items
          .map((p) => {
            const id = p.id || p.payment_attempt_id || "";
            const orderRef = p.order_reference || p.orderReference || "—";
            const method = p.method || "COD";
            const provider = p.provider || "—";
            const amount = p.amount_centimes ?? p.amountCentimes ?? 0;
            const status = p.status || "PENDING";
            const recon = p.reconciliation_status || p.reconciliationStatus || "UNRECONCILED";

            return `<tr>
              <td><code>${escapeHtml(orderRef)}</code></td>
              <td><span class="aw-badge aw-badge--stone">${escapeHtml(method)}</span> <small class="aw-muted">${escapeHtml(provider)}</small></td>
              <td class="aw-num">${escapeHtml(safeMoney(amount, loc))}</td>
              <td>${renderStatusDot(status)}</td>
              <td>${renderStatusDot(recon)}</td>
              <td>${escapeHtml(safeDate(p.verified_at || p.created_at || p.createdAt))}</td>
              <td class="aw-actions-cell">
                ${
                  canReconcile && id
                    ? `<button type="button" class="aw-btn aw-btn--soft aw-btn--xs" data-payment-verify="${escapeHtml(id)}" data-endpoint="/api/admin/payments/${escapeHtml(encodeURIComponent(id))}/verify">${escapeHtml(t(loc, "تحقق", "Vérifier"))}</button>`
                    : `<span class="aw-muted">—</span>`
                }
              </td>
            </tr>`;
          })
          .join("");

  return `
  <section class="aw-section">
    <div class="aw-card">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "المدفوعات والتسوية", "Paiements & Rapprochement"))}</h2>
          <p class="aw-muted">${escapeHtml(t(loc, "سجل مدفوعات الدفع عند الاستلام (COD) والتسوية المالية.", "Journal des paiements à la livraison (COD) et rapprochements."))}</p>
        </div>
        ${
          canReconcile
            ? `<button type="button" class="aw-btn aw-btn--soft aw-btn--sm" data-payment-reconcile data-endpoint="/api/admin/payments/reconcile-report">${escapeHtml(t(loc, "تشغيل التسوية", "Lancer le rapprochement"))}</button>`
            : ""
        }
      </div>
      <div class="aw-table-wrap">
        <table class="aw-table">
          <thead>
            <tr>
              <th>${escapeHtml(t(loc, "مرجع الطلب", "Réf. commande"))}</th>
              <th>${escapeHtml(t(loc, "الوسيلة / المزود", "Méthode / Fournisseur"))}</th>
              <th class="aw-num">${escapeHtml(t(loc, "المبلغ", "Montant"))}</th>
              <th>${escapeHtml(t(loc, "الحالة", "Statut"))}</th>
              <th>${escapeHtml(t(loc, "التسوية", "Rapprochement"))}</th>
              <th>${escapeHtml(t(loc, "التاريخ", "Date"))}</th>
              <th>${escapeHtml(t(loc, "الإجراءات", "Actions"))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// 9. Admin Customers View (ZERO password hashes or secrets ever rendered!)
// ---------------------------------------------------------------------------

export function renderAdminCustomersView({ locale = "ar", customers = [], actor = null } = {}) {
  const loc = resolveLocale(locale);
  const items = normalizeList(customers, "customers", "rows");

  const rowsHtml =
    items.length === 0
      ? renderEmptyRow(6, "customers", t(loc, "لا يوجد عملاء مسجلون حالياً", "Aucun client enregistré pour le moment"), t(loc, "يُحدّث دليل العملاء تلقائياً عند إنشاء حسابات جديدة في المتجر.", "Le répertoire se remplit automatiquement lors des nouvelles inscriptions clients."))
      : items
          .map((c) => {
            // Explicitly project ONLY safe non-secret customer fields.
            const fullName = c.full_name || c.fullName || "—";
            const email = c.email || "—";
            const prefLocale = c.preferred_locale || c.preferredLocale || "ar";
            const isActive = c.is_active !== false && c.isActive !== false;
            const ordersCount = safeInt(c.orders_count ?? c.ordersCount, 0);
            const spendCentimes = c.non_cancelled_spend_centimes ?? c.totalSpendCentimes ?? 0;
            const createdAt = safeDate(c.created_at || c.createdAt);

            return `<tr>
              <td>
                <div class="aw-cell-primary">${escapeHtml(fullName)}</div>
                <div class="aw-cell-secondary">${escapeHtml(email)}</div>
              </td>
              <td><span class="aw-badge aw-badge--stone">${escapeHtml(String(prefLocale).toUpperCase())}</span></td>
              <td>${renderStatusDot(isActive ? "ACTIVE" : "INACTIVE", isActive ? t(loc, "نشط", "Actif") : t(loc, "موقوف", "Inactif"))}</td>
              <td class="aw-num">${ordersCount}</td>
              <td class="aw-num">${escapeHtml(safeMoney(spendCentimes, loc))}</td>
              <td>${escapeHtml(createdAt)}</td>
            </tr>`;
          })
          .join("");

  return `
  <section class="aw-section">
    <div class="aw-card">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "دليل العملاء", "Répertoire Clients"))}</h2>
          <p class="aw-muted">${escapeHtml(t(loc, "عرض آمن لبيانات العملاء وسجل الطلبات دون كشف أي بيانات اعتماد حساسة.", "Vue sécurisée des comptes clients et historiques sans exposition de secrets."))}</p>
        </div>
        ${can(actor, PERMISSIONS.REPORTS_EXPORT_CSV) ? `<a class="aw-btn aw-btn--soft aw-btn--sm" href="/api/admin/reports/customers.csv">${icon("download")}<span>CSV</span></a>` : ""}
      </div>
      <div class="aw-table-wrap">
        <table class="aw-table">
          <thead>
            <tr>
              <th>${escapeHtml(t(loc, "العميل", "Client"))}</th>
              <th>${escapeHtml(t(loc, "اللغة", "Langue"))}</th>
              <th>${escapeHtml(t(loc, "الحالة", "Statut"))}</th>
              <th class="aw-num">${escapeHtml(t(loc, "الطلبات", "Commandes"))}</th>
              <th class="aw-num">${escapeHtml(t(loc, "إجمالي الإنفاق", "Dépenses totales"))}</th>
              <th>${escapeHtml(t(loc, "تاريخ التسجيل", "Inscrit le"))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// 10. Admin Reviews View (Approve / Reject / Hide — RBAC-gated)
// ---------------------------------------------------------------------------

export function renderAdminReviewsView({ locale = "ar", reviews = [], actor = null } = {}) {
  const loc = resolveLocale(locale);
  const items = normalizeList(reviews, "reviews", "rows");
  const canModerate = can(actor, PERMISSIONS.REVIEWS_MODERATE);

  const rowsHtml =
    items.length === 0
      ? renderEmptyRow(6, "reviews", t(loc, "لا توجد تقييمات بانتظار المراجعة", "Aucun avis client à modérer"), t(loc, "جميع تقييمات المشتريات الموثّقة تمت مراجعتها حالياً.", "Tous les avis d'achats vérifiés sont actuellement traités."))
      : items
          .map((r) => {
            const id = r.id || r.review_id || "";
            const product = r.product_slug || r.productSlug || r.product_id || "—";
            const author = r.customer_name || r.customerName || r.customer_email || "—";
            const rating = safeInt(r.rating, 0);
            const comment = r.comment || "";
            const status = r.moderation_status || r.status || "PENDING";
            const endpoint = `/api/admin/reviews/${escapeHtml(encodeURIComponent(id))}/moderate`;

            return `<tr>
              <td><code>${escapeHtml(product)}</code></td>
              <td>${escapeHtml(author)}</td>
              <td class="aw-num"><strong>${rating} / 5</strong></td>
              <td class="aw-comment-cell">${escapeHtml(comment)}</td>
              <td>${renderStatusDot(status)}</td>
              <td class="aw-actions-cell">
                ${
                  canModerate && id
                    ? `<button type="button" class="aw-btn aw-btn--primary aw-btn--xs" data-review-moderate="APPROVED" data-endpoint="${endpoint}">${escapeHtml(t(loc, "اعتماد", "Approuver"))}</button>
                       <button type="button" class="aw-btn aw-btn--danger aw-btn--xs" data-review-moderate="REJECTED" data-endpoint="${endpoint}">${escapeHtml(t(loc, "رفض", "Rejeter"))}</button>
                       <button type="button" class="aw-btn aw-btn--ghost aw-btn--xs" data-review-moderate="HIDDEN" data-endpoint="${endpoint}">${escapeHtml(t(loc, "إخفاء", "Masquer"))}</button>`
                    : `<span class="aw-muted">—</span>`
                }
              </td>
            </tr>`;
          })
          .join("");

  return `
  <section class="aw-section">
    <div class="aw-card">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "مراجعة تقييمات المشتريات الموثقة", "Modération des avis vérifiés"))}</h2>
          <p class="aw-muted">${escapeHtml(t(loc, "اعتماد أو رفض أو إخفاء تقييمات العملاء مع تسجيل كل قرار في سجل التدقيق.", "Approuvez, rejetez ou masquez les avis clients avec traçabilité d'audit."))}</p>
        </div>
      </div>
      <div class="aw-table-wrap">
        <table class="aw-table">
          <thead>
            <tr>
              <th>${escapeHtml(t(loc, "المنتج", "Produit"))}</th>
              <th>${escapeHtml(t(loc, "العميل", "Client"))}</th>
              <th class="aw-num">${escapeHtml(t(loc, "التقييم", "Note"))}</th>
              <th>${escapeHtml(t(loc, "التعليق", "Commentaire"))}</th>
              <th>${escapeHtml(t(loc, "الحالة", "Statut"))}</th>
              <th>${escapeHtml(t(loc, "الإجراءات", "Actions"))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// 11. Admin CMS View (AR/FR Status, Missing Translation, Legal Gate, Publish/Restore)
// ---------------------------------------------------------------------------

export function renderAdminCmsView({ locale = "ar", pages = [], actor = null } = {}) {
  const loc = resolveLocale(locale);
  const items = normalizeList(pages, "pages", "rows");
  const canWrite = can(actor, PERMISSIONS.CONTENT_WRITE);
  const canPublish = canPublishCms(actor);

  // Detect slugs that are missing either AR or FR counterpart
  const localesBySlug = new Map();
  for (const p of items) {
    const slug = p.slug || "";
    if (!slug) continue;
    if (!localesBySlug.has(slug)) localesBySlug.set(slug, new Set());
    if (p.locale) localesBySlug.get(slug).add(String(p.locale).toLowerCase());
  }

  const rowsHtml =
    items.length === 0
      ? renderEmptyRow(6, "cms", t(loc, "لا توجد صفحات محتوى CMS حالياً", "Aucune page CMS enregistrée pour le moment"), t(loc, "أنشئ مسودة ثنائية اللغة (AR / FR) من النموذج أدناه.", "Créez un brouillon bilingue (AR / FR) depuis le formulaire ci-dessous."))
      : items
          .map((p) => {
            const id = p.id || p.page_id || "";
            const slug = p.slug || "";
            const pageLoc = String(p.locale || "ar").toLowerCase();
            const title = p.title || slug;
            const status = p.status || "DRAFT";
            const version = safeInt(p.version ?? p.current_version, 1);
            const requiresLegal = Boolean(p.requires_legal_approval ?? p.requiresLegalApproval);
            const legalApproved = Boolean(p.legal_approved ?? p.legalApproved);
            const peerSet = localesBySlug.get(slug) || new Set();
            const missingOtherLocale = !(peerSet.has("ar") && peerSet.has("fr"));

            const actions = [];
            if (canPublish && id) {
              actions.push(
                `<button type="button" class="aw-btn aw-btn--primary aw-btn--xs" data-cms-publish="${escapeHtml(id)}" data-requires-legal="${requiresLegal ? "true" : "false"}" data-endpoint="/api/admin/cms/pages/${escapeHtml(encodeURIComponent(id))}/publish">${escapeHtml(t(loc, "نشر", "Publier"))}</button>`,
              );
            }
            if (canWrite && id && version > 1) {
              actions.push(
                `<button type="button" class="aw-btn aw-btn--soft aw-btn--xs" data-cms-restore="${escapeHtml(id)}" data-version="${version - 1}" data-endpoint="/api/admin/cms/pages/${escapeHtml(encodeURIComponent(id))}/restore">${escapeHtml(t(loc, "استعادة نسخة", "Restaurer"))}</button>`,
              );
            }

            return `<tr>
              <td>
                <div class="aw-cell-primary">${escapeHtml(title)}</div>
                <div class="aw-cell-secondary"><code>${escapeHtml(slug)}</code> · v${version}</div>
              </td>
              <td>
                <span class="aw-badge aw-badge--stone">${escapeHtml(pageLoc.toUpperCase())}</span>
                ${
                  missingOtherLocale
                    ? `<span class="aw-badge aw-badge--warning">${escapeHtml(t(loc, "ترجمة ناقصة", "Traduction manquante"))}</span>`
                    : `<span class="aw-badge aw-badge--success">${escapeHtml(t(loc, "AR + FR مكتمل", "AR + FR complet"))}</span>`
                }
              </td>
              <td>${renderStatusDot(status)}</td>
              <td>
                ${
                  requiresLegal
                    ? legalApproved
                      ? `<span class="aw-badge aw-badge--success">${icon("check")} ${escapeHtml(t(loc, "موافقة قانونية معتمدة", "Validation juridique OK"))}</span>`
                      : `<span class="aw-badge aw-badge--danger">${icon("lock")} ${escapeHtml(t(loc, "بوابة الموافقة القانونية مطلوبة", "Validation juridique requise"))}</span>`
                    : `<span class="aw-muted">${escapeHtml(t(loc, "غير مطلوبة", "Non requise"))}</span>`
                }
              </td>
              <td>${escapeHtml(safeDate(p.updated_at || p.updatedAt))}</td>
              <td class="aw-actions-cell">${actions.length > 0 ? actions.join(" ") : `<span class="aw-muted">—</span>`}</td>
            </tr>`;
          })
          .join("");

  const draftFormHtml = canWrite
    ? `<article class="aw-card">
        <div class="aw-card-header">
          <h3>${escapeHtml(t(loc, "حفظ مسودة صفحة CMS ثنائية اللغة", "Enregistrer un brouillon CMS bilingue"))}</h3>
        </div>
        <form class="aw-form" method="post" action="/api/admin/cms/pages" data-cms-draft-form>
          <div class="aw-form-grid">
            <div class="aw-field">
              <label class="aw-label" for="cms-slug">${escapeHtml(t(loc, "المعرّف (Slug)", "Identifiant (Slug)"))}</label>
              <input id="cms-slug" class="aw-input" type="text" name="slug" required placeholder="cgv-algeria" />
            </div>
            <div class="aw-field">
              <label class="aw-label" for="cms-locale">${escapeHtml(t(loc, "اللغة", "Langue"))}</label>
              <select id="cms-locale" class="aw-select" name="locale">
                <option value="ar">العربية (AR)</option>
                <option value="fr">Français (FR)</option>
              </select>
            </div>
          </div>
          <div class="aw-field">
            <label class="aw-label" for="cms-title">${escapeHtml(t(loc, "العنوان", "Titre"))}</label>
            <input id="cms-title" class="aw-input" type="text" name="title" required />
          </div>
          <div class="aw-field">
            <label class="aw-label" for="cms-body">${escapeHtml(t(loc, "المحتوى (Markdown آمن)", "Contenu (Markdown sécurisé)"))}</label>
            <textarea id="cms-body" class="aw-textarea" name="bodyMarkdown" rows="4" required></textarea>
          </div>
          <label class="aw-checkbox-inline">
            <input type="checkbox" name="requiresLegalApproval" value="true" />
            <span>${escapeHtml(t(loc, "تتطلب بوابة الموافقة القانونية قبل النشر (مثل CGV / الخصوصية)", "Requiert la validation juridique avant publication (ex: CGV / Confidentialité)"))}</span>
          </label>
          <div class="aw-form-actions">
            <button type="submit" class="aw-btn aw-btn--primary aw-btn--sm">${escapeHtml(t(loc, "حفظ المسودة", "Enregistrer le brouillon"))}</button>
          </div>
        </form>
      </article>`
    : "";

  const liveCopyEditorHtml = canWrite
    ? `<section class="aw-section">
        <article class="aw-card">
          <div class="aw-card-header">
            <div>
              <h2>${escapeHtml(t(loc, "محرر نصوص المتجر المباشر ورقم واتساب", "Éditeur direct des textes boutique & WhatsApp"))}</h2>
              <p class="aw-muted">${escapeHtml(t(loc, "غيّري العناوين الرئيسية، أزرار التصفح، نص التذييل، ورقم واتساب مباشرة — تظهر التعديلات فوراً على المتجر.", "Modifiez les titres, boutons, pied de page et numéro WhatsApp — publié immédiatement en boutique."))}</p>
            </div>
            <span class="aw-badge aw-badge--wine">${escapeHtml(t(loc, "تحديث مباشر", "Mise à jour directe"))}</span>
          </div>
          <form class="aw-form" data-storefront-copy-form>
            <div class="aw-form-grid">
              <div class="aw-field">
                <label class="aw-label" for="copy-hero-eyebrow-ar">${escapeHtml(t(loc, "العنوان الصغير العلوي (عربي)", "Surtitre Hero (AR)"))}</label>
                <input id="copy-hero-eyebrow-ar" class="aw-input" type="text" name="heroEyebrowAr" dir="rtl" placeholder="ورشة عفاف الأصلي · الجزائر" />
              </div>
              <div class="aw-field">
                <label class="aw-label" for="copy-hero-eyebrow-fr">${escapeHtml(t(loc, "العنوان الصغير العلوي (فرنسي)", "Surtitre Hero (FR)"))}</label>
                <input id="copy-hero-eyebrow-fr" class="aw-input" type="text" name="heroEyebrowFr" dir="ltr" placeholder="Atelier AFAF EL ASLI · Algérie" />
              </div>
            </div>
            <div class="aw-form-grid">
              <div class="aw-field">
                <label class="aw-label" for="copy-hero-headline-ar">${escapeHtml(t(loc, "العنوان الرئيسي في الصفحة الأولى (عربي)", "Titre principal Hero (AR)"))}</label>
                <input id="copy-hero-headline-ar" class="aw-input" type="text" name="heroHeadlineAr" dir="rtl" placeholder="أناقة تنبع من الأصالة" />
              </div>
              <div class="aw-field">
                <label class="aw-label" for="copy-hero-headline-fr">${escapeHtml(t(loc, "العنوان الرئيسي في الصفحة الأولى (فرنسي)", "Titre principal Hero (FR)"))}</label>
                <input id="copy-hero-headline-fr" class="aw-input" type="text" name="heroHeadlineFr" dir="ltr" placeholder="L'élégance puisée dans l'authenticité" />
              </div>
            </div>
            <div class="aw-form-grid">
              <div class="aw-field">
                <label class="aw-label" for="copy-hero-subtitle-ar">${escapeHtml(t(loc, "النص التعريفي تحت العنوان (عربي)", "Sous-titre Hero (AR)"))}</label>
                <textarea id="copy-hero-subtitle-ar" class="aw-textarea" name="heroSubtitleAr" dir="rtl" rows="2"></textarea>
              </div>
              <div class="aw-field">
                <label class="aw-label" for="copy-hero-subtitle-fr">${escapeHtml(t(loc, "النص التعريفي تحت العنوان (فرنسي)", "Sous-titre Hero (FR)"))}</label>
                <textarea id="copy-hero-subtitle-fr" class="aw-textarea" name="heroSubtitleFr" dir="ltr" rows="2"></textarea>
              </div>
            </div>
            <div class="aw-form-grid">
              <div class="aw-field">
                <label class="aw-label" for="copy-cta-abayas-ar">${escapeHtml(t(loc, "نص زر العبايات (عربي)", "Bouton Abayas (AR)"))}</label>
                <input id="copy-cta-abayas-ar" class="aw-input" type="text" name="ctaAbayasAr" dir="rtl" placeholder="تصفحي العبايات" />
              </div>
              <div class="aw-field">
                <label class="aw-label" for="copy-cta-abayas-fr">${escapeHtml(t(loc, "نص زر العبايات (فرنسي)", "Bouton Abayas (FR)"))}</label>
                <input id="copy-cta-abayas-fr" class="aw-input" type="text" name="ctaAbayasFr" dir="ltr" placeholder="Découvrir les Abayas" />
              </div>
            </div>
            <div class="aw-form-grid">
              <div class="aw-field">
                <label class="aw-label" for="copy-cta-hijabs-ar">${escapeHtml(t(loc, "نص زر الحجابات (عربي)", "Bouton Hijabs (AR)"))}</label>
                <input id="copy-cta-hijabs-ar" class="aw-input" type="text" name="ctaHijabsAr" dir="rtl" placeholder="تصفحي الحجابات" />
              </div>
              <div class="aw-field">
                <label class="aw-label" for="copy-cta-hijabs-fr">${escapeHtml(t(loc, "نص زر الحجابات (فرنسي)", "Bouton Hijabs (FR)"))}</label>
                <input id="copy-cta-hijabs-fr" class="aw-input" type="text" name="ctaHijabsFr" dir="ltr" placeholder="Découvrir les Hijabs" />
              </div>
            </div>
            <div class="aw-form-grid">
              <div class="aw-field">
                <label class="aw-label" for="copy-footer-ar">${escapeHtml(t(loc, "وصف التذييل أسفل الموقع (عربي)", "Texte pied de page (AR)"))}</label>
                <textarea id="copy-footer-ar" class="aw-textarea" name="footerTaglineAr" dir="rtl" rows="2"></textarea>
              </div>
              <div class="aw-field">
                <label class="aw-label" for="copy-footer-fr">${escapeHtml(t(loc, "وصف التذييل أسفل الموقع (فرنسي)", "Texte pied de page (FR)"))}</label>
                <textarea id="copy-footer-fr" class="aw-textarea" name="footerTaglineFr" dir="ltr" rows="2"></textarea>
              </div>
            </div>
            <div class="aw-field">
              <label class="aw-label" for="copy-whatsapp">${escapeHtml(t(loc, "رقم واتساب لزر الاستشارة السريع (بالمفتاح الدولي 213...)", "Numéro WhatsApp (format international 213...) "))}</label>
              <input id="copy-whatsapp" class="aw-input" type="tel" name="whatsappNumber" dir="ltr" placeholder="213555000000" />
            </div>
            <div class="aw-form-feedback" data-storefront-copy-feedback role="alert" aria-live="polite" hidden></div>
            <div class="aw-form-actions">
              <button type="submit" class="aw-btn aw-btn--primary aw-btn--sm" data-storefront-copy-save>${escapeHtml(t(loc, "حفظ ونشر النصوص فوراً", "Enregistrer et publier"))}</button>
            </div>
          </form>
        </article>
      </section>`
    : "";

  return `
  ${liveCopyEditorHtml}
  <section class="aw-section">
    <div class="aw-card">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "إدارة المحتوى ثنائي اللغة (CMS)", "Gestion de contenu bilingue (CMS)"))}</h2>
          <p class="aw-muted">${escapeHtml(t(loc, "النشر محصور في المالك أو المدير مع تفعيل بوابة الموافقة القانونية للصفحات التنظيمية.", "La publication est réservée au Propriétaire / Admin avec contrôle juridique sur les pages légales."))}</p>
        </div>
      </div>
      <div class="aw-table-wrap">
        <table class="aw-table">
          <thead>
            <tr>
              <th>${escapeHtml(t(loc, "الصفحة", "Page"))}</th>
              <th>${escapeHtml(t(loc, "اللغة والترجمة", "Langue & Traduction"))}</th>
              <th>${escapeHtml(t(loc, "الحالة", "Statut"))}</th>
              <th>${escapeHtml(t(loc, "بوابة الموافقة القانونية", "Validation juridique"))}</th>
              <th>${escapeHtml(t(loc, "آخر تحديث", "Dernière maj"))}</th>
              <th>${escapeHtml(t(loc, "الإجراءات", "Actions"))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </section>
  ${draftFormHtml ? `<section class="aw-section">${draftFormHtml}</section>` : ""}`;
}

// ---------------------------------------------------------------------------
// 12. Admin Reports View (All 8 Internal Reports: JSON + Formula-Safe CSV)
// ---------------------------------------------------------------------------

export function renderAdminReportsView({ locale = "ar", actor = null } = {}) {
  const loc = resolveLocale(locale);
  const canRead = can(actor, PERMISSIONS.REPORTS_READ);
  const canExportCsv = can(actor, PERMISSIONS.REPORTS_EXPORT_CSV);

  const cardsHtml = REPORT_CATALOG.map((rep) => {
    const jsonUrl = `/api/admin/reports/${rep.key}`;
    const csvUrl = `/api/admin/reports/${rep.key}.csv`;
    return `<article class="aw-card aw-report-card" data-report-type="${escapeHtml(rep.key)}">
      <div class="aw-card-header">
        <div class="aw-card-title-row">
          ${icon("reports")}
          <h3>${escapeHtml(t(loc, rep.arTitle, rep.frTitle))}</h3>
        </div>
        <code class="aw-code-tag">${escapeHtml(rep.key)}</code>
      </div>
      <p class="aw-muted">${escapeHtml(t(loc, rep.arDesc, rep.frDesc))}</p>
      <div class="aw-report-actions">
        ${
          canRead
            ? `<a class="aw-btn aw-btn--soft aw-btn--sm" href="${escapeHtml(jsonUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t(loc, "عرض JSON", "Voir JSON"))}</a>`
            : ""
        }
        ${
          canExportCsv
            ? `<a class="aw-btn aw-btn--primary aw-btn--sm" href="${escapeHtml(csvUrl)}">${icon("download")}<span>${escapeHtml(t(loc, "تصدير CSV آمن", "Exporter CSV sécurisé"))}</span></a>`
            : ""
        }
      </div>
    </article>`;
  }).join("");

  return `
  <section class="aw-section">
    <div class="aw-card aw-card--subtle">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "التقارير الداخلية الثمانية", "Les 8 Rapports Internes"))}</h2>
          <p class="aw-muted">${escapeHtml(t(loc, "جميع ملفات CSV محمية ضد حقن الصيغ (Formula-Safe CSV) وتخضع لصلاحية التصدير.", "Tous les exports CSV sont protégés contre l'injection de formules (Formula-Safe CSV) et soumis aux permissions RBAC."))}</p>
        </div>
      </div>
    </div>
    <div class="aw-report-grid">
      ${cardsHtml}
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// 13. Admin Staff & Roles View (6 Role Badges, Create Staff, Last Super Admin Notice, ZERO Hashes)
// ---------------------------------------------------------------------------

export function renderAdminStaffView({ locale = "ar", staff = [], actor = null } = {}) {
  const loc = resolveLocale(locale);
  const items = normalizeList(staff, "staff", "users", "rows");
  const canManage = can(actor, PERMISSIONS.USERS_MANAGE_ROLES);

  const rowsHtml =
    items.length === 0
      ? renderEmptyRow(5, "staff", t(loc, "لا يوجد أعضاء فريق مسجلون", "Aucun membre d'équipe enregistré"), t(loc, "أضف أعضاء الفريق وحدّد أدوارهم من نموذج الإنشاء أدناه.", "Ajoutez les membres de l'équipe et attribuez leurs rôles RBAC ci-dessous."))
      : items
          .map((member) => {
            // Explicitly project ONLY safe fields — NEVER password hashes or tokens.
            const id = member.id || member.staff_user_id || "";
            const email = member.email || "—";
            const fullName = member.full_name || member.fullName || email;
            const roles = Array.isArray(member.roles) ? member.roles : [];
            const isActive = member.is_active !== false && member.isActive !== false;

            const roleCheckboxes = ALL_ROLES.map((r) => {
              const checked = roles.includes(r) ? "checked" : "";
              const label = ROLE_LABELS[r] ? t(loc, ROLE_LABELS[r].ar, ROLE_LABELS[r].fr) : r;
              return `<label class="aw-checkbox-inline">
                <input type="checkbox" name="roles" value="${escapeHtml(r)}" ${checked} />
                <span>${escapeHtml(label)}</span>
              </label>`;
            }).join("");

            return `<tr>
              <td>
                <div class="aw-cell-primary">${escapeHtml(fullName)}</div>
                <div class="aw-cell-secondary">${escapeHtml(email)}</div>
              </td>
              <td><div class="aw-badge-list">${roles.map((r) => renderRoleBadge(r, loc)).join("")}</div></td>
              <td>${renderStatusDot(isActive ? "ACTIVE" : "INACTIVE", isActive ? t(loc, "نشط", "Actif") : t(loc, "معطّل", "Désactivé"))}</td>
              <td>${escapeHtml(safeDate(member.created_at || member.createdAt))}</td>
              <td class="aw-actions-cell">
                ${
                  canManage && id
                    ? `<details class="aw-inline-details">
                        <summary class="aw-btn aw-btn--soft aw-btn--xs">${escapeHtml(t(loc, "تعديل الأدوار", "Modifier rôles"))}</summary>
                        <form class="aw-form aw-form--compact" data-staff-roles-form data-method="PATCH" data-endpoint="/api/admin/staff/${escapeHtml(encodeURIComponent(id))}/roles">
                          <div class="aw-role-check-list">${roleCheckboxes}</div>
                          <button type="submit" class="aw-btn aw-btn--primary aw-btn--xs">${escapeHtml(t(loc, "حفظ الأدوار", "Enregistrer"))}</button>
                        </form>
                      </details>
                      <button
                        type="button"
                        class="aw-btn ${isActive ? "aw-btn--danger" : "aw-btn--soft"} aw-btn--xs"
                        data-staff-toggle-active="${escapeHtml(id)}"
                        data-next-active="${isActive ? "false" : "true"}"
                        data-endpoint="/api/admin/staff/${escapeHtml(encodeURIComponent(id))}/status"
                      >${escapeHtml(isActive ? t(loc, "تعطيل", "Désactiver") : t(loc, "تفعيل", "Activer"))}</button>`
                    : `<span class="aw-muted">—</span>`
                }
              </td>
            </tr>`;
          })
          .join("");

  const createStaffHtml = canManage
    ? `<article class="aw-card">
        <div class="aw-card-header">
          <h3>${escapeHtml(t(loc, "إضافة عضو فريق جديد", "Ajouter un membre d'équipe"))}</h3>
        </div>
        <form class="aw-form" method="post" action="/api/admin/staff" data-staff-create-form>
          <div class="aw-form-grid">
            <div class="aw-field">
              <label class="aw-label" for="staff-fullname">${escapeHtml(t(loc, "الاسم الكامل", "Nom complet"))}</label>
              <input id="staff-fullname" class="aw-input" type="text" name="fullName" required />
            </div>
            <div class="aw-field">
              <label class="aw-label" for="staff-email">${escapeHtml(t(loc, "البريد الإلكتروني", "Adresse e-mail"))}</label>
              <input id="staff-email" class="aw-input" type="email" name="email" required />
            </div>
          </div>
          <div class="aw-field">
            <label class="aw-label" for="staff-password">${escapeHtml(t(loc, "كلمة مرور مؤقتة قوية", "Mot de passe initial sécurisé"))}</label>
            <input id="staff-password" class="aw-input" type="password" name="password" minlength="12" required autocomplete="new-password" />
          </div>
          <fieldset class="aw-fieldset">
            <legend class="aw-label">${escapeHtml(t(loc, "تعيين الأدوار (6 أدوار معتمدة)", "Attribuer les rôles (6 rôles RBAC)"))}</legend>
            <div class="aw-role-check-list">
              ${ALL_ROLES.map(
                (r) => `<label class="aw-checkbox-inline">
                  <input type="checkbox" name="roles" value="${escapeHtml(r)}" />
                  <span>${escapeHtml(t(loc, ROLE_LABELS[r].ar, ROLE_LABELS[r].fr))}</span>
                </label>`,
              ).join("")}
            </div>
          </fieldset>
          <div class="aw-form-actions">
            <button type="submit" class="aw-btn aw-btn--primary aw-btn--sm">${icon("plus")}<span>${escapeHtml(t(loc, "إنشاء الحساب", "Créer le compte"))}</span></button>
          </div>
        </form>
      </article>`
    : "";

  return `
  <section class="aw-section">
    <div class="aw-notice aw-notice--wine" role="note">
      ${icon("staff")}
      <div>
        <strong>${escapeHtml(t(loc, "حماية آخر مشرف أعلى (Last Super Admin Protection)", "Protection du dernier Super Admin (Last Super Admin)"))}</strong>
        <p class="aw-muted">${escapeHtml(t(loc, "يمنع النظام تعطيل آخر حساب نشط يحمل دور OWNER_SUPER_ADMIN أو سحب صلاحيته، وتُبطل الجلسات تلقائياً عند أي تغيير في الصلاحيات.", "Le système interdit la désactivation ou la révocation du dernier compte OWNER_SUPER_ADMIN actif, et révoque immédiatement les sessions lors de tout changement de privilèges."))}</p>
      </div>
    </div>
  </section>

  <section class="aw-section">
    <div class="aw-card">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "الفريق والأدوار الستة", "Équipe & Matrice des 6 rôles"))}</h2>
          <div class="aw-badge-list">
            ${ALL_ROLES.map((r) => renderRoleBadge(r, loc)).join("")}
          </div>
        </div>
      </div>
      <div class="aw-table-wrap">
        <table class="aw-table">
          <thead>
            <tr>
              <th>${escapeHtml(t(loc, "العضو", "Membre"))}</th>
              <th>${escapeHtml(t(loc, "الأدوار", "Rôles"))}</th>
              <th>${escapeHtml(t(loc, "الحالة", "Statut"))}</th>
              <th>${escapeHtml(t(loc, "تاريخ الإضافة", "Ajouté le"))}</th>
              <th>${escapeHtml(t(loc, "الإجراءات", "Actions"))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </section>
  ${createStaffHtml ? `<section class="aw-section">${createStaffHtml}</section>` : ""}`;
}

// ---------------------------------------------------------------------------
// 14. Admin Settings View (Operational Settings — Zero Secrets)
// ---------------------------------------------------------------------------

export function renderAdminSettingsView({ locale = "ar", settings = {}, actor = null } = {}) {
  const loc = resolveLocale(locale);
  const canWrite = can(actor, PERMISSIONS.SETTINGS_WRITE);

  // Normalize settings whether passed as { settings: [...] }, array of { key, value }, or plain map
  const settingsMap = new Map();
  const list = normalizeList(settings, "settings", "rows");
  if (list.length > 0) {
    for (const row of list) {
      if (row && row.key) {
        settingsMap.set(row.key, row.value ?? row.value_json ?? {});
      }
    }
  } else if (settings && typeof settings === "object" && !Array.isArray(settings)) {
    for (const [k, v] of Object.entries(settings)) {
      if (k !== "settings" && k !== "rows") {
        settingsMap.set(k, v);
      }
    }
  }

  const cardsHtml = ALLOWED_SETTING_KEYS.map((spec) => {
    const rawVal = settingsMap.get(spec.key) ?? {};
    const safeJson = JSON.stringify(rawVal, null, 2);
    return `<article class="aw-card">
      <div class="aw-card-header">
        <div>
          <h3>${escapeHtml(t(loc, spec.arTitle, spec.frTitle))}</h3>
          <p class="aw-muted">${escapeHtml(t(loc, spec.arDesc, spec.frDesc))}</p>
        </div>
        <code class="aw-code-tag">${escapeHtml(spec.key)}</code>
      </div>
      ${
        canWrite
          ? `<form class="aw-form" data-setting-form data-method="PUT" data-setting-key="${escapeHtml(spec.key)}" data-endpoint="/api/admin/settings/${escapeHtml(spec.key)}">
              <textarea class="aw-textarea aw-code-input" name="valueJson" rows="4" dir="ltr" aria-label="${escapeHtml(spec.key)}">${escapeHtml(safeJson)}</textarea>
              <div class="aw-form-actions">
                <button type="submit" class="aw-btn aw-btn--primary aw-btn--sm">${escapeHtml(t(loc, "حفظ الإعداد", "Enregistrer"))}</button>
              </div>
            </form>`
          : `<pre class="aw-code-block" dir="ltr">${escapeHtml(safeJson)}</pre>`
      }
    </article>`;
  }).join("");

  return `
  <section class="aw-section">
    <div class="aw-notice aw-notice--stone" role="note">
      ${icon("lock")}
      <div>
        <strong>${escapeHtml(t(loc, "عزل الأسرار ومفاتيح الربط", "Isolation stricte des secrets"))}</strong>
        <p class="aw-muted">${escapeHtml(t(loc, "تُخزّن الإعدادات التشغيلية العامة هنا فقط. يُمنع حفظ كلمات المرور أو مفاتيح API أو أسرار الدفع في قاعدة الإعدادات.", "Seuls les paramètres opérationnels non sensibles sont gérés ici. Les mots de passe, clés API et secrets bancaires sont strictement exclus."))}</p>
      </div>
    </div>
  </section>
  <section class="aw-section aw-grid-2">
    ${cardsHtml}
  </section>`;
}

// ---------------------------------------------------------------------------
// 15. Admin Audit Log View (Append-Only Immutable Audit Trail Table)
// ---------------------------------------------------------------------------

export function renderAdminAuditLogView({ locale = "ar", auditData = {}, actor = null } = {}) {
  const loc = resolveLocale(locale);
  const logs = normalizeList(auditData, "logs", "entries", "rows");
  const total = safeInt(auditData?.total ?? logs.length, logs.length);

  const rowsHtml =
    logs.length === 0
      ? renderEmptyRow(6, "audit", t(loc, "لا توجد سجلات تدقيق مطابقة", "Aucune entrée dans le journal d'audit"), t(loc, "تُوثّق جميع الإجراءات الإدارية الحساسة هنا بشكل دائم.", "Toutes les opérations administratives sensibles sont consignées ici."))
      : logs
          .map((entry) => {
            const timestamp = safeDate(entry.created_at || entry.createdAt || entry.timestamp);
            const actorLabel = entry.actor_email || entry.actorEmail || entry.actor_staff_id || entry.actorStaffId || "SYSTEM";
            const action = entry.action || "—";
            const entityType = entry.entity_type || entry.entityType || "—";
            const entityId = entry.entity_id || entry.entityId || "";
            const outcome = entry.outcome || "SUCCESS";
            const correlationId = entry.correlation_id || entry.correlationId || "—";

            return `<tr>
              <td>${escapeHtml(timestamp)}</td>
              <td>${escapeHtml(actorLabel)}</td>
              <td><code>${escapeHtml(action)}</code></td>
              <td>${escapeHtml(entityType)}${entityId ? ` <small class="aw-muted">(${escapeHtml(entityId)})</small>` : ""}</td>
              <td>${renderStatusDot(outcome)}</td>
              <td><code>${escapeHtml(correlationId)}</code></td>
            </tr>`;
          })
          .join("");

  return `
  <section class="aw-section">
    <div class="aw-notice aw-notice--stone" role="note">
      ${icon("audit")}
      <div>
        <strong>${escapeHtml(t(loc, "سجل تدقيق غير قابل للتعديل (Append-Only Immutable)", "Journal d'audit immuable (Append-Only)"))}</strong>
        <p class="aw-muted">${escapeHtml(t(loc, "هذا السجل للقراءة فقط — لا يمكن تعديل أو حذف أي قيد مسجل لأغراض الامتثال والأمان.", "Ce journal est strictement en lecture seule — aucune entrée ne peut être modifiée ou supprimée."))}</p>
      </div>
    </div>
  </section>

  <section class="aw-section">
    <div class="aw-card">
      <div class="aw-card-header">
        <div>
          <h2>${escapeHtml(t(loc, "سجل التدقيق الأمني والتشغيلي", "Journal d'audit sécurité & opérations"))}</h2>
          <p class="aw-muted">${escapeHtml(t(loc, `إجمالي السجلات المعروضة: ${total}`, `Total des entrées : ${total}`))}</p>
        </div>
        ${can(actor, PERMISSIONS.AUDIT_LOG_READ) ? `<a class="aw-btn aw-btn--soft aw-btn--sm" href="/api/admin/audit-logs" target="_blank" rel="noopener noreferrer">JSON</a>` : ""}
      </div>
      <div class="aw-table-wrap">
        <table class="aw-table">
          <thead>
            <tr>
              <th>${escapeHtml(t(loc, "التوقيت", "Horodatage"))}</th>
              <th>${escapeHtml(t(loc, "المنفّذ", "Acteur"))}</th>
              <th>${escapeHtml(t(loc, "الإجراء", "Action"))}</th>
              <th>${escapeHtml(t(loc, "الكيان", "Entité"))}</th>
              <th>${escapeHtml(t(loc, "النتيجة", "Issue"))}</th>
              <th>${escapeHtml(t(loc, "معرّف التتبع", "Correlation ID"))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// 16. Admin Boutique Studio View (V11 Live Preview + Cutout + 3D + 4-Angle Studio)
// ---------------------------------------------------------------------------

const BOUTIQUE_LIGHTING_OPTIONS = [
  { value: "warm", ar: "دافئة فاخرة", fr: "Chaude" },
  { value: "bright", ar: "استوديو ساطع", fr: "Studio lumineux" },
  { value: "evening", ar: "مسائية ناعمة", fr: "Soirée tamisée" },
];

const BOUTIQUE_ANGLE_SLOTS = [
  { index: 0, ar: "أمام", fr: "Face" },
  { index: 1, ar: "يمين", fr: "Droite" },
  { index: 2, ar: "خلف", fr: "Dos" },
  { index: 3, ar: "يسار", fr: "Gauche" },
];

export function renderAdminBoutiqueView({ locale = "ar", products = [], boutiqueConfig = {}, actor = null } = {}) {
  const loc = resolveLocale(locale);
  const canWrite = can(actor, PERMISSIONS.PRODUCTS_WRITE);
  const allProducts = normalizeList(products, "products", "items");
  const publishedProducts = allProducts.filter(
    (p) => p && String(p.status || "").toUpperCase() === "PUBLISHED",
  );

  const currentRoomImage =
    (typeof boutiqueConfig?.roomImage === "string" && boutiqueConfig.roomImage.trim()) ||
    DEFAULT_BOUTIQUE_ROOM_IMAGE;

  const rawLighting = String(boutiqueConfig?.lightingPreset || "warm").trim().toLowerCase();
  const lightingPreset = ["warm", "bright", "evening"].includes(rawLighting) ? rawLighting : "warm";
  const showBag = boutiqueConfig?.showBag !== false;

  // Map existing boutiqueConfig items by productId or slug
  const configByKey = new Map();
  const rawConfigItems = Array.isArray(boutiqueConfig?.items) ? boutiqueConfig.items : [];
  rawConfigItems.forEach((entry, idx) => {
    if (!entry || typeof entry !== "object") return;
    const normalized = { ...entry, _idx: idx };
    if (entry.productId) configByKey.set(String(entry.productId), normalized);
    if (entry.slug) configByKey.set(String(entry.slug).toLowerCase(), normalized);
  });

  const normalizedItems = publishedProducts.map((p, idx) => {
    const id = String(p.id || p.product_id || "");
    const slug = String(p.slug || "");
    const cfg = configByKey.get(id) || configByKey.get(slug.toLowerCase()) || null;
    const nameAr = p.translations?.ar?.name || p.name_ar || p.nameAr || slug;
    const nameFr = p.translations?.fr?.name || p.name_fr || p.nameFr || slug;
    const displayName = loc === "ar" ? nameAr : nameFr;
    const secondaryName = loc === "ar" ? nameFr : nameAr;
    const modelName = p.modelName || p.model_name || p.variants?.[0]?.attributes?.modelName || "";
    const priceCentimes = p.basePriceCentimes ?? p.base_price_centimes ?? 0;

    const media = Array.isArray(p.media) ? p.media : [];
    const fallbackModelImg =
      media.find((m) => m.mediaType === "IMAGE" || m.media_type === "IMAGE")?.url ||
      media[0]?.url ||
      `/assets/boutique/model_${idx % 8}.webp`;
    const fallbackHangerImg =
      media.find(
        (m) =>
          (m.mediaType === "DETAIL_IMAGE" || m.media_type === "DETAIL_IMAGE") &&
          String(m.url || "").includes("abaya_"),
      )?.url || `/assets/boutique/abaya_${idx % 8}.webp`;

    const enabled = cfg ? cfg.enabled !== false && cfg.showInBoutique !== false : idx < 8;
    const displayOrder = safeInt(cfg?.displayOrder ?? cfg?.order ?? idx + 1, idx + 1);
    const rawCat = String(
      cfg?.category || cfg?.cat || p.variants?.[0]?.attributes?.boutiqueCategory || "classic",
    ).toLowerCase();
    const selectedCat = ["lace", "satin", "cape", "classic"].includes(rawCat) ? rawCat : "classic";
    const modelImage = (cfg?.modelImage && String(cfg.modelImage).trim()) || fallbackModelImg;
    const hangerImage = (cfg?.hangerImage && String(cfg.hangerImage).trim()) || fallbackHangerImg;
    const video360Url = (cfg?.video360Url && String(cfg.video360Url).trim()) || "";
    const rawAngles = Array.isArray(cfg?.angles) ? cfg.angles : [];
    const angles = [0, 1, 2, 3].map((slotIdx) =>
      typeof rawAngles[slotIdx] === "string" ? rawAngles[slotIdx].trim() : "",
    );
    const rawOffset = Number(cfg?.hangerOffsetY ?? 0);
    const hangerOffsetY = Number.isFinite(rawOffset)
      ? Math.max(-40, Math.min(40, Math.trunc(rawOffset)))
      : 0;

    return {
      idx,
      id,
      slug,
      displayName,
      secondaryName,
      modelName,
      priceCentimes,
      enabled,
      displayOrder,
      selectedCat,
      modelImage,
      hangerImage,
      video360Url,
      angles,
      hangerOffsetY,
    };
  });

  const enabledForPreview = normalizedItems
    .filter((item) => item.enabled)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const livePreviewItemsHtml =
    enabledForPreview.length === 0
      ? `<div class="aw-live-empty">${escapeHtml(t(loc, "لا توجد قطع مفعّلة على الرف حالياً", "Aucune pièce activée sur le portant"))}</div>`
      : enabledForPreview
          .map((item) => {
            const angleCount = item.angles.filter(Boolean).length;
            const badgesHtml =
              item.video360Url || angleCount >= 2
                ? `<span class="aw-live-badge aw-live-badge--360">360°</span>`
                : "";
            return `<div class="aw-live-hanger-item" data-live-offset-y="${item.hangerOffsetY}" title="${escapeHtml(item.displayName)}">
              <span class="aw-live-hook" aria-hidden="true"></span>
              <div class="aw-live-hanger-media">
                <img src="${escapeHtml(item.hangerImage)}" alt="${escapeHtml(item.displayName)}" loading="lazy" />
                ${badgesHtml ? `<div class="aw-live-hanger-badges">${badgesHtml}</div>` : ""}
              </div>
              <span class="aw-live-hanger-caption">${escapeHtml(item.displayName)}</span>
            </div>`;
          })
          .join("");

  const lightingOptionsHtml = BOUTIQUE_LIGHTING_OPTIONS.map(
    (opt) =>
      `<option value="${opt.value}"${opt.value === lightingPreset ? " selected" : ""}>${escapeHtml(t(loc, opt.ar, opt.fr))}</option>`,
  ).join("");

  const productCardsHtml =
    normalizedItems.length === 0
      ? `<div class="aw-empty-state">
          <span class="aw-empty-icon">${icon("sparkles")}</span>
          <p class="aw-empty-title">${escapeHtml(t(loc, "لا توجد منتجات منشورة بعد", "Aucun produit publié pour le moment"))}</p>
          <p class="aw-empty-desc">${escapeHtml(t(loc, "انشري منتجات العبايات أولاً في قسم المنتجات لتظهر هنا على رف البوتيك.", "Publiez vos abayas dans la section Produits pour les afficher sur le portant du showroom."))}</p>
        </div>`
      : normalizedItems
          .map((item) => {
            const {
              idx,
              id,
              slug,
              displayName,
              secondaryName,
              modelName,
              priceCentimes,
              enabled,
              displayOrder,
              selectedCat,
              modelImage,
              hangerImage,
              video360Url,
              angles,
              hangerOffsetY,
            } = item;

            const catOptionsHtml = BOUTIQUE_CATEGORY_OPTIONS.map(
              (opt) =>
                `<option value="${opt.value}"${opt.value === selectedCat ? " selected" : ""}>${escapeHtml(t(loc, opt.ar, opt.fr))}</option>`,
            ).join("");

            const offsetLabel =
              hangerOffsetY > 0 ? `+${hangerOffsetY}px` : `${hangerOffsetY}px`;
            const angleCount = angles.filter(Boolean).length;

            const anglesGridHtml = BOUTIQUE_ANGLE_SLOTS.map((slot) => {
              const angleVal = angles[slot.index] || "";
              const labelText = t(loc, slot.ar, slot.fr);
              return `<div class="aw-boutique-angle-slot">
                <div class="aw-boutique-angle-head">
                  <label class="aw-label" for="btq-angle-${idx}-${slot.index}">${escapeHtml(labelText)}</label>
                  <div class="aw-boutique-angle-thumb-wrap">
                    <img class="aw-boutique-angle-thumb" src="${escapeHtml(angleVal)}" alt="${escapeHtml(labelText)}" data-b-angle-thumb="${slot.index}"${angleVal ? "" : " hidden"} loading="lazy" />
                  </div>
                </div>
                <input id="btq-angle-${idx}-${slot.index}" class="aw-input aw-input--sm" type="text" dir="ltr" placeholder="/assets/boutique/studio/..." value="${escapeHtml(angleVal)}" data-b-angle="${slot.index}"${canWrite ? "" : " disabled"} />
                ${
                  canWrite
                    ? `<input class="aw-boutique-file-input" type="file" accept="image/webp,image/png,image/jpeg,image/*" data-b-angle-file="${slot.index}" aria-label="${escapeHtml(t(loc, `رفع زاوية ${slot.ar}`, `Téléverser angle ${slot.fr}`))}" />`
                    : ""
                }
              </div>`;
            }).join("");

            return `<article class="aw-boutique-item-card" data-boutique-item-row data-product-id="${escapeHtml(id)}" data-product-slug="${escapeHtml(slug)}" data-product-name="${escapeHtml(displayName)}">
              <div class="aw-boutique-item-head">
                <div>
                  <div class="aw-cell-primary">${escapeHtml(displayName)}</div>
                  <div class="aw-cell-secondary">
                    ${escapeHtml(secondaryName)} · <code>${escapeHtml(slug)}</code> · ${escapeHtml(safeMoney(priceCentimes, loc))}
                    ${modelName ? ` · <span class="aw-badge aw-badge--wine">${escapeHtml(modelName)}</span>` : ""}
                  </div>
                </div>
                <label class="aw-neo-switch">
                  <input type="checkbox" name="showInBoutique" value="true" data-b-enabled${enabled ? " checked" : ""}${canWrite ? "" : " disabled"} />
                  <span>${escapeHtml(t(loc, "إظهار في البوتيك", "Afficher"))}</span>
                </label>
              </div>

              <div class="aw-boutique-item-controls">
                <div class="aw-field">
                  <label class="aw-label" for="btq-order-${idx}">${escapeHtml(t(loc, "الترتيب", "Ordre"))}</label>
                  <input id="btq-order-${idx}" class="aw-input aw-input--sm" type="number" min="1" max="99" step="1" name="displayOrder" value="${displayOrder}" data-b-order${canWrite ? "" : " disabled"} />
                </div>
                <div class="aw-field">
                  <label class="aw-label" for="btq-cat-${idx}">${escapeHtml(t(loc, "تصنيف الرف", "Catégorie du portant"))}</label>
                  <select id="btq-cat-${idx}" class="aw-select aw-select--sm" name="boutiqueCategory" data-b-cat${canWrite ? "" : " disabled"}>
                    ${catOptionsHtml}
                  </select>
                </div>
                ${
                  canWrite
                    ? `<div class="aw-boutique-studio-packs">
                        <span class="aw-label">${escapeHtml(t(loc, "حزم الاستوديو الجاهزة (بنقرة واحدة)", "Packs Studio prêts (1 clic)"))}</span>
                        <div class="aw-boutique-pack-btns">
                          <button type="button" class="aw-btn aw-btn--soft aw-btn--sm" data-b-apply-studio="black">
                            ${icon("sparkles")}
                            <span>${escapeHtml(t(loc, "تطبيق حزمة الاستوديو — أسود", "Pack Studio — Noir"))}</span>
                          </button>
                          <button type="button" class="aw-btn aw-btn--soft aw-btn--sm" data-b-apply-studio="navy">
                            ${icon("sparkles")}
                            <span>${escapeHtml(t(loc, "تطبيق حزمة الاستوديو — كحلي", "Pack Studio — Bleu Nuit"))}</span>
                          </button>
                        </div>
                      </div>`
                    : ""
                }
              </div>

              <div class="aw-boutique-media-grid">
                <div class="aw-boutique-media-box aw-boutique-media-box--hanger">
                  <div class="aw-boutique-checkerboard">
                    <img class="aw-boutique-thumb aw-boutique-thumb--hanger" src="${escapeHtml(hangerImage)}" alt="${escapeHtml(t(loc, "صورة العلاقة الشفافة", "Image cintre transparent"))}" data-b-hanger-thumb loading="lazy" />
                  </div>
                  <div class="aw-boutique-media-inputs">
                    <label class="aw-label" for="btq-hanger-url-${idx}">${escapeHtml(t(loc, "صورة العلاقة الشفافة (PNG / WebP)", "Image cintre transparent (PNG / WebP)"))}</label>
                    <input id="btq-hanger-url-${idx}" class="aw-input aw-input--sm" type="text" dir="ltr" name="hangerImage" value="${escapeHtml(hangerImage)}" data-b-hanger-url${canWrite ? "" : " disabled"} />
                    ${
                      canWrite
                        ? `<div class="aw-boutique-hanger-actions">
                            <input class="aw-boutique-file-input" type="file" accept="image/webp,image/png,image/jpeg,image/*" data-b-hanger-file aria-label="${escapeHtml(t(loc, "رفع صورة العلاقة", "Téléverser image cintre"))}" />
                            <button type="button" class="aw-btn aw-btn--soft aw-btn--sm" data-b-remove-bg>
                              ${icon("sparkles")}
                              <span>${escapeHtml(t(loc, "إزالة الخلفية البيضاء تلقائياً", "Supprimer le fond blanc"))}</span>
                            </button>
                          </div>`
                        : ""
                    }
                    <div class="aw-boutique-offset-control">
                      <div class="aw-boutique-offset-head">
                        <label class="aw-label" for="btq-offset-${idx}">${escapeHtml(t(loc, "ارتفاع العلاقة العمودي", "Décalage vertical cintre"))}</label>
                        <span class="aw-badge aw-badge--gold" data-b-offset-val>${escapeHtml(offsetLabel)}</span>
                      </div>
                      <input id="btq-offset-${idx}" class="aw-boutique-range" type="range" min="-40" max="40" step="1" value="${hangerOffsetY}" data-b-offset-y${canWrite ? "" : " disabled"} />
                    </div>
                  </div>
                </div>

                <div class="aw-boutique-media-box">
                  <div class="aw-boutique-model-wrap">
                    <img class="aw-boutique-thumb" src="${escapeHtml(modelImage)}" alt="${escapeHtml(t(loc, "صورة على العارضة", "Photo sur mannequin"))}" data-b-model-thumb loading="lazy" />
                  </div>
                  <div class="aw-boutique-media-inputs">
                    <label class="aw-label" for="btq-model-url-${idx}">${escapeHtml(t(loc, "صورة العارضة (URL أو رفع)", "Image mannequin (URL ou fichier)"))}</label>
                    <input id="btq-model-url-${idx}" class="aw-input aw-input--sm" type="text" dir="ltr" name="modelImage" value="${escapeHtml(modelImage)}" data-b-model-url${canWrite ? "" : " disabled"} />
                    ${
                      canWrite
                        ? `<input class="aw-boutique-file-input" type="file" accept="image/webp,image/png,image/jpeg,image/*" data-b-model-file aria-label="${escapeHtml(t(loc, "رفع صورة العارضة", "Téléverser image mannequin"))}" />`
                        : ""
                    }

                    <div class="aw-boutique-video360-box">
                      <label class="aw-label" for="btq-video360-url-${idx}">
                        ${icon("sparkles")}
                        <span>${escapeHtml(t(loc, "فيديو الدوران 360° (MP4)", "Vidéo rotation 360° (MP4)"))}</span>
                      </label>
                      <input id="btq-video360-url-${idx}" class="aw-input aw-input--sm" type="text" dir="ltr" name="video360Url" placeholder="/assets/boutique/videos/black-abaya-360.mp4" value="${escapeHtml(video360Url)}" data-b-video360-url${canWrite ? "" : " disabled"} />
                      ${
                        canWrite
                          ? `<div class="aw-boutique-video360-actions">
                               <button type="button" class="aw-btn aw-btn--soft aw-btn--sm" data-b-apply-video360="black">
                                 ${icon("sparkles")}
                                 <span>${escapeHtml(t(loc, "تطبيق فيديو 360° — العباية السوداء", "Appliquer vidéo 360° — Abaya Noire"))}</span>
                               </button>
                             </div>
                             <p class="aw-muted aw-boutique-hint">${escapeHtml(t(loc, "أدخلي مساراً محلياً (/assets/boutique/videos/...) أو رابط MP4 خارجياً (https://...mp4).", "Chemin local (/assets/boutique/videos/...) ou URL MP4 externe (https://...mp4)."))}</p>`
                          : ""
                      }
                    </div>
                  </div>
                </div>
              </div>

              <details class="aw-boutique-angles-details"${angleCount > 0 ? " open" : ""}>
                <summary class="aw-boutique-angles-summary">
                  <span>${escapeHtml(t(loc, "صور الاستوديو بـ 4 زوايا (عرض 360°)", "Photos Studio 4 angles (vue 360°)"))}</span>
                  <span class="aw-badge aw-badge--wine" data-b-angles-count>${angleCount}/4</span>
                </summary>
                <div class="aw-boutique-angles-grid">
                  ${anglesGridHtml}
                </div>
              </details>

              <div class="aw-boutique-row-status" data-b-row-status role="status" aria-live="polite" hidden></div>
            </article>`;
          })
          .join("");

  return `
  <form class="aw-form" method="post" action="/api/admin/boutique-config" data-admin-boutique-form data-method="PUT" data-endpoint="/api/admin/boutique-config">
    <section class="aw-section">
      <article class="aw-card aw-boutique-live-card">
        <div class="aw-card-header">
          <div class="aw-card-title-row">
            ${icon("sparkles")}
            <div>
              <h2>${escapeHtml(t(loc, "المعاينة الحية لرف البوتيك", "Aperçu en direct du portant showroom"))}</h2>
              <p class="aw-muted">${escapeHtml(t(loc, "تتحدّث المعاينة فوراً عند تغيير الديكور، الإضاءة، الحقيبة، الترتيب، العلاقة، أو فيديو وزوايا 360°.", "L'aperçu se met à jour en temps réel selon le décor, l'éclairage, le sac, l'ordre, le décalage et le badge 360°."))}</p>
            </div>
          </div>
          <div class="aw-boutique-live-header-actions">
            <span class="aw-badge aw-badge--gold" data-live-enabled-count>${enabledForPreview.length} ${escapeHtml(t(loc, "قطع على الرف", "pièce(s)"))}</span>
            <a class="aw-btn aw-btn--soft aw-btn--sm" href="/${loc}/boutique" target="_blank" rel="noopener noreferrer">
              ${icon("globe")}
              <span>${escapeHtml(t(loc, "فتح غرفة البوتيك", "Ouvrir le showroom"))}</span>
            </a>
          </div>
        </div>

        <div class="aw-boutique-live-frame">
          <div class="aw-boutique-live-stage" data-boutique-live-preview data-lighting="${escapeHtml(lightingPreset)}">
            <img class="aw-live-room-bg" src="${escapeHtml(currentRoomImage)}" alt="${escapeHtml(t(loc, "معاينة خلفية غرفة العرض", "Aperçu du décor"))}" data-live-room-img />
            <div class="aw-live-lighting-overlay" aria-hidden="true"></div>
            <div class="aw-live-rail-bar" aria-hidden="true"></div>
            <div class="aw-live-rail-track" data-live-rail-track>
              ${livePreviewItemsHtml}
            </div>
            <div class="aw-live-bag" data-live-bag${showBag ? "" : " hidden"} aria-hidden="true">
              <img src="/assets/boutique/bag.webp" alt="" />
            </div>
          </div>
        </div>
      </article>
    </section>

    <section class="aw-section">
      <article class="aw-card">
        <div class="aw-card-header">
          <div class="aw-card-title-row">
            ${icon("settings")}
            <div>
              <h2>${escapeHtml(t(loc, "ديكور الغرفة وأجواء الإضاءة", "Décor de la salle et ambiance lumineuse"))}</h2>
              <p class="aw-muted">${escapeHtml(t(loc, "خصّصي خلفية البوتيك، حرارة الإضاءة، وظهور حقيبة التسوق الفاخرة.", "Personnalisez l'arrière-plan du showroom, la chaleur d'éclairage et l'affichage du sac shopping."))}</p>
            </div>
          </div>
        </div>

        <div class="aw-boutique-room-grid">
          <div class="aw-boutique-room-preview">
            <img src="${escapeHtml(currentRoomImage)}" alt="${escapeHtml(t(loc, "معاينة خلفية غرفة العرض", "Aperçu du décor du showroom"))}" data-boutique-room-preview />
          </div>
          <div class="aw-form">
            <div class="aw-field">
              <label class="aw-label" for="boutique-room-url">${escapeHtml(t(loc, "رابط صورة الخلفية (URL أو Data URL)", "URL de l'image de fond (URL ou Data URL)"))}</label>
              <input id="boutique-room-url" class="aw-input" type="text" dir="ltr" name="roomImage" value="${escapeHtml(currentRoomImage)}" data-boutique-room-url${canWrite ? "" : " disabled"} />
            </div>
            <div class="aw-boutique-atmosphere-row">
              <div class="aw-field">
                <label class="aw-label" for="boutique-lighting">${escapeHtml(t(loc, "أجواء الإضاءة", "Ambiance lumineuse"))}</label>
                <select id="boutique-lighting" class="aw-select" name="lightingPreset" data-boutique-lighting${canWrite ? "" : " disabled"}>
                  ${lightingOptionsHtml}
                </select>
              </div>
              <div class="aw-field aw-boutique-bag-toggle-field">
                <span class="aw-label">${escapeHtml(t(loc, "حقيبة التسوق في المشهد", "Sac shopping dans le showroom"))}</span>
                <label class="aw-neo-switch">
                  <input type="checkbox" name="showBag" value="true" data-boutique-show-bag${showBag ? " checked" : ""}${canWrite ? "" : " disabled"} />
                  <span>${escapeHtml(t(loc, "إظهار الحقيبة الفاخرة", "Afficher le sac"))}</span>
                </label>
              </div>
            </div>
            ${
              canWrite
                ? `<div class="aw-dropzone">
                    <div class="aw-dropzone-inner">
                      ${icon("upload")}
                      <label class="aw-label" for="boutique-room-file">${escapeHtml(t(loc, "رفع صورة ديكور جديدة من جهازك", "Téléverser une nouvelle image de décor"))}</label>
                      <input id="boutique-room-file" type="file" accept="image/webp,image/png,image/jpeg,image/*" data-boutique-room-file />
                    </div>
                  </div>
                  <div class="aw-form-actions">
                    <button type="button" class="aw-btn aw-btn--soft aw-btn--sm" data-boutique-room-reset data-default-room="${DEFAULT_BOUTIQUE_ROOM_IMAGE}">
                      ${escapeHtml(t(loc, "استعادة ديكور الورشة الافتراضي", "Restaurer le décor Atelier par défaut"))}
                    </button>
                  </div>`
                : ""
            }
          </div>
        </div>
      </article>
    </section>

    <section class="aw-section">
      <article class="aw-card">
        <div class="aw-card-header">
          <div>
            <h2>${escapeHtml(t(loc, "استوديو القطع المعروضة على الرف", "Studio des pièces sur le portant"))}</h2>
            <p class="aw-muted">${escapeHtml(t(loc, `عدد المنتجات المنشورة المتاحة: ${publishedProducts.length} — تحكّمي في العلاقة الشفافة، إزالة الخلفية، الارتفاع، فيديو الدوران 360° (MP4)، وصور الزوايا الأربع.`, `${publishedProducts.length} produit(s) publié(s) — gérez détourage cintre, décalage, vidéo 360° (MP4) et photos 4 angles.`))}</p>
          </div>
          <span class="aw-badge aw-badge--wine">${escapeHtml(t(loc, "مرتبط بالكتالوج الحي", "Synchronisé au catalogue"))}</span>
        </div>

        <div class="aw-boutique-items-list" data-boutique-items-list>
          ${productCardsHtml}
        </div>

        <div class="aw-form-feedback" data-boutique-status data-form-feedback role="alert" aria-live="polite" hidden></div>

        ${
          canWrite
            ? `<div class="aw-form-actions aw-boutique-save-bar">
                <button type="submit" class="aw-btn aw-btn--primary" data-boutique-save>
                  ${icon("check")}
                  <span>${escapeHtml(t(loc, "حفظ وتحديث استوديو البوتيك", "Enregistrer le studio boutique"))}</span>
                </button>
              </div>`
            : ""
        }
      </article>
    </section>
  </form>`;
}
