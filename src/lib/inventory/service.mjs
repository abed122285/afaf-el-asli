import { randomUUID } from "node:crypto";
import { assertPermission, PERMISSIONS } from "../security/rbac.mjs";

const ALLOWED_ADJUST_TYPES = new Set(["RESTOCK", "ADJUSTMENT", "RETURN_INSPECTED"]);

export class InventoryError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message);
    this.name = "InventoryError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Transactional per-SKU Inventory Service (Phase 3).
 *
 * - Enforces invariant: 0 <= reserved <= onHand; available = onHand - reserved.
 * - Uses per-SKU async mutex queues to serialize concurrent mutations atomically
 *   (preventing overselling under simultaneous requests).
 * - Maintains an immutable movement ledger and audit log.
 * - Supports idempotencyKey on adjust, reserve, and release operations.
 * - Cart operations MUST NEVER call reserveStock or decrement stock.
 */
export class InventoryService {
  constructor({ catalogRepository }) {
    if (!catalogRepository) throw new Error("catalogRepository is required");
    this.catalogRepository = catalogRepository;
    this.locks = new Map();
    this.movements = [];
    this.reservations = new Map();
    this.auditLogs = [];
    this.idempotencyCache = new Map();
  }

  _findVariantBySku(sku) {
    const target = String(sku || "").trim().toUpperCase();
    for (const product of this.catalogRepository.listAll()) {
      for (const variant of product.variants) {
        if (variant.sku === target) {
          return { product, variant };
        }
      }
    }
    return null;
  }

  _findVariantById(variantId) {
    for (const product of this.catalogRepository.listAll()) {
      for (const variant of product.variants) {
        if (variant.id === variantId) {
          return { product, variant };
        }
      }
    }
    return null;
  }

