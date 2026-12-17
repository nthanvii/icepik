// Records where the key elements of ICEPik sit, so a style change can prove
// that nothing moved or changed size.
//
//   node scripts/capture-layout.mjs              write scripts/layout-baseline.json
//   node scripts/capture-layout.mjs --compare    compare with it; exit 1 on any
//                                                difference above 1 px
//
// Options: --sizes 1280x800,390x844  --schemes light,dark  --states home,alert
//          --url http://127.0.0.1:3000  --shots <dir>  --tolerance 1
//
// In another language (needs a build with NEXT_PUBLIC_I18N_DEV=1, which shows
// it through the development override; every screen is checked to be in it):
//   node scripts/capture-layout.mjs --lang es --compare   compare with
//                                    scripts/layout-baseline.es.json
//   node scripts/capture-layout.mjs --lang es --record    write that baseline
//                                    (only with the owner's OK)
//
// Needs the app on --url, built and started against the stand-in database
// (scripts/mock-supabase.mjs on port 54321); see "Verification setup" in
// PLAN.md. Map tiles are blocked (a blank map is the worst case for
// contrast, and it saves the map's quota), and the place search and reverse
// lookup are stubbed, so nothing here reaches CARTO or Nominatim. Nothing
// about the network is recorded: only element boxes. Screenshots go outside
// the repo (to --shots, default <tmp>/icepik-capture/<baseline|current>).
//
// The account-recovery screens are states too (forgot, forgot-demo, key,
// settings-saved, newkey, nokey). They save accounts on the stand-in, so they
// run after the others. A recovery key on screen is replaced by a
// placeholder of the same width before anything is measured or pictured.
// --compare fails when an element of a state in the baseline moved, changed
// size or went missing; a state or element the baseline doesn't have yet is
// listed as new, without failing.
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { blockCarto } from "./stand-in-tile.mjs";
import { LanguageError, PHOTO_STATES, PHOTOS_SKIPPED, either, lang, showLanguage, waitForLanguage } from "./lib/app-states.mjs";
import { cli, summary } from "./lib/cli.mjs";

cli({
  name: "scripts/capture-layout.mjs",
  about: "records where the key elements sit (the baseline), or with --compare checks that nothing moved.",
  flags: {
    sizes: "WxH,WxH:only these sizes",
    schemes: "light,dark:only these schemes",
    states: "a,b:only these states",
    url: "url:the app (default http://127.0.0.1:3000)",
    shots: "dir:where screenshots go",
    tolerance: "px:default 1",
    lang: "code:in that language (needs NEXT_PUBLIC_I18N_DEV=1)",
  },
  switches: { compare: "compare with the baseline; exit 1 on a difference", record: "with --lang: write its baseline (owner's OK)", verbose: "list new states and elements" },
  example: "node scripts/capture-layout.mjs --compare",
});

const { chromium } = createRequire(import.meta.url)("playwright");
// Set when a photo state was skipped: this build has photos switched off.
let photosSkipped = false;

const here = dirname(fileURLToPath(import.meta.url));
// With --lang, the language's own baseline, recorded only with --record.
const BASELINE = join(here, lang ? `layout-baseline.${lang}.json` : "layout-baseline.json");
if (lang && !process.argv.includes("--compare") && !process.argv.includes("--record")) {
  console.error(`With --lang, give --compare, or --record to write ${BASELINE.slice(here.length + 1)} (only with the owner's OK).`);
  process.exit(2);
}

const SIZES = ["1280x800", "1024x768", "820x1180", "768x1024", "390x844", "360x667", "844x390"];
const SCHEMES = ["light", "dark"];
const STATES = [
  "consent",
  "home",
  "map-only",
  "alert",
  // The stand-in's sighting with two photos (Spring Garden Street).
  "card-photos",
  "reports-nearby",
  "reports-search",
  "pick",
  "name",
  "report-form",
  "settings",
  "login",
  "save",
  "rights",
  "starter",
  // Account recovery: these save accounts, so they come last.
  "forgot",
  "forgot-demo",
  "key",
  "settings-saved",
  "newkey",
  "nokey",
];

function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}
const list = (value, all) => (value ? value.split(",").filter((v) => all.includes(v)) : all);

