-- AFAF EL ASLI — Migration 0010: Seed 8 Default Editable Boutique Abaya Models
-- Idempotent (ON CONFLICT DO NOTHING) so re-running never overwrites admin edits.

BEGIN;

-- 1. Ensure core categories exist
INSERT INTO categories (slug, sort_order, is_active)
VALUES
  ('abayas', 1, TRUE),
  ('hijabs', 2, TRUE)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO category_translations (category_id, locale, name, description)
SELECT c.id, v.locale, v.name, v.description
FROM categories c
JOIN (VALUES
  ('abayas', 'ar', 'العبايات', 'عبايات مفصّلة في ورشة عفاف الأصلي بقصّات محتشمة وخامات فاخرة.'),
  ('abayas', 'fr', 'Abayas', 'Abayas confectionnées dans notre atelier algérien aux coupes modestes et étoffes choisies.'),
  ('hijabs', 'ar', 'الحجابات', 'حجابات ناعمة متناسقة مع لوحة ألوان عفاف الأصلي.'),
  ('hijabs', 'fr', 'Hijabs', 'Hijabs fluides harmonisés à la palette AFAF EL ASLI.')
) AS v(slug, locale, name, description) ON c.slug = v.slug
ON CONFLICT (category_id, locale) DO NOTHING;

-- 2. Seed the 8 default boutique abaya products (editable in Admin Panel)
WITH abaya_cat AS (
  SELECT id FROM categories WHERE slug = 'abayas' LIMIT 1
),
seed_products(slug, price_centimes, name_ar, desc_ar, name_fr, desc_fr, model_name, boutique_cat, model_img, hanger_img, sku_prefix) AS (
  VALUES
    ('abaya-dentelle-royale', 980000,
     'عباية دونتال ملكي', 'عباية ساتان حريري باللون العنابي المميز لورشة عفاف، مزينة بدونتال ذهبي فاخر على الأكمام بقصّة محتشمة للمناسبات.',
     'Abaya Dentelle Royale', 'Abaya en satin soyeux bordeaux signature de l''atelier Afaf, ornée de dentelle dorée aux poignets avec une coupe modeste de cérémonie.',
     'دونتال ملكي', 'lace', '/assets/boutique/model_0.webp', '/assets/boutique/abaya_0.webp', 'AF-DNT'),
    ('abaya-sultana-ivoire', 1150000,
     'عباية سلطانة العاج', 'تصميم عاجي دافئ من الكريب الحريري بتطريز ذهبي شامبانيا على الصدر، يمنح إطلالة راقية في الأعياد.',
     'Abaya Sultana Ivoire', 'Création ivoire chaleureuse en crêpe soyeux rehaussée d''une broderie or champagne sur le buste pour une allure distinguée.',
     'تطريز سلطانة', 'lace', '/assets/boutique/model_1.webp', '/assets/boutique/abaya_1.webp', 'AF-SLT'),
    ('abaya-yasmine-tlemcen', 920000,
     'عباية ياسمين تلمسان', 'عباية ناعمة بلون الوردي البودري الهادئ مع أزرار لؤلؤية على المعصم وتفصيل واسع مريح.',
     'Abaya Yasmine Tlemcen', 'Abaya fluide rose poudré agrémentée de boutons nacrés aux poignets et d''une coupe ample très confortable.',
     'ساتان ياسمين', 'satin', '/assets/boutique/model_2.webp', '/assets/boutique/abaya_2.webp', 'AF-YSM'),
    ('abaya-nuit-alger', 1040000,
     'عباية ليل الجزائر', 'عباية سوداء فاخرة بخطوط ذهبية رفيعة على الأكمام، قطعة أساسية أنيقة للعمل والخروجات المسائية.',
     'Abaya Nuit d''Alger', 'Abaya noire raffinée soulignée de fins liserés dorés aux manches, une pièce maîtresse du quotidien aux soirées.',
     'كلاسيك ليل', 'classic', '/assets/boutique/model_3.webp', '/assets/boutique/abaya_3.webp', 'AF-NUI'),
    ('abaya-ambre-sahara', 890000,
     'عباية عنبر الصحراء', 'كيمونو ساتان بلون الرمل الدافئ مع حزام قابل للربط يمنحك حرية التنسيق بين القصّة الواسعة أو المحددة.',
     'Abaya Ambre du Sahara', 'Kimono en satin ton sable chaleureux avec ceinture nouable offrant une silhouette fluide ou structurée.',
     'كيمونو عنبر', 'cape', '/assets/boutique/model_4.webp', '/assets/boutique/abaya_4.webp', 'AF-AMB'),
    ('abaya-emeraude-casbah', 1220000,
     'عباية زمرد القصبة', 'عباية سهرة فاخرة باللون الزمردي العميق مطرزة بخيوط ذهبية متناسقة على الطول والأكمام.',
     'Abaya Émeraude Casbah', 'Abaya de soirée vert émeraude profond délicatement brodée de fils dorés sur la longueur et les manches.',
     'سهرة زمرد', 'lace', '/assets/boutique/model_5.webp', '/assets/boutique/abaya_5.webp', 'AF-EMR'),
    ('abaya-rose-blida', 1100000,
     'عباية وردة البليدة', 'تصميم كاب بطبقات شيفون متدرجة تمنح حركة انسيابية ساحرة مع ثبات وحشمة تامة.',
     'Abaya Rose de Blida', 'Coupe cape à volants en mousseline fluide offrant un mouvement gracieux et une couvrance impeccable.',
     'كاب وردة', 'cape', '/assets/boutique/model_6.webp', '/assets/boutique/abaya_6.webp', 'AF-BLD'),
    ('abaya-perle-orient', 960000,
     'عباية لؤلؤة الشرق', 'عباية بليسيه ناعمة بلون الموكا الهادئ مزينة بأزرار لؤلؤية أمامية لإطلالة يومية متجددة.',
     'Abaya Perle d''Orient', 'Abaya plissée ton moka doux ornée de boutons perlés sur le devant pour une élégance quotidienne.',
     'بليسيه لؤلؤة', 'classic', '/assets/boutique/model_7.webp', '/assets/boutique/abaya_7.webp', 'AF-PRL')
)
INSERT INTO products (category_id, slug, status, base_price_centimes, currency_code, has_verified_details)
SELECT abaya_cat.id, sp.slug, 'PUBLISHED', sp.price_centimes, 'DZD', TRUE
FROM seed_products sp, abaya_cat
ON CONFLICT (slug) DO NOTHING;

