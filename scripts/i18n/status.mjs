// Where each language stands, from files only: no browser, no network.
//
//   npm run i18n:status                  every language in lib/i18n/languages.ts
//   npm run i18n:status -- --lang es     only that one
//
// For each language: whether it is enabled; its keys (total, translated,
// missing, stale: npm run i18n:stamp records what each was made from); the
// last flag result (i18n-out/flags.<code>.json) and the last fit result
// (i18n-out/fit.<code>.json), when there is one, with its time and whether
// the language file changed after it; and the glossary's terms that lack a
// form for it (messages/glossary.json). It ends with next[]: for each
// language, the one step that moves it forward. And, when messages/decisions.json
// exists, each language's causes, attempts and open predictions
// (scripts/i18n/decisions.mjs); next[] then points to the log for a key that the
// flags or the fit report names and that already has entries. --messages <dir>
// reads another folder (a copy to try), and --out <dir> the flag and fit results from another one. Exit 0, or 2 on a usage error.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSource, staleKeys } from "./fingerprint.mjs";
import { cli, fail, list, next } from "../lib/cli.mjs";
import { readLog } from "./decisions.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = cli({
  name: "scripts/i18n/status.mjs",
  about: "shows where each language stands (keys, last flag and fit results, glossary) and the next step. Files only.",
  flags: { lang: "code:only this language", messages: "dir:another messages folder (a copy to try)", out: "dir:another folder for the flag and fit results (default i18n-out)" },
  example: "npm run i18n:status -- --lang es",
});
const messagesDir = path.resolve(args.messages ?? path.join(root, "messages"));
const outDir = path.resolve(args.out ?? path.join(root, "i18n-out"));
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const mtime = (file) => (fs.existsSync(file) ? fs.statSync(file).mtimeMs : null);
const when = (ms) => new Date(ms).toISOString().slice(0, 16).replace("T", " ") + "Z";
const relative = (file) => path.relative(root, file);

// The registry, read as scripts/i18n/check.mjs reads it.
const registry = fs.readFileSync(path.join(root, "lib/i18n/languages.ts"), "utf8");
const block = registry.match(/const BASE = \{([\s\S]*?)\n\} satisfies/)?.[1] ?? "";
const languages = [...block.matchAll(/^ {2}(\w+): \{([\s\S]*?)\},?$/gm)].map((m) => ({
  code: m[1],
  formatLocale: m[2].match(/formatLocale: "([^"]+)"/)?.[1] ?? m[1],
  enabled: /enabled: true/.test(m[2]),
  loads: /load:/.test(m[2]),
}));
if (!languages.length) fail("no-registry", "lib/i18n/languages.ts couldn't be read", "Check its BASE block");
if (args.lang && !languages.some((l) => l.code === args.lang)) {
  fail("unknown-lang", `${args.lang} is not in lib/i18n/languages.ts`, `Use one of ${languages.map((l) => l.code).join(" ")}, or add it (docs/translation.md, Setting up)`);
}

const en = readJson(path.join(messagesDir, "en.json"));
const glossaryFile = path.join(messagesDir, "glossary.json");
const glossary = fs.existsSync(glossaryFile) ? readJson(glossaryFile) : null;
const terms = glossary ? Object.keys(glossary).length : 0;
const log = readLog(messagesDir);
const PLURAL = /\.(zero|one|two|few|many|other)$/;

function standing({ code, formatLocale, enabled, loads }) {
  const file = path.join(messagesDir, `${code}.json`);
  const fileTime = mtime(file);
  const messages = code === "en" ? en : fileTime ? readJson(file) : null;
  // English's keys, less the plural categories the language doesn't use and
  // doesn't have (Indonesian needs only .other).
  const categories = new Set(new Intl.PluralRules(formatLocale).resolvedOptions().pluralCategories);
  const needed = Object.keys(en).filter((key) => {
    const m = key.match(PLURAL);
    return !(m && !categories.has(m[1]) && !(messages && key in messages));
  });
  const translated = messages ? needed.filter((key) => typeof messages[key] === "string" && messages[key].trim()).length : 0;
  const source = code === "en" ? null : readSource(messagesDir, code);
  const stale = staleKeys(en, source).length;
  const stamped = source ? Object.keys(source).length : 0;

  const result = (name) => {
    const at = path.join(outDir, `${name}.${code}.json`);
    const time = mtime(at);
    return time ? { file: at, time, data: readJson(at), current: !fileTime || time >= fileTime } : null;
  };
  const flags = code === "en" ? null : result("flags");
  const fit = result("fit");
  const rules = {};
  for (const f of flags?.data ?? []) rules[f.rule] = (rules[f.rule] ?? 0) + 1;
  const lacking = glossary && code !== "en" ? Object.values(glossary).filter((entry) => typeof entry?.[code] !== "string" || !entry[code].trim()).length : 0;
  return { code, enabled, loads, file, fileTime, needed: needed.length, translated, missing: needed.length - translated, stale, stamped, flags, rules, fit, lacking };
}