const compare = process.argv.includes("--compare");
const url = option("url", "http://127.0.0.1:3000");
const sizes = list(option("sizes"), SIZES);
const schemes = list(option("schemes"), SCHEMES);
const states = list(option("states"), STATES);
const tolerance = Number(option("tolerance", "1"));
const shots = option("shots", join(tmpdir(), "icepik-capture", `${lang ? `${lang}-` : ""}${compare ? "current" : "baseline"}`));

// Key elements: [name, selector, how many (1 = first only, Infinity = all)].
const KEYS = [
  ["map", ".map", 1],
  ["rail", ".rail", 1],
  ["rail-item", ".rail-item", Infinity],
  ["brand-logo", ".rail .brand-logo", 1],
  ["panel", ".panel", 1],
  ["search", ".search", 1],
  ["search-field", ".search-field", 1],
  ["panel-settings", ".panel-settings", 1],
  ["panel-tab", ".panel-tabs button", Infinity],
  ["panel-cards", ".panel-cards", 1],
  ["card", ".panel-cards .card", Infinity],
  ["report-row", ".report-list .report-row", 3],
  ["detail-card", ".detail-card", 1],
  ["detail-part", ".detail-card > *", Infinity],
  ["map-controls", ".map-controls", 1],
  ["map-control", ".map-control", Infinity],
  ["report-button", ".report-button", 1],
  ["pick-banner", ".pick-banner", 1],
  ["pick-banner-button", ".pick-banner button", Infinity],
  ["starter", ".starter", 1],
  ["modal-layer", ".modal-layer:not([hidden])", 1],
  ["modal", ".modal-layer:not([hidden]) .modal", 1],
  ["modal-head", ".modal-layer:not([hidden]) .modal-head", 1],
  ["modal-title", ".modal-layer:not([hidden]) .modal-head h2", 1],
  ["modal-close", ".modal-layer:not([hidden]) .modal-head button", 1],
  [
    "modal-field",
    '.modal-layer:not([hidden]) .modal :is(input:not([type="radio"]), textarea, select)',
    1,
  ],
  ["modal-choice", ".modal-layer:not([hidden]) .modal .choice", 1],
  ["modal-action", ".modal-layer:not([hidden]) .modal .form-actions button", Infinity],
  ["account-form", ".account-form", 1],
  ["auth-logo", ".account-form .auth-logo", 1],
  ["consent-card", ".consent-card", 1],
  ["consent-logo", ".consent-logo", 1],
  ["consent-text", ".consent-text", 1],
  ["consent-agree", ".consent-agree", 1],
  ["field-link", ".account-form .field-link", 1],
  ["recovery-key", ".recovery-key", 1],
  ["check-row", ".check-row", 1],
];

const SEARCH_RESULTS = [
  { display_name: "City Hall, Philadelphia, Pennsylvania", lat: "39.9524", lon: "-75.1636" },
  {
    display_name: "Rittenhouse Square, Philadelphia, Pennsylvania",
    lat: "39.9496",
    lon: "-75.1718",
  },
];

async function guard(page) {
  // Never load map tiles here, and never reach the place search service.
  // CARTO is blocked; only the pin-spot check gets a stand-in tile
  // (scripts/stand-in-tile.mjs), so "Submit a report" can open its form.
  await blockCarto(page);
  await page.route("**/api/search**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(SEARCH_RESULTS) }),
  );
  await page.route("**/api/reverse**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ street: "Market Street", block: null }),
    }),
  );
  // "On the map until 11:30 PM": the same text, so the same width, at any hour.
  await page.route("**/rest/v1/sightings**", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    let response;
    try {
      response = await route.fetch();
    } catch (error) {
      // Only the first line: the rest of Playwright's message lists the
      // request's headers, which are never to be printed.
      console.error(`  stand-in database: ${error.message.split("\n")[0]}`);
      return route.abort();
    }
    const until = new Date();
    until.setUTCHours(23, 30, 0, 0);
    if (until <= new Date()) until.setUTCDate(until.getUTCDate() + 1);
    const rows = (await response.json()).map((row) => ({
      ...row,
      expires_at: until.toISOString(),
    }));
    await route.fulfill({ response, body: JSON.stringify(rows) });
  });
}

