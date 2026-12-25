// Finds mechanical errors in a translation. No network, no browser.
//
//   node scripts/i18n/flag.mjs --lang es
//   Options: --messages <dir>  another folder (a copy to try)
//            --out <dir>       where the report goes (default i18n-out/)
//            --full            print every flag (by default: counts and the first 10)
//
// For each key of messages/<code>.json, against messages/en.json and its notes
// (messages/en.notes.json), it flags, by rule:
//   missing       missing or empty
//   same          identical to the English, unless the glossary chose the English
//                 word for that language (“Checkpoint”), or what's left without
//                 ICEPik, ICE, units, numbers, placeholders, tags, punctuation
//                 and the names its note says stay as they are has no letters (or the
//                 note says to keep the whole text as it is)
//   placeholders  {placeholders} differ from the English
//   tags          <tags> differ
//   digits        the numbers differ (separators may change: 10:05, 10.05)
//   urls          URLs, tel: and mailto: links differ
//   nbsp          the count of no-break spaces (U+00A0) differs
//   max           longer than its note's max
//   glossary      the English has a term of messages/glossary.json and the
//                 translation lacks its required form (skipped without the file)
//   address       the wrong form of address: informal tú forms in Spanish
//                 (usted is required), kamu or -mu in Indonesian (Anda is)
//   spaces        leading, trailing or double spaces
//   punctuation   it ends differently from the English (?, ., …, !, :, none)
//   length        under 0.4 or over 2.5 times the English's characters (only
//                 when the English has 10 characters or more)
//   stale         its English changed since it was stamped (npm run i18n:stamp)
//
// Writes i18n-out/flags.<code>.json: [{ key, rule, english, translation,
// detail }], prints a count per rule, and exits 1 when anything is flagged
// (2 when it can't run).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { englishOf, readSource, staleKeys } from "./fingerprint.mjs";
import { cli, fail, list as table, next, top } from "../lib/cli.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = cli({
  name: "scripts/i18n/flag.mjs",
  about: "finds mechanical errors in a translation, by rule. No network, no browser.",
  flags: {
    lang: "code:the language to check (not en)",
    messages: "dir:another messages folder (a copy to try)",
    out: "dir:where the report goes (default i18n-out/)",
  },
  switches: { full: "print every flag" },
  example: "node scripts/i18n/flag.mjs --lang es",
});
const full = Boolean(args.full);
const dir = path.resolve(args.messages ?? path.join(root, "messages"));
const outDir = path.resolve(args.out ?? path.join(root, "i18n-out"));
const lang = args.lang;
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

if (!lang || lang === "en") fail("no-lang", "No language to check", "Add --lang es (not en)");
const file = path.join(dir, `${lang}.json`);
if (!fs.existsSync(file)) {
  fail("no-file", `No ${path.relative(root, file) || file}: nothing to check`, "Translate it first (docs/translation.md, A translation pass)");
}

const en = readJson(path.join(dir, "en.json"));
const notes = readJson(path.join(dir, "en.notes.json"));
const messages = readJson(file);
const glossaryFile = path.join(dir, "glossary.json");
const glossary = fs.existsSync(glossaryFile) ? readJson(glossaryFile) : null;

// --- What a text holds --------------------------------------------------------

