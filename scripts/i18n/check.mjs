// Checks ICEPik's message files. No keys, no network.
//
//   node scripts/i18n/check.mjs                  the files in messages/
//   node scripts/i18n/check.mjs --messages <dir> another folder (a copy to try)
//   --full  print every problem (by default: the totals and the first 10)
//
// Every language file in the registry (lib/i18n/languages.ts) against English
// (messages/en.json) and its notes (messages/en.notes.json):
//   - the same keys as English, and no empty texts;
//   - the same {placeholders} and <tags> as English;
//   - each plural key has every category Intl.PluralRules lists for the
//     language's format locale (Spanish "many" may fall back to "other");
//   - texts within `max` where a note sets one;
//   - each accessible name contains its labelOf text, and each text the exact
//     text of every key in its refersTo;
//   - no translation identical to its English, unless the glossary chose the
//     English word for that language (“Checkpoint”), or it is made only of
//     ICEPik, ICE, units, numbers, placeholders and punctuation;
//   - no stale translation: when messages/<code>.source.json exists
//     (npm run i18n:stamp), each key's English still matches the fingerprint
//     recorded there (scripts/i18n/fingerprint.mjs).
// And messages/glossary.json, when it exists: every term gives a form for
// every language in the registry.
// And messages/decisions.json, when it exists (scripts/i18n/decisions.mjs):
// its shape, every key in English and every language in the registry, unique
// cause ids, attempts numbered up from 1, no `observed` while open, and no
// decided wording overwritten without a record (a key whose latest attempt is
// kept must read as that attempt's `to`).
// And English itself:
//   - one note per key, whose placeholders and tags match the text;
//   - public/sw.js's FALLBACK_TEXTS equal the English alerts texts;
//   - lib/errors.ts's table has every user-facing `raise exception` message
//     in database/, word for word, and each code has an error.* text.
// And the texts that come with the dialogs, not with the map
// (lib/i18n/text-parts.cjs): the map's own code names none of them, or it would
// show the key instead of the text, and its list of exceptions has no more than
// it needs.
// With only en.json, English is checked against itself and the rest.
// The fake language en-XA (scripts/i18n/pseudo.mjs) is generated, longer on
// purpose, and not checked here.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSource, staleKeys } from "./fingerprint.mjs";
import { cli, fail, list, next, top } from "../lib/cli.mjs";
import { logProblems, readLog } from "./decisions.mjs";
import textParts from "../../lib/i18n/text-parts.cjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = cli({
  name: "scripts/i18n/check.mjs",
  about: "checks the message files (keys, placeholders, tags, plurals, max, labelOf, refersTo, stale, glossary). No network.",
  flags: { messages: "dir:another messages folder (a copy to try)" },
  switches: { full: "print every problem" },
  example: "npm run i18n:check",
});
const full = Boolean(args.full);
const dir = path.resolve(args.messages ?? path.join(root, "messages"));
if (!fs.existsSync(path.join(dir, "en.json"))) fail("no-messages", `No en.json in ${path.relative(root, dir) || dir}`, "Give a folder that holds en.json and en.notes.json");
const read = (file) => fs.readFileSync(file, "utf8");

const problems = [];
const problem = (where, text) => problems.push(`${where}: ${text}`);
let checks = 0;

// --- The registry ------------------------------------------------------------

const registrySource = read(path.join(root, "lib/i18n/languages.ts"));
const baseBlock = registrySource.match(/const BASE = \{([\s\S]*?)\n\} satisfies/)?.[1] ?? "";
const languages = [...baseBlock.matchAll(/^ {2}(\w+): \{([\s\S]*?)\},?$/gm)].map((m) => ({
  code: m[1],
  formatLocale: m[2].match(/formatLocale: "([^"]+)"/)?.[1],
  enabled: /enabled: true/.test(m[2]),
  loads: /load:/.test(m[2]),
}));
if (!languages.some((l) => l.code === "en")) problem("lib/i18n/languages.ts", "the registry couldn't be read");
for (const l of languages) {
  checks++;
  if (!l.formatLocale) problem(`registry ${l.code}`, "no formatLocale");
  else if (!Intl.PluralRules.supportedLocalesOf([l.formatLocale]).length) problem(`registry ${l.code}`, `unknown locale ${l.formatLocale}`);
  const file = path.join(dir, `${l.code}.json`);
  if (l.code !== "en" && l.enabled && !(fs.existsSync(file) && l.loads)) {
    problem(`registry ${l.code}`, "enabled, but it has no message file or no load()");
  }
}

