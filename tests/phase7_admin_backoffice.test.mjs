import test from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

import { buildSafeCsv, escapeCsvCell, sanitizeCmsContent } from "../src/lib/admin/csv.mjs";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";
import { ROLES } from "../src/lib/security/rbac.mjs";
import { createFoundationApp } from "../src/server/app.mjs";

function extractCookie(res, name) {
  const raw = res.headers.get("set-cookie") || "";
  const match = raw.match(new RegExp(`${name}=[^;]+`));
  if (!match) throw new Error(`Cookie ${name} not found in ${raw}`);
  return match[0];
}

async function createPhase7Harness() {
  const dbPath = join(tmpdir(), `afaf-p7-test-${randomBytes(6).toString("hex")}.sqlite`);
  const catalog = new CatalogRepository({
    initialProducts: [
      {
        id: "p7-abaya",
        slug: "abaya-p7-atelier",
        categorySlug: "abayas",
        status: "PUBLISHED",
        basePriceCentimes: 1250000,
        translations: {
          ar: { name: "عباءة اختبار الإدارة", description: "وصف اختباري" },
          fr: { name: "Abaya Test Back-Office", description: "Description test" },
        },
        variants: [
          {
            id: "v7-1",
            sku: "AFAF-P7-BOR-44",
            colorCode: "bordeaux",
            colorNameAr: "خمري",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 5,
            reserved: 0,
          },
        ],
      },
    ],
  });

  const staffDirectory = [
    {
      id: "staff-owner-7",
      email: "owner7@afaf-test.local",
      fullName: "Owner Super Admin",
      plainPasswordForTest: "Owner7StrongPass#2026!",
      isActive: true,
      roles: [ROLES.OWNER_SUPER_ADMIN],
    },
    {
      id: "staff-mkt-7",
      email: "marketing7@afaf-test.local",
      fullName: "Marketing Editor",
      plainPasswordForTest: "Mkt7StrongPass#2026!",
      isActive: true,
      roles: [ROLES.MARKETING_MANAGER],
    },
    {
      id: "staff-sup-7",
      email: "support7@afaf-test.local",
      fullName: "Customer Support",
      plainPasswordForTest: "Sup7StrongPass#2026!",
      isActive: true,
      roles: [ROLES.CUSTOMER_SUPPORT],
    },
  ];

  const customerDirectory = [
    {
      id: "cust-amina-7",
      email: "amina@afaf-test.local",
      fullName: "Amina Benali",
      phone: "+213551234567",
      plainPasswordForTest: "AminaPass#2026!",
      isActive: true,
    },
    {
      id: "cust-sara-7",
      email: "sara@afaf-test.local",
      fullName: "Sara Khelifi",
      phone: "+213661234567",
      plainPasswordForTest: "SaraPass#2026!",
      isActive: true,
    },
  ];

  const server = createFoundationApp({
    catalogRepository: catalog,
    staffDirectory,
    customerDirectory,
    dbPath,
  });

  for (const c of customerDirectory) {
    await server.checkoutService.syncActorToDb("CUSTOMER", c);
  }

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  async function loginStaff(email, password) {
    const res = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(res.status, 200, `Login failed for ${email}`);
    const body = await res.json();
    return { cookie: extractCookie(res, "afaf_session"), csrfToken: body.csrfToken, roles: body.roles };
  }

  async function loginCustomer(email, password) {
    const res = await fetch(`${base}/api/customer/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    const matched = customerDirectory.find((c) => c.email === email);
    return {
      cookie: extractCookie(res, "afaf_customer_session"),
      csrfToken: body.csrfToken,
      customer: matched,
    };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    for (const suffix of ["", "-wal", "-shm"]) {
      rmSync(`${dbPath}${suffix}`, { force: true });
    }
  }

  return { base, server, loginStaff, loginCustomer, close };
}

test("Phase 7 Unit: CSV formula injection protection & CMS XSS sanitization", () => {
  assert.equal(escapeCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
  assert.equal(escapeCsvCell("+1+1"), "'+1+1");
  assert.equal(escapeCsvCell("-2+3"), "'-2+3");
  assert.equal(escapeCsvCell("@SUM(A1:A2)"), "'@SUM(A1:A2)");
  assert.equal(escapeCsvCell("AFAF-2026-0001"), "AFAF-2026-0001");

  const csv = buildSafeCsv(["ref", "note"], [{ ref: "AFAF-1", note: "=HYPERLINK(\"http://evil\")" }]);
  assert.equal(csv, 'ref,note\r\nAFAF-1,"\'=HYPERLINK(""http://evil"")"\r\n');

  const dirty = '<p>Hello</p><script>alert(1)</script><img src=x onerror="alert(2)" /><a href="javascript:evil()">x</a>';
  const clean = sanitizeCmsContent(dirty);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /onerror/i);
  assert.doesNotMatch(clean, /javascript:/i);
});

test("Phase 7 Dashboard & Bilingual Admin HTML: empty DB aggregates, blocked integrations, AR RTL & FR LTR", async () => {
  const h = await createPhase7Harness();
  try {
    // Unauthenticated access denied
    const unauthApi = await fetch(`${h.base}/api/admin/dashboard`);
    assert.equal(unauthApi.status, 401);
    const unauthHtml = await fetch(`${h.base}/admin/dashboard`);
    assert.equal(unauthHtml.status, 401);

    const owner = await h.loginStaff("owner7@afaf-test.local", "Owner7StrongPass#2026!");
    const dashRes = await fetch(`${h.base}/api/admin/dashboard`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(dashRes.status, 200);
    const dash = await dashRes.json();

    assert.equal(dash.orders.total, 0);
    assert.equal(dash.revenueAndPayments.verifiedOnlinePaidCentimes, 0);
    assert.equal(dash.revenueAndPayments.codRemittedToMerchantCentimes, 0);
    assert.equal(dash.inventory.activeSkus, 1);
    assert.equal(dash.inventory.lowStockSkus, null);
    assert.ok(!dash.alerts.blockedIntegrations.includes("CIB_EDAHABIA_GATEWAY_PENDING_BANK_SATIM_ONBOARDING"));
    assert.ok(dash.alerts.blockedIntegrations.includes("POSTGRESQL_PRODUCTION_VERIFICATION_PENDING"));

    const arRes = await fetch(`${h.base}/admin/dashboard?locale=ar`, { headers: { Cookie: owner.cookie } });
    assert.equal(arRes.status, 200);
    const arHtml = await arRes.text();
    assert.match(arHtml, /<html lang="ar" dir="rtl">/);
    assert.match(arHtml, /AFAF_EL_ASLI_Master_Logo_Gold_Transparent\.png/);

    const frRes = await fetch(`${h.base}/admin/dashboard?locale=fr`, { headers: { Cookie: owner.cookie } });
    assert.equal(frRes.status, 200);
    const frHtml = await frRes.text();
    assert.match(frHtml, /<html lang="fr" dir="ltr">/);
  } finally {
    await h.close();
  }
});

test("Phase 7 Staff & Role Management: RBAC, Last Super Admin Guard, Session Revocation & Zero Hash Leakage", async () => {
  const h = await createPhase7Harness();
  try {
    const owner = await h.loginStaff("owner7@afaf-test.local", "Owner7StrongPass#2026!");
    const support = await h.loginStaff("support7@afaf-test.local", "Sup7StrongPass#2026!");

    // Non-owner cannot list or create staff
    const supDenied = await fetch(`${h.base}/api/admin/staff`, { headers: { Cookie: support.cookie } });
    assert.equal(supDenied.status, 403);

    // Role permission matrix
    const rolesRes = await fetch(`${h.base}/api/admin/roles`, { headers: { Cookie: owner.cookie } });
    assert.equal(rolesRes.status, 200);
    const rolesBody = await rolesRes.json();
    assert.equal(rolesBody.roles.length, 6);

    // Owner creates new Order Manager
    const createRes = await fetch(`${h.base}/api/admin/staff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({
        email: "new.ops@afaf-test.local",
        fullName: "Nadia Ops",
        password: "OpsStrongPassword#2026!",
        roles: [ROLES.ORDER_MANAGER],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const newStaffId = created.staff.id;
    assert.equal("password_hash" in created.staff, false);

    // List staff never exposes password hashes
    const listRes = await fetch(`${h.base}/api/admin/staff`, { headers: { Cookie: owner.cookie } });
    const listBody = await listRes.json();
    assert.equal(listBody.staff.some((s) => "password_hash" in s || "passwordHash" in s), false);

    // New staff logs in successfully
    const opsSession = await h.loginStaff("new.ops@afaf-test.local", "OpsStrongPassword#2026!");
    const opsCheck1 = await fetch(`${h.base}/api/admin/dashboard`, { headers: { Cookie: opsSession.cookie } });
    assert.equal(opsCheck1.status, 200);

    // Owner updates new staff roles -> existing session MUST be immediately invalidated (401)
    const roleUpdRes = await fetch(`${h.base}/api/admin/staff/${encodeURIComponent(newStaffId)}/roles`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({ roles: [ROLES.CUSTOMER_SUPPORT] }),
    });
    assert.equal(roleUpdRes.status, 200);

    const opsCheckAfterRoleChange = await fetch(`${h.base}/api/admin/dashboard`, {
      headers: { Cookie: opsSession.cookie },
    });
    assert.equal(opsCheckAfterRoleChange.status, 401);

    // Owner cannot demote or deactivate the last active OWNER_SUPER_ADMIN
    const demoteLastRes = await fetch(`${h.base}/api/admin/staff/staff-owner-7/roles`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({ roles: [ROLES.ADMIN] }),
    });
    assert.equal(demoteLastRes.status, 409);
    const demoteBody = await demoteLastRes.json();
    assert.equal(demoteBody.error, "LAST_SUPER_ADMIN_PROTECTED");

    const deactLastRes = await fetch(`${h.base}/api/admin/staff/staff-owner-7/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(deactLastRes.status, 409);
    const deactBody = await deactLastRes.json();
    assert.equal(deactBody.error, "LAST_SUPER_ADMIN_PROTECTED");
  } finally {
    await h.close();
  }
});

test("Phase 7 Customer Directory & Verified-Purchase Review Moderation Lifecycle", async () => {
  const h = await createPhase7Harness();
  try {
    const owner = await h.loginStaff("owner7@afaf-test.local", "Owner7StrongPass#2026!");
    const buyer = await h.loginCustomer("amina@afaf-test.local", "AminaPass#2026!");
    const stranger = await h.loginCustomer("sara@afaf-test.local", "SaraPass#2026!");

    // Import verified commune and configure delivery provider zone for Alger (16)
    await h.server.checkoutService.importVerifiedCommunes([
      {
        code: "1601",
        wilayaCode: "16",
        nameAr: "الجزائر الوسطى",
        nameFr: "Alger Centre",
        datasetSource: "JORADP Loi 26-06 Test",
        datasetVersion: "DZ-2026.06-TEST",
      },
    ]);
    await h.server.checkoutService.configureDeliveryProvider({
      actorStaff: { sub: "staff-owner-7", isActive: true, roles: [ROLES.OWNER_SUPER_ADMIN] },
      provider: { code: "p7_test_courier", name: "Test Courier", supportsHome: true, supportsStopDesk: false, isActive: true },
      zones: [
        {
          wilayaCode: "16",
          communeCode: "1601",
          communeName: "Alger Centre",
          homeServiceable: true,
          homeFeeCentimes: 50000,
          stopDeskServiceable: false,
          stopDeskFeeCentimes: null,
          isActive: true,
        },
      ],
    });

    // Buyer adds item to cart and places COD order
    const addRes = await fetch(`${h.base}/api/cart/items`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: buyer.cookie,
        "x-csrf-token": buyer.csrfToken,
      },
      body: JSON.stringify({ variantId: "v7-1", quantity: 1 }),
    });
    assert.equal(addRes.status, 200);

    const orderRes = await fetch(`${h.base}/api/checkout/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: buyer.cookie,
        "x-csrf-token": buyer.csrfToken,
      },
      body: JSON.stringify({
        idempotencyKey: "p7-order-review-1",
        paymentMethod: "COD",
        deliveryServiceType: "HOME",
        acceptTerms: true,
        acceptPrivacy: true,
        address: {
          recipientName: "Amina Benali",
          phone: "0551234567",
          wilayaCode: "16",
          communeCode: "1601",
          streetLine: "Rue Didouche 12",
        },
      }),
    });
    assert.equal(orderRes.status, 201);
    const orderData = await orderRes.json();
    const orderId = orderData.order.id;
    const orderItemId = orderData.items[0].id;

    // Customer Directory returns sanitized records (zero hashes)
    const custListRes = await fetch(`${h.base}/api/admin/customers?q=Amina`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(custListRes.status, 200);
    const custList = await custListRes.json();
    assert.equal(custList.customers.length, 1);
    assert.equal("password_hash" in custList.customers[0], false);

    const custDetailRes = await fetch(`${h.base}/api/admin/customers/${encodeURIComponent(buyer.customer.id)}`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(custDetailRes.status, 200);
    const custDetail = await custDetailRes.json();
    assert.equal(custDetail.orders.length, 1);

    // Stranger cannot review buyer's order item -> 403 UNVERIFIED_PURCHASE
    const unverifiedRes = await fetch(`${h.base}/api/customer/reviews`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: stranger.cookie,
        "x-csrf-token": stranger.csrfToken,
      },
      body: JSON.stringify({
        orderItemId,
        productId: "p7-abaya",
        rating: 5,
        comment: "Trying to fake review",
      }),
    });
    assert.equal(unverifiedRes.status, 403);
    assert.equal((await unverifiedRes.json()).error, "UNVERIFIED_PURCHASE");

    // Buyer cannot review before order is DELIVERED -> 409 PURCHASE_NOT_DELIVERED
    const notDeliveredRes = await fetch(`${h.base}/api/customer/reviews`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: buyer.cookie,
        "x-csrf-token": buyer.csrfToken,
      },
      body: JSON.stringify({
        orderItemId,
        productId: "p7-abaya",
        rating: 5,
        comment: "Very nice fabric",
      }),
    });
    assert.equal(notDeliveredRes.status, 409);
    assert.equal((await notDeliveredRes.json()).error, "PURCHASE_NOT_DELIVERED");

    // Confirm COD via admin API and mark DELIVERED
    const confRes = await fetch(`${h.base}/api/admin/orders/${encodeURIComponent(orderData.order.public_reference)}/confirm`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({ channel: "PHONE", notes: "Confirmed for review test" }),
    });
    assert.equal(confRes.status, 200);
    const { execFileSync } = await import("node:child_process");
    execFileSync("python3", [
      "-c",
      "import sqlite3, sys; c=sqlite3.connect(sys.argv[1]); c.execute(\"UPDATE orders SET order_status='DELIVERED' WHERE id=?\", (sys.argv[2],)); c.commit(); c.close()",
      h.server.checkoutService.db.dbPath,
      orderId,
    ]);

    // Buyer submits verified review -> 201 PENDING
    const submitRes = await fetch(`${h.base}/api/customer/reviews`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: buyer.cookie,
        "x-csrf-token": buyer.csrfToken,
      },
      body: JSON.stringify({
        orderItemId,
        productId: "p7-abaya",
        rating: 5,
        comment: "خياطة ممتازة وقماش مريح جداً",
      }),
    });
    assert.equal(submitRes.status, 201);
    const reviewId = (await submitRes.json()).review.id;

    // Duplicate review rejected -> 409
    const dupRes = await fetch(`${h.base}/api/customer/reviews`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: buyer.cookie,
        "x-csrf-token": buyer.csrfToken,
      },
      body: JSON.stringify({
        orderItemId,
        productId: "p7-abaya",
        rating: 4,
        comment: "Duplicate attempt",
      }),
    });
    assert.equal(dupRes.status, 409);

    // Public summary excludes PENDING review
    const pubBefore = await (await fetch(`${h.base}/api/products/p7-abaya/reviews`)).json();
    assert.equal(pubBefore.approvedCount, 0);

    // Rejecting without reason fails -> 400 REASON_REQUIRED
    const noReasonRes = await fetch(`${h.base}/api/admin/reviews/${encodeURIComponent(reviewId)}/moderate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({ status: "REJECTED", reason: "" }),
    });
    assert.equal(noReasonRes.status, 400);

    // Owner approves review -> public summary now includes it with rating 5
    const approveRes = await fetch(`${h.base}/api/admin/reviews/${encodeURIComponent(reviewId)}/moderate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({ status: "APPROVED", reason: "Verified customer feedback" }),
    });
    assert.equal(approveRes.status, 200);
    const approveData = await approveRes.json();
    assert.equal(approveData.history.length, 2);

    const pubAfter = await (await fetch(`${h.base}/api/products/p7-abaya/reviews`)).json();
    assert.equal(pubAfter.approvedCount, 1);
    assert.equal(pubAfter.averageRating, 5);
  } finally {
    await h.close();
  }
});

