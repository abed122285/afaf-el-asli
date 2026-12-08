#!/usr/bin/env python3
"""
AFAF EL ASLI — Persistent SQLite 3.40 WAL Transactional Database Worker (Phase 4)
Executes real ACID BEGIN IMMEDIATE transactions on disk so multi-process and
concurrent HTTP requests share database-level locking and rollback guarantees.
"""
import hashlib
import json
import pathlib
import sqlite3
import sys
import uuid
from sqlite_payment_ops import PAYMENT_COMMANDS
from sqlite_shipment_notif_ops import SHIPMENT_NOTIF_COMMANDS
from sqlite_admin_ops import ADMIN_BACKOFFICE_COMMANDS
from sqlite_reports_ops import REPORT_AND_HEALTH_COMMANDS
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
MIGRATIONS = [
    ROOT / "db" / "migrations" / "0001_sqlite_compat.sql",
    ROOT / "db" / "migrations" / "0002_sqlite_compat.sql",
    ROOT / "db" / "migrations" / "0003_sqlite_compat.sql",
    ROOT / "db" / "migrations" / "0004_sqlite_compat.sql",
    ROOT / "db" / "migrations" / "0005_sqlite_compat.sql",
    ROOT / "db" / "migrations" / "0006_sqlite_compat.sql",
    ROOT / "db" / "migrations" / "0007_sqlite_compat.sql",
]


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def connect(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path, timeout=15.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 15000;")
    return conn


def row_to_dict(row):
    return dict(row) if row is not None else None


def cmd_init(conn: sqlite3.Connection, _payload: dict) -> dict:
    exists = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='content_page_revisions'"
    ).fetchone()
    if not exists:
        for mig in MIGRATIONS:
            conn.executescript(mig.read_text(encoding="utf-8"))
    return {"ok": True, "initialized": True}


def cmd_import_geo(conn: sqlite3.Connection, payload: dict) -> dict:
    wilayas = payload.get("wilayas", [])
    communes = payload.get("communes", [])
    conn.execute("BEGIN IMMEDIATE;")
    try:
        for w in wilayas:
            conn.execute(
                """
                INSERT INTO algeria_wilayas
                  (code, name_ar, name_fr, is_transition_wilaya, parent_wilaya_code, dataset_source, dataset_version, retrieved_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(code) DO UPDATE SET
                  name_ar=excluded.name_ar, name_fr=excluded.name_fr,
                  is_transition_wilaya=excluded.is_transition_wilaya,
                  parent_wilaya_code=excluded.parent_wilaya_code,
                  dataset_source=excluded.dataset_source,
                  dataset_version=excluded.dataset_version,
                  retrieved_at=excluded.retrieved_at
                """,
                (
                    w["code"],
                    w["nameAr"],
                    w["nameFr"],
                    1 if w.get("isTransitionWilaya") else 0,
                    w.get("parentWilayaCode"),
                    w["datasetSource"],
                    w["datasetVersion"],
                    w.get("retrievedAt") or utc_now(),
                ),
            )
        for c in communes:
            conn.execute(
                """
                INSERT INTO algeria_communes
                  (code, wilaya_code, name_ar, name_fr, dataset_source, dataset_version, retrieved_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(code) DO UPDATE SET
                  wilaya_code=excluded.wilaya_code,
                  name_ar=excluded.name_ar,
                  name_fr=excluded.name_fr,
                  dataset_source=excluded.dataset_source,
                  dataset_version=excluded.dataset_version,
                  retrieved_at=excluded.retrieved_at
                """,
                (
                    c["code"],
                    c["wilayaCode"],
                    c["nameAr"],
                    c["nameFr"],
                    c["datasetSource"],
                    c["datasetVersion"],
                    c.get("retrievedAt") or utc_now(),
                ),
            )
        conn.execute("COMMIT;")
        return {"ok": True, "wilayasImported": len(wilayas), "communesImported": len(communes)}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_list_wilayas(conn: sqlite3.Connection, _payload: dict) -> dict:
    rows = conn.execute(
        "SELECT code, name_ar, name_fr, is_transition_wilaya, parent_wilaya_code, dataset_source, dataset_version, retrieved_at "
        "FROM algeria_wilayas ORDER BY code ASC"
    ).fetchall()
    return {"wilayas": [dict(r) for r in rows]}


def cmd_list_communes(conn: sqlite3.Connection, payload: dict) -> dict:
    wilaya_code = payload.get("wilayaCode")
    rows = conn.execute(
        "SELECT code, wilaya_code, name_ar, name_fr, dataset_source, dataset_version, retrieved_at "
        "FROM algeria_communes WHERE wilaya_code = ? ORDER BY code ASC",
        (wilaya_code,),
    ).fetchall()
    return {"wilayaCode": wilaya_code, "communes": [dict(r) for r in rows]}