// --- Helpers -------------------------------------------------------------------

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const tags = (text) => [...text.matchAll(/<(\/?)(\w+)>/g)].map((m) => m[1] + m[2]).sort();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pluralBases = (messages) =>
  [...new Set(Object.keys(messages).filter((k) => k.endsWith(".other")).map((k) => k.slice(0, -".other".length)))];
const PLURAL_SUFFIX = /\.(zero|one|two|few|many|other)$/;
// Words a translation may keep as they are.
const SAME_OK = /^(?:ICEPik|ICE|mi|km|m|[\d.,:]+|\{\w+\}|<\/?\w+>|[\s\p{P} ])*$/u;

const en = JSON.parse(read(path.join(dir, "en.json")));
const notes = JSON.parse(read(path.join(dir, "en.notes.json")));

// Words that stay English on purpose, because readers in the US say them: the
// glossary gives the English word itself as the form for that language.
const glossaryFile = path.join(dir, "glossary.json");
const glossary = fs.existsSync(glossaryFile) ? JSON.parse(read(glossaryFile)) : null;
// Placeholders don't count, on either side: “{count} no” is the glossary's “no”.
const words = (text) => text.replace(/\{\w+\}/g, "").trim().toLowerCase();
const chosenEnglish = (code, text) =>
  Object.values(glossary ?? {}).some((entry) => typeof entry?.[code] === "string" && words(entry[code]) === words(text));

// A whole text whose note says so stays English, as in flag.mjs: the words in
// Google's badge, for example.
const keepsWhole = (note) => /\bkeep it as it is\b|\bstays untranslated\b/i.test(note?.note ?? "");

// --- English and its notes -------------------------------------------------------