// Wait until every transition and entrance has finished and the page is still.
async function settle(page) {
  await page.evaluate(async () => {
    const running = document
      .getAnimations()
      .filter((a) => a.effect?.getTiming().iterations !== Infinity)
      .map((a) => a.finished.catch(() => {}));
    await Promise.race([Promise.all(running), new Promise((r) => setTimeout(r, 3000))]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await page.waitForTimeout(350);
  await page.evaluate(async () => {
    // Endless animations (the lava lamp) never finish: skip them here too.
    const finite = document
      .getAnimations()
      .filter((a) => a.effect?.getTiming().iterations !== Infinity);
    await Promise.all(finite.map((a) => a.finished.catch(() => {})));
  });
}

async function passConsent(page) {
  await page.waitForSelector(".consent-text");
  // Scroll to the end on every poll: a scroll before the page has hydrated
  // is missed by the observer that enables "I agree".
  await page.waitForFunction(
    () => {
      const box = document.querySelector(".consent-text");
      box.scrollTop = 0;
      box.scrollTop = box.scrollHeight;
      return document.querySelector(".consent-agree")?.getAttribute("aria-disabled") === "false";
    },
    null,
    { polling: 250 },
  );
  await page.click(".consent-agree");
}

async function openApp(page) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".pin-icon", { state: "attached" });
  // The anonymous account is ready: Submit a report works.
  await page.waitForFunction(() => !document.querySelector(".starter"));
  await settle(page);
}

const visible = (page, selector) =>
  page.evaluate((s) => {
    const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length);
    return Boolean(el && getComputedStyle(el).visibility !== "hidden");
  }, selector);

// Settings, at one of its tabs, from the profile menu (one entry per tab).
async function openSettings(page, tab = "account") {
  const button = (await visible(page, ".rail-settings")) ? ".rail-settings" : ".panel-settings";
  await page.click(button);
  await page.click(`#profile-menu [data-tab="${tab}"]`);
  await page.waitForSelector(".modal .settings");
}

// A point on the map that nothing floats over.
async function mapPoint(page) {
  return page.evaluate(() => {
    const map = document.querySelector(".map").getBoundingClientRect();
    for (const fy of [0.45, 0.35, 0.55, 0.25, 0.65]) {
      for (const fx of [0.7, 0.6, 0.8, 0.5, 0.4, 0.3]) {
        const x = map.left + map.width * fx;
        const y = map.top + map.height * fy;
        const el = document.elementFromPoint(x, y);
        if (el && el.closest(".leaflet-container") && !el.closest(".leaflet-control-container"))
          return { x, y };
      }
    }
    throw new Error("No free point on the map");
  });
}

async function openReports(page, compact) {
  if (compact) await page.click(".rail-reports");
  await page.waitForSelector(".report-list .report-row");
}

// --- Account recovery -------------------------------------------------------

// A test password for the stand-in, never printed.
const PASSWORD = `${randomBytes(9).toString("base64url")} layout check`;
const newUsername = () => `rktest_${randomBytes(5).toString("hex")}`;
const STAND_IN = "http://127.0.0.1:54321";

// The key on screen becomes a placeholder of the same width.
async function hideKey(page) {
  await page.evaluate(() => {
    document.querySelectorAll(".recovery-key span").forEach((span, i, all) => {
      span.textContent = i < all.length - 1 ? "xxxx-" : "xxxx";
    });
  });
}

async function openForgot(page) {
  await openSettings(page);
  await page.click('[data-opens="login"]');
  await page.waitForSelector(".account-form");
  await page.click('[data-opens="forgot"]');
  await page.waitForSelector(".account-form input[maxlength='64']");
}

async function saveAccount(page) {
  await openSettings(page);
  await page.click('[data-opens="save"]');
  await page.waitForSelector(".account-form");
  await page.fill(".account-form input[autocomplete='username']", newUsername());
  for (const input of await page.locator('.account-form input[type="password"]').all()) await input.fill(PASSWORD);
  await page.click('.account-form button[type="submit"]');
  await page.waitForSelector(".recovery-key");
  await hideKey(page);
}

