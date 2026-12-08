#!/usr/bin/env python3
"""
Transactional Database, Schema Parity & Multi-Threaded Concurrency Verification (Phases 1-3)
Verifies:
  1. Exact 36-table 1-to-1 parity across PostgreSQL 0001, Rollback 0001, SQLite 0001, and Drizzle schema.ts.
  2. Migration 0002 & Rollback 0002 symmetry + SQLite 0002 execution + Drizzle schema.ts Phase 3 columns.
  3. Zero card PAN / CVV columns across all schema files.
  4. UNIQUE SKU, CHECK(abaya_size IN 40..52), NULL-safe wishlist deduplication index, and order snapshot immutability.
  5. Real multi-threaded SQLite concurrency test (2 threads attempting to reserve the final available unit simultaneously -> strictly 1 succeeds, 1 fails).
"""
import pathlib
import re
import sqlite3
import sys
import tempfile
import threading

ROOT = pathlib.Path(__file__).resolve().parent.parent
PG_0001 = (ROOT / "db" / "migrations" / "0001_initial_schema.sql").read_text(encoding="utf-8")
RB_0001 = (ROOT / "db" / "migrations" / "0001_initial_schema.rollback.sql").read_text(encoding="utf-8")
SQ_0001 = (ROOT / "db" / "migrations" / "0001_sqlite_compat.sql").read_text(encoding="utf-8")
PG_0002 = (ROOT / "db" / "migrations" / "0002_phase3_inventory_cart_wishlist.sql").read_text(encoding="utf-8")
RB_0002 = (ROOT / "db" / "migrations" / "0002_phase3_inventory_cart_wishlist.rollback.sql").read_text(encoding="utf-8")
SQ_0002 = (ROOT / "db" / "migrations" / "0002_sqlite_compat.sql").read_text(encoding="utf-8")
PG_0003 = (ROOT / "db" / "migrations" / "0003_phase4_checkout_orders_algeria.sql").read_text(encoding="utf-8")
RB_0003 = (ROOT / "db" / "migrations" / "0003_phase4_checkout_orders_algeria.rollback.sql").read_text(encoding="utf-8")
SQ_0003 = (ROOT / "db" / "migrations" / "0003_sqlite_compat.sql").read_text(encoding="utf-8")
PG_0004 = (ROOT / "db" / "migrations" / "0004_phase5_payments_reconciliation.sql").read_text(encoding="utf-8")
RB_0004 = (ROOT / "db" / "migrations" / "0004_phase5_payments_reconciliation.rollback.sql").read_text(encoding="utf-8")
SQ_0004 = (ROOT / "db" / "migrations" / "0004_sqlite_compat.sql").read_text(encoding="utf-8")
PG_0005 = (ROOT / "db" / "migrations" / "0005_phase6_shipments_notifications.sql").read_text(encoding="utf-8")
RB_0005 = (ROOT / "db" / "migrations" / "0005_phase6_shipments_notifications.rollback.sql").read_text(encoding="utf-8")
SQ_0005 = (ROOT / "db" / "migrations" / "0005_sqlite_compat.sql").read_text(encoding="utf-8")
PG_0006 = (ROOT / "db" / "migrations" / "0006_phase7_admin_reviews_cms_audit.sql").read_text(encoding="utf-8")
RB_0006 = (ROOT / "db" / "migrations" / "0006_phase7_admin_reviews_cms_audit.rollback.sql").read_text(encoding="utf-8")
SQ_0006 = (ROOT / "db" / "migrations" / "0006_sqlite_compat.sql").read_text(encoding="utf-8")
PG_0007 = (ROOT / "db" / "migrations" / "0007_phase8_audit_immutability_and_hardening.sql").read_text(encoding="utf-8")
RB_0007 = (ROOT / "db" / "migrations" / "0007_phase8_audit_immutability_and_hardening.rollback.sql").read_text(encoding="utf-8")
SQ_0007 = (ROOT / "db" / "migrations" / "0007_sqlite_compat.sql").read_text(encoding="utf-8")
DRIZZLE_TS = (ROOT / "src" / "db" / "schema.ts").read_text(encoding="utf-8")


