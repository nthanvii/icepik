// Finds the English that is still in the code. The app runs in the fake
// language en-XA (scripts/i18n/pseudo.mjs), in which every text from
// messages/en.json is wrapped in [ and ], and every screen state of
// scripts/lib/app-states.mjs (the states of capture-layout.mjs and
// a11y-audit.mjs, setup, profile and alerts included) is reached. Any visible
// text node, aria-label, title, alt, placeholder (and the page title) that
// has letters but no brackets is a leftover: it didn't come from a message.
//
//   node scripts/i18n/leftovers.mjs
//   Options: --files app/_components/map-app.tsx,lib/sightings.ts
//            --sizes 390x844,1280x800  --states home,alert  --url http://127.0.0.1:3000
//            --all  (also print every text that was looked at, with its state)
//            --full (every leftover, with its element and states; by default
//                    the totals and the first 10)
//
// With --files, the script exits 1 when a leftover comes from one of those
// files (found by searching the source for its text). Without it, it only
// reports. Exit 2: the app or the stand-in database isn't running.
//
// Needs a development build, made after `npm run i18n:pseudo`, with
// NEXT_PUBLIC_I18N_DEV=1, started against scripts/mock-supabase.mjs (and the
// demo's stand-in on 54322), as for scripts/a11y-audit.mjs (alerts states
// need a throwaway NEXT_PUBLIC_VAPID_PUBLIC_KEY). Like the other checks, map
// tiles are blocked and the place search and reverse lookup are stubbed
// (scripts/lib/app-states.mjs): nothing reaches CARTO, Nominatim, Google or
// OpenAI. Output names elements by tag and class, and prints texts from the
// app only: never a key, a URL with a secret or a coordinate.
//
// The language is set before the page opens (localStorage icepik.language, by
// addInitScript). The steps that find a control by its words look for the
// English text or its en-XA form (scripts/lib/app-states.mjs).
// Texts people typed and the stand-in database's sightings and places are
// expected to have no brackets: they're listed apart, and not counted.
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { STATES, STEPS, guard, installInitScripts, openApp, passConsent, settle, url } from "../lib/app-states.mjs";
import { cli, fail, list as table, next, record, top } from "../lib/cli.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

const args = cli({
  name: "scripts/i18n/leftovers.mjs",
  about: "finds English still in the code: runs the app in en-XA and lists visible texts without brackets.",
  flags: {
    files: "a.tsx,b.ts:exit 1 when a leftover comes from these files",
    sizes: "WxH,WxH:default 390x844,1280x800",
    states: "a,b:only these states",
    url: "url:the app (default http://127.0.0.1:3000)",
  },
  switches: { all: "also print every text looked at", full: "print every leftover, its element and states" },
  example: "node scripts/i18n/leftovers.mjs --files app/_components/map-app.tsx",
});
const full = Boolean(args.full);
const option = (name, fallback) => args[name] ?? fallback;
const list = (value, all) => (value ? value.split(",").filter((v) => all.includes(v)) : all);
const sizes = (option("sizes") ?? "390x844,1280x800").split(",");
const states = list(option("states"), [...STATES]);
const showAll = process.argv.includes("--all");
const files = (option("files") ?? "").split(",").filter(Boolean);
const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
process.on("unhandledRejection", (error) => fail("failed", firstLine(error), "Check the app is the development build made after npm run i18n:pseudo"));

// --- What is expected to have no brackets ----------------------------------

// The stand-in database's sightings, the search results, the places the
// alerts states save: data, not interface text.
const SEARCH_RESULTS = ["City Hall, Philadelphia, Pennsylvania", "Rittenhouse Square, Philadelphia, Pennsylvania"];
const DATA = new Set([...SEARCH_RESULTS, "Market Street", "Clinic"]);
try {
  const response = await fetch("http://127.0.0.1:54321/rest/v1/sightings?select=location_label,description", {
    headers: { apikey: "test-anon-key" },
  });
  for (const row of await response.json()) {
    for (const value of [row.location_label, row.description]) if (value) DATA.add(String(value));
  }
} catch {
  // Checked below, with the app.
}
// Words of the data, so "Delete Clinic" or a cut-off name still counts as data.
const DATA_LOWER = [...DATA].flatMap((text) => [text, ...text.split(/,\s*/)]).filter((t) => t.length >= 4).map((t) => t.toLowerCase());