// A saved account with no recovery key, made straight on the stand-in (as
// an interrupted save leaves one).
async function accountWithoutKey() {
  const headers = { apikey: "test-anon-key", "Content-Type": "application/json" };
  const session = await (await fetch(`${STAND_IN}/auth/v1/signup`, { method: "POST", headers, body: "{}" })).json();
  const username = newUsername();
  await fetch(`${STAND_IN}/auth/v1/user`, {
    method: "PUT",
    headers: { ...headers, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ email: `${username}@icepik.invalid`, password: PASSWORD }),
  });
  return username;
}

const RECOVERY_STEPS = {
  async forgot(page) {
    await openForgot(page);
  },
  async "forgot-demo"(page) {
    await page.goto(`${url}/demo`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".pin-icon", { state: "attached" });
    await page.waitForFunction(() => !document.querySelector(".starter"));
    await settle(page);
    await openForgot(page);
  },
  async key(page) {
    await saveAccount(page);
  },
  async "settings-saved"(page) {
    await openSettings(page);
    await page.waitForSelector('[data-opens="newkey"]');
  },
  async newkey(page) {
    await openSettings(page);
    await page.click('[data-opens="newkey"]');
    await page.waitForSelector(".account-form");
  },
  async nokey(page) {
    const username = await accountWithoutKey();
    await openSettings(page);
    await page.click('[data-opens="login"]');
    await page.waitForSelector(".account-form");
    await page.fill(".account-form input[autocomplete='username']", username);
    await page.fill('.account-form input[type="password"]', PASSWORD);
    await page.click('.account-form button[type="submit"]');
    await page.waitForSelector(".account-form .primary-button:text('Make my recovery key')");
  },
};

const STEPS = {
  ...RECOVERY_STEPS,
  async home() {},
  async "map-only"(page, { compact }) {
    await page.click(compact ? ".rail-home" : ".rail-reports");
  },
  async alert(page, { compact }) {
    await openReports(page, compact);
    await page.click(".report-list .report-row");
    await page.waitForSelector(".detail-card");
  },
  // Skipped (false) on a build with photos switched off (scripts/lib/app-states.mjs).
  async "card-photos"(page, { compact }) {
    await openReports(page, compact);
    await page.locator(".report-list .report-row").filter({ hasText: "Spring Garden Street" }).click();
    await page.waitForSelector(".detail-card");
    const shown = await page
      .waitForSelector(".detail-card .detail-photos", { state: "attached", timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (!shown) return false;
    await page.waitForFunction(() => document.querySelectorAll(".detail-photos .detail-photo img").length === 2, null, {
      timeout: 30000,
    });
  },
  async "reports-nearby"(page, { compact }) {
    await openReports(page, compact);
  },
  async "reports-search"(page, { layout }) {
    if (layout !== "phone") return false;
    await openReports(page, true);
    await page.click(".panel-tabs button:nth-child(2)");
    await page.waitForSelector(".search-pane", { state: "visible" });
  },
  async pick(page) {
    await page.click(".report-button");
    await page.waitForSelector(".pick-banner");
  },
  async name(page) {
    await openSettings(page, "places");
    await page.getByRole("button", { name: lang ? either("Add a place") : "Add a place" }).click();
    await page.waitForSelector(".pick-banner");
    const { x, y } = await mapPoint(page);
    await page.mouse.click(x, y);
    await page.waitForSelector(".place-form");
  },
  // Started at a searched place, as in a11y-audit.mjs: the map opens on the
  // whole country, where a tap can fall outside the places pins can go.
  // Rittenhouse Square has no sighting near, so the form is the plain one.
  async "report-form"(page, { layout }) {
    if (layout === "phone") {
      await openReports(page, true);
      await page.click(".panel-tabs button:nth-child(2)");
    }
    await page.fill(".search input", "rittenhouse square");
    await page.press(".search input", "Enter");
    await page.waitForSelector(".search-results button");
    await page.locator(".search-results button").nth(1).click();
    await settle(page);
    // Upright phones: the Reports sheet covers the map and its button.
    if (layout === "phone") await page.click(".rail-home");
    await page.click(".report-button");
    await page.waitForSelector(".modal .report-form");
  },
  async settings(page) {
    await openSettings(page);
  },
  async login(page) {
    await openSettings(page);
    await page.click('[data-opens="login"]');
    await page.waitForSelector(".account-form");
  },
  async save(page) {
    await openSettings(page);
    await page.click('[data-opens="save"]');
    await page.waitForSelector(".account-form");
  },
  async rights(page) {
    await page.click(".rail-rights");
    await page.waitForSelector(".modal .rights");
  },
};

async function measure(page) {
  return page.evaluate((keys) => {
    const out = {};
    const round = (n) => Math.round(n * 100) / 100;
    for (const [name, selector, count] of keys) {
      // The rail holds two logos and shows one: measure the one on screen.
      const all = [...document.querySelectorAll(selector)];
      const shown = all.filter((e) => e.getClientRects().length);
      const els = (count === 1 && shown.length ? shown : all).slice(0, count);
      els.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        const key = count === 1 ? name : `${name}[${i}]`;
        out[key] = { x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height) };
      });
    }
    return out;
  }, KEYS);
}

