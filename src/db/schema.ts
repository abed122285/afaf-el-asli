import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  bigint,
  smallint,
  char,
  timestamp,
  jsonb,
  primaryKey,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// 1. RBAC & Staff Authentication (6 tables)
export const roles = pgTable("roles", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 48 }).notNull().unique(),
  nameAr: varchar("name_ar", { length: 120 }).notNull(),
  nameFr: varchar("name_fr", { length: 120 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const permissions = pgTable("permissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  description: varchar("description", { length: 255 }).notNull(),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
    permissionId: uuid("permission_id").notNull().references(() => permissions.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })],
);

export const staffUsers = pgTable("staff_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  fullName: varchar("full_name", { length: 160 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  mfaEnabled: boolean("mfa_enabled").default(false).notNull(),
  mfaSecretEncrypted: text("mfa_secret_encrypted"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const staffUserRoles = pgTable(
  "staff_user_roles",
  {
    staffUserId: uuid("staff_user_id").notNull().references(() => staffUsers.id, { onDelete: "cascade" }),
    roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "restrict" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.staffUserId, t.roleId] })],
);

export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorType: varchar("actor_type", { length: 16 }).notNull(),
  actorId: uuid("actor_id").notNull(),
  tokenHash: char("token_hash", { length: 64 }).notNull().unique(),
  ipAddress: varchar("ip_address", { length: 64 }),
  userAgent: varchar("user_agent", { length: 512 }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 2. Customers & Algerian Addresses (2 tables)
export const customers = pgTable("customers", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 255 }).unique(),
  phoneE164: varchar("phone_e164", { length: 24 }).notNull().unique(),
  fullName: varchar("full_name", { length: 160 }).notNull(),
  passwordHash: text("password_hash"),
  preferredLocale: varchar("preferred_locale", { length: 5 }).default("ar").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const addresses = pgTable("addresses", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  label: varchar("label", { length: 80 }),
  recipientName: varchar("recipient_name", { length: 160 }).notNull(),
  phoneE164: varchar("phone_e164", { length: 24 }).notNull(),
  wilayaCode: char("wilaya_code", { length: 2 }).notNull(),
  communeName: varchar("commune_name", { length: 120 }).notNull(),
  streetLine: text("street_line").notNull(),
  deliveryNotes: text("delivery_notes"),
  communeCode: varchar("commune_code", { length: 16 }),
  postalCode: varchar("postal_code", { length: 16 }),
  neighborhoodLandmark: varchar("neighborhood_landmark", { length: 200 }),
  isDefault: boolean("is_default").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 3. Catalog, Translations, Variants & Media (6 tables)
export const categories = pgTable("categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
  sortOrder: integer("sort_order").default(0).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const categoryTranslations = pgTable(
  "category_translations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    categoryId: uuid("category_id").notNull().references(() => categories.id, { onDelete: "cascade" }),
    locale: varchar("locale", { length: 5 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
  },
  (t) => [uniqueIndex("uniq_category_translation_locale").on(t.categoryId, t.locale)],
);

export const products = pgTable("products", {
  id: uuid("id").defaultRandom().primaryKey(),
  categoryId: uuid("category_id").notNull().references(() => categories.id, { onDelete: "restrict" }),
  slug: varchar("slug", { length: 160 }).notNull().unique(),
  status: varchar("status", { length: 24 }).default("DRAFT").notNull(),
  basePriceCentimes: bigint("base_price_centimes", { mode: "number" }).notNull(),
  currencyCode: char("currency_code", { length: 3 }).default("DZD").notNull(),
  hasVerifiedDetails: boolean("has_verified_details").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const productTranslations = pgTable(
  "product_translations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    locale: varchar("locale", { length: 5 }).notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    shortDescription: text("short_description"),
    description: text("description"),
    fabricDetails: text("fabric_details"),
    careInstructions: text("care_instructions"),
    searchNormalized: text("search_normalized").default("").notNull(),
  },
  (t) => [uniqueIndex("uniq_product_translation_locale").on(t.productId, t.locale)],
);

export const productVariants = pgTable("product_variants", {
  id: uuid("id").defaultRandom().primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  sku: varchar("sku", { length: 64 }).notNull().unique(),
  colorCode: varchar("color_code", { length: 32 }).notNull(),
  colorHex: char("color_hex", { length: 7 }),
  colorNameAr: varchar("color_name_ar", { length: 80 }).notNull(),
  colorNameFr: varchar("color_name_fr", { length: 80 }).notNull(),
  abayaSize: smallint("abaya_size"),
  attributesJson: jsonb("attributes_json").default({}).notNull(),
  priceOverrideCentimes: bigint("price_override_centimes", { mode: "number" }),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const productMedia = pgTable("product_media", {
  id: uuid("id").defaultRandom().primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  colorCode: varchar("color_code", { length: 32 }),
  mediaType: varchar("media_type", { length: 16 }).notNull(),
  storageKey: text("storage_key").notNull(),
  altAr: varchar("alt_ar", { length: 255 }).default("").notNull(),
  altFr: varchar("alt_fr", { length: 255 }).default("").notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  isVerifiedAuthentic: boolean("is_verified_authentic").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 4. Transactional Inventory & Movements (3 tables)
export const variantInventory = pgTable("variant_inventory", {
  variantId: uuid("variant_id").primaryKey().references(() => productVariants.id, { onDelete: "cascade" }),
  onHand: integer("on_hand").default(0).notNull(),
  reserved: integer("reserved").default(0).notNull(),
  lowStockThreshold: integer("low_stock_threshold").default(3).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const inventoryMovements = pgTable("inventory_movements", {
  id: uuid("id").defaultRandom().primaryKey(),
  variantId: uuid("variant_id").notNull().references(() => productVariants.id, { onDelete: "restrict" }),
  movementType: varchar("movement_type", { length: 32 }).notNull(),
  quantityDelta: integer("quantity_delta").notNull(),
  beforeOnHand: integer("before_on_hand").notNull(),
  afterOnHand: integer("after_on_hand").notNull(),
  beforeReserved: integer("before_reserved").notNull(),
  afterReserved: integer("after_reserved").notNull(),
  reason: text("reason").notNull(),
  orderId: uuid("order_id"),
  actorStaffId: uuid("actor_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const stockReservations = pgTable("stock_reservations", {
  id: uuid("id").defaultRandom().primaryKey(),
  variantId: uuid("variant_id").notNull().references(() => productVariants.id, { onDelete: "restrict" }),
  orderId: uuid("order_id"),
  cartId: uuid("cart_id"),
  quantity: integer("quantity").notNull(),
  status: varchar("status", { length: 20 }).default("ACTIVE").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 5. Carts & Wishlists (4 tables)
export const carts = pgTable("carts", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  guestToken: varchar("guest_token", { length: 128 }).unique(),
  locale: varchar("locale", { length: 5 }).default("ar").notNull(),
  status: varchar("status", { length: 16 }).default("ACTIVE").notNull(),
  mergedIntoCartId: uuid("merged_into_cart_id"),
  mergedAt: timestamp("merged_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cartId: uuid("cart_id").notNull().references(() => carts.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").notNull().references(() => productVariants.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("uniq_cart_variant").on(t.cartId, t.variantId)],
);

export const wishlists = pgTable("wishlists", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "cascade" }),
  guestToken: varchar("guest_token", { length: 128 }).unique(),
  status: varchar("status", { length: 16 }).default("ACTIVE").notNull(),
  mergedIntoWishlistId: uuid("merged_into_wishlist_id"),
  mergedAt: timestamp("merged_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const wishlistItems = pgTable(
  "wishlist_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    wishlistId: uuid("wishlist_id").notNull().references(() => wishlists.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("uniq_wishlist_product_variant").on(t.wishlistId, t.productId, t.variantId)],
);

// 6. Delivery Providers & Zones (2 tables)
export const deliveryProviders = pgTable("delivery_providers", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 48 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  adapterType: varchar("adapter_type", { length: 32 }).default("MANUAL").notNull(),
  supportsHome: boolean("supports_home").default(true).notNull(),
  supportsStopDesk: boolean("supports_stop_desk").default(false).notNull(),
  isActive: boolean("is_active").default(false).notNull(),
  configVersion: varchar("config_version", { length: 32 }).default("v1").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const deliveryZones = pgTable(
  "delivery_zones",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    providerId: uuid("provider_id").notNull().references(() => deliveryProviders.id, { onDelete: "cascade" }),
    wilayaCode: char("wilaya_code", { length: 2 }).notNull(),
    communeCode: varchar("commune_code", { length: 32 }).default("*").notNull(),
    communeName: varchar("commune_name", { length: 120 }).notNull(),
    homeServiceable: boolean("home_serviceable").default(false).notNull(),
    stopDeskServiceable: boolean("stop_desk_serviceable").default(false).notNull(),
    stopDeskOfficeName: varchar("stop_desk_office_name", { length: 160 }),
    homeFeeCentimes: bigint("home_fee_centimes", { mode: "number" }),
    stopDeskFeeCentimes: bigint("stop_desk_fee_centimes", { mode: "number" }),
    estimatedDaysMin: smallint("estimated_days_min"),
    estimatedDaysMax: smallint("estimated_days_max"),
    stopDeskAddress: text("stop_desk_address"),
    configVersion: varchar("config_version", { length: 32 }).default("v1").notNull(),
    isActive: boolean("is_active").default(false).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("uniq_delivery_zone").on(t.providerId, t.wilayaCode, t.communeCode)],
);

// 7. Orders, Snapshots, Payments & Shipments (6 tables)
export const orders = pgTable("orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  publicReference: varchar("public_reference", { length: 32 }).notNull().unique(),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull().unique(),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  locale: varchar("locale", { length: 5 }).notNull(),
  currencyCode: char("currency_code", { length: 3 }).default("DZD").notNull(),
  paymentMethod: varchar("payment_method", { length: 16 }).notNull(),
  orderStatus: varchar("order_status", { length: 32 }).notNull(),
  paymentStatus: varchar("payment_status", { length: 24 }).notNull(),
  subtotalCentimes: bigint("subtotal_centimes", { mode: "number" }).notNull(),
  deliveryFeeCentimes: bigint("delivery_fee_centimes", { mode: "number" }).notNull(),
  totalCentimes: bigint("total_centimes", { mode: "number" }).notNull(),
  customerNameSnapshot: varchar("customer_name_snapshot", { length: 160 }).notNull(),
  customerPhoneSnapshot: varchar("customer_phone_snapshot", { length: 24 }).notNull(),
  customerEmailSnapshot: varchar("customer_email_snapshot", { length: 255 }),
  wilayaCodeSnapshot: char("wilaya_code_snapshot", { length: 2 }).notNull(),
  communeSnapshot: varchar("commune_snapshot", { length: 120 }).notNull(),
  addressSnapshot: text("address_snapshot").notNull(),
  deliveryServiceType: varchar("delivery_service_type", { length: 16 }).notNull(),
  cgvAcceptedVersion: varchar("cgv_accepted_version", { length: 32 }).notNull(),
  cgvAcceptedAt: timestamp("cgv_accepted_at", { withTimezone: true }).notNull(),
  codConfirmationAttempts: integer("cod_confirmation_attempts").default(0).notNull(),
  confirmedByStaffId: uuid("confirmed_by_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  isGuest: boolean("is_guest").default(true).notNull(),
  guestAccessTokenHash: char("guest_access_token_hash", { length: 64 }).unique(),
  communeCodeSnapshot: varchar("commune_code_snapshot", { length: 16 }),
  postalCodeSnapshot: varchar("postal_code_snapshot", { length: 16 }),
  neighborhoodSnapshot: varchar("neighborhood_snapshot", { length: 200 }),
  deliveryNotesSnapshot: text("delivery_notes_snapshot"),
  deliveryProviderCodeSnapshot: varchar("delivery_provider_code_snapshot", { length: 48 }),
  deliveryProviderNameSnapshot: varchar("delivery_provider_name_snapshot", { length: 120 }),
  pickupPointSnapshot: text("pickup_point_snapshot"),
  deliveryConfigVersionSnapshot: varchar("delivery_config_version_snapshot", { length: 32 }),
  privacyAcceptedVersion: varchar("privacy_accepted_version", { length: 32 }),
  privacyAcceptedAt: timestamp("privacy_accepted_at", { withTimezone: true }),
  cancellationReason: text("cancellation_reason"),
  cancelledByStaffId: uuid("cancelled_by_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const orderItems = pgTable("order_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
  variantId: uuid("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
  skuSnapshot: varchar("sku_snapshot", { length: 64 }).notNull(),
  productNameArSnapshot: varchar("product_name_ar_snapshot", { length: 200 }).notNull(),
  productNameFrSnapshot: varchar("product_name_fr_snapshot", { length: 200 }).notNull(),
  colorSnapshot: varchar("color_snapshot", { length: 80 }).notNull(),
  sizeOrAttrSnapshot: varchar("size_or_attr_snapshot", { length: 120 }).notNull(),
  unitPriceCentimes: bigint("unit_price_centimes", { mode: "number" }).notNull(),
  quantity: integer("quantity").notNull(),
  lineTotalCentimes: bigint("line_total_centimes", { mode: "number" }).notNull(),
});

export const orderStatusHistory = pgTable("order_status_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  fromStatus: varchar("from_status", { length: 32 }),
  toStatus: varchar("to_status", { length: 32 }).notNull(),
  actorType: varchar("actor_type", { length: 16 }).notNull(),
  actorId: uuid("actor_id"),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const paymentAttempts = pgTable("payment_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "restrict" }),
  provider: varchar("provider", { length: 48 }).notNull(),
  method: varchar("method", { length: 16 }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull().unique(),
  providerReference: varchar("provider_reference", { length: 128 }),
  amountCentimes: bigint("amount_centimes", { mode: "number" }).notNull(),
  currencyCode: char("currency_code", { length: 3 }).default("DZD").notNull(),
  status: varchar("status", { length: 24 }).notNull(),
  environment: varchar("environment", { length: 16 }).default("sandbox").notNull(),
  merchantReference: varchar("merchant_reference", { length: 128 }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  failureCode: varchar("failure_code", { length: 64 }),
  failureMessageSanitized: text("failure_message_sanitized"),
  reconciliationStatus: varchar("reconciliation_status", { length: 32 }).default("PENDING").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const paymentEvents = pgTable(
  "payment_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    paymentAttemptId: uuid("payment_attempt_id").notNull().references(() => paymentAttempts.id, { onDelete: "restrict" }),
    provider: varchar("provider", { length: 48 }).notNull(),
    providerEventId: varchar("provider_event_id", { length: 128 }).notNull(),
    eventType: varchar("event_type", { length: 64 }).notNull(),
    signatureVerified: boolean("signature_verified").default(false).notNull(),
    payloadRedactedJson: jsonb("payload_redacted_json").default({}).notNull(),
    verificationMethod: varchar("verification_method", { length: 48 }),
    mismatchFlagged: boolean("mismatch_flagged").default(false).notNull(),
    discrepancyReason: text("discrepancy_reason"),
    receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("uniq_provider_event").on(t.provider, t.providerEventId)],
);

export const shipments = pgTable("shipments", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "restrict" }),
  providerId: uuid("provider_id").references(() => deliveryProviders.id, { onDelete: "set null" }),
  serviceType: varchar("service_type", { length: 16 }).notNull(),
  trackingNumber: varchar("tracking_number", { length: 128 }),
  status: varchar("status", { length: 32 }).default("CREATED").notNull(),
  feeCentimes: bigint("fee_centimes", { mode: "number" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 8. Reviews, Notifications, Consent, CMS, Size Charts, Audit & Settings (7 tables)
export const reviews = pgTable("reviews", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderItemId: uuid("order_item_id").notNull().unique().references(() => orderItems.id, { onDelete: "restrict" }),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  rating: smallint("rating").notNull(),
  comment: text("comment").notNull(),
  isVerifiedPurchase: boolean("is_verified_purchase").default(true).notNull(),
  moderationStatus: varchar("moderation_status", { length: 20 }).default("PENDING").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  channel: varchar("channel", { length: 16 }).notNull(),
  category: varchar("category", { length: 16 }).notNull(),
  templateCode: varchar("template_code", { length: 64 }).notNull(),
  locale: varchar("locale", { length: 5 }).notNull(),
  recipient: varchar("recipient", { length: 255 }).notNull(),
  status: varchar("status", { length: 20 }).default("QUEUED").notNull(),
  attempts: integer("attempts").default(0).notNull(),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const consentRecords = pgTable("consent_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
  consentType: varchar("consent_type", { length: 32 }).notNull(),
  policyVersion: varchar("policy_version", { length: 32 }).notNull(),
  granted: boolean("granted").notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
});

export const contentPages = pgTable(
  "content_pages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: varchar("slug", { length: 96 }).notNull(),
    locale: varchar("locale", { length: 5 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    bodyMarkdown: text("body_markdown").notNull(),
    status: varchar("status", { length: 24 }).default("DRAFT").notNull(),
    updatedByStaffId: uuid("updated_by_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("uniq_content_page_slug_locale").on(t.slug, t.locale)],
);

export const sizeCharts = pgTable("size_charts", {
  id: uuid("id").defaultRandom().primaryKey(),
  productId: uuid("product_id").references(() => products.id, { onDelete: "cascade" }),
  version: varchar("version", { length: 32 }).notNull(),
  chartJson: jsonb("chart_json").notNull(),
  isApprovedByWorkshop: boolean("is_approved_by_workshop").default(false).notNull(),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorStaffId: uuid("actor_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
  action: varchar("action", { length: 80 }).notNull(),
  entityType: varchar("entity_type", { length: 64 }).notNull(),
  entityId: varchar("entity_id", { length: 64 }).notNull(),
  beforeJson: jsonb("before_json"),
  afterJson: jsonb("after_json"),
  ipAddress: varchar("ip_address", { length: 64 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const storeSettings = pgTable("store_settings", {
  key: varchar("key", { length: 80 }).primaryKey(),
  valueJson: jsonb("value_json").notNull(),
  updatedByStaffId: uuid("updated_by_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 9. Algeria Administrative Reference & Manual COD Confirmation Ledger (3 tables — Total: 39 tables)
export const algeriaWilayas = pgTable("algeria_wilayas", {
  code: char("code", { length: 2 }).primaryKey(),
  nameAr: varchar("name_ar", { length: 120 }).notNull(),
  nameFr: varchar("name_fr", { length: 120 }).notNull(),
  isTransitionWilaya: boolean("is_transition_wilaya").default(false).notNull(),
  parentWilayaCode: char("parent_wilaya_code", { length: 2 }),
  datasetSource: varchar("dataset_source", { length: 255 }).notNull(),
  datasetVersion: varchar("dataset_version", { length: 64 }).notNull(),
  retrievedAt: timestamp("retrieved_at", { withTimezone: true }).defaultNow().notNull(),
});

export const algeriaCommunes = pgTable("algeria_communes", {
  code: varchar("code", { length: 16 }).primaryKey(),
  wilayaCode: char("wilaya_code", { length: 2 }).notNull().references(() => algeriaWilayas.code, { onDelete: "restrict" }),
  nameAr: varchar("name_ar", { length: 120 }).notNull(),
  nameFr: varchar("name_fr", { length: 120 }).notNull(),
  datasetSource: varchar("dataset_source", { length: 255 }).notNull(),
  datasetVersion: varchar("dataset_version", { length: 64 }).notNull(),
  retrievedAt: timestamp("retrieved_at", { withTimezone: true }).defaultNow().notNull(),
});

export const orderConfirmationAttempts = pgTable("order_confirmation_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  staffUserId: uuid("staff_user_id").references(() => staffUsers.id, { onDelete: "set null" }),
  channel: varchar("channel", { length: 24 }).notNull(),
  outcome: varchar("outcome", { length: 32 }).notNull(),
  notes: text("notes"),
  attemptedAt: timestamp("attempted_at", { withTimezone: true }).defaultNow().notNull(),
});

// 10. Phase 5 Payment Status History & Reconciliation Ledger (2 tables — Total: 41 tables)
export const paymentStatusHistory = pgTable("payment_status_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  paymentAttemptId: uuid("payment_attempt_id").notNull().references(() => paymentAttempts.id, { onDelete: "restrict" }),
  fromStatus: varchar("from_status", { length: 24 }),
  toStatus: varchar("to_status", { length: 24 }).notNull(),
  source: varchar("source", { length: 32 }).notNull(),
  actorId: uuid("actor_id"),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const paymentReconciliations = pgTable("payment_reconciliations", {
  id: uuid("id").defaultRandom().primaryKey(),
  paymentAttemptId: uuid("payment_attempt_id").references(() => paymentAttempts.id, { onDelete: "restrict" }),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "restrict" }),
  provider: varchar("provider", { length: 48 }).notNull(),
  providerReference: varchar("provider_reference", { length: 128 }),
  merchantReference: varchar("merchant_reference", { length: 128 }),
  expectedAmountCentimes: bigint("expected_amount_centimes", { mode: "number" }),
  actualProviderAmountCentimes: bigint("actual_provider_amount_centimes", { mode: "number" }),
  expectedCurrency: char("expected_currency", { length: 3 }).default("DZD"),
  actualProviderCurrency: char("actual_provider_currency", { length: 3 }),
  reconciliationStatus: varchar("reconciliation_status", { length: 32 }).notNull(),
  discrepancyReason: text("discrepancy_reason"),
  reviewStatus: varchar("review_status", { length: 24 }).default("OPEN").notNull(),
  reviewedByStaffId: uuid("reviewed_by_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
  notes: text("notes"),
  reconciledAt: timestamp("reconciled_at", { withTimezone: true }).defaultNow().notNull(),
});

// 11. Phase 6 Shipment Tracking Events, Notification Attempts & Customer Preferences (3 tables — Total: 44 tables)
export const shipmentTrackingEvents = pgTable(
  "shipment_tracking_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    shipmentId: uuid("shipment_id").notNull().references(() => shipments.id, { onDelete: "cascade" }),
    providerCode: varchar("provider_code", { length: 48 }).notNull(),
    providerEventId: varchar("provider_event_id", { length: 128 }).notNull(),
    source: varchar("source", { length: 24 }).notNull(),
    normalizedStatus: varchar("normalized_status", { length: 32 }).notNull(),
    providerRawStatus: varchar("provider_raw_status", { length: 64 }),
    eventOccurredAt: timestamp("event_occurred_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
    locationText: varchar("location_text", { length: 200 }),
    note: text("note"),
    actorStaffId: uuid("actor_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
    signatureVerified: boolean("signature_verified").default(false).notNull(),
    discrepancyFlagged: boolean("discrepancy_flagged").default(false).notNull(),
    payloadRedactedJson: jsonb("payload_redacted_json").default({}).notNull(),
  },
  (t) => [uniqueIndex("uniq_ship_provider_event").on(t.providerCode, t.providerEventId)],
);

export const notificationAttempts = pgTable("notification_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  notificationId: uuid("notification_id").notNull().references(() => notifications.id, { onDelete: "cascade" }),
  attemptNumber: integer("attempt_number").notNull(),
  providerCode: varchar("provider_code", { length: 48 }).notNull(),
  outcome: varchar("outcome", { length: 32 }).notNull(),
  providerMessageRef: varchar("provider_message_ref", { length: 128 }),
  errorSanitized: text("error_sanitized"),
  isPermanentFailure: boolean("is_permanent_failure").default(false).notNull(),
  attemptedAt: timestamp("attempted_at", { withTimezone: true }).defaultNow().notNull(),
});

export const customerNotificationPreferences = pgTable("customer_notification_preferences", {
  customerId: uuid("customer_id").primaryKey().references(() => customers.id, { onDelete: "cascade" }),
  allowWhatsappTransactional: boolean("allow_whatsapp_transactional").default(true).notNull(),
  allowEmailTransactional: boolean("allow_email_transactional").default(true).notNull(),
  allowSmsTransactional: boolean("allow_sms_transactional").default(true).notNull(),
  marketingOptIn: boolean("marketing_opt_in").default(false).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 12. Phase 7 Review Moderation History & CMS Revisions (2 tables — Total: 46 tables)
export const reviewModerationHistory = pgTable("review_moderation_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  reviewId: uuid("review_id").notNull().references(() => reviews.id, { onDelete: "cascade" }),
  fromStatus: varchar("from_status", { length: 20 }),
  toStatus: varchar("to_status", { length: 20 }).notNull(),
  moderatorStaffId: uuid("moderator_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const contentPageRevisions = pgTable(
  "content_page_revisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contentPageId: uuid("content_page_id").notNull().references(() => contentPages.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    bodyMarkdown: text("body_markdown").notNull(),
    seoTitle: varchar("seo_title", { length: 200 }),
    seoDescription: text("seo_description"),
    status: varchar("status", { length: 24 }).notNull(),
    editorStaffId: uuid("editor_staff_id").references(() => staffUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("uniq_cms_page_version").on(t.contentPageId, t.version)],
);
