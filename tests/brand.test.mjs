import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const EXPECTED_GOLD_LOGO_SHA256 =
  "ead8d7d53002375dd157462964f681fcb21cb9370a09139542e069a9a0e145fd";

test("Immutable original master logo PNG matches exact SHA-256 checksum", () => {
  const logoBytes = readFileSync(
    join(ROOT, "public", "assets", "brand", "AFAF_EL_ASLI_Master_Logo_Gold_Transparent.png"),
  );
  const actualHash = createHash("sha256").update(logoBytes).digest("hex");
  assert.equal(actualHash, EXPECTED_GOLD_LOGO_SHA256);
});

test("Atelier Wine color tokens and approved typography match brand authority", () => {
  const tokens = JSON.parse(
    readFileSync(join(ROOT, "src", "design-system", "design-tokens.json"), "utf8"),
  );
  assert.equal(tokens.color.deep_bordeaux, "#64283E");
  assert.equal(tokens.color.soft_porcelain, "#F4EEE7");
  assert.equal(tokens.color.dusty_taupe, "#C5B2A7");
  assert.equal(tokens.color.dark_espresso, "#382B29");
  assert.equal(tokens.color.antique_gold, "#B18B56");
  assert.equal(tokens.color.champagne, "#E4D0AE");

  assert.match(tokens.typography.arabic, /IBM Plex Sans Arabic/);
  assert.match(tokens.typography.latin_editorial, /Cormorant Garamond/);
  assert.match(tokens.typography.latin_functional, /Inter/);
});
