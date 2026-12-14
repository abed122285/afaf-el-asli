# تحسين أداء قاعدة بيانات Supabase PostgreSQL 17 وبيئة Vercel Serverless (المستوى 2)

توثّق هذه الوثيقة ترقيات المستوى الثاني (Level 2) لطبقة قاعدة البيانات في منصة **عفاف الأصلي (AFAF EL ASLI)**، والمُنفَّذة وفق أفضل ممارسات **Supabase PostgreSQL 17** وبيئة التشغيل اللامركزية **Vercel Serverless Functions** دون تعديل الهجرات التاريخية (`0001`–`0007`) ودون كسر أي اختبار قائم.

---

## 1. ملخص الملفات المعدّلة والجديدة

- `db/migrations/0008_level2_performance_indexes.sql`: هجرة SQL آمنة وقابلة للتكرار (`CREATE INDEX IF NOT EXISTS`) تضيف **17 فهرساً** جزئياً ومركّباً ومغطّياً (`Partial` / `Composite` / `Covering INCLUDE`) مبنية حصراً على أسماء الجداول والأعمدة الموثّقة في الهجرات `0001`–`0007` واستعلامات `src/db/pg/*.mjs`.
- `src/db/postgres-engine.mjs`: تحصين إعدادات تجميع الاتصالات (`pg.Pool`) لبيئة Vercel Serverless + Supabase Supavisor/PgBouncer مع حماية ضد تسرب الاتصالات الخاملة أو تعليق المعاملات.

---

## 2. الفهارس المضافة في `0008_level2_performance_indexes.sql`

> ملاحظة: فهارس مثل `idx_orders_status` و`idx_orders_status_created_at` (`order_status, created_at DESC`) و`idx_orders_payment_method_status` و`idx_orders_customer_created_at` و`idx_audit_logs_action_created` موجودة مسبقاً في الهجرات `0001` و`0006` و`0007`، لذا تركّز الهجرة `0008` على الفجوات الحقيقية والمسارات الساخنة غير المفهرسة أو التي تحتاج إلى فهارس جزئية ومغطّية أصغر وأسرع.

### أ. الطلبات وطابور تأكيد الدفع عند الاستلام (Orders & COD Queue)

| اسم الفهرس | الجدول والأعمدة | الشرط الجزئي / التغطية | الاستعلام المُسرَّع |
| :--- | :--- | :--- | :--- |
| `idx_orders_cod_pending_confirmation` | `orders (created_at DESC)` | `WHERE payment_method = 'COD' AND order_status = 'PENDING_CONFIRMATION'` | طابور تأكيد طلبات الدفع عند الاستلام (فهرس جزئي صغير لا يتضخم بالطلبات المكتملة أو الملغاة). |
| `idx_orders_wilaya_status_created` | `orders (wilaya_code_snapshot, order_status, created_at DESC)` | — | تقارير الطلبات حسب الولاية (`admin_report_orders` عبر `GROUP BY wilaya_code_snapshot`) ومرشّحات لوحة التحكم. |
| `idx_order_status_history_order_created` | `order_status_history (order_id, created_at ASC)` | — | فهرسة المفتاح الأجنبي المفقود + الترتيب الزمني في `loadFullOrderPg` (`WHERE order_id = $1 ORDER BY created_at ASC`). |
| `idx_stock_reservations_order_active` | `stock_reservations (order_id, variant_id)` | `WHERE status = 'ACTIVE'` | استعلام قفل الحجوزات النشطة `FOR UPDATE` عند إلغاء طلب COD أو فشل الدفع الإلكتروني (`pg-orders.mjs`, `pg-payments.mjs`). |

### ب. الكتالوج المنشور والمتغيرات النشطة (Storefront Catalog & Active Variants)

