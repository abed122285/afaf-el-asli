import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDzdFromCentimes,
  getDictionary,
  getDirection,
  normalizeSearchText,
  resolveLocale,
} from "../src/lib/i18n/index.mjs";

test("Locale resolution and RTL/LTR direction parity", () => {
  assert.equal(resolveLocale("ar"), "ar");
  assert.equal(resolveLocale("fr"), "fr");
  assert.equal(resolveLocale("invalid"), "ar");
  assert.equal(getDirection("ar"), "rtl");
  assert.equal(getDirection("fr"), "ltr");
  assert.equal(getDictionary("ar").dir, "rtl");
  assert.equal(getDictionary("fr").dir, "ltr");
});

test("Integer-centime DZD formatter rejects floats and formats AR/FR cleanly", () => {
  assert.equal(formatDzdFromCentimes(1250000, "ar"), "12\u202F500 د.ج");
  assert.equal(formatDzdFromCentimes(1250000, "fr"), "12\u202F500 DA");
  assert.equal(formatDzdFromCentimes(1250050, "fr"), "12\u202F500.50 DA");
  assert.throws(() => formatDzdFromCentimes(12500.5, "fr"), TypeError);
});

test("Bilingual smart-search normalizer handles Arabic variants and French accents", () => {
  assert.equal(normalizeSearchText("عَبَاءَة أَصِيلَة"), normalizeSearchText("عباءه اصيله"));
  assert.equal(normalizeSearchText("Élégante Abaya Été"), "elegante abaya ete");
});