// Letters that are fine without brackets: the brand, units, a clock's AM/PM.
const NEUTRAL = /ICEPik|\bICE\b|\b(?:AM|PM|mi|km|m|min|hr)\b|rktest_\w+/g;
const hasLetters = (text) => /\p{L}/u.test(text.replace(NEUTRAL, ""));
const isData = (text) => {
  const lower = text.toLowerCase();
  return DATA_LOWER.some((data) => lower.includes(data)) || /rktest_/.test(text);
};

// --- Collecting the texts of the page -----------------------------------------

function collect() {
  const out = [];
  const short = (element) => {
    const parts = [];
    for (let el = element; el && el !== document.body && parts.length < 3; el = el.parentElement) {
      const cls = [...el.classList].slice(0, 2).join(".");
      parts.unshift(el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + (cls ? `.${cls}` : ""));
    }
    return parts.join(" > ");
  };
  const shown = (element) => {
    try {
      return element.checkVisibility({ visibilityProperty: true });
    } catch {
      return element.getClientRects().length > 0;
    }
  };
  const thirdParty = (element) => Boolean(element.closest(".leaflet-control-attribution, .maplibregl-ctrl-attrib, .leaflet-control-container"));
  const skip = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TITLE", "HEAD"]);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.replace(/\s+/g, " ").trim();
    const parent = node.parentElement;
    if (!text || !parent || skip.has(parent.tagName) || parent.closest("svg")) continue;
    // A recovery key on screen is never read or printed.
    if (!shown(parent) || parent.closest(".recovery-key")) continue;
    // A message with tags is drawn in pieces: the pieces between its tags
    // have no brackets of their own, but the element they are in does. So
    // does a text inside a tag, such as the bold lead-in of a policy item:
    // the brackets are on the element around the tag (the first one that
    // isn't inline), which holds the whole message.
    const bracketed = (element) => {
      const whole = element.textContent.replace(/\s+/g, " ").trim();
      return /^\[/.test(whole) && /\]$/.test(whole);
    };
    const INLINE = new Set(["STRONG", "B", "EM", "I", "SPAN", "A", "CODE", "MARK", "SMALL", "U"]);
    let piece = bracketed(parent);
    for (let up = parent; !piece && INLINE.has(up.tagName) && up.parentElement; ) {
      up = up.parentElement;
      piece = bracketed(up);
    }
    out.push({ kind: "text", text, where: short(parent), third: thirdParty(parent), piece });
  }
  for (const element of document.body.querySelectorAll("[aria-label], [title], [alt], [placeholder]")) {
    if (element.closest("svg") || !shown(element)) continue;
    for (const kind of ["aria-label", "title", "alt", "placeholder"]) {
      const text = element.getAttribute(kind)?.replace(/\s+/g, " ").trim();
      if (text) out.push({ kind, text, where: short(element), third: thirdParty(element) });
    }
  }
  if (document.title) out.push({ kind: "page title", text: document.title, where: "document", third: false });
  return out;
}

// --- Finding where a text comes from in the source -----------------------------

const SOURCES = [];
function readSources(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) continue;
    if (statSync(path).isDirectory()) readSources(path);
    else if (/\.(ts|tsx)$/.test(name)) {
      // As the screen shows it: comments left out, entities resolved, lines joined.
      const text = readFileSync(path, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, " ")
        .replace(/(^|[^:])\/\/.*$/gm, "$1")
        .replace(/&apos;|&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&nbsp;/g, "\u00a0")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ");
      SOURCES.push({ file: relative(root, path), text });
    }
  }
}
readSources(join(root, "app"));
readSources(join(root, "lib"));