for (const [key, text] of Object.entries(en)) {
  checks++;
  if (typeof text !== "string" || !text.trim()) problem(`en ${key}`, "empty text");
  if (/&[a-z]+;|&#\d+;/i.test(text)) problem(`en ${key}`, "HTML entity: use the character itself");
  if (/<(?!\/?\w+>)/.test(text)) problem(`en ${key}`, "HTML in a message: use named tags only");
  const note = notes[key];
  if (!note) {
    problem(`en.notes ${key}`, "no note");
    continue;
  }
  if (typeof note.note !== "string" || !note.note) problem(`en.notes ${key}`, "no note text");
  if (typeof note.screen !== "string" || !note.screen) problem(`en.notes ${key}`, "no screen");
  if (![1, 2, 3].includes(note.tier)) problem(`en.notes ${key}`, "tier must be 1, 2 or 3");
  if (note.max !== null && !(Number.isInteger(note.max) && note.max > 0)) problem(`en.notes ${key}`, "max must be null or a whole number");
  if (!same(Object.keys(note.placeholders ?? {}).sort(), [...new Set(placeholders(text))].sort())) {
    problem(`en ${key}`, `placeholders ${JSON.stringify(placeholders(text))} differ from the note's ${JSON.stringify(Object.keys(note.placeholders ?? {}))}`);
  }
  const openTags = [...new Set(tags(text).filter((t) => !t.startsWith("/")))].sort();
  if (!same([...(note.tags ?? [])].sort(), openTags)) problem(`en ${key}`, `tags ${JSON.stringify(openTags)} differ from the note's`);
  for (const other of [note.labelOf, ...(note.refersTo ?? [])].filter(Boolean)) {
    if (!(other in en)) problem(`en.notes ${key}`, `names a key that doesn't exist: ${other}`);
  }
}
for (const key of Object.keys(notes)) if (!(key in en)) problem(`en.notes ${key}`, "a note for a key that doesn't exist");
for (const base of pluralBases(en)) {
  checks++;
  for (const category of new Intl.PluralRules("en-US").resolvedOptions().pluralCategories) {
    if (!(`${base}.${category}` in en)) problem(`en ${base}`, `no .${category}`);
  }
}

// --- Every language, English included ----------------------------------------------

function checkLanguage(code, formatLocale, messages) {
  const label = code;
  for (const key of Object.keys(en)) {
    checks++;
    if (!(key in messages)) {
      problem(`${label} ${key}`, "missing");
      continue;
    }
    const text = messages[key];
    if (typeof text !== "string" || !text.trim()) problem(`${label} ${key}`, "empty text");
    if (code !== "en") {
      if (!same(placeholders(text), placeholders(en[key]))) {
        problem(`${label} ${key}`, `placeholders ${JSON.stringify(placeholders(text))}, English has ${JSON.stringify(placeholders(en[key]))}`);
      }
      if (!same(tags(text), tags(en[key]))) problem(`${label} ${key}`, `tags ${JSON.stringify(tags(text))}, English has ${JSON.stringify(tags(en[key]))}`);
      if (text === en[key] && !SAME_OK.test(text) && !chosenEnglish(code, text) && !keepsWhole(notes[key])) problem(`${label} ${key}`, "identical to English");
    }
    const note = notes[key];
    if (note?.max && text.length > note.max) problem(`${label} ${key}`, `${text.length} characters, more than ${note.max}`);
    if (note?.labelOf && messages[note.labelOf] && !text.includes(messages[note.labelOf])) {
      problem(`${label} ${key}`, `doesn't contain its label ${note.labelOf} (“${messages[note.labelOf]}”)`);
    }
    for (const other of note?.refersTo ?? []) {
      if (messages[other] && !text.includes(messages[other])) problem(`${label} ${key}`, `doesn't contain ${other} (“${messages[other]}”)`);
    }
  }
  for (const key of Object.keys(messages)) {
    // A language may add plural categories English doesn't have.
    const base = key.replace(PLURAL_SUFFIX, "");
    if (!(key in en) && !(base !== key && `${base}.other` in en)) problem(`${label} ${key}`, "not in English");
  }
  if (code !== "en") {
    for (const { key, detail } of staleKeys(en, readSource(dir, code))) problem(`${label} ${key}`, `stale: ${detail}`);
  }
  const categories = new Intl.PluralRules(formatLocale).resolvedOptions().pluralCategories;
  for (const base of pluralBases(en)) {
    checks++;
    for (const category of categories) {
      if (code === "es" && category === "many") continue;
      if (!(`${base}.${category}` in messages)) problem(`${label} ${base}`, `no .${category} (${formatLocale} uses ${categories.join(", ")})`);
    }
  }
}

checkLanguage("en", "en-US", en);
const checked = ["en"];
for (const l of languages) {
  const file = path.join(dir, `${l.code}.json`);
  if (l.code === "en" || !fs.existsSync(file)) continue;
  checkLanguage(l.code, l.formatLocale, JSON.parse(read(file)));
  checked.push(l.code);
}
for (const file of fs.readdirSync(dir)) {
  const code = file.replace(/\.json$/, "");
  if (!file.endsWith(".json") || file.endsWith(".notes.json") || file.endsWith(".source.json") || code === "en-XA") continue;
  if (code === "glossary" || code === "decisions") continue;
  if (!languages.some((l) => l.code === code)) problem(`messages/${file}`, "not in the registry (lib/i18n/languages.ts)");
}
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".source.json"))) {
  const code = file.slice(0, -".source.json".length);
  if (!fs.existsSync(path.join(dir, `${code}.json`))) problem(`messages/${file}`, `fingerprints for ${code}, which has no message file`);
}

// --- The glossary -------------------------------------------------------------------

let glossaryTerms = 0;
if (glossary) {
  for (const [term, entry] of Object.entries(glossary)) {
    checks++;
    glossaryTerms++;
    for (const l of languages) {
      if (l.code === "en") continue;
      if (typeof entry?.[l.code] !== "string" || !entry[l.code].trim()) problem(`glossary ${term}`, `no form for ${l.code}`);
    }
  }
}

// --- The decision log ---------------------------------------------------------------

