/**
 * AFAF EL ASLI — PostgreSQL Stateless Serverless Persistence Handlers (Migration 0009)
 *
 * Backs all previously in-memory runtime state with Supabase PostgreSQL 17:
 * - Catalog, translations, variants, live inventory & product media hydration/sync
 * - Customer account registration & lookup
 * - Guest & Customer Cart persistence (`carts` + `cart_items`)
 * - Guest & Customer Wishlist persistence (`wishlists` + `wishlist_items`)
 * - Distributed session & staff privilege revocation (`revoked_sessions`, `revoked_actors`)
 * - Atomic distributed rate limiting (`rate_limit_buckets`)
 */
import crypto from "node:crypto";
import { normalizeUuid, withTransaction } from "./pg-utils.mjs";

export async function handleStatelessStore(command, payload, pool) {
  switch (command) {
    // -------------------------------------------------------------------------
    // 1. Catalog, Variants, Live Inventory & Media Hydration / Sync
    // -------------------------------------------------------------------------
    case "catalog_list_all": {
      const [prodRes, trRes, varRes, mediaRes] = await Promise.all([
        pool.query(
          `SELECT p.id, p.slug, p.status, p.base_price_centimes, p.currency_code,
                  p.has_verified_details, p.created_at, p.updated_at, c.slug AS category_slug
           FROM products p
           JOIN categories c ON c.id = p.category_id
           ORDER BY p.created_at ASC`,
        ),
        pool.query(
          `SELECT product_id, locale, name, short_description, description,
                  fabric_details, care_instructions, search_normalized
           FROM product_translations`,
        ),
        pool.query(
          `SELECT pv.id, pv.product_id, pv.sku, pv.color_code, pv.color_hex,
                  pv.color_name_ar, pv.color_name_fr, pv.abaya_size, pv.attributes_json,
                  pv.price_override_centimes, pv.is_active,
                  COALESCE(vi.on_hand, 0) AS on_hand,
                  COALESCE(vi.reserved, 0) AS reserved,
                  COALESCE(vi.low_stock_threshold, 3) AS low_stock_threshold
           FROM product_variants pv
           LEFT JOIN variant_inventory vi ON vi.variant_id = pv.id
           WHERE pv.is_active = TRUE
           ORDER BY pv.created_at ASC`,
        ),
        pool.query(
          `SELECT id, product_id, color_code, media_type, storage_key,
                  alt_ar, alt_fr, sort_order, is_verified_authentic, created_at
           FROM product_media
           ORDER BY sort_order ASC, created_at ASC`,
        ),
      ]);

      const trByProd = new Map();
      for (const row of trRes.rows) {
        if (!trByProd.has(row.product_id)) trByProd.set(row.product_id, {});
        trByProd.get(row.product_id)[row.locale] = {
          name: row.name,
          shortDescription: row.short_description || "",
          description: row.description || "",
          fabricDetails: row.fabric_details || null,
          careInstructions: row.care_instructions || null,
          searchNormalized: row.search_normalized || "",
        };
      }

      const varsByProd = new Map();
      for (const row of varRes.rows) {
        if (!varsByProd.has(row.product_id)) varsByProd.set(row.product_id, []);
        let attrs = {};
        if (row.attributes_json && typeof row.attributes_json === "object") {
          attrs = row.attributes_json;
        } else if (typeof row.attributes_json === "string") {
          try {
            attrs = JSON.parse(row.attributes_json);
          } catch {
            attrs = {};
          }
        }
        varsByProd.get(row.product_id).push({
          id: row.id,
          sku: row.sku,
          colorCode: row.color_code,
          colorHex: row.color_hex || null,
          colorNameAr: row.color_name_ar || "",
          colorNameFr: row.color_name_fr || "",
          abayaSize: row.abaya_size === null || row.abaya_size === undefined ? null : Number(row.abaya_size),
          attributes: attrs,
          priceOverrideCentimes:
            row.price_override_centimes === null || row.price_override_centimes === undefined
              ? null
              : Number(row.price_override_centimes),
          isActive: row.is_active !== false,
          onHand: Number(row.on_hand || 0),
          reserved: Number(row.reserved || 0),
          lowStockThreshold: Number(row.low_stock_threshold ?? 3),
        });
      }

      const mediaByProd = new Map();
      for (const row of mediaRes.rows) {
        if (!mediaByProd.has(row.product_id)) mediaByProd.set(row.product_id, []);
        const rawStorageKey = String(row.storage_key || "");
        const isEmbeddedDataUrl = /^data:image\/(?:jpeg|png|webp);base64,/i.test(rawStorageKey);
        const publicUrl = isEmbeddedDataUrl ? `/api/media/${row.id}` : rawStorageKey;
        const mimeMatch = isEmbeddedDataUrl ? rawStorageKey.match(/^data:(image\/(?:jpeg|png|webp));base64,/i) : null;
        mediaByProd.get(row.product_id).push({
          id: row.id,
          productId: row.product_id,
          colorCode: row.color_code || null,
          mediaType: row.media_type,
          url: publicUrl,
          storageKey: publicUrl,
          ...(isEmbeddedDataUrl ? { imageDataUrl: rawStorageKey, mimeType: mimeMatch ? mimeMatch[1].toLowerCase() : null } : {}),
          altAr: row.alt_ar || "",
          altFr: row.alt_fr || "",
          sortOrder: Number(row.sort_order || 0),
          isVerifiedAuthentic: Boolean(row.is_verified_authentic),
          createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
        });
      }

      const products = prodRes.rows.map((p) => {
        const trs = trByProd.get(p.id) || {};
        return {
          id: p.id,
          slug: p.slug,
          categorySlug: p.category_slug,
          status: p.status,
          basePriceCentimes: Number(p.base_price_centimes),
          currencyCode: p.currency_code || "DZD",
          hasVerifiedDetails: Boolean(p.has_verified_details),
          translations: {
            ar: trs.ar || { name: p.slug, shortDescription: "", description: "" },
            fr: trs.fr || { name: p.slug, shortDescription: "", description: "" },
          },
          variants: varsByProd.get(p.id) || [],
          media: mediaByProd.get(p.id) || [],
          createdAt: p.created_at instanceof Date ? p.created_at.toISOString() : p.created_at,
          updatedAt: p.updated_at instanceof Date ? p.updated_at.toISOString() : p.updated_at,
        };
      });

      return { products };
    }

    case "catalog_sync_product_variants": {
      const p = payload.product;
      if (!p || !p.id) return { ok: false };
      const prodId = normalizeUuid(p.id);
      const catId = normalizeUuid(`cat-${p.categorySlug}`);
      return withTransaction(pool, async (client) => {
        if (p.categorySlug) {
          await client.query(
            `INSERT INTO categories (id, slug, sort_order, is_active)
             VALUES ($1, $2, 0, TRUE)
             ON CONFLICT (slug) DO NOTHING`,
            [catId, p.categorySlug],
          );
          const catRow = await client.query("SELECT id FROM categories WHERE slug = $1", [p.categorySlug]);
          const resolvedCatId = catRow.rows[0]?.id;
          if (resolvedCatId) {
            await client.query(
              `UPDATE products
               SET category_id = $2,
                   status = $3,
                   base_price_centimes = $4,
                   has_verified_details = $5,
                   updated_at = NOW()
               WHERE id = $1`,
              [prodId, resolvedCatId, p.status, p.basePriceCentimes, Boolean(p.hasVerifiedDetails)],
            );
          }
        }

        const activeVariantIds = [];
        for (const v of p.variants || []) {
          const varId = normalizeUuid(v.id || crypto.randomUUID());
          activeVariantIds.push(varId);
          await client.query(
            `INSERT INTO product_variants
               (id, product_id, sku, color_code, color_hex, color_name_ar, color_name_fr, abaya_size, attributes_json, price_override_centimes, is_active)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             ON CONFLICT (id) DO UPDATE SET
               sku = EXCLUDED.sku,
               color_code = EXCLUDED.color_code,
               color_hex = EXCLUDED.color_hex,
               color_name_ar = EXCLUDED.color_name_ar,
               color_name_fr = EXCLUDED.color_name_fr,
               abaya_size = EXCLUDED.abaya_size,
               attributes_json = EXCLUDED.attributes_json,
               price_override_centimes = EXCLUDED.price_override_centimes,
               is_active = EXCLUDED.is_active`,
            [
              varId,
              prodId,
              v.sku,
              v.colorCode || "",
              v.colorHex || null,
              v.colorNameAr || "",
              v.colorNameFr || "",
              v.abayaSize ?? null,
              JSON.stringify(v.attributes || {}),
              v.priceOverrideCentimes ?? null,
              v.isActive !== false,
            ],
          );
          await client.query(
            `INSERT INTO variant_inventory (variant_id, on_hand, reserved)
             VALUES ($1, $2, $3)
             ON CONFLICT (variant_id) DO UPDATE SET
               on_hand = EXCLUDED.on_hand,
               reserved = EXCLUDED.reserved`,
            [varId, Number(v.onHand || 0), Number(v.reserved || 0)],
          );
        }

        if (activeVariantIds.length > 0) {
          await client.query(
            `UPDATE product_variants
             SET is_active = FALSE
             WHERE product_id = $1 AND NOT (id = ANY($2::uuid[]))`,
            [prodId, activeVariantIds],
          );
        } else {
          await client.query(
            `UPDATE product_variants
             SET is_active = FALSE
             WHERE product_id = $1`,
            [prodId],
          );
        }
        return { ok: true, activeVariantCount: activeVariantIds.length };
      });
    }

    case "catalog_sync_media": {
      const prodId = normalizeUuid(payload.productId);
      const m = payload.media || {};
      const mediaId = normalizeUuid(m.id || crypto.randomUUID());
      const persistedStorageKey =
        typeof m.imageDataUrl === "string" && m.imageDataUrl.startsWith("data:image/")
          ? m.imageDataUrl
          : m.storageKey || m.url || "";
      await pool.query(
        `INSERT INTO product_media
           (id, product_id, color_code, media_type, storage_key, alt_ar, alt_fr, sort_order, is_verified_authentic)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           color_code = EXCLUDED.color_code,
           media_type = EXCLUDED.media_type,
           storage_key = EXCLUDED.storage_key,
           alt_ar = EXCLUDED.alt_ar,
           alt_fr = EXCLUDED.alt_fr,
           sort_order = EXCLUDED.sort_order,
           is_verified_authentic = EXCLUDED.is_verified_authentic`,
        [
          mediaId,
          prodId,
          m.colorCode || null,
          m.mediaType || "IMAGE",
          persistedStorageKey,
          m.altAr || "",
          m.altFr || "",
          Number(m.sortOrder || 0),
          Boolean(m.isVerifiedAuthentic),
        ],
      );
      return { ok: true, id: mediaId };
    }

    case "catalog_get_media_by_id": {
      const rawId = String(payload.mediaId || "").trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId)) {
        return { media: null };
      }
      const res = await pool.query(
        `SELECT id, product_id, color_code, media_type, storage_key, alt_ar, alt_fr, sort_order, is_verified_authentic, created_at
         FROM product_media
         WHERE id = $1
         LIMIT 1`,
        [rawId],
      );
      if (res.rowCount === 0) return { media: null };
      const row = res.rows[0];
      const rawStorageKey = String(row.storage_key || "");
      const isEmbeddedDataUrl = /^data:image\/(?:jpeg|png|webp);base64,/i.test(rawStorageKey);
      const publicUrl = isEmbeddedDataUrl ? `/api/media/${row.id}` : rawStorageKey;
      const mimeMatch = isEmbeddedDataUrl ? rawStorageKey.match(/^data:(image\/(?:jpeg|png|webp));base64,/i) : null;
      return {
        media: {
          id: row.id,
          productId: row.product_id,
          colorCode: row.color_code || null,
          mediaType: row.media_type,
          url: publicUrl,
          storageKey: publicUrl,
          imageDataUrl: isEmbeddedDataUrl ? rawStorageKey : null,
          mimeType: mimeMatch ? mimeMatch[1].toLowerCase() : null,
          altAr: row.alt_ar || "",
          altFr: row.alt_fr || "",
          sortOrder: Number(row.sort_order || 0),
          isVerifiedAuthentic: Boolean(row.is_verified_authentic),
          createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
        },
      };
    }

    // -------------------------------------------------------------------------
    // 2. Customer Accounts (Registration & Cross-Instance Lookup)
    // -------------------------------------------------------------------------
    case "customer_get_by_email": {
      const email = String(payload.email || "").trim().toLowerCase();
      if (!email) return { customer: null };
      const res = await pool.query(
        `SELECT id, email, phone_e164, full_name, password_hash, preferred_locale, is_active, created_at
         FROM customers
         WHERE LOWER(email) = $1
         LIMIT 1`,
        [email],
      );
      if (res.rowCount === 0) return { customer: null };
      const r = res.rows[0];
      return {
        customer: {
          id: r.id,
          email: r.email,
          phoneE164: r.phone_e164 || null,
          fullName: r.full_name,
          passwordHash: r.password_hash || null,
          preferredLocale: r.preferred_locale || "ar",
          isActive: r.is_active !== false,
          createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
        },
      };
    }

    case "customer_get_by_id": {
      const cid = normalizeUuid(payload.customerId);
      const res = await pool.query(
        `SELECT id, email, phone_e164, full_name, password_hash, preferred_locale, is_active, created_at
         FROM customers
         WHERE id = $1
         LIMIT 1`,
        [cid],
      );
      if (res.rowCount === 0) return { customer: null };
      const r = res.rows[0];
      return {
        customer: {
          id: r.id,
          email: r.email,
          phoneE164: r.phone_e164 || null,
          fullName: r.full_name,
          passwordHash: r.password_hash || null,
          preferredLocale: r.preferred_locale || "ar",
          isActive: r.is_active !== false,
          createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
        },
      };
    }

    case "customer_create_tx": {
      return withTransaction(pool, async (client) => {
        const c = payload.customer || {};
        const email = String(c.email || "").trim().toLowerCase();
        const existing = await client.query("SELECT id FROM customers WHERE LOWER(email) = $1 LIMIT 1", [email]);
        if (existing.rowCount > 0) {
          return { error: "EMAIL_ALREADY_REGISTERED", statusCode: 409 };
        }
        const cid = normalizeUuid(c.id || crypto.randomUUID());
        await client.query(
          `INSERT INTO customers (id, email, phone_e164, full_name, password_hash, preferred_locale, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            cid,
            email,
            c.phoneE164 || null,
            c.fullName || email,
            c.passwordHash || null,
            c.preferredLocale === "fr" ? "fr" : "ar",
            c.isActive !== false,
          ],
        );
        return {
          ok: true,
          customer: {
            id: cid,
            email,
            phoneE164: c.phoneE164 || null,
            fullName: c.fullName || email,
            passwordHash: c.passwordHash || null,
            preferredLocale: c.preferredLocale === "fr" ? "fr" : "ar",
            isActive: c.isActive !== false,
          },
        };
      });
    }

    // -------------------------------------------------------------------------
    // 3. Stateless Cart Persistence (`carts` + `cart_items`)
    // -------------------------------------------------------------------------
    case "cart_load_state": {
      const customerId = payload.customerId ? normalizeUuid(payload.customerId) : null;
      const guestToken = payload.guestToken ? String(payload.guestToken) : null;
      if (!customerId && !guestToken) return { cart: null };

      const cartRes = customerId
        ? await pool.query(
            `SELECT id, customer_id, guest_token, status, locale, merged_into_cart_id, merged_at, created_at, updated_at
             FROM carts
             WHERE customer_id = $1 AND status = 'ACTIVE'
             LIMIT 1`,
            [customerId],
          )
        : await pool.query(
            `SELECT id, customer_id, guest_token, status, locale, merged_into_cart_id, merged_at, created_at, updated_at
             FROM carts
             WHERE guest_token = $1 AND status = 'ACTIVE'
             LIMIT 1`,
            [guestToken],
          );

      if (cartRes.rowCount === 0) return { cart: null };
      const c = cartRes.rows[0];
      const itemsRes = await pool.query(
        `SELECT variant_id, quantity, added_at
         FROM cart_items
         WHERE cart_id = $1
         ORDER BY added_at ASC`,
        [c.id],
      );
      return {
        cart: {
          id: c.id,
          customerId: c.customer_id || null,
          guestToken: c.guest_token || null,
          status: c.status,
          locale: c.locale || "ar",
          items: itemsRes.rows.map((i) => ({
            variantId: i.variant_id,
            quantity: Number(i.quantity),
            addedAt: i.added_at instanceof Date ? i.added_at.toISOString() : i.added_at,
          })),
          mergedIntoCartId: c.merged_into_cart_id || null,
          mergedAt: c.merged_at instanceof Date ? c.merged_at.toISOString() : c.merged_at,
          createdAt: c.created_at instanceof Date ? c.created_at.toISOString() : c.created_at,
          updatedAt: c.updated_at instanceof Date ? c.updated_at.toISOString() : c.updated_at,
        },
      };
    }

    case "cart_save_state": {
      return withTransaction(pool, async (client) => {
        const cart = payload.cart;
        if (!cart) return { ok: true };
        const cartId = normalizeUuid(cart.id);
        const customerId = cart.customerId ? normalizeUuid(cart.customerId) : null;
        const guestToken = customerId ? null : cart.guestToken || null;
        if (!customerId && !guestToken) return { ok: false };

        await client.query(
          `INSERT INTO carts (id, customer_id, guest_token, status, locale, merged_into_cart_id, merged_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
           ON CONFLICT (id) DO UPDATE SET
             status = EXCLUDED.status,
             locale = EXCLUDED.locale,
             merged_into_cart_id = EXCLUDED.merged_into_cart_id,
             merged_at = EXCLUDED.merged_at,
             updated_at = NOW()`,
          [
            cartId,
            customerId,
            guestToken,
            cart.status || "ACTIVE",
            cart.locale === "fr" ? "fr" : "ar",
            cart.mergedIntoCartId ? normalizeUuid(cart.mergedIntoCartId) : null,
            cart.mergedAt || null,
          ],
        );

        await client.query("DELETE FROM cart_items WHERE cart_id = $1", [cartId]);
        for (const item of cart.items || []) {
          await client.query(
            `INSERT INTO cart_items (id, cart_id, variant_id, quantity, added_at)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
            [
              crypto.randomUUID(),
              cartId,
              normalizeUuid(item.variantId),
              Number(item.quantity),
              item.addedAt || new Date().toISOString(),
            ],
          );
        }
        return { ok: true, cartId };
      });
    }

    // -------------------------------------------------------------------------
    // 4. Stateless Wishlist Persistence (`wishlists` + `wishlist_items`)
    // -------------------------------------------------------------------------
    case "wishlist_load_state": {
      const customerId = payload.customerId ? normalizeUuid(payload.customerId) : null;
      const guestToken = payload.guestToken ? String(payload.guestToken) : null;
      if (!customerId && !guestToken) return { wishlist: null };

      const wlRes = customerId
        ? await pool.query(
            `SELECT id, customer_id, guest_token, status, merged_into_wishlist_id, merged_at, created_at
             FROM wishlists
             WHERE customer_id = $1 AND status = 'ACTIVE'
             LIMIT 1`,
            [customerId],
          )
        : await pool.query(
            `SELECT id, customer_id, guest_token, status, merged_into_wishlist_id, merged_at, created_at
             FROM wishlists
             WHERE guest_token = $1 AND status = 'ACTIVE'
             LIMIT 1`,
            [guestToken],
          );

      if (wlRes.rowCount === 0) return { wishlist: null };
      const w = wlRes.rows[0];
      const itemsRes = await pool.query(
        `SELECT product_id, variant_id, created_at
         FROM wishlist_items
         WHERE wishlist_id = $1
         ORDER BY created_at ASC`,
        [w.id],
      );
      return {
        wishlist: {
          id: w.id,
          customerId: w.customer_id || null,
          guestToken: w.guest_token || null,
          status: w.status,
          items: itemsRes.rows.map((i) => ({
            productId: i.product_id,
            variantId: i.variant_id || null,
            addedAt: i.created_at instanceof Date ? i.created_at.toISOString() : i.created_at,
          })),
          mergedIntoWishlistId: w.merged_into_wishlist_id || null,
          mergedAt: w.merged_at instanceof Date ? w.merged_at.toISOString() : w.merged_at,
          createdAt: w.created_at instanceof Date ? w.created_at.toISOString() : w.created_at,
        },
      };
    }

    case "wishlist_save_state": {
      return withTransaction(pool, async (client) => {
        const wl = payload.wishlist;
        if (!wl) return { ok: true };
        const wlId = normalizeUuid(wl.id);
        const customerId = wl.customerId ? normalizeUuid(wl.customerId) : null;
        const guestToken = customerId ? null : wl.guestToken || null;
        if (!customerId && !guestToken) return { ok: false };

        await client.query(
          `INSERT INTO wishlists (id, customer_id, guest_token, status, merged_into_wishlist_id, merged_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO UPDATE SET
             status = EXCLUDED.status,
             merged_into_wishlist_id = EXCLUDED.merged_into_wishlist_id,
             merged_at = EXCLUDED.merged_at`,
          [
            wlId,
            customerId,
            guestToken,
            wl.status || "ACTIVE",
            wl.mergedIntoWishlistId ? normalizeUuid(wl.mergedIntoWishlistId) : null,
            wl.mergedAt || null,
          ],
        );

        await client.query("DELETE FROM wishlist_items WHERE wishlist_id = $1", [wlId]);
        for (const item of wl.items || []) {
          await client.query(
            `INSERT INTO wishlist_items (id, wishlist_id, product_id, variant_id, created_at)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT DO NOTHING`,
            [
              crypto.randomUUID(),
              wlId,
              normalizeUuid(item.productId),
              item.variantId ? normalizeUuid(item.variantId) : null,
              item.addedAt || new Date().toISOString(),
            ],
          );
        }
        return { ok: true, wishlistId: wlId };
      });
    }

    // -------------------------------------------------------------------------
    // 5. Distributed Session & Staff Privilege Revocation
    // -------------------------------------------------------------------------
    case "session_revoke_tx": {
      const sid = String(payload.sessionId || "").trim();
      if (!sid) return { ok: false };
      const actorType = payload.actorType === "STAFF" ? "STAFF" : "CUSTOMER";
      const actorId = payload.actorId ? normalizeUuid(payload.actorId) : null;
      const expiresAt = payload.expiresAt || new Date(Date.now() + 7 * 86400_000).toISOString();
      await pool.query(
        `INSERT INTO revoked_sessions (session_id, actor_type, actor_id, revoked_at, expires_at)
         VALUES ($1, $2, $3, NOW(), $4)
         ON CONFLICT (session_id) DO NOTHING`,
        [sid, actorType, actorId, expiresAt],
      );
      return { ok: true };
    }

    case "actor_revoke_all_tx": {
      const actorType = payload.actorType === "CUSTOMER" ? "CUSTOMER" : "STAFF";
      const actorId = normalizeUuid(payload.actorId);
      await pool.query(
        `INSERT INTO revoked_actors (actor_type, actor_id, revoked_after)
         VALUES ($1, $2, NOW())
         ON CONFLICT (actor_type, actor_id) DO UPDATE SET revoked_after = NOW()`,
        [actorType, actorId],
      );
      return { ok: true };
    }

    case "session_check_revoked": {
      const sid = String(payload.sessionId || "").trim();
      const actorType = payload.actorType === "STAFF" ? "STAFF" : "CUSTOMER";
      const actorId = payload.actorId ? normalizeUuid(payload.actorId) : null;
      const issuedAtMs = Number(payload.issuedAtMs || 0);

      const sidRes = await pool.query(
        "SELECT 1 FROM revoked_sessions WHERE session_id = $1 AND expires_at > NOW() LIMIT 1",
        [sid],
      );
      if (sidRes.rowCount > 0) {
        return { revoked: true, reason: "SESSION_REVOKED" };
      }

      if (actorId) {
        const actorRes = await pool.query(
          "SELECT EXTRACT(EPOCH FROM revoked_after) * 1000 AS revoked_after_ms FROM revoked_actors WHERE actor_type = $1 AND actor_id = $2 LIMIT 1",
          [actorType, actorId],
        );
        if (actorRes.rowCount > 0) {
          const revokedAfterMs = Number(actorRes.rows[0].revoked_after_ms || 0);
          if (!issuedAtMs || issuedAtMs <= revokedAfterMs) {
            return { revoked: true, reason: "ACTOR_PRIVILEGE_REVOKED" };
          }
        }
      }

      return { revoked: false };
    }

    // -------------------------------------------------------------------------
    // 6. Atomic Distributed Rate Limiting (`rate_limit_buckets`)
    // -------------------------------------------------------------------------
    case "rate_limit_consume_tx": {
      const bucketKey = String(payload.bucketKey || "").slice(0, 160);
      const maxRequests = Math.max(1, Number(payload.maxRequests || 10));
      const windowMs = Math.max(1000, Number(payload.windowMs || 60000));
      const res = await pool.query(
        `INSERT INTO rate_limit_buckets (bucket_key, window_start, request_count, expires_at)
         VALUES ($1, NOW(), 1, NOW() + ($2::bigint * INTERVAL '1 millisecond'))
         ON CONFLICT (bucket_key) DO UPDATE SET
           window_start = CASE
             WHEN rate_limit_buckets.expires_at <= NOW() THEN NOW()
             ELSE rate_limit_buckets.window_start
           END,
           request_count = CASE
             WHEN rate_limit_buckets.expires_at <= NOW() THEN 1
             ELSE rate_limit_buckets.request_count + 1
           END,
           expires_at = CASE
             WHEN rate_limit_buckets.expires_at <= NOW() THEN NOW() + ($2::bigint * INTERVAL '1 millisecond')
             ELSE rate_limit_buckets.expires_at
           END
         RETURNING request_count, GREATEST(0, CEIL(EXTRACT(EPOCH FROM (expires_at - NOW())) * 1000))::int AS retry_after_ms`,
        [bucketKey, windowMs],
      );
      const row = res.rows[0];
      const count = Number(row?.request_count || 1);
      const retryAfterMs = Number(row?.retry_after_ms || 0);
      return {
        allowed: count <= maxRequests,
        remaining: Math.max(0, maxRequests - count),
        retryAfterMs: count > maxRequests ? retryAfterMs : 0,
      };
    }

    default:
      return undefined;
  }
}