| اسم الفهرس | الجدول والأعمدة | الشرط الجزئي / التغطية | الاستعلام المُسرَّع |
| :--- | :--- | :--- | :--- |
| `idx_products_published_category_created` | `products (category_id, created_at DESC)` | `WHERE status = 'PUBLISHED'` | تصفح واجهة المتجر للمنتجات المنشورة فقط (يستبعد المسودات `DRAFT` والمؤرشفة `ARCHIVED`). |
| `idx_product_variants_active_product` | `product_variants (product_id, color_code, abaya_size)` | `WHERE is_active = TRUE` | جلب مصفوفة الألوان والمقاسات النشطة وفحص المخزون المنخفض (`WHERE v.is_active = TRUE`). |
| `idx_product_media_product_sort` | `product_media (product_id, sort_order ASC)` | — | فهرسة المفتاح الأجنبي المفقود + ترتيب صور وفيديوهات صفحة المنتج. |

### ج. صندوق الصادر للإشعارات ومعالج `SKIP LOCKED` (Notification Outbox)

| اسم الفهرس | الجدول والأعمدة | الشرط الجزئي / التغطية | الاستعلام المُسرَّع |
| :--- | :--- | :--- | :--- |
| `idx_notifications_outbox_pending_claim` | `notifications (next_retry_at ASC, created_at ASC)` | `WHERE status IN ('QUEUED', 'RETRY_SCHEDULED')` | معالج الخلفية `notif_claim_batch_tx` الذي يستخدم `FOR UPDATE SKIP LOCKED`؛ يمسح الصفوف المستحقة فقط دون تضخم بالسجلات المرسلة. |
| `idx_notifications_attention_created` | `notifications (created_at DESC)` | `WHERE status IN ('FAILED', 'REQUIRES_REVIEW')` | فحوصات جاهزية النظام (`system_readiness_check`) وتنبيهات لوحة التحكم (`admin_dashboard_summary`). |
| `idx_notifications_provider_ref` | `notifications (provider_message_ref)` | `WHERE provider_message_ref IS NOT NULL` | تحديث حالة الإشعار عند وصول Webhook من المزود (`WHERE provider_message_ref = $1 FOR UPDATE`). |

### د. سجل التدقيق غير القابل للتعديل (Immutable Audit Logs)

| اسم الفهرس | الجدول والأعمدة | الشرط الجزئي / التغطية | الاستعلام المُسرَّع |
| :--- | :--- | :--- | :--- |
| `idx_audit_logs_entity_created` | `audit_logs (entity_type, entity_id, created_at DESC)` | — | تتبع تاريخ كيان محدد وتصفية `audit_log_list` حسب `entity_type` بترتيب تنازلي. |
| `idx_audit_logs_actor_created` | `audit_logs (actor_staff_id, created_at DESC)` | `WHERE actor_staff_id IS NOT NULL` | مراجعة نشاط موظف محدد (`WHERE actor_staff_id = $1 ORDER BY created_at DESC`). |
| `idx_audit_logs_correlation` | `audit_logs (correlation_id)` | `WHERE correlation_id IS NOT NULL` | تتبع الطلبات الموزّعة عبر معرّف الارتباط `correlation_id`. |

### هـ. طابور مراجعة التقييمات وتقييمات المتجر (Reviews Moderation & Covering Index)

| اسم الفهرس | الجدول والأعمدة | الشرط الجزئي / التغطية | الاستعلام المُسرَّع |
| :--- | :--- | :--- | :--- |
| `idx_reviews_moderation_queue` | `reviews (moderation_status, created_at DESC)` | — | طابور المراجعة الإدارية (`WHERE moderation_status = $1 ORDER BY created_at DESC`). |
| `idx_reviews_product_approved` | `reviews (product_id, created_at DESC)` | `INCLUDE (rating) WHERE moderation_status = 'APPROVED'` | فهرس جزئي مغطٍّ يتيح `Index-Only Scan` لكل من قائمة التقييمات المعتمدة وحساب `COUNT(*)` و`AVG(rating)` في تقارير المنتجات. |

### و. مناطق التوصيل وأحداث الدفع (Delivery Zones & Payment Events)

