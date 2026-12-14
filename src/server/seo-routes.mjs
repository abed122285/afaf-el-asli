/**
 * AFAF EL ASLI (عفاف الأصلي) — Technical SEO Endpoints (Level 2 + Audit Hardening)
 *
 * Serves crawlable, cacheable /robots.txt and bilingual (AR/FR) /sitemap.xml
 * with xhtml:link hreflang alternates for core storefront routes and all
 * PUBLISHED catalog products.
 */

const DEFAULT_ORIGIN = "https://afaf-el-asli.dz";
const CACHE_CONTROL_VALUE = "public, max-age=3600";
const SAFE_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::\d{1,5})?$/i;

const CORE_STOREFRONT_PATHS = [
  { suffix: "", changefreq: "daily", priority: "1.0" },
  { suffix: "/abayas", changefreq: "daily", priority: "0.9" },
  { suffix: "/hijabs", changefreq: "daily", priority: "0.9" },
  { suffix: "/track", changefreq: "weekly", priority: "0.6" },
  { suffix: "/story", changefreq: "monthly", priority: "0.6" },
  { suffix: "/contact", changefreq: "monthly", priority: "0.5" },
  { suffix: "/faq", changefreq: "monthly", priority: "0.5" },
  { suffix: "/legal", changefreq: "monthly", priority: "0.4" },
  { suffix: "/policies/terms", changefreq: "monthly", priority: "0.4" },
  { suffix: "/policies/privacy", changefreq: "monthly", priority: "0.4" },
  { suffix: "/policies/delivery", changefreq: "monthly", priority: "0.4" },
  { suffix: "/policies/returns", changefreq: "monthly", priority: "0.4" },
];

/**
 * Escapes XML special characters for safe inclusion in elements and attributes.
 */
export function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function parseTrustedOrigin(candidate) {
  if (typeof candidate !== "string") return null;
  const cleaned = candidate.trim().replace(/[\r\n]/g, "");
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!SAFE_HOST_RE.test(parsed.host)) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function normalizeOrigin(baseUrl, req) {
  // 1. Explicit configured baseUrl (e.g., APP_BASE_URL) always wins — prevents Host header cache poisoning.
  const explicitOrigin = parseTrustedOrigin(baseUrl);
  if (explicitOrigin) {
    return explicitOrigin;
  }

  // 2. Vercel deployment URL environment fallback
  const vercelUrl = process.env.VERCEL_URL ? `https://${String(process.env.VERCEL_URL).replace(/^https?:\/\//i, "")}` : "";
  const vercelOrigin = parseTrustedOrigin(vercelUrl);
  if (vercelOrigin) {
    return vercelOrigin;
  }

  // 3. Only allow localhost/127.0.0.1 from Host header in local dev/test; reject arbitrary untrusted Host headers.
  const rawHost = String(req?.headers?.host || "").split(",")[0].trim().replace(/[\r\n]/g, "");
  if (rawHost && SAFE_HOST_RE.test(rawHost) && /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i.test(rawHost)) {
    return `http://${rawHost}`;
  }

  return DEFAULT_ORIGIN;
}

function formatLastMod(rawDate) {
  if (!rawDate) return null;
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function renderUrlEntry({ loc, arHref, frHref, lastmod = null, changefreq = "weekly", priority = "0.7" }) {
  const lines = [
    "  <url>",
    `    <loc>${escapeXml(loc)}</loc>`,
  ];
  if (lastmod) {
    lines.push(`    <lastmod>${escapeXml(lastmod)}</lastmod>`);
  }
  if (changefreq) {
    lines.push(`    <changefreq>${escapeXml(changefreq)}</changefreq>`);
  }
  if (priority) {
    lines.push(`    <priority>${escapeXml(priority)}</priority>`);
  }
  lines.push(
    `    <xhtml:link rel="alternate" hreflang="ar" href="${escapeXml(arHref)}" />`,
    `    <xhtml:link rel="alternate" hreflang="fr" href="${escapeXml(frHref)}" />`,
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(arHref)}" />`,
    "  </url>",
  );
  return lines.join("\n");
}

