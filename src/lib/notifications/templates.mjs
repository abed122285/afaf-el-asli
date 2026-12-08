import { escapeHtml } from "../security/session.mjs";
import { getDirection, resolveLocale } from "../i18n/index.mjs";

const TEMPLATES = Object.freeze({
  ORDER_CREATED: {
    ar: {
      subject: "تم استلام طلبك {{orderReference}} — عفاف الأصلي",
      body: "مرحباً، تم تسجيل طلبك رقم {{orderReference}} بنجاح لدى دار عفاف الأصلي.",
    },
    fr: {
      subject: "Commande {{orderReference}} enregistrée — AFAF EL ASLI",
      body: "Bonjour, votre commande {{orderReference}} a bien été enregistrée chez AFAF EL ASLI.",
    },
  },
  COD_AWAITING_CONFIRMATION: {
    ar: {
      subject: "طلبك {{orderReference}} بانتظار التأكيد الهاتفي",
      body: "طلبك رقم {{orderReference}} بانتظار التأكيد اليدوي عبر الهاتف أو واتساب قبل التحضير والشحن.",
    },
    fr: {
      subject: "Commande {{orderReference}} en attente de confirmation",
      body: "Votre commande {{orderReference}} attend une confirmation manuelle par téléphone ou WhatsApp avant préparation.",
    },
  },
  COD_CONFIRMED: {
    ar: {
      subject: "تم تأكيد طلبك {{orderReference}} — عفاف الأصلي",
      body: "تم تأكيد طلبك رقم {{orderReference}} وجارٍ التحضير للتسليم إلى شركة التوصيل.",
    },
    fr: {
      subject: "Commande {{orderReference}} confirmée — AFAF EL ASLI",
      body: "Votre commande {{orderReference}} est confirmée et en cours de préparation.",
    },
  },
  ORDER_CANCELLED: {
    ar: {
      subject: "تم إلغاء الطلب {{orderReference}}",
      body: "نعلمك بأنه تم إلغاء الطلب رقم {{orderReference}}.",
    },
    fr: {
      subject: "Commande {{orderReference}} annulée",
      body: "Nous vous informons que la commande {{orderReference}} a été annulée.",
    },
  },
  SHIPMENT_CREATED: {
    ar: {
      subject: "تم إنشاء شحنة طلبك {{orderReference}}",
      body: "تم تجهيز شحنة طلبك رقم {{orderReference}}. رمز التتبع: {{trackingReference}}.",
    },
    fr: {
      subject: "Expédition créée pour votre commande {{orderReference}}",
      body: "L'expédition de votre commande {{orderReference}} a été créée. Référence de suivi : {{trackingReference}}.",
    },
  },
  SHIPMENT_AVAILABLE_AT_STOP_DESK: {
    ar: {
      subject: "شحنتك {{trackingReference}} جاهزة في مكتب الاستلام",
      body: "شحنة الطلب {{orderReference}} (رمز التتبع {{trackingReference}}) جاهزة للاستلام في المكتب.",
    },
    fr: {
      subject: "Colis {{trackingReference}} disponible au Stop Desk",
      body: "Votre colis pour la commande {{orderReference}} ({{trackingReference}}) est disponible au point de retrait.",
    },
  },
  SHIPMENT_DELIVERED: {
    ar: {
      subject: "تم تسليم شحنة طلبك {{orderReference}}",
      body: "تم تسجيل تسليم شحنة الطلب {{orderReference}} (رمز التتبع {{trackingReference}}). شكراً لاختيارك عفاف الأصلي.",
    },
    fr: {
      subject: "Commande {{orderReference}} livrée",
      body: "Votre colis pour la commande {{orderReference}} ({{trackingReference}}) a été livré. Merci pour votre confiance.",
    },
  },
  PAYMENT_VERIFIED: {
    ar: {
      subject: "تم التحقق من دفع الطلب {{orderReference}}",
      body: "تم التحقق خادمياً من نجاح الدفع للطلب رقم {{orderReference}}.",
    },
    fr: {
      subject: "Paiement vérifié pour la commande {{orderReference}}",
      body: "Le paiement de votre commande {{orderReference}} a été vérifié côté serveur.",
    },
  },
});

/**
 * Renders a bilingual transactional notification template with strict escaping
 * for both plain-text (SMS/WhatsApp) and HTML (Email) outputs.
 */
export function renderNotificationTemplate({ templateCode, locale = "ar", variables = {}, format = "text" }) {
  const loc = resolveLocale(locale);
  const entry = TEMPLATES[templateCode]?.[loc];
  if (!entry) {
    throw new Error(`Unknown notification template '${templateCode}' for locale '${loc}'`);
  }
  const replaceVars = (str, htmlEscape) =>
    str.replace(/\{\{(\w+)\}\}/g, (_m, key) => {
      const raw = variables[key] !== undefined && variables[key] !== null ? String(variables[key]) : "";
      const clean = raw.replace(/[\r\n]+/g, " ").trim();
      return htmlEscape ? escapeHtml(clean) : clean;
    });

  const subject = replaceVars(entry.subject, false);
  const body = replaceVars(entry.body, format === "html");
  const dir = getDirection(loc);
  return {
    locale: loc,
    dir,
    subject,
    body: format === "html" ? `<div dir="${dir}" lang="${loc}"><p>${body}</p></div>` : body,
  };
}
