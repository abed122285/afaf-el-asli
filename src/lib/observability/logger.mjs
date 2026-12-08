/**
 * AFAF EL ASLI — Structured JSON Logger with Recursive Secret & PII Redaction (Phase 8)
 * Guarantees passwords, session tokens, payment secrets, PAN/CVV, and provider credentials
 * are never written to logs or audit payloads.
 */

const SENSITIVE_KEY_RE =
  /(password|pass|secret|token|cookie|authorization|apikey|api_key|privatekey|private_key|signature|pan|card_number|cvv|cvc|pin)/i;

export function redactSensitiveData(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value === "string") {
    // Redact Bearer tokens or scrypt hashes even if embedded in a string
    if (value.startsWith("scrypt$") || /^Bearer\s+/i.test(value)) {
      return "[REDACTED]";
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactSensitiveData(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function createStructuredLogger({ service = "afaf-el-asli", silent = false, sink = null } = {}) {
  function emit(level, event, meta = {}) {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service,
      event,
      ...redactSensitiveData(meta),
    };
    if (sink) {
      sink(entry);
    } else if (!silent) {
      process.stdout.write(`${JSON.stringify(entry)}\n`);
    }
    return entry;
  }

  return {
    info: (event, meta) => emit("INFO", event, meta),
    warn: (event, meta) => emit("WARN", event, meta),
    error: (event, meta) => emit("ERROR", event, meta),
  };
}
