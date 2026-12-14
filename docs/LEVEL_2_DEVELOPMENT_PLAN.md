# خطة التطوير — المستوى 2 (AFAF EL ASLI — عفاف الأصلي)

- **التاريخ:** 13 ديسمبر 2026
- **المرجعية البصرية الثابتة:** نظام **Atelier Wine v2.0** (`#64283E` بوردو عميق، `#F4EEE7` خزف ناعم، `#C5B2A7` رمادي دافئ، `#382B29` إسبريسو داكن، `#B18B56` ذهبي عتيق، `#E4D0AE` شامبانيا، `#FFFCF8` عاج نقي) + الخطوط (`IBM Plex Sans Arabic`, `Cormorant Garamond`, `Inter`).
- **القيود التجارية والتقنية الملزمة:** الدفع عند الاستلام (`COD`) حصرياً (إلغاء الدفع الإلكتروني)، ثنائية اللغة (`AR RTL` / `FR LTR`)، توافق صارم مع `CSP` (`script-src 'self'`)، احترام `prefers-reduced-motion`، وصفر بيانات منتجات وهمية.

## 1. هيكل الوكلاء (Master Orchestrator & Specialized Subagents)

### الوكيل المسؤول (Master Orchestrator)
- **المهام:** قيادة موجات التنفيذ (Wave 1 → Wave 2 → Wave 3)، منع تضارب الملفات عبر عزل الملكية، فرض التزام الهوية البصرية `Atelier Wine v2.0` وسياسة `COD Only`، الدمج النهائي في `src/server/app.mjs`، والتحقق الشامل قبل الحزم النهائي في أرشيف ZIP.

### الموجة الأولى (Wave 1 — 4 وكلاء فرعيين متخصصين بالتوازي)

1. **وكيل التصميم الفاخر والحركة (`Luxury UI & Motion Engineer`)**
   - **المهارات المعتمدة:** `impeccable-design`، `emil-design-eng`، `review-animations`، `hallmark`.
   - **الملفات المملوكة:** `src/design-system/atelier-wine-v2.css`، `public/assets/atelier-client.js`.
   - **المخرجات:**
     - صقل بصري بمستوى دور الأزياء الفاخرة (تباين نقي، نسب `4:5` لبطاقات العباءات والحجاب، شريط شراء ثابت للجوال، حالات لمس وضغط دقيقة `transform/opacity` فقط دون `transition: all`).
     - ربط وتفعيل **Embla Carousel** (أسهم ونقاط تحكم بـ RTL/LTR)، **PhotoSwipe Lightbox**، **Lenis Smooth Scroll**، والتحميل الكسول لـ `<model-viewer>`.

2. **وكيل التحويل والـ SEO والمحتوى الفاخر (`Storefront CRO, Copy & SEO Engineer`)**
   - **المهارات المعتمدة:** `ecommerce-cro`، `copywriting`، `web-seo`، `core-web-vitals`.
   - **الملفات المملوكة:** `src/server/views/storefront-views.mjs`، `src/lib/i18n/ar.json`، `src/lib/i18n/fr.json`.
   - **المخرجات:**
     - تحسين تجربة التحويل (`CRO`) وصياغة نصوص تحريرية راقية بالعربية والفرنسية للصفحة الرئيسية، الكتالوج، صفحة المنتج (`PDP` مع معرض PhotoSwipe + Embla + زر `360°` + شارات الثقة والدفع عند الاستلام)، ومسار إتمام الطلب المبسط (`COD`).
     - حقن وسوم SEO التقنية وCore Web Vitals: `meta description`، `canonical`، `hreflang (ar/fr/x-default)`، وسوم Open Graph، وبيانات JSON-LD المنظمة (`Organization`, `WebSite`, `Product`, `BreadcrumbList`) مع أبعاد صريحة للصور لضمان `CLS = 0`.

3. **وكيل قواعد البيانات والأداء السحابي (`Supabase Postgres & Performance Engineer`)**
   - **المهارات المعتمدة:** `supabase-postgres-best-practices`.
   - **الملفات المملوكة:** `db/migrations/0008_level2_performance_indexes.sql`، `src/db/postgres-engine.mjs`، `docs/LEVEL_2_POSTGRES_OPTIMIZATION.md`.
   - **المخرجات:**
     - إضافة ترحيل فهارس الأداء العالي `0008_level2_performance_indexes.sql` (فهارس مركّبة وجزئية لطلبات COD، الكتالوج المنشور، طابور الإشعارات، وسجل التدقيق).
     - ضبط تجمع الاتصالات (`Connection Pooling`) ومهلات الاستعلام لبيئة Vercel Serverless + Supabase PostgreSQL 17.

4. **وكيل فهرسة البحث وصقل لوحة التحكم (`SEO Routes & Admin Polish Engineer`)**
   - **المهارات المعتمدة:** `web-seo`، `impeccable-design`، `web-quality-audit`.
   - **الملفات المملوكة:** `src/server/seo-routes.mjs`، `src/server/views/admin-views.mjs`.
   - **المخرجات:**
     - بناء مسارات `/robots.txt` و`/sitemap.xml` الديناميكية ثنائية اللغة (`AR/FR`) مع حظر فهرسة `/admin/*` و`/api/*`.
     - صقل واجهات لوحة التحكم الـ 14 بمستوى Minimalist فاخر (بطاقات KPI متزنة، حلقات تركيز `focus-visible`، حالات فراغ أنيقة، مع الحفاظ الكامل على صلاحيات الأدوار الستة RBAC).

### الموجة الثانية (Wave 2 — الدمج والتدقيق الشامل)
- **الوكيل المسؤول:** دمج `src/server/seo-routes.mjs` في `src/server/app.mjs` وتحديث `scripts/vercel-build-check.mjs`.
- **وكيل الجودة والأمان (`QA, Security & Web Quality Auditor`):** اعتماد مهارتَي `web-quality-audit` و`review-animations` لبناء اختبارات `tests/level2_platform_upgrade.test.mjs` والتحقق من `npm test` + `tsc --noEmit` + `npm run build:vercel`.
