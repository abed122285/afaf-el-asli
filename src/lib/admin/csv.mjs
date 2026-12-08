/**
 * Spreadsheet Formula-Injection-Safe CSV Exporter & CMS HTML/XSS Sanitizer (Phase 7)
 */

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(value) {
  let str = value === null || value === undefined ? "" : String(value);
  // Prevent CSV/Spreadsheet formula injection (OWASP)
  if (FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSafeCsv(headers, rows) {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(",");
  const dataLines = rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(","));
  return [headerLine, ...dataLines].join("\r\n") + "\r\n";
}

/**
 * Strips dangerous HTML/script/event-handler constructs from CMS content before storing/rendering.
 */
export function sanitizeCmsContent(rawInput) {
  if (typeof rawInput !== "string") return "";
  return rawInput
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .trim();
}