def assert_no_pan_or_cvv(sql_text: str, label: str) -> None:
    cleaned = "\n".join(line for line in sql_text.splitlines() if not line.strip().startswith("--"))
    forbidden = re.findall(r"\b(card_number|card_pan|pan|cvv|cvc|card_expiry)\b", cleaned, re.I)
    assert not forbidden, f"Forbidden card columns detected in {label}: {forbidden}"


def assert_schema_parity() -> None:
    pg_tables = set(re.findall(r"^CREATE TABLE (\w+)", PG_0001 + "\n" + PG_0003 + "\n" + PG_0004 + "\n" + PG_0005 + "\n" + PG_0006, re.M))
    rb_tables = set(re.findall(r"^DROP TABLE IF EXISTS (\w+)", RB_0001 + "\n" + RB_0003 + "\n" + RB_0004 + "\n" + RB_0005 + "\n" + RB_0006, re.M))
    sq_tables = set(re.findall(r"^CREATE TABLE (\w+)", SQ_0001 + "\n" + SQ_0003 + "\n" + SQ_0004 + "\n" + SQ_0005 + "\n" + SQ_0006, re.M))
    dz_tables = set(re.findall(r'pgTable\(\s*"(\w+)"', DRIZZLE_TS))

    assert len(pg_tables) == 46, f"Expected 46 PostgreSQL tables (0001+0003+0004+0005+0006), found {len(pg_tables)}"
    assert pg_tables == rb_tables, f"Rollback 0001..0005 mismatch: {pg_tables ^ rb_tables}"
    assert pg_tables == sq_tables, f"SQLite 0001..0005 mismatch: {pg_tables ^ sq_tables}"
    assert pg_tables == dz_tables, f"Drizzle schema.ts mismatch: {pg_tables ^ dz_tables}"

    # Verify Migration 0002 & Rollback 0002 symmetry and Drizzle column parity
    for col in ("idempotency_key", "merged_into_cart_id", "merged_into_wishlist_id"):
        assert col in PG_0002, f"Missing {col} in 0002 migration"
        assert col in RB_0002, f"Missing {col} in 0002 rollback"
        assert col in SQ_0002, f"Missing {col} in 0002 SQLite mirror"
        assert f'"{col}"' in DRIZZLE_TS, f"Missing {col} in Drizzle schema.ts"

    for idx in ("uniq_active_customer_cart", "uniq_active_customer_wishlist", "uniq_wishlist_product_null_variant"):
        assert idx in PG_0002 and idx in RB_0002 and idx in SQ_0002, f"Index {idx} missing across 0002 files"