const logPath = path.join(dir, "decisions.json");
let loggedAttempts = 0;
if (fs.existsSync(logPath)) {
  let log = null;
  try {
    log = readLog(dir);
  } catch (error) {
    problem("decisions.json", `isn't valid JSON (${error.message})`);
  }
  if (log !== null) {
    const messageCache = {};
    const messagesOf = (code) => {
      if (code === "en") return en;
      const file = path.join(dir, `${code}.json`);
      return (messageCache[code] ??= fs.existsSync(file) ? JSON.parse(read(file)) : null);
    };
    const result = logProblems(log, { langs: new Set(languages.map((l) => l.code)), messagesOf });
    loggedAttempts = result.attempts;
    checks += 1 + result.attempts;
    for (const [where, text] of result.found) problem(where, text);
  }
}

// --- The service worker's English copy ------------------------------------------------

const sw = read(path.join(root, "public/sw.js"));
const fallbackSource = sw.match(/const FALLBACK_TEXTS = (\{[\s\S]*?\n\});/)?.[1];
if (!fallbackSource) {
  problem("public/sw.js", "FALLBACK_TEXTS not found");
} else {
  // A plain object literal: quote its keys and read it as JSON (never run it).
  const fallback = JSON.parse(
    fallbackSource.replace(/([{,]\s*)([A-Za-z_]\w*):/g, '$1"$2":').replace(/,(\s*[}\]])/g, "$1"),
  );
  const expected = { v: 1, categories: {} };
  for (const [key, text] of Object.entries(en)) {
    const category = key.match(/^alerts\.category\.(\w+)$/)?.[1];
    if (category) expected.categories[category] = text;
  }
  for (const field of Object.keys(fallback)) {
    checks++;
    if (field === "v" || field === "categories") continue;
    if (!(`alerts.${field}` in en)) problem(`sw.js FALLBACK_TEXTS.${field}`, "no alerts text of that name");
    else if (fallback[field] !== en[`alerts.${field}`]) {
      problem(`sw.js FALLBACK_TEXTS.${field}`, `“${fallback[field]}”, messages/en.json has “${en[`alerts.${field}`]}”`);
    }
  }
  if (fallback.v !== 1) problem("sw.js FALLBACK_TEXTS.v", "must be 1");
  if (!same(fallback.categories, expected.categories)) problem("sw.js FALLBACK_TEXTS.categories", "differ from alerts.category.*");
  // Everything serviceWorkerTexts() writes must be in the fallback too.
  const written = [...read(path.join(root, "lib/alerts/strings.ts")).matchAll(/^ {4}(\w+): text\("\w+"\),$/gm)].map((m) => m[1]);
  for (const field of written) if (!(field in fallback)) problem(`sw.js FALLBACK_TEXTS`, `no ${field}`);
  if (written.length < 10) problem("lib/alerts/strings.ts", "serviceWorkerTexts() couldn't be read");
}

// --- Database messages ------------------------------------------------------------

const errorsSource = read(path.join(root, "lib/errors.ts"));
const table = Object.fromEntries(
  [...(errorsSource.match(/DATABASE_MESSAGES[^=]*= \{([\s\S]*?)\n\};/)?.[1] ?? "").matchAll(/^ {2}"((?:[^"\\]|\\.)*)": "(\w+)",$/gm)].map(
    (m) => [JSON.parse(`"${m[1]}"`), m[2]],
  ),
);
if (Object.keys(table).length === 0) problem("lib/errors.ts", "DATABASE_MESSAGES couldn't be read");
const sqlFiles = ["database/icepik_schema.sql"]
  .concat(fs.readdirSync(path.join(root, "database/migrations")).map((f) => `database/migrations/${f}`))
  .filter((f) => f.endsWith(".sql"));
const sqlMessages = new Set();
for (const file of sqlFiles) {
  for (const m of read(path.join(root, file)).matchAll(/raise exception '((?:[^']|'')*)'/g)) {
    const text = m[1].replace(/''/g, "'");
    // Codes for app/actions/push.ts, and notes to whoever runs the file.
    if (/^push_\w+$/.test(text) || text.startsWith("Stopped before changing anything")) continue;
    sqlMessages.add(text);
  }
}
for (const text of sqlMessages) {
  checks++;
  if (!(text in table)) problem("lib/errors.ts DATABASE_MESSAGES", `no code for the database's “${text}”`);
}
for (const [text, code] of Object.entries(table)) {
  checks++;
  if (!sqlMessages.has(text)) problem("lib/errors.ts DATABASE_MESSAGES", `“${text}” isn't a message in database/`);
  if (!(`error.${code}` in en)) problem("lib/errors.ts DATABASE_MESSAGES", `error.${code} has no text`);
}