// Where a text stands in source: just after a quote, a backtick or a tag's
// end, and just before the same (the whole text), or only the start (a text
// built from pieces).
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const startsLiteral = (text) => new RegExp(`["'\`>}] ?${escapeRegExp(text)}`);
const wholeLiteral = (text) => new RegExp(`["'\`>}] ?${escapeRegExp(text)} ?["'\`<{]`);

const sourceCache = new Map();
function sourcesOf(text) {
  if (sourceCache.has(text)) return sourceCache.get(text);
  let found = SOURCES.filter((s) => wholeLiteral(text).test(s.text)).map((s) => s.file);
  if (!found.length) {
    // Built from pieces: the longest run between numbers and data.
    const dataPattern = DATA_LOWER.map(escapeRegExp).join("|");
    const pieces = text
      .split(/\d+|[{}]/)
      .flatMap((piece) => (dataPattern ? piece.split(new RegExp(dataPattern, "i")) : [piece]))
      .map((piece) => piece.trim())
      .sort((a, b) => b.length - a.length);
    const best = pieces[0];
    if (best && best.length >= 4) found = SOURCES.filter((s) => startsLiteral(best).test(s.text)).map((s) => s.file);
  }
  found = [...new Set(found)].slice(0, 4);
  sourceCache.set(text, found);
  return found;
}

// --- Running --------------------------------------------------------------------

const found = []; // { where: "390x844 alert", kind, text, selector, files, type }
const problems = [];
const checked = { states: 0, texts: 0 };

async function inspect(page, label) {
  await settle(page);
  const items = await page.evaluate(collect);
  checked.states++;
  const seen = new Set();
  for (const item of items) {
    checked.texts++;
    if (showAll) console.log(`  ${label} ${item.kind}: ${item.text}`);
    // A message with tags is drawn in pieces, so a piece may hold only one bracket.
    if (!hasLetters(item.text) || item.piece || /[[\]]/.test(item.text)) continue;
    const key = `${item.kind}|${item.text}|${item.where}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const type = item.third ? "third-party" : isData(item.text) ? "data" : "leftover";
    found.push({
      state: label,
      kind: item.kind,
      text: item.text,
      selector: item.where,
      type,
      files: type === "leftover" ? sourcesOf(item.text) : [],
    });
  }
}

async function runSize(browser, size) {
  const [width, height] = size.split("x").map(Number);
  const contextOptions = {
    viewport: { width, height },
    deviceScaleFactor: 1,
    colorScheme: "light",
    hasTouch: width < 1280,
    timezoneId: "UTC",
    locale: "en-US",
  };
  const context = await browser.newContext(contextOptions);
  await installInitScripts(context);
  await context.addInitScript(() => localStorage.setItem("icepik.language", "en-XA"));
  const page = await context.newPage();
  await guard(page);
  page.on("pageerror", (error) => console.error(`  ${size}: page error: ${firstLine(error)}`));

  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".consent-card");
  if (states.includes("consent")) await inspect(page, `${size} consent`);
  await passConsent(page);
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
  const layout = await page.evaluate(
    () => getComputedStyle(document.documentElement).getPropertyValue("--layout").trim() || "desktop",
  );
  const compact = layout !== "desktop";

  for (const state of states) {
    if (state === "consent" || state === "starter") continue;
    await openApp(page);
    try {
      if ((await STEPS[state](page, { layout, compact })) === false) continue;
      await inspect(page, `${size} ${state}`);
    } catch (error) {
      problems.push(`${size} ${state}: state could not be reached (${firstLine(error)})`);
    }
  }
  const storage = await context.storageState();
  await context.close();

  if (states.includes("starter")) {
    const policy = storage.origins.flatMap((o) => o.localStorage).find((item) => item.name === "icepik.policy-version");
    const starter = await browser.newContext(contextOptions);
    await starter.addInitScript(
      ({ version }) => {
        localStorage.setItem("icepik.policy-version", version);
        localStorage.setItem("icepik.language", "en-XA");
        localStorage.setItem("icepik.location", "denied");
        localStorage.setItem("icepik.setup", "done");
        localStorage.setItem("icepik.demo.setup", "done");
      },
      { version: policy?.value ?? "" },
    );
    const sp = await starter.newPage();
    await guard(sp);
    await sp.route("**/auth/v1/signup**", () => {});
    await sp.goto(url, { waitUntil: "domcontentloaded" });
    await sp.waitForSelector(".starter");
    await inspect(sp, `${size} starter`);
    await starter.close();
  }
}

for (const [name, target] of [
  ["app", url],
  ["stand-in database", "http://127.0.0.1:54321/rest/v1/sightings"],
]) {
  try {
    await fetch(target, { headers: { apikey: "test-anon-key" } });
  } catch {
    fail("not-running", `The ${name} isn't running on ${target}`, "Start it as in docs/translation.md, Setting up (after npm run i18n:pseudo)");
  }
}

