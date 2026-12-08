# AFAF EL ASLI — External Integrations & Adapter Contracts

**Version:** 1.0  
**Date:** 2026-12-08  
**Rule:** All external services are accessed through provider-neutral adapters (`src/lib/adapters/contracts.mjs`). No integration is claimed live until contracts, credentials, documentation, and sandbox/production tests are completed.

---

## 1. Payment Integration (`PaymentAdapter`)

- **Intended Methods:** Cash on Delivery (`COD`), `CIB`, `Edahabia`.
- **Current Status:**
  - `COD`: Core domain logic ready (starts `PENDING_CONFIRMATION`, `payment_status=UNPAID`, manual phone/WhatsApp confirmation required).
  - `CIB` / `Edahabia`: **Sandbox adapter implemented (`SatimSandboxPaymentAdapter`); live mode disabled (`FEATURE_CIB_ENABLED=false`, `FEATURE_EDAHABIA_ENABLED=false`, `PAYMENT_MODE=sandbox`)**.
- **Required Before Go-Live (`OPEN-17`):**
  1. Acquiring bank contract & merchant dossier approval.
  2. GIE Monétique Web-Marchand authorization & SATIM technical homologation.
  3. Explicit contractual confirmation that **both** CIB and Edahabia are supported.
  4. Sandbox & pre-production verification of success, failure, cancellation, timeout, duplicate callback, and refund flows.

---

## 2. Delivery & Courier Integration (`DeliveryAdapter`)

- **Intended Scope:** Up to 58 Algerian wilayas (Home Delivery & Stop Desk **only** where serviceable by a contracted courier).
- **Current Status:** **Adapter contract & manual shipment fallback implemented (`ManualDeliveryAdapter`); no live courier contracted (`OPEN-15`, `OPEN-16`)**.
- **Design Guarantees:**
  - `delivery_zones` table controls wilaya/commune/Stop Desk availability and fees per courier.
  - Unserviceable destinations or disabled Stop Desk offices are automatically hidden at checkout.
  - Manual tracking entry and status updates work without any courier API.

---

## 3. Customer Notifications (`NotificationAdapter`)

- **Intended Channels:** WhatsApp Business API, Email, SMS.
- **Current Status:** **Consent-aware adapter contract & bilingual AR/FR templates implemented; external providers disabled (`OPEN-18`)**.
- **Compliance Guarantees (PRD FR-176 – FR-178):**
  - `transactional` messages (order confirmation, payment receipt, shipping updates) are strictly separated from `marketing` messages.
  - `marketing` sends are **hard-blocked** in code unless an active, verifiable `consent_records` proof exists.
  - Notification dispatch failures are logged for retry and **never** fail or roll back an order creation.

---

## 4. Analytics & Tracking

- **Policy (PRD FR-193):** **Zero** third-party marketing pixels (Meta Pixel, Google Analytics, TikTok Pixel) at launch (`FEATURE_THIRD_PARTY_ANALYTICS=false`). Operational KPIs are computed strictly from first-party database records in `/admin/reports`.
