import test from "node:test";
import assert from "node:assert/strict";
import { CatalogRepository } from "../src/lib/catalog/repository.mjs";

function createTestFixtureCatalog() {
  return new CatalogRepository({
    initialProducts: [
      {
        id: "p-abaya-1",
        slug: "abaya-atelier-test",
        categorySlug: "abayas",
        status: "PUBLISHED",
        basePriceCentimes: 1250000,
        hasVerifiedDetails: true,
        translations: {
          ar: {
            name: "عباءة اختبار خمري",
            description: "عباءة تجريبية لاختبار البحث الذكي والمقاسات",
            fabricDetails: "قماش موثق للاختبار",
            careInstructions: "غسيل لطيف",
          },
          fr: {
            name: "Abaya Test Bordeaux",
            description: "Abaya de test pour recherche intelligente et tailles",
            fabricDetails: "Tissu vérifié (test)",
            careInstructions: "Lavage délicat",
          },
        },
        media: [
          {
            mediaType: "IMAGE",
            storageKey: "test/abaya-bordeaux.jpg",
            colorCode: "bordeaux",
            isVerifiedAuthentic: true,
            sortOrder: 1,
          },
        ],
        variants: [
          {
            sku: "AFAF-AB-TST-44",
            colorCode: "bordeaux",
            colorHex: "#64283E",
            colorNameAr: "خمري",
            colorNameFr: "Bordeaux",
            abayaSize: 44,
            onHand: 4,
            reserved: 1,
          },
          {
            sku: "AFAF-AB-TST-46",
            colorCode: "bordeaux",
            colorHex: "#64283E",
            colorNameAr: "خمري",
            colorNameFr: "Bordeaux",
            abayaSize: 46,
            onHand: 1,
            reserved: 1,
          },
        ],
      },
      {
        id: "p-hijab-1",
        slug: "hijab-atelier-test",
        categorySlug: "hijabs",
        status: "PUBLISHED",
        basePriceCentimes: 280000,
        hasVerifiedDetails: false,
        translations: {
          ar: { name: "حجاب اختبار شامبانيا", description: "خمار تجريبي" },
          fr: { name: "Hijab Test Champagne", description: "Foulard de test" },
        },
        variants: [
          {
            sku: "AFAF-HJ-TST-CHP",
            colorCode: "champagne",
            colorHex: "#E4D0AE",
            colorNameAr: "شامبانيا",
            colorNameFr: "Champagne",
            abayaSize: null,
            attributes: { dimensions: "190x75cm" },
            onHand: 5,
            reserved: 0,
          },
        ],
      },
    ],
  });
}

test("Empty catalog starts with zero fabricated products", () => {
  const emptyRepo = new CatalogRepository();
  assert.equal(emptyRepo.listAll().length, 0);
  assert.equal(emptyRepo.query({ category: "abayas" }).items.length, 0);
});

test("CatalogRepository rejects duplicate SKUs, invalid categories, and numeric sizes on Hijabs", () => {
  const repo = createTestFixtureCatalog();
  assert.throws(
    () =>
      repo.addVariant("p-abaya-1", {
        sku: "AFAF-AB-TST-44",
        colorCode: "noir",
        colorNameAr: "أسود",
        colorNameFr: "Noir",
        abayaSize: 48,
        onHand: 2,
      }),
    /DUPLICATE_SKU/,
  );

  assert.throws(() =>
    repo.addVariant("p-hijab-1", {
      sku: "AFAF-HJ-BAD-42",
      colorCode: "noir",
      colorNameAr: "أسود",
      colorNameFr: "Noir",
      abayaSize: 42,
      onHand: 2,
    }),
  );
});

test("Bilingual smart search handles Arabic/French synonyms, typo tolerance, and autocomplete", () => {
  const repo = createTestFixtureCatalog();

  // Arabic spelling variant + synonym: عباية matches عباءة
  const arRes = repo.query({ query: "عباية بوردو" });
  assert.equal(arRes.items.length, 1);
  assert.equal(arRes.items[0].slug, "abaya-atelier-test");

  // French synonym: foulard matches hijab
  const frRes = repo.query({ query: "foulard champagne" });
  assert.equal(frRes.items.length, 1);
  assert.equal(frRes.items[0].slug, "hijab-atelier-test");

  // Typo tolerance (1 edit distance): "bordaux" -> "bordeaux"
  const typoRes = repo.query({ query: "bordaux" });
  assert.equal(typoRes.items.length, 1);

  // Instant autocomplete
  const suggestions = repo.suggest("عباية", "ar");
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].slug, "abaya-atelier-test");
});

test("Hijab catalog strips Abaya numeric size filters (40-52) and Product Detail enforces verified details & size assistant gate", () => {
  const repo = createTestFixtureCatalog();

  const hijabFiltered = repo.query({ category: "hijabs", size: 44 });
  assert.equal(hijabFiltered.appliedFilters.size, null);
  assert.equal(hijabFiltered.items.length, 1);

  const abayaDetail = repo.getPublicProductDetail("abaya-atelier-test", "ar", {
    sizeAssistantFeatureFlag: true,
    workshopChartApproved: false,
  });
  assert.equal(abayaDetail.fabricDetails, "قماش موثق للاختبار");
  assert.equal(abayaDetail.hasVideo, false);
  assert.equal(abayaDetail.has360, false);
  assert.equal(abayaDetail.sizeAssistant.automatedRecommendationEnabled, false);
  assert.equal(abayaDetail.variants[0].availableQuantity, 3);
  assert.equal(abayaDetail.variants[0].inStock, true);
  assert.equal(abayaDetail.variants[1].availableQuantity, 0);
  assert.equal(abayaDetail.variants[1].inStock, false);

  const hijabDetail = repo.getPublicProductDetail("hijab-atelier-test", "fr");
  assert.equal(hijabDetail.fabricDetails, null);
  assert.equal(hijabDetail.sizeAssistant, null);
});