// The keys the flags and the fit report name for a language, and how many
// logged attempts each already has.
function loggedKeys(s) {
  const named = new Set();
  if (s.flags && s.flags.data.length) for (const f of s.flags.data) named.add(f.key);
  if (s.fit) for (const p of s.fit.data.problems ?? []) named.add(p.key);
  const counts = {};
  for (const cause of log?.causes ?? []) for (const a of cause.attempts ?? []) if (a.lang === s.code) counts[a.key] = (counts[a.key] ?? 0) + 1;
  return [...named].filter((key) => counts[key]).map((key) => [key, counts[key]]);
}

// The one step that moves a language forward.
function step(s) {
  const { code } = s;
  if (!s.fileTime) return [`Start the translation pass: docs/translation.md, "A translation pass" (glossary first)`, `no messages/${code}.json yet`];
  if (s.lacking) return [`Add the ${code} forms to messages/glossary.json, then: npm run i18n:check`, `${s.lacking} glossary term(s) lack one`];
  if (s.missing) return [`node scripts/i18n/flag.mjs --lang ${code}`, `${s.missing} key(s) missing: translate them`];
  if (!s.flags || !s.flags.current) return [`node scripts/i18n/flag.mjs --lang ${code}`, s.flags ? `${code}.json changed after the last flag run` : "not flagged yet"];
  if (s.flags.data.length) return [`node scripts/i18n/flag.mjs --lang ${code}`, `${s.flags.data.length} flag(s) left in ${relative(s.flags.file)}: rework them, then run it again`];
  if (!s.loads) return [`Add the load() line for ${code} to lib/i18n/languages.ts and build (docs/translation.md, Setting up)`, "fit needs it"];
  if (!s.fit || !s.fit.current) return [`node scripts/i18n/fit.mjs --lang ${code}`, s.fit ? `${code}.json changed after the last fit run` : "not measured yet"];
  if (s.fit.data.problems.length || s.fit.data.notReached.length) {
    return [`node scripts/i18n/fit.mjs --lang ${code} --try i18n-out/try.${code}.json`, `${s.fit.data.problems.length} fit problem(s), ${s.fit.data.notReached.length} state(s) not reached in ${relative(s.fit.file)}`];
  }
  if (s.stale || s.stamped < s.translated) return [`npm run i18n:stamp -- --lang ${code}`, "flags and fit are clean"];
  if (!s.enabled) return [`node scripts/i18n/review-export.mjs --lang ${code}`, "stamped: the native speakers' review; switching it on is the owner's step"];
  return ["npm run i18n:check", "enabled, nothing left"];
}

const shown = languages.filter((l) => !args.lang || l.code === args.lang);
const rows = shown.map(standing);
const others = rows.filter((s) => s.code !== "en");
console.log(
  `${shown.length} language(s) from lib/i18n/languages.ts; ${Object.keys(en).length} English keys; ` +
    `glossary: ${glossary ? `${terms} term(s)` : "no messages/glossary.json yet"}.`,
);
list(
  "languages",
  ["code", "enabled", "file", "keys", "translated", "missing", "stale"],
  rows.map((s) => [s.code, s.enabled ? "yes" : "no", s.fileTime ? relative(s.file) : "none", s.needed, s.translated, s.missing, s.stale]),
);
if (others.length) {
  const age = (r) => (r ? `${when(r.time)}${r.current ? "" : " (file changed since)"}` : "never");
  list(
    "flags",
    ["code", "when", "flags", "byRule"],
    others.map((s) => [s.code, age(s.flags), s.flags ? s.flags.data.length : "", Object.entries(s.rules).sort((a, b) => b[1] - a[1]).map(([rule, n]) => `${rule} ${n}`).join(" ")]),
  );
}
const fits = rows.filter((s) => s.code !== "en" || s.fit);
if (fits.length) {
  list(
    "fit",
    ["code", "when", "problems", "notReached"],
    fits.map((s) => (s.fit ? [s.code, `${when(s.fit.time)}${s.fit.current ? "" : " (file changed since)"}`, s.fit.data.problems.length, s.fit.data.notReached.length] : [s.code, "never", "", ""])),
  );
}
if (others.length) list("glossary", ["code", "terms", "lacking"], others.map((s) => [s.code, terms, s.lacking]));
if (log && others.length) {
  list(
    "decisions",
    ["code", "causes", "attempts", "open"],
    others.map((s) => {
      const mine = (log.causes ?? []).map((c) => (c.attempts ?? []).filter((a) => a.lang === s.code));
      return [s.code, mine.filter((a) => a.length).length, mine.reduce((n, a) => n + a.length, 0), mine.reduce((n, a) => n + a.filter((x) => x.result === "open").length, 0)];
    }),
  );
}
const steps = others.map((s) => {
  const [command, why] = step(s);
  const lines = [`${command}   # ${s.code}: ${why}`];
  // A key this step would rework that the log already knows.
  const known = log ? loggedKeys(s) : [];
  if (known.length) {
    const [key, count] = known[0];
    lines.push(`node scripts/i18n/decisions.mjs --key ${key} --lang ${s.code}   # ${s.code}: ${count} earlier attempt(s) on ${key}${known.length > 1 ? `, and ${known.length - 1} more key(s) in the log` : ""}: read before reworking`);
  }
  return lines;
});
next(others.length ? steps.flat() : ["npm run i18n:check"]);
