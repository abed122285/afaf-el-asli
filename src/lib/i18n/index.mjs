import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DICTIONARIES = {
  ar: JSON.parse(readFileSync(join(__dirname, "ar.json"), "utf8")),
  fr: JSON.parse(readFileSync(join(__dirname, "fr.json"), "utf8")),
};

export const SUPPORTED_LOCALES = ["ar", "fr"];
export const DEFAULT_LOCALE = process.env.DEFAULT_LOCALE === "fr" ? "fr" : "ar";

export function resolveLocale(input) {
  if (typeof input === "string" && SUPPORTED_LOCALES.includes(input.toLowerCase())) {
    return input.toLowerCase();
  }
  return DEFAULT_LOCALE;
}

export function getDirection(locale) {
  return resolveLocale(locale) === "ar" ? "rtl" : "ltr";
}

export function getDictionary(locale) {
  return DICTIONARIES[resolveLocale(locale)];
}

/**
 * Formats an exact integer minor-unit amount (centimes; 100 = 1.00 DZD)
 * without floating-point arithmetic.
 */
export function formatDzdFromCentimes(amountCentimes, locale = "ar") {
  if (!Number.isSafeInteger(amountCentimes)) {
    throw new TypeError("amountCentimes must be a safe integer (no floating-point money)");
  }
  const sign = amountCentimes < 0 ? "-" : "";
  const abs = Math.abs(amountCentimes);
  const dinars = Math.floor(abs / 100);
  const centimes = abs % 100;
  const groupedDinars = String(dinars).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F");
  const formattedNumber =
    centimes === 0
      ? `${sign}${groupedDinars}`
      : `${sign}${groupedDinars}.${String(centimes).padStart(2, "0")}`;

  return resolveLocale(locale) === "ar" ? `${formattedNumber} د.ج` : `${formattedNumber} DA`;
}

/**
 * Normalizes Arabic & French text for bilingual smart search (PRD FR-042, FR-043):
 * - Strips Arabic diacritics (tashkeel) and tatweel
 * - Normalizes Alef variants (أ/إ/آ -> ا), Ta Marbuta (ة -> ه), Alef Maksura (ى -> ي)
 * - Strips French accents/diacritics and lowercases
 */
export function normalizeSearchText(input) {
  if (typeof input !== "string") return "";
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // French combining marks
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "") // Arabic diacritics & tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