def cmd_sync_catalog_item(conn: sqlite3.Connection, payload: dict) -> dict:
    p = payload["product"]
    conn.execute("BEGIN IMMEDIATE;")
    try:
        cat_id = f"cat-{p['categorySlug']}"
        conn.execute(
            "INSERT OR IGNORE INTO categories (id, slug, sort_order, is_active) VALUES (?, ?, 0, 1)",
            (cat_id, p["categorySlug"]),
        )
        conn.execute(
            """
            INSERT INTO products (id, category_id, slug, status, base_price_centimes, currency_code, has_verified_details)
            VALUES (?, ?, ?, ?, ?, 'DZD', ?)
            ON CONFLICT(id) DO UPDATE SET
              status=excluded.status,
              base_price_centimes=excluded.base_price_centimes,
              has_verified_details=excluded.has_verified_details
            """,
            (p["id"], cat_id, p["slug"], p["status"], p["basePriceCentimes"], 1 if p.get("hasVerifiedDetails") else 0),
        )
        for loc in ("ar", "fr"):
            tr = p["translations"][loc]
            conn.execute(
                """
                INSERT INTO product_translations (id, product_id, locale, name, short_description, description)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(product_id, locale) DO UPDATE SET
                  name=excluded.name, short_description=excluded.short_description, description=excluded.description
                """,
                (f"tr-{p['id']}-{loc}", p["id"], loc, tr["name"], tr.get("shortDescription", ""), tr.get("description", "")),
            )
        for v in p.get("variants", []):
            conn.execute(
                """
                INSERT INTO product_variants
                  (id, product_id, sku, color_code, color_hex, color_name_ar, color_name_fr, abaya_size, attributes_json, price_override_centimes, is_active)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  price_override_centimes=excluded.price_override_centimes,
                  is_active=excluded.is_active
                """,
                (
                    v["id"],
                    p["id"],
                    v["sku"],
                    v["colorCode"],
                    v.get("colorHex"),
                    v.get("colorNameAr", ""),
                    v.get("colorNameFr", ""),
                    v.get("abayaSize"),
                    json.dumps(v.get("attributes", {})),
                    v.get("priceOverrideCentimes"),
                    1 if v.get("isActive", True) else 0,
                ),
            )
            conn.execute(
                """
                INSERT INTO variant_inventory (variant_id, on_hand, reserved)
                VALUES (?, ?, ?)
                ON CONFLICT(variant_id) DO UPDATE SET
                  on_hand=excluded.on_hand, reserved=excluded.reserved
                """,
                (v["id"], v.get("onHand", 0), v.get("reserved", 0)),
            )
        conn.execute("COMMIT;")
        return {"ok": True}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_sync_actor(conn: sqlite3.Connection, payload: dict) -> dict:
    conn.execute("BEGIN IMMEDIATE;")
    try:
        if payload["actorType"] == "CUSTOMER":
            c = payload["actor"]
            conn.execute(
                """
                INSERT INTO customers (id, email, phone_e164, full_name, is_active)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET full_name=excluded.full_name, is_active=excluded.is_active
                """,
                (c["id"], c.get("email"), c.get("phoneE164") or f"+213500{c['id'][-6:]}", c.get("fullName") or c.get("email"), 1 if c.get("isActive", True) else 0),
            )
        elif payload["actorType"] == "STAFF":
            s = payload["actor"]
            conn.execute(
                """
                INSERT INTO staff_users (id, email, full_name, password_hash, is_active)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET full_name=excluded.full_name, is_active=excluded.is_active
                """,
                (s["id"], s["email"], s.get("fullName") or s["email"], s.get("passwordHash", "synced"), 1 if s.get("isActive", True) else 0),
            )
        conn.execute("COMMIT;")
        return {"ok": True}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_delivery_upsert(conn: sqlite3.Connection, payload: dict) -> dict:
    prov = payload["provider"]
    zones = payload.get("zones", [])
    now = utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        conn.execute(
            """
            INSERT INTO delivery_providers (id, code, name, adapter_type, supports_home, supports_stop_desk, is_active, config_version, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(code) DO UPDATE SET
              name=excluded.name, supports_home=excluded.supports_home,
              supports_stop_desk=excluded.supports_stop_desk, is_active=excluded.is_active,
              config_version=excluded.config_version, updated_at=excluded.updated_at
            """,
            (
                prov.get("id") or str(uuid.uuid4()),
                prov["code"],
                prov["name"],
                prov.get("adapterType", "MANUAL"),
                1 if prov.get("supportsHome", True) else 0,
                1 if prov.get("supportsStopDesk", False) else 0,
                1 if prov.get("isActive", False) else 0,
                prov.get("configVersion", "v1"),
                now,
            ),
        )
        prov_id = conn.execute("SELECT id FROM delivery_providers WHERE code = ?", (prov["code"],)).fetchone()["id"]
        for z in zones:
            conn.execute(
                """
                INSERT INTO delivery_zones
                  (id, provider_id, wilaya_code, commune_code, commune_name, home_serviceable, stop_desk_serviceable,
                   stop_desk_office_name, stop_desk_address, home_fee_centimes, stop_desk_fee_centimes,
                   estimated_days_min, estimated_days_max, is_active, config_version, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(provider_id, wilaya_code, commune_code) DO UPDATE SET
                  commune_name=excluded.commune_name, home_serviceable=excluded.home_serviceable,
                  stop_desk_serviceable=excluded.stop_desk_serviceable,
                  stop_desk_office_name=excluded.stop_desk_office_name,
                  stop_desk_address=excluded.stop_desk_address,
                  home_fee_centimes=excluded.home_fee_centimes,
                  stop_desk_fee_centimes=excluded.stop_desk_fee_centimes,
                  estimated_days_min=excluded.estimated_days_min,
                  estimated_days_max=excluded.estimated_days_max,
                  is_active=excluded.is_active,
                  config_version=excluded.config_version,
                  updated_at=excluded.updated_at
                """,
                (
                    z.get("id") or str(uuid.uuid4()),
                    prov_id,
                    z["wilayaCode"],
                    z.get("communeCode", "*"),
                    z.get("communeName", "*"),
                    1 if z.get("homeServiceable") else 0,
                    1 if z.get("stopDeskServiceable") else 0,
                    z.get("stopDeskOfficeName"),
                    z.get("stopDeskAddress"),
                    z.get("homeFeeCentimes"),
                    z.get("stopDeskFeeCentimes"),
                    z.get("estimatedDaysMin"),
                    z.get("estimatedDaysMax"),
                    1 if z.get("isActive", True) else 0,
                    z.get("configVersion", prov.get("configVersion", "v1")),
                    now,
                ),
            )
        conn.execute("COMMIT;")
        return {"ok": True, "providerId": prov_id, "zonesUpserted": len(zones)}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def _lookup_delivery_quotes(conn: sqlite3.Connection, wilaya_code: str, commune_code: str):
    rows = conn.execute(
        """
        SELECT z.*, p.code AS provider_code, p.name AS provider_name, p.supports_home, p.supports_stop_desk
        FROM delivery_zones z
        JOIN delivery_providers p ON p.id = z.provider_id
        WHERE p.is_active = 1 AND z.is_active = 1
          AND z.wilaya_code = ?
          AND (z.commune_code = ? OR z.commune_code = '*')
        ORDER BY CASE WHEN z.commune_code = ? THEN 0 ELSE 1 END, p.code ASC
        """,
        (wilaya_code, commune_code, commune_code),
    ).fetchall()
    options = []
    seen = set()
    for r in rows:
        if r["supports_home"] and r["home_serviceable"] and r["home_fee_centimes"] is not None:
            key = (r["provider_code"], "HOME")
            if key not in seen:
                seen.add(key)
                options.append(
                    {
                        "providerCode": r["provider_code"],
                        "providerName": r["provider_name"],
                        "serviceType": "HOME",
                        "feeCentimes": r["home_fee_centimes"],
                        "pickupPoint": None,
                        "estimatedDaysMin": r["estimated_days_min"],
                        "estimatedDaysMax": r["estimated_days_max"],
                        "configVersion": r["config_version"],
                        "updatedAt": r["updated_at"],
                    }
                )
        if r["supports_stop_desk"] and r["stop_desk_serviceable"] and r["stop_desk_fee_centimes"] is not None and r["stop_desk_office_name"]:
            key = (r["provider_code"], "STOP_DESK")
            if key not in seen:
                seen.add(key)
                pickup = r["stop_desk_office_name"]
                if r["stop_desk_address"]:
                    pickup = f"{pickup} — {r['stop_desk_address']}"
                options.append(
                    {
                        "providerCode": r["provider_code"],
                        "providerName": r["provider_name"],
                        "serviceType": "STOP_DESK",
                        "feeCentimes": r["stop_desk_fee_centimes"],
                        "pickupPoint": pickup,
                        "estimatedDaysMin": r["estimated_days_min"],
                        "estimatedDaysMax": r["estimated_days_max"],
                        "configVersion": r["config_version"],
                        "updatedAt": r["updated_at"],
                    }
                )
    return options