-- 3. Bilingual product translations (AR + FR)
WITH seed_t(slug, locale, name, short_desc, full_desc) AS (
  VALUES
    ('abaya-dentelle-royale', 'ar', 'عباية دونتال ملكي', 'ساتان حريري عنابي بدونتال ذهبي فاخر', 'عباية ساتان حريري باللون العنابي المميز لورشة عفاف، مزينة بدونتال ذهبي فاخر على الأكمام بقصّة محتشمة للمناسبات.'),
    ('abaya-dentelle-royale', 'fr', 'Abaya Dentelle Royale', 'Satin bordeaux à dentelle dorée', 'Abaya en satin soyeux bordeaux signature de l''atelier Afaf, ornée de dentelle dorée aux poignets avec une coupe modeste de cérémonie.'),
    ('abaya-sultana-ivoire', 'ar', 'عباية سلطانة العاج', 'كريب حريري عاجي بتطريز ذهبي شامبانيا', 'تصميم عاجي دافئ من الكريب الحريري بتطريز ذهبي شامبانيا على الصدر، يمنح إطلالة راقية في الأعياد.'),
    ('abaya-sultana-ivoire', 'fr', 'Abaya Sultana Ivoire', 'Crêpe ivoire brodé or champagne', 'Création ivoire chaleureuse en crêpe soyeux rehaussée d''une broderie or champagne sur le buste pour une allure distinguée.'),
    ('abaya-yasmine-tlemcen', 'ar', 'عباية ياسمين تلمسان', 'وردي بودري هادئ مع أزرار لؤلؤية', 'عباية ناعمة بلون الوردي البودري الهادئ مع أزرار لؤلؤية على المعصم وتفصيل واسع مريح.'),
    ('abaya-yasmine-tlemcen', 'fr', 'Abaya Yasmine Tlemcen', 'Rose poudré fluide à boutons nacrés', 'Abaya fluide rose poudré agrémentée de boutons nacrés aux poignets et d''une coupe ample très confortable.'),
    ('abaya-nuit-alger', 'ar', 'عباية ليل الجزائر', 'أسود فاحم بخطوط ذهبية رفيعة على الأكمام', 'عباية سوداء فاخرة بخطوط ذهبية رفيعة على الأكمام، قطعة أساسية أنيقة للعمل والخروجات المسائية.'),
    ('abaya-nuit-alger', 'fr', 'Abaya Nuit d''Alger', 'Noir profond à liserés dorés', 'Abaya noire raffinée soulignée de fins liserés dorés aux manches, une pièce maîtresse du quotidien aux soirées.'),
    ('abaya-ambre-sahara', 'ar', 'عباية عنبر الصحراء', 'كيمونو ساتان رملي مع حزام قابل للربط', 'كيمونو ساتان بلون الرمل الدافئ مع حزام قابل للربط يمنحك حرية التنسيق بين القصّة الواسعة أو المحددة.'),
    ('abaya-ambre-sahara', 'fr', 'Abaya Ambre du Sahara', 'Kimono satin sable avec ceinture', 'Kimono en satin ton sable chaleureux avec ceinture nouable offrant une silhouette fluide ou structurée.'),
    ('abaya-emeraude-casbah', 'ar', 'عباية زمرد القصبة', 'عباية سهرة زمردية بتطريز ذهبي', 'عباية سهرة فاخرة باللون الزمردي العميق مطرزة بخيوط ذهبية متناسقة على الطول والأكمام.'),
    ('abaya-emeraude-casbah', 'fr', 'Abaya Émeraude Casbah', 'Abaya de soirée émeraude brodée or', 'Abaya de soirée vert émeraude profond délicatement brodée de fils dorés sur la longueur et les manches.'),
    ('abaya-rose-blida', 'ar', 'عباية وردة البليدة', 'كاب شيفون متدرج بانسيابية ساحرة', 'تصميم كاب بطبقات شيفون متدرجة تمنح حركة انسيابية ساحرة مع ثبات وحشمة تامة.'),
    ('abaya-rose-blida', 'fr', 'Abaya Rose de Blida', 'Cape mousseline fluide prune', 'Coupe cape à volants en mousseline fluide offrant un mouvement gracieux et une couvrance impeccable.'),
    ('abaya-perle-orient', 'ar', 'عباية لؤلؤة الشرق', 'بليسيه موكا دافئ بأزرار لؤلؤية أمامية', 'عباية بليسيه ناعمة بلون الموكا الهادئ مزينة بأزرار لؤلؤية أمامية لإطلالة يومية متجددة.'),
    ('abaya-perle-orient', 'fr', 'Abaya Perle d''Orient', 'Plissé moka à boutons perlés', 'Abaya plissée ton moka doux ornée de boutons perlés sur le devant pour une élégance quotidienne.')
)
INSERT INTO product_translations (product_id, locale, name, short_description, description, search_normalized)
SELECT p.id, st.locale, st.name, st.short_desc, st.full_desc, lower(st.name || ' ' || st.short_desc)
FROM seed_t st
JOIN products p ON p.slug = st.slug
ON CONFLICT (product_id, locale) DO NOTHING;