| اسم الفهرس | الجدول والأعمدة | الشرط الجزئي / التغطية | الاستعلام المُسرَّع |
| :--- | :--- | :--- | :--- |
| `idx_delivery_zones_active_wilaya_commune` | `delivery_zones (wilaya_code, commune_code)` | `WHERE is_active = TRUE` | تسعير التوصيل عبر الولايات والبلديات النشطة في `lookupDeliveryQuotesPg`. |
| `idx_payment_events_attempt_received` | `payment_events (payment_attempt_id, received_at ASC)` | — | فهرسة المفتاح الأجنبي المفقود لاستعلام `loadPaymentDetailPg` (`WHERE payment_attempt_id = $1 ORDER BY received_at ASC`). |

---

## 3. تحصين تجميع الاتصالات لـ Vercel Serverless + Supabase (`src/db/postgres-engine.mjs`)

تم تحديث `getPoolConfig` وتهيئة `pg.Pool` في `src/db/postgres-engine.mjs` وفق قواعد إدارة الاتصالات في PostgreSQL 17 وبيئة Serverless:

| الإعداد | القيمة الافتراضية | المتغير البيئي | الهدف الهندسي |
| :--- | :--- | :--- | :--- |
| `max` | `5` (مقيد بين `1` و`10`) | `PG_POOL_MAX` | منع استنزاف اتصالات Supabase/Supavisor عند توسّع دوال Vercel المتزامنة. |
| `idleTimeoutMillis` | `20000` (20 ثانية) | `PG_IDLE_TIMEOUT_MS` | تحرير الاتصالات الخاملة بسرعة بين الاستدعاءات الدافئة (Warm Invocations). |
| `connectionTimeoutMillis` | `5000` (5 ثوانٍ) | `PG_CONNECT_TIMEOUT_MS` | الفشل السريع (Fail-Fast) بدلاً من تعليق الدالة عند ازدحام الشبكة أو المجمع. |
| `statement_timeout` | `10000` (10 ثوانٍ) | `PG_STATEMENT_TIMEOUT_MS` | إلغاء أي استعلام بطيء على مستوى خادم PostgreSQL لحماية وحدة المعالجة والأقفال. |
| `query_timeout` | `15000` (15 ثانية) | `PG_QUERY_TIMEOUT_MS` | شبكة أمان من جهة العميل (`node-postgres`) لمنع تعليق مقابس TCP المتعطلة. |
| `idle_in_transaction_session_timeout` | `30000` (30 ثانية) | `PG_IDLE_IN_TX_TIMEOUT_MS` | إنهاء المعاملات المتروكة في حالة `idle in transaction` تلقائياً لتحرير أقفال `variant_inventory` و`notifications`. |
| `allowExitOnIdle` | `true` | `PG_ALLOW_EXIT_ON_IDLE` | السماح لحلقة أحداث Node.js بالتوقف النظيف في بيئة Vercel Serverless فور خمول المجمّع. |
| `keepAlive` / `keepAliveInitialDelayMillis` | `true` / `10000` | — | منع انقطاع اتصالات TCP الصامت عبر NAT وSupavisor في الحاويات الدافئة. |
| `application_name` | `afaf-el-asli-serverless` | `PG_APPLICATION_NAME` | تسهيل المراقبة والتشخيص في `pg_stat_activity` ولوحة تحكم Supabase. |
| `pool.on("error", ...)` | مفعّل | — | التقاط أخطاء الاتصالات الخاملة المعاد تدويرها من Supavisor/PgBouncer دون إسقاط عملية Node.js. |

---

## 4. توصية النشر الحي (Zero-Downtime Production Rollout)

- في بيئة التطوير والتجربة (`Staging`)، تُنفَّذ الهجرة `0008_level2_performance_indexes.sql` مباشرة عبر سكربت الهجرات `scripts/pg-migrate.mjs` داخل كتلة معاملة واحدة (`BEGIN ... COMMIT`).
- عند التطبيق على قاعدة بيانات إنتاجية كبيرة ومشغولة بحركة مرور حية، يُنصح بتشغيل كل أمر فهرس خارج كتلة المعاملة باستخدام `CREATE INDEX CONCURRENTLY IF NOT EXISTS` لتفادي قفل الكتابة (`ShareLock`)، ثم تشغيل `ANALYZE` على الجداول المتأثرة لتحديث إحصائيات المخطِّط (`pg_statistic`).
