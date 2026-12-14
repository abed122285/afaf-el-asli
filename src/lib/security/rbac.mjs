export const ROLES = Object.freeze({
  OWNER_SUPER_ADMIN: "OWNER_SUPER_ADMIN",
  ADMIN: "ADMIN",
  ORDER_MANAGER: "ORDER_MANAGER",
  INVENTORY_MANAGER: "INVENTORY_MANAGER",
  MARKETING_MANAGER: "MARKETING_MANAGER",
  CUSTOMER_SUPPORT: "CUSTOMER_SUPPORT",
});

export const PERMISSIONS = Object.freeze({
  DASHBOARD_VIEW: "dashboard:view",
  ORDERS_READ: "orders:read",
  ORDERS_CONFIRM_COD: "orders:confirm_cod",
  ORDERS_UPDATE_STATUS: "orders:update_status",
  ORDERS_CANCEL: "orders:cancel",
  ORDERS_MANAGE_RETURNS: "orders:manage_returns",
  PRODUCTS_READ: "products:read",
  PRODUCTS_WRITE: "products:write",
  INVENTORY_READ: "inventory:read",
  INVENTORY_ADJUST: "inventory:adjust",
  CUSTOMERS_READ: "customers:read",
  REVIEWS_MODERATE: "reviews:moderate",
  CONTENT_WRITE: "content:write",
  DELIVERY_CONFIGURE: "delivery:configure",
  PAYMENTS_READ: "payments:read",
  PAYMENTS_RECONCILE: "payments:reconcile",
  REPORTS_READ: "reports:read",
  REPORTS_EXPORT_CSV: "reports:export_csv",
  USERS_MANAGE_ROLES: "users:manage_roles",
  AUDIT_LOG_READ: "audit_log:read",
  SETTINGS_WRITE: "settings:write",
});

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const ROLE_PERMISSION_MATRIX = Object.freeze({
  [ROLES.OWNER_SUPER_ADMIN]: new Set(ALL_PERMISSIONS),
  [ROLES.ADMIN]: new Set([
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.ORDERS_READ,
    PERMISSIONS.ORDERS_CONFIRM_COD,
    PERMISSIONS.ORDERS_UPDATE_STATUS,
    PERMISSIONS.ORDERS_CANCEL,
    PERMISSIONS.ORDERS_MANAGE_RETURNS,
    PERMISSIONS.PRODUCTS_READ,
    PERMISSIONS.PRODUCTS_WRITE,
    PERMISSIONS.INVENTORY_READ,
    PERMISSIONS.INVENTORY_ADJUST,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.REVIEWS_MODERATE,
    PERMISSIONS.CONTENT_WRITE,
    PERMISSIONS.DELIVERY_CONFIGURE,
    PERMISSIONS.PAYMENTS_READ,
    PERMISSIONS.REPORTS_READ,
    PERMISSIONS.REPORTS_EXPORT_CSV,
    PERMISSIONS.AUDIT_LOG_READ,
  ]),
  [ROLES.ORDER_MANAGER]: new Set([
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.ORDERS_READ,
    PERMISSIONS.ORDERS_CONFIRM_COD,
    PERMISSIONS.ORDERS_UPDATE_STATUS,
    PERMISSIONS.ORDERS_CANCEL,
    PERMISSIONS.ORDERS_MANAGE_RETURNS,
    PERMISSIONS.PRODUCTS_READ,
    PERMISSIONS.INVENTORY_READ,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.DELIVERY_CONFIGURE,
    PERMISSIONS.REPORTS_READ,
  ]),
  [ROLES.INVENTORY_MANAGER]: new Set([
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.PRODUCTS_READ,
    PERMISSIONS.PRODUCTS_WRITE,
    PERMISSIONS.INVENTORY_READ,
    PERMISSIONS.INVENTORY_ADJUST,
    PERMISSIONS.REPORTS_READ,
  ]),
  [ROLES.MARKETING_MANAGER]: new Set([
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.PRODUCTS_READ,
    PERMISSIONS.REVIEWS_MODERATE,
    PERMISSIONS.CONTENT_WRITE,
    PERMISSIONS.REPORTS_READ,
  ]),
  [ROLES.CUSTOMER_SUPPORT]: new Set([
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.ORDERS_READ,
    PERMISSIONS.ORDERS_MANAGE_RETURNS,
    PERMISSIONS.PRODUCTS_READ,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.REVIEWS_MODERATE,
  ]),
});

/**
 * Deny-by-default server-side permission check.
 */
export function hasPermission(staffActor, permission) {
  if (!staffActor || staffActor.isActive !== true || !Array.isArray(staffActor.roles)) {
    return false;
  }
  return staffActor.roles.some((role) => {
    const perms = ROLE_PERMISSION_MATRIX[role];
    return Boolean(perms && perms.has(permission));
  });
}

export class ForbiddenError extends Error {
  constructor(permission) {
    super(`Forbidden: missing required server-side permission '${permission}'`);
    this.name = "ForbiddenError";
    this.statusCode = 403;
    this.permission = permission;
  }
}

export function assertPermission(staffActor, permission) {
  if (!hasPermission(staffActor, permission)) {
    throw new ForbiddenError(permission);
  }
}
