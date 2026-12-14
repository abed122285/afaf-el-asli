# تقرير الجاهزية الإنتاجية والتدقيق الأمني والتشغيل عديم الحالة — AFAF EL ASLI (عفاف الأصلي)

**التاريخ:** 2026-12-13  
**القرار النهائي:** **جاهز للإطلاق على Vercel Staging وMulti-Instance Production (`GO for Production`)** بعد تشغيل `npm run db:migrate` لتطبيق الترحيلين `0008` و`0009`.  
**نتيجة بوابة التحقق:** `68 / 68` اختبار ناجح (`0` فشل) · `tsc --noEmit` (`0` أخطاء) · `npm run build:vercel` (`VERCEL_BUILD_CHECK_PASS`).

---

## 1. ترحيل الحالة المتبقية إلى Supabase PostgreSQL 17 (Migration 0009)

تم إزالة الاعتماد على ذاكرة العملية المحلية (`Map` / `Set`) بين النسخ المتعددة في **Vercel Serverless** عبر 3 مكونات متكاملة:
- **`db/migrations/0009_stateless_serverless_persistence.sql`**:
  - جعل `customers.phone_e164` اختيارياً (`DROP NOT NULL`) مع الحفاظ على قيد `UNIQUE` لأرقام الهاتف غير الفارغة.
  - إنشاء جدول `revoked_sessions` لإلغاء الجلسات فورياً عبر جميع النسخ عند تسجيل الخروج.
  - إنشاء جدول `revoked_actors` لإلغاء صلاحيات الموظفين والعميلات فورياً عبر جميع النسخ عند تعديل الأدوار أو تعطيل الحساب.
  - إنشاء جدول `rate_limit_buckets` لمحدد معدل الطلبات الذري والموزع عبر جميع النسخ بدون الحاجة إلى Redis.
- **`src/db/pg/pg-stateless-store.mjs`**: تنفيذ أوامر PostgreSQL التفاعلية للكتالوج والوسائط والمخزون الحي (`catalog_list_all`, `catalog_sync_media`)، حسابات العميلات (`customer_get_by_email`, `customer_get_by_id`, `customer_create_tx`)، السلة (`cart_load_state`, `cart_save_state`)، المفضلة (`wishlist_load_state`, `wishlist_save_state`)، إلغاء الجلسات والصلاحيات (`session_revoke_tx`, `actor_revoke_all_tx`, `session_check_revoked`)، وتحديد معدل الطلبات الذري (`rate_limit_consume_tx`).
- **`src/server/stateless-bridge.mjs`**: ربط جميع المسارات في `app.mjs` و`commerce-routes.mjs` و`phase4-routes.mjs` (بما فيها SSR لـ `/ar/cart` و`/ar/wishlist` و`/ar/checkout`، ودمج سلة الضيف عند تسجيل الدخول، وإنشاء طلبات COD) بقاعدة **Supabase PostgreSQL 17** مع الحفاظ التام على التوافق مع اختبارات SQLite المحلية.

## 2. التحقق باختبارات المحاكاة متعددة النسخ (`tests/stateless_serverless_persistence.test.mjs`)

تم التحقق عبر نسختين معزولتين تماماً (`Instance A` و`Instance B` بدون أي ذاكرة مشتركة) من:
1. نشر منتج عباية من المشرف على **Instance A** -> ظهوره فوراً في البحث و`/sitemap.xml` على **Instance B**.
2. إضافة منتجات إلى سلة الضيف والمفضلة على **Instance A** -> قراءتها مباشرة على **Instance B**.
3. تسجيل حساب عميلة جديدة على **Instance A** -> تسجيل الدخول بها على **Instance B** ودمج سلة ومفضلة الضيف تلقائياً -> قراءة السلة المدمجة على **Instance A**.
4. تسجيل الخروج على **Instance A** -> رفض الجلسة القديمة فوراً بـ `401` على **Instance B**.
5. توزيع محاولات تسجيل الدخول الفاشلة (5 على **Instance A** + 5 على **Instance B**) -> حظر المحاولة 11 بـ `429 RATE_LIMITED` على **Instance B**.

## 3. خطوات النشر السريعة على Vercel + Supabase

1. فك حزمة `afaf-el-asli-vercel-production-ready.zip` في جذر المستودع `afaf-el-asli`.
2. تنفيذ الترحيلات `0001–0009` على قاعدة Supabase:
   ```bash
   DATABASE_URL="postgresql://..." npm run db:migrate
   ```
3. التأكد من متغيرات البيئة في Vercel (`APP_ENV`, `DATABASE_URL`, `APP_BASE_URL`, `SESSION_SECRET` و`CSRF_SECRET` مختلفين وبطول >= 32 حرفاً، و`CRON_SECRET` بطول >= 16 حرفاً، و`PAYMENT_MODE=cod_only`).
4. رفع التغييرات إلى GitHub لبدء النشر التلقائي على Vercel.
