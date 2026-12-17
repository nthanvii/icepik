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
import { cli, fail, next } from "../lib/cli.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = cli({
  name: "scripts/i18n/stamp.mjs",
  about: "records which English each translation was made from (messages/<code>.source.json). Running it twice gives the same file.",
  flags: { lang: "code:the language to stamp (not en)", keys: "k1,k2:only these keys", messages: "dir:another messages folder (a copy to try)" },
  example: "npm run i18n:stamp -- --lang es",
});
const dir = path.resolve(args.messages ?? path.join(root, "messages"));
const lang = args.lang;
const arg = (name) => args[name];

if (!lang || lang === "en") fail("no-lang", "No language to stamp", "Add --lang es (not en)");
const file = path.join(dir, `${lang}.json`);
if (!fs.existsSync(file)) fail("no-file", `No ${path.relative(root, file)}: nothing to stamp`, "Translate it first (docs/translation.md, A translation pass)");

const en = JSON.parse(fs.readFileSync(path.join(dir, "en.json"), "utf8"));
const messages = JSON.parse(fs.readFileSync(file, "utf8"));
const keys = arg("keys") ? arg("keys").split(",").map((k) => k.trim()).filter(Boolean) : Object.keys(messages);

const source = readSource(dir, lang) ?? {};
let stamped = 0;
for (const key of keys) {
  if (!(key in messages)) fail("unknown-key", `${key} is not in ${lang}.json`, "Check --keys against the language file");
  const english = englishOf(en, key);
  if (english === undefined) fail("unknown-key", `${key} is not in English`, "Remove it from the language file, or from --keys");
  if (typeof messages[key] !== "string" || !messages[key].trim()) fail("empty", `${key} is empty in ${lang}.json`, "Translate it first");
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
next([`npm run i18n:check`, `npm run i18n:status -- --lang ${lang}`]);
