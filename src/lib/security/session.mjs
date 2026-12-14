import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input) {
  return Buffer.from(input, "base64url").toString("utf8");
}

/**
 * Signs a session payload with HMAC-SHA256.
 */
export function signSessionToken(payload, secret, ttlSeconds = 28800) {
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters");
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const body = { ...payload, iat: nowSec, exp: nowSec + ttlSeconds };
  const encoded = base64UrlEncode(JSON.stringify(body));
  const sig = createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

/**
 * Verifies an HMAC-SHA256 session token in constant time and enforces expiration.
 */
export function verifySessionToken(token, secret) {
  if (typeof token !== "string" || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = createHmac("sha256", secret).update(encoded).digest("base64url");
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp <= nowSec) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createCsrfToken(sessionId, csrfSecret) {
  if (!sessionId || !csrfSecret) throw new Error("sessionId and csrfSecret are required");
  return createHmac("sha256", csrfSecret).update(`csrf:${sessionId}`).digest("hex");
}

export function verifyCsrfToken(token, sessionId, csrfSecret) {
  if (typeof token !== "string" || !sessionId || !csrfSecret) return false;
  const expected = createCsrfToken(sessionId, csrfSecret);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Generates an unguessable, customer-safe public order reference (no sequential IDs).
 * Example: AFAF-7K9P-3M2X
 */
export function generatePublicOrderReference() {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes = randomBytes(8);
  let chars = "";
  for (let i = 0; i < 8; i += 1) {
    chars += alphabet[bytes[i] % alphabet.length];
  }
  return `AFAF-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * In-memory sliding-window rate limiter for auth, checkout, search, and tracking endpoints.
 */
export class SlidingWindowRateLimiter {
  constructor({ maxRequests = 10, windowMs = 60000 } = {}) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.buckets = new Map();
  }

  consume(key, nowMs = Date.now()) {
    const cutoff = nowMs - this.windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);
    if (timestamps.length >= this.maxRequests) {
      this.buckets.set(key, timestamps);
      return { allowed: false, remaining: 0, retryAfterMs: timestamps[0] + this.windowMs - nowMs };
    }
    timestamps.push(nowMs);
    this.buckets.set(key, timestamps);
    return { allowed: true, remaining: this.maxRequests - timestamps.length, retryAfterMs: 0 };
  }
}