def cmd_delivery_quote(conn: sqlite3.Connection, payload: dict) -> dict:
    wilaya_code = payload["wilayaCode"]
    commune_code = payload["communeCode"]
    commune = conn.execute(
        "SELECT code, wilaya_code, name_ar, name_fr FROM algeria_communes WHERE code = ? AND wilaya_code = ?",
        (commune_code, wilaya_code),
    ).fetchone()
    if not commune:
        return {"error": "INVALID_WILAYA_COMMUNE", "statusCode": 400, "message": "Invalid or mismatched Wilaya/Commune combination"}
    options = _lookup_delivery_quotes(conn, wilaya_code, commune_code)
    return {
        "wilayaCode": wilaya_code,
        "communeCode": commune_code,
        "communeNameAr": commune["name_ar"],
        "communeNameFr": commune["name_fr"],
        "serviceable": len(options) > 0,
        "options": options,
    }


def cmd_address_list(conn: sqlite3.Connection, payload: dict) -> dict:
    rows = conn.execute(
        "SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, created_at DESC",
        (payload["customerId"],),
    ).fetchall()
    return {"addresses": [dict(r) for r in rows]}


def cmd_address_create(conn: sqlite3.Connection, payload: dict) -> dict:
    customer_id = payload["customerId"]
    addr = payload["address"]
    commune = conn.execute(
        "SELECT code, name_fr FROM algeria_communes WHERE code = ? AND wilaya_code = ?",
        (addr["communeCode"], addr["wilayaCode"]),
    ).fetchone()
    if not commune:
        return {"error": "INVALID_WILAYA_COMMUNE", "statusCode": 400, "message": "Commune does not belong to selected Wilaya"}
    addr_id = str(uuid.uuid4())
    now = utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        if addr.get("isDefault"):
            conn.execute("UPDATE addresses SET is_default = 0 WHERE customer_id = ?", (customer_id,))
        conn.execute(
            """
            INSERT INTO addresses
              (id, customer_id, label, recipient_name, phone_e164, wilaya_code, commune_code, commune_name,
               street_line, postal_code, neighborhood_landmark, delivery_notes, is_default, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                addr_id,
                customer_id,
                addr.get("label"),
                addr["recipientName"],
                addr["phoneE164"],
                addr["wilayaCode"],
                addr["communeCode"],
                commune["name_fr"],
                addr["streetLine"],
                addr.get("postalCode"),
                addr.get("neighborhoodLandmark"),
                addr.get("deliveryNotes"),
                1 if addr.get("isDefault") else 0,
                now,
                now,
            ),
        )
        conn.execute("COMMIT;")
        created = conn.execute("SELECT * FROM addresses WHERE id = ?", (addr_id,)).fetchone()
        return {"address": dict(created)}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_address_update(conn: sqlite3.Connection, payload: dict) -> dict:
    customer_id = payload["customerId"]
    addr_id = payload["addressId"]
    addr = payload["address"]
    existing = conn.execute("SELECT * FROM addresses WHERE id = ?", (addr_id,)).fetchone()
    if not existing:
        return {"error": "ADDRESS_NOT_FOUND", "statusCode": 404, "message": "Address not found"}
    if existing["customer_id"] != customer_id:
        return {"error": "FORBIDDEN", "statusCode": 403, "message": "Address does not belong to customer"}

    wilaya_code = addr.get("wilayaCode", existing["wilaya_code"])
    commune_code = addr.get("communeCode", existing["commune_code"])
    commune = conn.execute(
        "SELECT code, name_fr FROM algeria_communes WHERE code = ? AND wilaya_code = ?",
        (commune_code, wilaya_code),
    ).fetchone()
    if not commune:
        return {"error": "INVALID_WILAYA_COMMUNE", "statusCode": 400, "message": "Commune does not belong to selected Wilaya"}

    now = utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        if addr.get("isDefault"):
            conn.execute("UPDATE addresses SET is_default = 0 WHERE customer_id = ?", (customer_id,))
        conn.execute(
            """
            UPDATE addresses SET
              label = ?, recipient_name = ?, phone_e164 = ?, wilaya_code = ?, commune_code = ?,
              commune_name = ?, street_line = ?, postal_code = ?, neighborhood_landmark = ?,
              delivery_notes = ?, is_default = ?, updated_at = ?
            WHERE id = ? AND customer_id = ?
            """,
            (
                addr.get("label", existing["label"]),
                addr.get("recipientName", existing["recipient_name"]),
                addr.get("phoneE164", existing["phone_e164"]),
                wilaya_code,
                commune_code,
                commune["name_fr"],
                addr.get("streetLine", existing["street_line"]),
                addr.get("postalCode", existing["postal_code"]),
                addr.get("neighborhoodLandmark", existing["neighborhood_landmark"]),
                addr.get("deliveryNotes", existing["delivery_notes"]),
                1 if addr.get("isDefault", bool(existing["is_default"])) else 0,
                now,
                addr_id,
                customer_id,
            ),
        )
        conn.execute("COMMIT;")
        updated = conn.execute("SELECT * FROM addresses WHERE id = ?", (addr_id,)).fetchone()
        return {"address": dict(updated)}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_address_delete(conn: sqlite3.Connection, payload: dict) -> dict:
    customer_id = payload["customerId"]
    addr_id = payload["addressId"]
    existing = conn.execute("SELECT * FROM addresses WHERE id = ?", (addr_id,)).fetchone()
    if not existing:
        return {"error": "ADDRESS_NOT_FOUND", "statusCode": 404, "message": "Address not found"}
    if existing["customer_id"] != customer_id:
        return {"error": "FORBIDDEN", "statusCode": 403, "message": "Address does not belong to customer"}
    conn.execute("BEGIN IMMEDIATE;")
    try:
        conn.execute("DELETE FROM addresses WHERE id = ? AND customer_id = ?", (addr_id, customer_id))
        conn.execute("COMMIT;")
        return {"ok": True, "deletedId": addr_id}
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def _load_full_order(conn: sqlite3.Connection, order_id: str, include_admin_fields: bool = False) -> dict:
    order = dict(conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone())
    items = [dict(r) for r in conn.execute("SELECT * FROM order_items WHERE order_id = ?", (order_id,)).fetchall()]
    history = [
        dict(r)
        for r in conn.execute(
            "SELECT id, from_status, to_status, actor_type, actor_id, note, created_at FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC",
            (order_id,),
        ).fetchall()
    ]
    reservations = [
        dict(r)
        for r in conn.execute(
            "SELECT id, variant_id, quantity, status, expires_at, created_at FROM stock_reservations WHERE order_id = ?",
            (order_id,),
        ).fetchall()
    ]
    attempts = [
        dict(r)
        for r in conn.execute(
            "SELECT id, staff_user_id, channel, outcome, notes, attempted_at FROM order_confirmation_attempts WHERE order_id = ? ORDER BY attempted_at DESC",
            (order_id,),
        ).fetchall()
    ]
    order.pop("guest_access_token_hash", None)
    result = {
        "order": order,
        "items": items,
        "statusHistory": history,
    }
    if include_admin_fields:
        result["reservations"] = reservations
        result["confirmationAttempts"] = attempts
    return result


def cmd_order_create_cod_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    """
    Single atomic BEGIN IMMEDIATE transaction:
    idempotency -> geo validation -> delivery quote -> per-SKU stock & price check ->
    atomic inventory reservation -> order & immutable snapshots -> status history & consent.
    """
    idem_key = payload["idempotencyKey"]
    locale = payload["locale"]
    customer_id = payload.get("customerId")
    cart_items = payload.get("cartItems", [])
    expected_prices = payload.get("expectedUnitPrices") or {}
    addr = payload["address"]
    service_type = payload["deliveryServiceType"]
    provider_code = payload.get("deliveryProviderCode")
    public_ref = payload["publicReference"]
    guest_token_hash = payload.get("guestAccessTokenHash")
    cgv_version = payload["cgvVersion"]
    privacy_version = payload["privacyVersion"]
    now = utc_now()

    if not cart_items:
        return {"error": "EMPTY_CART", "statusCode": 400, "message": "Cannot create order from an empty cart"}

    conn.execute("BEGIN IMMEDIATE;")
    try:
        # 1. Idempotency check inside the write lock
        existing_order = conn.execute("SELECT id FROM orders WHERE idempotency_key = ?", (idem_key,)).fetchone()
        if existing_order:
            conn.execute("COMMIT;")
            loaded = _load_full_order(conn, existing_order["id"], include_admin_fields=False)
            loaded["idempotentReplay"] = True
            return loaded

        # 2. Validate Wilaya -> Commune relationship
        commune = conn.execute(
            "SELECT code, wilaya_code, name_ar, name_fr FROM algeria_communes WHERE code = ? AND wilaya_code = ?",
            (addr["communeCode"], addr["wilayaCode"]),
        ).fetchone()
        if not commune:
            conn.execute("ROLLBACK;")
            return {"error": "INVALID_WILAYA_COMMUNE", "statusCode": 400, "message": "Invalid or mismatched Wilaya/Commune"}

        # 3. Resolve verified delivery quote on the server (ignore any client fee)
        quotes = _lookup_delivery_quotes(conn, addr["wilayaCode"], addr["communeCode"])
        matched_quote = None
        for q in quotes:
            if q["serviceType"] == service_type and (not provider_code or q["providerCode"] == provider_code):
                matched_quote = q
                break
        if not matched_quote:
            conn.execute("ROLLBACK;")
            return {
                "error": "DELIVERY_UNAVAILABLE",
                "statusCode": 409,
                "message": "Selected delivery method or location is not covered by any verified active provider",
            }

        # 4. Validate all variants, check price changes, and atomically reserve stock (sorted by variantId)
        sorted_items = sorted(cart_items, key=lambda x: x["variantId"])
        prepared_items = []
        subtotal_centimes = 0

        for item in sorted_items:
            vid = item["variantId"]
            qty = int(item["quantity"])
            if qty <= 0:
                conn.execute("ROLLBACK;")
                return {"error": "INVALID_QUANTITY", "statusCode": 400, "message": "Quantity must be positive"}

            row = conn.execute(
                """
                SELECT v.id AS variant_id, v.product_id, v.sku, v.color_name_ar, v.color_name_fr,
                       v.abaya_size, v.attributes_json, v.price_override_centimes, v.is_active AS variant_active,
                       p.status AS product_status, p.base_price_centimes,
                       tar.name AS name_ar, tfr.name AS name_fr,
                       inv.on_hand, inv.reserved
                FROM product_variants v
                JOIN products p ON p.id = v.product_id
                JOIN variant_inventory inv ON inv.variant_id = v.id
                LEFT JOIN product_translations tar ON tar.product_id = p.id AND tar.locale = 'ar'
                LEFT JOIN product_translations tfr ON tfr.product_id = p.id AND tfr.locale = 'fr'
                WHERE v.id = ?
                """,
                (vid,),
            ).fetchone()

            if not row or row["product_status"] != "PUBLISHED" or row["variant_active"] != 1:
                conn.execute("ROLLBACK;")
                return {"error": "VARIANT_UNAVAILABLE", "statusCode": 409, "message": f"Variant '{vid}' is unavailable"}

            auth_unit_price = row["price_override_centimes"] if row["price_override_centimes"] is not None else row["base_price_centimes"]
            if vid in expected_prices and int(expected_prices[vid]) != int(auth_unit_price):
                conn.execute("ROLLBACK;")
                return {
                    "error": "PRICE_CHANGED",
                    "statusCode": 409,
                    "message": "Product price changed during checkout; customer must review updated total",
                    "variantId": vid,
                    "previousUnitPriceCentimes": int(expected_prices[vid]),
                    "currentUnitPriceCentimes": int(auth_unit_price),
                }

            # Atomic DB-level conditional stock reservation
            before_on_hand = row["on_hand"]
            before_reserved = row["reserved"]
            cur = conn.execute(
                "UPDATE variant_inventory SET reserved = reserved + ?, updated_at = ? "
                "WHERE variant_id = ? AND (on_hand - reserved) >= ?",
                (qty, now, vid, qty),
            )
            if cur.rowcount != 1:
                conn.execute("ROLLBACK;")
                return {
                    "error": "INSUFFICIENT_STOCK",
                    "statusCode": 409,
                    "message": f"Insufficient available stock for SKU {row['sku']}",
                    "sku": row["sku"],
                }

            line_total = int(auth_unit_price) * qty
            subtotal_centimes += line_total
            size_or_attr = str(row["abaya_size"]) if row["abaya_size"] is not None else (row["attributes_json"] or "{}")
            prepared_items.append(
                {
                    "product_id": row["product_id"],
                    "variant_id": vid,
                    "sku": row["sku"],
                    "name_ar": row["name_ar"] or row["sku"],
                    "name_fr": row["name_fr"] or row["sku"],
                    "color": row["color_name_ar"] if locale == "ar" else row["color_name_fr"],
                    "size_or_attr": size_or_attr,
                    "unit_price": int(auth_unit_price),
                    "qty": qty,
                    "line_total": line_total,
                    "before_on_hand": before_on_hand,
                    "before_reserved": before_reserved,
                    "after_reserved": before_reserved + qty,
                }
            )

        delivery_fee = int(matched_quote["feeCentimes"])
        total_centimes = subtotal_centimes + delivery_fee
        order_id = str(uuid.uuid4())

        # 5. Insert immutable order + snapshots (COD -> PENDING_CONFIRMATION, UNPAID)
        conn.execute(
            """
            INSERT INTO orders (
              id, public_reference, idempotency_key, customer_id, is_guest, guest_access_token_hash,
              locale, currency_code, payment_method, order_status, payment_status,
              subtotal_centimes, delivery_fee_centimes, total_centimes,
              customer_name_snapshot, customer_phone_snapshot, customer_email_snapshot,
              wilaya_code_snapshot, commune_code_snapshot, commune_snapshot, address_snapshot,
              postal_code_snapshot, neighborhood_snapshot, delivery_notes_snapshot,
              delivery_service_type, delivery_provider_code_snapshot, delivery_provider_name_snapshot,
              pickup_point_snapshot, delivery_config_version_snapshot,
              cgv_accepted_version, cgv_accepted_at, privacy_accepted_version, privacy_accepted_at,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DZD', 'COD', 'PENDING_CONFIRMATION', 'UNPAID',
                      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                order_id,
                public_ref,
                idem_key,
                customer_id,
                0 if customer_id else 1,
                guest_token_hash if not customer_id else None,
                locale,
                subtotal_centimes,
                delivery_fee,
                total_centimes,
                addr["recipientName"],
                addr["phoneE164"],
                addr.get("email"),
                addr["wilayaCode"],
                addr["communeCode"],
                commune["name_ar"] if locale == "ar" else commune["name_fr"],
                addr["streetLine"],
                addr.get("postalCode"),
                addr.get("neighborhoodLandmark"),
                addr.get("deliveryNotes"),
                service_type,
                matched_quote["providerCode"],
                matched_quote["providerName"],
                matched_quote["pickupPoint"],
                matched_quote["configVersion"],
                cgv_version,
                now,
                privacy_version,
                now,
                now,
                now,
            ),
        )

        # 6. Insert order items, stock reservations & immutable inventory movements
        for pi in prepared_items:
            conn.execute(
                """
                INSERT INTO order_items (
                  id, order_id, product_id, variant_id, sku_snapshot,
                  product_name_ar_snapshot, product_name_fr_snapshot,
                  color_snapshot, size_or_attr_snapshot,
                  unit_price_centimes, quantity, line_total_centimes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    order_id,
                    pi["product_id"],
                    pi["variant_id"],
                    pi["sku"],
                    pi["name_ar"],
                    pi["name_fr"],
                    pi["color"],
                    pi["size_or_attr"],
                    pi["unit_price"],
                    pi["qty"],
                    pi["line_total"],
                ),
            )
            conn.execute(
                """
                INSERT INTO stock_reservations (id, variant_id, order_id, quantity, status, expires_at, idempotency_key, created_at)
                VALUES (?, ?, ?, ?, 'ACTIVE', 'DISABLED_MANUAL_COD', ?, ?)
                """,
                (str(uuid.uuid4()), pi["variant_id"], order_id, pi["qty"], f"ord-res:{order_id}:{pi['variant_id']}", now),
            )
            conn.execute(
                """
                INSERT INTO inventory_movements (
                  id, variant_id, movement_type, quantity_delta,
                  before_on_hand, after_on_hand, before_reserved, after_reserved,
                  reason, order_id, idempotency_key, created_at
                ) VALUES (?, ?, 'RESERVE', ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    pi["variant_id"],
                    -pi["qty"],
                    pi["before_on_hand"],
                    pi["before_on_hand"],
                    pi["before_reserved"],
                    pi["after_reserved"],
                    f"COD order {public_ref} reservation",
                    order_id,
                    f"ord-mov:{order_id}:{pi['variant_id']}",
                    now,
                ),
            )

        # 7. Order status history, legal consent records, and system audit log
        conn.execute(
            """
            INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_type, actor_id, note, created_at)
            VALUES (?, ?, NULL, 'PENDING_CONFIRMATION', ?, ?, 'COD order created; awaiting manual confirmation', ?)
            """,
            (str(uuid.uuid4()), order_id, "CUSTOMER" if customer_id else "SYSTEM", customer_id, now),
        )
        for ctype, ver in (("CGV", cgv_version), ("PRIVACY", privacy_version)):
            conn.execute(
                "INSERT INTO consent_records (id, customer_id, order_id, consent_type, policy_version, granted, recorded_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
                (str(uuid.uuid4()), customer_id, order_id, ctype, ver, now),
            )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at) VALUES (?, NULL, 'ORDER_CREATED_COD', 'orders', ?, ?, ?)",
            (str(uuid.uuid4()), order_id, json.dumps({"publicReference": public_ref, "totalCentimes": total_centimes}), now),
        )

        conn.execute("COMMIT;")
        loaded = _load_full_order(conn, order_id, include_admin_fields=False)
        loaded["idempotentReplay"] = False
        return loaded
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_order_get_guest(conn: sqlite3.Connection, payload: dict) -> dict:
    ref = payload["publicReference"]
    token_hash = payload["guestAccessTokenHash"]
    row = conn.execute(
        "SELECT id FROM orders WHERE public_reference = ? AND guest_access_token_hash = ?",
        (ref, token_hash),
    ).fetchone()
    if not row:
        return {"error": "ORDER_NOT_FOUND", "statusCode": 404, "message": "Order not found or invalid access token"}
    return _load_full_order(conn, row["id"], include_admin_fields=False)


