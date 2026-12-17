/* ==========================================================================
   AFAF EL ASLI (عفاف الأصلي) — Atelier Client Runtime v4
   Strict Vanilla Browser JS | Zero Dependencies | CSP-Safe (No eval/innerHTML)
   ========================================================================== */
(function () {
  "use strict";

  function clearNode(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function getLocale(el) {
    if (el && el.getAttribute && el.getAttribute("data-locale")) {
      return el.getAttribute("data-locale");
    }
    var htmlLang = document.documentElement.getAttribute("lang") || "ar";
    return htmlLang.toLowerCase().indexOf("fr") === 0 ? "fr" : "ar";
  }

  function msg(locale, ar, fr) {
    return locale === "fr" ? fr : ar;
  }

  function formatErrorMessage(res, locale, fallbackAr, fallbackFr) {
    if (res && res.error && typeof res.error === "string") {
      return res.error;
    }
    return msg(locale, fallbackAr || "حدث خطأ أثناء تنفيذ الطلب.", fallbackFr || "Une erreur s'est produite.");
  }

  function setFeedback(container, type, message) {
    if (!container) {
      showToast(type, message);
      return;
    }
    clearNode(container);
    var toneClass =
      type === "success"
        ? "afa-alert-success"
        : type === "warning"
          ? "afa-alert-warning"
          : type === "info"
            ? "afa-alert-info"
            : "afa-alert-error";
    container.className = "afa-alert " + toneClass;
    var span = document.createElement("span");
    span.textContent = message;
    container.appendChild(span);
    container.removeAttribute("hidden");
  }

  function showToast(type, message) {
    if (!message) return;
    var host = document.querySelector("[data-afa-toast-host]");
    if (!host) {
      host = document.createElement("div");
      host.className = "afa-toast-host";
      host.setAttribute("data-afa-toast-host", "");
      host.setAttribute("role", "status");
      host.setAttribute("aria-live", "polite");
      document.body.appendChild(host);
    }
    var toast = document.createElement("div");
    toast.className =
      "afa-toast " +
      (type === "success" ? "afa-toast--success" : type === "error" ? "afa-toast--error" : "");
    toast.textContent = message;
    host.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 4200);
  }

  /* ------------------------------------------------------------------------
     1. Security & Transport Helpers: getCsrfToken() and apiFetch()
     ------------------------------------------------------------------------ */

  function getCsrfToken() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    if (meta && meta.getAttribute("content")) {
      return meta.getAttribute("content").trim();
    }
    var cookies = document.cookie ? document.cookie.split(";") : [];
    for (var i = 0; i < cookies.length; i += 1) {
      var part = cookies[i].trim();
      if (part.indexOf("afaf_csrf=") === 0) {
        try {
          return decodeURIComponent(part.slice("afaf_csrf=".length));
        } catch (_err) {
          return part.slice("afaf_csrf=".length);
        }
      }
    }
    return "";
  }

  function updateCsrfMeta(token) {
    if (!token) return;
    var meta = document.querySelector('meta[name="csrf-token"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "csrf-token");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", token);
  }

  function apiFetch(url, opts) {
    var options = opts ? Object.assign({}, opts) : {};
    var method = (options.method || "GET").toUpperCase();
    var headers = Object.assign({ Accept: "application/json" }, options.headers || {});
    var csrf = getCsrfToken();

    if (csrf && !headers["X-CSRF-Token"]) {
      headers["X-CSRF-Token"] = csrf;
    }

    var body = options.body;
    if (body && typeof body === "object" && !(body instanceof FormData)) {
      if (!headers["Content-Type"]) {
        headers["Content-Type"] = "application/json";
      }
      body = JSON.stringify(body);
    }

    return fetch(url, {
      method: method,
      headers: headers,
      body: method === "GET" || method === "HEAD" ? undefined : body,
      credentials: "same-origin",
    })
      .then(function (response) {
        return response.text().then(function (raw) {
          var parsed = null;
          if (raw) {
            try {
              parsed = JSON.parse(raw);
            } catch (_e) {
              parsed = { message: raw };
            }
          }
          return {
            ok: response.ok,
            status: response.status,
            data: parsed,
            error: response.ok ? null : (parsed && (parsed.message || parsed.error)) || "REQUEST_FAILED",
          };
        });
      })
      .catch(function () {
        var locale = getLocale();
        return {
          ok: false,
          status: 0,
          data: null,
          error: msg(locale, "تعذر الاتصال بالخادم. يرجى التحقق من الشبكة والمحاولة مجدداً.", "Impossible de joindre le serveur. Vérifiez votre connexion."),
        };
      });
  }

  function formToJson(form) {
    var fd = new FormData(form);
    var out = {};
    fd.forEach(function (value, key) {
      if (Object.prototype.hasOwnProperty.call(out, key)) {
        if (!Array.isArray(out[key])) {
          out[key] = [out[key]];
        }
        out[key].push(value);
      } else {
        out[key] = value;
      }
    });

    // Group checkboxes by name: single checkbox -> boolean, multi-checkbox group -> string[]
    var checkboxes = form.querySelectorAll('input[type="checkbox"]');
    var counts = {};
    for (var i = 0; i < checkboxes.length; i += 1) {
      var name = checkboxes[i].name;
      if (name) {
        counts[name] = (counts[name] || 0) + 1;
      }
    }
    for (var j = 0; j < checkboxes.length; j += 1) {
      var cb = checkboxes[j];
      if (!cb.name) continue;
      if (counts[cb.name] === 1) {
        out[cb.name] = Boolean(cb.checked);
      } else {
        if (!Array.isArray(out[cb.name])) {
          out[cb.name] = out[cb.name] ? [out[cb.name]] : [];
        }
      }
    }
    return out;
  }

  function updateCartBadges(count) {
    if (count === null || count === undefined) return;
    var nodes = document.querySelectorAll("[data-cart-count], [data-cart-badge]");
    for (var i = 0; i < nodes.length; i += 1) {
      nodes[i].textContent = String(count);
    }
  }

  /* ------------------------------------------------------------------------
     2. Mobile Drawers: Admin Off-Canvas Sidebar & Storefront Mobile Nav
     ------------------------------------------------------------------------ */

  function initAdminSidebarDrawer() {
    var toggleBtn = document.querySelector("[data-admin-menu-toggle]");
    var sidebar = document.querySelector("[data-admin-sidebar]") || document.querySelector(".aw-sidebar");
    var backdrop = document.querySelector("[data-admin-sidebar-backdrop]");
    var closeBtn = document.querySelector("[data-admin-menu-close]");
    if (!toggleBtn || !sidebar) return;

    function setOpen(open) {
      var isOpen = Boolean(open);
      sidebar.classList.toggle("is-open", isOpen);
      if (backdrop) {
        backdrop.classList.toggle("is-open", isOpen);
        backdrop.setAttribute("aria-hidden", isOpen ? "false" : "true");
      }
      document.body.classList.toggle("is-admin-drawer-open", isOpen);
      toggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
      if (isOpen && closeBtn && typeof closeBtn.focus === "function") {
        closeBtn.focus();
      } else if (!isOpen && typeof toggleBtn.focus === "function" && document.activeElement && sidebar.contains(document.activeElement)) {
        toggleBtn.focus();
      }
    }

    toggleBtn.addEventListener("click", function () {
      var currentlyOpen = sidebar.classList.contains("is-open");
      setOpen(!currentlyOpen);
    });

    if (closeBtn) {
      closeBtn.addEventListener("click", function () {
        setOpen(false);
      });
    }

    if (backdrop) {
      backdrop.addEventListener("click", function () {
        setOpen(false);
      });
    }

    var navLinks = sidebar.querySelectorAll(".aw-nav-link");
    for (var i = 0; i < navLinks.length; i += 1) {
      navLinks[i].addEventListener("click", function () {
        if (window.innerWidth <= 1024) {
          setOpen(false);
        }
      });
    }

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && sidebar.classList.contains("is-open")) {
        setOpen(false);
      }
    });
  }

  function initStorefrontMobileMenu() {
    var toggles = document.querySelectorAll("[data-mobile-menu-toggle]");
    for (var i = 0; i < toggles.length; i += 1) {
      (function (btn) {
        var targetId = btn.getAttribute("aria-controls") || "primary-nav-drawer";
        var nav = document.getElementById(targetId) || document.querySelector(".primary-nav");
        if (!nav) return;

        function setNavOpen(open) {
          var isOpen = Boolean(open);
          nav.classList.toggle("is-open", isOpen);
          btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
        }

        btn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          setNavOpen(!nav.classList.contains("is-open"));
        });

        var links = nav.querySelectorAll("a");
        for (var j = 0; j < links.length; j += 1) {
          links[j].addEventListener("click", function () {
            setNavOpen(false);
          });
        }

        document.addEventListener("keydown", function (ev) {
          if (ev.key === "Escape" && nav.classList.contains("is-open")) {
            setNavOpen(false);
          }
        });

        document.addEventListener("click", function (ev) {
          if (nav.classList.contains("is-open") && !nav.contains(ev.target) && !btn.contains(ev.target)) {
            setNavOpen(false);
          }
        });
      })(toggles[i]);
    }
  }

  /* ------------------------------------------------------------------------
     3. Storefront: Smart Search Autocomplete ([data-search-input])
     ------------------------------------------------------------------------ */

  function initSearchAutocomplete() {
    var inputs = document.querySelectorAll("[data-search-input]");
    for (var i = 0; i < inputs.length; i += 1) {
      (function (input) {
        var wrapper = input.closest(".afa-search, .header-search, [data-search-form]") || input.parentElement;
        var dropdownId = input.getAttribute("data-search-target") || input.getAttribute("aria-controls");
        var dropdown = dropdownId
          ? document.getElementById(dropdownId)
          : wrapper && wrapper.querySelector("[data-search-results], [data-search-suggestions]");
        if (!dropdown) return;

        var timer = null;
        var lastQuery = "";

        function closeDropdown() {
          dropdown.classList.remove("is-open");
          dropdown.setAttribute("hidden", "");
          input.setAttribute("aria-expanded", "false");
        }

        function renderSuggestions(items, locale) {
          clearNode(dropdown);
          if (!items || items.length === 0) {
            var empty = document.createElement("div");
            empty.className = "afa-search-empty";
            empty.textContent = msg(locale, "لا توجد نتائج مطابقة", "Aucun résultat trouvé");
            dropdown.appendChild(empty);
          } else {
            for (var j = 0; j < items.length; j += 1) {
              var item = items[j];
              var link = document.createElement("a");
              link.className = "afa-search-item";
              link.setAttribute("role", "option");
              link.setAttribute("href", item.url || (item.slug ? "/" + locale + "/product/" + encodeURIComponent(item.slug) : "#"));

              var title = document.createElement("span");
              title.textContent = item.title || item.name || item.slug || "";
              link.appendChild(title);

              if (item.priceDzd != null || item.price != null) {
                var price = document.createElement("span");
                price.className = "afa-num afa-muted";
                price.textContent = String(item.priceDzd != null ? item.priceDzd : item.price) + " DZD";
                link.appendChild(price);
              }
              dropdown.appendChild(link);
            }
          }
          dropdown.removeAttribute("hidden");
          dropdown.classList.add("is-open");
          input.setAttribute("aria-expanded", "true");
        }

        input.addEventListener("input", function () {
          var q = input.value.trim();
          clearTimeout(timer);
          if (q.length < 2) {
            closeDropdown();
            return;
          }
          timer = setTimeout(function () {
            lastQuery = q;
            var locale = getLocale(input);
            var url = "/api/search/suggest?q=" + encodeURIComponent(q) + "&locale=" + encodeURIComponent(locale);
            apiFetch(url).then(function (res) {
              if (input.value.trim() !== lastQuery) return;
              if (!res.ok) {
                closeDropdown();
                return;
              }
              var list = (res.data && (res.data.suggestions || res.data.items)) || [];
              renderSuggestions(list, locale);
            });
          }, 220);
        });

        input.addEventListener("keydown", function (ev) {
          if (ev.key === "Escape") {
            closeDropdown();
          }
        });

        document.addEventListener("click", function (ev) {
          if (wrapper && !wrapper.contains(ev.target)) {
            closeDropdown();
          }
        });
      })(inputs[i]);
    }
  }

  /* ------------------------------------------------------------------------
     4. Storefront: PDP Variant Selector, Add-to-Cart, Cart Page & Wishlist
     ------------------------------------------------------------------------ */

  function initPdpInteractions() {
    function parseVariantMatrix(scope) {
      var root = scope && scope.hasAttribute && scope.hasAttribute("data-variants-json")
        ? scope
        : document.querySelector("[data-pdp-root][data-variants-json]");
      if (!root) return [];
      try {
        var parsed = JSON.parse(root.getAttribute("data-variants-json") || "[]");
        return Array.isArray(parsed) ? parsed : [];
      } catch (_e) {
        return [];
      }
    }

    function applySelectedVariantUi(scope, variantId, priceAttr, stockAttr, stockLabel) {
      var variantInput = scope.querySelector("[data-variant-input]") || scope.querySelector('input[name="variantId"]');
      if (variantInput && variantId) {
        variantInput.value = variantId;
      }

      if (variantId) {
        var allAddBtns = document.querySelectorAll("[data-add-to-cart]");
        for (var a = 0; a < allAddBtns.length; a += 1) {
          allAddBtns[a].setAttribute("data-variant-id", variantId);
          allAddBtns[a].disabled = false;
        }
      }

      var priceTarget = scope.querySelector("[data-variant-price]");
      if (priceTarget && priceAttr) {
        priceTarget.textContent = priceAttr;
      }

      var stockTarget = scope.querySelector("[data-variant-stock]");
      if (stockTarget && (stockAttr !== null || stockLabel)) {
        var qty = stockAttr !== null ? Number(stockAttr) : null;
        stockTarget.classList.remove("is-in-stock", "is-low-stock", "is-out-of-stock");
        if (qty !== null && qty <= 0) {
          stockTarget.classList.add("is-out-of-stock");
        } else if (qty !== null && qty <= 3) {
          stockTarget.classList.add("is-low-stock");
        } else {
          stockTarget.classList.add("is-in-stock");
        }
        if (stockLabel) {
          stockTarget.textContent = stockLabel;
        }
      }

      var stickyBar = document.querySelector(".pdp-sticky-bar, [data-pdp-sticky-bar]");
      if (stickyBar) {
        var stickyPrice = stickyBar.querySelector("[data-variant-price], .pdp-sticky-bar-price");
        if (stickyPrice && priceAttr) {
          stickyPrice.textContent = priceAttr;
        }
        var stickyCta = stickyBar.querySelector("[data-add-to-cart]");
        if (stickyCta && variantId) {
          stickyCta.setAttribute("data-variant-id", variantId);
        }
      }
    }

    function switchPdpHeroForColor(scope, colorName, colorCode, explicitImageUrl) {
      var targetCode = String(colorCode || "").trim().toLowerCase();
      var targetName = String(colorName || "").trim().toLowerCase();
      var thumbs = scope.querySelectorAll("[data-gallery-thumb]");
      var matchedThumb = null;

      for (var t = 0; t < thumbs.length; t += 1) {
        var th = thumbs[t];
        var thUrl = th.getAttribute("data-gallery-thumb") || "";
        var thTag = String(th.getAttribute("data-color-tag") || "").trim().toLowerCase();
        if (explicitImageUrl && thUrl === explicitImageUrl) {
          matchedThumb = th;
          break;
        }
        if (thTag && ((targetCode && thTag === targetCode) || (targetName && thTag === targetName))) {
          matchedThumb = th;
          break;
        }
      }

      if (matchedThumb) {
        matchedThumb.click();
        return;
      }

      if (explicitImageUrl) {
        var mainImg = scope.querySelector("[data-gallery-main-img]") || scope.querySelector(".product-gallery-img");
        if (mainImg) {
          mainImg.setAttribute("src", explicitImageUrl);
          var zoomLink = mainImg.closest("a.pdp-gallery-zoom-link");
          if (zoomLink) {
            zoomLink.setAttribute("href", explicitImageUrl);
          }
        }
      }
    }

    var variantButtons = document.querySelectorAll("[data-variant-btn], [data-size-option]");
    for (var i = 0; i < variantButtons.length; i += 1) {
      variantButtons[i].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        if (btn.disabled) return;
        var scope = btn.closest("[data-pdp-root], .product-layout, main") || document;
        var groupName = btn.getAttribute("data-variant-group");
        var isSizeOption = btn.hasAttribute("data-size-option");
        var isColorOption = btn.hasAttribute("data-color-option") || groupName === "color";
        var siblings = isSizeOption
          ? scope.querySelectorAll("[data-size-option]")
          : groupName
            ? scope.querySelectorAll('[data-variant-btn][data-variant-group="' + groupName + '"]')
            : scope.querySelectorAll("[data-variant-btn]");

        for (var j = 0; j < siblings.length; j += 1) {
          siblings[j].classList.remove("is-active", "active");
          siblings[j].setAttribute("aria-pressed", "false");
        }
        btn.classList.add("is-active", "active");
        btn.setAttribute("aria-pressed", "true");

        var matrix = parseVariantMatrix(scope);
        var variantId = btn.getAttribute("data-variant-id");
        var priceAttr = btn.getAttribute("data-price");
        var stockAttr = btn.getAttribute("data-stock");
        var stockLabel = btn.getAttribute("data-stock-label");

        if (isColorOption) {
          var selectedColorName = btn.getAttribute("data-color-option") || "";
          var selectedColorCode = btn.getAttribute("data-color-code") || "";
          var explicitColorImg = btn.getAttribute("data-color-image") || "";
          var colorLabelEl = scope.querySelector("[data-selected-color-label]");
          if (colorLabelEl && selectedColorName) {
            colorLabelEl.textContent = selectedColorName;
          }

          var colorVariants = matrix.filter(function (v) {
            if (selectedColorCode && v.colorCode && v.colorCode.toLowerCase() === selectedColorCode.toLowerCase()) {
              return true;
            }
            return v.colorName === selectedColorName;
          });

          if (!explicitColorImg && colorVariants.length) {
            for (var ci = 0; ci < colorVariants.length; ci += 1) {
              if (colorVariants[ci].imageUrl) {
                explicitColorImg = colorVariants[ci].imageUrl;
                break;
              }
            }
          }
          switchPdpHeroForColor(scope, selectedColorName, selectedColorCode, explicitColorImg);

          var sizeBtns = scope.querySelectorAll("[data-size-option]");
          if (sizeBtns.length > 0 && colorVariants.length > 0) {
            var activeSizeBtn = scope.querySelector("[data-size-option].is-active, [data-size-option].active");
            var preferredSize = activeSizeBtn ? activeSizeBtn.getAttribute("data-size-option") : null;
            var bestMatch = null;
            var fallbackMatch = null;

            for (var s = 0; s < sizeBtns.length; s += 1) {
              var szVal = sizeBtns[s].getAttribute("data-size-option");
              var matchedV = null;
              for (var cv = 0; cv < colorVariants.length; cv += 1) {
                if (String(colorVariants[cv].abayaSize) === String(szVal)) {
                  matchedV = colorVariants[cv];
                  break;
                }
              }
              if (matchedV) {
                sizeBtns[s].setAttribute("data-variant-id", matchedV.id);
                sizeBtns[s].setAttribute("data-price", matchedV.priceFormatted || priceAttr || "");
                sizeBtns[s].setAttribute("data-stock", String(matchedV.availableQuantity));
                sizeBtns[s].setAttribute("data-stock-label", matchedV.stockLabel || "");
                sizeBtns[s].disabled = !matchedV.inStock;
                if (String(szVal) === String(preferredSize) && matchedV.inStock) {
                  bestMatch = { btn: sizeBtns[s], v: matchedV };
                }
                if (!fallbackMatch && matchedV.inStock) {
                  fallbackMatch = { btn: sizeBtns[s], v: matchedV };
                }
              } else {
                sizeBtns[s].disabled = true;
              }
            }

            var chosen = bestMatch || fallbackMatch;
            if (chosen) {
              for (var sb = 0; sb < sizeBtns.length; sb += 1) {
                var isChosen = sizeBtns[sb] === chosen.btn;
                sizeBtns[sb].classList.toggle("is-active", isChosen);
                sizeBtns[sb].classList.toggle("active", isChosen);
                sizeBtns[sb].setAttribute("aria-pressed", isChosen ? "true" : "false");
              }
              variantId = chosen.v.id;
              priceAttr = chosen.v.priceFormatted || priceAttr;
              stockAttr = String(chosen.v.availableQuantity);
              stockLabel = chosen.v.stockLabel || stockLabel;
            }
          } else if (colorVariants.length > 0) {
            var firstColorVar = colorVariants.find(function (v) { return v.inStock; }) || colorVariants[0];
            if (firstColorVar) {
              variantId = firstColorVar.id;
              priceAttr = firstColorVar.priceFormatted || priceAttr;
              stockAttr = String(firstColorVar.availableQuantity);
              stockLabel = firstColorVar.stockLabel || stockLabel;
            }
          }
        }

        applySelectedVariantUi(scope, variantId, priceAttr, stockAttr, stockLabel);
      });
    }

    var cartBtns = document.querySelectorAll("[data-add-to-cart]");
    for (var c = 0; c < cartBtns.length; c += 1) {
      cartBtns[c].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var scope = btn.closest("[data-pdp-root], .product-layout, main") || document;
        var variantInput = scope.querySelector("[data-variant-input]") || scope.querySelector('input[name="variantId"]');
        var qtyInput = scope.querySelector("[data-qty-input]") || scope.querySelector('input[name="quantity"]');
        var feedback = scope.querySelector("[data-pdp-feedback]") || scope.querySelector("[data-form-feedback]");
        var variantId = btn.getAttribute("data-variant-id") || (variantInput ? variantInput.value : "");
        var quantity = qtyInput ? Math.max(1, Number(qtyInput.value) || 1) : 1;
        var locale = getLocale(btn);

        if (!variantId) {
          setFeedback(feedback, "warning", msg(locale, "يرجى اختيار المقاس أو اللون أولاً.", "Veuillez choisir une variante."));
          return;
        }

        btn.disabled = true;
        apiFetch("/api/cart/items", {
          method: "POST",
          body: { variantId: variantId, quantity: quantity, locale: locale },
        })
          .then(function (res) {
            if (!res.ok) {
              setFeedback(feedback, "error", formatErrorMessage(res, locale, "تعذر إضافة القطعة إلى السلة.", "Impossible d'ajouter au panier."));
              return;
            }
            var totalQty = (res.data && (res.data.itemCount || res.data.totalQuantity)) || null;
            updateCartBadges(totalQty);
            if (typeof window.__afafTrack === "function") {
              window.__afafTrack("add_to_cart", {
                variantId: variantId,
                quantity: quantity,
                currency: "DZD",
              });
            }
            setFeedback(feedback, "success", msg(locale, "تمت إضافة القطعة إلى السلة.", "Article ajouté au panier."));
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    // Wishlist Add / Toggle buttons (both PDP & product cards)
    var wishlistBtns = document.querySelectorAll("[data-add-to-wishlist], [data-wishlist-toggle]");
    for (var w = 0; w < wishlistBtns.length; w += 1) {
      wishlistBtns[w].addEventListener("click", function (ev) {
        ev.preventDefault();
        var btn = ev.currentTarget;
        var scope = btn.closest("[data-pdp-root], .product-layout") || null;
        var variantInput = scope && (scope.querySelector("[data-variant-input]") || scope.querySelector('input[name="variantId"]'));
        var feedback = scope && (scope.querySelector("[data-pdp-feedback]") || scope.querySelector("[data-form-feedback]"));
        var productId = btn.getAttribute("data-product-id") || "";
        var variantId = btn.getAttribute("data-variant-id") || (variantInput ? variantInput.value : null);
        var locale = getLocale(btn);

        if (!productId) return;
        btn.disabled = true;
        apiFetch("/api/wishlist/items", {
          method: "POST",
          body: { productId: productId, variantId: variantId || null, locale: locale },
        })
          .then(function (res) {
            if (!res.ok) {
              setFeedback(feedback, "error", formatErrorMessage(res, locale, "تعذر الحفظ في المفضلة.", "Impossible d'ajouter aux favoris."));
              return;
            }
            btn.classList.add("is-active");
            btn.setAttribute("aria-pressed", "true");
            var countNodes = document.querySelectorAll("[data-wishlist-count]");
            var wlCount = res.data && res.data.wishlist && Array.isArray(res.data.wishlist.items)
              ? res.data.wishlist.items.length
              : null;
            if (wlCount !== null) {
              for (var k = 0; k < countNodes.length; k += 1) {
                countNodes[k].textContent = String(wlCount);
              }
            }
            setFeedback(feedback, "success", msg(locale, "تم الحفظ في قائمة الأمنيات.", "Ajouté aux favoris."));
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }
  }

  function initPdpSizeAssistant() {
    var toggles = document.querySelectorAll("[data-pdp-size-toggle]");
    for (var i = 0; i < toggles.length; i += 1) {
      (function (toggleBtn) {
        var scope = toggleBtn.closest("[data-pdp-root], .product-layout, main") || document;
        var panelId = toggleBtn.getAttribute("aria-controls");
        var panel = (panelId && document.getElementById(panelId)) || scope.querySelector("[data-pdp-size-panel]");
        if (!panel) return;

        var heightInput = panel.querySelector("[data-pdp-size-height]");
        var weightInput = panel.querySelector("[data-pdp-size-weight]");
        var calcBtn = panel.querySelector("[data-pdp-size-calc]");
        var resultEl = panel.querySelector("[data-pdp-size-result]");

        toggleBtn.addEventListener("click", function () {
          var isHidden = panel.hasAttribute("hidden");
          if (isHidden) {
            panel.removeAttribute("hidden");
            toggleBtn.setAttribute("aria-expanded", "true");
            if (heightInput && typeof heightInput.focus === "function") {
              heightInput.focus();
            }
          } else {
            panel.setAttribute("hidden", "");
            toggleBtn.setAttribute("aria-expanded", "false");
          }
        });

        function calculateAndSelectSize() {
          var locale = getLocale(toggleBtn);
          var rawH = heightInput ? parseFloat(heightInput.value) : 165;
          var rawW = weightInput ? parseFloat(weightInput.value) : 65;
          var h = Number.isFinite(rawH) ? Math.max(140, Math.min(195, rawH)) : 165;
          var w = Number.isFinite(rawW) ? Math.max(40, Math.min(130, rawW)) : 65;

          if (heightInput) heightInput.value = String(Math.round(h));
          if (weightInput) weightInput.value = String(Math.round(w));

          var sizes = ["42", "44", "46", "48", "50", "52"];
          var score = (w - 48) / 8 + (h - 154) / 14;
          var idx = Math.max(0, Math.min(sizes.length - 1, Math.round(score)));
          var recSize = sizes[idx];

          var exactBtn = scope.querySelector('[data-size-option="' + recSize + '"]');
          var message = "";

          if (exactBtn && !exactBtn.disabled) {
            exactBtn.click();
            message = msg(
              locale,
              "المقاس المقترح لكِ هو " + recSize + " — تم اختياره تلقائياً.",
              "Taille recommandée : " + recSize + " — sélectionnée automatiquement."
            );
          } else {
            var enabledBtns = scope.querySelectorAll("[data-size-option]:not([disabled])");
            var closestBtn = null;
            var closestDiff = 999;
            for (var b = 0; b < enabledBtns.length; b += 1) {
              var val = parseInt(enabledBtns[b].getAttribute("data-size-option"), 10);
              var diff = Math.abs(val - parseInt(recSize, 10));
              if (diff < closestDiff) {
                closestDiff = diff;
                closestBtn = enabledBtns[b];
              }
            }
            if (closestBtn) {
              var closestSize = closestBtn.getAttribute("data-size-option");
              closestBtn.click();
              message = msg(
                locale,
                "المقاس المثالي لكِ هو " + recSize + "، وتم اختيار أقرب مقاس متوفر (" + closestSize + ").",
                "Votre taille idéale est " + recSize + " ; la taille disponible la plus proche (" + closestSize + ") a été sélectionnée."
              );
            } else {
              message = msg(
                locale,
                "المقاس الجزائري المقترح لكِ هو " + recSize + ".",
                "Votre taille algérienne recommandée est " + recSize + "."
              );
            }
          }

          if (resultEl) {
            resultEl.textContent = message;
            resultEl.removeAttribute("hidden");
          }
        }

        if (calcBtn) {
          calcBtn.addEventListener("click", calculateAndSelectSize);
        }
        var inputs = [heightInput, weightInput];
        for (var k = 0; k < inputs.length; k += 1) {
          if (inputs[k]) {
            inputs[k].addEventListener("keydown", function (ev) {
              if (ev.key === "Enter") {
                ev.preventDefault();
                calculateAndSelectSize();
              }
            });
          }
        }
      })(toggles[i]);
    }
  }

  function initCartAndWishlistPages() {
    // Cart qty decrement / increment
    var qtyButtons = document.querySelectorAll("[data-cart-qty-dec], [data-cart-qty-inc]");
    for (var i = 0; i < qtyButtons.length; i += 1) {
      qtyButtons[i].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var itemId = btn.getAttribute("data-item-id");
        if (!itemId) return;
        var row = btn.closest("[data-cart-item-id]") || btn.closest("tr");
        var qtyNode = row && row.querySelector("[data-cart-qty-val]");
        var currentQty = qtyNode ? parseInt(qtyNode.textContent || "1", 10) : 1;
        var delta = btn.hasAttribute("data-cart-qty-inc") ? 1 : -1;
        var nextQty = currentQty + delta;
        var locale = getLocale(btn);

        btn.disabled = true;
        var req =
          nextQty <= 0
            ? apiFetch("/api/cart/items/" + encodeURIComponent(itemId) + "?locale=" + encodeURIComponent(locale), { method: "DELETE" })
            : apiFetch("/api/cart/items/" + encodeURIComponent(itemId), {
                method: "PATCH",
                body: { quantity: nextQty, locale: locale },
              });

        req
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر تحديث الكمية.", "Impossible de mettre à jour la quantité."));
              return;
            }
            window.location.reload();
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    // Cart remove item
    var removeBtns = document.querySelectorAll("[data-cart-remove]");
    for (var r = 0; r < removeBtns.length; r += 1) {
      removeBtns[r].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var itemId = btn.getAttribute("data-item-id");
        if (!itemId) return;
        var locale = getLocale(btn);
        btn.disabled = true;
        apiFetch("/api/cart/items/" + encodeURIComponent(itemId) + "?locale=" + encodeURIComponent(locale), {
          method: "DELETE",
        })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر حذف القطعة.", "Impossible de retirer l'article."));
              return;
            }
            window.location.reload();
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    // Wishlist remove item
    var wlRemoveBtns = document.querySelectorAll("[data-wishlist-remove]");
    for (var wr = 0; wr < wlRemoveBtns.length; wr += 1) {
      wlRemoveBtns[wr].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var itemId = btn.getAttribute("data-item-id");
        if (!itemId) return;
        var locale = getLocale(btn);
        btn.disabled = true;
        apiFetch("/api/wishlist/items/" + encodeURIComponent(itemId) + "?locale=" + encodeURIComponent(locale), {
          method: "DELETE",
        })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر الحذف من المفضلة.", "Impossible de retirer des favoris."));
              return;
            }
            window.location.reload();
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    // Wishlist move to cart
    var wlMoveBtns = document.querySelectorAll("[data-wishlist-move-cart]");
    for (var wm = 0; wm < wlMoveBtns.length; wm += 1) {
      wlMoveBtns[wm].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var variantId = btn.getAttribute("data-variant-id") || btn.getAttribute("data-product-id");
        if (!variantId) return;
        var locale = getLocale(btn);
        btn.disabled = true;
        apiFetch("/api/cart/items", {
          method: "POST",
          body: { variantId: variantId, quantity: 1, locale: locale },
        })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "يرجى فتح صفحة المنتج لاختيار المقاس.", "Veuillez ouvrir le produit pour choisir la taille."));
              return;
            }
            var totalQty = (res.data && (res.data.itemCount || res.data.totalQuantity)) || null;
            updateCartBadges(totalQty);
            if (typeof window.__afafTrack === "function") {
              window.__afafTrack("add_to_cart", {
                variantId: variantId,
                quantity: 1,
                currency: "DZD",
              });
            }
            showToast("success", msg(locale, "تمت الإضافة إلى السلة.", "Ajouté au panier."));
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }
  }

  /* ------------------------------------------------------------------------
     5. Storefront: Interactive 360° Viewer ([data-viewer-360])
     ------------------------------------------------------------------------ */

  function initViewer360() {
    var viewers = document.querySelectorAll("[data-viewer-360]");
    for (var i = 0; i < viewers.length; i += 1) {
      (function (viewer) {
        var stage = viewer.querySelector("[data-viewer-360-stage]") || viewer;
        var subject = viewer.querySelector("[data-viewer-360-subject]") || stage.querySelector("img");
        var slider = viewer.querySelector("[data-viewer-360-slider]");
        var readout = viewer.querySelector("[data-viewer-360-readout]");
        var angleBtns = viewer.querySelectorAll("[data-viewer-360-angle]");

        var frames = [];
        var rawFrames = viewer.getAttribute("data-frames");
        if (rawFrames) {
          try {
            var parsed = JSON.parse(rawFrames);
            if (Array.isArray(parsed)) frames = parsed;
          } catch (_err) {
            frames = [];
          }
        }

        var currentAngle = 0;
        var dragging = false;
        var startX = 0;
        var startAngle = 0;

        function normalizeAngle(deg) {
          var n = Math.round(deg) % 360;
          return n < 0 ? n + 360 : n;
        }

        function renderAngle(deg) {
          currentAngle = normalizeAngle(deg);
          if (slider) {
            slider.value = String(currentAngle);
          }
          if (readout) {
            readout.textContent = String(currentAngle) + "\u00B0";
          }
          if (subject) {
            if (frames.length > 0 && subject.tagName === "IMG") {
              var idx = Math.floor((currentAngle / 360) * frames.length) % frames.length;
              subject.setAttribute("src", frames[idx]);
            } else {
              subject.style.transform = "rotateY(" + currentAngle + "deg)";
            }
          }
          for (var b = 0; b < angleBtns.length; b += 1) {
            var targetDeg = Number(angleBtns[b].getAttribute("data-viewer-360-angle"));
            var isMatch = Math.abs(currentAngle - targetDeg) <= 12;
            angleBtns[b].classList.toggle("is-active", isMatch);
            angleBtns[b].setAttribute("aria-pressed", isMatch ? "true" : "false");
          }
        }

        stage.addEventListener("pointerdown", function (ev) {
          dragging = true;
          startX = ev.clientX;
          startAngle = currentAngle;
          stage.classList.add("is-dragging");
          if (stage.setPointerCapture) {
            try {
              stage.setPointerCapture(ev.pointerId);
            } catch (_e) {
              // ignore pointer capture error
            }
          }
        });

        stage.addEventListener("pointermove", function (ev) {
          if (!dragging) return;
          var deltaX = ev.clientX - startX;
          renderAngle(startAngle + deltaX * 0.7);
        });

        function stopDrag() {
          dragging = false;
          stage.classList.remove("is-dragging");
        }

        stage.addEventListener("pointerup", stopDrag);
        stage.addEventListener("pointercancel", stopDrag);

        if (slider) {
          slider.addEventListener("input", function () {
            renderAngle(Number(slider.value) || 0);
          });
        }

        for (var j = 0; j < angleBtns.length; j += 1) {
          angleBtns[j].addEventListener("click", function (ev) {
            var deg = Number(ev.currentTarget.getAttribute("data-viewer-360-angle")) || 0;
            renderAngle(deg);
          });
        }

        renderAngle(Number(viewer.getAttribute("data-initial-angle")) || 0);
      })(viewers[i]);
    }
  }

  /* ------------------------------------------------------------------------
     6. Storefront: Checkout Wilaya -> Commune, Delivery Quote & COD Submit
     ------------------------------------------------------------------------ */

  function initCheckoutFlow() {
    var form = document.querySelector("[data-checkout-form]") || document.getElementById("afaf-checkout-form");
    if (!form) return;

    var wilayaSelect = form.querySelector("[data-wilaya-select]") || form.querySelector('select[name="wilayaCode"]');
    var communeSelect = form.querySelector("[data-commune-select]") || form.querySelector('select[name="communeCode"]');
    var quoteContainer = document.querySelector("[data-delivery-quote]");
    var feeOutput = document.querySelector("[data-delivery-fee]");
    var totalOutput = document.querySelector("[data-order-total]");
    var feedback =
      form.querySelector("[data-checkout-error]") ||
      form.querySelector("[data-form-feedback]") ||
      document.querySelector("[data-checkout-feedback]");
    var locale = getLocale(form);

    function populateCommunes(wilayaCode) {
      if (!communeSelect) return;
      clearNode(communeSelect);
      var placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = msg(locale, "اختر البلدية...", "Sélectionner une commune...");
      communeSelect.appendChild(placeholder);

      if (!wilayaCode) {
        communeSelect.disabled = true;
        return;
      }

      communeSelect.disabled = true;
      var url = "/api/geo/communes?wilaya=" + encodeURIComponent(wilayaCode) + "&wilayaCode=" + encodeURIComponent(wilayaCode);
      apiFetch(url).then(function (res) {
        if (!res.ok) {
          showToast("error", formatErrorMessage(res, locale, "تعذر تحميل البلديات.", "Impossible de charger les communes."));
          return;
        }
        var communes = (res.data && (res.data.communes || res.data.items)) || [];
        for (var i = 0; i < communes.length; i += 1) {
          var c = communes[i];
          var opt = document.createElement("option");
          opt.value = c.code || c.communeCode || c.id || "";
          opt.textContent = locale === "fr"
            ? c.nameFr || c.name_fr || c.name || opt.value
            : c.nameAr || c.name_ar || c.name || opt.value;
          communeSelect.appendChild(opt);
        }
        communeSelect.disabled = false;
        if (communes.length > 0 && !communeSelect.value) {
          communeSelect.value = communes[0].code || communes[0].communeCode || communes[0].id || "";
          if (communeSelect.value) {
            loadDeliveryQuote();
          }
        }
      });
    }

    function loadDeliveryQuote() {
      if (!wilayaSelect || !communeSelect) return;
      var w = wilayaSelect.value;
      var c = communeSelect.value;
      if (!w || !c) return;

      var url =
        "/api/delivery/quotes?wilaya=" + encodeURIComponent(w) +
        "&wilayaCode=" + encodeURIComponent(w) +
        "&commune=" + encodeURIComponent(c) +
        "&communeCode=" + encodeURIComponent(c);

      apiFetch(url).then(function (res) {
        if (!res.ok || !res.data) {
          if (quoteContainer) {
            setFeedback(quoteContainer, "warning", formatErrorMessage(res, locale, "تعذر حساب تكلفة التوصيل.", "Tarif de livraison indisponible."));
          }
          return;
        }
        var quotes = res.data.quotes || res.data.options || [];
        var checkedService = form.querySelector('input[name="deliveryServiceType"]:checked');
        var serviceSelect = form.querySelector('select[name="deliveryServiceType"]');
        var desiredService = (checkedService && checkedService.value) || (serviceSelect && serviceSelect.value) || "HOME";
        var matchedQuote = quotes[0] || null;
        for (var qi = 0; qi < quotes.length; qi += 1) {
          if (quotes[qi] && quotes[qi].serviceType === desiredService) {
            matchedQuote = quotes[qi];
            break;
          }
        }
        var selectedFee =
          res.data.feeDzd != null
            ? Number(res.data.feeDzd)
            : matchedQuote
              ? matchedQuote.feeDzd != null
                ? Number(matchedQuote.feeDzd)
                : matchedQuote.priceDzd != null
                  ? Number(matchedQuote.priceDzd)
                  : Math.round(Number(matchedQuote.feeCentimes || 0) / 100)
              : 0;

        if (feeOutput) {
          feeOutput.textContent = String(selectedFee) + " DZD";
        }
        if (totalOutput) {
          var subtotal = Number(totalOutput.getAttribute("data-subtotal-dzd")) || 0;
          if (subtotal > 0) {
            totalOutput.textContent = String(subtotal + selectedFee) + " DZD";
          }
        }
        if (quoteContainer) {
          clearNode(quoteContainer);
          var summary = document.createElement("div");
          summary.className = "afa-alert afa-alert-info";
          var txt = document.createElement("span");
          txt.textContent = locale === "fr"
            ? "Frais de livraison estimés : " + selectedFee + " DZD"
            : "تكلفة التوصيل المقدرة: " + selectedFee + " دج";
          summary.appendChild(txt);
          quoteContainer.appendChild(summary);
        }
      });
    }

    if (wilayaSelect) {
      wilayaSelect.addEventListener("change", function () {
        populateCommunes(wilayaSelect.value);
      });
    }
    if (communeSelect) {
      communeSelect.addEventListener("change", loadDeliveryQuote);
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var submitBtn = form.querySelector('[type="submit"]');
      var payload = formToJson(form);
      if (!payload.idempotencyKey) {
        payload.idempotencyKey = "cod-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
      }
      if (!payload.paymentMethod) {
        payload.paymentMethod = "COD";
      }
      if (!payload.locale) {
        payload.locale = locale;
      }
      if (!payload.address && (payload.fullName || payload.phone || payload.wilayaCode)) {
        payload.address = {
          fullName: payload.fullName || "",
          phone: payload.phone || "",
          wilayaCode: payload.wilayaCode || "",
          communeCode: payload.communeCode || "",
          streetLine: payload.streetLine || payload.street || "",
        };
      }

      if (submitBtn) submitBtn.disabled = true;
      apiFetch(form.getAttribute("action") || "/api/checkout/orders", {
        method: "POST",
        headers: { "Idempotency-Key": payload.idempotencyKey },
        body: payload,
      })
        .then(function (res) {
          if (!res.ok) {
            setFeedback(feedback, "error", formatErrorMessage(res, locale, "تعذر إتمام الطلب. يرجى التحقق من البيانات.", "Impossible de valider la commande."));
            return;
          }
          if (typeof window.__afafTrack === "function") {
            var ord = (res.data && (res.data.order || res.data)) || {};
            var totalCentimes = Number(ord.grandTotalCentimes || ord.totalCentimes || 0);
            window.__afafTrack("purchase", {
              transactionId: ord.orderNumber || ord.id || "",
              value: totalCentimes > 0 ? Math.round(totalCentimes / 100) : undefined,
              currency: "DZD",
            });
          }
          setFeedback(
            feedback,
            "success",
            msg(locale, "تم تأكيد طلبك بنجاح.", "Commande confirmée avec succès.")
          );
          var nextUrl = res.data && (res.data.confirmationUrl || res.data.redirectUrl);
          if (typeof nextUrl === "string" && nextUrl.charAt(0) === "/" && nextUrl.indexOf("//") !== 0 && nextUrl.indexOf("/\\") !== 0) {
            window.location.assign(nextUrl);
          }
        })
        .finally(function () {
          if (submitBtn) submitBtn.disabled = false;
        });
    });
  }

  /* ------------------------------------------------------------------------
     7. Storefront & Staff: Auth Forms ([data-auth-form]) & Customer Logout
     ------------------------------------------------------------------------ */

  function initAuthForms() {
    var forms = document.querySelectorAll("[data-auth-form]");
    var allowedEndpoints = [
      "/api/customer/auth/login",
      "/api/customer/auth/register",
      "/api/customer/auth/password-reset/request",
      "/api/auth/login",
    ];

    for (var i = 0; i < forms.length; i += 1) {
      (function (form) {
        form.addEventListener("submit", function (ev) {
          ev.preventDefault();
          if (form.getAttribute("aria-disabled") === "true") return;
          var endpoint = form.getAttribute("data-auth-endpoint") || form.getAttribute("action") || "/api/customer/auth/login";
          if (allowedEndpoints.indexOf(endpoint) === -1 && endpoint.indexOf("/api/") !== 0) {
            return;
          }
          var feedback = form.querySelector("[data-auth-error], [data-form-feedback]");
          var submitBtn = form.querySelector('[type="submit"]');
          var payload = formToJson(form);
          var locale = getLocale(form);
          if (!payload.locale) payload.locale = locale;

          if (submitBtn) submitBtn.disabled = true;
          apiFetch(endpoint, { method: "POST", body: payload })
            .then(function (res) {
              if (!res.ok) {
                setFeedback(feedback, "error", formatErrorMessage(res, locale, "تعذر المصادقة. يرجى التحقق من البيانات.", "Échec de l'authentification."));
                return;
              }
              if (res.data && res.data.csrfToken) {
                updateCsrfMeta(res.data.csrfToken);
              }
              setFeedback(
                feedback,
                "success",
                (res.data && res.data.message) || msg(locale, "تمت العملية بنجاح.", "Opération réussie.")
              );
              var redirect = (res.data && res.data.redirectUrl) || form.getAttribute("data-redirect") || "/" + locale + "/account";
              if (typeof redirect === "string" && redirect.charAt(0) === "/" && redirect.indexOf("//") !== 0 && redirect.indexOf("/\\") !== 0) {
                window.location.assign(redirect);
              }
            })
            .finally(function () {
              if (submitBtn) submitBtn.disabled = false;
            });
        });
      })(forms[i]);
    }

    var customerLogoutBtns = document.querySelectorAll("[data-customer-logout]");
    for (var c = 0; c < customerLogoutBtns.length; c += 1) {
      customerLogoutBtns[c].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var locale = getLocale(btn);
        btn.disabled = true;
        apiFetch("/api/customer/auth/logout", { method: "POST", body: {} }).finally(function () {
          window.location.assign("/" + locale);
        });
      });
    }
  }

  /* ------------------------------------------------------------------------
     8. Admin: Client-Side Canvas Image Compressor & Multi-Image Dropzone
     ------------------------------------------------------------------------ */

  function compressImageToDataUrl(file, maxDim, quality) {
    var limit = maxDim || 1200;
    var q = typeof quality === "number" ? quality : 0.82;

    return new Promise(function (resolve, reject) {
      var objectUrl = URL.createObjectURL(file);
      var img = new Image();

      img.onload = function () {
        try {
          var width = img.naturalWidth || img.width || 1;
          var height = img.naturalHeight || img.height || 1;
          if (width > limit || height > limit) {
            if (width >= height) {
              height = Math.max(1, Math.round((height * limit) / width));
              width = limit;
            } else {
              width = Math.max(1, Math.round((width * limit) / height));
              height = limit;
            }
          }
          var canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          var ctx = canvas.getContext("2d");
          if (!ctx) {
            URL.revokeObjectURL(objectUrl);
            reject(new Error("CANVAS_UNAVAILABLE"));
            return;
          }
          ctx.fillStyle = "#FFFCF8";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          var dataUrl = canvas.toDataURL("image/jpeg", q);
          URL.revokeObjectURL(objectUrl);
          resolve(dataUrl);
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };

      img.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("IMAGE_DECODE_FAILED"));
      };

      img.src = objectUrl;
    });
  }

  function initMediaDropzones() {
    var zones = document.querySelectorAll("[data-media-dropzone]");
    for (var i = 0; i < zones.length; i += 1) {
      (function (zone) {
        var mediaKind = zone.getAttribute("data-media-kind") || "image";
        if (mediaKind === "3d_glb") return;

        var form = zone.closest("form");
        var scope = zone.parentElement || document;
        var input =
          zone.querySelector("[data-media-file-input]") ||
          zone.querySelector("[data-media-input]") ||
          zone.querySelector('input[type="file"]');
        var preview =
          zone.querySelector("[data-media-preview-list]") ||
          scope.querySelector("[data-media-preview-list]") ||
          scope.querySelector("[data-media-preview]");
        var manifestInput = scope.querySelector("[data-media-manifest]");
        var locale = getLocale(zone);

        var mediaItems = [];
        var coverIndex = 0;

        if (form) {
          form.__atelierGetMediaQueue = function () {
            return {
              items: mediaItems.slice(),
              coverIndex: coverIndex,
            };
          };
        }

        function syncManifest() {
          if (!manifestInput) return;
          var summary = {
            coverIndex: coverIndex,
            files: mediaItems.map(function (item, idx) {
              return { name: item.file.name, size: item.file.size, isCover: idx === coverIndex };
            }),
          };
          manifestInput.value = JSON.stringify(summary);
        }

        function renderPreview() {
          if (preview) {
            clearNode(preview);
            for (var idx = 0; idx < mediaItems.length; idx += 1) {
              (function (entry, index) {
                var isCover = index === coverIndex;
                var card = document.createElement("div");
                card.className = "aw-media-thumb-card" + (isCover ? " is-cover" : "");

                var img = document.createElement("img");
                img.className = "aw-media-thumb-img";
                img.setAttribute("src", entry.url);
                img.setAttribute("alt", entry.file.name);
                card.appendChild(img);

                if (isCover) {
                  var badge = document.createElement("span");
                  badge.className = "aw-media-thumb-badge";
                  badge.textContent = msg(locale, "الغلاف الرئيسي", "Couverture");
                  card.appendChild(badge);
                }

                var meta = document.createElement("div");
                meta.className = "aw-media-thumb-meta";
                var kb = Math.max(1, Math.round((entry.file.size || 0) / 1024));
                meta.textContent = entry.file.name + " (" + kb + " KB)";
                card.appendChild(meta);

                var actions = document.createElement("div");
                actions.className = "aw-media-thumb-actions";

                var coverBtn = document.createElement("button");
                coverBtn.type = "button";
                coverBtn.className = "aw-media-thumb-btn" + (isCover ? " is-active" : "");
                coverBtn.setAttribute("data-media-set-cover", String(index));
                coverBtn.setAttribute("aria-pressed", isCover ? "true" : "false");
                coverBtn.textContent = isCover
                  ? msg(locale, "الغلاف", "Principale")
                  : msg(locale, "تعيين كغلاف", "Couverture");
                coverBtn.addEventListener("click", function (ev) {
                  ev.stopPropagation();
                  coverIndex = index;
                  renderPreview();
                });

                var removeBtn = document.createElement("button");
                removeBtn.type = "button";
                removeBtn.className = "aw-media-thumb-btn aw-media-thumb-btn--danger";
                removeBtn.textContent = msg(locale, "حذف", "Retirer");
                removeBtn.addEventListener("click", function (ev) {
                  ev.stopPropagation();
                  URL.revokeObjectURL(entry.url);
                  mediaItems.splice(index, 1);
                  if (coverIndex >= mediaItems.length) coverIndex = 0;
                  renderPreview();
                });

                actions.appendChild(coverBtn);
                actions.appendChild(removeBtn);
                card.appendChild(actions);
                preview.appendChild(card);
              })(mediaItems[idx], idx);
            }
          }
          syncManifest();
        }

        function handleFiles(fileList) {
          if (!fileList || !fileList.length) return;
          for (var f = 0; f < fileList.length; f += 1) {
            var file = fileList[f];
            if (file && file.type && file.type.indexOf("image/") === 0) {
              mediaItems.push({ file: file, url: URL.createObjectURL(file) });
            }
          }
          renderPreview();
        }

        zone.addEventListener("dragover", function (ev) {
          ev.preventDefault();
          zone.classList.add("is-dragover");
        });

        zone.addEventListener("dragleave", function () {
          zone.classList.remove("is-dragover");
        });

        zone.addEventListener("drop", function (ev) {
          ev.preventDefault();
          zone.classList.remove("is-dragover");
          if (ev.dataTransfer && ev.dataTransfer.files) {
            handleFiles(ev.dataTransfer.files);
          }
        });

        if (input) {
          input.addEventListener("change", function () {
            handleFiles(input.files);
            input.value = "";
          });
        }

        renderPreview();
      })(zones[i]);
    }
  }

  /* ------------------------------------------------------------------------
     9. Admin: Login, Logout, Product Create + Direct Image Upload, & Actions
     ------------------------------------------------------------------------ */

  function ensureAdminFeedback(form) {
    var fb =
      form.querySelector("[data-form-feedback]") ||
      (form.parentElement && form.parentElement.querySelector("[data-login-feedback]"));
    if (!fb) {
      fb = document.createElement("div");
      fb.setAttribute("data-form-feedback", "");
      fb.className = "aw-form-feedback";
      fb.style.marginTop = "12px";
      form.appendChild(fb);
    }
    return fb;
  }

  function slugifyAscii(str) {
    var base = String(str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    var suffix = Math.random().toString(36).slice(2, 6);
    return (base || "product") + "-" + suffix;
  }

  function initAdminForms() {
    // A. Admin Login Form ([data-admin-login-form])
    var loginForms = document.querySelectorAll("[data-admin-login-form]");
    for (var l = 0; l < loginForms.length; l += 1) {
      (function (form) {
        form.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var endpoint = form.getAttribute("action") || "/api/auth/login";
          var feedback = ensureAdminFeedback(form);
          var submitBtn = form.querySelector('[type="submit"]');
          var payload = formToJson(form);
          var locale = getLocale(form);
          if (submitBtn) submitBtn.disabled = true;
          apiFetch(endpoint, { method: "POST", body: payload })
            .then(function (res) {
              if (!res.ok) {
                setFeedback(feedback, "error", formatErrorMessage(res, locale, "بيانات الدخول غير صحيحة.", "Identifiants invalides."));
                return;
              }
              if (res.data && res.data.csrfToken) {
                updateCsrfMeta(res.data.csrfToken);
              }
              var target = form.getAttribute("data-redirect") || "/admin/dashboard?locale=" + locale;
              window.location.assign(target);
            })
            .finally(function () {
              if (submitBtn) submitBtn.disabled = false;
            });
        });
      })(loginForms[l]);
    }

    // B. Admin Logout Buttons ([data-admin-logout])
    var logoutBtns = document.querySelectorAll("[data-admin-logout]");
    for (var b = 0; b < logoutBtns.length; b += 1) {
      (function (btn) {
        btn.addEventListener("click", function () {
          var endpoint = btn.getAttribute("data-endpoint") || "/api/auth/logout";
          var locale = getLocale(btn);
          btn.disabled = true;
          apiFetch(endpoint, { method: "POST", body: {} }).finally(function () {
            window.location.assign("/admin/login?locale=" + locale);
          });
        });
      })(logoutBtns[b]);
    }

    // C. Admin Product Create & Edit Form ([data-product-form]) + Color Picker + Optional Stock + Media Upload
    var COLOR_NAME_HEX_MAP = [
      { keys: ["أسود", "اسود", "noir", "black", "ébène", "ebene"], hex: "#1A1818" },
      { keys: ["أبيض", "ابيض", "blanc", "white", "neige"], hex: "#F8F6F2" },
      { keys: ["عاجي", "كريمي", "ivoire", "ivory", "ecru", "écru", "creme", "crème"], hex: "#F4EEE7" },
      { keys: ["عنابي", "خمري", "bordeaux", "wine", "burgundy", "grenat"], hex: "#64283E" },
      { keys: ["بيج", "رملي", "تاوب", "كشمير", "كاميل", "beige", "sable", "taupe", "camel", "nude"], hex: "#D8C3A5" },
      { keys: ["كحلي", "أزرق", "ازرق", "bleu nuit", "bleu", "navy", "marine"], hex: "#1E2A3A" },
      { keys: ["زيتوني", "أخضر", "اخضر", "كاكي", "زمردي", "olive", "vert", "kaki", "khaki", "emeraude", "émeraude"], hex: "#4A5542" },
      { keys: ["بني", "شوكولا", "قهوة", "موكا", "chocolat", "marron", "brown", "moka", "café", "cafe"], hex: "#5C4033" },
      { keys: ["رمادي", "فضي", "gris", "grey", "gray", "argent", "anthracite"], hex: "#7A7A7A" },
      { keys: ["وردي", "زهري", "موف", "بنفسجي", "rose", "pink", "mauve", "violet", "prune"], hex: "#C98CA7" },
      { keys: ["ذهبي", "شامبانيا", "or", "gold", "doré", "dore", "champagne"], hex: "#B18B56" },
      { keys: ["أحمر", "احمر", "rouge", "red", "carmin"], hex: "#8C2D3A" },
    ];

    function normalizeHexColor(hex, fallback) {
      var raw = String(hex || "").trim();
      if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
      if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
        return ("#" + raw[1] + raw[1] + raw[2] + raw[2] + raw[3] + raw[3]).toUpperCase();
      }
      return fallback || "#1A1818";
    }

    function inferColorHexFromName(nameAr, nameFr) {
      var combined = (String(nameAr || "") + " " + String(nameFr || "")).toLowerCase().trim();
      if (!combined) return null;
      for (var m = 0; m < COLOR_NAME_HEX_MAP.length; m += 1) {
        var entry = COLOR_NAME_HEX_MAP[m];
        for (var k = 0; k < entry.keys.length; k += 1) {
          if (combined.indexOf(entry.keys[k]) !== -1) {
            return entry.hex;
          }
        }
      }
      return null;
    }

    var productForms = document.querySelectorAll("[data-product-form]");
    for (var p = 0; p < productForms.length; p += 1) {
      (function (form) {
        var productIdField = form.querySelector("[data-product-id-field]") || form.querySelector('input[name="productId"]');
        var catSelect = form.querySelector("[data-category-selector]") || form.querySelector('select[name="categorySlug"]');
        var priceInput = form.querySelector('input[name="priceDzd"]');
        var statusSelect = form.querySelector('select[name="status"]');
        var nameArInput = form.querySelector('input[name="nameAr"]');
        var nameFrInput = form.querySelector('input[name="nameFr"]');
        var descArInput = form.querySelector('textarea[name="descriptionAr"]');
        var descFrInput = form.querySelector('textarea[name="descriptionFr"]');
        var colorArInput = form.querySelector('input[name="colorNameAr"]');
        var colorFrInput = form.querySelector('input[name="colorNameFr"]');
        var colorHexInput = form.querySelector("[data-color-hex-input]") || form.querySelector('input[name="colorHex"]');
        var colorHexReadout = form.querySelector("[data-color-hex-readout]");
        var colorPresetBtns = form.querySelectorAll("[data-color-preset]");
        var trackStockToggle = form.querySelector("[data-track-stock-toggle]") || form.querySelector('input[name="trackStock"]');
        var stockWrap = form.querySelector("[data-initial-stock-wrap]");
        var stockInput = form.querySelector("[data-initial-stock-input]") || form.querySelector('input[name="initialStock"]');
        var unlimitedHint = form.querySelector("[data-unlimited-stock-hint]");
        var sizesGroup = form.querySelector("[data-abaya-sizes-group]");
        var sizeGrid = form.querySelector("[data-abaya-size-grid]") || (sizesGroup && sizesGroup.querySelector(".aw-size-grid"));
        var hijabNotice = form.querySelector("[data-hijab-size-notice]");
        var editBanner = form.querySelector("[data-product-edit-banner]");
        var editLabel = form.querySelector("[data-product-edit-label]");
        var resetBtn = form.querySelector("[data-product-form-reset]");
        var submitLabel = form.querySelector("[data-product-submit-label]");
        var locale = getLocale(form);

        function syncColorUi(hexValue) {
          var normalized = normalizeHexColor(hexValue, "#1A1818");
          if (colorHexInput) {
            colorHexInput.value = normalized;
          }
          if (colorHexReadout) {
            colorHexReadout.textContent = normalized;
          }
          for (var i = 0; i < colorPresetBtns.length; i += 1) {
            var presetHex = normalizeHexColor(colorPresetBtns[i].getAttribute("data-hex"), "");
            var matched = presetHex === normalized;
            colorPresetBtns[i].classList.toggle("is-active", matched);
            colorPresetBtns[i].setAttribute("aria-pressed", matched ? "true" : "false");
          }
        }

        function syncStockUi() {
          var tracked = Boolean(trackStockToggle && trackStockToggle.checked);
          if (stockWrap) stockWrap.hidden = !tracked;
          if (unlimitedHint) unlimitedHint.hidden = tracked;
        }

        function syncCategorySizes() {
          if (!catSelect || !sizesGroup) return;
          var isHijab = catSelect.value === "hijabs";
          var boxes = sizesGroup.querySelectorAll('input[type="checkbox"]');
          for (var c = 0; c < boxes.length; c += 1) {
            boxes[c].disabled = isHijab;
            if (isHijab) boxes[c].checked = false;
          }
          if (sizeGrid) sizeGrid.hidden = isHijab;
          if (hijabNotice) hijabNotice.hidden = !isHijab;
        }

        function setCheckedAbayaSizes(sizeList) {
          if (!sizesGroup) return;
          var allowed = {};
          for (var i = 0; i < sizeList.length; i += 1) {
            allowed[String(sizeList[i])] = true;
          }
          var boxes = sizesGroup.querySelectorAll('input[type="checkbox"]');
          for (var j = 0; j < boxes.length; j += 1) {
            boxes[j].checked = Boolean(allowed[String(boxes[j].value)]);
          }
        }

        function resetToCreateMode() {
          if (productIdField) productIdField.value = "";
          if (catSelect) catSelect.value = "abayas";
          if (priceInput) priceInput.value = "";
          if (statusSelect) statusSelect.value = "PUBLISHED";
          if (nameArInput) nameArInput.value = "";
          if (nameFrInput) nameFrInput.value = "";
          if (descArInput) descArInput.value = "";
          if (descFrInput) descFrInput.value = "";
          if (colorArInput) colorArInput.value = "أسود";
          if (colorFrInput) colorFrInput.value = "Noir";
          syncColorUi("#1A1818");
          if (trackStockToggle) trackStockToggle.checked = false;
          if (stockInput) stockInput.value = "";
          syncStockUi();
          syncCategorySizes();
          setCheckedAbayaSizes(["42", "44", "46"]);
          if (editBanner) editBanner.hidden = true;
          if (resetBtn) resetBtn.hidden = true;
          if (editLabel) editLabel.textContent = "";
          if (submitLabel) {
            submitLabel.textContent = msg(locale, "حفظ المنتج", "Enregistrer le produit");
          }
          var fb = form.querySelector("[data-form-feedback]");
          if (fb) fb.hidden = true;
        }

        function populateEditMode(product) {
          if (!product || !product.id) return;
          if (productIdField) productIdField.value = String(product.id);

          var categorySlug = String(product.categorySlug || product.category_slug || "abayas").toLowerCase();
          if (catSelect) catSelect.value = categorySlug === "hijabs" ? "hijabs" : "abayas";
          syncCategorySizes();

          var centimes = Number(product.basePriceCentimes != null ? product.basePriceCentimes : product.base_price_centimes || 0);
          if (priceInput && Number.isFinite(centimes) && centimes > 0) {
            priceInput.value = String(Math.round(centimes / 100));
          }

          var st = String(product.status || "PUBLISHED").toUpperCase();
          if (statusSelect) {
            statusSelect.value = st === "DRAFT" || st === "ARCHIVED" ? st : "PUBLISHED";
          }

          var trAr = (product.translations && product.translations.ar) || {};
          var trFr = (product.translations && product.translations.fr) || {};
          if (nameArInput) nameArInput.value = trAr.name || product.nameAr || product.name_ar || "";
          if (nameFrInput) nameFrInput.value = trFr.name || product.nameFr || product.name_fr || "";
          if (descArInput) descArInput.value = trAr.description || trAr.shortDescription || product.descriptionAr || "";
          if (descFrInput) descFrInput.value = trFr.description || trFr.shortDescription || product.descriptionFr || "";

          var variants = Array.isArray(product.variants) ? product.variants : [];
          var firstVar = variants[0] || {};
          var cAr = firstVar.colorNameAr || firstVar.color_name_ar || product.colorNameAr || "أسود";
          var cFr = firstVar.colorNameFr || firstVar.color_name_fr || product.colorNameFr || "Noir";
          var cHex = firstVar.colorHex || firstVar.color_hex || product.colorHex || inferColorHexFromName(cAr, cFr) || "#1A1818";

          if (colorArInput) colorArInput.value = cAr;
          if (colorFrInput) colorFrInput.value = cFr;
          syncColorUi(cHex);

          if (categorySlug === "abayas") {
            var presentSizes = [];
            for (var v = 0; v < variants.length; v += 1) {
              var sz = variants[v].abayaSize != null ? variants[v].abayaSize : variants[v].abaya_size;
              if (sz != null && sz !== "") {
                presentSizes.push(String(sz));
              }
            }
            setCheckedAbayaSizes(presentSizes);
          }

          var rawOnHand = firstVar.onHand != null ? firstVar.onHand : firstVar.on_hand;
          var hasTrackedStock =
            product.trackStock === true ||
            (rawOnHand !== undefined && rawOnHand !== null && Number.isFinite(Number(rawOnHand)) && Number(rawOnHand) < 999);

          if (trackStockToggle) trackStockToggle.checked = hasTrackedStock;
          if (stockInput) {
            stockInput.value = hasTrackedStock && rawOnHand != null ? String(Math.max(0, Math.trunc(Number(rawOnHand)))) : "";
          }
          syncStockUi();

          var modelSel = form.querySelector("[data-model-select]");
          var modelCustomWrap = form.querySelector("[data-model-custom-wrap]");
          var modelCustomInput = form.querySelector("[data-model-custom-input]");
          if (modelSel) {
            var existingModel = String(product.modelName || product.model_name || "").trim();
            if (!existingModel && Array.isArray(product.variants)) {
              for (var mv = 0; mv < product.variants.length; mv += 1) {
                if (product.variants[mv] && product.variants[mv].attributes && product.variants[mv].attributes.modelName) {
                  existingModel = String(product.variants[mv].attributes.modelName).trim();
                  break;
                }
              }
            }
            if (!existingModel) {
              modelSel.value = "";
              if (modelCustomWrap) modelCustomWrap.hidden = true;
              if (modelCustomInput) modelCustomInput.value = "";
            } else {
              var hasOpt = false;
              for (var mo = 0; mo < modelSel.options.length; mo += 1) {
                if (modelSel.options[mo].value === existingModel) {
                  hasOpt = true;
                  break;
                }
              }
              if (hasOpt) {
                modelSel.value = existingModel;
                if (modelCustomWrap) modelCustomWrap.hidden = true;
                if (modelCustomInput) modelCustomInput.value = "";
              } else {
                modelSel.value = "__new__";
                if (modelCustomWrap) modelCustomWrap.hidden = false;
                if (modelCustomInput) modelCustomInput.value = existingModel;
              }
            }
          }

          var displayTitle = locale === "fr"
            ? (trFr.name || trAr.name || product.slug || product.id)
            : (trAr.name || trFr.name || product.slug || product.id);
          if (editLabel) editLabel.textContent = displayTitle;
          if (editBanner) editBanner.hidden = false;
          if (resetBtn) resetBtn.hidden = false;
          if (submitLabel) {
            submitLabel.textContent = msg(locale, "حفظ التعديلات", "Enregistrer les modifications");
          }

          var panel = document.getElementById("product-editor-panel") || form;
          if (panel && typeof panel.scrollIntoView === "function") {
            panel.scrollIntoView({ behavior: "smooth", block: "start" });
          }
          if (nameArInput && typeof nameArInput.focus === "function") {
            setTimeout(function () {
              nameArInput.focus();
            }, 220);
          }
        }

        // Expose edit & reset helpers on form for row buttons
        form.__atelierPopulateEdit = populateEditMode;
        form.__atelierResetCreate = resetToCreateMode;

        // Wire color preset swatches
        for (var cp = 0; cp < colorPresetBtns.length; cp += 1) {
          colorPresetBtns[cp].addEventListener("click", function (ev) {
            var btn = ev.currentTarget;
            var hex = btn.getAttribute("data-hex") || "#1A1818";
            var ar = btn.getAttribute("data-name-ar") || "";
            var fr = btn.getAttribute("data-name-fr") || "";
            if (colorArInput && ar) colorArInput.value = ar;
            if (colorFrInput && fr) colorFrInput.value = fr;
            syncColorUi(hex);
          });
        }

        if (colorHexInput) {
          colorHexInput.addEventListener("input", function () {
            syncColorUi(colorHexInput.value);
          });
          syncColorUi(colorHexInput.value);
        }

        function onColorNameInput() {
          var inferred = inferColorHexFromName(
            colorArInput ? colorArInput.value : "",
            colorFrInput ? colorFrInput.value : ""
          );
          if (inferred) {
            syncColorUi(inferred);
          }
        }

        if (colorArInput) colorArInput.addEventListener("input", onColorNameInput);
        if (colorFrInput) colorFrInput.addEventListener("input", onColorNameInput);

        if (trackStockToggle) {
          trackStockToggle.addEventListener("change", syncStockUi);
          syncStockUi();
        }

        if (catSelect) {
          catSelect.addEventListener("change", syncCategorySizes);
          syncCategorySizes();
        }

        var modelSelectEl = form.querySelector("[data-model-select]");
        var modelExistingWrapEl = form.querySelector("[data-model-existing-wrap]");
        var modelCustomWrapEl = form.querySelector("[data-model-new-wrap], [data-model-custom-wrap]");
        var modelCustomInputEl = form.querySelector("[data-model-new-input], [data-model-custom-input]");
        var modelModeEls = form.querySelectorAll("[data-model-mode-btn], input[data-model-mode]");
        var modelModeInput = form.querySelector("[data-model-mode-input]");
        var activeModelMode = "existing";

        function setModelMode(mode) {
          activeModelMode = mode === "new" ? "new" : "existing";
          var isNew = activeModelMode === "new";
          if (modelModeInput) modelModeInput.value = activeModelMode;
          for (var mi = 0; mi < modelModeEls.length; mi += 1) {
            var el = modelModeEls[mi];
            var elMode = (el.getAttribute("data-model-mode-btn") || el.getAttribute("data-model-mode") || el.value || "").toLowerCase();
            var matched = elMode === activeModelMode;
            if (el.type === "radio") {
              el.checked = matched;
            } else {
              el.classList.toggle("is-active", matched);
              el.setAttribute("aria-pressed", matched ? "true" : "false");
            }
          }
          if (modelExistingWrapEl) modelExistingWrapEl.hidden = isNew;
          if (modelCustomWrapEl) modelCustomWrapEl.hidden = !isNew;
          if (isNew && modelCustomInputEl && typeof modelCustomInputEl.focus === "function") {
            modelCustomInputEl.focus();
          }
        }

        if (modelModeEls.length > 0) {
          for (var mm = 0; mm < modelModeEls.length; mm += 1) {
            (function (el) {
              var evName = el.type === "radio" ? "change" : "click";
              el.addEventListener(evName, function () {
                var val = (el.getAttribute("data-model-mode-btn") || el.getAttribute("data-model-mode") || el.value || "existing").toLowerCase();
                setModelMode(val);
              });
            })(modelModeEls[mm]);
          }
          setModelMode("existing");
        }

        if (modelSelectEl) {
          modelSelectEl.addEventListener("change", function () {
            var isNew = modelSelectEl.value === "__new__";
            if (modelCustomWrapEl) modelCustomWrapEl.hidden = !isNew;
            if (isNew && modelCustomInputEl && typeof modelCustomInputEl.focus === "function") {
              modelCustomInputEl.focus();
            }
          });
        }

        // Multi-Color Swatch Builder ([data-color-palette-builder])
        var paletteBuilder = form.querySelector("[data-color-palette-builder]");
        var paletteList = paletteBuilder && paletteBuilder.querySelector("[data-color-chips-list]");
        var paletteJsonInput = paletteBuilder && paletteBuilder.querySelector("[data-colors-json]");
        var paletteAddBtn = paletteBuilder && paletteBuilder.querySelector("[data-color-add-btn]");
        var paletteAddHex = paletteBuilder && (paletteBuilder.querySelector("[data-color-add-hex]") || colorHexInput);
        var paletteAddAr = paletteBuilder && (paletteBuilder.querySelector("[data-color-add-ar]") || colorArInput);
        var paletteAddFr = paletteBuilder && (paletteBuilder.querySelector("[data-color-add-fr]") || colorFrInput);
        var selectedColors = [];

        function makeColorEntry(nameAr, nameFr, hex) {
          var ar = String(nameAr || "").trim() || "أسود";
          var fr = String(nameFr || "").trim() || "Noir";
          var inferred = inferColorHexFromName(ar, fr);
          var safeHex = normalizeHexColor(hex || inferred || "#1A1818", inferred || "#1A1818");
          var code = slugifyAscii(fr || ar).split("-")[0] || "noir";
          return { code: code, hex: safeHex, nameAr: ar, nameFr: fr };
        }

        function syncPaletteUi() {
          if (!paletteBuilder) return;
          if (paletteJsonInput) {
            paletteJsonInput.value = JSON.stringify(selectedColors);
          }
          if (paletteList) {
            clearNode(paletteList);
            for (var ci = 0; ci < selectedColors.length; ci += 1) {
              (function (entry, idx) {
                var chip = document.createElement("span");
                chip.className = "aw-color-chip";
                chip.setAttribute("data-color-chip", entry.code);

                var dot = document.createElement("span");
                dot.className = "aw-color-chip-dot";
                dot.style.background = entry.hex;
                chip.appendChild(dot);

                var txt = document.createElement("span");
                txt.textContent = locale === "fr" ? entry.nameFr + " (" + entry.nameAr + ")" : entry.nameAr + " (" + entry.nameFr + ")";
                chip.appendChild(txt);

                var rmBtn = document.createElement("button");
                rmBtn.type = "button";
                rmBtn.className = "aw-color-chip-remove";
                rmBtn.setAttribute("data-color-remove", String(idx));
                rmBtn.setAttribute("aria-label", msg(locale, "حذف اللون", "Retirer la couleur"));
                rmBtn.textContent = "×";
                rmBtn.addEventListener("click", function () {
                  selectedColors.splice(idx, 1);
                  syncPaletteUi();
                });
                chip.appendChild(rmBtn);
                paletteList.appendChild(chip);
              })(selectedColors[ci], ci);
            }
          }
        }

        function addOrUpdateColor(entry) {
          if (!entry) return;
          for (var i = 0; i < selectedColors.length; i += 1) {
            if (selectedColors[i].code === entry.code || selectedColors[i].hex === entry.hex) {
              selectedColors[i] = entry;
              syncPaletteUi();
              return;
            }
          }
          selectedColors.push(entry);
          syncPaletteUi();
        }

        var colorRowsContainer = paletteBuilder && paletteBuilder.querySelector("[data-color-rows]");
        var colorRowTemplate = paletteBuilder && paletteBuilder.querySelector("[data-color-row-template]");
        var colorAddRowBtn = paletteBuilder && paletteBuilder.querySelector("[data-color-add-row]");

        function readColorsFromDomRows() {
          if (!colorRowsContainer) return [];
          var rows = colorRowsContainer.querySelectorAll("[data-color-row]");
          var list = [];
          for (var r = 0; r < rows.length; r += 1) {
            var hx = rows[r].querySelector("[data-color-row-hex]");
            var ar = rows[r].querySelector("[data-color-row-ar]");
            var fr = rows[r].querySelector("[data-color-row-fr]");
            var arVal = ar ? String(ar.value || "").trim() : "";
            var frVal = fr ? String(fr.value || "").trim() : "";
            var hxVal = hx ? String(hx.value || "").trim() : "";
            if (arVal || frVal || hxVal) {
              list.push(makeColorEntry(arVal || frVal || "أسود", frVal || arVal || "Noir", hxVal || "#19181A"));
            }
          }
          return list;
        }

        function bindColorRowEvents(rowEl) {
          if (!rowEl || rowEl.getAttribute("data-bound-row") === "1") return;
          rowEl.setAttribute("data-bound-row", "1");
          var hx = rowEl.querySelector("[data-color-row-hex]");
          var lbl = rowEl.querySelector("[data-color-row-hex-label]");
          var rm = rowEl.querySelector("[data-color-row-remove]");
          if (hx && lbl) {
            hx.addEventListener("input", function () {
              lbl.textContent = String(hx.value || "#19181A").toUpperCase();
              selectedColors = readColorsFromDomRows();
            });
          }
          if (rm) {
            rm.addEventListener("click", function () {
              var allRows = colorRowsContainer ? colorRowsContainer.querySelectorAll("[data-color-row]") : [];
              if (allRows.length <= 1) return;
              rowEl.parentNode.removeChild(rowEl);
              selectedColors = readColorsFromDomRows();
            });
          }
        }

        function appendDomColorRow(hex, nameAr, nameFr) {
          if (!colorRowsContainer || !colorRowTemplate) return;
          var clone = colorRowTemplate.content ? colorRowTemplate.content.cloneNode(true) : null;
          if (!clone) return;
          var rowEl = clone.querySelector("[data-color-row]");
          if (!rowEl) return;
          var hx = rowEl.querySelector("[data-color-row-hex]");
          var lbl = rowEl.querySelector("[data-color-row-hex-label]");
          var ar = rowEl.querySelector("[data-color-row-ar]");
          var fr = rowEl.querySelector("[data-color-row-fr]");
          var safeHex = normalizeHexColor(hex || "#5A1830", "#5A1830");
          if (hx) hx.value = safeHex;
          if (lbl) lbl.textContent = safeHex.toUpperCase();
          if (ar) ar.value = nameAr || "";
          if (fr) fr.value = nameFr || "";
          colorRowsContainer.appendChild(clone);
          var addedRows = colorRowsContainer.querySelectorAll("[data-color-row]");
          bindColorRowEvents(addedRows[addedRows.length - 1]);
          selectedColors = readColorsFromDomRows();
        }

        if (colorRowsContainer) {
          var initRows = colorRowsContainer.querySelectorAll("[data-color-row]");
          for (var ir = 0; ir < initRows.length; ir += 1) bindColorRowEvents(initRows[ir]);
          if (colorAddRowBtn) {
            colorAddRowBtn.addEventListener("click", function () {
              appendDomColorRow("#5A1830", "", "");
            });
          }
          if (paletteBuilder) {
            var rowPresets = paletteBuilder.querySelectorAll("[data-color-preset]");
            for (var rp = 0; rp < rowPresets.length; rp += 1) {
              rowPresets[rp].addEventListener("click", function (ev) {
                var b = ev.currentTarget;
                var pHex = normalizeHexColor(b.getAttribute("data-hex") || "#5A1830", "#5A1830");
                var pAr = b.getAttribute("data-name-ar") || "";
                var pFr = b.getAttribute("data-name-fr") || "";
                var current = readColorsFromDomRows();
                var exists = current.some(function (c) { return c.hex.toUpperCase() === pHex.toUpperCase(); });
                if (!exists) appendDomColorRow(pHex, pAr, pFr);
              });
            }
          }
        }

        if (paletteBuilder && !colorRowsContainer) {
          if (paletteJsonInput && paletteJsonInput.value) {
            try {
              var initParsed = JSON.parse(paletteJsonInput.value);
              if (Array.isArray(initParsed)) {
                selectedColors = initParsed.map(function (c) {
                  return makeColorEntry(c.nameAr, c.nameFr, c.hex);
                });
              }
            } catch (_e) {}
          }
          if (selectedColors.length === 0) {
            selectedColors.push(
              makeColorEntry(
                colorArInput ? colorArInput.value : "أسود",
                colorFrInput ? colorFrInput.value : "Noir",
                colorHexInput ? colorHexInput.value : "#1A1818"
              )
            );
          }
          syncPaletteUi();

          var builderPresets = paletteBuilder.querySelectorAll("[data-color-preset]");
          for (var bp = 0; bp < builderPresets.length; bp += 1) {
            builderPresets[bp].addEventListener("click", function (ev) {
              var b = ev.currentTarget;
              var entry = makeColorEntry(
                b.getAttribute("data-name-ar"),
                b.getAttribute("data-name-fr"),
                b.getAttribute("data-hex")
              );
              addOrUpdateColor(entry);
            });
          }

          if (paletteAddBtn) {
            paletteAddBtn.addEventListener("click", function () {
              var ar = paletteAddAr ? paletteAddAr.value : "";
              var fr = paletteAddFr ? paletteAddFr.value : "";
              var hx = paletteAddHex ? paletteAddHex.value : "#1A1818";
              addOrUpdateColor(makeColorEntry(ar, fr, hx));
            });
          }
        }

        if (resetBtn) {
          resetBtn.addEventListener("click", function () {
            resetToCreateMode();
          });
        }

        var newTriggers = document.querySelectorAll("[data-product-new-trigger]");
        for (var nt = 0; nt < newTriggers.length; nt += 1) {
          newTriggers[nt].addEventListener("click", function () {
            if (productIdField && productIdField.value) {
              resetToCreateMode();
            }
          });
        }

        form.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var editingId = productIdField ? String(productIdField.value || "").trim() : "";
          var isEditMode = editingId.length > 0;
          var endpoint = isEditMode
            ? "/api/admin/products/" + encodeURIComponent(editingId)
            : form.getAttribute("action") || "/api/admin/products";
          var method = isEditMode ? "PATCH" : "POST";
          var feedback = ensureAdminFeedback(form);
          var submitBtn = form.querySelector('[type="submit"]');

          var categorySlug = (catSelect && catSelect.value) || "abayas";
          var priceDzd = parseInt((priceInput && priceInput.value) || "0", 10);
          var statusVal = ((statusSelect && statusSelect.value) || "PUBLISHED").toUpperCase();
          var status = statusVal === "DRAFT" || statusVal === "ARCHIVED" ? statusVal : "PUBLISHED";

          var trackStock = Boolean(trackStockToggle && trackStockToggle.checked);
          var rawStockStr = stockInput ? String(stockInput.value || "").trim() : "";
          var parsedStock = parseInt(rawStockStr, 10);
          var hasExplicitStock = trackStock && rawStockStr !== "" && Number.isFinite(parsedStock) && parsedStock >= 0;
          var initialStock = hasExplicitStock ? parsedStock : 999;

          var colorNameAr = ((colorArInput && colorArInput.value) || "").trim() || "أسود";
          var colorNameFr = ((colorFrInput && colorFrInput.value) || "").trim() || "Noir";
          var inferredHex = inferColorHexFromName(colorNameAr, colorNameFr);
          var colorHex = normalizeHexColor(
            (colorHexInput && colorHexInput.value) || inferredHex || "#1A1818",
            inferredHex || "#1A1818"
          );

          var nameAr = ((nameArInput && nameArInput.value) || "").trim();
          var nameFr = ((nameFrInput && nameFrInput.value) || "").trim();
          var descriptionAr = ((descArInput && descArInput.value) || "").trim();
          var descriptionFr = ((descFrInput && descFrInput.value) || "").trim();

          if (!nameAr || !nameFr || !Number.isFinite(priceDzd) || priceDzd <= 0) {
            setFeedback(
              feedback,
              "error",
              msg(
                locale,
                "يرجى ملء الاسم بالعربية والفرنسية وسعر صحيح بالدينار الجزائري.",
                "Veuillez remplir le nom (AR/FR) et un prix valide en DZD."
              )
            );
            return;
          }

          var basePriceCentimes = Math.round(priceDzd * 100);
          var slug = slugifyAscii(nameFr);
          var colorCode = slugifyAscii(colorNameFr).split("-")[0] || "noir";
          var colorsList =
            paletteBuilder && selectedColors.length > 0
              ? selectedColors.slice()
              : [{ code: colorCode, hex: colorHex, nameAr: colorNameAr, nameFr: colorNameFr }];
          var primaryColor = colorsList[0];
          colorCode = primaryColor.code;
          colorHex = primaryColor.hex;
          colorNameAr = primaryColor.nameAr;
          colorNameFr = primaryColor.nameFr;

          var uniqueTag = Math.random().toString(36).slice(2, 6).toUpperCase();
          var nameTag = slug.replace(/-[a-z0-9]{4}$/, "").slice(0, 10).toUpperCase().replace(/[^A-Z0-9-]/g, "").replace(/-+$/, "") || "ITEM";
          var variants = [];
          var selectedSizes = [];

          if (categorySlug === "abayas") {
            var checked = form.querySelectorAll('[data-abaya-sizes-group] input[type="checkbox"]:checked');
            for (var s = 0; s < checked.length; s += 1) {
              var n = parseInt(checked[s].value, 10);
              if (Number.isInteger(n) && n >= 40 && n <= 52 && n % 2 === 0) {
                selectedSizes.push(n);
              }
            }
            if (selectedSizes.length === 0) {
              setFeedback(
                feedback,
                "error",
                msg(
                  locale,
                  "يرجى تحديد مقاس واحد على الأقل للعباية (40 إلى 52).",
                  "Veuillez sélectionner au moins une taille d'Abaya (40 à 52)."
                )
              );
              return;
            }
            for (var ci = 0; ci < colorsList.length; ci += 1) {
              var col = colorsList[ci];
              var cTag = String(col.code || "CLR").slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, "") || "CLR";
              var cPrefix = "AFAF-ABY-" + nameTag + "-" + cTag + "-" + uniqueTag;
              for (var j = 0; j < selectedSizes.length; j += 1) {
                variants.push({
                  sku: cPrefix + "-" + selectedSizes[j],
                  colorCode: col.code,
                  colorHex: col.hex,
                  colorNameAr: col.nameAr,
                  colorNameFr: col.nameFr,
                  abayaSize: selectedSizes[j],
                  attributes: { colorHex: col.hex },
                  onHand: initialStock,
                  reserved: 0,
                  isActive: true,
                });
              }
            }
          } else {
            for (var hi = 0; hi < colorsList.length; hi += 1) {
              var hCol = colorsList[hi];
              var hTag = String(hCol.code || "CLR").slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, "") || "CLR";
              variants.push({
                sku: "AFAF-HIJ-" + nameTag + "-" + hTag + "-" + uniqueTag + "-UNI",
                colorCode: hCol.code,
                colorHex: hCol.hex,
                colorNameAr: hCol.nameAr,
                colorNameFr: hCol.nameFr,
                abayaSize: null,
                attributes: { fabricAr: "شيفون", fabricFr: "Mousseline", colorHex: hCol.hex },
                onHand: initialStock,
                reserved: 0,
                isActive: true,
              });
            }
          }

          var resolvedModelName = "";
          if (modelModeEls.length > 0 && activeModelMode === "new") {
            resolvedModelName = modelCustomInputEl ? String(modelCustomInputEl.value || "").trim() : "";
          } else if (modelSelectEl) {
            if (modelSelectEl.value === "__new__") {
              resolvedModelName = modelCustomInputEl ? String(modelCustomInputEl.value || "").trim() : "";
            } else {
              resolvedModelName = String(modelSelectEl.value || "").trim();
            }
          } else if (modelCustomInputEl) {
            resolvedModelName = String(modelCustomInputEl.value || "").trim();
          }

          if (resolvedModelName) {
            for (var vi = 0; vi < variants.length; vi += 1) {
              variants[vi].attributes = Object.assign({}, variants[vi].attributes || {}, { modelName: resolvedModelName });
            }
          }

          var sizeStrings = selectedSizes.map(function (sz) { return String(sz); });
          var payload = {
            categorySlug: categorySlug,
            modelName: resolvedModelName,
            status: status,
            trackStock: hasExplicitStock,
            initialStock: initialStock,
            colorHex: colorHex,
            colorNameAr: colorNameAr,
            colorNameFr: colorNameFr,
            colors: colorsList,
            sizes: sizeStrings,
            basePriceCentimes: basePriceCentimes,
            translations: {
              ar: { name: nameAr, shortDescription: descriptionAr.slice(0, 160), description: descriptionAr },
              fr: { name: nameFr, shortDescription: descriptionFr.slice(0, 160), description: descriptionFr },
            },
            variants: variants,
          };
          if (!isEditMode) {
            payload.slug = slug;
          }

          var mediaQueue = typeof form.__atelierGetMediaQueue === "function" ? form.__atelierGetMediaQueue() : { items: [], coverIndex: 0 };
          var queuedImages = mediaQueue.items || [];
          var coverIdx = mediaQueue.coverIndex || 0;
          var primaryToggle = form.querySelector("[data-primary-cover-toggle]");
          var allowCover = primaryToggle ? Boolean(primaryToggle.checked) : true;

          if (submitBtn) submitBtn.disabled = true;
          setFeedback(
            feedback,
            "info",
            isEditMode
              ? msg(locale, "جاري تحديث بيانات المنتج...", "Mise à jour du produit en cours...")
              : msg(locale, "جاري حفظ بيانات المنتج...", "Enregistrement du produit en cours...")
          );

          apiFetch(endpoint, { method: method, body: payload })
            .then(function (res) {
              if (!res.ok) {
                setFeedback(
                  feedback,
                  "error",
                  formatErrorMessage(
                    res,
                    locale,
                    isEditMode ? "تعذر تحديث المنتج." : "تعذر إنشاء المنتج.",
                    isEditMode ? "Échec de la mise à jour du produit." : "Échec de la création du produit."
                  )
                );
                return;
              }
              var targetId = isEditMode
                ? editingId
                : (res.data && (res.data.id || (res.data.product && res.data.product.id))) || "";

              if (!targetId || queuedImages.length === 0) {
                setFeedback(
                  feedback,
                  "success",
                  isEditMode
                    ? msg(locale, "تم تحديث المنتج بنجاح.", "Produit mis à jour avec succès.")
                    : msg(locale, "تم حفظ المنتج ونشره في المتجر بنجاح.", "Produit enregistré et publié avec succès.")
                );
                setTimeout(function () {
                  window.location.reload();
                }, 700);
                return;
              }

              // Sequentially compress & upload each queued image
              var uploadChain = Promise.resolve();
              var failedUploads = 0;

              queuedImages.forEach(function (entry, idx) {
                uploadChain = uploadChain.then(function () {
                  setFeedback(
                    feedback,
                    "info",
                    msg(
                      locale,
                      "جاري رفع الصور (" + (idx + 1) + " / " + queuedImages.length + ")...",
                      "Envoi des images (" + (idx + 1) + " / " + queuedImages.length + ")..."
                    )
                  );
                  return compressImageToDataUrl(entry.file, 1200, 0.82)
                    .then(function (imageDataUrl) {
                      var isPrimaryCover = allowCover && idx === coverIdx;
                      return apiFetch("/api/admin/products/" + encodeURIComponent(targetId) + "/media", {
                        method: "POST",
                        body: {
                          mediaType: "IMAGE",
                          imageDataUrl: imageDataUrl,
                          isPrimary: isPrimaryCover,
                          isPrimaryCover: isPrimaryCover,
                          altAr: nameAr,
                          altFr: nameFr,
                          sortOrder: idx,
                        },
                      });
                    })
                    .then(function (mediaRes) {
                      if (!mediaRes || !mediaRes.ok) {
                        failedUploads += 1;
                      }
                    })
                    .catch(function () {
                      failedUploads += 1;
                    });
                });
              });

              return uploadChain.then(function () {
                if (failedUploads > 0) {
                  setFeedback(
                    feedback,
                    "warning",
                    msg(
                      locale,
                      "تم حفظ المنتج، لكن تعذر رفع " + failedUploads + " صورة. يمكنك إعادة المحاولة لاحقاً.",
                      "Produit enregistré, mais " + failedUploads + " image(s) n'ont pas pu être envoyées."
                    )
                  );
                  setTimeout(function () {
                    window.location.reload();
                  }, 1600);
                } else {
                  setFeedback(
                    feedback,
                    "success",
                    isEditMode
                      ? msg(locale, "تم تحديث المنتج ورفع الصور الجديدة بنجاح.", "Produit mis à jour et nouvelles images envoyées.")
                      : msg(locale, "تم حفظ المنتج ورفع جميع الصور بنجاح.", "Produit et images enregistrés avec succès.")
                  );
                  setTimeout(function () {
                    window.location.reload();
                  }, 700);
                }
              });
            })
            .finally(function () {
              if (submitBtn) submitBtn.disabled = false;
            });
        });
      })(productForms[p]);
    }

    // D. All Other Admin Async Forms (Inventory, CMS Draft, Staff Roles/Create, Settings)
    var forms = document.querySelectorAll(
      "[data-admin-form], [data-inventory-adjust-form], [data-cms-draft-form], [data-staff-roles-form], [data-staff-create-form], [data-setting-form]"
    );
    for (var i = 0; i < forms.length; i += 1) {
      (function (form) {
        form.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var endpoint = form.getAttribute("data-endpoint") || form.getAttribute("action");
          if (!endpoint) return;
          var defaultMethod = form.hasAttribute("data-setting-form")
            ? "PUT"
            : form.hasAttribute("data-staff-roles-form")
              ? "PATCH"
              : "POST";
          var method = (form.getAttribute("data-method") || form.getAttribute("method") || defaultMethod).toUpperCase();
          var feedback = ensureAdminFeedback(form);
          var submitBtn = form.querySelector('[type="submit"]');
          var payload = formToJson(form);
          var locale = getLocale(form);

          // Settings form parses JSON string into { value: ... }
          if (form.hasAttribute("data-setting-form")) {
            var rawJson = typeof payload.valueJson === "string" ? payload.valueJson.trim() : "{}";
            try {
              payload = { value: JSON.parse(rawJson) };
            } catch (_err) {
              setFeedback(
                feedback,
                "error",
                msg(locale, "صيغة JSON غير صالحة. يرجى التحقق من الأقواس والفواصل.", "JSON invalide. Vérifiez la syntaxe.")
              );
              return;
            }
          }

          // Inventory adjust converts delta to integer
          if (form.hasAttribute("data-inventory-adjust-form") && payload.delta !== undefined) {
            payload.delta = parseInt(payload.delta, 10);
          }

          if (submitBtn) submitBtn.disabled = true;
          apiFetch(endpoint, { method: method, body: payload })
            .then(function (res) {
              if (!res.ok) {
                setFeedback(feedback, "error", formatErrorMessage(res, locale, "تعذر حفظ التغييرات.", "Échec de l'enregistrement."));
                return;
              }
              setFeedback(
                feedback,
                "success",
                (res.data && res.data.message) || msg(locale, "تم حفظ التغييرات بنجاح.", "Modifications enregistrées.")
              );
              if (form.getAttribute("data-reload") !== "false") {
                setTimeout(function () {
                  window.location.reload();
                }, 600);
              }
            })
            .finally(function () {
              if (submitBtn) submitBtn.disabled = false;
            });
        });
      })(forms[i]);
    }
  }

  function initAdminActionsAndFilters() {
    var locale = getLocale();

    // 1. Orders Confirm / Cancel Buttons
    var orderBtns = document.querySelectorAll("[data-order-action]");
    for (var i = 0; i < orderBtns.length; i += 1) {
      orderBtns[i].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var action = btn.getAttribute("data-order-action");
        var endpoint = btn.getAttribute("data-endpoint");
        if (!endpoint) return;

        var body = {};
        if (action === "confirm") {
          body = { channel: "PHONE", notes: "Confirmed via admin panel" };
        } else if (action === "cancel") {
          var reason = window.prompt(
            msg(locale, "أدخل سبب إلغاء الطلب:", "Motif d'annulation de la commande :"),
            msg(locale, "إلغاء بطلب من العميل", "Annulé à la demande du client")
          );
          if (reason === null) return;
          body = { reason: reason.trim() || "ADMIN_CANCELLED" };
        }

        btn.disabled = true;
        apiFetch(endpoint, { method: "POST", body: body })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر تنفيذ الإجراء على الطلب.", "Action sur la commande échouée."));
              return;
            }
            showToast(
              "success",
              action === "confirm"
                ? msg(locale, "تم تأكيد طلب COD بنجاح.", "Commande COD confirmée.")
                : msg(locale, "تم إلغاء الطلب بنجاح.", "Commande annulée.")
            );
            setTimeout(function () {
              window.location.reload();
            }, 600);
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    // 2. Orders Table Live Search & Status Filter
    var filterWraps = document.querySelectorAll("[data-table-filters]");
    for (var f = 0; f < filterWraps.length; f += 1) {
      (function (wrap) {
        var card = wrap.closest(".aw-card") || document;
        var table = card.querySelector("[data-filterable-table]");
        var searchInput = wrap.querySelector("[data-filter-search]");
        var statusSelect = wrap.querySelector("[data-filter-status]");
        if (!table) return;

        function applyFilters() {
          var q = searchInput ? searchInput.value.trim().toLowerCase() : "";
          var st = statusSelect ? statusSelect.value.trim().toUpperCase() : "";
          var rows = table.querySelectorAll("tbody tr[data-order-row]");
          for (var r = 0; r < rows.length; r += 1) {
            var row = rows[r];
            var rowStatus = (row.getAttribute("data-status") || "").toUpperCase();
            var text = (row.textContent || "").toLowerCase();
            var matchQ = !q || text.indexOf(q) !== -1;
            var matchS = !st || rowStatus === st;
            row.hidden = !(matchQ && matchS);
          }
        }

        if (searchInput) searchInput.addEventListener("input", applyFilters);
        if (statusSelect) statusSelect.addEventListener("change", applyFilters);
      })(filterWraps[f]);
    }

    // 3. Review Moderation Buttons (APPROVED / REJECTED / HIDDEN)
    var revBtns = document.querySelectorAll("[data-review-moderate]");
    for (var rv = 0; rv < revBtns.length; rv += 1) {
      revBtns[rv].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var status = btn.getAttribute("data-review-moderate");
        var endpoint = btn.getAttribute("data-endpoint");
        if (!endpoint || !status) return;
        btn.disabled = true;
        apiFetch(endpoint, { method: "POST", body: { status: status } })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر تحديث حالة التقييم.", "Échec de modération de l'avis."));
              return;
            }
            showToast("success", msg(locale, "تم تحديث حالة التقييم.", "Statut de l'avis mis à jour."));
            setTimeout(function () {
              window.location.reload();
            }, 500);
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    // 4. Shipment Tracking & COD Collection Buttons
    var shipEventBtns = document.querySelectorAll("[data-shipment-event]");
    for (var se = 0; se < shipEventBtns.length; se += 1) {
      shipEventBtns[se].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var endpoint = btn.getAttribute("data-endpoint");
        if (!endpoint) return;
        var status = window.prompt(
          msg(locale, "أدخل حالة الشحنة الجديدة (مثل IN_TRANSIT أو OUT_FOR_DELIVERY أو DELIVERED):", "Nouveau statut colis (ex: IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED) :"),
          "IN_TRANSIT"
        );
        if (!status) return;
        var reason = window.prompt(msg(locale, "ملاحظة التحديث:", "Note de suivi :"), "Manual update");
        if (reason === null) return;
        btn.disabled = true;
        apiFetch(endpoint, { method: "POST", body: { status: status.trim().toUpperCase(), reason: reason.trim() || "Manual update" } })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر تحديث الشحنة.", "Échec de mise à jour du colis."));
              return;
            }
            showToast("success", msg(locale, "تم تحديث حالة الشحنة.", "Suivi mis à jour."));
            setTimeout(function () {
              window.location.reload();
            }, 600);
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    var shipCodBtns = document.querySelectorAll("[data-shipment-cod]");
    for (var sc = 0; sc < shipCodBtns.length; sc += 1) {
      shipCodBtns[sc].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var endpoint = btn.getAttribute("data-endpoint");
        if (!endpoint) return;
        var codStatus = window.prompt(
          msg(locale, "حالة تحصيل COD (COLLECTED_BY_COURIER أو REMITTED_TO_MERCHANT):", "Statut collecte COD (COLLECTED_BY_COURIER ou REMITTED_TO_MERCHANT) :"),
          "COLLECTED_BY_COURIER"
        );
        if (!codStatus) return;
        btn.disabled = true;
        apiFetch(endpoint, { method: "POST", body: { codCollectionStatus: codStatus.trim().toUpperCase(), reason: "Admin COD update" } })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر تحديث تحصيل COD.", "Échec de mise à jour COD."));
              return;
            }
            showToast("success", msg(locale, "تم تحديث تحصيل COD.", "Collecte COD mise à jour."));
            setTimeout(function () {
              window.location.reload();
            }, 600);
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    // 5. Payment Verify & Reconcile Buttons
    var payBtns = document.querySelectorAll("[data-payment-verify], [data-payment-reconcile]");
    for (var py = 0; py < payBtns.length; py += 1) {
      payBtns[py].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var endpoint = btn.getAttribute("data-endpoint");
        if (!endpoint) return;
        btn.disabled = true;
        apiFetch(endpoint, { method: "POST", body: {} })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر تنفيذ العملية المالية.", "Opération de paiement échouée."));
              return;
            }
            showToast("success", msg(locale, "تم التحقق والتسوية بنجاح.", "Vérification / rapprochement effectué."));
            setTimeout(function () {
              window.location.reload();
            }, 600);
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    // 6. CMS Publish & Restore Buttons
    var cmsPubBtns = document.querySelectorAll("[data-cms-publish]");
    for (var cp = 0; cp < cmsPubBtns.length; cp += 1) {
      cmsPubBtns[cp].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var endpoint = btn.getAttribute("data-endpoint");
        var requiresLegal = btn.getAttribute("data-requires-legal") === "true";
        if (!endpoint) return;
        var legalApproved = false;
        if (requiresLegal) {
          legalApproved = window.confirm(
            msg(locale, "هل تؤكد توفر الموافقة القانونية لنشر هذه الصفحة؟", "Confirmez-vous la validation juridique pour publier cette page ?")
          );
          if (!legalApproved) return;
        }
        btn.disabled = true;
        apiFetch(endpoint, { method: "POST", body: { legalApproved: legalApproved } })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر نشر الصفحة.", "Échec de publication CMS."));
              return;
            }
            showToast("success", msg(locale, "تم نشر الصفحة بنجاح.", "Page publiée avec succès."));
            setTimeout(function () {
              window.location.reload();
            }, 600);
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    var cmsResBtns = document.querySelectorAll("[data-cms-restore]");
    for (var cr = 0; cr < cmsResBtns.length; cr += 1) {
      cmsResBtns[cr].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var endpoint = btn.getAttribute("data-endpoint");
        var version = parseInt(btn.getAttribute("data-version") || "1", 10);
        if (!endpoint) return;
        btn.disabled = true;
        apiFetch(endpoint, { method: "POST", body: { version: version } })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر استعادة النسخة.", "Échec de restauration."));
              return;
            }
            showToast("success", msg(locale, "تمت استعادة النسخة بنجاح.", "Version restaurée."));
            setTimeout(function () {
              window.location.reload();
            }, 600);
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    // 7. Staff Active Toggle Buttons
    var staffToggleBtns = document.querySelectorAll("[data-staff-toggle-active]");
    for (var st = 0; st < staffToggleBtns.length; st += 1) {
      staffToggleBtns[st].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var endpoint = btn.getAttribute("data-endpoint");
        var nextActive = btn.getAttribute("data-next-active") === "true";
        if (!endpoint) return;
        btn.disabled = true;
        apiFetch(endpoint, { method: "PATCH", body: { isActive: nextActive } })
          .then(function (res) {
            if (!res.ok) {
              showToast("error", formatErrorMessage(res, locale, "تعذر تغيير حالة الحساب.", "Impossible de modifier le statut du compte."));
              return;
            }
            showToast("success", msg(locale, "تم تحديث حالة عضو الفريق.", "Statut du membre mis à jour."));
            setTimeout(function () {
              window.location.reload();
            }, 600);
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    // 8. Product Edit & Archive Row Actions
    var prodEditBtns = document.querySelectorAll("[data-edit-product], [data-open-product-editor]");
    for (var pe = 0; pe < prodEditBtns.length; pe += 1) {
      prodEditBtns[pe].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var productId = btn.getAttribute("data-edit-product") || btn.getAttribute("data-open-product-editor") || "";
        var form = document.querySelector("[data-product-form]");
        if (!productId || !form || typeof form.__atelierPopulateEdit !== "function") {
          var panel = document.getElementById("product-editor-panel");
          if (panel && typeof panel.scrollIntoView === "function") {
            panel.scrollIntoView({ behavior: "smooth", block: "start" });
          }
          return;
        }

        btn.disabled = true;
        apiFetch("/api/admin/products/" + encodeURIComponent(productId))
          .then(function (res) {
            if (res.ok && res.data && (res.data.product || res.data.id)) {
              return res.data.product || res.data;
            }
            // Graceful fallback to full catalog list if single-product GET is unavailable
            return apiFetch("/api/admin/products").then(function (listRes) {
              if (!listRes.ok || !listRes.data) return null;
              var list = listRes.data.products || listRes.data.items || [];
              for (var k = 0; k < list.length; k += 1) {
                if (String(list[k].id) === String(productId)) {
                  return list[k];
                }
              }
              return null;
            });
          })
          .then(function (product) {
            if (!product) {
              showToast(
                "error",
                msg(locale, "تعذر تحميل بيانات المنتج للتعديل.", "Impossible de charger le produit à modifier.")
              );
              return;
            }
            form.__atelierPopulateEdit(product);
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    var prodArchiveBtns = document.querySelectorAll("[data-archive-product]");
    for (var pa = 0; pa < prodArchiveBtns.length; pa += 1) {
      prodArchiveBtns[pa].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var productId = btn.getAttribute("data-archive-product") || "";
        if (!productId) return;
        var confirmed = window.confirm(
          msg(
            locale,
            "هل أنت متأكد من أرشفة هذا المنتج؟ سيتم إخفاؤه من المتجر مع الحفاظ على سجل الطلبات.",
            "Voulez-vous vraiment archiver ce produit ? Il sera masqué de la boutique tout en préservant l'historique des commandes."
          )
        );
        if (!confirmed) return;

        btn.disabled = true;
        apiFetch("/api/admin/products/" + encodeURIComponent(productId), {
          method: "DELETE",
        })
          .then(function (res) {
            if (!res.ok) {
              showToast(
                "error",
                formatErrorMessage(res, locale, "تعذر أرشفة المنتج.", "Impossible d'archiver le produit.")
              );
              return;
            }
            showToast(
              "success",
              msg(locale, "تمت أرشفة المنتج بنجاح.", "Produit archivé avec succès.")
            );
            setTimeout(function () {
              window.location.reload();
            }, 600);
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }
  }

  /* ------------------------------------------------------------------------
     10. Admin: Slide-Over Drawer ([data-drawer-open], [data-drawer-close])
     ------------------------------------------------------------------------ */

  function initDrawers() {
    var activeDrawer = null;
    var lastTrigger = null;

    function closeActiveDrawer() {
      if (!activeDrawer) return;
      activeDrawer.classList.remove("is-open");
      activeDrawer.setAttribute("aria-hidden", "true");
      var backdrop = document.querySelector('[data-drawer-backdrop="' + activeDrawer.id + '"]') || document.querySelector("[data-drawer-backdrop]");
      if (backdrop) backdrop.classList.remove("is-open");
      if (lastTrigger && typeof lastTrigger.focus === "function") {
        lastTrigger.focus();
      }
      activeDrawer = null;
      lastTrigger = null;
    }

    function openDrawer(drawer, trigger) {
      if (!drawer) return;
      if (activeDrawer && activeDrawer !== drawer) {
        closeActiveDrawer();
      }
      activeDrawer = drawer;
      lastTrigger = trigger || null;
      drawer.classList.add("is-open");
      drawer.setAttribute("aria-hidden", "false");
      var backdrop = document.querySelector('[data-drawer-backdrop="' + drawer.id + '"]') || document.querySelector("[data-drawer-backdrop]");
      if (backdrop) backdrop.classList.add("is-open");

      var focusTarget = drawer.querySelector("[data-drawer-close], button, input, a");
      if (focusTarget && typeof focusTarget.focus === "function") {
        focusTarget.focus();
      }
    }

    document.addEventListener("click", function (ev) {
      var opener = ev.target.closest("[data-drawer-open]");
      if (opener) {
        ev.preventDefault();
        var targetId = opener.getAttribute("data-drawer-open");
        var drawer = targetId ? document.getElementById(targetId) : document.querySelector("[data-drawer]");
        openDrawer(drawer, opener);
        return;
      }

      var closer = ev.target.closest("[data-drawer-close]");
      if (closer) {
        ev.preventDefault();
        closeActiveDrawer();
        return;
      }

      if (ev.target.matches("[data-drawer-backdrop]")) {
        closeActiveDrawer();
      }
    });

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && activeDrawer) {
        closeActiveDrawer();
      }
    });
  }

  /* ------------------------------------------------------------------------
     11. Storefront: Sticky Mobile PDP CTA Bar (.pdp-sticky-bar)
     ------------------------------------------------------------------------ */

  function initStickyPdpBar() {
    var stickyBar = document.querySelector(".pdp-sticky-bar, [data-pdp-sticky-bar]");
    if (!stickyBar || stickyBar.getAttribute("data-sticky-bound") === "true") return;

    var primaryCta = document.querySelector("[data-pdp-primary-cta]");
    if (!primaryCta) {
      var allCartBtns = document.querySelectorAll("[data-add-to-cart]");
      for (var i = 0; i < allCartBtns.length; i += 1) {
        if (!stickyBar.contains(allCartBtns[i])) {
          primaryCta = allCartBtns[i];
          break;
        }
      }
    }
    if (!primaryCta) return;

    stickyBar.setAttribute("data-sticky-bound", "true");
    stickyBar.setAttribute("aria-hidden", "true");

    function setStickyVisible(visible) {
      stickyBar.classList.toggle("is-visible", Boolean(visible));
      stickyBar.setAttribute("aria-hidden", visible ? "false" : "true");
    }

    if (typeof window.IntersectionObserver === "function") {
      var observer = new window.IntersectionObserver(
        function (entries) {
          for (var j = 0; j < entries.length; j += 1) {
            var entry = entries[j];
            if (entry.target === primaryCta) {
              var scrolledPast = !entry.isIntersecting && entry.boundingClientRect.top < 0;
              setStickyVisible(scrolledPast);
            }
          }
        },
        { threshold: 0 }
      );
      observer.observe(primaryCta);
    } else {
      var onScroll = function () {
        var rect = primaryCta.getBoundingClientRect();
        setStickyVisible(rect.bottom < 0);
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
  }

  /* ------------------------------------------------------------------------
     12. Interactive 3D & Scroll-Reactive Motion Engine + Size Guide Modal
     ------------------------------------------------------------------------ */

  function initInteractiveMotion() {
    var prefersReducedMotion = Boolean(
      typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );

    // A. Scroll-Triggered Staggered Reveals ([data-reveal])
    var revealEls = document.querySelectorAll("[data-reveal]");
    if (revealEls.length > 0) {
      if (prefersReducedMotion || typeof window.IntersectionObserver !== "function") {
        for (var r = 0; r < revealEls.length; r += 1) {
          revealEls[r].classList.add("is-revealed");
        }
      } else {
        var revealObserver = new window.IntersectionObserver(
          function (entries) {
            var batchIdx = 0;
            for (var e = 0; e < entries.length; e += 1) {
              var entry = entries[e];
              if (!entry.isIntersecting) continue;
              var el = entry.target;
              var explicitDelay = parseInt(el.getAttribute("data-reveal-delay") || "", 10);
              var delayMs = Number.isFinite(explicitDelay) && explicitDelay >= 0
                ? Math.min(400, explicitDelay)
                : Math.min(240, batchIdx * 55);
              batchIdx += 1;
              if (delayMs > 0) {
                el.style.transitionDelay = delayMs + "ms";
              }
              el.classList.add("is-revealed");
              revealObserver.unobserve(el);
            }
          },
          { threshold: 0.08, rootMargin: "0px 0px -24px 0px" }
        );

        for (var ri = 0; ri < revealEls.length; ri += 1) {
          revealObserver.observe(revealEls[ri]);
        }

        // Safety fallback so no [data-reveal] element can ever remain hidden
        setTimeout(function () {
          for (var s = 0; s < revealEls.length; s += 1) {
            if (!revealEls[s].classList.contains("is-revealed")) {
              var rect = revealEls[s].getBoundingClientRect();
              if (rect.top < window.innerHeight + 120) {
                revealEls[s].classList.add("is-revealed");
              }
            }
          }
        }, 1200);

        setTimeout(function () {
          for (var f = 0; f < revealEls.length; f += 1) {
            revealEls[f].classList.add("is-revealed");
          }
        }, 3200);
      }
    }

    // B. 3D Perspective Tilt + Specular Sheen ([data-tilt-3d])
    if (!prefersReducedMotion) {
      var tiltEls = document.querySelectorAll("[data-tilt-3d]");
      for (var t = 0; t < tiltEls.length; t += 1) {
        (function (el) {
          if (el.getAttribute("data-tilt-bound") === "true") return;
          el.setAttribute("data-tilt-bound", "true");

          var maxTilt = parseFloat(el.getAttribute("data-tilt-max") || "8");
          if (!Number.isFinite(maxTilt) || maxTilt <= 0) maxTilt = 8;

          var rafId = 0;
          var latestX = 0;
          var latestY = 0;

          function applyTilt() {
            rafId = 0;
            var rect = el.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            var px = Math.max(0, Math.min(1, (latestX - rect.left) / rect.width));
            var py = Math.max(0, Math.min(1, (latestY - rect.top) / rect.height));
            var rotY = (px - 0.5) * 2 * maxTilt;
            var rotX = (0.5 - py) * 2 * maxTilt;
            el.style.transform =
              "perspective(1000px) rotateX(" + rotX.toFixed(2) + "deg) rotateY(" + rotY.toFixed(2) + "deg) translateZ(0)";
            el.style.setProperty("--mx", (px * 100).toFixed(1) + "%");
            el.style.setProperty("--my", (py * 100).toFixed(1) + "%");
          }

          function resetTilt() {
            if (rafId) {
              window.cancelAnimationFrame(rafId);
              rafId = 0;
            }
            el.classList.remove("is-tilting");
            el.style.transform = "perspective(1000px) rotateX(0deg) rotateY(0deg) translateZ(0)";
          }

          el.addEventListener(
            "pointermove",
            function (ev) {
              latestX = ev.clientX;
              latestY = ev.clientY;
              el.classList.add("is-tilting");
              if (!rafId) {
                rafId = window.requestAnimationFrame(applyTilt);
              }
            },
            { passive: true }
          );

          el.addEventListener("pointerleave", resetTilt, { passive: true });
          el.addEventListener("pointercancel", resetTilt, { passive: true });
        })(tiltEls[t]);
      }
    }

    // C. Scroll-Driven Parallax ([data-parallax]) & Scroll Progress Bar (.scroll-progress-bar)
    var parallaxEls = prefersReducedMotion ? [] : document.querySelectorAll("[data-parallax]");
    var progressBar = document.querySelector(".scroll-progress-bar");

    if (parallaxEls.length > 0 || progressBar) {
      var scrollRaf = 0;

      function updateScrollMotion() {
        scrollRaf = 0;
        var winH = window.innerHeight || 1;

        if (progressBar) {
          var maxScroll = Math.max(1, document.documentElement.scrollHeight - winH);
          var scrollTop = window.scrollY || window.pageYOffset || 0;
          var ratio = Math.max(0, Math.min(1, scrollTop / maxScroll));
          progressBar.style.transform = "scaleX(" + ratio.toFixed(4) + ")";
        }

        for (var i = 0; i < parallaxEls.length; i += 1) {
          var node = parallaxEls[i];
          var rect = node.getBoundingClientRect();
          if (rect.bottom < -220 || rect.top > winH + 220) continue;
          var speed = parseFloat(node.getAttribute("data-parallax") || "0.12");
          if (!Number.isFinite(speed)) speed = 0.12;
          speed = Math.max(-0.4, Math.min(0.4, speed));
          var centerDelta = rect.top + rect.height * 0.5 - winH * 0.5;
          var offset = Math.max(-48, Math.min(48, centerDelta * speed));
          node.style.transform = "translate3d(0, " + offset.toFixed(1) + "px, 0)";
        }
      }

      function onScrollOrResize() {
        if (!scrollRaf) {
          scrollRaf = window.requestAnimationFrame(updateScrollMotion);
        }
      }

      window.addEventListener("scroll", onScrollOrResize, { passive: true });
      window.addEventListener("resize", onScrollOrResize, { passive: true });
      updateScrollMotion();
    }

    // D. Interactive Size Guide Modal ([data-size-guide-modal])
    if (!document.documentElement.getAttribute("data-size-guide-bound")) {
      document.documentElement.setAttribute("data-size-guide-bound", "true");
      var lastSizeGuideTrigger = null;

      function getSizeGuideModal() {
        return document.querySelector("[data-size-guide-modal]");
      }

      function closeSizeGuideModal() {
        var modal = getSizeGuideModal();
        if (!modal) return;
        modal.classList.remove("is-open");
        modal.setAttribute("aria-hidden", "true");
        modal.setAttribute("hidden", "");
        document.body.classList.remove("is-modal-open");
        if (lastSizeGuideTrigger && typeof lastSizeGuideTrigger.focus === "function") {
          lastSizeGuideTrigger.focus();
        }
        lastSizeGuideTrigger = null;
      }

      function openSizeGuideModal(trigger) {
        var modal = getSizeGuideModal();
        if (!modal) return;
        lastSizeGuideTrigger = trigger || null;
        modal.removeAttribute("hidden");
        modal.setAttribute("aria-hidden", "false");
        modal.classList.add("is-open");
        document.body.classList.add("is-modal-open");
        var focusTarget = modal.querySelector("[data-size-guide-close], button, [tabindex]");
        if (focusTarget && typeof focusTarget.focus === "function") {
          focusTarget.focus();
        }
      }

      document.addEventListener("click", function (ev) {
        var opener = ev.target && ev.target.closest && ev.target.closest("[data-size-guide-open]");
        if (opener) {
          ev.preventDefault();
          openSizeGuideModal(opener);
          return;
        }
        var closer = ev.target && ev.target.closest && ev.target.closest("[data-size-guide-close]");
        if (closer) {
          ev.preventDefault();
          closeSizeGuideModal();
          return;
        }
        var modal = getSizeGuideModal();
        if (modal && modal.classList.contains("is-open") && ev.target === modal) {
          closeSizeGuideModal();
        }
      });

      document.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape") {
          var modal = getSizeGuideModal();
          if (modal && modal.classList.contains("is-open")) {
            closeSizeGuideModal();
          }
        }
      });
    }
  }

  function initAdminBoutiqueStudio() {
    var form = document.querySelector("[data-admin-boutique-form]");
    if (!form) return;

    var locale = getLocale(form);
    var itemsContainer = form.querySelector("[data-boutique-items-list]") || form;
    var statusEl = form.querySelector("[data-boutique-status]") || ensureAdminFeedback(form);
    var saveBtn = form.querySelector('[data-boutique-save], [type="submit"]');

    var livePreview = form.querySelector("[data-boutique-live-preview]");
    var liveRoomImg = livePreview ? livePreview.querySelector("[data-live-room-img]") : null;
    var liveRailTrack = livePreview ? livePreview.querySelector("[data-live-rail-track]") : null;
    var liveBag = livePreview ? livePreview.querySelector("[data-live-bag]") : null;
    var liveCountBadge = form.querySelector("[data-live-enabled-count]");

    var roomUrlInput = form.querySelector("[data-boutique-room-url]");
    var roomFileInput = form.querySelector("[data-boutique-room-file]");
    var roomPreviewImg = form.querySelector("[data-boutique-room-preview]");
    var roomResetBtn = form.querySelector("[data-boutique-room-reset]");
    var lightingInput = form.querySelector("[data-boutique-lighting]");
    var showBagCb = form.querySelector("[data-boutique-show-bag]");

    var STUDIO_PACKS = {
      black: {
        hangerImage: "/assets/boutique/studio/black-hanger.webp",
        angles: [
          "/assets/boutique/studio/black-front.webp",
          "/assets/boutique/studio/black-right.webp",
          "/assets/boutique/studio/black-back.webp",
          "/assets/boutique/studio/black-left.webp",
        ],
        video360Url: "/assets/boutique/videos/black-abaya-360.mp4",
      },
      navy: {
        hangerImage: "/assets/boutique/studio/navy-hanger.webp",
        angles: [
          "/assets/boutique/studio/navy-front.webp",
          "/assets/boutique/studio/navy-right.webp",
          "/assets/boutique/studio/navy-back.webp",
          "/assets/boutique/studio/navy-left.webp",
        ],
      },
    };

    var VIDEO360_PRESETS = {
      black: "/assets/boutique/videos/black-abaya-360.mp4",
    };

    function formatOffsetLabel(val) {
      var n = parseInt(val, 10);
      if (!isFinite(n)) n = 0;
      if (n > 40) n = 40;
      if (n < -40) n = -40;
      return (n > 0 ? "+" : "") + String(n) + "px";
    }

    function setRowStatus(row, type, text) {
      var box = row ? row.querySelector("[data-b-row-status]") : null;
      if (!box) return;
      if (!text) {
        box.textContent = "";
        box.setAttribute("hidden", "");
        box.className = "aw-boutique-row-status";
        return;
      }
      box.textContent = text;
      box.className = "aw-boutique-row-status aw-boutique-row-status--" + (type || "info");
      box.removeAttribute("hidden");
    }

    function encodeCanvasWithAlpha(canvas, preferWebp) {
      if (preferWebp !== false) {
        try {
          var webp = canvas.toDataURL("image/webp", 0.88);
          if (webp && webp.indexOf("data:image/webp") === 0) return webp;
        } catch (_e) {}
      }
      return canvas.toDataURL("image/png");
    }

    function readAndDownscaleImageFile(file, maxDim, preserveAlpha) {
      var limit = maxDim || 1200;
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onerror = function () {
          reject(new Error("FILE_READ_FAILED"));
        };
        reader.onload = function () {
          var rawDataUrl = typeof reader.result === "string" ? reader.result : "";
          if (!rawDataUrl) {
            reject(new Error("EMPTY_FILE"));
            return;
          }
          var img = new Image();
          img.onload = function () {
            try {
              var w = img.naturalWidth || img.width || 1;
              var h = img.naturalHeight || img.height || 1;
              var needsScale = w > limit || h > limit;
              if (!needsScale && file.size <= 350 * 1024) {
                resolve(rawDataUrl);
                return;
              }
              if (needsScale) {
                if (w >= h) {
                  h = Math.max(1, Math.round((h * limit) / w));
                  w = limit;
                } else {
                  w = Math.max(1, Math.round((w * limit) / h));
                  h = limit;
                }
              }
              var canvas = document.createElement("canvas");
              canvas.width = w;
              canvas.height = h;
              var ctx = canvas.getContext("2d");
              if (!ctx) {
                resolve(rawDataUrl);
                return;
              }
              if (!preserveAlpha) {
                ctx.fillStyle = "#FFFCF8";
                ctx.fillRect(0, 0, w, h);
              }
              ctx.drawImage(img, 0, 0, w, h);
              if (preserveAlpha) {
                resolve(encodeCanvasWithAlpha(canvas, true));
              } else {
                var out = "";
                try {
                  out = canvas.toDataURL("image/webp", 0.84);
                } catch (_e) {}
                if (!out || out.indexOf("data:image/webp") !== 0) {
                  out = canvas.toDataURL("image/jpeg", 0.84);
                }
                resolve(out);
              }
            } catch (err) {
              reject(err);
            }
          };
          img.onerror = function () {
            reject(new Error("IMAGE_DECODE_FAILED"));
          };
          img.src = rawDataUrl;
        };
        reader.readAsDataURL(file);
      });
    }

    function removeWhiteBackgroundFromImage(imageSrc) {
      return new Promise(function (resolve, reject) {
        if (!imageSrc) {
          reject(new Error("NO_IMAGE"));
          return;
        }
        var img = new Image();
        if (imageSrc.indexOf("data:") !== 0) {
          img.crossOrigin = "anonymous";
        }
        img.onload = function () {
          try {
            var w = img.naturalWidth || img.width || 1;
            var h = img.naturalHeight || img.height || 1;
            var maxDim = 1100;
            if (w > maxDim || h > maxDim) {
              if (w >= h) {
                h = Math.max(1, Math.round((h * maxDim) / w));
                w = maxDim;
              } else {
                w = Math.max(1, Math.round((w * maxDim) / h));
                h = maxDim;
              }
            }
            var canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (!ctx) {
              reject(new Error("CANVAS_UNAVAILABLE"));
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);

            var imgData;
            try {
              imgData = ctx.getImageData(0, 0, w, h);
            } catch (secErr) {
              var corsErr = new Error("CORS_TAINTED");
              corsErr.code = "CORS_TAINTED";
              reject(corsErr);
              return;
            }

            var data = imgData.data;
            var total = w * h;
            var visited = new Uint8Array(total);
            var cleared = new Uint8Array(total);
            var queue = new Int32Array(total);
            var head = 0;
            var tail = 0;

            function isNearWhiteBg(idx4) {
              var a = data[idx4 + 3];
              if (a <= 12) return true;
              var r = data[idx4];
              var g = data[idx4 + 1];
              var b = data[idx4 + 2];
              var maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
              var minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
              return minC >= 220 && (maxC - minC) <= 32;
            }

            function trySeed(pIdx) {
              if (visited[pIdx]) return;
              if (isNearWhiteBg(pIdx * 4)) {
                visited[pIdx] = 1;
                queue[tail++] = pIdx;
              }
            }

            for (var x = 0; x < w; x += 1) {
              trySeed(x);
              trySeed((h - 1) * w + x);
            }
            for (var y = 0; y < h; y += 1) {
              trySeed(y * w);
              trySeed(y * w + (w - 1));
            }

            while (head < tail) {
              var cur = queue[head++];
              cleared[cur] = 1;
              data[cur * 4 + 3] = 0;

              var cx = cur % w;
              var cy = (cur - cx) / w;

              if (cx > 0) {
                var left = cur - 1;
                if (!visited[left] && isNearWhiteBg(left * 4)) {
                  visited[left] = 1;
                  queue[tail++] = left;
                }
              }
              if (cx < w - 1) {
                var right = cur + 1;
                if (!visited[right] && isNearWhiteBg(right * 4)) {
                  visited[right] = 1;
                  queue[tail++] = right;
                }
              }
              if (cy > 0) {
                var up = cur - w;
                if (!visited[up] && isNearWhiteBg(up * 4)) {
                  visited[up] = 1;
                  queue[tail++] = up;
                }
              }
              if (cy < h - 1) {
                var down = cur + w;
                if (!visited[down] && isNearWhiteBg(down * 4)) {
                  visited[down] = 1;
                  queue[tail++] = down;
                }
              }
            }

            // Soft 1px halo feathering around cleared white border pixels
            for (var py = 1; py < h - 1; py += 1) {
              for (var px = 1; px < w - 1; px += 1) {
                var p = py * w + px;
                if (cleared[p]) continue;
                if (cleared[p - 1] || cleared[p + 1] || cleared[p - w] || cleared[p + w]) {
                  var i4 = p * 4;
                  var pr = data[i4];
                  var pg = data[i4 + 1];
                  var pb = data[i4 + 2];
                  var pa = data[i4 + 3];
                  var pMax = pr > pg ? (pr > pb ? pr : pb) : (pg > pb ? pg : pb);
                  var pMin = pr < pg ? (pr < pb ? pr : pb) : (pg < pb ? pg : pb);
                  if (pMin >= 190 && (pMax - pMin) <= 38) {
                    var factor = Math.max(0, Math.min(1, (240 - pMin) / 55));
                    data[i4 + 3] = Math.round(pa * factor);
                  }
                }
              }
            }

            ctx.putImageData(imgData, 0, 0);
            resolve(encodeCanvasWithAlpha(canvas, true));
          } catch (err) {
            reject(err);
          }
        };
        img.onerror = function () {
          var err = new Error("IMAGE_LOAD_FAILED");
          err.code = "CORS_TAINTED";
          reject(err);
        };
        img.src = imageSrc;
      });
    }

    function readRowData(row, fallbackOrder) {
      var enabledCb = row.querySelector("[data-b-enabled]");
      var orderInput = row.querySelector("[data-b-order]");
      var catSelect = row.querySelector("[data-b-cat]");
      var hangerInput = row.querySelector("[data-b-hanger-url]");
      var offsetInput = row.querySelector("[data-b-offset-y]");
      var modelInput = row.querySelector("[data-b-model-url]");
      var video360Input = row.querySelector("[data-b-video360-url]");

      var angles = [];
      var hasAnyAngle = false;
      for (var a = 0; a < 4; a += 1) {
        var angleEl = row.querySelector('[data-b-angle="' + a + '"]');
        var val = angleEl ? String(angleEl.value || "").trim() : "";
        angles.push(val);
        if (val) hasAnyAngle = true;
      }

      var rawOrder = orderInput ? parseInt(orderInput.value, 10) : fallbackOrder;
      if (!isFinite(rawOrder)) rawOrder = fallbackOrder;
      var rawOffset = offsetInput ? parseInt(offsetInput.value, 10) : 0;
      if (!isFinite(rawOffset)) rawOffset = 0;
      if (rawOffset > 40) rawOffset = 40;
      if (rawOffset < -40) rawOffset = -40;

      return {
        productId: row.getAttribute("data-product-id") || "",
        slug: row.getAttribute("data-product-slug") || "",
        name: row.getAttribute("data-product-name") || row.getAttribute("data-product-slug") || "",
        enabled: enabledCb ? Boolean(enabledCb.checked) : false,
        order: rawOrder,
        cat: catSelect ? String(catSelect.value || "classic") : "classic",
        hangerImage: hangerInput ? String(hangerInput.value || "").trim() : "",
        modelImage: modelInput ? String(modelInput.value || "").trim() : "",
        video360Url: video360Input ? String(video360Input.value || "").trim() : "",
        angles: hasAnyAngle ? angles : [],
        hangerOffsetY: rawOffset,
      };
    }

    function updateAnglesCountBadge(row) {
      var badge = row.querySelector("[data-b-angles-count]");
      if (!badge) return;
      var count = 0;
      for (var a = 0; a < 4; a += 1) {
        var el = row.querySelector('[data-b-angle="' + a + '"]');
        if (el && String(el.value || "").trim()) count += 1;
      }
      badge.textContent = String(count) + "/4";
    }

    function getLightingValue() {
      if (!lightingInput) return "warm";
      var val = String(lightingInput.value || "warm").trim().toLowerCase();
      return val === "bright" || val === "evening" ? val : "warm";
    }

    function renderLivePreview() {
      if (!livePreview) return;

      var lighting = getLightingValue();
      livePreview.setAttribute("data-lighting", lighting);

      if (liveRoomImg && roomUrlInput) {
        var roomVal = String(roomUrlInput.value || "").trim();
        if (roomVal) liveRoomImg.setAttribute("src", roomVal);
      }

      if (liveBag && showBagCb) {
        if (showBagCb.checked) {
          liveBag.removeAttribute("hidden");
        } else {
          liveBag.setAttribute("hidden", "");
        }
      }

      var rows = itemsContainer.querySelectorAll("[data-boutique-item-row]");
      var activeItems = [];
      for (var i = 0; i < rows.length; i += 1) {
        var item = readRowData(rows[i], i + 1);
        if (item.enabled) activeItems.push(item);
      }
      activeItems.sort(function (a, b) {
        return a.order - b.order;
      });

      if (liveCountBadge) {
        liveCountBadge.textContent =
          String(activeItems.length) + " " + msg(locale, "قطع على الرف", "pièce(s)");
      }

      if (!liveRailTrack) return;
      while (liveRailTrack.firstChild) {
        liveRailTrack.removeChild(liveRailTrack.firstChild);
      }

      if (activeItems.length === 0) {
        var emptyEl = document.createElement("div");
        emptyEl.className = "aw-live-empty";
        emptyEl.textContent = msg(
          locale,
          "لا توجد قطع مفعّلة على الرف حالياً",
          "Aucune pièce activée sur le portant"
        );
        liveRailTrack.appendChild(emptyEl);
        return;
      }

      for (var k = 0; k < activeItems.length; k += 1) {
        var entry = activeItems[k];
        var angleCount = 0;
        for (var ai = 0; ai < entry.angles.length; ai += 1) {
          if (entry.angles[ai]) angleCount += 1;
        }

        var card = document.createElement("div");
        card.className = "aw-live-hanger-item";
        card.setAttribute("title", entry.name);
        card.setAttribute("data-live-offset-y", String(entry.hangerOffsetY));
        var visualShift = Math.round(entry.hangerOffsetY * 0.55);
        card.style.transform = "translateY(" + String(visualShift) + "px)";

        var hook = document.createElement("span");
        hook.className = "aw-live-hook";
        hook.setAttribute("aria-hidden", "true");
        card.appendChild(hook);

        var mediaWrap = document.createElement("div");
        mediaWrap.className = "aw-live-hanger-media";

        var imgEl = document.createElement("img");
        imgEl.setAttribute("src", entry.hangerImage || entry.modelImage || "");
        imgEl.setAttribute("alt", entry.name);
        mediaWrap.appendChild(imgEl);

        if (entry.video360Url || angleCount >= 2) {
          var badgesWrap = document.createElement("div");
          badgesWrap.className = "aw-live-hanger-badges";
          var b360 = document.createElement("span");
          b360.className = "aw-live-badge aw-live-badge--360";
          b360.textContent = "360°";
          badgesWrap.appendChild(b360);
          mediaWrap.appendChild(badgesWrap);
        }

        card.appendChild(mediaWrap);

        var cap = document.createElement("span");
        cap.className = "aw-live-hanger-caption";
        cap.textContent = entry.name;
        card.appendChild(cap);

        liveRailTrack.appendChild(card);
      }
    }

    function wireImageFile(fileInput, urlInput, thumbImg, preserveAlpha, maxDim, onDone) {
      if (!fileInput) return;
      fileInput.addEventListener("change", function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file) return;
        readAndDownscaleImageFile(file, maxDim || 1200, Boolean(preserveAlpha))
          .then(function (dataUrl) {
            if (urlInput) {
              urlInput.value = dataUrl;
            }
            if (thumbImg) {
              thumbImg.setAttribute("src", dataUrl);
              thumbImg.removeAttribute("hidden");
            }
            if (typeof onDone === "function") onDone(dataUrl);
            renderLivePreview();
          })
          .catch(function () {
            setFeedback(
              statusEl,
              "error",
              msg(locale, "تعذر قراءة الصورة المختارة.", "Impossible de lire l'image sélectionnée.")
            );
          });
      });
    }

    // Room & Atmosphere listeners
    if (roomUrlInput) {
      roomUrlInput.addEventListener("input", function () {
        var val = String(roomUrlInput.value || "").trim();
        if (roomPreviewImg && val) {
          roomPreviewImg.setAttribute("src", val);
          roomPreviewImg.removeAttribute("hidden");
        }
        renderLivePreview();
      });
    }
    wireImageFile(roomFileInput, roomUrlInput, roomPreviewImg, false, 1600);
    if (roomResetBtn && roomUrlInput) {
      roomResetBtn.addEventListener("click", function () {
        var defRoom = roomResetBtn.getAttribute("data-default-room") || "/assets/boutique/room.webp";
        roomUrlInput.value = defRoom;
        if (roomPreviewImg) roomPreviewImg.setAttribute("src", defRoom);
        renderLivePreview();
      });
    }
    if (lightingInput) {
      lightingInput.addEventListener("change", renderLivePreview);
    }
    if (showBagCb) {
      showBagCb.addEventListener("change", renderLivePreview);
    }

    // Per-product row listeners
    var itemRows = itemsContainer.querySelectorAll("[data-boutique-item-row]");
    for (var ri = 0; ri < itemRows.length; ri += 1) {
      (function (row) {
        var enabledCb = row.querySelector("[data-b-enabled]");
        var orderInput = row.querySelector("[data-b-order]");
        var catSelect = row.querySelector("[data-b-cat]");

        var hangerUrl = row.querySelector("[data-b-hanger-url]");
        var hangerFile = row.querySelector("[data-b-hanger-file]");
        var hangerThumb = row.querySelector("[data-b-hanger-thumb]");
        var removeBgBtn = row.querySelector("[data-b-remove-bg]");

        var offsetSlider = row.querySelector("[data-b-offset-y]");
        var offsetBadge = row.querySelector("[data-b-offset-val]");

        var modelUrl = row.querySelector("[data-b-model-url]");
        var modelFile = row.querySelector("[data-b-model-file]");
        var modelThumb = row.querySelector("[data-b-model-thumb]");

        var video360Url = row.querySelector("[data-b-video360-url]");
        var applyVideo360Btns = row.querySelectorAll("[data-b-apply-video360]");

        if (enabledCb) enabledCb.addEventListener("change", renderLivePreview);
        if (orderInput) {
          orderInput.addEventListener("input", renderLivePreview);
          orderInput.addEventListener("change", renderLivePreview);
        }
        if (catSelect) catSelect.addEventListener("change", renderLivePreview);

        if (hangerUrl) {
          hangerUrl.addEventListener("input", function () {
            var val = String(hangerUrl.value || "").trim();
            if (hangerThumb && val) {
              hangerThumb.setAttribute("src", val);
              hangerThumb.removeAttribute("hidden");
            }
            renderLivePreview();
          });
        }
        wireImageFile(hangerFile, hangerUrl, hangerThumb, true, 1200, function () {
          setRowStatus(
            row,
            "info",
            msg(
              locale,
              "تم تحميل صورة العلاقة. يمكنك الضغط على «إزالة الخلفية البيضاء تلقائياً» لتفريغها.",
              "Image cintre chargée. Cliquez sur « Supprimer le fond blanc » si nécessaire."
            )
          );
        });

        if (removeBgBtn) {
          removeBgBtn.addEventListener("click", function () {
            var currentSrc =
              (hangerUrl && String(hangerUrl.value || "").trim()) ||
              (hangerThumb && hangerThumb.getAttribute("src")) ||
              "";
            if (!currentSrc) {
              setRowStatus(
                row,
                "error",
                msg(locale, "اختاري صورة علاقة أولاً.", "Sélectionnez d'abord une image cintre.")
              );
              return;
            }
            removeBgBtn.disabled = true;
            setRowStatus(
              row,
              "info",
              msg(locale, "جاري إزالة الخلفية البيضاء تلقائياً...", "Suppression automatique du fond blanc...")
            );
            removeWhiteBackgroundFromImage(currentSrc)
              .then(function (transparentDataUrl) {
                if (hangerUrl) hangerUrl.value = transparentDataUrl;
                if (hangerThumb) {
                  hangerThumb.setAttribute("src", transparentDataUrl);
                  hangerThumb.removeAttribute("hidden");
                }
                setRowStatus(
                  row,
                  "success",
                  msg(
                    locale,
                    "تمت إزالة الخلفية البيضاء بنجاح وتحديث المعاينة الحية!",
                    "Fond blanc supprimé et aperçu mis à jour !"
                  )
                );
                renderLivePreview();
              })
              .catch(function (err) {
                if (err && (err.code === "CORS_TAINTED" || err.message === "CORS_TAINTED")) {
                  setRowStatus(
                    row,
                    "error",
                    msg(
                      locale,
                      "تعذر إزالة الخلفية تلقائياً لأن الصورة من رابط خارجي محمي (CORS). ارفعي الصورة من جهازك أولاً ثم اضغطي إزالة الخلفية.",
                      "Suppression impossible sur une image externe protégée (CORS). Téléversez l'image depuis votre appareil puis réessayez."
                    )
                  );
                } else {
                  setRowStatus(
                    row,
                    "error",
                    msg(
                      locale,
                      "تعذر معالجة الصورة. تأكدي من صلاحية الرابط أو ارفعي ملفاً محلياً.",
                      "Impossible de traiter cette image. Vérifiez le lien ou téléversez un fichier local."
                    )
                  );
                }
              })
              .finally(function () {
                removeBgBtn.disabled = false;
              });
          });
        }

        if (offsetSlider) {
          var syncOffset = function () {
            if (offsetBadge) offsetBadge.textContent = formatOffsetLabel(offsetSlider.value);
            renderLivePreview();
          };
          offsetSlider.addEventListener("input", syncOffset);
          offsetSlider.addEventListener("change", syncOffset);
        }

        if (modelUrl) {
          modelUrl.addEventListener("input", function () {
            var val = String(modelUrl.value || "").trim();
            if (modelThumb && val) {
              modelThumb.setAttribute("src", val);
              modelThumb.removeAttribute("hidden");
            }
          });
        }
        wireImageFile(modelFile, modelUrl, modelThumb, false, 1200);

        if (video360Url) {
          video360Url.addEventListener("input", renderLivePreview);
          video360Url.addEventListener("change", renderLivePreview);
        }
        for (var vb = 0; vb < applyVideo360Btns.length; vb += 1) {
          applyVideo360Btns[vb].addEventListener("click", function () {
            var presetKey = this.getAttribute("data-b-apply-video360");
            var presetUrl = VIDEO360_PRESETS[presetKey];
            if (!presetUrl) return;
            if (video360Url) video360Url.value = presetUrl;
            setRowStatus(
              row,
              "success",
              msg(
                locale,
                "تم تطبيق فيديو 360° — العباية السوداء وتفعيل شارة 360° في المعاينة الحية.",
                "Vidéo 360° (Abaya Noire) appliquée et badge 360° activé dans l'aperçu."
              )
            );
            renderLivePreview();
          });
        }

        // 4-angle studio slots
        for (var aIdx = 0; aIdx < 4; aIdx += 1) {
          (function (slotIndex) {
            var angleUrl = row.querySelector('[data-b-angle="' + slotIndex + '"]');
            var angleFile = row.querySelector('[data-b-angle-file="' + slotIndex + '"]');
            var angleThumb = row.querySelector('[data-b-angle-thumb="' + slotIndex + '"]');

            if (angleUrl) {
              angleUrl.addEventListener("input", function () {
                var val = String(angleUrl.value || "").trim();
                if (angleThumb) {
                  if (val) {
                    angleThumb.setAttribute("src", val);
                    angleThumb.removeAttribute("hidden");
                  } else {
                    angleThumb.setAttribute("hidden", "");
                  }
                }
                updateAnglesCountBadge(row);
                renderLivePreview();
              });
            }
            wireImageFile(angleFile, angleUrl, angleThumb, false, 1200, function () {
              updateAnglesCountBadge(row);
            });
          })(aIdx);
        }

        // 1-Click Built-in Studio Pack buttons
        var packBtns = row.querySelectorAll("[data-b-apply-studio]");
        for (var pb = 0; pb < packBtns.length; pb += 1) {
          packBtns[pb].addEventListener("click", function () {
            var packKey = this.getAttribute("data-b-apply-studio");
            var pack = STUDIO_PACKS[packKey];
            if (!pack) return;
            if (hangerUrl) hangerUrl.value = pack.hangerImage;
            if (hangerThumb) {
              hangerThumb.setAttribute("src", pack.hangerImage);
              hangerThumb.removeAttribute("hidden");
            }
            for (var s = 0; s < 4; s += 1) {
              var aUrl = row.querySelector('[data-b-angle="' + s + '"]');
              var aThumb = row.querySelector('[data-b-angle-thumb="' + s + '"]');
              if (aUrl) aUrl.value = pack.angles[s];
              if (aThumb) {
                aThumb.setAttribute("src", pack.angles[s]);
                aThumb.removeAttribute("hidden");
              }
            }
            if (pack.video360Url && video360Url) {
              video360Url.value = pack.video360Url;
            }
            var details = row.querySelector(".aw-boutique-angles-details");
            if (details) details.open = true;
            updateAnglesCountBadge(row);
            setRowStatus(
              row,
              "success",
              packKey === "black"
                ? msg(locale, "تم تطبيق حزمة الاستوديو — أسود (العلاقة + 4 زوايا + فيديو 360°).", "Pack Studio Noir appliqué (cintre + 4 angles + vidéo 360°).")
                : msg(locale, "تم تطبيق حزمة الاستوديو — كحلي (العلاقة + 4 زوايا 360°).", "Pack Studio Bleu Nuit appliqué (cintre + 4 angles 360°).")
            );
            renderLivePreview();
          });
        }
      })(itemRows[ri]);
    }

    // Hydrate initial Live Mini Rail Preview transforms & badges
    renderLivePreview();

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var roomImage = roomUrlInput ? String(roomUrlInput.value || "").trim() : "";
      var lightingPreset = getLightingValue();
      var showBag = showBagCb ? Boolean(showBagCb.checked) : true;
      var rows = itemsContainer.querySelectorAll("[data-boutique-item-row]");
      var items = [];
      for (var i = 0; i < rows.length; i += 1) {
        var rData = readRowData(rows[i], i + 1);
        items.push({
          productId: rData.productId,
          slug: rData.slug,
          enabled: rData.enabled,
          order: rData.order,
          cat: rData.cat,
          hangerImage: rData.hangerImage,
          modelImage: rData.modelImage,
          video360Url: rData.video360Url,
          angles: rData.angles,
          hangerOffsetY: rData.hangerOffsetY,
        });
      }

      if (saveBtn) saveBtn.disabled = true;
      setFeedback(
        statusEl,
        "info",
        msg(locale, "جاري حفظ إعدادات استوديو البوتيك...", "Enregistrement du studio boutique...")
      );

      apiFetch("/api/admin/boutique-config", {
        method: "PUT",
        body: {
          roomImage: roomImage,
          lightingPreset: lightingPreset,
          showBag: showBag,
          items: items,
        },
      })
        .then(function (res) {
          if (!res.ok) {
            setFeedback(
              statusEl,
              "error",
              formatErrorMessage(res, locale, "تعذر حفظ إعدادات البوتيك.", "Impossible d'enregistrer la configuration boutique.")
            );
            return;
          }
          setFeedback(
            statusEl,
            "success",
            msg(locale, "تم حفظ إعدادات استوديو البوتيك وتحديث غرفة العرض بنجاح!", "Configuration du studio boutique enregistrée et publiée !")
          );
        })
        .finally(function () {
          if (saveBtn) saveBtn.disabled = false;
        });
    });
  }

  /* ------------------------------------------------------------------------
     V12 Shared Manual Finger-Scrub 360° Video Scrubber (PDP + Catalog Modal)
     ------------------------------------------------------------------------ */

  function initVideo360Scrubber(stageEl) {
    if (!stageEl) return null;
    if (stageEl._v360Controller) return stageEl._v360Controller;

    var viewport = stageEl.querySelector("[data-video360-viewport]") || stageEl;
    var video = stageEl.querySelector("[data-video360-video]");
    var degLabel = stageEl.querySelector("[data-video360-deg]");
    var slider = stageEl.querySelector("[data-video360-slider]");
    var hintEl = stageEl.querySelector("[data-video360-hint]");
    var angleBtns = stageEl.querySelectorAll("[data-video360-angle]");

    if (!video) return null;

    // Strictly manual scrub: never autoplay
    video.autoplay = false;
    video.loop = false;
    video.muted = true;
    video.playsInline = true;
    video.removeAttribute("autoplay");
    video.pause();

    var currentDeg = 0;
    var pendingDeg = null;
    var rafId = 0;
    var isDragging = false;
    var activePointerId = null;
    var startX = 0;
    var startDeg = 0;

    function normalizeDeg(deg, wrap) {
      var n = Number(deg);
      if (!isFinite(n)) n = 0;
      if (wrap) {
        return ((n % 360) + 360) % 360;
      }
      if (n < 0) return 0;
      if (n > 360) return 360;
      return n;
    }

    function updateUi(deg) {
      var rounded = Math.round(deg);
      var displayDeg = rounded >= 360 ? 360 : rounded;
      if (degLabel) degLabel.textContent = String(displayDeg) + "°";
      if (slider && String(slider.value) !== String(displayDeg)) {
        slider.value = String(displayDeg);
      }
      var wrapped = ((rounded % 360) + 360) % 360;
      for (var i = 0; i < angleBtns.length; i += 1) {
        var target = Number(angleBtns[i].getAttribute("data-video360-angle"));
        var dist = Math.min(Math.abs(wrapped - target), 360 - Math.abs(wrapped - target));
        angleBtns[i].classList.toggle("is-active", dist <= 22);
      }
    }

    function seekToDeg(deg) {
      if (!video) return;
      if (!video.paused) video.pause();
      var dur = video.duration;
      if (!isFinite(dur) || dur <= 0 || video.readyState < 1) return;
      var frac = Math.max(0, Math.min(1, deg / 360));
      var maxTime = Math.max(0, dur - 0.015);
      var targetTime = Math.min(maxTime, frac * dur);
      try {
        if (Math.abs((video.currentTime || 0) - targetTime) > 0.008) {
          video.currentTime = targetTime;
        }
      } catch (_e) {}
    }

    function scheduleDeg(deg, wrap) {
      currentDeg = normalizeDeg(deg, Boolean(wrap));
      updateUi(currentDeg);
      pendingDeg = currentDeg;
      if (rafId) return;
      rafId = window.requestAnimationFrame(function () {
        rafId = 0;
        if (pendingDeg !== null) {
          var nextDeg = pendingDeg;
          pendingDeg = null;
          seekToDeg(nextDeg);
        }
      });
    }

    function hideHint() {
      if (hintEl) hintEl.classList.add("is-hidden");
    }

    video.addEventListener("loadedmetadata", function () {
      video.pause();
      seekToDeg(currentDeg);
    });
    video.addEventListener("loadeddata", function () {
      video.pause();
      seekToDeg(currentDeg);
    });
    video.addEventListener("play", function () {
      video.pause();
    });

    viewport.addEventListener("pointerdown", function (ev) {
      if (ev.button !== undefined && ev.button !== 0) return;
      isDragging = true;
      activePointerId = ev.pointerId;
      startX = ev.clientX;
      startDeg = currentDeg;
      viewport.classList.add("is-dragging");
      hideHint();
      if (viewport.setPointerCapture) {
        try {
          viewport.setPointerCapture(ev.pointerId);
        } catch (_e) {}
      }
    });

    viewport.addEventListener("pointermove", function (ev) {
      if (!isDragging || (activePointerId !== null && ev.pointerId !== activePointerId)) return;
      var rect = viewport.getBoundingClientRect();
      var width = Math.max(220, rect.width || 320);
      var dx = ev.clientX - startX;
      var deltaDeg = (dx / width) * 360;
      scheduleDeg(startDeg + deltaDeg, true);
    });

    function endDrag(ev) {
      if (!isDragging) return;
      isDragging = false;
      viewport.classList.remove("is-dragging");
      if (activePointerId !== null && viewport.releasePointerCapture) {
        try {
          viewport.releasePointerCapture(activePointerId);
        } catch (_e) {}
      }
      activePointerId = null;
      if (ev && ev.type === "pointercancel") {
        seekToDeg(currentDeg);
      }
    }

    viewport.addEventListener("pointerup", endDrag);
    viewport.addEventListener("pointercancel", endDrag);

    if (slider) {
      var onSlider = function () {
        hideHint();
        scheduleDeg(Number(slider.value), false);
      };
      slider.addEventListener("input", onSlider);
      slider.addEventListener("change", onSlider);
    }

    for (var b = 0; b < angleBtns.length; b += 1) {
      angleBtns[b].addEventListener("click", function () {
        hideHint();
        var angle = Number(this.getAttribute("data-video360-angle"));
        scheduleDeg(angle, false);
      });
    }

    var controller = {
      setDegrees: function (deg) {
        scheduleDeg(deg, false);
      },
      pause: function () {
        if (video) video.pause();
      },
      reset: function () {
        currentDeg = 0;
        pendingDeg = null;
        if (hintEl) hintEl.classList.remove("is-hidden");
        updateUi(0);
        seekToDeg(0);
      },
      setSource: function (src, poster) {
        var cleanSrc = String(src || "").trim();
        var cleanPoster = String(poster || "").trim();
        stageEl.setAttribute("data-video360-src", cleanSrc);
        stageEl.setAttribute("data-video360-poster", cleanPoster);
        video.pause();
        currentDeg = 0;
        pendingDeg = null;
        if (hintEl) hintEl.classList.remove("is-hidden");
        updateUi(0);
        if (cleanPoster) {
          video.setAttribute("poster", cleanPoster);
        } else {
          video.removeAttribute("poster");
        }
        if (cleanSrc) {
          if (video.getAttribute("src") !== cleanSrc) {
            video.setAttribute("src", cleanSrc);
            video.load();
          } else {
            seekToDeg(0);
          }
        } else {
          video.removeAttribute("src");
          video.load();
        }
      },
    };

    stageEl._v360Controller = controller;
    updateUi(0);
    return controller;
  }

  function initPdpVideo360() {
    var switchers = document.querySelectorAll("[data-pdp-media-switcher]");
    for (var i = 0; i < switchers.length; i += 1) {
      (function (switcher) {
        var col = switcher.closest(".product-gallery-col") || switcher.parentElement;
        if (!col) return;
        var tabs = switcher.querySelectorAll("[data-pdp-media-tab]");
        var photosPanel = col.querySelector('[data-pdp-media-panel="photos"]');
        var panel360 = col.querySelector('[data-pdp-media-panel="360"]');
        var stageEl = panel360 ? panel360.querySelector("[data-video360-stage]") : null;
        var controller = stageEl ? initVideo360Scrubber(stageEl) : null;

        for (var t = 0; t < tabs.length; t += 1) {
          tabs[t].addEventListener("click", function () {
            var mode = this.getAttribute("data-pdp-media-tab");
            for (var j = 0; j < tabs.length; j += 1) {
              var isSel = tabs[j] === this;
              tabs[j].classList.toggle("is-active", isSel);
              tabs[j].setAttribute("aria-selected", isSel ? "true" : "false");
              tabs[j].setAttribute("aria-pressed", isSel ? "true" : "false");
            }
            if (mode === "360") {
              if (photosPanel) photosPanel.setAttribute("hidden", "");
              if (panel360) panel360.removeAttribute("hidden");
              if (stageEl && !controller) {
                controller = initVideo360Scrubber(stageEl);
              }
              if (controller) {
                controller.pause();
              }
            } else {
              if (panel360) panel360.setAttribute("hidden", "");
              if (photosPanel) photosPanel.removeAttribute("hidden");
              if (controller) controller.pause();
            }
          });
        }
      })(switchers[i]);
    }
  }

  function initQuick360Modal() {
    var modal = document.querySelector("[data-quick-360-modal]");
    if (!modal) return;
    var stageEl = modal.querySelector("[data-video360-stage]");
    var titleEl = modal.querySelector("[data-quick-360-title]");
    var ctaEl = modal.querySelector("[data-quick-360-cta]");
    var closeEls = modal.querySelectorAll("[data-quick-360-close]");
    var controller = initVideo360Scrubber(stageEl);
    var lastTrigger = null;

    function openModal(btn) {
      var videoUrl = btn.getAttribute("data-video-360-url") || "";
      var posterUrl = btn.getAttribute("data-video-360-poster") || "";
      var productTitle = btn.getAttribute("data-product-title") || "";
      var productUrl = btn.getAttribute("data-product-url") || "#";
      if (!videoUrl) return;

      lastTrigger = btn;
      if (titleEl) titleEl.textContent = productTitle;
      if (ctaEl) ctaEl.setAttribute("href", productUrl);
      if (controller) controller.setSource(videoUrl, posterUrl);

      modal.removeAttribute("hidden");
      modal.classList.add("is-open");
      document.body.classList.add("is-quick-360-open");

      var closeBtn = modal.querySelector("button[data-quick-360-close]");
      if (closeBtn && typeof closeBtn.focus === "function") {
        closeBtn.focus();
      }
    }

    function closeModal() {
      if (modal.hasAttribute("hidden")) return;
      if (controller) controller.pause();
      modal.classList.remove("is-open");
      modal.setAttribute("hidden", "");
      document.body.classList.remove("is-quick-360-open");
      if (lastTrigger && typeof lastTrigger.focus === "function") {
        lastTrigger.focus();
      }
      lastTrigger = null;
    }

    document.addEventListener("click", function (ev) {
      var trigger = ev.target && ev.target.closest ? ev.target.closest("[data-quick-360-btn]") : null;
      if (!trigger) return;
      ev.preventDefault();
      ev.stopPropagation();
      openModal(trigger);
    });

    for (var c = 0; c < closeEls.length; c += 1) {
      closeEls[c].addEventListener("click", closeModal);
    }

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !modal.hasAttribute("hidden")) {
        closeModal();
      }
    });
  }

  function init() {
    initAdminSidebarDrawer();
    initStorefrontMobileMenu();
    initSearchAutocomplete();
    initPdpInteractions();
    initPdpSizeAssistant();
    initCartAndWishlistPages();
    initStickyPdpBar();
    initViewer360();
    initPdpVideo360();
    initQuick360Modal();
    initCheckoutFlow();
    initAuthForms();
    initMediaDropzones();
    initAdminForms();
    initAdminBoutiqueStudio();
    initAdminActionsAndFilters();
    initDrawers();
    initInteractiveMotion();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.AtelierClient = {
    initVideo360Scrubber: initVideo360Scrubber,
    getCsrfToken: getCsrfToken,
    apiFetch: apiFetch,
    compressImageToDataUrl: compressImageToDataUrl,
    initInteractiveMotion: initInteractiveMotion,
    init: init,
  };
})();