// --- The texts that come later -------------------------------------------------------

// The code that is there before the dialogs': everything these two files
// import, at once or with import(), but not what dialogs.tsx loads.
const early = new Map();
const wholeFile = (base) => ["", ".ts", ".tsx", ".js"].map((end) => base + end).find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
function follow(file) {
  if (!file || early.has(file) || !/\.tsx?$/.test(file)) return;
  const source = read(file);
  early.set(file, source);
  const imports = [...source.matchAll(/^(?:import|export)\s(?!type\s)(?:[^;"']*?\sfrom\s+)?"([^"]+)"/gm)];
  if (path.basename(file) !== "dialogs.tsx") imports.push(...source.matchAll(/\bimport\("([^"]+)"\)/g));
  for (const [, from] of imports) {
    if (/^(@\/|\.)/.test(from)) follow(wholeFile(from.startsWith("@/") ? path.join(root, from.slice(2)) : path.resolve(path.dirname(file), from)));
  }
}
for (const start of ["instrumentation-client.ts", "app/_components/icepik-app.tsx"]) follow(path.join(root, start));
if (early.size < 60) problem("lib/i18n/text-parts.cjs", "the map's code couldn't be followed");
const namedEarly = new Set();
for (const [file, source] of early) {
  // "report.close", a plural's base, or the start of a key: `report.${…}`.
  for (const [, name, open] of source.matchAll(/["'`]([a-z]\w*\.[\w.]*)(\$\{)?/g)) {
    const keys = Object.keys(en).filter((key) => key === name || key.startsWith(open ? name : `${name}.`));
    for (const key of keys) {
      checks++;
      namedEarly.add(key);
      if (textParts.isLater(key)) problem("lib/i18n/text-parts.cjs", `${key} comes with the dialogs, but ${path.relative(root, file)} is there before them`);
    }
  }
}
for (const key of textParts.FIRST_ALL_THE_SAME) {
  checks++;
  if (!(key in en)) problem("lib/i18n/text-parts.cjs", `${key} is not a text`);
  else if (!namedEarly.has(key)) problem("lib/i18n/text-parts.cjs", `${key} can come with the dialogs: the map's own code doesn't name it`);
}

// --- Result ----------------------------------------------------------------------

const relative = path.relative(root, dir) || ".";
const others = checked.filter((code) => code !== "en");
if (problems.length) {
  // "es nav.rights: missing" → where "es nav.rights", problem "missing".
  const rows = problems.map((line) => {
    const at = line.indexOf(": ");
    return [line.slice(0, at), line.slice(at + 2)];
  });
  const byFile = {};
  for (const [where] of rows) byFile[where.split(" ")[0]] = (byFile[where.split(" ")[0]] ?? 0) + 1;
  console.log(`${problems.length} problem(s) in ${checks} checks (${relative}: ${checked.join(", ")}).`);
  list("byFile", ["file", "problems"], Object.entries(byFile).sort((a, b) => b[1] - a[1]));
  list("problems", ["where", "problem"], top(rows, full), { full, total: rows.length });
  // Fix what it names, then check again.
  next([full ? "npm run i18n:check" : "npm run i18n:check -- --full", others.length ? `node scripts/i18n/flag.mjs --lang ${others[0]}` : "npm run i18n:status"]);
  process.exit(1);
}
console.log(
  `i18n check passed: ${checks} checks; ${Object.keys(en).length} English texts and notes; languages checked: ${checked.join(", ")}; ` +
    `service worker fallback; ${sqlMessages.size} database messages` +
    (glossaryTerms ? `; ${glossaryTerms} glossary terms` : "") +
    (loggedAttempts ? `; ${loggedAttempts} logged decision attempt(s).` : "."),
);
console.log(`0 problems in ${checks} checks.`);
next(others.length ? others.slice(0, 3).map((code) => `node scripts/i18n/flag.mjs --lang ${code}`) : ["npm run i18n:status"]);