  async _withVariantLock(lockKey, fn) {
    const prev = this.locks.get(lockKey) || Promise.resolve();
    let release;
    const next = new Promise((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => next);
    this.locks.set(lockKey, chained);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.locks.get(lockKey) === chained) {
        this.locks.delete(lockKey);
      }
    }
  }

  _formatStockSnapshot(variant) {
    const onHand = variant.onHand ?? 0;
    const reserved = variant.reserved ?? 0;
    return {
      variantId: variant.id,
      sku: variant.sku,
      onHand,
      reserved,
      available: onHand - reserved,
      isActive: variant.isActive !== false,
    };
  }

  getStockBySku(sku) {
    const found = this._findVariantBySku(sku);
    if (!found) return null;
    return this._formatStockSnapshot(found.variant);
  }

  getStockByVariantId(variantId) {
    const found = this._findVariantById(variantId);
    if (!found) return null;
    return this._formatStockSnapshot(found.variant);
  }

  /**
   * Admin RBAC-protected stock adjustment (RESTOCK, ADJUSTMENT, RETURN_INSPECTED).
   */
  async adjustStock({
    sku,
    delta,
    movementType = "ADJUSTMENT",
    reason,
    actorStaff,
    idempotencyKey = null,
  }) {
    assertPermission(actorStaff, PERMISSIONS.INVENTORY_ADJUST);

    if (!ALLOWED_ADJUST_TYPES.has(movementType)) {
      throw new InventoryError(
        "INVALID_MOVEMENT_TYPE",
        `Allowed adjustment types: ${Array.from(ALLOWED_ADJUST_TYPES).join(", ")}`,
      );
    }
    if (!Number.isInteger(delta) || delta === 0) {
      throw new InventoryError("INVALID_DELTA", "delta must be a non-zero integer");
    }
    if (!reason || typeof reason !== "string" || reason.trim().length < 3) {
      throw new InventoryError("REASON_REQUIRED", "A non-empty audit reason is required");
    }

    const normalizedSku = String(sku || "").trim().toUpperCase();
    return this._withVariantLock(normalizedSku, async () => {
      if (idempotencyKey && this.idempotencyCache.has(`adjust:${idempotencyKey}`)) {
        return {
          ...this.idempotencyCache.get(`adjust:${idempotencyKey}`),
          idempotentReplay: true,
        };
      }

      const found = this._findVariantBySku(normalizedSku);
      if (!found) {
        throw new InventoryError("SKU_NOT_FOUND", `SKU '${normalizedSku}' not found`, 404);
      }
      const { variant } = found;
      const beforeOnHand = variant.onHand;
      const beforeReserved = variant.reserved;
      const afterOnHand = beforeOnHand + delta;

      if (afterOnHand < 0) {
        throw new InventoryError(
          "NEGATIVE_STOCK",
          `Cannot reduce on_hand below 0 (current: ${beforeOnHand}, delta: ${delta})`,
          409,
        );
      }
      if (afterOnHand < beforeReserved) {
        throw new InventoryError(
          "INVARIANT_VIOLATION",
          `Cannot reduce on_hand (${afterOnHand}) below active reserved stock (${beforeReserved})`,
          409,
        );
      }

      // Atomic state update + immutable ledger + audit log
      variant.onHand = afterOnHand;
      const movement = {
        id: randomUUID(),
        variantId: variant.id,
        sku: variant.sku,
        movementType,
        quantityDelta: delta,
        beforeOnHand,
        afterOnHand,
        beforeReserved,
        afterReserved: beforeReserved,
        reason: reason.trim(),
        actorStaffId: actorStaff.sub || actorStaff.id || null,
        idempotencyKey,
        createdAt: new Date().toISOString(),
      };
      this.movements.push(movement);

      this.auditLogs.push({
        id: randomUUID(),
        actorStaffId: actorStaff.sub || actorStaff.id || null,
        action: `INVENTORY_${movementType}`,
        entityType: "variant_inventory",
        entityId: variant.id,
        before: { sku: variant.sku, onHand: beforeOnHand, reserved: beforeReserved },
        after: { sku: variant.sku, onHand: afterOnHand, reserved: beforeReserved },
        reason: reason.trim(),
        createdAt: movement.createdAt,
      });

      const result = {
        stock: this._formatStockSnapshot(variant),
        movement,
        idempotentReplay: false,
      };
      if (idempotencyKey) {
        this.idempotencyCache.set(`adjust:${idempotencyKey}`, result);
      }
      return result;
    });
  }

  /**
   * Explicit transactional stock reservation (prevents concurrent overselling).
   * NOTE: Cart operations NEVER call this method.
   */
  async reserveStock({
    sku,
    quantity,
    reason = "Explicit transactional stock reservation",
    referenceId = null,
    ttlMinutes = 30,
    actorStaffId = null,
    idempotencyKey = null,
  }) {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new InventoryError("INVALID_QUANTITY", "quantity must be a positive integer");
    }

    const normalizedSku = String(sku || "").trim().toUpperCase();
    return this._withVariantLock(normalizedSku, async () => {
      if (idempotencyKey && this.idempotencyCache.has(`reserve:${idempotencyKey}`)) {
        return {
          ...this.idempotencyCache.get(`reserve:${idempotencyKey}`),
          idempotentReplay: true,
        };
      }

      const found = this._findVariantBySku(normalizedSku);
      if (!found) {
        throw new InventoryError("SKU_NOT_FOUND", `SKU '${normalizedSku}' not found`, 404);
      }
      const { product, variant } = found;
      if (product.status !== "PUBLISHED" || variant.isActive === false) {
        throw new InventoryError("VARIANT_UNAVAILABLE", "Variant is not sellable", 409);
      }

      // Yield microtask to genuinely exercise async concurrency lock under Promise.all
      await Promise.resolve();

      const beforeOnHand = variant.onHand;
      const beforeReserved = variant.reserved;
      const available = beforeOnHand - beforeReserved;
      if (quantity > available) {
        throw new InventoryError(
          "INSUFFICIENT_STOCK",
          `Insufficient available stock for ${variant.sku}: requested ${quantity}, available ${available}`,
          409,
        );
      }

      const afterReserved = beforeReserved + quantity;
      variant.reserved = afterReserved;

      const reservation = {
        id: randomUUID(),
        variantId: variant.id,
        sku: variant.sku,
        quantity,
        status: "ACTIVE",
        referenceId,
        idempotencyKey,
        expiresAt: new Date(Date.now() + ttlMinutes * 60000).toISOString(),
        createdAt: new Date().toISOString(),
      };
      this.reservations.set(reservation.id, reservation);

      const movement = {
        id: randomUUID(),
        variantId: variant.id,
        sku: variant.sku,
        movementType: "RESERVE",
        quantityDelta: -quantity,
        beforeOnHand,
        afterOnHand: beforeOnHand,
        beforeReserved,
        afterReserved,
        reason,
        actorStaffId,
        idempotencyKey,
        createdAt: reservation.createdAt,
      };
      this.movements.push(movement);

      const result = {
        reservation,
        stock: this._formatStockSnapshot(variant),
        movement,
        idempotentReplay: false,
      };
      if (idempotencyKey) {
        this.idempotencyCache.set(`reserve:${idempotencyKey}`, result);
      }
      return result;
    });
  }

  /**
   * Explicit transactional release of an ACTIVE reservation (idempotent).
   */
  async releaseReservation({
    reservationId,
    reason = "Reservation released",
    actorStaff = null,
    idempotencyKey = null,
  }) {
    const existing = this.reservations.get(reservationId);
    if (!existing) {
      throw new InventoryError("RESERVATION_NOT_FOUND", "Reservation not found", 404);
    }

    return this._withVariantLock(existing.sku, async () => {
      const resv = this.reservations.get(reservationId);
      if (resv.status === "RELEASED") {
        const current = this.getStockBySku(resv.sku);
        return { reservation: resv, stock: current, movement: null, idempotentReplay: true };
      }
      if (resv.status !== "ACTIVE") {
        throw new InventoryError(
          "RESERVATION_NOT_ACTIVE",
          `Cannot release reservation in status '${resv.status}'`,
          409,
        );
      }

      const found = this._findVariantBySku(resv.sku);
      if (!found) {
        throw new InventoryError("SKU_NOT_FOUND", `SKU '${resv.sku}' not found`, 404);
      }
      const { variant } = found;
      const beforeOnHand = variant.onHand;
      const beforeReserved = variant.reserved;
      const afterReserved = Math.max(0, beforeReserved - resv.quantity);

      variant.reserved = afterReserved;
      resv.status = "RELEASED";
      resv.releasedAt = new Date().toISOString();

      const movement = {
        id: randomUUID(),
        variantId: variant.id,
        sku: variant.sku,
        movementType: "RELEASE",
        quantityDelta: resv.quantity,
        beforeOnHand,
        afterOnHand: beforeOnHand,
        beforeReserved,
        afterReserved,
        reason,
        actorStaffId: actorStaff ? actorStaff.sub || actorStaff.id || null : null,
        idempotencyKey,
        createdAt: resv.releasedAt,
      };
      this.movements.push(movement);

      if (actorStaff) {
        this.auditLogs.push({
          id: randomUUID(),
          actorStaffId: actorStaff.sub || actorStaff.id || null,
          action: "INVENTORY_RESERVATION_RELEASED",
          entityType: "stock_reservations",
          entityId: resv.id,
          before: { status: "ACTIVE", reserved: beforeReserved },
          after: { status: "RELEASED", reserved: afterReserved },
          reason,
          createdAt: resv.releasedAt,
        });
      }

      return {
        reservation: resv,
        stock: this._formatStockSnapshot(variant),
        movement,
        idempotentReplay: false,
      };
    });
  }

  listMovements(sku = null) {
    if (!sku) return [...this.movements];
    const target = String(sku).trim().toUpperCase();
    return this.movements.filter((m) => m.sku === target);
  }

  listAuditLogs() {
    return [...this.auditLogs];
  }
}
