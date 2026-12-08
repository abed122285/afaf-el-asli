# AFAF EL ASLI — Environment Setup Guide

**Updated:** 2026-12-08

---

## 1. Prerequisites

### A. Offline / Sandbox Verification Mode (Works Immediately on Node 18 + Python 3.11)
- **Node.js** `>= 18.18.0` (verified on `v18.20.4`)
- **Python** `>= 3.10` with built-in `sqlite3` (verified on `3.11.2` / SQLite `3.40.1`)
- Zero external packages required to run the Phase 1 foundation server and full test suite.

### B. Full Production-Target Mode (Next.js + TypeScript + PostgreSQL + Drizzle)
- **Node.js** `>= 20.x` LTS & `npm` with internet access to install `package.json` dependencies
- **PostgreSQL** `16+` (local Docker or Algerian-hosted staging/production instance once `OPEN-04` is validated)

---

## 2. Quick Start — Sandbox Mode (Run & Verify Now)

```bash
cd afaf-el-asli
cp .env.example .env.local
# Run all Node.js unit/integration tests + SQLite transactional DB tests
npm run test:all

# Start the local bilingual (AR RTL / FR LTR) foundation server
npm run dev:sandbox
# Visit http://127.0.0.1:3000/ar and http://127.0.0.1:3000/fr
```

---

## 3. Full Next.js + PostgreSQL Setup (Connected Environment)

```bash
cd afaf-el-asli
cp .env.example .env.local
# Edit .env.local: set DATABASE_URL, SESSION_SECRET, CSRF_SECRET
npm install
npm run typecheck
npm run lint
npm run db:migrate
npm run test:all
npm run dev
```

---

## 4. Environment Variable Safety Rules

- Never commit `.env` or `.env.local` to Git.
- Generate `SESSION_SECRET` and `CSRF_SECRET` with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
- Keep `FEATURE_SIZE_ASSISTANT_AUTO=false`, `FEATURE_CIB_ENABLED=false`, `FEATURE_EDAHABIA_ENABLED=false`, and `PAYMENT_MODE=sandbox` until their respective Go-Live gates in `docs/OPEN_DECISIONS.md` are signed off.
