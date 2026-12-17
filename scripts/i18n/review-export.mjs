// Writes the data for the review page that two native speakers read: every
// text grouped by screen, in the order a reader meets them, with screenshots
// of the screens in English and in the language.
//
//   node scripts/i18n/review-export.mjs --lang es
//   node scripts/i18n/review-export.mjs --lang en    English screenshots only,
//                                                     for the translator
//   Options: --states home,alert  --url http://127.0.0.1:3000
//
// Writes i18n-review/<code>/data.json and i18n-review/<code>/shots/<state>.<lang>.jpg
// (390x844, light, JPEG quality 70). data.json:
//   { lang, size, groups: [{ id, title, screens, part, shown, note, keys:
//     [{ key, english, translation, note, tier, max }], states: [{ state,
//     shots: { en, <code> } }] }], notReached }
// Groups follow the notes' `screen` (messages/en.notes.json): consent and
// policy, setup, map and reports, sighting, report form, settings and
// account, alerts and notifications, Know Your Rights, errors and messages,
// then the rest. A group of more than 60 keys is split by the first two parts
// of its keys (settings.places.*). Keys no screen state shows (errors,
// notifications, names read aloud) are in their own groups, after the rest,
// which say so. Each group lists the states that show its keys.
//
// Runs as scripts/i18n/fit.mjs does: a development build
// (NEXT_PUBLIC_I18N_DEV=1) against the stand-ins, tiles blocked, place search
// and reverse lookup stubbed, every screen checked to be in the language. The
// screenshots show the stand-in's data only.

import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collectShownTexts, matcher } from "./match.mjs";
import { visitStates } from "./visit.mjs";
import { STATES, LanguageError, lang, languageMessages, url } from "../lib/app-states.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const option = (name) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : undefined;
};
const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
const stop = (text) => {
  console.error(text);
  process.exit(2);
};

if (!lang) stop("Give the language: --lang es (or en, for English screenshots only).");
const SIZE = "390x844";
const MAX_GROUP = 60;
const states = option("states") ? option("states").split(",").filter((s) => STATES.includes(s)) : [...STATES];
const en = readJson(path.join(root, "messages/en.json"));
const notes = readJson(path.join(root, "messages/en.notes.json"));
const messages = lang === "en" ? en : languageMessages(lang);
const outDir = path.join(root, "i18n-review", lang);
const shotDir = path.join(outDir, "shots");

// The reader's order, from the notes' screen values.
const SECTIONS = [
  { id: "consent", title: "Consent and policy", screens: ["consent"] },
  { id: "setup", title: "Setup", screens: ["setup", "starter"] },
  { id: "map", title: "Map and reports", screens: ["map"] },
  { id: "sighting", title: "Sighting", screens: ["card"] },
  { id: "report", title: "Report form", screens: ["report"] },
  { id: "settings", title: "Settings and account", screens: ["settings", "account", "places", "profile"] },
  { id: "alerts", title: "Alerts and notifications", screens: ["alerts", "notification"] },
  { id: "rights", title: "Know Your Rights", screens: ["rights"] },
  { id: "messages", title: "Errors and messages", screens: ["error", "notice"] },
  { id: "rest", title: "The rest", screens: [] },
];
const sectionOf = (key) => SECTIONS.find((s) => s.screens.includes(notes[key]?.screen)) ?? SECTIONS.at(-1);

// --- Visiting the states -------------------------------------------------------

