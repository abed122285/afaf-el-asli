/**
 * PostgreSQL Handlers — Geo, Catalog/Actor Sync, Delivery Quotes, Addresses, Stock
 */
import crypto from "node:crypto";
import { normalizeUuid, utcNowIso, withTransaction } from "./pg-utils.mjs";

export async function lookupDeliveryQuotesPg(db, wilayaCode, communeCode) {
  const res = await db.query(
    `SELECT z.*, p.code AS provider_code, p.name AS provider_name, p.supports_home, p.supports_stop_desk
     FROM delivery_zones z
     JOIN delivery_providers p ON p.id = z.provider_id
     WHERE p.is_active = TRUE AND z.is_active = TRUE
       AND z.wilaya_code = $1
       AND (z.commune_code = $2 OR z.commune_code = '*')
     ORDER BY CASE WHEN z.commune_code = $2 THEN 0 ELSE 1 END, p.code ASC`,
    [wilayaCode, communeCode],
  );
  const options = [];
  const seen = new Set();
  for (const r of res.rows) {
    if (r.supports_home && r.home_serviceable && r.home_fee_centimes !== null && r.home_fee_centimes !== undefined) {
      const key = `${r.provider_code}:HOME`;
      if (!seen.has(key)) {
        seen.add(key);
        options.push({
          providerCode: r.provider_code,
          providerName: r.provider_name,
          serviceType: "HOME",
          feeCentimes: Number(r.home_fee_centimes),
          pickupPoint: null,
          estimatedDaysMin: r.estimated_days_min,
          estimatedDaysMax: r.estimated_days_max,
          configVersion: r.config_version,
          updatedAt: r.updated_at,
        });
      }
    }
    if (
      r.supports_stop_desk &&
      r.stop_desk_serviceable &&
      r.stop_desk_fee_centimes !== null &&
      r.stop_desk_fee_centimes !== undefined &&
      r.stop_desk_office_name
    ) {
      const key = `${r.provider_code}:STOP_DESK`;
      if (!seen.has(key)) {
        seen.add(key);
        const pickup = r.stop_desk_address
          ? `${r.stop_desk_office_name} — ${r.stop_desk_address}`
          : r.stop_desk_office_name;
        options.push({
          providerCode: r.provider_code,
          providerName: r.provider_name,
          serviceType: "STOP_DESK",
          feeCentimes: Number(r.stop_desk_fee_centimes),
          pickupPoint: pickup,
          estimatedDaysMin: r.estimated_days_min,
          estimatedDaysMax: r.estimated_days_max,
          configVersion: r.config_version,
          updatedAt: r.updated_at,
        });
      }
    }
  }
  return options;
}