/* ==========================================================================
   Luxury UI Plugins Bootstrap (CSP-Safe, RTL/LTR & Reduced-Motion Aware)
   ========================================================================== */
(function initLuxuryPlugins() {
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function boot() {
    // 1. Lenis Smooth Scroll (disabled when prefers-reduced-motion is enabled)
    if (!prefersReducedMotion && typeof window.Lenis === "function") {
      try {
        window.__atelierLenis = new window.Lenis({
          autoRaf: true,
          anchors: true,
          smoothWheel: true,
        });
      } catch (_err) {
        // Fallback gracefully to native scroll
      }
    }

    // 2. Embla Carousel (automatic AR RTL / FR LTR direction + prev/next/dots controls)
    if (typeof window.EmblaCarousel === "function") {
      const resolveDirection = (el) => {
        const scopedDir =
          (el && el.getAttribute && el.getAttribute("dir")) ||
          (el && el.closest && el.closest("[dir]") && el.closest("[dir]").getAttribute("dir")) ||
          document.documentElement.dir ||
          "ltr";
        return scopedDir.toLowerCase() === "rtl" ? "rtl" : "ltr";
      };

      const resolveLocale = () => {
        const lang = (document.documentElement.getAttribute("lang") || "ar").toLowerCase();
        return lang.indexOf("fr") === 0 ? "fr" : "ar";
      };

      const mountEmbla = (viewport, root) => {
        if (!viewport || viewport.__embla) return;
        try {
          const dir = resolveDirection(root || viewport);
          const loopAttr = (root && root.getAttribute("data-embla-loop")) || viewport.getAttribute("data-embla-loop");
          const embla = window.EmblaCarousel(viewport, {
            loop: loopAttr === "true",
            direction: dir,
            align: "start",
          });
          viewport.__embla = embla;

          if (!root) return;

          const prevBtn = root.querySelector("[data-embla-prev]");
          const nextBtn = root.querySelector("[data-embla-next]");
          const dotsWrap = root.querySelector("[data-embla-dots]");
          let dotButtons = [];

          const syncNavButtons = () => {
            if (prevBtn) {
              const canPrev = embla.canScrollPrev();
              prevBtn.disabled = !canPrev;
              prevBtn.setAttribute("aria-disabled", canPrev ? "false" : "true");
            }
            if (nextBtn) {
              const canNext = embla.canScrollNext();
              nextBtn.disabled = !canNext;
              nextBtn.setAttribute("aria-disabled", canNext ? "false" : "true");
            }
          };

          const syncDots = () => {
            if (!dotButtons.length) return;
            const activeIndex = embla.selectedScrollSnap();
            for (let idx = 0; idx < dotButtons.length; idx += 1) {
              const isActive = idx === activeIndex;
              dotButtons[idx].classList.toggle("is-active", isActive);
              dotButtons[idx].setAttribute("aria-pressed", isActive ? "true" : "false");
              if (isActive) {
                dotButtons[idx].setAttribute("aria-current", "true");
              } else {
                dotButtons[idx].removeAttribute("aria-current");
              }
            }
          };

          const buildDots = () => {
            if (!dotsWrap) return;
            while (dotsWrap.firstChild) {
              dotsWrap.removeChild(dotsWrap.firstChild);
            }
            dotButtons = [];
            const snaps = embla.scrollSnapList();
            const locale = resolveLocale();
            for (let i = 0; i < snaps.length; i += 1) {
              const dot = document.createElement("button");
              dot.type = "button";
              dot.className = "afa-embla-dot";
              dot.setAttribute("data-embla-dot", String(i));
              dot.setAttribute(
                "aria-label",
                locale === "fr" ? "Diapositive " + (i + 1) : "الشريحة " + (i + 1)
              );
              dot.addEventListener("click", () => {
                embla.scrollTo(i);
              });
              dotsWrap.appendChild(dot);
              dotButtons.push(dot);
            }
            syncDots();
          };

          if (prevBtn) {
            prevBtn.addEventListener("click", () => {
              embla.scrollPrev();
            });
          }
          if (nextBtn) {
            nextBtn.addEventListener("click", () => {
              embla.scrollNext();
            });
          }

          buildDots();
          syncNavButtons();

          embla.on("select", () => {
            syncNavButtons();
            syncDots();
          });
          embla.on("reInit", () => {
            buildDots();
            syncNavButtons();
          });
        } catch (_err) {
          // Ignore malformed carousel containers
        }
      };

      document.querySelectorAll("[data-embla-root]").forEach((root) => {
        const viewport = root.querySelector("[data-embla-viewport]");
        if (viewport) {
          mountEmbla(viewport, root);
        }
      });

      document.querySelectorAll("[data-embla-viewport]").forEach((viewport) => {
        if (!viewport.__embla) {
          mountEmbla(viewport, viewport.closest("[data-embla-root]"));
        }
      });
    }

    // 3. PhotoSwipe Lightbox (lazy ESM import on galleries)
    const galleries = document.querySelectorAll("[data-pswp-gallery]");
    if (galleries.length > 0) {
      import("/assets/vendor/photoswipe-lightbox.esm.min.js")
        .then((mod) => {
          const PhotoSwipeLightbox = mod.default || mod;
          galleries.forEach((gallery) => {
            const lb = new PhotoSwipeLightbox({
              gallery,
              children: "a[data-pswp-width]",
              pswpModule: () => import("/assets/vendor/photoswipe.esm.min.js"),
            });
            lb.init();
          });
        })
        .catch(() => {});
    }

    // 4. Lazy-load <model-viewer> only if a 3D .glb element is rendered
    if (document.querySelector("model-viewer") && !window.customElements?.get("model-viewer")) {
      const s = document.createElement("script");
      s.type = "module";
      s.src = "/assets/vendor/model-viewer.min.js";
      document.head.appendChild(s);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();


/* ==========================================================================
   Storefront Analytics: Google Analytics 4 (GA4) + Meta Pixel (CSP-Safe)
   Reads <meta name="afaf-ga4-id"> and <meta name="afaf-meta-pixel-id">
   ========================================================================== */
(function initStorefrontAnalytics() {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  function readMeta(name) {
    var el = document.querySelector('meta[name="' + name + '"]');
    return el ? String(el.getAttribute("content") || "").trim() : "";
  }

  function parseDzdFromText(text) {
    if (!text) return undefined;
    var cleaned = String(text).replace(/[^0-9.,]/g, "").replace(/,/g, "");
    var num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? num : undefined;
  }

  var ga4Id = readMeta("afaf-ga4-id");
  var pixelId = readMeta("afaf-meta-pixel-id");
  var hasGa4 = /^G-[A-Z0-9]{4,20}$/.test(ga4Id);
  var hasPixel = /^[0-9]{6,22}$/.test(pixelId);

  if (hasGa4) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag("js", new Date());
    window.gtag("config", ga4Id, {
      anonymize_ip: true,
      page_path: window.location.pathname,
    });
    var gaScript = document.createElement("script");
    gaScript.async = true;
    gaScript.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(ga4Id);
    document.head.appendChild(gaScript);
  }

  if (hasPixel) {
    if (!window.fbq) {
      var fbqFn = function () {
        if (fbqFn.callMethod) {
          fbqFn.callMethod.apply(fbqFn, arguments);
        } else {
          fbqFn.queue.push(arguments);
        }
      };
      if (!window._fbq) window._fbq = fbqFn;
      fbqFn.push = fbqFn;
      fbqFn.loaded = true;
      fbqFn.version = "2.0";
      fbqFn.queue = [];
      window.fbq = fbqFn;
    }
    var fbScript = document.createElement("script");
    fbScript.async = true;
    fbScript.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(fbScript);
    window.fbq("init", pixelId);
    window.fbq("track", "PageView");
  }

  window.__afafTrack = function afafTrack(eventName, params) {
    var data = params || {};
    var currency = data.currency || "DZD";

    if (hasGa4 && typeof window.gtag === "function") {
      if (eventName === "view_item") {
        window.gtag("event", "view_item", {
          currency: currency,
          value: data.value,
          items: [{ item_name: data.name || document.title, item_id: data.productId || window.location.pathname }],
        });
      } else if (eventName === "add_to_cart") {
        window.gtag("event", "add_to_cart", {
          currency: currency,
          value: data.value,
          items: [{ item_id: data.variantId || "", quantity: data.quantity || 1 }],
        });
      } else if (eventName === "begin_checkout") {
        window.gtag("event", "begin_checkout", { currency: currency, value: data.value });
      } else if (eventName === "purchase") {
        window.gtag("event", "purchase", {
          transaction_id: data.transactionId || "",
          currency: currency,
          value: data.value,
        });
      }
    }

    if (hasPixel && typeof window.fbq === "function") {
      if (eventName === "view_item") {
        window.fbq("track", "ViewContent", {
          content_name: data.name || document.title,
          content_type: "product",
          currency: currency,
          value: data.value,
        });
      } else if (eventName === "add_to_cart") {
        window.fbq("track", "AddToCart", {
          content_ids: data.variantId ? [String(data.variantId)] : [],
          content_type: "product",
          currency: currency,
          value: data.value,
          num_items: data.quantity || 1,
        });
      } else if (eventName === "begin_checkout") {
        window.fbq("track", "InitiateCheckout", {
          currency: currency,
          value: data.value,
        });
      } else if (eventName === "purchase") {
        window.fbq("track", "Purchase", {
          currency: currency,
          value: data.value || 0,
        });
      }
    }
  };

  function trackAutoPageEvents() {
    if (!hasGa4 && !hasPixel) return;
    var path = window.location.pathname || "";

    // Product Detail Page -> view_item / ViewContent
    var pdpRoot = document.querySelector("[data-pdp-root]");
    if (pdpRoot) {
      var titleEl = pdpRoot.querySelector("h1");
      var priceEl = pdpRoot.querySelector("[data-pdp-price], .pdp-price, .product-price");
      window.__afafTrack("view_item", {
        name: titleEl ? titleEl.textContent.trim() : document.title,
        productId: path.split("/").pop() || "",
        value: parseDzdFromText(priceEl ? priceEl.textContent : ""),
        currency: "DZD",
      });
    }

    // Checkout Page -> begin_checkout / InitiateCheckout
    if (path.indexOf("/checkout") !== -1) {
      var totalEl = document.querySelector("[data-checkout-total], .summary-total");
      window.__afafTrack("begin_checkout", {
        value: parseDzdFromText(totalEl ? totalEl.textContent : ""),
        currency: "DZD",
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", trackAutoPageEvents, { once: true });
  } else {
    trackAutoPageEvents();
  }
})();

/* ============================================================================
   AFAF EL ASLI — v9 Interactive Enhancements
   1. Noir Atelier Dark Mode Toggle (Storefront + Admin, persisted)
   2. Direct 1-Click Express COD Order on PDP (without Cart) + Sticky Bar Scroll
   3. Admin Live Storefront Copy & WhatsApp Editor (/admin/cms)
   ============================================================================ */
(function initAfafV9() {
  var THEME_KEY = "afaf_theme";

  function applyTheme(theme) {
    var normalized = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", normalized);
    var btns = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < btns.length; i += 1) {
      btns[i].setAttribute("aria-pressed", normalized === "dark" ? "true" : "false");
    }
  }

  try {
    var savedTheme = window.localStorage.getItem(THEME_KEY);
    if (savedTheme === "dark" || savedTheme === "light") {
      applyTheme(savedTheme);
    }
  } catch (_e) {}

  function getCsrfToken() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") || "" : "";
  }

  function getPageLocale() {
    var lang = (document.documentElement.getAttribute("lang") || "ar").toLowerCase();
    return lang.startsWith("fr") ? "fr" : "ar";
  }

  function formatDzd(centimes, locale) {
    var val = Math.round(Number(centimes || 0) / 100);
    var formatted = val.toLocaleString("en-US");
    return locale === "fr" ? formatted + " DA" : formatted + " د.ج";
  }

  function initThemeToggle() {
    if (window.__afafThemeInit) {
      var activeTheme = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
      applyTheme(activeTheme);
      return;
    }
    try {
      var saved = window.localStorage.getItem(THEME_KEY);
      if (saved === "dark" || saved === "light") {
        applyTheme(saved);
      }
    } catch (_e) {}

    var btns = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < btns.length; i += 1) {
      if (btns[i].getAttribute("data-theme-bound") === "1") continue;
      btns[i].setAttribute("data-theme-bound", "1");
      btns[i].addEventListener("click", function () {
        var current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
        var next = current === "dark" ? "light" : "dark";
        applyTheme(next);
        try {
          window.localStorage.setItem(THEME_KEY, next);
        } catch (_e) {}
      });
    }
  }

  function initDirectCodOrder() {
    var locale = getPageLocale();

    var scrollBtns = document.querySelectorAll("[data-scroll-direct-order]");
    for (var s = 0; s < scrollBtns.length; s += 1) {
      scrollBtns[s].addEventListener("click", function () {
        var target = document.getElementById("direct-cod-order");
        if (target && typeof target.scrollIntoView === "function") {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
          var nameInput = document.getElementById("direct-full-name");
          if (nameInput && typeof nameInput.focus === "function") {
            setTimeout(function () { nameInput.focus(); }, 320);
          }
        }
      });
    }

    var form = document.querySelector("[data-direct-cod-form]");
    if (!form) return;

    var wilayaSel = form.querySelector("[data-direct-wilaya]");
    var communeSel = form.querySelector("[data-direct-commune]");
    var qtySel = form.querySelector("[data-direct-qty]");
    var modeRadios = form.querySelectorAll("[data-direct-delivery-mode]");
    var homeFeeEl = form.querySelector("[data-direct-home-fee]");
    var deskFeeEl = form.querySelector("[data-direct-desk-fee]");
    var subtotalEl = form.querySelector("[data-direct-subtotal]");
    var deliveryEl = form.querySelector("[data-direct-delivery]");
    var totalEl = form.querySelector("[data-direct-total]");
    var submitBtn = form.querySelector("[data-direct-submit]");
    var resultBox = form.querySelector("[data-direct-result]");

    var unitPriceCentimes = parseInt(form.getAttribute("data-unit-price-centimes") || "0", 10) || 0;
    var quoteState = { homeFee: null, deskFee: null };

    function getSelectedMode() {
      for (var i = 0; i < modeRadios.length; i += 1) {
        if (modeRadios[i].checked) return modeRadios[i].value === "STOP_DESK" ? "STOP_DESK" : "HOME";
      }
      return "HOME";
    }

    function updateTotals() {
      var qty = Math.max(1, parseInt((qtySel && qtySel.value) || "1", 10) || 1);
      var sub = unitPriceCentimes * qty;
      if (subtotalEl) subtotalEl.textContent = formatDzd(sub, locale);
      var mode = getSelectedMode();
      var fee = mode === "STOP_DESK" ? quoteState.deskFee : quoteState.homeFee;
      if (typeof fee === "number" && Number.isFinite(fee)) {
        if (deliveryEl) deliveryEl.textContent = formatDzd(fee, locale);
        if (totalEl) totalEl.textContent = formatDzd(sub + fee, locale);
      } else {
        if (deliveryEl) deliveryEl.textContent = locale === "fr" ? "Choisir wilaya" : "اختاري الولاية";
        if (totalEl) totalEl.textContent = formatDzd(sub, locale);
      }
    }

    function fetchQuote() {
      var w = wilayaSel ? String(wilayaSel.value || "").trim() : "";
      var c = communeSel ? String(communeSel.value || "").trim() : "";
      if (!w || !c) {
        quoteState.homeFee = null;
        quoteState.deskFee = null;
        if (homeFeeEl) homeFeeEl.textContent = "—";
        if (deskFeeEl) deskFeeEl.textContent = "—";
        updateTotals();
        return;
      }
      fetch("/api/delivery/quotes?wilaya=" + encodeURIComponent(w) + "&commune=" + encodeURIComponent(c))
        .then(function (r) { return r.json(); })
        .then(function (data) {
          var quotes = Array.isArray(data && data.quotes) ? data.quotes : [];
          quoteState.homeFee = null;
          quoteState.deskFee = null;
          for (var i = 0; i < quotes.length; i += 1) {
            if (quotes[i].mode === "HOME") quoteState.homeFee = Number(quotes[i].feeCentimes || 0);
            if (quotes[i].mode === "STOP_DESK") quoteState.deskFee = Number(quotes[i].feeCentimes || 0);
          }
          if (homeFeeEl) homeFeeEl.textContent = quoteState.homeFee != null ? formatDzd(quoteState.homeFee, locale) : "—";
          if (deskFeeEl) deskFeeEl.textContent = quoteState.deskFee != null ? formatDzd(quoteState.deskFee, locale) : "—";
          updateTotals();
        })
        .catch(function () {
          updateTotals();
        });
    }

    if (wilayaSel) {
      wilayaSel.addEventListener("change", function () {
        var w = String(wilayaSel.value || "").trim();
        if (!communeSel) return;
        if (!w) {
          communeSel.innerHTML = '<option value="">' + (locale === "fr" ? "Choisissez d'abord la wilaya" : "اختاري الولاية أولاً") + "</option>";
          communeSel.disabled = true;
          fetchQuote();
          return;
        }
        communeSel.disabled = true;
        communeSel.innerHTML = '<option value="">' + (locale === "fr" ? "Chargement..." : "جاري تحميل البلديات...") + "</option>";
        fetch("/api/geo/communes?wilaya=" + encodeURIComponent(w))
          .then(function (r) { return r.json(); })
          .then(function (data) {
            var communes = Array.isArray(data && data.communes) ? data.communes : [];
            if (communes.length === 0) {
              communeSel.innerHTML = '<option value="">' + (locale === "fr" ? "Aucune commune" : "لا توجد بلديات") + "</option>";
              communeSel.disabled = true;
              fetchQuote();
              return;
            }
            var html = "";
            for (var i = 0; i < communes.length; i += 1) {
              var c = communes[i];
              var cName = locale === "fr" ? (c.nameFr || c.nameAr || c.code) : (c.nameAr || c.nameFr || c.code);
              html += '<option value="' + String(c.code || "").replace(/"/g, "&quot;") + '">' + String(cName).replace(/</g, "&lt;") + "</option>";
            }
            communeSel.innerHTML = html;
            communeSel.disabled = false;
            fetchQuote();
          })
          .catch(function () {
            communeSel.disabled = false;
          });
      });
    }

    if (communeSel) communeSel.addEventListener("change", fetchQuote);
    if (qtySel) qtySel.addEventListener("change", updateTotals);
    for (var r = 0; r < modeRadios.length; r += 1) {
      modeRadios[r].addEventListener("change", updateTotals);
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var variantInput = document.querySelector("[data-variant-input]");
      var variantId = variantInput ? String(variantInput.value || "").trim() : "";
      var fullName = String((form.elements.fullName && form.elements.fullName.value) || "").trim();
      var phone = String((form.elements.phone && form.elements.phone.value) || "").trim();
      var wilayaCode = wilayaSel ? String(wilayaSel.value || "").trim() : "";
      var communeCode = communeSel ? String(communeSel.value || "").trim() : "";
      var addressLine = String((form.elements.addressLine && form.elements.addressLine.value) || "").trim();
      var quantity = Math.max(1, parseInt((qtySel && qtySel.value) || "1", 10) || 1);
      var deliveryMode = getSelectedMode();

      function showResult(kind, htmlMsg) {
        if (!resultBox) return;
        resultBox.hidden = false;
        resultBox.className = "direct-cod-result direct-cod-result--" + kind;
        resultBox.innerHTML = htmlMsg;
      }

      if (!fullName || !phone || !wilayaCode || !communeCode) {
        showResult(
          "error",
          locale === "fr"
            ? "Veuillez renseigner votre nom, téléphone, wilaya et commune."
            : "يرجى إدخال الاسم الكامل ورقم الهاتف والولاية والبلدية."
        );
        return;
      }
      if (!variantId) {
        showResult(
          "error",
          locale === "fr"
            ? "Veuillez sélectionner une taille / couleur disponible."
            : "يرجى اختيار المقاس أو اللون المتوفر أولاً."
        );
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      showResult("info", locale === "fr" ? "Confirmation de votre commande en cours..." : "جاري تأكيد طلبك السريع...");

      fetch("/api/checkout/direct-order", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": getCsrfToken(),
        },
        body: JSON.stringify({
          variantId: variantId,
          quantity: quantity,
          locale: locale,
          deliveryMode: deliveryMode,
          paymentMethod: "COD",
          customer: {
            fullName: fullName,
            phone: phone,
            wilayaCode: wilayaCode,
            communeCode: communeCode,
            addressLine: addressLine || (deliveryMode === "STOP_DESK" ? "Stop Desk" : "Livraison à domicile"),
          },
        }),
      })
        .then(function (resp) {
          return resp.json().then(function (body) {
            return { ok: resp.ok, status: resp.status, body: body };
          });
        })
        .then(function (res) {
          if (!res.ok || !res.body || !res.body.order) {
            var errMsg = (res.body && (res.body.message || res.body.error)) || (locale === "fr" ? "Impossible de confirmer la commande." : "تعذر إتمام الطلب، يرجى التحقق من البيانات.");
            showResult("error", String(errMsg).replace(/</g, "&lt;"));
            if (submitBtn) submitBtn.disabled = false;
            return;
          }
          var order = res.body.order;
          var ref = String(order.orderRef || order.id || "");
          var totalDzd = order.totalCentimes != null ? formatDzd(order.totalCentimes, locale) : "";
          if (typeof window.__afafTrack === "function") {
            window.__afafTrack("purchase", {
              transaction_id: ref,
              value: Math.round(Number(order.totalCentimes || 0) / 100),
              currency: "DZD",
            });
          }
          var trackUrl = "/" + locale + "/track?ref=" + encodeURIComponent(ref);
          showResult(
            "success",
            (locale === "fr"
              ? "<strong>Commande confirmée !</strong> Référence : <code>" + ref.replace(/</g, "&lt;") + "</code>" + (totalDzd ? " · Total : " + totalDzd : "") + ' — <a href="' + trackUrl + '">Suivre ma commande</a>'
              : "<strong>تم تأكيد طلبك بنجاح!</strong> رقم الطلب: <code>" + ref.replace(/</g, "&lt;") + "</code>" + (totalDzd ? " · المجموع: " + totalDzd : "") + ' — <a href="' + trackUrl + '">تتبع الطلب</a>')
          );
          form.reset();
          if (submitBtn) submitBtn.disabled = false;
        })
        .catch(function () {
          showResult("error", locale === "fr" ? "Erreur réseau. Veuillez réessayer." : "حدث خطأ في الاتصال، يرجى المحاولة مجدداً.");
          if (submitBtn) submitBtn.disabled = false;
        });
    });
  }

  function initStorefrontCopyEditor() {
    var form = document.querySelector("[data-storefront-copy-form]");
    if (!form) return;
    var locale = getPageLocale();
    var feedback = form.querySelector("[data-storefront-copy-feedback]");
    var saveBtn = form.querySelector("[data-storefront-copy-save]");

    function showMsg(kind, text) {
      if (!feedback) return;
      feedback.hidden = false;
      feedback.className = "aw-form-feedback aw-feedback--" + kind;
      feedback.textContent = text;
    }

    fetch("/api/admin/storefront-copy", { credentials: "same-origin" })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var copy = (data && data.copy) || {};
        var keys = Object.keys(copy);
        for (var i = 0; i < keys.length; i += 1) {
          var field = form.elements[keys[i]];
          if (field && typeof copy[keys[i]] === "string") {
            field.value = copy[keys[i]];
          }
        }
      })
      .catch(function () {});

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var payload = {};
      var fields = [
        "heroEyebrowAr", "heroEyebrowFr",
        "heroHeadlineAr", "heroHeadlineFr",
        "heroSubtitleAr", "heroSubtitleFr",
        "ctaAbayasAr", "ctaAbayasFr",
        "ctaHijabsAr", "ctaHijabsFr",
        "footerTaglineAr", "footerTaglineFr",
        "whatsappNumber"
      ];
      for (var i = 0; i < fields.length; i += 1) {
        var f = form.elements[fields[i]];
        if (f) payload[fields[i]] = String(f.value || "").trim();
      }
      if (saveBtn) saveBtn.disabled = true;
      showMsg("info", locale === "fr" ? "Enregistrement en cours..." : "جاري حفظ ونشر النصوص...");
      fetch("/api/admin/storefront-copy", {
        method: "PUT",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": getCsrfToken(),
        },
        body: JSON.stringify(payload),
      })
        .then(function (r) {
          return r.json().then(function (b) { return { ok: r.ok, body: b }; });
        })
        .then(function (res) {
          if (saveBtn) saveBtn.disabled = false;
          if (!res.ok) {
            showMsg("error", (res.body && res.body.error) || (locale === "fr" ? "Échec de l'enregistrement." : "تعذر حفظ التغييرات."));
            return;
          }
          showMsg("success", locale === "fr" ? "Textes enregistrés et publiés immédiatement sur la boutique." : "تم حفظ النصوص ونشرها مباشرة على المتجر بنجاح!");
        })
        .catch(function () {
          if (saveBtn) saveBtn.disabled = false;
          showMsg("error", locale === "fr" ? "Erreur réseau." : "حدث خطأ في الاتصال.");
        });
    });
  }

  function bootV9() {
    initThemeToggle();
    initDirectCodOrder();
    initStorefrontCopyEditor();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootV9, { once: true });
  } else {
    bootV9();
  }
})();