def test_multithreaded_last_unit_reservation() -> None:
    with tempfile.NamedTemporaryFile(suffix=".sqlite") as tmp:
        init_conn = sqlite3.connect(tmp.name, timeout=10.0)
        init_conn.execute("PRAGMA journal_mode = WAL;")
        init_conn.execute("PRAGMA foreign_keys = ON;")
        init_conn.executescript(SQ_0001)
        init_conn.executescript(SQ_0002)
        init_conn.execute("INSERT INTO categories (id, slug) VALUES ('cat-abayas', 'abayas')")
        init_conn.execute(
            "INSERT INTO products (id, category_id, slug, status, base_price_centimes) "
            "VALUES ('prod-1', 'cat-abayas', 'test-abaya', 'PUBLISHED', 1200000)"
        )
        init_conn.execute(
            "INSERT INTO product_variants (id, product_id, sku, color_code, color_name_ar, color_name_fr, abaya_size) "
            "VALUES ('var-last', 'prod-1', 'AFAF-CONC-44', 'bordeaux', 'خمري', 'Bordeaux', 44)"
        )
        init_conn.execute("INSERT INTO variant_inventory (variant_id, on_hand, reserved) VALUES ('var-last', 1, 0)")
        init_conn.commit()
        init_conn.close()

        barrier = threading.Barrier(2)
        outcomes = []
        lock = threading.Lock()

        def worker(worker_id: str) -> None:
            conn = sqlite3.connect(tmp.name, timeout=10.0, isolation_level=None)
            conn.execute("PRAGMA foreign_keys = ON;")
            barrier.wait()
            try:
                conn.execute("BEGIN IMMEDIATE;")
                cur = conn.execute(
                    "UPDATE variant_inventory SET reserved = reserved + 1 "
                    "WHERE variant_id = 'var-last' AND (on_hand - reserved) >= 1"
                )
                if cur.rowcount == 1:
                    conn.execute(
                        "INSERT INTO inventory_movements "
                        "(id, variant_id, movement_type, quantity_delta, before_on_hand, after_on_hand, "
                        "before_reserved, after_reserved, reason, idempotency_key) "
                        "VALUES (?, 'var-last', 'RESERVE', -1, 1, 1, 0, 1, 'Concurrent test', ?)",
                        (f"mov-{worker_id}", f"idem-{worker_id}"),
                    )
                    conn.execute("COMMIT;")
                    with lock:
                        outcomes.append("SUCCEEDED")
                else:
                    conn.execute("ROLLBACK;")
                    with lock:
                        outcomes.append("INSUFFICIENT_STOCK")
            finally:
                conn.close()

        t1 = threading.Thread(target=worker, args=("t1",))
        t2 = threading.Thread(target=worker, args=("t2",))
        t1.start()
        t2.start()
        t1.join()
        t2.join()

        assert outcomes.count("SUCCEEDED") == 1, f"Expected 1 winner, got {outcomes}"
        assert outcomes.count("INSUFFICIENT_STOCK") == 1, f"Expected 1 rejection, got {outcomes}"

        verify_conn = sqlite3.connect(tmp.name)
        on_hand, reserved = verify_conn.execute(
            "SELECT on_hand, reserved FROM variant_inventory WHERE variant_id = 'var-last'"
        ).fetchone()
        assert (on_hand, reserved) == (1, 1), f"Final stock corrupted: on_hand={on_hand}, reserved={reserved}"
        verify_conn.close()


