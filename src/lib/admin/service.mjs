import { assertPermission, PERMISSIONS, ROLE_PERMISSION_MATRIX, ROLES } from "../security/rbac.mjs";
import { hashPassword } from "../security/password.mjs";
import { buildSafeCsv, sanitizeCmsContent } from "./csv.mjs";

const ALLOWED_SETTING_KEYS = new Set([
  "store_contact",
  "store_identity",
  "storefront_locale",
  "inventory_low_stock_threshold",
  "cod_operational_policy",
]);


const REPORT_SPECS = {
  sales: {
    cmd: "admin_report_sales",
    headers: [
      "public_reference",
      "order_status",
      "payment_method",
      "payment_status",
      "is_guest",
      "subtotal_centimes",
      "delivery_fee_centimes",
      "total_centimes",
      "wilaya_code_snapshot",
      "created_at",
    ],
  },
  products: {
    cmd: "admin_report_products",
    headers: [
      "product_id",
      "slug",
      "status",
      "base_price_centimes",
      "units_sold",
      "cancelled_units",
      "gross_revenue_centimes",
      "approved_reviews_count",
      "average_rating",
    ],
  },
  inventory: {
    cmd: "admin_report_inventory",
    headers: [
      "variant_id",
      "sku",
      "product_slug",
      "color_code",
      "abaya_size",
      "is_active",
      "on_hand",
      "reserved",
      "available",
      "movements_count",
      "is_low_stock",
    ],
  },
  orders: {
    cmd: "admin_report_orders",
    headers: [
      "public_reference",
      "order_status",
      "payment_method",
      "payment_status",
      "is_guest",
      "delivery_service_type",
      "wilaya_code_snapshot",
      "total_centimes",
      "created_at",
    ],
  },
  delivery: {
    cmd: "admin_report_delivery",
    headers: [
      "shipment_id",
      "order_reference",
      "provider_code",
      "service_type",
      "status",
      "tracking_number",
      "fee_centimes",
      "cod_collection_status",
      "created_at",
    ],
  },
  customers: {
    cmd: "admin_report_customers",
    headers: [
      "customer_id",
      "email",
      "full_name",
      "preferred_locale",
      "is_active",
      "orders_count",
      "non_cancelled_spend_centimes",
      "created_at",
    ],
  },
  payments: {
    cmd: "admin_report_payments",
    headers: [
      "payment_attempt_id",
      "order_reference",
      "method",
      "provider",
      "environment",
      "amount_centimes",
      "currency_code",
      "status",
      "reconciliation_status",
      "verified_at",
      "created_at",
    ],
  },
  cod: {
    cmd: "admin_report_cod",
    headers: [
      "order_reference",
      "order_status",
      "payment_status",
      "total_centimes",
      "shipment_status",
      "cod_collection_status",
      "cod_requested_amount_centimes",
      "created_at",
    ],
  },
};

export class AdminServiceError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message);
    this.name = "AdminServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Phase 7 Centralized Administration Back-Office Service.
 * Enforces server-side RBAC, last-Super-Admin protection, session revocation on privilege change,
 * verified-purchase review moderation, bilingual CMS publishing, safe CSV exports, and append-only audit logs.
 */
export class AdminBackOfficeService {
  constructor({ dbEngine, checkoutService, onStaffPrivilegeChanged = null, initialStaffDirectory = [] }) {
    if (!dbEngine || !checkoutService) {
      throw new Error("dbEngine and checkoutService are required");
    }
    this.db = dbEngine;
    this.checkoutService = checkoutService;
    this.onStaffPrivilegeChanged = onStaffPrivilegeChanged;
    this.initialStaffDirectory = initialStaffDirectory;
    this._staffSynced = false;
  }

  async ensureInitialized() {
    await this.checkoutService.ensureInitialized();
    if (!this._staffSynced) {
      this._staffSynced = true;
      if (this.initialStaffDirectory.length > 0) {
        await this.db.run("admin_staff_sync_directory_tx", { staff: this.initialStaffDirectory });
      }
    }
  }

  async findStaffByEmail(email) {
    await this.ensureInitialized();
    const res = await this.db.run("admin_staff_get_by_email", { email });
    return res.staff || null;
  }

  async getDashboard({ actorStaff }) {
    assertPermission(actorStaff, PERMISSIONS.DASHBOARD_VIEW);
    await this.ensureInitialized();
    return this.db.run("admin_dashboard_summary");
  }

  // --- Staff & Roles ---
  getRolePermissionMatrix({ actorStaff }) {
    assertPermission(actorStaff, PERMISSIONS.USERS_MANAGE_ROLES);
    const matrix = {};
    for (const [role, perms] of Object.entries(ROLE_PERMISSION_MATRIX)) {
      matrix[role] = Array.from(perms);
    }
    return { roles: Object.values(ROLES), permissions: Object.values(PERMISSIONS), matrix };
  }

