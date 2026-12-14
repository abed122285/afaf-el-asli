/* ==========================================================================
   AFAF EL ASLI (عفاف الأصلي) — Atelier Client Runtime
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
    if (el && el.getAttribute("data-locale")) {
      return el.getAttribute("data-locale");
    }
    var htmlLang = document.documentElement.getAttribute("lang") || "ar";
    return htmlLang.toLowerCase().indexOf("fr") === 0 ? "fr" : "ar";
  }

  function setFeedback(container, type, message) {
    if (!container) return;
    clearNode(container);
    container.className = "afa-alert " + (type === "success" ? "afa-alert-success" : type === "warning" ? "afa-alert-warning" : "afa-alert-error");
    var span = document.createElement("span");
    span.textContent = message;
    container.appendChild(span);
    container.removeAttribute("hidden");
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
    }).then(function (response) {
      return response
        .text()
        .then(function (raw) {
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
    var checkboxes = form.querySelectorAll('input[type="checkbox"]');
    for (var i = 0; i < checkboxes.length; i += 1) {
      var cb = checkboxes[i];
      if (cb.name) {
        out[cb.name] = Boolean(cb.checked);
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------------
     2. Storefront: Smart Search Autocomplete ([data-search-input])
     ------------------------------------------------------------------------ */

  function initSearchAutocomplete() {
    var inputs = document.querySelectorAll("[data-search-input]");
    for (var i = 0; i < inputs.length; i += 1) {
      (function (input) {
        var wrapper = input.closest(".afa-search") || input.parentElement;
        var dropdownId = input.getAttribute("data-search-target") || input.getAttribute("aria-controls");
        var dropdown = dropdownId
          ? document.getElementById(dropdownId)
          : wrapper && wrapper.querySelector("[data-search-results]");
        if (!dropdown) return;

        var timer = null;
        var lastQuery = "";

        function closeDropdown() {
          dropdown.classList.remove("is-open");
          input.setAttribute("aria-expanded", "false");
        }

        function renderSuggestions(items, locale) {
          clearNode(dropdown);
          if (!items || items.length === 0) {
            var empty = document.createElement("div");
            empty.className = "afa-search-empty";
            empty.textContent = locale === "fr" ? "Aucun résultat trouvé" : "لا توجد نتائج مطابقة";
            dropdown.appendChild(empty);
          } else {
            for (var j = 0; j < items.length; j += 1) {
              var item = items[j];
              var link = document.createElement("a");
              link.className = "afa-search-item";
              link.setAttribute("role", "option");
              link.setAttribute("href", item.url || (item.slug ? "/products/" + encodeURIComponent(item.slug) : "#"));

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
     3. Storefront: PDP Variant Selector, Add-to-Cart & Add-to-Wishlist
     ------------------------------------------------------------------------ */

  function initPdpInteractions() {
    var variantButtons = document.querySelectorAll("[data-variant-btn]");
    for (var i = 0; i < variantButtons.length; i += 1) {
      variantButtons[i].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var scope = btn.closest("[data-pdp-root]") || document;
        var groupName = btn.getAttribute("data-variant-group");
        var siblings = groupName
          ? scope.querySelectorAll('[data-variant-btn][data-variant-group="' + groupName + '"]')
          : scope.querySelectorAll("[data-variant-btn]");

        for (var j = 0; j < siblings.length; j += 1) {
          siblings[j].classList.remove("is-active");
          siblings[j].setAttribute("aria-pressed", "false");
        }
        btn.classList.add("is-active");
        btn.setAttribute("aria-pressed", "true");

        var variantId = btn.getAttribute("data-variant-id");
        var variantInput = scope.querySelector("[data-variant-input]") || scope.querySelector('input[name="variantId"]');
        if (variantInput && variantId) {
          variantInput.value = variantId;
        }

        var priceAttr = btn.getAttribute("data-price");
        var priceTarget = scope.querySelector("[data-variant-price]");
        if (priceTarget && priceAttr) {
          priceTarget.textContent = priceAttr;
        }

        var stockAttr = btn.getAttribute("data-stock");
        var stockLabel = btn.getAttribute("data-stock-label");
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
      });
    }

    var cartBtns = document.querySelectorAll("[data-add-to-cart]");
    for (var c = 0; c < cartBtns.length; c += 1) {
      cartBtns[c].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var scope = btn.closest("[data-pdp-root]") || document;
        var variantInput = scope.querySelector("[data-variant-input]") || scope.querySelector('input[name="variantId"]');
        var qtyInput = scope.querySelector("[data-qty-input]") || scope.querySelector('input[name="quantity"]');
        var feedback = scope.querySelector("[data-pdp-feedback]") || scope.querySelector("[data-form-feedback]");
        var variantId = btn.getAttribute("data-variant-id") || (variantInput ? variantInput.value : "");
        var quantity = qtyInput ? Math.max(1, Number(qtyInput.value) || 1) : 1;
        var locale = getLocale(btn);

        if (!variantId) {
          setFeedback(feedback, "warning", locale === "fr" ? "Veuillez choisir une variante." : "يرجى اختيار المقاس أو اللون أولاً.");
          return;
        }

        btn.disabled = true;
        apiFetch("/api/cart/items", {
          method: "POST",
          body: { variantId: variantId, quantity: quantity, locale: locale },
        })
          .then(function (res) {
            if (!res.ok) {
              setFeedback(feedback, "error", res.error || "CART_ERROR");
              return;
            }
            var countNodes = document.querySelectorAll("[data-cart-count]");
            var totalQty = (res.data && (res.data.itemCount || res.data.totalQuantity)) || null;
            if (totalQty !== null) {
              for (var k = 0; k < countNodes.length; k += 1) {
                countNodes[k].textContent = String(totalQty);
              }
            }
            setFeedback(feedback, "success", locale === "fr" ? "Article ajouté au panier." : "تمت إضافة القطعة إلى السلة.");
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }

    var wishlistBtns = document.querySelectorAll("[data-add-to-wishlist]");
    for (var w = 0; w < wishlistBtns.length; w += 1) {
      wishlistBtns[w].addEventListener("click", function (ev) {
        var btn = ev.currentTarget;
        var scope = btn.closest("[data-pdp-root]") || document;
        var variantInput = scope.querySelector("[data-variant-input]") || scope.querySelector('input[name="variantId"]');
        var feedback = scope.querySelector("[data-pdp-feedback]") || scope.querySelector("[data-form-feedback]");
        var productId = btn.getAttribute("data-product-id") || "";
        var variantId = btn.getAttribute("data-variant-id") || (variantInput ? variantInput.value : null);
        var locale = getLocale(btn);

        btn.disabled = true;
        apiFetch("/api/wishlist/items", {
          method: "POST",
          body: { productId: productId, variantId: variantId || null, locale: locale },
        })
          .then(function (res) {
            if (!res.ok) {
              setFeedback(feedback, "error", res.error || "WISHLIST_ERROR");
              return;
            }
            var countNodes = document.querySelectorAll("[data-wishlist-count]");
            var wlCount = res.data && res.data.wishlist && Array.isArray(res.data.wishlist.items)
              ? res.data.wishlist.items.length
              : null;
            if (wlCount !== null) {
              for (var k = 0; k < countNodes.length; k += 1) {
                countNodes[k].textContent = String(wlCount);
              }
            }
            setFeedback(feedback, "success", locale === "fr" ? "Ajouté aux favoris." : "تم الحفظ في قائمة الأمنيات.");
          })
          .finally(function () {
            btn.disabled = false;
          });
      });
    }
  }

  /* ------------------------------------------------------------------------
     4. Storefront: Interactive 360° Viewer ([data-viewer-360])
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
     5. Storefront: Checkout Wilaya -> Commune, Delivery Quote & COD Submit
     ------------------------------------------------------------------------ */

  function initCheckoutFlow() {
    var form = document.querySelector("[data-checkout-form]") || document.getElementById("afaf-checkout-form");
    if (!form) return;

    var wilayaSelect = form.querySelector("[data-wilaya-select]") || form.querySelector('select[name="wilayaCode"]');
    var communeSelect = form.querySelector("[data-commune-select]") || form.querySelector('select[name="communeCode"]');
    var quoteContainer = document.querySelector("[data-delivery-quote]");
    var feeOutput = document.querySelector("[data-delivery-fee]");
    var totalOutput = document.querySelector("[data-order-total]");
    var feedback = form.querySelector("[data-form-feedback]") || document.querySelector("[data-checkout-feedback]");
    var locale = getLocale(form);

    function populateCommunes(wilayaCode) {
      if (!communeSelect) return;
      clearNode(communeSelect);
      var placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = locale === "fr" ? "Sélectionner une commune..." : "اختر البلدية...";
      communeSelect.appendChild(placeholder);

      if (!wilayaCode) {
        communeSelect.disabled = true;
        return;
      }

      communeSelect.disabled = true;
      var url = "/api/geo/communes?wilaya=" + encodeURIComponent(wilayaCode) + "&wilayaCode=" + encodeURIComponent(wilayaCode);
      apiFetch(url).then(function (res) {
        if (!res.ok) return;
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
            setFeedback(quoteContainer, "warning", res.error || "DELIVERY_QUOTE_UNAVAILABLE");
          }
          return;
        }
        var quotes = res.data.quotes || res.data.options || [];
        var selectedFee = res.data.feeDzd != null ? Number(res.data.feeDzd) : (quotes[0] && Number(quotes[0].feeDzd || quotes[0].priceDzd)) || 0;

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
            setFeedback(feedback, "error", res.error || "CHECKOUT_ERROR");
            return;
          }
          setFeedback(
            feedback,
            "success",
            locale === "fr" ? "Commande confirmée avec succès." : "تم تأكيد طلبك بنجاح."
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
     6. Storefront & Staff: Auth Forms ([data-auth-form])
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
          var endpoint = form.getAttribute("data-auth-endpoint") || form.getAttribute("action") || "/api/customer/auth/login";
          if (allowedEndpoints.indexOf(endpoint) === -1 && endpoint.indexOf("/api/") !== 0) {
            return;
          }
          var feedback = form.querySelector("[data-form-feedback]");
          var submitBtn = form.querySelector('[type="submit"]');
          var payload = formToJson(form);
          var locale = getLocale(form);
          if (!payload.locale) payload.locale = locale;

          if (submitBtn) submitBtn.disabled = true;
          apiFetch(endpoint, { method: "POST", body: payload })
            .then(function (res) {
              if (!res.ok) {
                setFeedback(feedback, "error", res.error || "AUTH_FAILED");
                return;
              }
              if (res.data && res.data.csrfToken) {
                updateCsrfMeta(res.data.csrfToken);
              }
              setFeedback(
                feedback,
                "success",
                (res.data && res.data.message) ||
                  (locale === "fr" ? "Opération réussie." : "تمت العملية بنجاح.")
              );
              var redirect = (res.data && res.data.redirectUrl) || form.getAttribute("data-redirect");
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
  }

  /* ------------------------------------------------------------------------
     7. Admin: Multi-Image Drag-and-Drop Uploader ([data-media-dropzone])
     ------------------------------------------------------------------------ */

  function initMediaDropzones() {
    var zones = document.querySelectorAll("[data-media-dropzone]");
    for (var i = 0; i < zones.length; i += 1) {
      (function (zone) {
        var scope = zone.parentElement || document;
        var input = zone.querySelector("[data-media-input]") || zone.querySelector('input[type="file"]');
        var preview = scope.querySelector("[data-media-preview]");
        var slot360 = scope.querySelector("[data-media-360-slot]");
        var manifestInput = scope.querySelector("[data-media-manifest]");
        var locale = getLocale(zone);

        var mediaItems = [];
        var coverIndex = 0;
        var model360Name = "";

        function syncManifest() {
          if (!manifestInput) return;
          var summary = {
            coverIndex: coverIndex,
            model360: model360Name || null,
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
                var tile = document.createElement("div");
                tile.className = "afa-media-tile" + (index === coverIndex ? " is-cover" : "");

                var img = document.createElement("img");
                img.setAttribute("src", entry.url);
                img.setAttribute("alt", entry.file.name);
                tile.appendChild(img);

                if (index === coverIndex) {
                  var badge = document.createElement("span");
                  badge.className = "afa-media-cover-badge";
                  badge.textContent = locale === "fr" ? "Couverture" : "الغلاف الرئيسي";
                  tile.appendChild(badge);
                }

                var actions = document.createElement("div");
                actions.className = "afa-media-actions";

                var coverBtn = document.createElement("button");
                coverBtn.type = "button";
                coverBtn.className = "afa-btn afa-btn-ghost";
                coverBtn.setAttribute("data-media-set-cover", String(index));
                coverBtn.textContent = locale === "fr" ? "Définir couverture" : "تعيين كغلاف";
                coverBtn.addEventListener("click", function () {
                  coverIndex = index;
                  renderPreview();
                });

                var removeBtn = document.createElement("button");
                removeBtn.type = "button";
                removeBtn.className = "afa-btn afa-btn-ghost";
                removeBtn.textContent = locale === "fr" ? "Retirer" : "حذف";
                removeBtn.addEventListener("click", function () {
                  URL.revokeObjectURL(entry.url);
                  mediaItems.splice(index, 1);
                  if (coverIndex >= mediaItems.length) coverIndex = 0;
                  renderPreview();
                });

                actions.appendChild(coverBtn);
                actions.appendChild(removeBtn);
                tile.appendChild(actions);
                preview.appendChild(tile);
              })(mediaItems[idx], idx);
            }
          }

          if (slot360) {
            clearNode(slot360);
            var label = document.createElement("span");
            label.textContent = model360Name
              ? (locale === "fr" ? "Fichier 360° / .GLB chargé : " : "ملف 360° / .GLB جاهز: ") + model360Name
              : (locale === "fr" ? "Emplacement 360° / .GLB — aucun modèle chargé" : "خانة العرض 360° / .GLB — لم يتم رفع ملف بعد");
            slot360.appendChild(label);
          }

          syncManifest();
        }

        function handleFiles(fileList) {
          if (!fileList) return;
          for (var f = 0; f < fileList.length; f += 1) {
            var file = fileList[f];
            var lower = file.name.toLowerCase();
            if (lower.endsWith(".glb") || lower.endsWith(".gltf")) {
              model360Name = file.name;
            } else if (file.type && file.type.indexOf("image/") === 0) {
              mediaItems.push({ file: file, url: URL.createObjectURL(file) });
            }
          }
          renderPreview();
        }

        zone.addEventListener("click", function (ev) {
          if (input && ev.target !== input) {
            input.click();
          }
        });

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
          });
        }

        renderPreview();
      })(zones[i]);
    }
  }

  /* ------------------------------------------------------------------------
     8. Admin: Generic Async Form Handler ([data-admin-form])
     ------------------------------------------------------------------------ */

  function initAdminForms() {
    var forms = document.querySelectorAll("[data-admin-form]");
    for (var i = 0; i < forms.length; i += 1) {
      (function (form) {
        form.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var endpoint = form.getAttribute("action");
          if (!endpoint) return;
          var method = (form.getAttribute("data-method") || form.getAttribute("method") || "POST").toUpperCase();
          var feedback = form.querySelector("[data-form-feedback]");
          var submitBtn = form.querySelector('[type="submit"]');
          var payload = formToJson(form);
          var locale = getLocale(form);

          if (submitBtn) submitBtn.disabled = true;
          apiFetch(endpoint, { method: method, body: payload })
            .then(function (res) {
              if (!res.ok) {
                setFeedback(feedback, "error", res.error || "ADMIN_SAVE_FAILED");
                return;
              }
              setFeedback(
                feedback,
                "success",
                (res.data && res.data.message) ||
                  (locale === "fr" ? "Modifications enregistrées." : "تم حفظ التغييرات بنجاح.")
              );
              if (form.getAttribute("data-reload") === "true") {
                window.location.reload();
              }
            })
            .finally(function () {
              if (submitBtn) submitBtn.disabled = false;
            });
        });
      })(forms[i]);
    }
  }

  /* ------------------------------------------------------------------------
     9. Admin: Slide-Over Drawer ([data-drawer-open], [data-drawer-close])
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
     10. Storefront: Sticky Mobile PDP CTA Bar (.pdp-sticky-bar)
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

  function init() {
    initSearchAutocomplete();
    initPdpInteractions();
    initStickyPdpBar();
    initViewer360();
    initCheckoutFlow();
    initAuthForms();
    initMediaDropzones();
    initAdminForms();
    initDrawers();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.AtelierClient = {
    getCsrfToken: getCsrfToken,
    apiFetch: apiFetch,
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