const browser = await chromium.launch();
await Promise.all(sizes.map((size) => runSize(browser, size).then(() => console.error(`checked ${size}`))));
await browser.close();

// --- Report -----------------------------------------------------------------------

const leftovers = found.filter((f) => f.type === "leftover");
const byText = new Map();
for (const item of leftovers) {
  const entry = byText.get(item.text) ?? { ...item, states: new Set() };
  entry.states.add(item.state);
  byText.set(item.text, entry);
}
record("ran", ["lang", "states", "sizes", "texts"], ["en-XA", checked.states, sizes.join(" "), checked.texts]);
const whereOf = (entry) => {
  const states = [...entry.states];
  return states.length > 3 ? `${states.slice(0, 3).join(" ")} +${states.length - 3}` : states.join(" ");
};
const entries = [...byText.values()];
if (!entries.length) console.log(`0 leftover texts in ${checked.states} screen states at ${sizes.length} size(s).`);
else {
  console.log(`${entries.length} different leftover texts.`);
  if (full) {
    table("leftovers", ["text", "kind", "selector", "states", "source"], entries.map((e) => [e.text, e.kind, e.selector, [...e.states].join(" "), e.files.join(" ") || "not found by text"]), { full });
  } else {
    table("leftovers", ["text", "kind", "where", "source"], top(entries).map((e) => [e.text, e.kind, whereOf(e), e.files[0] ?? "not found by text"]), { total: entries.length });
  }
}
for (const type of ["data", "third-party"]) {
  const texts = [...new Set(found.filter((f) => f.type === type).map((f) => `${f.kind}: ${f.text}`))];
  if (texts.length) console.log(`${type === "data" ? "Typed or stand-in data" : "Third-party (map credits)"}, not counted: ${texts.length}`);
}
const fromFiles = leftovers.filter((f) => f.files.some((file) => files.includes(file)));
const perFile = new Map();
for (const text of byText.values()) for (const file of text.files) perFile.set(file, (perFile.get(file) ?? 0) + 1);
const unknown = entries.filter((t) => !t.files.length).length;
const fileRows = [...perFile].sort((a, b) => b[1] - a[1]).concat(unknown ? [["(source not found)", unknown]] : []);
if (fileRows.length) table("files", ["file", "leftovers"], top(fileRows, full), { total: fileRows.length });
if (problems.length) table("notReached", ["state", "why"], top(problems, full).map((line) => line.split(": state could not be reached ")), { full, total: problems.length });
const steps = [];
if (entries.length && !full) steps.push("node scripts/i18n/leftovers.mjs --full   # every leftover, with its element");
if (fileRows.length) steps.push(`node scripts/i18n/leftovers.mjs --files ${fileRows[0][0] === "(source not found)" ? "<file>" : fileRows[0][0]}   # after moving its texts to messages/en.json`);
if (!entries.length && !problems.length) steps.push("node scripts/i18n/fit.mjs --lang en-XA");
if (problems.length) steps.push(`node scripts/i18n/leftovers.mjs --states ${[...new Set(problems.map((p) => p.split(": ")[0].split(" ")[1]))].slice(0, 5).join(",")}`);
let exit = problems.length ? 1 : 0;
if (files.length) {
  const own = new Set(fromFiles.map((f) => f.text));
  console.log(`From the files given (${files.join(", ")}): ${own.size}.`);
  if (own.size) exit = 1;
}
next(steps.slice(0, 3));
process.exit(exit);
