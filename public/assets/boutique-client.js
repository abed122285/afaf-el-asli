/**
 * AFAF EL ASLI — Interactive Boutique Rail, Manual-Scrub 360° Video Modal, Mobile Grid & Homepage Portal Client (V12, CSP-Safe)
 * Loaded via <script src="/assets/boutique-client.js?v=12" defer> (strict script-src 'self').
 */
(function initAfafBoutique() {
  "use strict";

  var THEME_KEY = "afaf_theme";

  function syncThemeButtonLabels(theme) {
    var normalized = theme === "dark" ? "dark" : "light";
    var isFrDoc = (document.documentElement.getAttribute("lang") || "ar").toLowerCase().startsWith("fr");
    document.querySelectorAll(".b-theme-icon").forEach(function (el) {
      el.textContent = normalized === "dark" ? "☀" : "☾";
    });
    document.querySelectorAll(".b-theme-label").forEach(function (el) {
      el.textContent =
        normalized === "dark"
          ? isFrDoc
            ? "Mode jour"
            : "وضع نهاري"
          : isFrDoc
            ? "Mode nuit"
            : "وضع ليلي";
    });
  }

  function applyTheme(theme) {
    var normalized = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", normalized);
    syncThemeButtonLabels(normalized);
  }

  /* ----- 1. Homepage Framed Boutique Portal Cursor Sheen ----- */
  var portalFrame = document.getElementById("boutiquePortalFrame");
  var portalSheen = document.getElementById("boutiquePortalSheen");
  if (portalFrame && portalSheen) {
    portalFrame.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var r = portalFrame.getBoundingClientRect();
      portalSheen.style.setProperty("--mx", ((e.clientX - r.left) / r.width) * 100 + "%");
      portalSheen.style.setProperty("--my", ((e.clientY - r.top) / r.height) * 100 + "%");
    });
  }

  /* ----- 2. Full-Screen Boutique Page Controller ----- */
  var dataEl = document.getElementById("boutique-data");
  if (!dataEl) return;

  var payload;
  try {
    payload = JSON.parse(dataEl.textContent || "{}");
  } catch (_e) {
    return;
  }

  var locale = payload.locale === "fr" ? "fr" : "ar";
  var isFr = locale === "fr";
  var items = Array.isArray(payload.items) ? payload.items : [];
  var csrfToken = String(payload.csrfToken || "");
  var initialCartCount = Number(payload.cartCount || 0);
  var showBag = payload.showBag !== false;

  // Sync theme UI labels with theme-init.js without double-toggling
  if (window.__afafThemeInit) {
    syncThemeButtonLabels(document.documentElement.getAttribute("data-theme") || "light");
    if (typeof MutationObserver === "function") {
      new MutationObserver(function () {
        syncThemeButtonLabels(document.documentElement.getAttribute("data-theme") || "light");
      }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    }
  } else {
    try {
      var saved = window.localStorage.getItem(THEME_KEY);
      if (saved === "dark" || saved === "light") applyTheme(saved);
      else syncThemeButtonLabels(document.documentElement.getAttribute("data-theme") || "light");
    } catch (_e) {}

    document.querySelectorAll("[data-boutique-theme-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var curTheme = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
        var next = curTheme === "dark" ? "light" : "dark";
        applyTheme(next);
        try {
          window.localStorage.setItem(THEME_KEY, next);
        } catch (_e) {}
      });
    });
  }

  var $ = function (id) {
    return document.getElementById(id);
  };
  var root = document.documentElement;
  var stage = $("stage");
  var track = $("track");
  var rack = $("rack");
  var cap = $("cap");
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var S = 0.555;
  var HOOK_Y = 338;
  var RAIL_L = 472;
  var RAIL_W = 680;
  var FLOOR = 834;
  var BAG_IN = { x: 258, y: 680 };
  var SIZES = ["42", "44", "46", "48", "50", "52"];
  var ANGLE_LABELS = isFr ? ["Face", "Droite", "Dos", "Gauche"] : ["أمام", "يمين", "خلف", "يسار"];

  var mobile = false;
  var u = 1;
  var ox = 0;
  var oy = 0;
  var hover = -1;
  var lastPointer = "mouse";
  var activeCat = "all";
  var bagCount = initialCartCount;
  var onRail = items.map(function () {
    return true;
  });

  function fmtDZD(centimes) {
    var val = Math.round(Number(centimes || 0) / 100);
    var str = val.toLocaleString(isFr ? "fr-DZ" : "en-US");
    return isFr ? str + " DA" : str + " د.ج";
  }

  function toast(msg) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      el.classList.remove("show");
    }, 2600);
  }

  function syncCounts() {
    document.querySelectorAll(".bag-count-sync").forEach(function (el) {
      el.textContent = String(bagCount);
      if (!reduce && el.animate) {
        el.animate([{ transform: "scale(1)" }, { transform: "scale(1.32)" }, { transform: "scale(1)" }], {
          duration: 300,
        });
      }
    });
  }
  syncCounts();

  function countValidAngles(item) {
    if (!item || !Array.isArray(item.angles)) return 0;
    return item.angles.filter(function (uStr) {
      return typeof uStr === "string" && uStr.trim().length > 0;
    }).length;
  }

  /* ----- Build Desktop Rail Garments (Transparent Hanger Cutout + Optional 360° Badge) ----- */
  var D = [];
  var HIT = [];
  var dressesEl = $("dresses");
  var hitsEl = $("hits");

  items.forEach(function (item, i) {
    if (!dressesEl || !hitsEl) return;
    var d = document.createElement("div");
    d.className = "dress";
    d.style.zIndex = String(i + 2);
    d.style.top = HOOK_Y + "px";
    var offsetY = Number.isFinite(Number(item.hangerOffsetY)) ? Math.round(Number(item.hangerOffsetY)) : 0;
    d.style.setProperty("--hanger-y", offsetY + "px");

    var dw = (item.w || 350) * S;
    var dh = (item.h || 760) * S;
    var hx = (item.hookX || 175) * S;

    var a = document.createElement("img");
    a.className = "art";
    a.src = item.hangerImage || item.modelImage || "";
    a.alt = item.name || "";
    a.style.cssText =
      "left:" +
      -hx +
      "px;top:0px;width:" +
      dw +
      "px;height:" +
      dh +
      "px;transform-origin:" +
      hx +
      "px 0px";
    d.appendChild(a);

    if (item.video360Url || countValidAngles(item) >= 2) {
      var badge360 = document.createElement("span");
      badge360.className = "b-rail-badge-360";
      badge360.setAttribute("aria-hidden", "true");
      badge360.textContent = "360°";
      d.appendChild(badge360);
    }

    d._h = dh;
    d._k = Math.min(1.18, (FLOOR - HOOK_Y) / dh);
    d._wf = dw;
    d.style.setProperty("--k", String(d._k));
    dressesEl.appendChild(d);
    D.push(d);

    var b = document.createElement("button");
    b.className = "hit";
    b.type = "button";
    b.setAttribute("aria-label", item.name + " — " + fmtDZD(item.priceCentimes));
    b.addEventListener("pointerenter", function (e) {
      lastPointer = e.pointerType;
      if (e.pointerType === "mouse") setHover(i);
    });
    b.addEventListener("focus", function () {
      setHover(i);
    });
    b.addEventListener("pointerdown", function (e) {
      lastPointer = e.pointerType;
    });
    b.addEventListener("click", function () {
      if (lastPointer !== "mouse" && hover !== i) {
        setHover(i);
        return;
      }
      openModal(i);
    });
    hitsEl.appendChild(b);
    HIT.push(b);
  });

  if (hitsEl) {
    hitsEl.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse") setHover(-1);
    });

    // Subtle desktop horizontal drag-to-scrub across rail garments
    var railDragActive = false;
    var railDragStartX = 0;
    hitsEl.addEventListener("pointerdown", function (e) {
      if (mobile || e.pointerType !== "mouse") return;
      railDragActive = true;
      railDragStartX = e.clientX;
    });
    window.addEventListener("pointermove", function (e) {
      if (!railDragActive || mobile) return;
      var delta = e.clientX - railDragStartX;
      if (Math.abs(delta) < 42) return;
      var visible = [];
      for (var k = 0; k < items.length; k += 1) {
        if (isVisibleOnRail(k)) visible.push(k);
      }
      if (!visible.length) return;
      var curPos = visible.indexOf(hover);
      var dirStep = delta > 0 ? 1 : -1;
      var nextPos = curPos < 0 ? 0 : (curPos + dirStep + visible.length) % visible.length;
      setHover(visible[nextPos]);
      railDragStartX = e.clientX;
    });
    window.addEventListener("pointerup", function () {
      railDragActive = false;
    });
  }

  var stickerEl = $("sticker");
  if (stickerEl) {
    stickerEl.addEventListener("click", function () {
      if (hover >= 0) openModal(hover);
    });
  }

  /* ----- Mobile 2-Column Showroom Grid Interactions & Sync ----- */
  var mobGrid = $("bMobGrid");
  var mobEmptyFilter = $("bMobEmptyFilter");

  function filterMobileGrid() {
    if (!mobGrid) return;
    var cards = mobGrid.querySelectorAll("[data-mob-card]");
    var visibleCount = 0;
    cards.forEach(function (card) {
      var cat = card.getAttribute("data-cat") || "classic";
      var matches = activeCat === "all" || cat === activeCat;
      card.hidden = !matches;
      if (matches) visibleCount += 1;
    });
    if (mobEmptyFilter) {
      mobEmptyFilter.hidden = visibleCount > 0;
    }
  }

  if (mobGrid) {
    mobGrid.addEventListener("click", function (e) {
      var target = e.target;
      var btn = target && target.closest ? target.closest("[data-mob-open]") : null;
      if (btn) {
        e.stopPropagation();
        var bIdx = Number(btn.getAttribute("data-mob-open"));
        if (Number.isFinite(bIdx) && items[bIdx]) openModal(bIdx);
        return;
      }
      var card = target && target.closest ? target.closest("[data-mob-card]") : null;
      if (card) {
        var cIdx = Number(card.getAttribute("data-idx"));
        if (Number.isFinite(cIdx) && items[cIdx]) openModal(cIdx);
      }
    });
    mobGrid.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var card = e.target && e.target.closest ? e.target.closest("[data-mob-card]") : null;
      if (!card) return;
      e.preventDefault();
      var cIdx = Number(card.getAttribute("data-idx"));
      if (Number.isFinite(cIdx) && items[cIdx]) openModal(cIdx);
    });
  }

  /* ----- Category Filter Pills (Synced Across Desktop Rail & Mobile Grid) ----- */
  var bFilters = $("bFilters");
  if (bFilters) {
    bFilters.querySelectorAll("button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeCat = btn.dataset.cat || "all";
        bFilters.querySelectorAll("button").forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        setHover(-1);
        place();
        filterMobileGrid();
      });
    });
  }

  function isVisibleOnRail(i) {
    return onRail[i] && (activeCat === "all" || items[i].cat === activeCat);
  }

  function place() {
    if (!items.length || !D.length) return;
    var idx = [];
    for (var k = 0; k < items.length; k += 1) {
      if (isVisibleOnRail(k)) idx.push(k);
    }
    var n = idx.length;
    var hv = hover >= 0 && isVisibleOnRail(hover) ? hover : -1;
    var G = hv < 0 ? 0 : Math.min(D[hv]._wf * D[hv]._k * 0.88 + 20, RAIL_W * 0.42);
    var step = hv < 0 ? RAIL_W / Math.max(n, 1) : (RAIL_W - G) / Math.max(n - 1, 1);
    var curX = n < 4 && hv < 0 ? RAIL_L + (RAIL_W - n * 165) / 2 : RAIL_L;

    idx.forEach(function (i) {
      var w = n < 4 && hv < 0 ? 165 : i === hv ? G : step;
      var cx = curX + w / 2;
      curX += w;
      D[i]._cx = cx;
      D[i].style.left = cx + "px";
      D[i].classList.remove("filtered-out");
      var b = HIT[i];
      b.style.display = "block";
      b.style.left = cx - w / 2 + "px";
      b.style.width = w + "px";
    });

    items.forEach(function (_it, i) {
      if (!isVisibleOnRail(i)) {
        HIT[i].style.display = "none";
        if (onRail[i]) D[i].classList.add("filtered-out");
      }
    });

    if (hover >= 0 && !isVisibleOnRail(hover)) setHover(-1);
    else if (hover >= 0) posSticker();
  }

  function posSticker() {
    if (!stickerEl || hover < 0 || !D[hover]) return;
    var d = D[hover];
    stickerEl.style.left = d._cx + "px";
    stickerEl.style.top = HOOK_Y + d._h * d._k - 34 + "px";
  }

  var HINT = isFr
    ? "Survolez une abaya pour la découvrir, puis cliquez pour commander."
    : "مرّري على أي عباية لاستعراضها، واضغطي للمعاينة والطلب المباشر.";
  var IDLE_TITLE = isFr ? "Choisissez votre abaya sur le portant." : "اختاري عبايتك من رف الورشة.";

  var capT;
  function setCap(a, b) {
    if (!cap) return;
    cap.classList.add("swap");
    clearTimeout(capT);
    capT = setTimeout(
      function () {
        if ($("capL1")) $("capL1").textContent = a;
        if ($("capL2")) $("capL2").textContent = b;
        cap.classList.remove("swap");
      },
      reduce ? 0 : 100
    );
  }

  function setHover(i) {
    if (i === hover) return;
    if (hover >= 0 && D[hover]) D[hover].classList.remove("on");
    hover = i;
    place();
    if (i < 0 || !D[i]) {
      if (stickerEl) stickerEl.classList.remove("show");
      setCap(IDLE_TITLE, HINT);
      return;
    }
    D[i].classList.add("on");
    posSticker();
    if (stickerEl) stickerEl.classList.add("show");
    var p = items[i];
    var firstColor = p.colors && p.colors[0] ? p.colors[0].name : "";
    setCap(
      p.name + " · " + fmtDZD(p.priceCentimes),
      p.catLabel + (firstColor ? " · " + firstColor : "") + (isFr ? " · Tailles 42 – 52" : " · المقاسات 42 – 52")
    );
  }

  function layout() {
    if (!stage || !track || !rack) return;
    var W = window.innerWidth;
    var Hh = window.innerHeight;
    mobile = W <= 860;
    root.style.setProperty("--n", String(Math.min(Math.max(Math.min(W / 1440, Hh / 900), 0.72), 1.25)));
    if (!mobile) {
      var cover = Math.max(W / 1440, Hh / 900);
      u = 900 * cover - Hh > 24 * cover ? Hh / 890 : cover;
      ox = (W - 1440 * u) / 2;
      oy = (Hh - 900 * u) * 0.4;
      root.style.setProperty("--nx", Math.max(ox, 0) + "px");
      track.style.width = "";
      rack.style.height = "";
      stage.style.transform = "translate(" + ox + "px," + oy + "px) scale(" + u + ")";
      if (cap) {
        cap.style.left = ox + 811 * u + "px";
        cap.style.top = Math.min(oy + 846 * u, Hh - 54 * u) + "px";
        cap.style.transform = "translate(-50%,0) scale(" + u + ")";
        cap.style.transformOrigin = "50% 0";
      }
    } else {
      root.style.setProperty("--nx", "0px");
      track.style.width = "";
      stage.style.transform = "";
      if (cap) cap.style.transform = "";
    }
  }

  window.addEventListener("resize", layout);
  layout();
  place();
  filterMobileGrid();

  // Gentle desktop rail entrance animation
  if (items.length > 0 && !mobile && !reduce) {
    D.forEach(function (d, k) {
      if (isVisibleOnRail(k) && d.animate) {
        d.animate([{ opacity: 0, transform: "translateY(-14px)" }, { opacity: 1, transform: "none" }], {
          duration: 500,
          delay: 70 + k * 38,
          easing: "cubic-bezier(.22,1,.36,1)",
          fill: "backwards",
        });
      }
    });
  }

  /* ----- Modal 2-Tab Stage: Tab 1 (Model) vs Tab 2 (Tier 1 360° Video / Tier 2 Turntable / Tier 3 Tilt+Zoom) ----- */
  var tabPanelModel = $("tabPanelModel");
  var tabPanel3d = $("tabPanel3d");
  var tier1Video360 = $("tier1Video360");
  var tier2Turntable = $("tier2Turntable");
  var tier3Fallback = $("tier3Fallback");

  var imgModel = $("imgModel");
  var imgHanger = $("imgHanger");

  // Tier 1 Manual Finger-Scrub 360° Video elements & state
  var v360Stage = $("v360Stage");
  var v360Video = $("v360Video");
  var v360Hint = $("v360Hint");
  var v360Range = $("v360Range");
  var v360Deg = $("v360Deg");
  var v360Duration = 0;
  var v360CurrentDeg = 0;
  var v360TargetDeg = 0;
  var v360Dragging = false;
  var v360DragStartX = 0;
  var v360DragStartDeg = 0;
  var v360Raf = 0;

  // Tier 2 Turntable elements & state
  var ttStage = $("ttStage");
  var ttImg = $("ttImg");
  var ttPills = $("ttPills");
  var ttAutoBtn = $("ttAutoBtn");
  var ttAngles = []; // Array of { slotIdx, label, url }
  var ttIndex = 0;
  var ttAutoTimer = 0;
  var ttDragging = false;
  var ttDragStartX = 0;

  // Tier 3 Tilt + 2.4x Zoom elements & state
  var b3dStage = $("b3dStage");
  var b3dCard = $("b3dCard");
  var b3dSheen = $("b3dSheen");
  var bZoomBtn = $("bZoomBtn");
  var activeTab = "model";
  var zoomActive = false;
  var tiltRaf = 0;
  var zoomScale = 2.4;
  var pointerDownInZoom = false;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  /* --- Tier 1: Manual Finger-Scrub 360° Video Controller --- */
  function normalizeDeg(deg) {
    var d = Number(deg) || 0;
    return ((d % 360) + 360) % 360;
  }

  function hideV360Hint() {
    if (v360Hint) v360Hint.classList.add("is-hidden");
  }

  function syncV360UI(deg) {
    var norm = normalizeDeg(deg);
    var rounded = Math.round(norm) % 360;
    if (v360Range) v360Range.value = String(rounded);
    if (v360Deg) v360Deg.textContent = rounded + "°";
  }

  function applyV360Time(deg) {
    v360CurrentDeg = normalizeDeg(deg);
    syncV360UI(v360CurrentDeg);
    if (!v360Video) return;
    var dur = Number.isFinite(v360Video.duration) && v360Video.duration > 0 ? v360Video.duration : v360Duration;
    if (dur > 0) {
      var nextTime = (v360CurrentDeg / 360) * dur;
      if (nextTime >= dur) nextTime = Math.max(0, dur - 0.001);
      try {
        v360Video.pause();
        v360Video.currentTime = nextTime;
      } catch (_e) {}
    }
  }

  function scheduleV360Scrub(deg) {
    v360TargetDeg = normalizeDeg(deg);
    syncV360UI(v360TargetDeg);
    if (v360Raf) return;
    v360Raf = requestAnimationFrame(function () {
      v360Raf = 0;
      applyV360Time(v360TargetDeg);
    });
  }

  function clearTier1Video() {
    if (v360Raf) {
      cancelAnimationFrame(v360Raf);
      v360Raf = 0;
    }
    v360Dragging = false;
    v360Duration = 0;
    v360CurrentDeg = 0;
    v360TargetDeg = 0;
    if (v360Stage) v360Stage.classList.remove("is-dragging");
    if (v360Video) {
      try {
        v360Video.pause();
      } catch (_e) {}
      v360Video.removeAttribute("src");
      v360Video.removeAttribute("poster");
      try {
        v360Video.load();
      } catch (_e) {}
    }
    syncV360UI(0);
  }

  function initVideo360(item) {
    clearTier1Video();
    if (v360Hint) v360Hint.classList.remove("is-hidden");
    if (!v360Video || !item || !item.video360Url) return;
    var poster = item.video360Poster || item.hangerImage || item.modelImage || "";
    if (poster) v360Video.poster = poster;
    v360Video.muted = true;
    v360Video.playsInline = true;
    v360Video.src = item.video360Url;
    try {
      v360Video.load();
      v360Video.pause();
    } catch (_e) {}
    syncV360UI(0);
  }

  if (v360Video) {
    v360Video.addEventListener("loadedmetadata", function () {
      if (Number.isFinite(v360Video.duration) && v360Video.duration > 0) {
        v360Duration = v360Video.duration;
      }
      try {
        v360Video.pause();
      } catch (_e) {}
      applyV360Time(v360TargetDeg);
    });
    v360Video.addEventListener("loadeddata", function () {
      try {
        v360Video.pause();
      } catch (_e) {}
    });
    v360Video.addEventListener("play", function () {
      // Strictly manual finger-scrub only: never auto-play
      try {
        v360Video.pause();
      } catch (_e) {}
    });
  }

  if (v360Range) {
    v360Range.addEventListener("input", function (e) {
      e.stopPropagation();
      hideV360Hint();
      scheduleV360Scrub(Number(v360Range.value) || 0);
    });
  }

  if (v360Stage) {
    v360Stage.addEventListener("pointerdown", function (e) {
      if (e.target && e.target.closest && e.target.closest(".b-v360-controls")) return;
      v360Dragging = true;
      v360DragStartX = e.clientX;
      v360DragStartDeg = v360CurrentDeg;
      v360Stage.classList.add("is-dragging");
      hideV360Hint();
      if (v360Stage.setPointerCapture) {
        try {
          v360Stage.setPointerCapture(e.pointerId);
        } catch (_e) {}
      }
    });

    v360Stage.addEventListener("pointermove", function (e) {
      if (!v360Dragging) return;
      var rect = v360Stage.getBoundingClientRect();
      var span = Math.max((rect && rect.width ? rect.width : 320) * 0.75, 220);
      var dx = e.clientX - v360DragStartX;
      var nextDeg = v360DragStartDeg + (dx / span) * 360;
      scheduleV360Scrub(nextDeg);
    });

    var endV360Drag = function () {
      if (!v360Dragging) return;
      v360Dragging = false;
      if (v360Stage) v360Stage.classList.remove("is-dragging");
    };
    v360Stage.addEventListener("pointerup", endV360Drag);
    v360Stage.addEventListener("pointercancel", endV360Drag);
  }

  /* --- Tier 2: 360° Turntable Controller --- */
  function stopTurntableAuto() {
    if (ttAutoTimer) {
      clearInterval(ttAutoTimer);
      ttAutoTimer = 0;
    }
    if (ttAutoBtn) ttAutoBtn.setAttribute("aria-pressed", "false");
  }

  function startTurntableAuto() {
    stopTurntableAuto();
    if (ttAngles.length < 2) return;
    if (ttAutoBtn) ttAutoBtn.setAttribute("aria-pressed", "true");
    ttAutoTimer = setInterval(function () {
      setTurntableIndex((ttIndex + 1) % ttAngles.length);
    }, 1350);
  }

  function setTurntableIndex(nextIdx) {
    if (!ttAngles.length) return;
    ttIndex = ((nextIdx % ttAngles.length) + ttAngles.length) % ttAngles.length;
    var entry = ttAngles[ttIndex];
    if (ttImg && entry) {
      ttImg.src = entry.url;
      ttImg.alt = entry.label;
    }
    if (ttPills) {
      ttPills.querySelectorAll("button").forEach(function (btn, bIdx) {
        btn.setAttribute("aria-pressed", bIdx === ttIndex ? "true" : "false");
      });
    }
  }

  function initTurntable(item) {
    stopTurntableAuto();
    ttAngles = [];
    ttIndex = 0;
    var raw = Array.isArray(item.angles) ? item.angles : [];
    for (var s = 0; s < Math.min(raw.length, 4); s += 1) {
      var uStr = typeof raw[s] === "string" ? raw[s].trim() : "";
      if (uStr) {
        ttAngles.push({
          slotIdx: s,
          label: ANGLE_LABELS[s] || String(s + 1),
          url: uStr,
        });
        // Preload for flicker-free spin
        var pre = new Image();
        pre.src = uStr;
      }
    }
    if (ttPills) {
      ttPills.innerHTML = "";
      ttAngles.forEach(function (entry, idx) {
        var pb = document.createElement("button");
        pb.type = "button";
        pb.className = "b-tt-pill";
        pb.textContent = entry.label;
        pb.setAttribute("aria-pressed", idx === 0 ? "true" : "false");
        pb.addEventListener("click", function (e) {
          e.stopPropagation();
          stopTurntableAuto();
          setTurntableIndex(idx);
        });
        ttPills.appendChild(pb);
      });
    }
    if (ttAngles.length > 0) {
      setTurntableIndex(0);
    }
  }

  if (ttAutoBtn) {
    ttAutoBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (ttAutoTimer) stopTurntableAuto();
      else startTurntableAuto();
    });
  }

  if (ttStage) {
    ttStage.addEventListener("pointerdown", function (e) {
      if (e.target && e.target.closest && e.target.closest(".b-tt-controls")) return;
      if (ttAngles.length < 2) return;
      stopTurntableAuto();
      ttDragging = true;
      ttDragStartX = e.clientX;
      ttStage.classList.add("is-dragging");
      if (ttStage.setPointerCapture) {
        try {
          ttStage.setPointerCapture(e.pointerId);
        } catch (_e) {}
      }
    });

    ttStage.addEventListener("pointermove", function (e) {
      if (!ttDragging || ttAngles.length < 2) return;
      var dx = e.clientX - ttDragStartX;
      if (Math.abs(dx) >= 52) {
        var step = dx > 0 ? 1 : -1;
        setTurntableIndex(ttIndex + step);
        ttDragStartX = e.clientX;
      }
    });

    var endTtDrag = function () {
      ttDragging = false;
      if (ttStage) ttStage.classList.remove("is-dragging");
    };
    ttStage.addEventListener("pointerup", endTtDrag);
    ttStage.addEventListener("pointercancel", endTtDrag);
    ttStage.addEventListener("pointerleave", endTtDrag);
  }

  /* --- Tier 3: Interactive 3D Tilt + 2.4x Zoom Fallback --- */
  function reset3dTilt() {
    if (tiltRaf) {
      cancelAnimationFrame(tiltRaf);
      tiltRaf = 0;
    }
    if (b3dStage) b3dStage.classList.remove("is-tilting");
    if (b3dCard) b3dCard.style.transform = "";
  }

  function resetZoomPan() {
    if (b3dStage) b3dStage.classList.remove("is-panning");
    if (imgHanger) imgHanger.style.transform = "";
  }

  function setZoomState(enabled) {
    zoomActive = Boolean(enabled);
    if (bZoomBtn) bZoomBtn.setAttribute("aria-pressed", zoomActive ? "true" : "false");
    if (b3dStage) b3dStage.setAttribute("data-zoom", zoomActive ? "on" : "off");
    reset3dTilt();
    if (zoomActive) {
      if (imgHanger) {
        imgHanger.style.transform = "translate3d(0%, 0%, 0) scale(" + zoomScale + ")";
      }
    } else {
      resetZoomPan();
    }
  }

  function applyPointerInteraction(clientX, clientY) {
    if (!b3dStage) return;
    var rect = b3dStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var rx = clamp((clientX - rect.left) / rect.width, 0, 1);
    var ry = clamp((clientY - rect.top) / rect.height, 0, 1);

    if (zoomActive) {
      if (!imgHanger) return;
      var tx = (0.5 - rx) * 58;
      var ty = (0.5 - ry) * 58;
      b3dStage.classList.add("is-panning");
      imgHanger.style.transform =
        "translate3d(" + tx.toFixed(2) + "%, " + ty.toFixed(2) + "%, 0) scale(" + zoomScale + ")";
      return;
    }

    if (reduce || !b3dCard) return;
    var nx = (rx - 0.5) * 2;
    var ny = (ry - 0.5) * 2;
    var rotY = clamp(nx * 14, -14, 14);
    var rotX = clamp(-ny * 14, -14, 14);

    if (tiltRaf) cancelAnimationFrame(tiltRaf);
    tiltRaf = requestAnimationFrame(function () {
      tiltRaf = 0;
      if (zoomActive || !b3dCard || !b3dStage) return;
      b3dStage.classList.add("is-tilting");
      b3dCard.style.transform =
        "perspective(1100px) rotateX(" +
        rotX.toFixed(2) +
        "deg) rotateY(" +
        rotY.toFixed(2) +
        "deg) translateZ(14px)";
      if (b3dSheen) {
        b3dSheen.style.setProperty("--sx", (rx * 100).toFixed(1) + "%");
        b3dSheen.style.setProperty("--sy", (ry * 100).toFixed(1) + "%");
      }
    });
  }

  if (bZoomBtn) {
    bZoomBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      setZoomState(!zoomActive);
    });
  }

  if (b3dStage) {
    b3dStage.addEventListener("pointerdown", function (e) {
      if (e.target && e.target.closest && e.target.closest(".b-t3-zoom-btn")) return;
      if (zoomActive) {
        pointerDownInZoom = true;
        applyPointerInteraction(e.clientX, e.clientY);
      } else if (e.pointerType !== "mouse") {
        applyPointerInteraction(e.clientX, e.clientY);
      }
    });

    b3dStage.addEventListener("pointermove", function (e) {
      if (zoomActive) {
        if (e.pointerType === "mouse" || pointerDownInZoom) {
          applyPointerInteraction(e.clientX, e.clientY);
        }
        return;
      }
      if (e.pointerType === "mouse" || e.buttons > 0) {
        applyPointerInteraction(e.clientX, e.clientY);
      }
    });

    var endTier3Pointer = function () {
      pointerDownInZoom = false;
      if (b3dStage) b3dStage.classList.remove("is-panning");
      if (!zoomActive) reset3dTilt();
    };
    b3dStage.addEventListener("pointerup", endTier3Pointer);
    b3dStage.addEventListener("pointerleave", endTier3Pointer);
    b3dStage.addEventListener("pointercancel", endTier3Pointer);
  }

  /* --- Mount Appropriate Interactive 360° Tier for Current Product --- */
  function mount3dTabForProduct(item) {
    stopTurntableAuto();
    setZoomState(false);
    reset3dTilt();
    clearTier1Video();

    if (!item) return;

    var hasVideo360 = Boolean(item.video360Url);
    var validAnglesCount = countValidAngles(item);

    if (hasVideo360) {
      initVideo360(item);
      if (tier1Video360) tier1Video360.hidden = false;
      if (tier2Turntable) tier2Turntable.hidden = true;
      if (tier3Fallback) tier3Fallback.hidden = true;
      return;
    }

    if (validAnglesCount >= 2) {
      initTurntable(item);
      if (tier1Video360) tier1Video360.hidden = true;
      if (tier2Turntable) tier2Turntable.hidden = false;
      if (tier3Fallback) tier3Fallback.hidden = true;
      return;
    }

    // Tier 3 fallback: interactive 3D tilt + 2.4x zoom on hangerImage || modelImage
    if (imgHanger) {
      imgHanger.src = item.hangerImage || item.modelImage || "";
      imgHanger.alt = item.name || "";
    }
    if (tier1Video360) tier1Video360.hidden = true;
    if (tier2Turntable) tier2Turntable.hidden = true;
    if (tier3Fallback) tier3Fallback.hidden = false;
  }

  /* ----- Product Modal, Size Helper, Real Cart & Real Direct COD ----- */
  var cur = -1;
  var selSize = "46";
  var selColorCode = "";
  var selColorName = "";
  var selVariantId = null;
  var delivMode = "HOME";

  var pScrim = $("pdpScrim");

  function closeAll() {
    stopTurntableAuto();
    setZoomState(false);
    reset3dTilt();
    clearTier1Video();
    if (pScrim) {
      pScrim.classList.remove("open");
      pScrim.setAttribute("aria-hidden", "true");
    }
    document.body.classList.remove("dim");
  }

  function setViewTab(tab) {
    activeTab = tab === "3d" ? "3d" : "model";
    setZoomState(false);
    reset3dTilt();
    if (activeTab !== "3d") {
      stopTurntableAuto();
    } else if (cur >= 0 && items[cur]) {
      // Ensure Tier 1 360° video is mounted when entering interactive 360° tab
      if (items[cur].video360Url && v360Video && !v360Video.getAttribute("src")) {
        mount3dTabForProduct(items[cur]);
      }
    }
    if (!pScrim) return;
    pScrim.querySelectorAll("[data-view-tab]").forEach(function (b) {
      var isOn = b.dataset.viewTab === activeTab;
      b.setAttribute("aria-pressed", isOn ? "true" : "false");
      b.setAttribute("aria-selected", isOn ? "true" : "false");
    });
    if (tabPanelModel) tabPanelModel.classList.toggle("off", activeTab !== "model");
    if (tabPanel3d) tabPanel3d.classList.toggle("off", activeTab !== "3d");
  }

  if (pScrim) {
    pScrim.querySelectorAll("[data-view-tab]").forEach(function (b) {
      b.addEventListener("click", function () {
        setViewTab(b.dataset.viewTab);
      });
    });
  }

  function resolveVariant(item, colorCode, sz) {
    if (!item || !Array.isArray(item.variants) || !item.variants.length) return null;
    var exact = item.variants.find(function (v) {
      return v.colorCode === colorCode && String(v.abayaSize) === String(sz) && v.available > 0;
    });
    if (exact) return exact;
    var exactAnyStock = item.variants.find(function (v) {
      return v.colorCode === colorCode && String(v.abayaSize) === String(sz);
    });
    if (exactAnyStock) return exactAnyStock;
    var byColor = item.variants.find(function (v) {
      return v.colorCode === colorCode && v.available > 0;
    });
    if (byColor) return byColor;
    var bySize = item.variants.find(function (v) {
      return String(v.abayaSize) === String(sz) && v.available > 0;
    });
    if (bySize) return bySize;
    var anyAvail = item.variants.find(function (v) {
      return v.available > 0;
    });
    return anyAvail || item.variants[0];
  }

  function syncSelectedVariant() {
    if (cur < 0 || !items[cur]) {
      selVariantId = null;
      return null;
    }
    var p = items[cur];
    var matched = resolveVariant(p, selColorCode, selSize);
    selVariantId = matched ? matched.id : null;
    var activePrice = matched && matched.priceCentimes != null ? matched.priceCentimes : p.priceCentimes;
    if ($("pdpPrice")) $("pdpPrice").textContent = fmtDZD(activePrice);
    if ($("codForm") && $("codForm").classList.contains("active")) {
      updateCodSummary();
    }
    return matched;
  }

  // Render Algerian sizes 42..52
  var sizesWrap = $("sizes");
  if (sizesWrap) {
    SIZES.forEach(function (z) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = z;
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function () {
        selSize = z;
        sizesWrap.querySelectorAll("button").forEach(function (q) {
          q.setAttribute("aria-pressed", q === b ? "true" : "false");
        });
        syncSelectedVariant();
      });
      sizesWrap.appendChild(b);
    });
  }

  if ($("sizeHelpBtn")) {
    $("sizeHelpBtn").addEventListener("click", function () {
      if ($("sizeHelper")) $("sizeHelper").classList.toggle("open");
    });
  }
  if ($("calcSizeBtn")) {
    $("calcSizeBtn").addEventListener("click", function () {
      var w = Number(($("wInput") && $("wInput").value) || 65);
      var rec = "46";
      if (w < 54) rec = "42";
      else if (w < 63) rec = "44";
      else if (w < 73) rec = "46";
      else if (w < 84) rec = "48";
      else if (w < 95) rec = "50";
      else rec = "52";
      selSize = rec;
      if (sizesWrap) {
        sizesWrap.querySelectorAll("button").forEach(function (q) {
          q.setAttribute("aria-pressed", q.textContent === rec ? "true" : "false");
        });
      }
      syncSelectedVariant();
      if ($("sizeResult")) $("sizeResult").textContent = (isFr ? "Taille conseillée : " : "المقاس المقترح: ") + rec;
    });
  }

  function openModal(idx) {
    openPdp(idx, false);
  }

  function openPdp(i, directCod) {
    cur = i;
    selSize = "46";
    var p = items[i];
    if (!p) return;
    var firstColor = p.colors && p.colors[0] ? p.colors[0] : null;
    selColorCode = firstColor ? firstColor.code : "";
    selColorName = firstColor ? firstColor.name : "";

    var initialModelSrc = (firstColor && firstColor.imageUrl) || p.modelImage || p.hangerImage || "";
    if (imgModel) {
      imgModel.src = initialModelSrc;
      imgModel.alt = p.name || "";
    }
    mount3dTabForProduct(p);

    if ($("pdpCat")) $("pdpCat").textContent = p.catLabel || "";
    if ($("pdpName")) $("pdpName").textContent = p.name || "";
    if ($("pdpPrice")) $("pdpPrice").textContent = fmtDZD(p.priceCentimes);
    if ($("pdpDesc")) $("pdpDesc").textContent = p.desc || "";
    if ($("sizeHelper")) $("sizeHelper").classList.remove("open");
    if ($("sizeResult")) $("sizeResult").textContent = "";

    var colorNameEl = $("pdpColorName");
    if (colorNameEl) {
      colorNameEl.textContent = selColorName;
      colorNameEl.style.display = selColorName ? "inline-flex" : "none";
    }

    var fullLink = $("pdpFullLink");
    if (fullLink) {
      if (p.isLiveDb && p.slug) {
        fullLink.href = "/" + locale + "/products/" + encodeURIComponent(p.slug);
        fullLink.style.display = "inline-flex";
      } else {
        fullLink.style.display = "none";
      }
    }

    var sw = $("pdpSwatches");
    if (sw) {
      sw.innerHTML = "";
      (p.colors || []).forEach(function (cl, idx) {
        var sb = document.createElement("button");
        sb.type = "button";
        sb.className = "sw-btn";
        sb.style.background = cl.hex || "#5A1830";
        sb.title = cl.name || "";
        sb.setAttribute("aria-label", cl.name || "");
        sb.setAttribute("aria-pressed", idx === 0 ? "true" : "false");
        sb.addEventListener("click", function () {
          selColorCode = cl.code;
          selColorName = cl.name || "";
          sw.querySelectorAll("button").forEach(function (q) {
            q.setAttribute("aria-pressed", q === sb ? "true" : "false");
          });
          if (colorNameEl) {
            colorNameEl.textContent = selColorName;
            colorNameEl.style.display = selColorName ? "inline-flex" : "none";
          }
          if (imgModel) {
            var nextSrc = cl.imageUrl || p.modelImage || p.hangerImage || "";
            if (nextSrc && imgModel.src !== nextSrc) {
              imgModel.src = nextSrc;
            }
          }
          syncSelectedVariant();
          toast((isFr ? "Couleur : " : "تم اختيار اللون: ") + selColorName);
        });
        sw.appendChild(sb);
      });
    }

    if (sizesWrap) {
      sizesWrap.querySelectorAll("button").forEach(function (q) {
        q.setAttribute("aria-pressed", q.textContent === selSize ? "true" : "false");
      });
    }
    syncSelectedVariant();

    var addBtn = $("add");
    if (addBtn) {
      addBtn.textContent = isFr ? "Ajouter au panier" : "أضيفي إلى الحقيبة";
      addBtn.classList.remove("done");
      addBtn.disabled = false;
    }
    if ($("codOk")) {
      $("codOk").style.display = "none";
      $("codOk").className = "cod-ok";
    }

    if (directCod) {
      updateCodSummary();
      if ($("pdpDetails")) $("pdpDetails").classList.add("hidden");
      if ($("codForm")) $("codForm").classList.add("active");
    } else {
      if ($("pdpDetails")) $("pdpDetails").classList.remove("hidden");
      if ($("codForm")) $("codForm").classList.remove("active");
    }

    setViewTab("model");
    if (pScrim) {
      var panelEl = pScrim.querySelector(".pdp");
      if (panelEl) panelEl.scrollTop = 0;
      document.body.classList.add("dim");
      pScrim.classList.add("open");
      pScrim.setAttribute("aria-hidden", "false");
    }
  }

  /* ----- Dynamic Communes Loader (Real 69 Wilayas API) ----- */
  var wilayaSelect = $("cWilaya");
  var communeSelect = $("cCommune");
  function loadCommunes(wilayaCode) {
    if (!communeSelect || !wilayaCode) return;
    communeSelect.innerHTML =
      '<option value="">' + (isFr ? "Chargement des communes..." : "جاري تحميل البلديات...") + "</option>";
    fetch("/api/geo/communes?wilaya=" + encodeURIComponent(wilayaCode), { credentials: "same-origin" })
      .then(function (r) {
        return r.json();
      })
      .then(function (data) {
        var list = Array.isArray(data.communes) ? data.communes : [];
        communeSelect.innerHTML = "";
        if (!list.length) {
          var opt = document.createElement("option");
          opt.value = wilayaCode + "01";
          opt.textContent = isFr ? "Chef-lieu" : "مركز الولاية";
          communeSelect.appendChild(opt);
          return;
        }
        list.forEach(function (cm) {
          var opt = document.createElement("option");
          opt.value = cm.code || cm.nameFr || cm.nameAr;
          opt.textContent = isFr ? cm.nameFr || cm.nameAr : cm.nameAr || cm.nameFr;
          communeSelect.appendChild(opt);
        });
      })
      .catch(function () {
        communeSelect.innerHTML = '<option value="01">' + (isFr ? "Chef-lieu" : "مركز الولاية") + "</option>";
      });
  }
  if (wilayaSelect) {
    wilayaSelect.addEventListener("change", function () {
      loadCommunes(wilayaSelect.value);
      updateCodSummary();
    });
    if (wilayaSelect.value) loadCommunes(wilayaSelect.value);
  }

  function updateCodSummary() {
    if (cur < 0 || !items[cur]) return;
    var p = items[cur];
    var matched = resolveVariant(p, selColorCode, selSize);
    var activePrice = matched && matched.priceCentimes != null ? matched.priceCentimes : p.priceCentimes;
    if ($("codItemLabel")) {
      $("codItemLabel").textContent =
        p.name + (selColorName ? " · " + selColorName : "") + " · " + (isFr ? "T." : "مقاس ") + selSize;
    }
    if ($("codTotalLabel")) {
      $("codTotalLabel").textContent = fmtDZD(activePrice) + (isFr ? " (+ livraison)" : " (+ التوصيل)");
    }
  }

  if ($("delivToggle")) {
    $("delivToggle")
      .querySelectorAll("button")
      .forEach(function (b) {
        b.addEventListener("click", function () {
          delivMode = b.dataset.deliv === "STOP_DESK" ? "STOP_DESK" : "HOME";
          $("delivToggle")
            .querySelectorAll("button")
            .forEach(function (q) {
              q.setAttribute("aria-pressed", q === b ? "true" : "false");
            });
        });
      });
  }

  if ($("buyNow")) {
    $("buyNow").addEventListener("click", function () {
      updateCodSummary();
      if ($("pdpDetails")) $("pdpDetails").classList.add("hidden");
      if ($("codForm")) $("codForm").classList.add("active");
    });
  }
  if ($("codBack")) {
    $("codBack").addEventListener("click", function () {
      if ($("codForm")) $("codForm").classList.remove("active");
      if ($("pdpDetails")) $("pdpDetails").classList.remove("hidden");
    });
  }

  /* ----- Real Direct COD Order Submission ----- */
  if ($("codForm")) {
    $("codForm").addEventListener("submit", function (e) {
      e.preventDefault();
      if (cur < 0 || !items[cur]) return;
      var fullName = ($("cName").value || "").trim();
      var phone = ($("cPhone").value || "").trim();
      var wilayaCode = wilayaSelect ? wilayaSelect.value : "16";
      var communeCode = communeSelect ? communeSelect.value : "";
      var submitBtn = $("codForm").querySelector(".cod-submit");
      var okBox = $("codOk");

      if (!fullName || !phone || !wilayaCode) {
        okBox.style.display = "block";
        okBox.textContent = isFr
          ? "Veuillez renseigner votre nom, téléphone et wilaya."
          : "يرجى إدخال الاسم الكامل ورقم الهاتف والولاية.";
        return;
      }

      var matched = syncSelectedVariant();
      var variantId = selVariantId || (matched ? matched.id : null);
      if (!variantId) {
        okBox.style.display = "block";
        okBox.textContent = isFr
          ? "Aucune variante disponible pour ce produit."
          : "لا تتوفر نسخة متاحة للطلب لهذا المنتج حالياً.";
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      okBox.style.display = "block";
      okBox.textContent = isFr ? "Confirmation de votre commande..." : "جاري تأكيد طلبك المباشر...";

      fetch("/api/checkout/direct-order", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({
          variantId: variantId,
          quantity: 1,
          locale: locale,
          deliveryMode: delivMode,
          paymentMethod: "COD",
          customer: {
            fullName: fullName,
            phone: phone,
            wilayaCode: wilayaCode,
            communeCode: communeCode || wilayaCode + "01",
            addressLine: delivMode === "STOP_DESK" ? "Stop Desk" : isFr ? "Livraison à domicile" : "توصيل للمنزل",
          },
        }),
      })
        .then(function (resp) {
          return resp.json().then(function (body) {
            return { ok: resp.ok, body: body };
          });
        })
        .then(function (res) {
          if (submitBtn) submitBtn.disabled = false;
          if (!res.ok || !res.body || !res.body.order) {
            okBox.textContent =
              (res.body && (res.body.message || res.body.error)) ||
              (isFr ? "Impossible de confirmer la commande." : "تعذر تأكيد الطلب، يرجى التحقق من البيانات.");
            return;
          }
          var ref = String(res.body.order.orderRef || res.body.order.id || "");
          var trackUrl = "/" + locale + "/track?ref=" + encodeURIComponent(ref);
          okBox.innerHTML =
            "<strong>" +
            (isFr ? "Commande confirmée ✓" : "تم تأكيد طلبك بنجاح ✓") +
            "</strong><br>" +
            (isFr ? "Référence : " : "رقم الطلب: ") +
            "<b>" +
            ref.replace(/</g, "&lt;") +
            "</b> — <a href=\"" +
            trackUrl +
            "\" style=\"text-decoration:underline;font-weight:800\">" +
            (isFr ? "Suivre ma commande" : "تتبع الطلب") +
            "</a>";
          toast(isFr ? "Commande confirmée ✓" : "تم تسجيل الطلب المباشر بنجاح ✓");
        })
        .catch(function () {
          if (submitBtn) submitBtn.disabled = false;
          okBox.textContent = isFr ? "Erreur réseau, veuillez réessayer." : "حدث خطأ في الاتصال، يرجى المحاولة مجدداً.";
        });
    });
  }

  /* ----- Real Add to Cart + Fly-to-Bag Animation ----- */
  if ($("add")) {
    $("add").addEventListener("click", function () {
      if (cur < 0 || !items[cur]) return;
      var i = cur;
      var p = items[i];
      var addBtn = $("add");
      var matched = syncSelectedVariant();
      var variantId = selVariantId || (matched ? matched.id : null);

      addBtn.textContent = isFr ? "Ajouté ✓" : "تمت الإضافة ✓";
      addBtn.classList.add("done");
      addBtn.disabled = true;

      var doServerAdd = variantId
        ? fetch("/api/cart/items", {
            method: "POST",
            credentials: "same-origin",
            headers: {
              "content-type": "application/json",
              "x-csrf-token": csrfToken,
            },
            body: JSON.stringify({ variantId: variantId, quantity: 1 }),
          })
            .then(function (r) {
              return r.json().catch(function () {
                return {};
              });
            })
            .catch(function () {
              return {};
            })
        : Promise.resolve({});

      doServerAdd.then(function (res) {
        setTimeout(
          function () {
            closeAll();
            var finishAdd = function () {
              bagCount = res && res.cart && typeof res.cart.itemCount === "number" ? res.cart.itemCount : bagCount + 1;
              onRail[i] = false;
              place();
              syncCounts();
              toast(isFr ? p.name + " ajoutée au panier." : "تمت إضافة " + p.name + " إلى حقيبتك.");
            };
            if (!mobile && showBag && $("bag")) flyToBag(i).then(finishAdd);
            else finishAdd();
          },
          reduce ? 0 : 240
        );
      });
    });
  }

  function flyToBag(i) {
    var d = D[i];
    if (reduce || !d || !d.animate) {
      if (d) d.classList.add("gone");
      if (hover === i) setHover(-1);
      return Promise.resolve();
    }
    if (hitsEl) hitsEl.style.pointerEvents = "none";
    if (hover !== i) setHover(i);
    if (stickerEl) stickerEl.classList.remove("show");
    var end = 0.16;
    var dx = BAG_IN.x - d._cx;
    var dy = BAG_IN.y - HOOK_Y - d._h * d._k * end * 0.5;
    var fly = d.animate(
      [
        { transform: "translate(0,0) scale(1)", offset: 0 },
        { transform: "translate(" + dx * 0.06 + "px,-34px) scale(.92)", offset: 0.2 },
        { transform: "translate(" + dx * 0.45 + "px," + dy * 0.2 + "px) scale(.58)", offset: 0.48 },
        { transform: "translate(" + dx * 0.85 + "px," + dy * 0.72 + "px) scale(.28)", offset: 0.76 },
        { transform: "translate(" + dx + "px," + dy + "px) scale(" + end + ")", offset: 0.9, opacity: 1 },
        { transform: "translate(" + dx + "px," + (dy + 48) + "px) scale(" + end * 0.9 + ")", offset: 1, opacity: 1 },
      ],
      { duration: 760, delay: 200, easing: "cubic-bezier(.45,.05,.55,.95)", fill: "forwards" }
    );
    setTimeout(function () {
      d.classList.add("flying");
    }, 200 + 760 * 0.55);
    return fly.finished.then(function () {
      var bagEl = $("bag");
      if (bagEl && bagEl.animate) {
        bagEl.animate(
          [
            { transform: "translateY(0) scale(1,1)" },
            { transform: "translateY(5px) scale(1.06,.94)", offset: 0.35 },
            { transform: "none" },
          ],
          { duration: 380, easing: "ease-out" }
        );
      }
      d.style.transition = "none";
      d.classList.add("gone");
      d.classList.remove("flying");
      if (hover === i) {
        d.classList.remove("on");
        hover = -1;
        if (stickerEl) stickerEl.classList.remove("show");
        setCap(IDLE_TITLE, HINT);
      }
      fly.cancel();
      void d.offsetWidth;
      d.style.transition = "";
      if (hitsEl) hitsEl.style.pointerEvents = "";
    });
  }

  document.querySelectorAll("[data-close]").forEach(function (b) {
    b.addEventListener("click", closeAll);
  });
  if (pScrim) {
    pScrim.addEventListener("click", function (e) {
      if (e.target === pScrim) closeAll();
    });
  }
  window.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeAll();
  });
})();