for (const [name, target] of [
  ["app", url],
  ["stand-in database", "http://127.0.0.1:54321/rest/v1/sightings"],
]) {
  try {
    await fetch(target, { headers: { apikey: "test-anon-key" } });
  } catch {
    stop(`The ${name} isn't running on ${target}. See the top of this file.`);
  }
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(shotDir, { recursive: true });
const match = matcher(messages);
const shownIn = {}; // key: Set of states
const shots = {}; // state: { en, <code> }
const notReached = [];
const browser = await chromium.launch();
const languages = lang === "en" ? ["en"] : ["en", lang];
try {
  for (const code of languages) {
    let done = 0;
    await visitStates(browser, {
      size: SIZE,
      code,
      states,
      visit: async (page, size, state) => {
        const file = path.join(shotDir, `${state}.${code}.jpg`);
        await page.screenshot({ path: file, type: "jpeg", quality: 70 });
        (shots[state] ??= {})[code] = path.relative(outDir, file);
        // The keys are found in the language under review.
        if (code !== lang) return;
        for (const candidates of await page.evaluate(collectShownTexts)) {
          const key = match(candidates);
          if (key) (shownIn[key] ??= new Set()).add(state);
        }
      },
      onDone: (size, state, why) => {
        done++;
        if (why && why !== "skipped" && code === lang) notReached.push({ state, why });
        console.error(`[${done}/${states.length}] ${code} ${state}${why ? `: ${why}` : ""}`);
      },
    });
  }
} catch (error) {
  await browser.close();
  stop(error instanceof LanguageError ? error.message : firstLine(error));
}
await browser.close();

// --- Grouping ---------------------------------------------------------------------------

const row = (key) => ({
  key,
  english: en[key],
  translation: lang === "en" ? null : (messages[key] ?? null),
  note: notes[key]?.note ?? null,
  tier: notes[key]?.tier ?? null,
  max: notes[key]?.max ?? null,
});
const prefix = (key) => key.split(".").slice(0, 2).join(".");

// Splits a list of keys into parts of about MAX_GROUP, never cutting through a
// prefix (settings.places.*), consecutive prefixes packed together.
function split(keys) {
  if (keys.length <= MAX_GROUP) return [{ part: null, keys }];
  const byPrefix = new Map();
  for (const key of keys) byPrefix.set(prefix(key), [...(byPrefix.get(prefix(key)) ?? []), key]);
  const parts = [];
  for (const [name, list] of byPrefix) {
    const last = parts.at(-1);
    if (last && last.keys.length + list.length <= MAX_GROUP) {
      last.prefixes.push(name);
      last.keys.push(...list);
    } else parts.push({ prefixes: [name], keys: [...list] });
  }
  return parts.map((p) => ({ part: p.prefixes.length > 3 ? `${p.prefixes[0]} … ${p.prefixes.at(-1)}` : p.prefixes.join(", "), keys: p.keys }));
}

const statesOf = (keys) => {
  const set = new Set(keys.flatMap((key) => [...(shownIn[key] ?? [])]));
  return states.filter((s) => set.has(s) && shots[s]).map((state) => ({ state, shots: shots[state] }));
};

const groups = [];
for (const shown of [true, false]) {
  for (const section of SECTIONS) {
    const keys = Object.keys(en).filter((key) => sectionOf(key) === section && Boolean(shownIn[key]) === shown);
    if (!keys.length) continue;
    const parts = split(keys);
    parts.forEach(({ part, keys: list }, i) => {
      groups.push({
        id: `${shown ? "" : "unshown-"}${section.id}${parts.length > 1 ? `-${i + 1}` : ""}`,
        title: shown ? section.title : `${section.title}: not on any screen`,
        screens: [...new Set(list.map((key) => notes[key]?.screen))],
        part,
        shown,
        note: shown
          ? null
          : "No screen state shows these texts: errors, notifications, texts read aloud and texts for rarer cases. Review them from the English and the note.",
        keys: list.map(row),
        states: shown ? statesOf(list) : [],
      });
    });
  }
}

const data = { lang, english: "en", size: SIZE, groups, notReached };
fs.writeFileSync(path.join(outDir, "data.json"), `${JSON.stringify(data, null, 2)}\n`);
const shownKeys = Object.keys(shownIn).length;
console.log(
  `${groups.length} groups (${groups.filter((g) => g.shown).length} shown on screens), ${Object.keys(en).length} keys ` +
    `(${shownKeys} seen on ${Object.keys(shots).length} states); screenshots in ${languages.join(" and ")}.`,
);
for (const g of groups) console.log(`  ${String(g.keys.length).padStart(4)}  ${g.title}${g.part ? ` (${g.part})` : ""}: ${g.states.length} state(s)`);
for (const n of notReached) console.log(`not reached: ${n.state}: ${n.why}`);
console.log(`Written to ${path.relative(root, outDir)}/data.json`);
process.exit(notReached.length ? 1 : 0);