test("Phase 7 Bilingual CMS, Legal Approval Gate, Revision Restore, Reports CSV, Immutable Audit Log & Settings", async () => {
  const h = await createPhase7Harness();
  try {
    const owner = await h.loginStaff("owner7@afaf-test.local", "Owner7StrongPass#2026!");
    const marketing = await h.loginStaff("marketing7@afaf-test.local", "Mkt7StrongPass#2026!");
    const support = await h.loginStaff("support7@afaf-test.local", "Sup7StrongPass#2026!");

    // 1. Marketing Manager saves Arabic legal policy draft with XSS attempt
    const draftRes = await fetch(`${h.base}/api/admin/cms/pages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: marketing.cookie,
        "x-csrf-token": marketing.csrfToken,
      },
      body: JSON.stringify({
        slug: "returns-policy",
        locale: "ar",
        title: "سياسة الاسترجاع والاستبدال",
        bodyMarkdown: "نص مسودة أولية <script>alert('xss')</script>",
        requiresLegalApproval: true,
      }),
    });
    assert.equal(draftRes.status, 201);
    const draftData = await draftRes.json();
    const pageId = draftData.page.id;
    assert.equal(draftData.missingTranslationLocale, "fr");
    assert.doesNotMatch(draftData.page.body_markdown, /<script/i);
    assert.equal(draftData.page.status, "PENDING_LEGAL_REVIEW");

    // 2. Marketing Manager cannot publish (403)
    const mktPubRes = await fetch(`${h.base}/api/admin/cms/pages/${encodeURIComponent(pageId)}/publish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: marketing.cookie,
        "x-csrf-token": marketing.csrfToken,
      },
      body: JSON.stringify({ legalApproved: true }),
    });
    assert.equal(mktPubRes.status, 403);

    // 3. Owner cannot publish legal page without legalApproved=true (409)
    const noLegalRes = await fetch(`${h.base}/api/admin/cms/pages/${encodeURIComponent(pageId)}/publish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({ legalApproved: false }),
    });
    assert.equal(noLegalRes.status, 409);
    assert.equal((await noLegalRes.json()).error, "LEGAL_APPROVAL_REQUIRED");

    // 4. Owner publishes with legalApproved=true -> PUBLISHED
    const pubRes = await fetch(`${h.base}/api/admin/cms/pages/${encodeURIComponent(pageId)}/publish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({ legalApproved: true }),
    });
    assert.equal(pubRes.status, 200);
    assert.equal((await pubRes.json()).page.status, "PUBLISHED");

    // 5. Save v2 and restore v1 -> creates v3 DRAFT
    await fetch(`${h.base}/api/admin/cms/pages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: marketing.cookie,
        "x-csrf-token": marketing.csrfToken,
      },
      body: JSON.stringify({
        slug: "returns-policy",
        locale: "ar",
        title: "سياسة محدثة v2",
        bodyMarkdown: "محتوى النسخة الثانية",
        requiresLegalApproval: true,
      }),
    });
    const restoreRes = await fetch(`${h.base}/api/admin/cms/pages/${encodeURIComponent(pageId)}/restore`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: marketing.cookie,
        "x-csrf-token": marketing.csrfToken,
      },
      body: JSON.stringify({ version: 1 }),
    });
    assert.equal(restoreRes.status, 200);
    const restored = await restoreRes.json();
    assert.equal(restored.page.version, 3);
    assert.equal(restored.page.title, "سياسة الاسترجاع والاستبدال");

    // 6. Reports RBAC & CSV export
    const supRepDenied = await fetch(`${h.base}/api/admin/reports/sales`, { headers: { Cookie: support.cookie } });
    assert.equal(supRepDenied.status, 403);

    const repRes = await fetch(`${h.base}/api/admin/reports/sales`, { headers: { Cookie: owner.cookie } });
    assert.equal(repRes.status, 200);
    const repData = await repRes.json();
    assert.equal(repData.metrics.totalOrders, 0);

    const csvRes = await fetch(`${h.base}/api/admin/reports/sales.csv`, { headers: { Cookie: owner.cookie } });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get("content-type"), /text\/csv/);

    // 7. Operational Settings: approved key succeeds, secrets rejected
    const okSetting = await fetch(`${h.base}/api/admin/settings/inventory_low_stock_threshold`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({ value: { threshold: 3 } }),
    });
    assert.equal(okSetting.status, 200);

    const secretSetting = await fetch(`${h.base}/api/admin/settings/store_contact`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: owner.cookie,
        "x-csrf-token": owner.csrfToken,
      },
      body: JSON.stringify({ value: { apiKey: "sk-forbidden-secret" } }),
    });
    assert.equal(secretSetting.status, 400);
    assert.equal((await secretSetting.json()).error, "SECRETS_FORBIDDEN_IN_SETTINGS");

    // 8. Append-Only Audit Log: DELETE/PATCH blocked (405), GET returns recorded events
    const delAudit = await fetch(`${h.base}/api/admin/audit-logs`, {
      method: "DELETE",
      headers: { Cookie: owner.cookie },
    });
    assert.equal(delAudit.status, 405);
    assert.equal((await delAudit.json()).error, "AUDIT_LOG_IMMUTABLE");

    const auditRes = await fetch(`${h.base}/api/admin/audit-logs?action=STORE_SETTING_UPDATED`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(auditRes.status, 200);
    const auditData = await auditRes.json();
    assert.equal(auditData.total, 1);
    assert.equal(auditData.events[0].entity_id, "inventory_low_stock_threshold");
  } finally {
    await h.close();
  }
});
