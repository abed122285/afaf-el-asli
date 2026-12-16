/**
 * AFAF EL ASLI — Framed Homepage Boutique Portal & Full-Screen Boutique View
 *
 * - renderHomepageBoutiquePortal(): Clean framed showcase window placed right below the homepage hero.
 * - renderBoutiquePage(): Full-screen interactive boutique rail page (/ar/boutique & /fr/boutique)
 *   with live catalog support, refined empty state, and Interactive 3D & 2.4x Zoom Detail Stage.
 */
import { escapeHtml } from "../../lib/security/session.mjs";
import { resolveLocale } from "../../lib/i18n/index.mjs";
import { BOUTIQUE_RAIL_ASSETS } from "../../lib/catalog/boutique-defaults.mjs";

function pick(locale, ar, fr) {
  return resolveLocale(locale) === "fr" ? fr : ar;
}

function resolveRoomImage(roomImage) {
  if (typeof roomImage === "string" && roomImage.trim()) {
    const trimmed = roomImage.trim();
    if (trimmed.startsWith("/") || trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
      return trimmed;
    }
  }
  return BOUTIQUE_RAIL_ASSETS.room;
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Framed Boutique Showcase Window for the Homepage (placed directly below the existing Hero).
 * Clean, undistorted high-res hanging abayas with only the single sleek bottom CTA button.
 * Gracefully renders the empty boutique room when railItems is empty (zero fake dresses).
 */
export function renderHomepageBoutiquePortal({ locale = "ar", railItems = [], roomImage } = {}) {
  const loc = resolveLocale(locale);
  const items = Array.isArray(railItems) ? railItems.slice(0, 8) : [];
  const count = Math.max(items.length, 1);
  const resolvedRoom = resolveRoomImage(roomImage);

  const abayasHtml = items
    .filter((item) => item && (item.hangerImage || item.modelImage))
    .map((item, idx) => {
      const leftPct = (((idx + 0.5) / count) * 100).toFixed(3);
      return `<div class="bp-abaya" style="left:${leftPct}%;z-index:${idx + 1}"><img src="${escapeHtml(
        item.hangerImage || item.modelImage,
      )}" alt="" loading="lazy" decoding="async"></div>`;
    })
    .join("");

  return `<section class="boutique-portal-section" id="boutique-portal" aria-label="${escapeHtml(
    pick(loc, "غرفة عرض بوتيك عفاف الأصلي", "Showroom interactif AFAF EL ASLI"),
  )}">
    <div class="container">
      <a class="bp-wrap" href="/${loc}/boutique" data-reveal aria-label="${escapeHtml(
        pick(loc, "ادخلي غرفة العرض الكاملة", "Entrer dans le showroom complet"),
      )}">
        <div class="bp-frame" id="boutiquePortalFrame">
          <div class="bp-scene">
            <img class="bp-room" src="${escapeHtml(resolvedRoom)}" alt="${escapeHtml(
              pick(loc, "غرفة عرض بوتيك عفاف الأصلي", "Showroom boutique AFAF EL ASLI"),
            )}" loading="lazy" decoding="async">
            <div class="bp-abayas" aria-hidden="true">${abayasHtml}</div>
            <img class="bp-bag" src="${BOUTIQUE_RAIL_ASSETS.bag}" alt="" loading="lazy" decoding="async">
          </div>
          <div class="bp-sheen" id="boutiquePortalSheen" aria-hidden="true"></div>
          <div class="bp-overlay">
            <span class="bp-enter-btn">${escapeHtml(
              pick(loc, "ادخلي غرفة العرض الكاملة", "Entrer dans le showroom complet"),
            )} <span class="bp-arrow" aria-hidden="true">${loc === "fr" ? "→" : "←"}</span></span>
          </div>
        </div>
      </a>
    </div>
  </section>`;
}

/**
 * Full-Screen Interactive Boutique Page (/:locale/boutique)
 * 100% CSP-safe (no inline executable JS, no inline onclick handlers).
 */
export function renderBoutiquePage({
  locale = "ar",
  railItems = [],
  csrfToken = "",
  cartCount = 0,
  wilayas = [],
  roomImage,
} = {}) {
  const loc = resolveLocale(locale);
  const dir = loc === "fr" ? "ltr" : "rtl";
  const otherLoc = loc === "fr" ? "ar" : "fr";
  const safeItems = Array.isArray(railItems) ? railItems : [];
  const isEmpty = safeItems.length === 0;
  const resolvedRoom = resolveRoomImage(roomImage);

  const wilayaOptionsHtml = (Array.isArray(wilayas) ? wilayas : [])
    .map((w) => {
      const label = loc === "fr" ? `${w.code} - ${w.nameFr}` : `${w.code} - ${w.nameAr}`;
      const selected = w.code === "16" ? " selected" : "";
      return `<option value="${escapeHtml(w.code)}"${selected}>${escapeHtml(label)}</option>`;
    })
    .join("");

  const clientData = {
    locale: loc,
    csrfToken,
    cartCount,
    items: safeItems,
  };

  const emptyStateHtml = isEmpty
    ? `<div class="boutique-empty-overlay" role="region" aria-label="${escapeHtml(
        pick(loc, "غرفة العرض فارغة حالياً", "Showroom actuellement vide"),
      )}">
        <div class="boutique-empty-card">
          <span class="boutique-empty-mark">AFAF EL ASLI</span>
          <h2 class="boutique-empty-title">${escapeHtml(
            pick(loc, "رفّ البوتيك بانتظار إبداعاتك", "Le portant du showroom est en cours de préparation"),
          )}</h2>
          <p class="boutique-empty-desc">${escapeHtml(
            pick(
              loc,
              "لا توجد عبايات معروضة على رفّ غرفة العرض حالياً. يمكنك تصفح كامل تشكيلة العبايات في المتجر، أو إضافة المنتجات وتخصيص الرفّ مباشرة من لوحة التحكم.",
              "Aucune abaya n'est actuellement exposée sur le portant. Parcourez la collection complète en boutique ou ajoutez vos modèles depuis l'espace d'administration.",
            ),
          )}</p>
          <div class="boutique-empty-actions">
            <a class="boutique-empty-btn primary" href="/${loc}/abayas">${escapeHtml(
              pick(loc, "تصفحي مجموعة العبايات", "Parcourir les abayas"),
            )}</a>
            <a class="boutique-empty-btn secondary" href="/admin/boutique">${escapeHtml(
              pick(loc, "تخصيص البوتيك (لوحة التحكم)", "Personnaliser le showroom (Admin)"),
            )}</a>
          </div>
        </div>
      </div>`
    : "";

  const filtersHtml = !isEmpty
    ? `<nav class="b-filters" id="bFilters" aria-label="${escapeHtml(
        pick(loc, "تصفية موديلات العبايات على الرف", "Filtrer les abayas"),
      )}">
    <button type="button" data-cat="all" aria-pressed="true">${escapeHtml(
      pick(loc, `الكل (${safeItems.length})`, `Tout (${safeItems.length})`),
    )}</button>
    <button type="button" data-cat="lace" aria-pressed="false">${escapeHtml(pick(loc, "دونتال وتطريز", "Dentelle & Broderie"))}</button>
    <button type="button" data-cat="satin" aria-pressed="false">${escapeHtml(pick(loc, "ساتان وحرير", "Satin & Soie"))}</button>
    <button type="button" data-cat="cape" aria-pressed="false">${escapeHtml(pick(loc, "كيمونو وكاب", "Kimono & Cape"))}</button>
    <button type="button" data-cat="classic" aria-pressed="false">${escapeHtml(pick(loc, "كلاسيك يومي", "Classique"))}</button>
  </nav>`
    : "";

  return `<!doctype html>
<html lang="${loc}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="csrf-token" content="${escapeHtml(csrfToken)}">
<title>${escapeHtml(
    pick(loc, "بوتيك الورشة التفاعلي — عفاف الأصلي", "Showroom Atelier Interactif — AFAF EL ASLI"),
  )}</title>
<script src="/assets/theme-init.js?v=10"></script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cormorant+Garamond:wght@500;600&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
<style>
:root{
  --wine:#5A1830;--wine-2:#350C1B;--wine-soft:#7C2444;
  --gold:#C59A4B;--gold-light:#E8C988;
  --ink:#361A23;--ink-2:#240A13;--muted:#7B5E68;
  --bg:#F7F1EB;--card:#FFFDFB;--studio:#EAE0D5;
  --panel-bg:linear-gradient(140deg,#FCF8F4 0%,#F6ECE5 58%,#F2E1DC 100%);
  --line:#E5D4CC;--sticker-bg:#F3D9C7;--sticker-ink:#3A1220;
  --scrim:rgba(38,10,20,.34);--ease:cubic-bezier(.22,1,.36,1);--n:1;
}
html[data-theme="dark"]{
  --wine:#8F2D50;--wine-2:#FAF0E8;--wine-soft:#B23B64;
  --gold:#E0B86A;--gold-light:#F4D89C;
  --ink:#F1E5DC;--ink-2:#FFF7F0;--muted:#C2A7B0;
  --bg:#14090E;--card:#241119;--studio:#221319;
  --panel-bg:linear-gradient(140deg,#241118 0%,#1A0C12 60%,#2B131D 100%);
  --line:#422330;--sticker-bg:#E0B86A;--sticker-ink:#240A13;
  --scrim:rgba(8,2,5,.72);
}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html,body{height:100%;overflow:hidden;background:var(--bg);color:var(--ink);font-family:"Tajawal",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
button,a{font:inherit;color:inherit;touch-action:manipulation;text-decoration:none}
button{background:none;border:0;cursor:pointer}
button:active{transform:scale(.97)}

.b-nav{position:fixed;inset:0 0 auto 0;height:calc(82px * var(--n));z-index:55;pointer-events:none;transition:filter .24s var(--ease)}
.b-back{
  position:absolute;inset-inline-start:calc(var(--nx,0px) + 42px * var(--n));top:calc(20px * var(--n));
  height:calc(40px * var(--n));padding:0 calc(15px * var(--n));border-radius:999px;
  background:rgba(255,250,245,.90);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
  border:1px solid rgba(197,154,75,.42);color:#350C1B;
  font-size:calc(13px * var(--n));font-weight:800;white-space:nowrap;
  display:inline-flex;align-items:center;gap:calc(7px * var(--n));
  pointer-events:auto;transition:transform .2s var(--ease),border-color .2s;
}
html[data-theme="dark"] .b-back{background:rgba(34,16,24,.88);color:var(--gold-light)}
.b-back:hover{border-color:var(--gold)}

.b-actions{
  position:absolute;inset-inline-end:calc(var(--nx,0px) + 42px * var(--n));top:calc(20px * var(--n));
  display:flex;align-items:center;gap:calc(8px * var(--n));pointer-events:auto;
}
.icon-pill{
  height:calc(38px * var(--n));padding:0 calc(13px * var(--n));border-radius:999px;
  background:var(--card);border:1px solid var(--line);
  color:var(--wine-2);font-size:calc(12.5px * var(--n));font-weight:700;
  display:inline-flex;align-items:center;gap:6px;white-space:nowrap;
}
.pill{
  height:calc(38px * var(--n));display:inline-flex;align-items:center;gap:9px;
  padding:0 14px 0 6px;border-radius:999px;background:var(--wine);color:#FDF7F2;
  font-size:calc(13px * var(--n));font-weight:700;white-space:nowrap;
  box-shadow:0 6px 18px rgba(90,24,48,.22);
}
[dir="ltr"] .pill{padding:0 6px 0 14px}
.pill .count{
  width:25px;height:25px;border-radius:50%;background:var(--gold-light);color:#2B0B17;
  display:grid;place-items:center;font-size:12px;font-weight:800;
}

.b-filters{
  position:fixed;top:calc(22px * var(--n));left:50%;transform:translateX(-50%);
  z-index:56;display:flex;align-items:center;gap:calc(5px * var(--n));
  padding:calc(4px * var(--n));border-radius:999px;
  background:rgba(255,250,245,.82);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
  border:1px solid rgba(197,154,75,.32);transition:filter .24s var(--ease);scrollbar-width:none;
}
.b-filters::-webkit-scrollbar{display:none}
html[data-theme="dark"] .b-filters{background:rgba(28,13,19,.84)}
.b-filters button{
  flex-shrink:0;height:calc(32px * var(--n));padding:0 calc(13px * var(--n));border-radius:999px;
  font-size:calc(12.5px * var(--n));font-weight:700;color:var(--ink);white-space:nowrap;
  transition:background .2s,color .2s;
}
.b-filters button[aria-pressed="true"]{background:var(--wine);color:#FDF7F2}

.hero{position:fixed;inset:0;overflow:hidden;transition:filter .24s var(--ease)}
.dim .hero,.dim .b-nav,.dim .b-filters,.dim .mob-dock{filter:blur(10px) saturate(.95)}
.rack,.track{position:absolute;inset:0}
.stage{position:absolute;left:0;top:0;width:1440px;height:900px;transform-origin:0 0;direction:ltr}
.plate{position:absolute;left:0;top:0;width:1440px;height:900px;display:block;object-fit:cover;transition:filter .45s var(--ease)}
.plate.ext{transform:scaleX(-1)}.plate.ext.l{left:-1440px}.plate.ext.r{left:1440px}
html[data-theme="dark"] .plate{filter:brightness(.44) contrast(1.12) saturate(.92)}
.night-glow{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(38% 58% at 50% 24%,rgba(223,183,104,.16) 0%,transparent 72%);transition:opacity .45s var(--ease)}
html[data-theme="dark"] .night-glow{opacity:1}

.hl-wrap{position:absolute;right:245px;top:106px;width:720px;direction:${dir};text-align:${loc === "fr" ? "left" : "right"};pointer-events:none;z-index:12}
.hl{font-family:"Amiri",serif;font-weight:700;font-size:58px;line-height:1.08;color:var(--wine-2)}
.hl .accent{color:var(--wine)}
html[data-theme="dark"] .hl .accent{color:var(--gold)}
.sub{margin-top:6px;font-size:16px;line-height:1.55;font-weight:500;color:var(--ink);max-width:540px}
.credit{position:absolute;right:154px;top:866px;font-size:11.5px;font-weight:500;color:var(--ink);opacity:.78;direction:${dir}}

/* Refined Luxury Empty State Overlay */
.boutique-empty-overlay{
  position:fixed;inset:0;z-index:48;display:grid;place-items:center;padding:88px 20px 32px;
  background:radial-gradient(65% 65% at 50% 50%,rgba(53,12,27,.16) 0%,rgba(20,9,14,.42) 100%);
  pointer-events:auto;
}
.boutique-empty-card{
  width:min(540px,100%);padding:34px 32px;border-radius:24px;text-align:center;
  background:rgba(255,251,247,.92);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);
  border:1px solid rgba(197,154,75,.48);box-shadow:0 28px 72px rgba(38,10,20,.26);
  display:flex;flex-direction:column;align-items:center;gap:14px;
}
html[data-theme="dark"] .boutique-empty-card{
  background:rgba(30,13,20,.90);border-color:rgba(224,184,106,.42);box-shadow:0 32px 84px rgba(0,0,0,.55);
}
.boutique-empty-mark{
  font-family:"Cormorant Garamond",serif;font-weight:600;font-size:13.5px;letter-spacing:.26em;
  color:var(--gold);padding:5px 14px;border-radius:999px;border:1px solid rgba(197,154,75,.38);
}
.boutique-empty-title{
  font-family:"Amiri",serif;font-weight:700;font-size:32px;line-height:1.22;color:var(--wine-2);
}
.boutique-empty-desc{
  font-size:14.5px;line-height:1.72;color:var(--ink);max-width:44ch;
}
.boutique-empty-actions{
  display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:10px;margin-top:8px;width:100%;
}
.boutique-empty-btn{
  height:44px;padding:0 22px;border-radius:999px;font-size:13.5px;font-weight:800;
  display:inline-flex;align-items:center;justify-content:center;transition:transform .2s var(--ease),opacity .2s;
}
.boutique-empty-btn:hover{transform:translateY(-1px)}
.boutique-empty-btn.primary{
  background:var(--wine);color:#FDF7F2;box-shadow:0 10px 24px rgba(90,24,48,.26);
}
.boutique-empty-btn.secondary{
  border:1.5px solid var(--gold);color:var(--wine-2);background:transparent;
}

.dress{position:absolute;top:0;left:0;width:0;height:0;pointer-events:none;transition:left .34s var(--ease),opacity .22s linear}
.dress .art{
  position:absolute;display:block;max-width:none;
  transform:perspective(1000px) rotateY(-16deg);
  filter:drop-shadow(0 10px 14px rgba(48,16,28,.24));
  transition:transform .28s var(--ease),filter .26s var(--ease),opacity .2s linear;
  will-change:transform,opacity;
}
.dress.on{z-index:42!important}
.dress.on .art{transform:perspective(1000px) rotateY(0deg) scale(var(--k));filter:drop-shadow(0 24px 28px rgba(42,10,22,.36))}
.dress.gone,.dress.filtered-out{opacity:0;pointer-events:none}
.dress.flying{z-index:26!important}

.hits{position:absolute;inset:0;z-index:50}
.hit{position:absolute;top:330px;height:520px;display:block;outline:none}
.hit:focus-visible{box-shadow:inset 0 0 0 2px var(--gold);border-radius:10px}

.sticker{
  position:absolute;z-index:46;left:0;top:0;
  transform:translate(-50%,0) rotate(-3deg) scale(.92);opacity:0;
  transition:opacity .18s linear,transform .22s var(--ease);
  background:var(--sticker-bg);color:var(--sticker-ink);
  border:1px solid rgba(197,154,75,.55);font-size:12px;font-weight:800;
  padding:7px 16px 6px;border-radius:999px;
  box-shadow:0 6px 16px rgba(53,12,27,.22);white-space:nowrap;pointer-events:auto;direction:${dir};
}
.sticker.show{opacity:1;transform:translate(-50%,0) rotate(-3deg) scale(1)}

.bag{position:absolute;left:162px;top:604px;width:196px;height:282px;z-index:32;display:block;transform-origin:50% 100%}
.bag img{display:block;width:100%;height:100%;object-fit:contain;pointer-events:none;filter:drop-shadow(0 16px 20px rgba(45,12,24,.30));transition:transform .24s var(--ease)}
.bag:hover img{transform:translateY(-3px) scale(1.02)}
.bag .count{
  position:absolute;right:-6px;top:92px;width:42px;height:42px;border-radius:50%;
  background:var(--gold-light);color:#2D0C18;border:2px solid #FFF8F2;
  display:grid;place-items:center;font-size:15px;font-weight:800;box-shadow:0 4px 12px rgba(53,12,27,.24);
}

.cap{position:absolute;z-index:35;left:0;top:0;width:580px;transform:translate(-50%,0);text-align:center;pointer-events:none;direction:${dir}}
.cap .l1{font-size:17px;font-weight:700;color:var(--wine-2);transition:opacity .15s linear}
.cap .l2{font-size:12.5px;color:var(--muted);margin-top:2px;transition:opacity .15s linear}
.cap.swap .l1,.cap.swap .l2{opacity:0}

.mob-dock{
  display:none;position:fixed;right:14px;left:14px;bottom:max(14px,env(safe-area-inset-bottom));z-index:60;
  padding:12px 14px;border-radius:18px;
  background:rgba(255,251,247,.94);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
  border:1px solid rgba(197,154,75,.45);box-shadow:0 16px 40px rgba(38,10,20,.22);
  align-items:center;justify-content:space-between;gap:12px;
}
html[data-theme="dark"] .mob-dock{background:rgba(32,15,22,.94)}
.mob-dock-info{display:flex;flex-direction:column;gap:2px;min-width:0}
.mob-dock-name{font-family:"Amiri",serif;font-size:19px;font-weight:700;color:var(--wine-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mob-dock-sub{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mob-dock-cta{flex-shrink:0;height:40px;padding:0 16px;border-radius:12px;background:var(--wine);color:#FDF7F2;font-size:13px;font-weight:800;white-space:nowrap}

.toast{
  position:fixed;left:50%;bottom:26px;z-index:95;transform:translate(-50%,16px);
  background:var(--wine);color:#FDF7F2;border:1px solid var(--gold);
  font-size:13.5px;font-weight:700;padding:10px 22px;border-radius:999px;
  white-space:nowrap;opacity:0;pointer-events:none;
  transition:opacity .24s linear,transform .32s var(--ease);box-shadow:0 12px 30px rgba(45,10,22,.32);
}
.toast.show{opacity:1;transform:translate(-50%,0)}

/* Product Modal & Interactive 3D Perspective Stage */
.scrim{position:fixed;inset:0;z-index:75;background:var(--scrim);display:grid;place-items:center;opacity:0;visibility:hidden;transition:opacity .22s linear,visibility 0s .22s}
.scrim.open{opacity:1;visibility:visible;transition:opacity .22s linear}
.panel{
  position:relative;background:var(--panel-bg);border:1px solid rgba(197,154,75,.3);border-radius:24px;
  box-shadow:0 32px 84px rgba(42,10,22,.32);transform:scale(.95);opacity:0;
  transition:transform .28s var(--ease),opacity .22s linear;
}
.scrim.open .panel{transform:none;opacity:1}
.x{
  position:absolute;inset-inline-end:14px;top:14px;width:36px;height:36px;border-radius:50%;
  background:rgba(53,12,27,.86);backdrop-filter:blur(6px);color:#FDF7F2;
  display:grid;place-items:center;z-index:9;border:1px solid rgba(232,201,136,.35);
}
.x svg{width:13px;height:13px}

.pdp{width:min(78vw,1040px);height:min(86vh,700px);display:grid;grid-template-columns:46% 54%;overflow:hidden}
.photo{
  position:relative;background:var(--studio);overflow:hidden;
  display:flex;align-items:center;justify-content:center;
}
.b-3d-stage{
  position:relative;width:100%;height:100%;overflow:hidden;
  perspective:1100px;cursor:grab;user-select:none;-webkit-user-select:none;
  display:flex;align-items:center;justify-content:center;
}
.b-3d-stage[data-zoom="on"]{cursor:zoom-out;touch-action:none}
.b-3d-card{
  position:relative;width:100%;height:100%;transform-style:preserve-3d;
  transition:transform .26s var(--ease);will-change:transform;
}
.b-3d-stage.is-tilting .b-3d-card{transition:transform .06s linear}
.b-3d-stage[data-zoom="on"] .b-3d-card{transition:transform .22s var(--ease)}
.b-3d-sheen{
  position:absolute;inset:0;pointer-events:none;z-index:3;opacity:0;
  background:radial-gradient(56% 56% at var(--sx,50%) var(--sy,35%),rgba(255,244,224,.34) 0%,rgba(232,201,136,.12) 34%,transparent 68%);
  mix-blend-mode:soft-light;transition:opacity .24s var(--ease);will-change:opacity;
}
html[data-theme="dark"] .b-3d-sheen{
  background:radial-gradient(56% 56% at var(--sx,50%) var(--sy,35%),rgba(244,216,156,.32) 0%,rgba(197,154,75,.14) 36%,transparent 68%);
}
.b-3d-stage.is-tilting .b-3d-sheen{opacity:1}
.b-3d-stage[data-zoom="on"] .b-3d-sheen{opacity:0}

.b-3d-badge{
  position:absolute;top:14px;inset-inline-start:14px;z-index:5;pointer-events:none;
  display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;
  background:rgba(53,12,27,.78);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
  border:1px solid rgba(232,201,136,.42);color:#F4D89C;font-size:11px;font-weight:800;letter-spacing:.03em;
}
.b-3d-badge-dot{
  width:7px;height:7px;border-radius:50%;background:var(--gold-light);
  box-shadow:0 0 8px rgba(232,201,136,.75);
}
.b-zoom-pill{
  position:absolute;top:14px;inset-inline-end:58px;z-index:5;pointer-events:none;
  padding:4px 10px;border-radius:999px;background:rgba(197,154,75,.92);color:#240A13;
  font-size:11px;font-weight:800;opacity:0;transform:translateY(-4px);
  transition:opacity .2s var(--ease),transform .2s var(--ease);
}
.b-3d-stage[data-zoom="on"] .b-zoom-pill{opacity:1;transform:none}

.ph{position:absolute;inset:0;display:flex;justify-content:center;align-items:center;transition:opacity .24s var(--ease);overflow:hidden}
.ph.off{opacity:0;pointer-events:none}
.ph-model-img,.ph-hanger-img{
  transition:transform .24s var(--ease);will-change:transform;pointer-events:none;
}
.b-3d-stage.is-panning .ph-model-img,.b-3d-stage.is-panning .ph-hanger-img{transition:transform .04s linear}
.ph-model-img{width:100%;height:100%;object-fit:contain;object-position:center;display:block}
.ph-hanger-img{max-width:80%;max-height:84%;width:auto;height:auto;object-fit:contain;display:block;margin-top:-18px;filter:drop-shadow(0 16px 22px rgba(48,14,26,.24))}

.views{
  position:absolute;left:50%;bottom:14px;transform:translateX(-50%);
  display:flex;align-items:center;gap:4px;padding:4px;border-radius:999px;
  max-width:calc(100% - 20px);
  background:rgba(255,250,245,.90);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
  border:1px solid rgba(197,154,75,.38);z-index:6;box-shadow:0 8px 24px rgba(38,10,20,.18);
}
html[data-theme="dark"] .views{background:rgba(30,14,21,.90)}
.views button{
  white-space:nowrap;height:30px;padding:0 12px;border-radius:999px;
  font-size:11.5px;font-weight:800;color:var(--ink);
  display:inline-flex;align-items:center;gap:5px;transition:background .18s,color .18s;
}
.views button[aria-pressed="true"]{background:var(--wine);color:#FDF7F2}
.views .b-zoom-btn[aria-pressed="true"]{background:var(--gold);color:#240A13}
.views .b-zoom-ico{width:13px;height:13px;flex-shrink:0}

.info{padding:30px 34px 24px;overflow-y:auto;display:flex;flex-direction:column}
.pdp-meta-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
.model-badge{font-size:11.5px;font-weight:700;padding:4px 12px;border-radius:999px;background:rgba(90,24,48,.10);color:var(--wine);border:1px solid rgba(90,24,48,.18)}
html[data-theme="dark"] .model-badge{background:rgba(223,183,104,.15);color:var(--gold-light);border-color:rgba(223,183,104,.3)}
.info .mark{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:14.5px;letter-spacing:.22em;color:var(--gold)}
.info h2{font-family:"Amiri",serif;font-size:30px;font-weight:700;color:var(--ink-2);margin-top:10px;line-height:1.18}
.price-row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:10px;flex-wrap:wrap}
.info .price{font-size:21px;font-weight:800;color:var(--wine)}
html[data-theme="dark"] .info .price{color:var(--gold-light)}

/* Luxury Gold-Ring Color Swatches */
.swatches-wrap{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.swatches{display:flex;align-items:center;gap:9px}
.sw-btn{
  width:26px;height:26px;border-radius:50%;border:1.5px solid rgba(197,154,75,.35);
  box-shadow:inset 0 0 0 1px rgba(0,0,0,.22);
  transition:transform .18s var(--ease),box-shadow .18s var(--ease),border-color .18s;
}
.sw-btn:hover{transform:scale(1.08);border-color:var(--gold)}
.sw-btn[aria-pressed="true"]{
  border-color:var(--gold);transform:scale(1.14);
  box-shadow:0 0 0 2px var(--card),0 0 0 4px var(--gold),0 4px 12px rgba(197,154,75,.35);
}
.sw-active-name{
  font-size:12px;font-weight:700;color:var(--muted);
  padding:3px 10px;border-radius:999px;background:rgba(197,154,75,.12);border:1px solid rgba(197,154,75,.28);
}
html[data-theme="dark"] .sw-active-name{color:var(--gold-light);background:rgba(224,184,106,.12)}

.info .desc{font-size:14px;line-height:1.68;margin-top:12px;color:var(--ink)}
.pdp-full-link{display:inline-flex;align-items:center;gap:6px;margin-top:8px;font-size:12.5px;font-weight:700;color:var(--gold);text-decoration:underline}

.size-head{display:flex;align-items:center;justify-content:space-between;margin-top:14px}
.size-head .lab{font-size:13px;font-weight:700;color:var(--ink-2)}
.size-help-btn{font-size:12px;font-weight:700;color:var(--gold);text-decoration:underline}
.size-helper{display:none;margin-top:8px;padding:10px 12px;border-radius:12px;background:rgba(197,154,75,.11);border:1px solid rgba(197,154,75,.3);gap:8px;align-items:center;flex-wrap:wrap;font-size:12.5px}
.size-helper.open{display:flex}
.size-helper input{width:74px;height:34px;padding:0 8px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink-2);font:inherit}
.size-helper button{height:34px;padding:0 12px;border-radius:8px;background:var(--wine);color:#FFF;font-size:12px;font-weight:700}
.sizes{display:flex;flex-wrap:wrap;gap:8px;margin-top:9px}
.sizes button{min-width:46px;height:38px;padding:0 11px;border:1px solid var(--line);background:var(--card);border-radius:10px;font-size:13.5px;font-weight:700;color:var(--ink-2)}
.sizes button[aria-pressed="true"]{background:var(--wine);color:#FDF7F2;border-color:var(--wine)}

.cta-stack{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.add{height:46px;border-radius:12px;background:var(--wine);color:#FDF7F2;font-size:13.5px;font-weight:800}
.add:hover{background:var(--wine-soft)}
.add.done{background:#2F6B4F}
.buy-now{height:46px;border-radius:12px;border:1.5px solid var(--gold);color:var(--wine-2);font-size:13.5px;font-weight:800}
.buy-now:hover{background:var(--gold);color:#260A14}

.cod-form{display:none;flex-direction:column;gap:10px;margin-top:14px}
.cod-form.active{display:flex}
.pdp-details.hidden{display:none}
.deliv-toggle{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.deliv-toggle button{height:38px;border-radius:10px;border:1px solid var(--line);background:var(--card);font-size:12px;font-weight:700;color:var(--ink);padding:0 8px}
.deliv-toggle button[aria-pressed="true"]{background:var(--wine);color:#FFF;border-color:var(--wine)}
.field-grid{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.field{display:flex;flex-direction:column;gap:4px}
.field label{font-size:12px;font-weight:700;color:var(--ink-2)}
.field input,.field select{height:40px;padding:0 11px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink-2);font:inherit;font-size:13.5px;outline:none}
.cod-summary{padding:10px 13px;border-radius:12px;background:rgba(197,154,75,.12);border:1px solid rgba(197,154,75,.32);font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.cod-actions{display:flex;gap:10px;margin-top:4px}
.cod-back{height:44px;padding:0 16px;border-radius:10px;border:1px solid var(--line);font-size:13px;font-weight:700;color:var(--muted)}
.cod-submit{flex:1;height:44px;border-radius:10px;background:var(--wine);color:#FFF;font-size:13.5px;font-weight:800}
.cod-ok{padding:12px;border-radius:12px;text-align:center;background:rgba(47,107,79,.13);border:1px solid rgba(47,107,79,.34);color:var(--ink-2);font-size:13px;line-height:1.6}

@media (max-width:819px){
  .b-nav{height:64px}
  .b-back{inset-inline-start:12px;top:14px;height:36px;padding:0 12px;font-size:12px}
  .b-actions{inset-inline-end:12px;top:14px;gap:6px}
  .icon-pill{height:35px;padding:0 10px;font-size:12px}
  .icon-pill .b-theme-label{display:none}
  .pill{height:35px;font-size:12px}
  .pill .count{width:22px;height:22px;font-size:11px}
  .b-filters{top:62px;left:12px;right:12px;transform:none;max-width:none;overflow-x:auto;-webkit-overflow-scrolling:touch;padding:4px 6px}
  .b-filters button{height:30px;padding:0 12px;font-size:12px}
  .hl-wrap{display:none}
  .rack{position:relative;inset:auto;height:calc(100dvh - 190px);min-height:360px;margin-top:106px;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;scrollbar-width:none}
  .rack::-webkit-scrollbar{display:none}
  .track{position:relative;inset:auto;height:100%;overflow:hidden}
  .plate.ext{display:none}
  .cap,.sticker{display:none}
  .mob-dock{display:flex}
  .boutique-empty-card{padding:26px 20px}
  .boutique-empty-title{font-size:26px}

  .panel.pdp{width:100vw;height:100dvh;border-radius:0;border:0;display:flex;flex-direction:column;overflow-y:auto;-webkit-overflow-scrolling:touch;transform:translateY(24px)}
  .scrim.open .panel.pdp{transform:none}
  .photo{width:100%;aspect-ratio:3/4;max-height:54dvh;flex-shrink:0}
  .views button{height:28px;padding:0 10px;font-size:11px}
  .info{padding:16px 16px 24px;overflow:visible;flex:1;display:flex;flex-direction:column}
  .info h2{font-size:25px;margin-top:8px}
  .cta-stack{position:sticky;bottom:0;z-index:5;margin:16px -16px -24px;padding:12px 16px max(14px,env(safe-area-inset-bottom));background:var(--bg);border-top:1px solid var(--line)}
  .add,.buy-now{height:44px;font-size:13px}
  .field-grid{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important}}
</style>
</head>
<body>
  <header class="b-nav">
    <a class="b-back" href="/${loc}" aria-label="${escapeHtml(pick(loc, "العودة إلى الصفحة الرئيسية", "Retour à l'accueil"))}">
      <span>${loc === "fr" ? "←" : "→"}</span><span>${escapeHtml(pick(loc, "رجوع للرئيسية", "Retour"))}</span>
    </a>
    <div class="b-actions">
      <a class="icon-pill" href="/${otherLoc}/boutique">${loc === "fr" ? "العربية" : "FR"}</a>
      <button type="button" class="icon-pill" data-boutique-theme-toggle aria-label="${escapeHtml(pick(loc, "تبديل الوضع الليلي", "Changer de thème"))}">
        <span class="b-theme-icon">☾</span><span class="b-theme-label">${escapeHtml(pick(loc, "وضع ليلي", "Mode nuit"))}</span>
      </button>
      <a class="pill" href="/${loc}/cart" aria-label="${escapeHtml(pick(loc, "فتح الحقيبة", "Ouvrir le panier"))}">
        <span>${escapeHtml(pick(loc, "حقيبتك", "Panier"))}</span><span class="count bag-count-sync">${cartCount}</span>
      </a>
    </div>
  </header>

  ${filtersHtml}

  <main class="hero">
    <div class="rack" id="rack">
      <div class="track" id="track">
        <div class="stage" id="stage">
          <img class="plate ext l" src="${escapeHtml(resolvedRoom)}" alt="" aria-hidden="true">
          <img class="plate ext r" src="${escapeHtml(resolvedRoom)}" alt="" aria-hidden="true">
          <img class="plate" src="${escapeHtml(resolvedRoom)}" alt="${escapeHtml(pick(loc, "بوتيك عفاف الأصلي", "Showroom AFAF EL ASLI"))}">
          <div class="night-glow" aria-hidden="true"></div>

          <div class="hl-wrap">
            <h1 class="hl">${loc === "fr" ? 'L\'élégance née <span class="accent">de l\'authenticité.</span>' : 'أناقة تنبع <span class="accent">من الأصالة.</span>'}</h1>
            <p class="sub">${escapeHtml(
              pick(
                loc,
                "مرّري على أي عباية لاستدارتها ومعاينة تفاصيلها، واضغطي للطلب المباشر أو إضافتها للحقيبة.",
                "Survolez chaque abaya pour la faire pivoter et cliquez pour commander directement ou l'ajouter au panier.",
              ),
            )}</p>
          </div>

          <div id="dresses"></div>
          <div class="hits" id="hits"></div>
          <button type="button" class="sticker" id="sticker" tabindex="-1">${escapeHtml(pick(loc, "عايني العباية", "Voir l'abaya"))}</button>
          <a class="bag" id="bag" href="/${loc}/cart" aria-label="${escapeHtml(pick(loc, "فتح حقيبة عفاف الأصلي", "Ouvrir le panier"))}">
            <img src="${BOUTIQUE_RAIL_ASSETS.bag}" alt="${escapeHtml(pick(loc, "حقيبة عفاف الأصلي", "Sac AFAF EL ASLI"))}">
            <span class="count bag-count-sync">${cartCount}</span>
          </a>
          <p class="credit">${escapeHtml(
            pick(loc, "ورشة عفاف الأصلي · توصيل لـ 69 ولاية · الدفع عند الاستلام (DZD)", "Atelier AFAF EL ASLI · Livraison 69 wilayas · COD (DZD)"),
          )}</p>
        </div>
      </div>
    </div>

    ${emptyStateHtml}

    ${
      !isEmpty
        ? `<div class="cap" id="cap" aria-live="polite">
      <div class="l1" id="capL1">${escapeHtml(pick(loc, "اختاري عبايتك من رف الورشة.", "Choisissez votre abaya sur le portant."))}</div>
      <div class="l2" id="capL2">${escapeHtml(pick(loc, "مرّري على أي عباية لاستعراضها، واضغطي للمعاينة والطلب المباشر.", "Survolez une abaya pour la découvrir, puis cliquez pour commander."))}</div>
    </div>

    <div class="mob-dock" id="mobDock">
      <div class="mob-dock-info">
        <span class="mob-dock-name" id="mobDockName">${escapeHtml(pick(loc, "اسحبي الرف واختاري عبايتك", "Glissez le portant"))}</span>
        <span class="mob-dock-sub" id="mobDockSub">${escapeHtml(pick(loc, "اضغطي على أي عباية للمعاينة والطلب", "Touchez une abaya pour commander"))}</span>
      </div>
      <button type="button" class="mob-dock-cta" id="mobDockBtn">${escapeHtml(pick(loc, "معاينة والطلب", "Voir & Commander"))}</button>
    </div>`
        : ""
    }
  </main>

  <div class="scrim" id="pdpScrim" aria-hidden="true">
    <div class="panel pdp" role="dialog" aria-modal="true" aria-labelledby="pdpName">
      <button type="button" class="x" data-close aria-label="${escapeHtml(pick(loc, "إغلاق", "Fermer"))}">
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9"/></svg>
      </button>
      <div class="photo">
        <div class="b-3d-stage" id="b3dStage" data-zoom="off">
          <div class="b-3d-badge" aria-hidden="true">
            <span class="b-3d-badge-dot"></span>
            <span>${escapeHtml(pick(loc, "3D تفاعلي", "3D Interactif"))}</span>
          </div>
          <span class="b-zoom-pill" aria-hidden="true">2.4×</span>
          <div class="b-3d-card" id="b3dCard">
            <div class="ph" id="phModel"><img class="ph-model-img" id="imgModel" alt=""></div>
            <div class="ph off" id="phHanger"><img class="ph-hanger-img" id="imgHanger" alt=""></div>
            <div class="b-3d-sheen" id="b3dSheen" aria-hidden="true"></div>
          </div>
        </div>
        <div class="views" role="group" aria-label="${escapeHtml(pick(loc, "تبديل عرض العباية وتكبير التفاصيل", "Changer la vue et zoomer"))}">
          <button type="button" data-view="model" aria-pressed="true">${escapeHtml(pick(loc, "على العارضة", "Portée"))}</button>
          <button type="button" data-view="hanger" aria-pressed="false">${escapeHtml(pick(loc, "على العلاقة", "Sur cintre"))}</button>
          <button type="button" class="b-zoom-btn" id="bZoomBtn" aria-pressed="false" aria-label="${escapeHtml(pick(loc, "تكبير تفاصيل القماش 2.4x", "Zoomer sur les détails du tissu 2.4x"))}">
            <svg class="b-zoom-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.8"/><path d="M10.7 10.7L14 14M7 5v4M5 7h4"/></svg>
            <span>${escapeHtml(pick(loc, "تكبير التفاصيل", "Zoom détails"))}</span>
          </button>
        </div>
      </div>
      <div class="info">
        <div class="pdp-meta-top">
          <span class="model-badge" id="pdpCat"></span>
          <span class="mark">AFAF EL ASLI</span>
        </div>
        <h2 id="pdpName"></h2>
        <div class="price-row">
          <div class="price" id="pdpPrice"></div>
          <div class="swatches-wrap">
            <div class="swatches" id="pdpSwatches" aria-label="${escapeHtml(pick(loc, "الألوان المتوفرة", "Couleurs disponibles"))}"></div>
            <span class="sw-active-name" id="pdpColorName" aria-live="polite"></span>
          </div>
        </div>

        <div class="pdp-details" id="pdpDetails">
          <p class="desc" id="pdpDesc"></p>
          <a class="pdp-full-link" id="pdpFullLink" href="/${loc}/abayas">${escapeHtml(pick(loc, "عرض تفاصيل المنتج الكاملة", "Voir la fiche produit complète"))}</a>

          <div class="size-head">
            <span class="lab">${escapeHtml(pick(loc, "اختاري المقاس الجزائري", "Choisissez votre taille algérienne"))}</span>
            <button type="button" class="size-help-btn" id="sizeHelpBtn">${escapeHtml(pick(loc, "أي مقاس يناسبني؟", "Quelle taille choisir ?"))}</button>
          </div>
          <div class="size-helper" id="sizeHelper">
            <span>${escapeHtml(pick(loc, "الطول (سم):", "Taille (cm):"))}</span><input id="hInput" type="number" placeholder="165" min="145" max="185">
            <span>${escapeHtml(pick(loc, "الوزن (كغ):", "Poids (kg):"))}</span><input id="wInput" type="number" placeholder="65" min="40" max="120">
            <button type="button" id="calcSizeBtn">${escapeHtml(pick(loc, "اقترح المقاس", "Suggérer"))}</button>
            <span id="sizeResult" style="font-weight:800;color:var(--wine)"></span>
          </div>
          <div class="sizes" id="sizes"></div>

          <div class="cta-stack">
            <button type="button" class="add" id="add">${escapeHtml(pick(loc, "أضيفي إلى الحقيبة", "Ajouter au panier"))}</button>
            <button type="button" class="buy-now" id="buyNow">${escapeHtml(pick(loc, "اطلبي الآن مباشرة", "Commander directement"))}</button>
          </div>
        </div>

        <form class="cod-form" id="codForm">
          <div class="cod-summary">
            <span id="codItemLabel"></span>
            <b id="codTotalLabel"></b>
          </div>
          <div class="deliv-toggle" id="delivToggle">
            <button type="button" aria-pressed="true" data-deliv="HOME">${escapeHtml(pick(loc, "توصيل للمنزل", "À domicile"))}</button>
            <button type="button" aria-pressed="false" data-deliv="STOP_DESK">${escapeHtml(pick(loc, "مكتب Stop Desk", "Bureau Stop Desk"))}</button>
          </div>
          <div class="field-grid">
            <div class="field"><label for="cName">${escapeHtml(pick(loc, "الاسم الكامل", "Nom complet"))}</label><input id="cName" required placeholder="${escapeHtml(pick(loc, "مثال: سارة بن علي", "Ex: Sarah Benali"))}"></div>
            <div class="field"><label for="cPhone">${escapeHtml(pick(loc, "رقم الهاتف", "Téléphone"))}</label><input id="cPhone" required type="tel" placeholder="05XX XX XX XX"></div>
          </div>
          <div class="field-grid">
            <div class="field">
              <label for="cWilaya">${escapeHtml(pick(loc, "الولاية", "Wilaya"))}</label>
              <select id="cWilaya">${wilayaOptionsHtml}</select>
            </div>
            <div class="field">
              <label for="cCommune">${escapeHtml(pick(loc, "البلدية", "Commune"))}</label>
              <select id="cCommune"></select>
            </div>
          </div>
          <div class="cod-actions">
            <button type="button" class="cod-back" id="codBack">${escapeHtml(pick(loc, "رجوع", "Retour"))}</button>
            <button type="submit" class="cod-submit">${escapeHtml(pick(loc, "تأكيد الطلب (الدفع عند الاستلام)", "Confirmer la commande (COD)"))}</button>
          </div>
          <div class="cod-ok" id="codOk" style="display:none"></div>
        </form>
      </div>
    </div>
  </div>

  <div class="toast" id="toast" role="status"></div>
  <script type="application/json" id="boutique-data">${safeJsonForScript(clientData)}</script>
  <script src="/assets/boutique-client.js?v=2" defer></script>
</body>
</html>`;
}
