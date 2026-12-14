import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "../src/lib/security/password.mjs";
import {
  createCsrfToken,
  generatePublicOrderReference,
  signSessionToken,
  SlidingWindowRateLimiter,
  verifyCsrfToken,
  verifySessionToken,
} from "../src/lib/security/session.mjs";
import { assertPermission, ForbiddenError, hasPermission, PERMISSIONS, ROLES } from "../src/lib/security/rbac.mjs";

test("scrypt password hashing verifies valid passwords and rejects wrong/short passwords", () => {
  assert.throws(() => hashPassword("short"));
  const hash = hashPassword("AfafSecureAtelier#2026!");
  assert.equal(verifyPassword("AfafSecureAtelier#2026!", hash), true);
  assert.equal(verifyPassword("WrongPassword#2026!", hash), false);
});

test("HMAC session signing rejects tampered and expired tokens", () => {
  const secret = randomBytes(32).toString("hex");
  const token = signSessionToken({ sid: "s1", sub: "u1", roles: [ROLES.ADMIN] }, secret, 60);
  const verified = verifySessionToken(token, secret);
  assert.equal(verified.sub, "u1");

  const tampered = `${token.slice(0, -2)}AA`;
  assert.equal(verifySessionToken(tampered, secret), null);

  const expired = signSessionToken({ sid: "s2", sub: "u1" }, secret, -5);
  assert.equal(verifySessionToken(expired, secret), null);
});

test("CSRF verification, unguessable public order references, and rate limiting", () => {
  const csrfSecret = randomBytes(32).toString("hex");
  const csrf = createCsrfToken("session-123", csrfSecret);
  assert.equal(verifyCsrfToken(csrf, "session-123", csrfSecret), true);
  assert.equal(verifyCsrfToken(csrf, "session-other", csrfSecret), false);

  const ref1 = generatePublicOrderReference();
  const ref2 = generatePublicOrderReference();
  assert.match(ref1, /^AFAF-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
  assert.notEqual(ref1, ref2);

  const limiter = new SlidingWindowRateLimiter({ maxRequests: 2, windowMs: 1000 });
  assert.equal(limiter.consume("ip-1", 100).allowed, true);
  assert.equal(limiter.consume("ip-1", 200).allowed, true);
  assert.equal(limiter.consume("ip-1", 300).allowed, false);
  assert.equal(limiter.consume("ip-1", 1200).allowed, true);
});

test("6-role server-side RBAC enforces deny-by-default least privilege", () => {
  const owner = { id: "1", isActive: true, roles: [ROLES.OWNER_SUPER_ADMIN] };
  const inventoryMgr = { id: "2", isActive: true, roles: [ROLES.INVENTORY_MANAGER] };
  const support = { id: "3", isActive: true, roles: [ROLES.CUSTOMER_SUPPORT] };
  const disabledOwner = { id: "4", isActive: false, roles: [ROLES.OWNER_SUPER_ADMIN] };

  assert.equal(hasPermission(owner, PERMISSIONS.USERS_MANAGE_ROLES), true);
  assert.equal(hasPermission(owner, PERMISSIONS.PAYMENTS_RECONCILE), true);

  assert.equal(hasPermission(inventoryMgr, PERMISSIONS.INVENTORY_ADJUST), true);
  assert.equal(hasPermission(inventoryMgr, PERMISSIONS.PAYMENTS_RECONCILE), false);
  assert.equal(hasPermission(inventoryMgr, PERMISSIONS.ORDERS_CONFIRM_COD), false);

  assert.equal(hasPermission(support, PERMISSIONS.ORDERS_READ), true);
  assert.equal(hasPermission(support, PERMISSIONS.AUDIT_LOG_READ), false);
  assert.throws(() => assertPermission(support, PERMISSIONS.INVENTORY_ADJUST), ForbiddenError);

  assert.equal(hasPermission(disabledOwner, PERMISSIONS.DASHBOARD_VIEW), false);
});