  async listStaff({ actorStaff, q = null }) {
    assertPermission(actorStaff, PERMISSIONS.USERS_MANAGE_ROLES);
    await this.ensureInitialized();
    return this.db.run("admin_staff_list", { q });
  }

  async createStaff({ actorStaff, email, fullName, password, roles }) {
    assertPermission(actorStaff, PERMISSIONS.USERS_MANAGE_ROLES);
    await this.ensureInitialized();
    if (!Array.isArray(roles) || roles.length === 0) {
      throw new AdminServiceError("ROLES_REQUIRED", "At least one valid role is required");
    }
    const passwordHash = hashPassword(password);
    return this.db.run("admin_staff_create_tx", {
      email,
      fullName,
      passwordHash,
      roles,
      actorStaffId: actorStaff.sub || actorStaff.id,
    });
  }

  async updateStaffRoles({ actorStaff, targetStaffId, roles }) {
    assertPermission(actorStaff, PERMISSIONS.USERS_MANAGE_ROLES);
    await this.ensureInitialized();
    const actorId = actorStaff.sub || actorStaff.id;
    // Prevent self-escalation to OWNER_SUPER_ADMIN
    if (
      targetStaffId === actorId &&
      roles.includes(ROLES.OWNER_SUPER_ADMIN) &&
      !actorStaff.roles.includes(ROLES.OWNER_SUPER_ADMIN)
    ) {
      throw new AdminServiceError("PRIVILEGE_ESCALATION_BLOCKED", "Self-assignment of OWNER_SUPER_ADMIN is forbidden", 403);
    }
    const res = await this.db.run("admin_staff_update_roles_tx", {
      targetStaffId,
      roles,
      actorStaffId: actorId,
    });
    if (this.onStaffPrivilegeChanged) this.onStaffPrivilegeChanged(targetStaffId);
    return res;
  }

  async toggleStaffActive({ actorStaff, targetStaffId, isActive }) {
    assertPermission(actorStaff, PERMISSIONS.USERS_MANAGE_ROLES);
    await this.ensureInitialized();
    const res = await this.db.run("admin_staff_toggle_active_tx", {
      targetStaffId,
      isActive: Boolean(isActive),
      actorStaffId: actorStaff.sub || actorStaff.id,
    });
    if (!isActive && this.onStaffPrivilegeChanged) {
      this.onStaffPrivilegeChanged(targetStaffId);
    }
    return res;
  }

  // --- Customer Directory ---
  async listCustomers({ actorStaff, q = null }) {
    assertPermission(actorStaff, PERMISSIONS.CUSTOMERS_READ);
    await this.ensureInitialized();
    return this.db.run("admin_customers_list", { q });
  }

  async getCustomerDetail({ actorStaff, customerId }) {
    assertPermission(actorStaff, PERMISSIONS.CUSTOMERS_READ);
    await this.ensureInitialized();
    return this.db.run("admin_customer_detail", { customerId });
  }

  // --- Verified-Purchase Reviews & Moderation ---
  async submitVerifiedReview({ customerId, orderItemId, productId, rating, comment }) {
    await this.ensureInitialized();
    return this.db.run("review_create_verified_tx", {
      customerId,
      orderItemId,
      productId,
      rating,
      comment,
    });
  }

  async getPublicProductReviews(productId) {
    await this.ensureInitialized();
    return this.db.run("review_public_summary", { productId });
  }

  async listAdminReviews({ actorStaff, status = null }) {
    assertPermission(actorStaff, PERMISSIONS.REVIEWS_MODERATE);
    await this.ensureInitialized();
    return this.db.run("review_list_admin", { status });
  }

  async moderateReview({ actorStaff, reviewId, status, reason = "" }) {
    assertPermission(actorStaff, PERMISSIONS.REVIEWS_MODERATE);
    await this.ensureInitialized();
    return this.db.run("review_moderate_tx", {
      reviewId,
      status,
      reason,
      staffId: actorStaff.sub || actorStaff.id,
    });
  }

  // --- Bilingual CMS & Revision History ---
  async listCmsPages({ actorStaff }) {
    assertPermission(actorStaff, PERMISSIONS.CONTENT_WRITE);
    await this.ensureInitialized();
    return this.db.run("cms_list_admin");
  }

  async saveCmsDraft({ actorStaff, slug, locale, title, bodyMarkdown, seoTitle, seoDescription, requiresLegalApproval }) {
    assertPermission(actorStaff, PERMISSIONS.CONTENT_WRITE);
    await this.ensureInitialized();
    return this.db.run("cms_upsert_draft_tx", {
      slug,
      locale,
      title: sanitizeCmsContent(title),
      bodyMarkdown: sanitizeCmsContent(bodyMarkdown),
      seoTitle: seoTitle ? sanitizeCmsContent(seoTitle) : null,
      seoDescription: seoDescription ? sanitizeCmsContent(seoDescription) : null,
      requiresLegalApproval: Boolean(requiresLegalApproval),
      staffId: actorStaff.sub || actorStaff.id,
    });
  }

