/* AFAF EL ASLI — Zero-FOUC Theme Initializer & Delegated Toggle (ES5, CSP-Safe) */
(function () {
  "use strict";
  if (window.__afafThemeInit) return;
  window.__afafThemeInit = true;

  var THEME_KEY = "afaf_theme";

  function readStoredTheme() {
    try {
      var v = window.localStorage.getItem(THEME_KEY);
      return v === "dark" ? "dark" : "light";
    } catch (_e) {
      return "light";
    }
  }

  function saveTheme(theme) {
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch (_e) {}
  }

  function syncThemeControls(theme) {
    var isDark = theme === "dark";
    var lang = (document.documentElement.getAttribute("lang") || "ar").toLowerCase();
    var isFr = lang.indexOf("fr") === 0;

    var btns = document.querySelectorAll("[data-theme-toggle], [data-boutique-theme-toggle]");
    for (var i = 0; i < btns.length; i += 1) {
      btns[i].setAttribute("aria-pressed", isDark ? "true" : "false");
    }

    var icons = document.querySelectorAll(".b-theme-icon");
    for (var j = 0; j < icons.length; j += 1) {
      icons[j].textContent = isDark ? "\u2600" : "\u263E";
    }

    var labels = document.querySelectorAll(".b-theme-label");
    for (var k = 0; k < labels.length; k += 1) {
      labels[k].textContent = isDark
        ? isFr
          ? "Mode jour"
          : "\u0648\u0636\u0639 \u0646\u0647\u0627\u0631\u064A"
        : isFr
          ? "Mode nuit"
          : "\u0648\u0636\u0639 \u0644\u064A\u0644\u064A";
    }
  }

  function applyTheme(theme) {
    var normalized = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", normalized);
    syncThemeControls(normalized);
    return normalized;
  }

  // Apply synchronously before first paint (zero FOUC)
  var initialTheme = applyTheme(readStoredTheme());

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      function () {
        syncThemeControls(document.documentElement.getAttribute("data-theme") || initialTheme);
      },
      { once: true }
    );
  }

  // Single delegated click listener for both storefront & boutique toggles
  document.addEventListener("click", function (e) {
    var target = e && e.target;
    if (!target || typeof target.closest !== "function") return;
    var btn = target.closest("[data-theme-toggle], [data-boutique-theme-toggle]");
    if (!btn) return;
    var current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    var next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    saveTheme(next);
  });

  window.__afafApplyTheme = applyTheme;
})();