def cmd_order_list_customer(conn: sqlite3.Connection, payload: dict) -> dict:
    rows = conn.execute(
        "SELECT id, public_reference, order_status, payment_status, payment_method, subtotal_centimes, delivery_fee_centimes, total_centimes, delivery_service_type, created_at "
        "FROM orders WHERE customer_id = ? ORDER BY created_at DESC",
        (payload["customerId"],),
    ).fetchall()
    return {"orders": [dict(r) for r in rows]}


def cmd_order_get_customer(conn: sqlite3.Connection, payload: dict) -> dict:
    ref = payload["publicReference"]
    customer_id = payload["customerId"]
    row = conn.execute("SELECT id, customer_id FROM orders WHERE public_reference = ?", (ref,)).fetchone()
    if not row:
        return {"error": "ORDER_NOT_FOUND", "statusCode": 404, "message": "Order not found"}
    if row["customer_id"] != customer_id:
        return {"error": "FORBIDDEN", "statusCode": 403, "message": "Order does not belong to this customer"}
    return _load_full_order(conn, row["id"], include_admin_fields=False)


def cmd_order_list_admin(conn: sqlite3.Connection, payload: dict) -> dict:
    clauses = []
    params = []
    if payload.get("status"):
        clauses.append("order_status = ?")
        params.append(payload["status"])
    if payload.get("q"):
        q = f"%{payload['q']}%"
        clauses.append("(public_reference LIKE ? OR customer_name_snapshot LIKE ? OR customer_phone_snapshot LIKE ?)")
        params.extend([q, q, q])
    if payload.get("dateFrom"):
        clauses.append("created_at >= ?")
        params.append(payload["dateFrom"])
    if payload.get("dateTo"):
        clauses.append("created_at <= ?")
        params.append(payload["dateTo"])
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"SELECT id, public_reference, order_status, payment_status, payment_method, total_centimes, "
        f"customer_name_snapshot, customer_phone_snapshot, wilaya_code_snapshot, delivery_service_type, "
        f"cod_confirmation_attempts, created_at FROM orders {where_sql} ORDER BY created_at DESC",
        params,
    ).fetchall()
    return {"orders": [dict(r) for r in rows]}