  async publishCmsPage({ actorStaff, pageId, legalApproved = false }) {
    // Controlled publishing: requires ADMIN or OWNER_SUPER_ADMIN (elevated over draft-only Marketing Manager)
    const isApprover =
      actorStaff?.isActive === true &&
      Array.isArray(actorStaff.roles) &&
      (actorStaff.roles.includes(ROLES.OWNER_SUPER_ADMIN) || actorStaff.roles.includes(ROLES.ADMIN));
    if (!isApprover) {
      throw new AdminServiceError("FORBIDDEN", "Publishing CMS pages requires ADMIN or OWNER_SUPER_ADMIN approval", 403);
    }
    await this.ensureInitialized();
    return this.db.run("cms_publish_tx", {
      pageId,
      legalApproved: Boolean(legalApproved),
      staffId: actorStaff.sub || actorStaff.id,
    });
  }

  async restoreCmsRevision({ actorStaff, pageId, version }) {
    assertPermission(actorStaff, PERMISSIONS.CONTENT_WRITE);
    await this.ensureInitialized();
    return this.db.run("cms_restore_revision_tx", {
      pageId,
      version,
      staffId: actorStaff.sub || actorStaff.id,
    });
  }

  // --- Internal Reports & Safe CSV Export ---
  async getSalesReport({ actorStaff, dateFrom = null, dateTo = null, status = null }) {
    assertPermission(actorStaff, PERMISSIONS.REPORTS_READ);
    await this.ensureInitialized();
    return this.db.run("admin_report_sales", { dateFrom, dateTo, status });
  }

  async exportSalesReportCsv({ actorStaff, dateFrom = null, dateTo = null, status = null }) {
    assertPermission(actorStaff, PERMISSIONS.REPORTS_EXPORT_CSV);
    const report = await this.getSalesReport({ actorStaff, dateFrom, dateTo, status });
    const headers = [
      "public_reference",
      "order_status",
      "payment_method",
      "payment_status",
      "is_guest",
      "subtotal_centimes",
      "delivery_fee_centimes",
      "total_centimes",
      "wilaya_code_snapshot",
      "created_at",
    ];
    return buildSafeCsv(headers, report.rows);
  }


  async getReport({ actorStaff, reportType, dateFrom = null, dateTo = null, status = null, limit = 200, offset = 0 }) {
    assertPermission(actorStaff, PERMISSIONS.REPORTS_READ);
    const spec = REPORT_SPECS[reportType];
    if (!spec) {
      throw new AdminServiceError("UNKNOWN_REPORT_TYPE", `Unsupported report type '${reportType}'`, 404);
    }
    await this.ensureInitialized();
    return this.db.run(spec.cmd, { dateFrom, dateTo, status, limit, offset });
  }

  async exportReportCsv({ actorStaff, reportType, dateFrom = null, dateTo = null, status = null, limit = 1000, offset = 0 }) {
    assertPermission(actorStaff, PERMISSIONS.REPORTS_EXPORT_CSV);
    const spec = REPORT_SPECS[reportType];
    if (!spec) {
      throw new AdminServiceError("UNKNOWN_REPORT_TYPE", `Unsupported report type '${reportType}'`, 404);
    }
    const report = await this.getReport({ actorStaff, reportType, dateFrom, dateTo, status, limit, offset });
    return buildSafeCsv(spec.headers, report.rows);
  }

  async getSystemReadiness() {
    await this.ensureInitialized();
    return this.db.run("system_readiness_check");
  }

  // --- Append-Only Audit Log ---
  async listAuditLogs({ actorStaff, action, entityType, actorStaffId, outcome, correlationId, limit, offset }) {
    assertPermission(actorStaff, PERMISSIONS.AUDIT_LOG_READ);
    await this.ensureInitialized();
    return this.db.run("audit_log_list", {
      action,
      entityType,
      actorStaffId,
      outcome,
      correlationId,
      limit,
      offset,
    });
  }

  // --- Centralized Operational Settings (Secrets Strictly Excluded) ---
  async listSettings({ actorStaff }) {
    assertPermission(actorStaff, PERMISSIONS.SETTINGS_WRITE);
    await this.ensureInitialized();
    return this.db.run("settings_get_all");
  }

  async updateSetting({ actorStaff, key, value }) {
    assertPermission(actorStaff, PERMISSIONS.SETTINGS_WRITE);
    if (!ALLOWED_SETTING_KEYS.has(key)) {
      throw new AdminServiceError(
        "INVALID_SETTING_KEY",
        `Setting '${key}' is not in the approved operational configuration schema`,
      );
    }
    const serialized = JSON.stringify(value ?? {});
    if (/(secret|password|apikey|private_key|token|pan|cvv)/i.test(serialized)) {
      throw new AdminServiceError("SECRETS_FORBIDDEN_IN_SETTINGS", "Secrets must be stored in environment/secrets manager, not store_settings", 400);
    }
    await this.ensureInitialized();
    return this.db.run("settings_upsert_tx", {
      key,
      value,
      staffId: actorStaff.sub || actorStaff.id,
    });
  }
}
