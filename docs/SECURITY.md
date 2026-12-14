# AFAF EL ASLI — Security Architecture & Controls

**Version:** 1.0  
**Date:** 2026-12-08  
**Compliance Context:** Algerian Law 18-05 (Art. 26–28), Law 18-07 amended by Law 25-11 (2025), OWASP ASVS Level 2 baseline.

---

## 1. Authentication & Session Security

- **Password Hashing (`src/lib/security/password.mjs`):** Uses Node.js built-in `crypto.scrypt` (`N=16384, r=8, p=1`, 64-byte derived key, 16-byte random salt per user) with `crypto.timingSafeEqual` verification. Zero plaintext or MD5/SHA1 hashes.
- **Session Management (`src/lib/security/session.mjs`):** Server-verified sessions signed with HMAC-SHA256 using `SESSION_SECRET`. Cookies enforce `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` in production (`COOKIE_SECURE=true`).
- **Staff Account Revocation:** Disabling a staff user (`is_active = false`) immediately revokes all active sessions in `sessions`.
- **MFA Requirement:** TOTP Multi-Factor Authentication is mandatory for all Admin/Staff roles before Go-Live (PRD §5.3).

---

## 2. Server-Side Deny-by-Default RBAC Matrix (`src/lib/security/rbac.mjs`)

All permissions are verified on the server before executing any read or write mutation. UI hiding is never treated as authorization.

| Permission | Owner / Super Admin | Admin | Order Manager | Inventory Manager | Marketing Manager | Customer Support |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `dashboard:view` | Yes | Yes | Yes | Yes | Yes | Yes |
| `orders:read` | Yes | Yes | Yes | No | No | Yes |
| `orders:confirm_cod` | Yes | Yes | Yes | No | No | No |
| `orders:update_status` | Yes | Yes | Yes | No | No | No |
| `orders:cancel` | Yes | Yes | Yes | No | No | No |
| `orders:manage_returns` | Yes | Yes | Yes | No | No | Yes |
| `products:read` | Yes | Yes | Yes | Yes | Yes | Yes |
| `products:write` | Yes | Yes | No | Yes | No | No |
| `inventory:read` | Yes | Yes | Yes | Yes | No | No |
| `inventory:adjust` | Yes | Yes | No | Yes | No | No |
| `customers:read` | Yes | Yes | Yes | No | No | Yes |
| `reviews:moderate` | Yes | Yes | No | No | Yes | Yes |
| `content:write` | Yes | Yes | No | No | Yes | No |
| `delivery:configure` | Yes | Yes | Yes | No | No | No |
| `payments:read` | Yes | Yes | No | No | No | No |
| `payments:reconcile` | Yes | No | No | No | No | No |
| `reports:read` | Yes | Yes | Yes | Yes | Yes | No |
| `reports:export_csv` | Yes | Yes | No | No | No | No |
| `users:manage_roles` | Yes | No | No | No | No | No |
| `audit_log:read` | Yes | Yes | No | No | No | No |
| `settings:write` | Yes | No | No | No | No | No |

---

## 3. Payment, Webhook & Order Privacy Controls

1. **Never Trust Client-Side Payment Status:** Browser redirects (`/payment/result?status=success`) NEVER mark an order `PAID`. Only a verified server-to-server webhook (HMAC signature verified via `timingSafeEqual`) or server-to-server provider status query may transition a payment to `SUCCEEDED`.
2. **Idempotency:** Checkout submissions require a unique `idempotency_key`; webhook ingestion enforces `UNIQUE(provider, provider_event_id)` to prevent duplicate stock deductions or duplicate invoices.
3. **Zero Card PAN / CVV Storage:** Card inputs occur strictly on the approved payment provider's hosted/certified flow. Our database schema contains zero card-number, expiry, or CVV columns.
4. **Public Order Reference Isolation:** Order tracking uses unguessable cryptographically random references (`AFAF-XXXX-XXXX` from `crypto.randomBytes`) plus phone/verification matching and exposes only customer-safe timeline states — never full street addresses, phones, or emails.

---

## 4. Application-Level Defenses

- **Output Escaping & XSS Prevention:** Strict HTML escaping on all dynamic server-rendered content + Content-Security-Policy (`default-src 'self'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`.
- **SQL Injection Prevention:** Parameterized queries exclusively (Drizzle ORM / bound SQL parameters).
- **CSRF Protection:** Synchronizer CSRF tokens (`timingSafeEqual`) validated on state-changing requests alongside `SameSite=Lax` cookies.
- **Rate Limiting:** Sliding-window rate limiter on `/api/auth/login`, `/api/checkout`, `/api/orders/track`, and `/api/search`.
- **Immutable Audit Logging:** All sensitive staff mutations (price change, stock adjustment, COD confirmation, order cancellation, payment reconciliation, role change, settings update) write append-only records to `audit_logs`.