def cmd_order_get_admin(conn: sqlite3.Connection, payload: dict) -> dict:
    ref_or_id = payload["orderIdOrRef"]
    row = conn.execute(
        "SELECT id FROM orders WHERE id = ? OR public_reference = ?", (ref_or_id, ref_or_id)
    ).fetchone()
    if not row:
        return {"error": "ORDER_NOT_FOUND", "statusCode": 404, "message": "Order not found"}
    return _load_full_order(conn, row["id"], include_admin_fields=True)


def cmd_order_record_attempt(conn: sqlite3.Connection, payload: dict) -> dict:
    order_id_or_ref = payload["orderIdOrRef"]
    staff_id = payload["staffId"]
    channel = payload["channel"]
    outcome = payload["outcome"]
    notes = payload.get("notes", "")
    now = utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        row = conn.execute(
            "SELECT id, order_status FROM orders WHERE id = ? OR public_reference = ?",
            (order_id_or_ref, order_id_or_ref),
        ).fetchone()
        if not row:
            conn.execute("ROLLBACK;")
            return {"error": "ORDER_NOT_FOUND", "statusCode": 404, "message": "Order not found"}
        if row["order_status"] != "PENDING_CONFIRMATION":
            conn.execute("ROLLBACK;")
            return {"error": "INVALID_STATE", "statusCode": 409, "message": "Order is not awaiting COD confirmation"}
        attempt_id = str(uuid.uuid4())
        conn.execute(
            "INSERT INTO order_confirmation_attempts (id, order_id, staff_user_id, channel, outcome, notes, attempted_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (attempt_id, row["id"], staff_id, channel, outcome, notes, now),
        )
        conn.execute(
            "UPDATE orders SET cod_confirmation_attempts = cod_confirmation_attempts + 1, updated_at = ? WHERE id = ?",
            (now, row["id"]),
        )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, after_json, created_at) VALUES (?, ?, 'COD_CONFIRMATION_ATTEMPT', 'orders', ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, row["id"], json.dumps({"channel": channel, "outcome": outcome}), now),
        )
        conn.execute("COMMIT;")
        return _load_full_order(conn, row["id"], include_admin_fields=True)
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_order_confirm_cod_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    order_id_or_ref = payload["orderIdOrRef"]
    staff_id = payload["staffId"]
    channel = payload.get("channel", "PHONE")
    notes = payload.get("notes", "Confirmed manually with customer")
    now = utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        row = conn.execute(
            "SELECT id, order_status, payment_status FROM orders WHERE id = ? OR public_reference = ?",
            (order_id_or_ref, order_id_or_ref),
        ).fetchone()
        if not row:
            conn.execute("ROLLBACK;")
            return {"error": "ORDER_NOT_FOUND", "statusCode": 404, "message": "Order not found"}
        if row["order_status"] != "PENDING_CONFIRMATION":
            conn.execute("ROLLBACK;")
            return {
                "error": "INVALID_TRANSITION",
                "statusCode": 409,
                "message": f"Cannot confirm order in status '{row['order_status']}'",
            }
        # Confirm order; keep payment_status UNPAID and preserve ACTIVE stock reservations
        conn.execute(
            "UPDATE orders SET order_status = 'CONFIRMED', confirmed_by_staff_id = ?, confirmed_at = ?, "
            "cod_confirmation_attempts = cod_confirmation_attempts + 1, updated_at = ? WHERE id = ?",
            (staff_id, now, now, row["id"]),
        )
        conn.execute(
            "INSERT INTO order_confirmation_attempts (id, order_id, staff_user_id, channel, outcome, notes, attempted_at) VALUES (?, ?, ?, ?, 'CONFIRMED', ?, ?)",
            (str(uuid.uuid4()), row["id"], staff_id, channel, notes, now),
        )
        conn.execute(
            "INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_type, actor_id, note, created_at) VALUES (?, ?, 'PENDING_CONFIRMATION', 'CONFIRMED', 'STAFF', ?, ?, ?)",
            (str(uuid.uuid4()), row["id"], staff_id, notes, now),
        )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, before_json, after_json, created_at) VALUES (?, ?, 'ORDER_COD_CONFIRMED', 'orders', ?, ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, row["id"], json.dumps({"order_status": "PENDING_CONFIRMATION"}), json.dumps({"order_status": "CONFIRMED", "payment_status": "UNPAID"}), now),
        )
        conn.execute("COMMIT;")
        return _load_full_order(conn, row["id"], include_admin_fields=True)
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_order_cancel_cod_tx(conn: sqlite3.Connection, payload: dict) -> dict:
    order_id_or_ref = payload["orderIdOrRef"]
    staff_id = payload["staffId"]
    reason = str(payload.get("reason") or "").strip()
    if len(reason) < 3:
        return {"error": "REASON_REQUIRED", "statusCode": 400, "message": "Cancellation reason is required"}
    now = utc_now()
    conn.execute("BEGIN IMMEDIATE;")
    try:
        row = conn.execute(
            "SELECT id, public_reference, order_status FROM orders WHERE id = ? OR public_reference = ?",
            (order_id_or_ref, order_id_or_ref),
        ).fetchone()
        if not row:
            conn.execute("ROLLBACK;")
            return {"error": "ORDER_NOT_FOUND", "statusCode": 404, "message": "Order not found"}
        if row["order_status"] == "CANCELLED":
            conn.execute("COMMIT;")
            loaded = _load_full_order(conn, row["id"], include_admin_fields=True)
            loaded["alreadyCancelled"] = True
            return loaded
        if row["order_status"] not in ("PENDING_CONFIRMATION", "CONFIRMED"):
            conn.execute("ROLLBACK;")
            return {
                "error": "INVALID_TRANSITION",
                "statusCode": 409,
                "message": f"Cannot cancel order in status '{row['order_status']}'",
            }

        prev_status = row["order_status"]
        conn.execute(
            "UPDATE orders SET order_status = 'CANCELLED', cancellation_reason = ?, cancelled_by_staff_id = ?, cancelled_at = ?, updated_at = ? WHERE id = ?",
            (reason, staff_id, now, now, row["id"]),
        )

        # Release each ACTIVE reservation linked to this order EXACTLY ONCE
        active_res = conn.execute(
            "SELECT id, variant_id, quantity FROM stock_reservations WHERE order_id = ? AND status = 'ACTIVE'",
            (row["id"],),
        ).fetchall()
        released_count = 0
        for res in active_res:
            rcur = conn.execute(
                "UPDATE stock_reservations SET status = 'RELEASED' WHERE id = ? AND status = 'ACTIVE'",
                (res["id"],),
            )
            if rcur.rowcount == 1:
                inv = conn.execute(
                    "SELECT on_hand, reserved FROM variant_inventory WHERE variant_id = ?",
                    (res["variant_id"],),
                ).fetchone()
                after_reserved = max(0, inv["reserved"] - res["quantity"])
                conn.execute(
                    "UPDATE variant_inventory SET reserved = ?, updated_at = ? WHERE variant_id = ?",
                    (after_reserved, now, res["variant_id"]),
                )
                conn.execute(
                    """
                    INSERT INTO inventory_movements (
                      id, variant_id, movement_type, quantity_delta,
                      before_on_hand, after_on_hand, before_reserved, after_reserved,
                      reason, order_id, actor_staff_id, idempotency_key, created_at
                    ) VALUES (?, ?, 'RELEASE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid.uuid4()),
                        res["variant_id"],
                        res["quantity"],
                        inv["on_hand"],
                        inv["on_hand"],
                        inv["reserved"],
                        after_reserved,
                        f"Order {row['public_reference']} cancelled: {reason}",
                        row["id"],
                        staff_id,
                        f"cancel-rel:{res['id']}",
                        now,
                    ),
                )
                released_count += 1

        conn.execute(
            "INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_type, actor_id, note, created_at) VALUES (?, ?, ?, 'CANCELLED', 'STAFF', ?, ?, ?)",
            (str(uuid.uuid4()), row["id"], prev_status, staff_id, reason, now),
        )
        conn.execute(
            "INSERT INTO audit_logs (id, actor_staff_id, action, entity_type, entity_id, before_json, after_json, created_at) VALUES (?, ?, 'ORDER_CANCELLED', 'orders', ?, ?, ?, ?)",
            (str(uuid.uuid4()), staff_id, row["id"], json.dumps({"order_status": prev_status}), json.dumps({"order_status": "CANCELLED", "reason": reason, "reservationsReleased": released_count}), now),
        )
        conn.execute("COMMIT;")
        loaded = _load_full_order(conn, row["id"], include_admin_fields=True)
        loaded["alreadyCancelled"] = False
        loaded["reservationsReleased"] = released_count
        return loaded
    except Exception:
        conn.execute("ROLLBACK;")
        raise


def cmd_get_variant_stock(conn: sqlite3.Connection, payload: dict) -> dict:
    row = conn.execute(
        "SELECT v.id AS variant_id, v.sku, i.on_hand, i.reserved, (i.on_hand - i.reserved) AS available "
        "FROM product_variants v JOIN variant_inventory i ON i.variant_id = v.id WHERE v.id = ? OR v.sku = ?",
        (payload.get("variantId"), payload.get("sku")),
    ).fetchone()
    return {"stock": dict(row) if row else None}


COMMANDS = {
    "init": cmd_init,
    "import_geo": cmd_import_geo,
    "list_wilayas": cmd_list_wilayas,
    "list_communes": cmd_list_communes,
    "sync_catalog_item": cmd_sync_catalog_item,
    "sync_actor": cmd_sync_actor,
    "delivery_upsert": cmd_delivery_upsert,
    "delivery_quote": cmd_delivery_quote,
    "address_list": cmd_address_list,
    "address_create": cmd_address_create,
    "address_update": cmd_address_update,
    "address_delete": cmd_address_delete,
    "order_create_cod_tx": cmd_order_create_cod_tx,
    "order_get_guest": cmd_order_get_guest,
    "order_list_customer": cmd_order_list_customer,
    "order_get_customer": cmd_order_get_customer,
    "order_list_admin": cmd_order_list_admin,
    "order_get_admin": cmd_order_get_admin,
    "order_record_attempt": cmd_order_record_attempt,
    "order_confirm_cod_tx": cmd_order_confirm_cod_tx,
    "order_cancel_cod_tx": cmd_order_cancel_cod_tx,
    "get_variant_stock": cmd_get_variant_stock,
    **PAYMENT_COMMANDS,
    **SHIPMENT_NOTIF_COMMANDS,
    **ADMIN_BACKOFFICE_COMMANDS,
    **REPORT_AND_HEALTH_COMMANDS,
}


def main() -> None:
    req = json.loads(sys.stdin.read())
    db_path = req["dbPath"]
    command = req["command"]
    payload = req.get("payload", {})
    if command not in COMMANDS:
        print(json.dumps({"error": "UNKNOWN_COMMAND", "statusCode": 500, "message": command}))
        sys.exit(0)
    conn = connect(db_path)
    try:
        result = COMMANDS[command](conn, payload)
        print(json.dumps(result))
    except sqlite3.IntegrityError as exc:
        print(json.dumps({"error": "DB_INTEGRITY_ERROR", "statusCode": 409, "message": str(exc)}))
    except Exception as exc:
        print(json.dumps({"error": "DB_ERROR", "statusCode": 500, "message": str(exc)}))
    finally:
        conn.close()


if __name__ == "__main__":
    main()