export async function handleCoreCatalogGeo(command, payload, pool) {
  switch (command) {
    case "import_geo": {
      const wilayas = Array.isArray(payload.wilayas) ? payload.wilayas : [];
      const communes = Array.isArray(payload.communes) ? payload.communes : [];
      const nowIso = utcNowIso();
      return withTransaction(pool, async (client) => {
        if (wilayas.length > 0) {
          await client.query(
            `INSERT INTO algeria_wilayas
               (code, name_ar, name_fr, is_transition_wilaya, parent_wilaya_code, dataset_source, dataset_version, retrieved_at)
             SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::boolean[], $5::text[], $6::text[], $7::text[], $8::timestamptz[])
             ON CONFLICT (code) DO UPDATE SET
               name_ar = EXCLUDED.name_ar,
               name_fr = EXCLUDED.name_fr,
               is_transition_wilaya = EXCLUDED.is_transition_wilaya,
               parent_wilaya_code = EXCLUDED.parent_wilaya_code,
               dataset_source = EXCLUDED.dataset_source,
               dataset_version = EXCLUDED.dataset_version,
               retrieved_at = EXCLUDED.retrieved_at`,
            [
              wilayas.map((w) => w.code),
              wilayas.map((w) => w.nameAr),
              wilayas.map((w) => w.nameFr),
              wilayas.map((w) => Boolean(w.isTransitionWilaya)),
              wilayas.map((w) => w.parentWilayaCode || null),
              wilayas.map((w) => w.datasetSource || "JORADP"),
              wilayas.map((w) => w.datasetVersion || "DZ-2026.06-69W"),
              wilayas.map((w) => w.retrievedAt || nowIso),
            ],
          );
        }
        if (communes.length > 0) {
          await client.query(
            `INSERT INTO algeria_communes
               (code, wilaya_code, name_ar, name_fr, dataset_source, dataset_version, retrieved_at)
             SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::timestamptz[])
             ON CONFLICT (code) DO UPDATE SET
               wilaya_code = EXCLUDED.wilaya_code,
               name_ar = EXCLUDED.name_ar,
               name_fr = EXCLUDED.name_fr,
               dataset_source = EXCLUDED.dataset_source,
               dataset_version = EXCLUDED.dataset_version,
               retrieved_at = EXCLUDED.retrieved_at`,
            [
              communes.map((c) => c.code),
              communes.map((c) => c.wilayaCode),
              communes.map((c) => c.nameAr),
              communes.map((c) => c.nameFr),
              communes.map((c) => c.datasetSource || "kossa/algerian-cities-api"),
              communes.map((c) => c.datasetVersion || "DZ-2026.06-69W"),
              communes.map((c) => c.retrievedAt || nowIso),
            ],
          );
        }
        return { ok: true, wilayasImported: wilayas.length, communesImported: communes.length };
      });
    }

    case "list_wilayas": {
      const res = await pool.query(
        `SELECT code, name_ar, name_fr, is_transition_wilaya, parent_wilaya_code, dataset_source, dataset_version, retrieved_at
         FROM algeria_wilayas ORDER BY code ASC`,
      );
      return { wilayas: res.rows };
    }

    case "list_communes": {
      const wilayaCode = payload.wilayaCode;
      const res = await pool.query(
        `SELECT code, wilaya_code, name_ar, name_fr, dataset_source, dataset_version, retrieved_at
         FROM algeria_communes WHERE wilaya_code = $1 ORDER BY code ASC`,
        [wilayaCode],
      );
      return { wilayaCode, communes: res.rows };
    }

    case "sync_catalog_item": {
      const p = payload.product;
      const catId = normalizeUuid(`cat-${p.categorySlug}`);
      const prodId = normalizeUuid(p.id);
      return withTransaction(pool, async (client) => {
        await client.query(
          `INSERT INTO categories (id, slug, sort_order, is_active)
           VALUES ($1, $2, 0, TRUE)
           ON CONFLICT (slug) DO NOTHING`,
          [catId, p.categorySlug],
        );
        const catRow = await client.query("SELECT id FROM categories WHERE slug = $1", [p.categorySlug]);
        const resolvedCatId = catRow.rows[0].id;

        await client.query(
          `INSERT INTO products (id, category_id, slug, status, base_price_centimes, currency_code, has_verified_details)
           VALUES ($1, $2, $3, $4, $5, 'DZD', $6)
           ON CONFLICT (id) DO UPDATE SET
             status = EXCLUDED.status,
             base_price_centimes = EXCLUDED.base_price_centimes,
             has_verified_details = EXCLUDED.has_verified_details`,
          [prodId, resolvedCatId, p.slug, p.status, p.basePriceCentimes, Boolean(p.hasVerifiedDetails)],
        );

        for (const loc of ["ar", "fr"]) {
          const tr = p.translations?.[loc] || {};
          await client.query(
            `INSERT INTO product_translations (id, product_id, locale, name, short_description, description, fabric_details, care_instructions, search_normalized)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
             ON CONFLICT (product_id, locale) DO UPDATE SET
               name = EXCLUDED.name,
               short_description = EXCLUDED.short_description,
               description = EXCLUDED.description,
               fabric_details = EXCLUDED.fabric_details,
               care_instructions = EXCLUDED.care_instructions,
               search_normalized = EXCLUDED.search_normalized`,
            [
              normalizeUuid(`tr-${prodId}-${loc}`),
              prodId,
              loc,
              tr.name || p.slug,
              tr.shortDescription || "",
              tr.description || "",
              tr.fabricDetails || "",
              tr.careInstructions || "",
              tr.searchNormalized || String(tr.name || p.slug).toLowerCase(),
            ],
          );
        }

        for (const v of p.variants || []) {
          const varId = normalizeUuid(v.id);
          await client.query(
            `INSERT INTO product_variants
               (id, product_id, sku, color_code, color_hex, color_name_ar, color_name_fr, abaya_size, attributes_json, price_override_centimes, is_active)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             ON CONFLICT (id) DO UPDATE SET
               price_override_centimes = EXCLUDED.price_override_centimes,
               is_active = EXCLUDED.is_active`,
            [
              varId,
              prodId,
              v.sku,
              v.colorCode,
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
        return { ok: true };
      });
    }

    case "sync_actor": {
      return withTransaction(pool, async (client) => {
        if (payload.actorType === "CUSTOMER") {
          const c = payload.actor;
          const cid = normalizeUuid(c.id);
          await client.query(
            `INSERT INTO customers (id, email, phone_e164, full_name, password_hash, preferred_locale, is_active)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (id) DO UPDATE SET
               email = COALESCE(EXCLUDED.email, customers.email),
               phone_e164 = COALESCE(EXCLUDED.phone_e164, customers.phone_e164),
               full_name = EXCLUDED.full_name,
               password_hash = COALESCE(EXCLUDED.password_hash, customers.password_hash),
               preferred_locale = EXCLUDED.preferred_locale,
               is_active = EXCLUDED.is_active`,
            [
              cid,
              c.email || null,
              c.phoneE164 || null,
              c.fullName || c.email || "Customer",
              c.passwordHash || null,
              c.preferredLocale === "fr" ? "fr" : "ar",
              c.isActive !== false,
            ],
          );
        } else if (payload.actorType === "STAFF") {
          const s = payload.actor;
          const sid = normalizeUuid(s.id);
          await client.query(
            `INSERT INTO staff_users (id, email, full_name, password_hash, is_active)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (id) DO UPDATE SET
               full_name = EXCLUDED.full_name,
               is_active = EXCLUDED.is_active`,
            [
              sid,
              String(s.email).toLowerCase(),
              s.fullName || s.email,
              s.passwordHash || "synced",
              s.isActive !== false,
            ],
          );
        }
        return { ok: true };
      });
    }

    case "delivery_upsert": {
      const prov = payload.provider;
      const zones = Array.isArray(payload.zones) ? payload.zones : [];
      const now = utcNowIso();
      return withTransaction(pool, async (client) => {
        await client.query(
          `INSERT INTO delivery_providers
             (id, code, name, adapter_type, supports_home, supports_stop_desk, is_active, config_version, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (code) DO UPDATE SET
             name = EXCLUDED.name,
             supports_home = EXCLUDED.supports_home,
             supports_stop_desk = EXCLUDED.supports_stop_desk,
             is_active = EXCLUDED.is_active,
             config_version = EXCLUDED.config_version,
             updated_at = EXCLUDED.updated_at`,
          [
            normalizeUuid(prov.id),
            prov.code,
            prov.name,
            prov.adapterType || "MANUAL",
            prov.supportsHome !== false,
            Boolean(prov.supportsStopDesk),
            Boolean(prov.isActive),
            prov.configVersion || "v1",
            now,
          ],
        );
        const pRes = await client.query("SELECT id FROM delivery_providers WHERE code = $1", [prov.code]);
        const provId = pRes.rows[0].id;

        for (const z of zones) {
          await client.query(
            `INSERT INTO delivery_zones
               (id, provider_id, wilaya_code, commune_code, commune_name, home_serviceable, stop_desk_serviceable,
                stop_desk_office_name, stop_desk_address, home_fee_centimes, stop_desk_fee_centimes,
                estimated_days_min, estimated_days_max, is_active, config_version, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
             ON CONFLICT (provider_id, wilaya_code, commune_code) DO UPDATE SET
               commune_name = EXCLUDED.commune_name,
               home_serviceable = EXCLUDED.home_serviceable,
               stop_desk_serviceable = EXCLUDED.stop_desk_serviceable,
               stop_desk_office_name = EXCLUDED.stop_desk_office_name,
               stop_desk_address = EXCLUDED.stop_desk_address,
               home_fee_centimes = EXCLUDED.home_fee_centimes,
               stop_desk_fee_centimes = EXCLUDED.stop_desk_fee_centimes,
               estimated_days_min = EXCLUDED.estimated_days_min,
               estimated_days_max = EXCLUDED.estimated_days_max,
               is_active = EXCLUDED.is_active,
               config_version = EXCLUDED.config_version,
               updated_at = EXCLUDED.updated_at`,
            [
              normalizeUuid(z.id),
              provId,
              z.wilayaCode,
              z.communeCode || "*",
              z.communeName || "*",
              Boolean(z.homeServiceable),
              Boolean(z.stopDeskServiceable),
              z.stopDeskOfficeName || null,
              z.stopDeskAddress || null,
              z.homeFeeCentimes ?? null,
              z.stopDeskFeeCentimes ?? null,
              z.estimatedDaysMin ?? null,
              z.estimatedDaysMax ?? null,
              z.isActive !== false,
              z.configVersion || prov.configVersion || "v1",
              now,
            ],
          );
        }
        return { ok: true, providerId: provId, zonesUpserted: zones.length };
      });
    }

    case "delivery_quote": {
      const { wilayaCode, communeCode } = payload;
      const cRes = await pool.query(
        "SELECT code, wilaya_code, name_ar, name_fr FROM algeria_communes WHERE code = $1 AND wilaya_code = $2",
        [communeCode, wilayaCode],
      );
      if (cRes.rowCount === 0) {
        return { error: "INVALID_WILAYA_COMMUNE", statusCode: 400, message: "Invalid or mismatched Wilaya/Commune combination" };
      }
      const commune = cRes.rows[0];
      const options = await lookupDeliveryQuotesPg(pool, wilayaCode, communeCode);
      return {
        wilayaCode,
        communeCode,
        communeNameAr: commune.name_ar,
        communeNameFr: commune.name_fr,
        serviceable: options.length > 0,
        options,
      };
    }

    case "address_list": {
      const cid = normalizeUuid(payload.customerId);
      const res = await pool.query(
        "SELECT * FROM addresses WHERE customer_id = $1 ORDER BY is_default DESC, created_at DESC",
        [cid],
      );
      return { addresses: res.rows };
    }

    case "address_create": {
      const cid = normalizeUuid(payload.customerId);
      const addr = payload.address;
      return withTransaction(pool, async (client) => {
        const cRes = await client.query(
          "SELECT code, name_fr FROM algeria_communes WHERE code = $1 AND wilaya_code = $2",
          [addr.communeCode, addr.wilayaCode],
        );
        if (cRes.rowCount === 0) {
          return { error: "INVALID_WILAYA_COMMUNE", statusCode: 400, message: "Commune does not belong to selected Wilaya" };
        }
        const commune = cRes.rows[0];
        const addrId = crypto.randomUUID();
        const now = utcNowIso();
        if (addr.isDefault) {
          await client.query("UPDATE addresses SET is_default = FALSE WHERE customer_id = $1", [cid]);
        }
        const ins = await client.query(
          `INSERT INTO addresses
             (id, customer_id, label, recipient_name, phone_e164, wilaya_code, commune_code, commune_name,
              street_line, postal_code, neighborhood_landmark, delivery_notes, is_default, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           RETURNING *`,
          [
            addrId,
            cid,
            addr.label || null,
            addr.recipientName,
            addr.phoneE164,
            addr.wilayaCode,
            addr.communeCode,
            commune.name_fr,
            addr.streetLine,
            addr.postalCode || null,
            addr.neighborhoodLandmark || null,
            addr.deliveryNotes || null,
            Boolean(addr.isDefault),
            now,
            now,
          ],
        );
        return { address: ins.rows[0] };
      });
    }

    case "address_update": {
      const cid = normalizeUuid(payload.customerId);
      const addrId = normalizeUuid(payload.addressId);
      const addr = payload.address || {};
      return withTransaction(pool, async (client) => {
        const exRes = await client.query("SELECT * FROM addresses WHERE id = $1", [addrId]);
        if (exRes.rowCount === 0) {
          return { error: "ADDRESS_NOT_FOUND", statusCode: 404, message: "Address not found" };
        }
        const existing = exRes.rows[0];
        if (existing.customer_id !== cid) {
          return { error: "FORBIDDEN", statusCode: 403, message: "Address does not belong to customer" };
        }
        const wilayaCode = addr.wilayaCode ?? existing.wilaya_code;
        const communeCode = addr.communeCode ?? existing.commune_code;
        const cRes = await client.query(
          "SELECT code, name_fr FROM algeria_communes WHERE code = $1 AND wilaya_code = $2",
          [communeCode, wilayaCode],
        );
        if (cRes.rowCount === 0) {
          return { error: "INVALID_WILAYA_COMMUNE", statusCode: 400, message: "Commune does not belong to selected Wilaya" };
        }
        const commune = cRes.rows[0];
        const now = utcNowIso();
        if (addr.isDefault) {
          await client.query("UPDATE addresses SET is_default = FALSE WHERE customer_id = $1", [cid]);
        }
        const upd = await client.query(
          `UPDATE addresses SET
             label = $1, recipient_name = $2, phone_e164 = $3, wilaya_code = $4, commune_code = $5,
             commune_name = $6, street_line = $7, postal_code = $8, neighborhood_landmark = $9,
             delivery_notes = $10, is_default = $11, updated_at = $12
           WHERE id = $13 AND customer_id = $14
           RETURNING *`,
          [
            addr.label ?? existing.label,
            addr.recipientName ?? existing.recipient_name,
            addr.phoneE164 ?? existing.phone_e164,
            wilayaCode,
            communeCode,
            commune.name_fr,
            addr.streetLine ?? existing.street_line,
            addr.postalCode ?? existing.postal_code,
            addr.neighborhoodLandmark ?? existing.neighborhood_landmark,
            addr.deliveryNotes ?? existing.delivery_notes,
            addr.isDefault !== undefined ? Boolean(addr.isDefault) : Boolean(existing.is_default),
            now,
            addrId,
            cid,
          ],
        );
        return { address: upd.rows[0] };
      });
    }

    case "address_delete": {
      const cid = normalizeUuid(payload.customerId);
      const addrId = normalizeUuid(payload.addressId);
      return withTransaction(pool, async (client) => {
        const exRes = await client.query("SELECT customer_id FROM addresses WHERE id = $1", [addrId]);
        if (exRes.rowCount === 0) {
          return { error: "ADDRESS_NOT_FOUND", statusCode: 404, message: "Address not found" };
        }
        if (exRes.rows[0].customer_id !== cid) {
          return { error: "FORBIDDEN", statusCode: 403, message: "Address does not belong to customer" };
        }
        await client.query("DELETE FROM addresses WHERE id = $1 AND customer_id = $2", [addrId, cid]);
        return { ok: true, deletedId: addrId };
      });
    }

    case "get_variant_stock": {
      const varId = payload.variantId ? normalizeUuid(payload.variantId) : null;
      const res = await pool.query(
        `SELECT v.id AS variant_id, v.sku, i.on_hand, i.reserved, (i.on_hand - i.reserved) AS available
         FROM product_variants v
         JOIN variant_inventory i ON i.variant_id = v.id
         WHERE v.id = $1 OR v.sku = $2`,
        [varId, payload.sku || null],
      );
      return { stock: res.rows[0] || null };
    }

    default:
      return null;
  }
}