-- 4. Product media (3:4 model portrait + transparent hanging abaya for boutique rail)
WITH seed_m(slug, media_type, storage_key, alt_ar, alt_fr, sort_order) AS (
  VALUES
    ('abaya-dentelle-royale', 'IMAGE', '/assets/boutique/model_0.webp', 'عباية دونتال ملكي على العارضة', 'Abaya Dentelle Royale portée', 0),
    ('abaya-dentelle-royale', 'DETAIL_IMAGE', '/assets/boutique/abaya_0.webp', 'عباية دونتال ملكي على العلاقة', 'Abaya Dentelle Royale sur cintre', 1),
    ('abaya-sultana-ivoire', 'IMAGE', '/assets/boutique/model_1.webp', 'عباية سلطانة العاج على العارضة', 'Abaya Sultana Ivoire portée', 0),
    ('abaya-sultana-ivoire', 'DETAIL_IMAGE', '/assets/boutique/abaya_1.webp', 'عباية سلطانة العاج على العلاقة', 'Abaya Sultana Ivoire sur cintre', 1),
    ('abaya-yasmine-tlemcen', 'IMAGE', '/assets/boutique/model_2.webp', 'عباية ياسمين تلمسان على العارضة', 'Abaya Yasmine Tlemcen portée', 0),
    ('abaya-yasmine-tlemcen', 'DETAIL_IMAGE', '/assets/boutique/abaya_2.webp', 'عباية ياسمين تلمسان على العلاقة', 'Abaya Yasmine Tlemcen sur cintre', 1),
    ('abaya-nuit-alger', 'IMAGE', '/assets/boutique/model_3.webp', 'عباية ليل الجزائر على العارضة', 'Abaya Nuit d''Alger portée', 0),
    ('abaya-nuit-alger', 'DETAIL_IMAGE', '/assets/boutique/abaya_3.webp', 'عباية ليل الجزائر على العلاقة', 'Abaya Nuit d''Alger sur cintre', 1),
    ('abaya-ambre-sahara', 'IMAGE', '/assets/boutique/model_4.webp', 'عباية عنبر الصحراء على العارضة', 'Abaya Ambre du Sahara portée', 0),
    ('abaya-ambre-sahara', 'DETAIL_IMAGE', '/assets/boutique/abaya_4.webp', 'عباية عنبر الصحراء على العلاقة', 'Abaya Ambre du Sahara sur cintre', 1),
    ('abaya-emeraude-casbah', 'IMAGE', '/assets/boutique/model_5.webp', 'عباية زمرد القصبة على العارضة', 'Abaya Émeraude Casbah portée', 0),
    ('abaya-emeraude-casbah', 'DETAIL_IMAGE', '/assets/boutique/abaya_5.webp', 'عباية زمرد القصبة على العلاقة', 'Abaya Émeraude Casbah sur cintre', 1),
    ('abaya-rose-blida', 'IMAGE', '/assets/boutique/model_6.webp', 'عباية وردة البليدة على العارضة', 'Abaya Rose de Blida portée', 0),
    ('abaya-rose-blida', 'DETAIL_IMAGE', '/assets/boutique/abaya_6.webp', 'عباية وردة البليدة على العلاقة', 'Abaya Rose de Blida sur cintre', 1),
    ('abaya-perle-orient', 'IMAGE', '/assets/boutique/model_7.webp', 'عباية لؤلؤة الشرق على العارضة', 'Abaya Perle d''Orient portée', 0),
    ('abaya-perle-orient', 'DETAIL_IMAGE', '/assets/boutique/abaya_7.webp', 'عباية لؤلؤة الشرق على العلاقة', 'Abaya Perle d''Orient sur cintre', 1)
)
INSERT INTO product_media (product_id, media_type, storage_key, alt_ar, alt_fr, sort_order, is_verified_authentic)
SELECT p.id, sm.media_type, sm.storage_key, sm.alt_ar, sm.alt_fr, sm.sort_order, TRUE
FROM seed_m sm
JOIN products p ON p.slug = sm.slug
WHERE NOT EXISTS (
  SELECT 1 FROM product_media pm WHERE pm.product_id = p.id AND pm.storage_key = sm.storage_key
);