const URL_PATTERN = /(?:https?:\/\/|tel:|mailto:)[^\s<>"”)]+/g;
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const tags = (text) => [...text.matchAll(/<(\/?)(\w+)>/g)].map((m) => m[1] + m[2]).sort();
const urls = (text) => (text.match(URL_PATTERN) ?? []).sort();
// Numbers outside placeholders, tags and URLs, as runs of digits.
const digits = (text) =>
  (text.replace(URL_PATTERN, " ").replace(/\{\w+\}|<\/?\w+>/g, " ").match(/\d+/g) ?? []).map((d) => String(Number(d))).sort();
const nbsp = (text) => (text.match(/\u00a0/g) ?? []).length;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const list = (items) => (items.length ? items.join(" ") : "none");

// The end of a text, past closing tags, quotes and brackets.
function ending(text) {
  const end = text.replace(/(?:<\/\w+>|[\s”"’')\]»])+$/u, "");
  const last = end.at(-1) ?? "";
  return { "?": "question mark", ".": "full stop", "…": "ellipsis", "!": "exclamation mark", ":": "colon" }[last] ?? "none";
}

// Names a note says stay as they are: “Cloudflare is a company name and
// stays as it is”. A note that says “keep it as it is” keeps the whole text.
const NAME_KEPT = /([A-Z][\w.'’&-]*(?: [A-Z][\w.'’&-]*)*) is (?:a|an|the) [^.;]*?(?:stays|stay) as (?:it is|they are)/g;
const keptNames = (note = "") => [...note.matchAll(NAME_KEPT)].map((m) => m[1]);
const keepsWhole = (note = "") => /\bkeep it as it is\b|\bstays untranslated\b/i.test(note);
const NEUTRAL = /ICEPik|\bICE\b|\b(?:mi|km|m|min|hr|AM|PM)\b|\{\w+\}|<\/?\w+>|\d+/g;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function mayStaySame(english, note) {
  if (keepsWhole(note?.note)) return true;
  let rest = english.replace(URL_PATTERN, " ");
  for (const name of keptNames(note?.note)) rest = rest.replace(new RegExp(escapeRegExp(name), "g"), " ");
  return !/\p{L}/u.test(rest.replace(NEUTRAL, " "));
}

// The glossary's form for this language is the English word itself: readers in
// the US say it (“Checkpoint”).
// Placeholders don't count, on either side: “{count} no” is the glossary's “no”.
const words = (text) => text.replace(/\{\w+\}/g, "").trim().toLowerCase();
const chosenEnglish = (text) =>
  Object.values(glossary ?? {}).some((entry) => typeof entry?.[lang] === "string" && words(entry[lang]) === words(text));

// Informal address. Spanish: tú forms; Indonesian: kamu and the -mu suffix
// (words that merely end in "mu", such as ilmu or bertemu, are left alone).
const ID_MU_OK = new Set(["ilmu", "temu", "bertemu", "ketemu", "jamu", "tamu", "semu", "ramu", "jemu", "kamu"]);
function informal(code, text) {
  const plain = text.replace(/\{\w+\}|<\/?\w+>/g, " ").replace(URL_PATTERN, " ");
  if (code === "es") {
    return [...plain.matchAll(/(?<!\p{L})(tu(?=\s)|tú|puedes|tienes|quieres|te(?=\s))(?!\p{L})/giu)].map((m) => m[1]);
  }
  if (code === "id") {
    const found = [...plain.matchAll(/(?<!\p{L})kamu(?!\p{L})/giu)].map((m) => m[0]);
    for (const m of plain.matchAll(/(?<!\p{L})(\p{L}{2,}mu)(?!\p{L})/giu)) if (!ID_MU_OK.has(m[1].toLowerCase())) found.push(m[1]);
    return found;
  }
  return [];
}

// --- Flagging ---------------------------------------------------------------------

const flags = [];
const flag = (key, rule, detail) =>
  flags.push({ key, rule, english: englishOf(en, key) ?? null, translation: messages[key] ?? null, detail });

// English's keys, then any plural category the language adds (Spanish .many).
// A plural category the language doesn't use (Indonesian has only .other) may
// be left out.
const PLURAL_CATEGORY = /\.(zero|one|two|few|many|other)$/;
const categories = new Set(new Intl.PluralRules(lang).resolvedOptions().pluralCategories);
const unused = (key) => {
  const m = key.match(PLURAL_CATEGORY);
  return Boolean(m && `${key.slice(0, -m[0].length)}.other` in en && !categories.has(m[1]));
};
const keys = [...Object.keys(en).filter((k) => !(unused(k) && !(k in messages))), ...Object.keys(messages).filter((k) => !(k in en) && englishOf(en, k) !== undefined)];
for (const key of keys) {
  const english = englishOf(en, key);
  const text = messages[key];
  const noteKey = key in en ? key : `${key.replace(/\.\w+$/, "")}.other`;
  const note = notes[noteKey];
  if (typeof text !== "string" || !text.trim()) {
    flag(key, "missing", key in messages ? "empty" : `not in ${lang}.json`);
    continue;
  }
  if (text === english && !mayStaySame(english, note) && !chosenEnglish(text)) flag(key, "same", "identical to the English");
  if (!same(placeholders(text), placeholders(english))) {
    flag(key, "placeholders", `has ${list(placeholders(text))}; English has ${list(placeholders(english))}`);
  }
  if (!same(tags(text), tags(english))) flag(key, "tags", `has ${list(tags(text))}; English has ${list(tags(english))}`);
  if (!same(digits(text), digits(english))) flag(key, "digits", `has ${list(digits(text))}; English has ${list(digits(english))}`);
  if (!same(urls(text), urls(english))) flag(key, "urls", `has ${list(urls(text))}; English has ${list(urls(english))}`);
  if (nbsp(text) !== nbsp(english)) flag(key, "nbsp", `${nbsp(text)} no-break space(s); English has ${nbsp(english)}`);
  if (note?.max && text.length > note.max) flag(key, "max", `${text.length} characters; the note's max is ${note.max}`);
  if (glossary) {
    for (const [term, entry] of Object.entries(glossary)) {
      const form = entry?.[lang];
      if (!form || !new RegExp(`(?<!\\p{L})${escapeRegExp(term)}(?!\\p{L})`, "iu").test(english)) continue;
      if (!text.toLowerCase().includes(String(form).toLowerCase())) flag(key, "glossary", `the English has “${term}”; use “${form}”`);
    }
  }
  const wrong = informal(lang, text);
  if (wrong.length) {
    flag(key, "address", `${lang === "es" ? "informal tú form" : "kamu or -mu"}: ${[...new Set(wrong)].join(", ")}; use ${lang === "es" ? "usted" : "Anda"}`);
  }
  const spacing = [];
  if (/^\s/.test(text)) spacing.push("leading space");
  if (/\s$/.test(text)) spacing.push("trailing space");
  if (/ {2,}/.test(text)) spacing.push("double space");
  if (spacing.length) flag(key, "spaces", spacing.join(", "));
  if (ending(text) !== ending(english)) flag(key, "punctuation", `ends with ${ending(text)}; English ends with ${ending(english)}`);
  if (english.length >= 10) {
    const ratio = text.length / english.length;
    if (ratio < 0.4 || ratio > 2.5) flag(key, "length", `${text.length} characters, ${ratio.toFixed(2)} times the English (${english.length})`);
  }
}
for (const { key, detail } of staleKeys(en, readSource(dir, lang))) flag(key, "stale", detail);

// --- Report ---------------------------------------------------------------------------

fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `flags.${lang}.json`);
fs.writeFileSync(outFile, `${JSON.stringify(flags, null, 2)}\n`);
const counts = {};
for (const f of flags) counts[f.rule] = (counts[f.rule] ?? 0) + 1;
const report = path.relative(root, outFile) || outFile;
console.log(
  `${flags.length} flag(s) in ${keys.length} keys of ${lang}${glossary ? "" : " (no glossary.json: glossary not checked)"}; ` +
    `written to ${report}.`,
);
if (flags.length) {
  table("rules", ["rule", "flags"], Object.entries(counts).sort((a, b) => b[1] - a[1]));
  table("flags", ["key", "rule", "detail"], top(flags, full).map((f) => [f.key, f.rule, f.detail]), { full, total: flags.length });
  next([
    ...(full ? [] : [`node scripts/i18n/flag.mjs --lang ${lang} --full   # every flag`]),
    `node scripts/i18n/flag.mjs --lang ${lang}   # again, once the keys in ${report} are reworked`,
  ]);
} else {
  next([`node scripts/i18n/fit.mjs --lang ${lang}   # needs the development build (docs/translation.md)`]);
}
process.exit(flags.length ? 1 : 0);