/**
 * Renders /robots.txt allowing bilingual storefront browsing while disallowing
 * private, transactional, API, and admin endpoints.
 */
export function renderRobotsTxt(origin) {
  const cleanOrigin = (parseTrustedOrigin(origin) || DEFAULT_ORIGIN).replace(/\/+$/, "");
  return [
    "User-agent: *",
    "Allow: /ar/",
    "Allow: /fr/",
    "Disallow: /admin/",
    "Disallow: /api/",
    "Disallow: /ar/cart",
    "Disallow: /fr/cart",
    "Disallow: /ar/checkout",
    "Disallow: /fr/checkout",
    "Disallow: /ar/account",
    "Disallow: /fr/account",
    "",
    `Sitemap: ${cleanOrigin}/sitemap.xml`,
    "",
  ].join("\n");
}

/**
 * Renders /sitemap.xml containing core bilingual storefront routes and every
 * PUBLISHED product with AR/FR xhtml:link hreflang alternates.
 */
export function renderSitemapXml({ origin, products = [] } = {}) {
  const cleanOrigin = (parseTrustedOrigin(origin) || DEFAULT_ORIGIN).replace(/\/+$/, "");
  const entries = [];

  for (const route of CORE_STOREFRONT_PATHS) {
    const arHref = `${cleanOrigin}/ar${route.suffix}`;
    const frHref = `${cleanOrigin}/fr${route.suffix}`;
    entries.push(
      renderUrlEntry({
        loc: arHref,
        arHref,
        frHref,
        changefreq: route.changefreq,
        priority: route.priority,
      }),
    );
    entries.push(
      renderUrlEntry({
        loc: frHref,
        arHref,
        frHref,
        changefreq: route.changefreq,
        priority: route.priority,
      }),
    );
  }

  const seenSlugs = new Set();
  const publishedProducts = Array.isArray(products)
    ? products
        .filter((p) => p && String(p.status || "").toUpperCase() === "PUBLISHED" && typeof p.slug === "string" && p.slug.trim())
        .sort((a, b) => a.slug.localeCompare(b.slug))
    : [];

  for (const product of publishedProducts) {
    const slug = product.slug.trim();
    if (seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const encodedSlug = encodeURIComponent(slug);
    const arHref = `${cleanOrigin}/ar/products/${encodedSlug}`;
    const frHref = `${cleanOrigin}/fr/products/${encodedSlug}`;
    const lastmod = formatLastMod(
      product.updatedAt || product.updated_at || product.publishedAt || product.published_at || product.createdAt || product.created_at,
    );

    entries.push(
      renderUrlEntry({
        loc: arHref,
        arHref,
        frHref,
        lastmod,
        changefreq: "weekly",
        priority: "0.8",
      }),
    );
    entries.push(
      renderUrlEntry({
        loc: frHref,
        arHref,
        frHref,
        lastmod,
        changefreq: "weekly",
        priority: "0.8",
      }),
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries,
    "</urlset>",
    "",
  ].join("\n");
}

/**
 * Handles GET/HEAD requests for /robots.txt and /sitemap.xml.
 * Returns true if the route was handled, false otherwise.
 */
export function handleSeoRoutes({ req, res, pathname, catalogRepository, baseUrl } = {}) {
  const method = String(req?.method || "").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return false;
  }

  if (pathname === "/robots.txt") {
    const origin = normalizeOrigin(baseUrl, req);
    const body = renderRobotsTxt(origin);
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": CACHE_CONTROL_VALUE,
      "X-Content-Type-Options": "nosniff",
    });
    res.end(method === "HEAD" ? "" : body);
    return true;
  }

  if (pathname === "/sitemap.xml") {
    const origin = normalizeOrigin(baseUrl, req);
    const products = typeof catalogRepository?.listAll === "function" ? catalogRepository.listAll() : [];
    const body = renderSitemapXml({ origin, products });
    res.writeHead(200, {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": CACHE_CONTROL_VALUE,
      "X-Content-Type-Options": "nosniff",
    });
    res.end(method === "HEAD" ? "" : body);
    return true;
  }

  return false;
}