-- 5. Product variants (colors × Algerian sizes 42..52) + initial inventory (15 units/variant)
WITH seed_colors(slug, sku_prefix, model_name, boutique_cat, color_code, color_hex, color_ar, color_fr) AS (
  VALUES
    ('abaya-dentelle-royale', 'AF-DNT', 'دونتال ملكي', 'lace', 'burgundy', '#5A1830', 'عنابي ملكي', 'Bordeaux Royal'),
    ('abaya-dentelle-royale', 'AF-DNT', 'دونتال ملكي', 'lace', 'noir',     '#19181A', 'أسود',       'Noir'),
    ('abaya-dentelle-royale', 'AF-DNT', 'دونتال ملكي', 'lace', 'mocha',    '#8C6D5E', 'موكا',       'Moka'),
    ('abaya-sultana-ivoire',  'AF-SLT', 'تطريز سلطانة', 'lace', 'ivory',     '#EFE6D8', 'عاجي لؤلؤي', 'Ivoire Nacré'),
    ('abaya-sultana-ivoire',  'AF-SLT', 'تطريز سلطانة', 'lace', 'champagne', '#D4BE9E', 'شامبانيا',   'Champagne'),
    ('abaya-sultana-ivoire',  'AF-SLT', 'تطريز سلطانة', 'lace', 'blush',     '#C9A5A7', 'وردي هادئ',  'Rose Poudré'),
    ('abaya-yasmine-tlemcen', 'AF-YSM', 'ساتان ياسمين', 'satin', 'blush',    '#C59B9D', 'وردي بودري', 'Rose Poudré'),
    ('abaya-yasmine-tlemcen', 'AF-YSM', 'ساتان ياسمين', 'satin', 'ivory',    '#EDE3D6', 'عاجي',       'Ivoire'),
    ('abaya-yasmine-tlemcen', 'AF-YSM', 'ساتان ياسمين', 'satin', 'burgundy', '#5A1830', 'عنابي',      'Bordeaux'),
    ('abaya-nuit-alger',      'AF-NUI', 'كلاسيك ليل', 'classic', 'noir',    '#19181A', 'أسود فاحم',  'Noir Profond'),
    ('abaya-nuit-alger',      'AF-NUI', 'كلاسيك ليل', 'classic', 'navy',    '#1C2438', 'كحلي ليلي',  'Bleu Nuit'),
    ('abaya-nuit-alger',      'AF-NUI', 'كلاسيك ليل', 'classic', 'emerald', '#14473A', 'زمردي',      'Émeraude'),
    ('abaya-ambre-sahara',    'AF-AMB', 'كيمونو عنبر', 'cape', 'sand',     '#CCB39B', 'رملي شامبانيا', 'Sable Champagne'),
    ('abaya-ambre-sahara',    'AF-AMB', 'كيمونو عنبر', 'cape', 'mocha',    '#917263', 'موكا',       'Moka'),
    ('abaya-ambre-sahara',    'AF-AMB', 'كيمونو عنبر', 'cape', 'noir',     '#19181A', 'أسود',       'Noir'),
    ('abaya-emeraude-casbah', 'AF-EMR', 'سهرة زمرد', 'lace', 'emerald',  '#14473A', 'أخضر زمردي', 'Vert Émeraude'),
    ('abaya-emeraude-casbah', 'AF-EMR', 'سهرة زمرد', 'lace', 'burgundy', '#5A1830', 'عنابي ملكي', 'Bordeaux Royal'),
    ('abaya-emeraude-casbah', 'AF-EMR', 'سهرة زمرد', 'lace', 'noir',     '#19181A', 'أسود',       'Noir'),
    ('abaya-rose-blida',      'AF-BLD', 'كاب وردة', 'cape', 'plum',     '#531B36', 'برغندي بنفسجي', 'Prune Bordeaux'),
    ('abaya-rose-blida',      'AF-BLD', 'كاب وردة', 'cape', 'noir',     '#19181A', 'أسود',       'Noir'),
    ('abaya-rose-blida',      'AF-BLD', 'كاب وردة', 'cape', 'sand',     '#C9B199', 'رملي',       'Sable'),
    ('abaya-perle-orient',    'AF-PRL', 'بليسيه لؤلؤة', 'classic', 'mocha', '#917263', 'موكا دافئ',  'Moka Chaleureux'),
    ('abaya-perle-orient',    'AF-PRL', 'بليسيه لؤلؤة', 'classic', 'blush', '#C59B9D', 'وردي بودري', 'Rose Poudré'),
    ('abaya-perle-orient',    'AF-PRL', 'بليسيه لؤلؤة', 'classic', 'noir',  '#19181A', 'أسود',       'Noir')
),
sizes(sz) AS (
  VALUES (42), (44), (46), (48), (50), (52)
)
INSERT INTO product_variants (product_id, sku, color_code, color_hex, color_name_ar, color_name_fr, abaya_size, attributes_json, is_active)
SELECT
  p.id,
  sc.sku_prefix || '-' || upper(left(sc.color_code, 3)) || '-' || s.sz::text,
  sc.color_code,
  sc.color_hex,
  sc.color_ar,
  sc.color_fr,
  s.sz,
  jsonb_build_object('modelName', sc.model_name, 'boutiqueCategory', sc.boutique_cat),
  TRUE
FROM seed_colors sc
CROSS JOIN sizes s
JOIN products p ON p.slug = sc.slug
ON CONFLICT (sku) DO NOTHING;

INSERT INTO variant_inventory (variant_id, on_hand, reserved, low_stock_threshold)
SELECT pv.id, 15, 0, 3
FROM product_variants pv
WHERE pv.sku LIKE 'AF-%'
ON CONFLICT (variant_id) DO NOTHING;

COMMIT;
