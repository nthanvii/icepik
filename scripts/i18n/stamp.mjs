// Records what each translation was made from, once it is made or approved:
// a short hash of the English of each key, in messages/<code>.source.json.
// The stale check (npm run i18n:check, scripts/i18n/flag.mjs) then reports a
// key whose English has changed since.
//
//   npm run i18n:stamp -- --lang es                 every key in messages/es.json
//   npm run i18n:stamp -- --lang es --keys a.b,c.d  only these keys
//   Options: --messages <dir>  another folder (a copy to try)
//
// Other keys already in the file keep their fingerprints. No network.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { englishOf, fingerprint, readSource, sourceFile } from "./fingerprint.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const dir = path.resolve(arg("messages") ?? path.join(root, "messages"));
const lang = arg("lang");
const fail = (text) => {
  console.error(text);
  process.exit(2);
};

if (!lang || lang === "en") fail("Give the language to stamp: --lang es (not en).");
const file = path.join(dir, `${lang}.json`);
if (!fs.existsSync(file)) fail(`No ${path.relative(root, file)}: nothing to stamp.`);

const en = JSON.parse(fs.readFileSync(path.join(dir, "en.json"), "utf8"));
const messages = JSON.parse(fs.readFileSync(file, "utf8"));
const keys = arg("keys") ? arg("keys").split(",").map((k) => k.trim()).filter(Boolean) : Object.keys(messages);

const source = readSource(dir, lang) ?? {};
let stamped = 0;
for (const key of keys) {
  if (!(key in messages)) fail(`${key}: not in ${lang}.json`);
  const english = englishOf(en, key);
  if (english === undefined) fail(`${key}: not in English`);
  if (typeof messages[key] !== "string" || !messages[key].trim()) fail(`${key}: empty in ${lang}.json; translate it first`);
  source[key] = fingerprint(english);
  stamped++;
}

// In the order of the language file, so a diff stays readable.
const order = Object.keys(messages);
const sorted = Object.fromEntries(
  Object.keys(source)
    .sort((a, b) => (order.indexOf(a) + 1 || Infinity) - (order.indexOf(b) + 1 || Infinity))
    .map((key) => [key, source[key]]),
);
fs.writeFileSync(sourceFile(dir, lang), `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`${stamped} key(s) stamped in ${path.relative(root, sourceFile(dir, lang))} (${Object.keys(sorted).length} in all).`);
