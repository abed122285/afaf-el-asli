import { normalizeSearchText } from "../i18n/index.mjs";
import { ABAYA_SIZES } from "../domain/state-machines.mjs";

const SYNONYM_GROUPS = [
  ["عبايه", "عباءه", "abaya", "abayas"],
  ["حجاب", "حجابات", "خمار", "فولار", "hijab", "hijabs", "foulard"],
  ["خمري", "بوردو", "bordeaux", "burgundy", "wine"],
  ["اسود", "noir", "black"],
  ["تاوب", "بيج", "taupe", "beige"],
  ["شامبانيا", "ذهبي", "champagne", "dore"],
];

const SYNONYM_LOOKUP = new Map();
for (const group of SYNONYM_GROUPS) {
  const normalizedGroup = group.map((w) => normalizeSearchText(w));
  for (const token of normalizedGroup) {
    SYNONYM_LOOKUP.set(token, normalizedGroup);
  }
}

export function levenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function expandToken(token) {
  const norm = normalizeSearchText(token);
  if (!norm) return [];
  return SYNONYM_LOOKUP.get(norm) ?? [norm];
}

function buildSearchCorpus(product) {
  const parts = [
    product.categorySlug,
    product.translations?.ar?.name ?? "",
    product.translations?.ar?.description ?? "",
    product.translations?.fr?.name ?? "",
    product.translations?.fr?.description ?? "",
  ];
  for (const v of product.variants ?? []) {
    parts.push(v.sku, v.colorCode, v.colorNameAr, v.colorNameFr);
    if (v.abayaSize) parts.push(String(v.abayaSize));
  }
  const fullNormalized = normalizeSearchText(parts.join(" "));
  const titleNormalized = normalizeSearchText(
    `${product.translations?.ar?.name ?? ""} ${product.translations?.fr?.name ?? ""}`,
  );
  return {
    fullNormalized,
    titleNormalized,
    tokens: fullNormalized ? fullNormalized.split(" ") : [],
  };
}

export function scoreProductMatch(product, rawQuery) {
  const normQuery = normalizeSearchText(rawQuery);
  if (!normQuery) return 1;
  const queryTokens = normQuery.split(" ").filter(Boolean);
  const corpus = buildSearchCorpus(product);
  let totalScore = 0;

  for (const qToken of queryTokens) {
    const variants = expandToken(qToken);
    let tokenBest = 0;

    for (const candidate of variants) {
      if (corpus.titleNormalized.includes(candidate)) {
        tokenBest = Math.max(tokenBest, candidate === qToken ? 10 : 8);
      } else if (corpus.fullNormalized.includes(candidate)) {
        tokenBest = Math.max(tokenBest, candidate === qToken ? 6 : 5);
      }
    }

    if (tokenBest === 0 && qToken.length >= 4) {
      for (const docToken of corpus.tokens) {
        if (Math.abs(docToken.length - qToken.length) <= 1 && levenshteinDistance(qToken, docToken) <= 1) {
          tokenBest = 3;
          break;
        }
      }
    }

    if (tokenBest === 0) return 0;
    totalScore += tokenBest;
  }

  return totalScore;
}

/**
 * Filters and ranks published catalog products (PRD FR-040..FR-046).
 * Strictly prevents Abaya numeric size (40-52) filters from applying on Hijabs.
 */
export function searchAndFilterCatalog(products, options = {}) {
  const {
    query = "",
    category = null,
    color = null,
    size = null,
    inStockOnly = false,
    minPriceCentimes = null,
    maxPriceCentimes = null,
    sort = "relevance",
  } = options;

  const parsedSize = size !== null && size !== undefined && size !== "" ? Number(size) : null;
  const effectiveSize =
    category === "hijabs" ? null : ABAYA_SIZES.includes(parsedSize) ? parsedSize : null;

  const scored = [];
  for (const product of products) {
    if (product.status !== "PUBLISHED") continue;
    if (category && product.categorySlug !== category) continue;

    const score = scoreProductMatch(product, query);
    if (query && score <= 0) continue;

    const activeVariants = (product.variants ?? []).filter((v) => v.isActive !== false);
    const matchingVariants = activeVariants.filter((v) => {
      if (color && normalizeSearchText(v.colorCode) !== normalizeSearchText(color)) return false;
      if (effectiveSize !== null && v.abayaSize !== effectiveSize) return false;
      const available = Math.max(0, (v.onHand ?? 0) - (v.reserved ?? 0));
      if (inStockOnly && available <= 0) return false;
      return true;
    });

    if ((color || effectiveSize !== null || inStockOnly) && matchingVariants.length === 0) {
      continue;
    }

    const effectivePrice = product.basePriceCentimes;
    if (Number.isSafeInteger(minPriceCentimes) && effectivePrice < minPriceCentimes) continue;
    if (Number.isSafeInteger(maxPriceCentimes) && effectivePrice > maxPriceCentimes) continue;

    scored.push({ product, score });
  }

  scored.sort((a, b) => {
    if (sort === "price_asc") return a.product.basePriceCentimes - b.product.basePriceCentimes;
    if (sort === "price_desc") return b.product.basePriceCentimes - a.product.basePriceCentimes;
    if (sort === "newest") {
      return new Date(b.product.createdAt).getTime() - new Date(a.product.createdAt).getTime();
    }
    return b.score - a.score;
  });

  return {
    items: scored.map((entry) => entry.product),
    appliedFilters: {
      category,
      color,
      size: effectiveSize,
      inStockOnly: Boolean(inStockOnly),
      sort,
    },
  };
}

/**
 * Generates instant bilingual autocomplete suggestions (PRD FR-041).
 */
export function suggestSearchTerms(products, rawQuery, locale = "ar", limit = 6) {
  const norm = normalizeSearchText(rawQuery);
  if (!norm) return [];
  const seen = new Set();
  const suggestions = [];

  for (const product of products) {
    if (product.status !== "PUBLISHED") continue;
    if (scoreProductMatch(product, rawQuery) <= 0) continue;
    const title = product.translations?.[locale]?.name || product.translations?.ar?.name;
    if (title && !seen.has(title)) {
      seen.add(title);
      suggestions.push({ text: title, slug: product.slug, category: product.categorySlug });
    }
    if (suggestions.length >= limit) break;
  }
  return suggestions;
}
