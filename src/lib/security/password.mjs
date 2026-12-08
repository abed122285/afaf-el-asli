import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const KEY_LENGTH = 64;

/**
 * Hashes a password with a per-user 16-byte random salt using Node.js crypto.scrypt.
 * Format: scrypt$N$r$p$<salt_hex>$<derived_key_hex>
 */
export function hashPassword(plainPassword) {
  if (typeof plainPassword !== "string" || plainPassword.length < 12) {
    throw new Error("Password must be a string of at least 12 characters");
  }
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(plainPassword, salt, KEY_LENGTH, SCRYPT_PARAMS).toString("hex");
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt}$${derived}`;
}

/**
 * Constant-time password verification against a stored scrypt hash.
 */
export function verifyPassword(plainPassword, storedHash) {
  if (typeof plainPassword !== "string" || typeof storedHash !== "string") {
    return false;
  }
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) {
    return false;
  }
  try {
    const derived = scryptSync(plainPassword, salt, KEY_LENGTH, { N, r, p });
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