async function captureSize(browser, size, scheme) {
  const [width, height] = size.split("x").map(Number);
  const contextOptions = {
    viewport: { width, height },
    deviceScaleFactor: 1,
    colorScheme: scheme,
    hasTouch: width < 1280,
    timezoneId: "UTC",
    locale: "en-US",
  };
  const result = {};
  const dir = join(shots, `${size}-${scheme}`);
  mkdirSync(dir, { recursive: true });
  const record = async (page, state) => {
    if (lang) await waitForLanguage(page);
    await settle(page);
    result[state] = await measure(page);
    await page.screenshot({ path: join(dir, `${state}.png`) });
  };

  // Location: answered "no" before, so no prompt or notice appears. The
  // setup (setup-screen.tsx) was done before too, so it doesn't open.
  const noLocation = () => {
    localStorage.setItem("icepik.location", "denied");
    localStorage.setItem("icepik.setup", "done");
    localStorage.setItem("icepik.demo.setup", "done");
  };

  const context = await browser.newContext(contextOptions);
  await context.addInitScript(noLocation);
  if (lang) await showLanguage(context);
  const page = await context.newPage();
  await guard(page);
  page.on("pageerror", (error) =>
    console.error(`  ${size} ${scheme}: page error: ${error.message}`),
  );

  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".consent-card");
  if (states.includes("consent")) await record(page, "consent");
  await passConsent(page);
  await page.waitForSelector(".pin-icon", { state: "attached" });

  const layout = await page.evaluate(
    () =>
      getComputedStyle(document.documentElement).getPropertyValue("--layout").trim() || "desktop",
  );
  const compact = layout !== "desktop";

  for (const state of states) {
    if (state === "consent" || state === "starter") continue;
    await openApp(page);
    try {
      if ((await STEPS[state](page, { layout, compact })) === false) {
        if (PHOTO_STATES.includes(state)) photosSkipped = true;
        continue;
      }
      await record(page, state);
    } catch (error) {
      if (error instanceof LanguageError) throw error;
      console.error(`  ${size} ${scheme} ${state}: ${error.message.split("\n")[0]}`);
      result[state] = { error: true };
    }
  }
  const storage = await context.storageState();
  await context.close();

  // The account set-up message: the sign-up request is held, so it stays.
  if (states.includes("starter")) {
    const policy = storage.origins
      .flatMap((o) => o.localStorage)
      .find((item) => item.name === "icepik.policy-version");
    const starter = await browser.newContext(contextOptions);
    if (lang) await showLanguage(starter);
    await starter.addInitScript(
      ({ version }) => {
        localStorage.setItem("icepik.policy-version", version);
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
    await record(sp, "starter");
    await starter.close();
  }
  return result;
}

// Differences (failures) and additions (new states and elements, listed only).
function diff(before, after) {
  const lines = [];
  const added = [];
  for (const key of Object.keys(after)) {
    const [size, scheme] = key.split("|");
    for (const state of Object.keys(after[key])) {
      const b = before[key]?.[state];
      const a = after[key][state];
      const where = `${size} ${scheme} ${state}`;
      if (!b) {
        if (a.error) lines.push(`${where}: new state could not be reached`);
        else added.push(`${where}: new state`);
        continue;
      }
      if (a.error || b.error) {
        if (a.error !== b.error) lines.push(`${where}: state could not be reached`);
        continue;
      }
      for (const el of new Set([...Object.keys(b), ...Object.keys(a)])) {
        if (!a[el]) lines.push(`${where} ${el}: missing (was ${JSON.stringify(b[el])})`);
        else if (!b[el]) added.push(`${where} ${el}: new element (${JSON.stringify(a[el])})`);
        else {
          const moved = ["x", "y", "w", "h"]
            .filter((p) => Math.abs(a[el][p] - b[el][p]) > tolerance)
            .map((p) => `${p} ${b[el][p]} -> ${a[el][p]}`);
          if (moved.length) lines.push(`${where} ${el}: ${moved.join(", ")}`);
        }
      }
    }
  }
  return { lines, added };
}

// Errors print their first line only: Playwright's call logs can hold
// request headers.
process.on("unhandledRejection", (error) => {
  console.error(String(error?.message ?? error).split("\n")[0]);
  process.exit(2);
});

for (const [name, target] of [
  ["app", url],
  ["stand-in database", "http://127.0.0.1:54321/rest/v1/sightings"],
]) {
  try {
    await fetch(target);
  } catch {
    console.error(`The ${name} isn't running on ${target}. See the top of this file.`);
    process.exit(2);
  }
}

const browser = await chromium.launch();
const positions = {};
const jobs = sizes.flatMap((size) => schemes.map((scheme) => [size, scheme]));
// A few at a time: each job is one browser context.
const queue = [...jobs];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [size, scheme] = job;
      positions[`${size}|${scheme}`] = await captureSize(browser, size, scheme);
      console.log(`captured ${size} ${scheme}`);
    }
  }),
).catch((error) => {
  // The page isn't in the language asked for (--lang): stop, saying why.
  if (!(error instanceof LanguageError)) throw error;
  console.error(error.message);
  process.exit(2);
});
await browser.close();
if (photosSkipped) console.log(PHOTOS_SKIPPED);

