// Fingerprints of the English a translation was made from, for the stale
// check (scripts/i18n/check.mjs, scripts/i18n/flag.mjs). `npm run i18n:stamp`
// (scripts/i18n/stamp.mjs) records them in messages/<code>.source.json:
// { "key": "<short hash of its English>" }. A key whose English has changed
// since is stale. Without that file, nothing is stale.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const PLURAL_SUFFIX = /\.(zero|one|two|few|many|other)$/;

// A short hash of a text: enough to notice a change, not to keep the text.
export const fingerprint = (text) => createHash("sha256").update(text, "utf8").digest("hex").slice(0, 12);

// The English a key was translated from. A plural category English doesn't
// have (Spanish .many) comes from English .other.
export function englishOf(en, key) {
  if (key in en) return en[key];
  const base = key.replace(PLURAL_SUFFIX, "");
  return base !== key ? en[`${base}.other`] : undefined;
}

export const sourceFile = (dir, code) => path.join(dir, `${code}.source.json`);

export function readSource(dir, code) {
  const file = sourceFile(dir, code);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

// Keys whose English no longer matches its fingerprint: [{ key, detail }].
export function staleKeys(en, source) {
  if (!source) return [];
  const out = [];
  for (const [key, hash] of Object.entries(source)) {
    const english = englishOf(en, key);
    if (english === undefined) out.push({ key, detail: "its English key no longer exists" });
    else if (fingerprint(english) !== hash) out.push({ key, detail: "the English changed after this was translated" });
  }
  return out;
}