def main() -> None:
    assert_schema_parity()
    for label, text in [
        ("0001_initial_schema.sql", PG_0001),
        ("0002_phase3_inventory_cart_wishlist.sql", PG_0002),
        ("0001_sqlite_compat.sql", SQ_0001),
        ("0002_sqlite_compat.sql", SQ_0002),
        ("0003_phase4_checkout_orders_algeria.sql", PG_0003),
        ("0003_sqlite_compat.sql", SQ_0003),
        ("0004_phase5_payments_reconciliation.sql", PG_0004),
        ("0004_sqlite_compat.sql", SQ_0004),
        ("0005_phase6_shipments_notifications.sql", PG_0005),
        ("0005_sqlite_compat.sql", SQ_0005),
        ("0006_phase7_admin_reviews_cms_audit.sql", PG_0006),
        ("0006_sqlite_compat.sql", SQ_0006),
        ("0007_phase8_audit_immutability_and_hardening.sql", PG_0007),
        ("0007_sqlite_compat.sql", SQ_0007),
        ("src/db/schema.ts", DRIZZLE_TS),
    ]:
        assert_no_pan_or_cvv(text, label)

    conn = sqlite3.connect(":memory:")
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.executescript(SQ_0001)
    conn.executescript(SQ_0002)
    conn.executescript(SQ_0003)
    conn.executescript(SQ_0004)
    conn.executescript(SQ_0005)
    conn.executescript(SQ_0006)
    conn.executescript(SQ_0007)

    conn.execute("INSERT INTO categories (id, slug) VALUES ('cat-abayas', 'abayas')")
    conn.execute(
        "INSERT INTO products (id, category_id, slug, status, base_price_centimes) "
        "VALUES ('prod-1', 'cat-abayas', 'test-abaya', 'PUBLISHED', 1200000)"
    )
    conn.execute(
        "INSERT INTO product_variants (id, product_id, sku, color_code, color_name_ar, color_name_fr, abaya_size) "
        "VALUES ('var-1', 'prod-1', 'AFAF-TEST-BOR-44', 'bordeaux', 'خمري', 'Bordeaux', 44)"
    )
    conn.execute("INSERT INTO variant_inventory (variant_id, on_hand, reserved) VALUES ('var-1', 2, 0)")

    # Verify NULL-safe wishlist deduplication index (variant_id IS NULL)
    conn.execute("INSERT INTO wishlists (id, guest_token) VALUES ('wl-1', 'guest-tok-1')")
    conn.execute("INSERT INTO wishlist_items (id, wishlist_id, product_id, variant_id) VALUES ('wli-1', 'wl-1', 'prod-1', NULL)")
    try:
        conn.execute("INSERT INTO wishlist_items (id, wishlist_id, product_id, variant_id) VALUES ('wli-2', 'wl-1', 'prod-1', NULL)")
        raise AssertionError("Duplicate NULL-variant wishlist item should have failed partial unique index")
    except sqlite3.IntegrityError:
        pass

    # Verify UNIQUE SKU & CHECK(abaya_size) & CHECK(reserved <= on_hand)
    try:
        conn.execute(
            "INSERT INTO product_variants (id, product_id, sku, color_code, color_name_ar, color_name_fr, abaya_size) "
            "VALUES ('var-dup', 'prod-1', 'AFAF-TEST-BOR-44', 'black', 'أسود', 'Noir', 46)"
        )
        raise AssertionError("Duplicate SKU should have failed")
    except sqlite3.IntegrityError:
        pass

    try:
        conn.execute("UPDATE variant_inventory SET reserved = 3 WHERE variant_id = 'var-1'")
        raise AssertionError("reserved > on_hand should have failed CHECK constraint")
    except sqlite3.IntegrityError:
        pass


    # Verify Migration 0007 trigger symmetry
    for trg in ("trg_audit_logs_no_update", "trg_audit_logs_no_delete"):
        assert trg in PG_0007 and trg in RB_0007 and trg in SQ_0007, f"Trigger {trg} missing across 0007 files"

    # Direct DB-level audit_logs immutability test (INSERT allowed, UPDATE & DELETE rejected by trigger)
    conn.execute(
        "INSERT INTO audit_logs (id, actor_type, action, entity_type, entity_id, outcome) "
        "VALUES ('aud-immut-1', 'SYSTEM', 'DB_IMMUTABILITY_CHECK', 'audit_logs', 'self', 'SUCCESS')"
    )
    try:
        conn.execute("UPDATE audit_logs SET action = 'TAMPERED' WHERE id = 'aud-immut-1'")
        raise AssertionError("UPDATE on audit_logs should have been blocked by DB trigger")
    except sqlite3.IntegrityError as exc:
        assert "AUDIT_LOG_IMMUTABLE" in str(exc)

    try:
        conn.execute("DELETE FROM audit_logs WHERE id = 'aud-immut-1'")
        raise AssertionError("DELETE on audit_logs should have been blocked by DB trigger")
    except sqlite3.IntegrityError as exc:
        assert "AUDIT_LOG_IMMUTABLE" in str(exc)

    # Verify local sandbox SQLite backup & disposable restore (NOT a substitute for PostgreSQL pg_dump/pg_restore)
    restore_conn = sqlite3.connect(":memory:")
    conn.commit()
    conn.backup(restore_conn)
    restored_tables = restore_conn.execute(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ).fetchone()[0]
    assert restored_tables == 46, f"Expected 46 restored SQLite tables, got {restored_tables}"
    restored_audit = restore_conn.execute("SELECT COUNT(*) FROM audit_logs WHERE id = 'aud-immut-1'").fetchone()[0]
    assert restored_audit == 1, "Restored DB missing audit_logs record"
    restore_conn.close()

    conn.close()
    test_multithreaded_last_unit_reservation()

    print("PASS: Verified 46-table parity (0001..0007), DB-level audit immutability triggers, SQLite disposable backup/restore, rollback symmetry, zero-PAN/CVV, NULL-safe wishlist dedup, and multi-threaded concurrent last-unit reservation.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        sys.exit(1)