if (compare) {
  if (!existsSync(BASELINE)) {
    console.error(
      lang
        ? `No ${BASELINE.slice(here.length + 1)}: record it with --lang ${lang} --record (only with the owner's OK).`
        : "No baseline: run without --compare first.",
    );
    process.exit(2);
  }
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
  const { lines, added } = diff(baseline.positions, positions);
  console.log(
    `Compared with the baseline from commit ${baseline.commit} (tolerance ${tolerance} px).`,
  );
  console.log(`Screenshots: ${shots}`);
  if (added.length) {
    const states = added.filter((line) => line.endsWith("new state")).length;
    console.log(
      `${states} new screen states and ${added.length - states} new elements, not in the baseline (not failures; --verbose lists them).`,
    );
    if (process.argv.includes("--verbose")) for (const line of added) console.log(`  ${line}`);
  }
  const count = Object.values(positions).reduce((n, s) => n + Object.keys(s).length, 0);
  const newStates = added.filter((line) => line.endsWith("new state")).length;
  if (lines.length) {
    console.log(`${lines.length} difference(s):`);
    for (const line of lines) console.log(`  ${line}`);
    summary(["states", "differences", "new"], [count, lines.length, newStates], lines, 10);
    process.exit(1);
  }
  console.log(`No differences in ${count} screen states.`);
  summary(["states", "differences", "new"], [count, 0, newStates]);
} else {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: here }).toString().trim();
  const ordered = Object.fromEntries(
    jobs.map(([size, scheme]) => [`${size}|${scheme}`, positions[`${size}|${scheme}`]]),
  );
  writeFileSync(
    BASELINE,
    `${JSON.stringify({ commit, created: new Date().toISOString(), tolerance, positions: ordered }, null, 1)}\n`,
  );
  console.log(`Baseline written from commit ${commit}. Screenshots: ${shots}`);
  const count = Object.values(positions).reduce((n, s) => n + Object.keys(s).length, 0);
  summary(["states", "recorded"], [count, count]);
}
