// Measures how fast ICEPik is on a slowed phone, in Chrome, against the
// stand-in database: every number of the speed work, with one command. Given
// a second address it measures both, taking turns, and prints them side by
// side.
//
//   node scripts/measure-speed.mjs --url http://127.0.0.1:3000 --cpu 4
//   node scripts/measure-speed.mjs --url <0b2af95> --compare <new> --calibrate
//
// The setup: a 390x844 phone, 1.6 Mbps down and 750 Kbps up with 150 ms
// delay, the processor slowed --cpu times, and nothing reachable but this
// machine: Chrome itself refuses every other address, CARTO's included.
// Machines differ, so --calibrate first finds the slowdown at which --url,
// which must then be a build of commit 0b2af95, shows its first pin after
// 3.7 seconds (within 0.1) for a returning person with an empty cache.
// Times are only comparable at that slowdown.
//
// What is measured (--only picks groups):
//   first   The first visit, empty cache. `terms`: the title, the terms and
//           "I agree" are painted. `reacts`: the terms are scrolled to their
//           end as soon as they show, and the app has turned "I agree" on.
//           `kb`: every file asked for until both are true, in full, and the
//           tab icon whenever it is asked for. `js`: the scripts among them.
//           `later`: what is downloaded after that, before the tap.
//           `agree`: from a tap on "I agree" as soon as it reacts, to the
//           first pin.
//   read    The same visit, with the tap 5 seconds after the terms showed,
//           the least anyone needs to scroll through them: `agree-read`.
//   return  A person who agreed and has an account, empty cache. `pin`: the
//           first pin is painted. `pin-kb`: asked for before that. `blocked`:
//           long tasks, counting the part over 50 ms, until the page is
//           quiet for 1.5 seconds. Then the same visit again with a full
//           cache: `pin-cached` and `blocked-cached`.
//   taps    200 pins around Philadelphia. The time from a tap, a key press or
//           a finger's move to the next picture (Event Timing; frames for
//           moving the map), the worst of each: `key`, `move`, `form`, `card`,
//           `menu`, `settings`. `…-shown` is until the thing itself is there.
//   drag    Only when --only names it: the same finger over the same map, with
//           Chrome's own record of each move, from the finger to the screen:
//           `move-shown`, the worst, and `move-shown-middle`. `move` can be
//           longer than that: while a finger moves, Chrome puts the signal it
//           ends with behind the pictures. Recording slows the page a little.
// A screen counts as visible when its content is in the window, at least half
// opaque and in a finished frame.
//
// Needs builds without NEXT_PUBLIC_I18N_DEV, started against
// scripts/mock-supabase.mjs (docs/translation.md, "Setting up"), and nothing
// else running. For --lang es,id the build must have that language enabled.
// The first visit of a sitting warms Chrome up: it is saved but not counted.
// --out keeps every single run. It prints no address but the ones given.
import { createRequire } from "node:module";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cli, fail, list, next, record, summary } from "./lib/cli.mjs";
import { blockCarto } from "./stand-in-tile.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const GROUPS = ["first", "read", "return", "taps"];
const ALL_GROUPS = [...GROUPS, "drag"];
const args = cli({
  name: "scripts/measure-speed.mjs",
  about: "measures ICEPik's speed on a slowed phone, for one build or two side by side.",
  flags: {
    url: "url:the build to measure (default http://127.0.0.1:3000)",
    compare: "url:a second build, measured in turns with the first",
    labels: "a,b:names for them, such as their commits (default before,after)",
    runs: "n:runs of each group (default 5)",
    cpu: "times:processor slowdown (default 4)",
    only: `a,b:only these groups (${GROUPS.join(", ")}; or drag, which only runs when named)`,
    lang: "a,b:browser languages (default en)",
    out: "file:every run, as JSON",
    videos: "dir:record both visits as videos instead of measuring",
  },
  switches: { calibrate: "first find the slowdown for --url, a build of 0b2af95" },
  example: "node scripts/measure-speed.mjs --url http://127.0.0.1:3000 --compare http://127.0.0.1:3100 --calibrate",
});

const urls = [args.url ?? "http://127.0.0.1:3000", args.compare].filter(Boolean).map((u) => u.replace(/\/$/, ""));
const labels = (args.labels ?? "before,after").split(",").slice(0, urls.length);
if (labels.length !== urls.length) fail("labels", "Give one label for each address", "Use --labels 0b2af95,abc1234");
const RUNS = Number(args.runs ?? 5);
if (!Number.isInteger(RUNS) || RUNS < 1) fail("runs", "--runs is a whole number", "Use --runs 5");
let cpu = Number(args.cpu ?? 4);
if (!(cpu >= 1)) fail("cpu", "--cpu is 1 or more", "Use --cpu 4, or --calibrate");
const groups = (args.only ?? GROUPS.join(",")).split(",");
for (const group of groups) if (!ALL_GROUPS.includes(group)) fail("only", `Unknown group ${group}`, `Pick from ${ALL_GROUPS.join(", ")}`);
const LOCALES = { en: "en-US", es: "es-US", id: "id-ID" };
const langs = (args.lang ?? "en").split(",");
for (const lang of langs) if (!LOCALES[lang]) fail("lang", `Unknown language ${lang}`, `Pick from ${Object.keys(LOCALES).join(", ")}`);

const PIN_TARGET = 3700;
const PIN_WITHIN = 100;
const READING_MS = 5000;
// What is drawn: the markers around them have no size of their own.
const PINS = ".pin-icon .pin, .cluster-icon .cluster";
// 1.6 Mbps and 750 Kbps, in bytes a second.
const NETWORK = { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 93_750 };

// name: [unit, target, what it is held to]. "must" and "goal" have a number;
// "limit" is compared with the first build.
const METRICS = {
  terms: ["ms", 1500, "must"],
  kb: ["KB", 275, "must"],
  pin: ["ms", 2500, "must"],
  reacts: ["ms", null, "limit"],
  agree: ["ms", null, "limit"],
  "agree-read": ["ms", null, "limit"],
  js: ["KB", 185, "goal"],
  blocked: ["ms", 300, "goal"],
  key: ["ms", 200, "goal"],
  move: ["ms", 200, "goal"],
  form: ["ms", 200, "goal"],
  card: ["ms", 200, "goal"],
  menu: ["ms", 200, "goal"],
  settings: ["ms", 200, "goal"],
  later: ["KB", null, "info"],
  "pin-kb": ["KB", null, "info"],
  "pin-cached": ["ms", null, "info"],
  "blocked-cached": ["ms", null, "info"],
  "form-shown": ["ms", null, "info"],
  "card-shown": ["ms", null, "info"],
  "settings-shown": ["ms", null, "info"],
  "move-shown": ["ms", null, "info"],
  "move-shown-middle": ["ms", null, "info"],
};

// --- In the page -----------------------------------------------------------

// Times are the page's own (performance.now(), from the start of the visit).
function probe({ pins }) {
  const speed = (window.__speed = { long: [], events: [], moves: [], at: {} });
  new PerformanceObserver((entries) => {
    for (const e of entries.getEntries()) speed.long.push([e.startTime, e.duration]);
  }).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((entries) => {
    for (const e of entries.getEntries()) if (e.interactionId) speed.events.push([e.startTime, e.duration]);
  }).observe({ type: "event", durationThreshold: 16, buffered: true });

  const shown = (el) => {
    if (!el) return false;
    const box = el.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth)) return false;
    let opacity = 1;
    for (let node = el; node instanceof Element; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.visibility === "hidden" || style.display === "none") return false;
      opacity *= Number(style.opacity);
    }
    return opacity >= 0.5;
  };
  // Calls back with the time just after the frame in which `test` was true.
  speed.when = (test) =>
    new Promise((resolve) => {
      const look = () => {
        if (test()) {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = () => resolve(performance.now());
          port2.postMessage(0);
        } else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  speed.whenShown = (selector) => speed.when(() => [...document.querySelectorAll(selector)].some(shown));
  const find = (selector) => document.querySelector(selector);

  // Only the page itself, never a frame.
  if (window !== top) return;
  void speed
    .when(() => shown(find("#consent-title")) && shown(find(".consent-agree")) && shown(find(".consent-text")) && find(".consent-text").innerText.length > 500)
    .then((time) => {
      speed.at.terms = time;
      return speed.when(() => {
        const box = find(".consent-text");
        if (box) box.scrollTop = box.scrollHeight;
        return find(".consent-agree")?.getAttribute("aria-disabled") === "false";
      });
    })
    .then((time) => (speed.at.reacts = time));
  void speed.whenShown(pins).then((time) => (speed.at.pin = time));
  addEventListener("click", (e) => { if (e.target.closest?.(".consent-agree")) speed.at.tap = e.timeStamp; }, true);
  // Moving the map: from each frame's first finger move to the picture after it.
  let waiting = false;
  addEventListener("touchmove", (e) => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => { waiting = false; speed.moves.push([e.timeStamp, performance.now() - e.timeStamp]); };
      port2.postMessage(0);
    });
  }, { capture: true, passive: true });
}

// --- One visit -------------------------------------------------------------

// The full Chrome (not the headless shell), which asks for the tab icon as a
// person's browser does.
const browser = await chromium
  .launch({ channel: "chromium", args: ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"] })
  .catch(() => fail("no-chrome", "Chrome could not be started", "Install Playwright with its full Chromium outside the repository"));

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const newContext = (lang, options = {}) =>
  browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: LOCALES[lang], timezoneId: "UTC", colorScheme: "dark", ...options });

// A slowed page that keeps a list of its downloads.
async function openPage(context, { slowed = true } = {}) {
  const page = await context.newPage();
  await page.addInitScript(probe, { pins: PINS });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  if (slowed) {
    await cdp.send("Network.emulateNetworkConditions", NETWORK);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  }
  const files = new Map();
  let changed = Date.now();
  cdp.on("Network.requestWillBeSent", (e) => {
    changed = Date.now();
    files.set(e.requestId, { path: new URL(e.request.url).pathname, kind: e.type, at: e.wallTime * 1000, bytes: 0, open: true });
  });
  const done = (e) => {
    changed = Date.now();
    const file = files.get(e.requestId);
    if (file) Object.assign(file, { open: false, bytes: e.encodedDataLength ?? 0 });
  };
  cdp.on("Network.loadingFinished", done);
  cdp.on("Network.loadingFailed", done);
  // A worker's own file ends in the worker, not here, so the page's list of
  // resources says when it did and how large it was.
  const speed = async () => {
    const { loaded, ...rest } = await page.evaluate(() => {
      const { at, long, events, moves } = window.__speed;
      const loaded = performance.getEntriesByType("resource").filter((r) => r.responseEnd > 0).map((r) => [new URL(r.name).pathname, r.transferSize]);
      return { origin: performance.timeOrigin, now: performance.now(), lang: document.documentElement.lang, at, long, events, moves, loaded };
    });
    const sizes = new Map(loaded);
    for (const file of files.values()) if (file.open && sizes.has(file.path)) Object.assign(file, { open: false, bytes: sizes.get(file.path) });
    return rest;
  };
  // Nothing downloading and no long task for `ms`. A page that never rests
  // (a retry that goes on) ends the wait after 20 seconds.
  const quiet = async (ms = 1500) => {
    const limit = Date.now() + 20_000;
    while (Date.now() < limit) {
      await wait(100);
      if (Date.now() - changed < ms) continue;
      const { now, long } = await speed();
      const last = long.at(-1);
      const rested = !last || now - (last[0] + last[1]) >= ms;
      if (rested && ![...files.values()].some((f) => f.open)) return;
    }
  };
  return { page, cdp, files, speed, quiet };
}

const mark = (page, name) => page.waitForFunction((n) => window.__speed?.at[n] !== undefined, name, { timeout: 60_000, polling: 50 });
const overFifty = (long, until = Infinity) => long.reduce((sum, [start, ms]) => (start < until ? sum + Math.max(0, ms - 50) : sum), 0);
// KB is 1,000 bytes, as downloaded: compressed, with the headers.
const kb = (files) => files.reduce((sum, f) => sum + f.bytes, 0) / 1000;
const isIcon = (file) => /^\/(icon|favicon|apple-icon)/.test(file.path);

async function tap(page, selector) {
  const box = await page.locator(selector).first().boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

function checkLanguage(shown, lang) {
  if (shown !== lang) throw new Error(`The page is in "${shown}", not "${lang}": enable the language in that build`);
}

// The first visit up to the first pin. The setup counts as done, so it
// doesn't open over the map, and location isn't asked for.
async function firstVisit(url, lang, reading) {
  const context = await newContext(lang);
  try {
    await context.addInitScript(() => {
      try {
        localStorage.setItem("icepik.setup", "done");
        localStorage.setItem("icepik.location", "denied");
      } catch {}
    });
    const { page, files, speed, quiet } = await openPage(context);
    await page.goto(url, { waitUntil: "commit" });
    await mark(page, "reacts");
    const before = await speed();
    checkLanguage(before.lang, lang);
    if (reading) await wait(Math.max(0, READING_MS - (before.now - before.at.terms)));
    await tap(page, ".consent-agree");
    await mark(page, "pin");
    const { origin, at } = await speed();
    if (reading) return { "agree-read": at.pin - at.tap };
    await quiet(500);
    const ready = origin + Math.max(at.terms, at.reacts);
    const all = [...files.values()];
    const needed = all.filter((f) => f.at <= ready || isIcon(f));
    return {
      terms: at.terms,
      reacts: at.reacts,
      agree: at.pin - at.tap,
      kb: kb(needed),
      js: kb(needed.filter((f) => f.kind === "Script")),
      later: kb(all.filter((f) => !needed.includes(f) && f.at < origin + at.tap)),
      files: needed.map((f) => [f.kind, f.path, f.bytes]),
    };
  } finally {
    await context.close();
  }
}

// What a returning person's browser keeps: agreed, signed in, setup done.
async function returningState(url, lang) {
  const context = await newContext(lang);
  try {
    const { page, quiet } = await openPage(context, { slowed: false });
    await page.goto(url, { waitUntil: "commit" });
    await page.evaluate(() => {
      localStorage.setItem("icepik.setup", "done");
      localStorage.setItem("icepik.location", "denied");
    });
    await mark(page, "reacts");
    await tap(page, ".consent-agree");
    await mark(page, "pin");
    await quiet(1000);
    return await context.storageState();
  } finally {
    await context.close();
  }
}

async function returnVisit(url, lang, { cached = true } = {}) {
  const context = await newContext(lang, { storageState: await returningState(url, lang) });
  try {
    const visit = async () => {
      const { page, files, speed, quiet } = await openPage(context);
      await page.goto(url, { waitUntil: "commit" });
      await mark(page, "pin");
      await quiet();
      const { origin, at, long, lang: shown } = await speed();
      checkLanguage(shown, lang);
      await page.close();
      const asked = [...files.values()].filter((f) => f.at <= origin + at.pin);
      return { pin: at.pin, blocked: overFifty(long), toPin: overFifty(long, at.pin), kb: kb(asked), all: kb([...files.values()]), files: asked.map((f) => [f.kind, f.path, f.bytes]) };
    };
    const empty = await visit();
    const run = { pin: empty.pin, blocked: empty.blocked, "pin-kb": empty.kb, blockedToPin: empty.toPin, allKb: empty.all, files: empty.files };
    if (!cached) return run;
    const full = await visit();
    return { ...run, "pin-cached": full.pin, "blocked-cached": full.blocked, cachedKb: full.all };
  } finally {
    await context.close();
  }
}

// 200 pins within about 3 km of City Hall, the same every time.
function pinsLike(rows) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 200 }, (_, i) => ({
    ...rows[i % rows.length],
    id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    lat: Number((39.9496 + (random() - 0.5) * 0.06).toFixed(3)),
    lng: Number((-75.1718 + (random() - 0.5) * 0.08).toFixed(3)),
  }));
}

// Chrome's own record of what it does, from now until the function it gives
// back is called: how long each move of a finger took to show, in ms.
async function recordMoves(cdp) {
  const events = [];
  cdp.on("Tracing.dataCollected", ({ value }) => events.push(...value.filter(({ name }) => name === "EventLatency")));
  await cdp.send("Tracing.start", { traceConfig: { includedCategories: ["cc", "benchmark"] } });
  return async () => {
    const complete = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
    await cdp.send("Tracing.end");
    await complete;
    const open = new Map();
    const times = [];
    for (const { ph, pid, id, id2, ts, args } of events.sort((a, b) => a.ts - b.ts)) {
      const key = `${pid} ${id ?? JSON.stringify(id2)}`;
      if (ph === "b") open.set(key, [...(open.get(key) ?? []), { ts, args }]);
      const start = ph === "e" ? open.get(key)?.pop() : null;
      const type = (start?.args?.event_latency ?? args?.event_latency)?.event_type;
      if (start && type === "TOUCH_MOVED") times.push((ts - start.ts) / 1000);
    }
    return times;
  };
}

// drag: only the finger over the map, with Chrome's own record of it.
async function tapsVisit(url, lang, drag = false) {
  const context = await newContext(lang, { storageState: await returningState(url, lang) });
  try {
    const { page, cdp, speed, quiet } = await openPage(context);
    await blockCarto(page);
    const json = (body) => ({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(body) });
    await page.route("**/rest/v1/sightings?**", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const answer = await route.fetch();
      await route.fulfill({ ...json(pinsLike(await answer.json())), status: 200 });
    });
    await page.route("**/api/search**", (route) => route.fulfill(json([{ display_name: "Rittenhouse Square, Philadelphia, Pennsylvania", lat: "39.9496", lon: "-75.1718" }])));
    await page.route("**/api/reverse**", (route) => route.fulfill(json({ street: "Market Street", block: null })));
    await page.goto(url, { waitUntil: "commit" });
    await mark(page, "pin");
    await quiet();

    const run = {};
    // Does something, then reads its worst response (Event Timing leaves out
    // responses under 16 ms) and, with a selector, when that was there.
    const measure = async (name, act, selector) => {
      const start = await page.evaluate(() => performance.now());
      const there = selector ? page.evaluate((s) => window.__speed.whenShown(s), selector) : null;
      await act();
      const time = await there;
      await quiet(700);
      const { events } = await speed();
      const mine = events.filter(([at]) => at >= start);
      run[name] = Math.max(16, ...mine.map(([, ms]) => ms));
      if (selector) run[`${name}-shown`] = time - (mine[0]?.[0] ?? start);
    };

    await tap(page, ".rail-reports");
    await quiet(700);
    await tap(page, ".search input");
    await measure("key", () => page.keyboard.type("rittenhouse", { delay: 120 }));
    await page.keyboard.press("Enter");
    await page.waitForSelector(".search-results button");
    await quiet(700);
    await tap(page, ".search-results button");
    await quiet(700);
    await tap(page, ".rail-home");
    await quiet();

    // One finger, back and forth over the middle of the map for 1.5 seconds.
    const recorded = drag ? await recordMoves(cdp) : null;
    const dragStart = await page.evaluate(() => performance.now());
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    await touch("touchStart", 300, 420);
    for (let i = 1; i <= 90; i++) {
      await touch("touchMove", 300 - 200 * Math.sin((i / 90) * Math.PI), 420 - 120 * Math.sin((i / 90) * Math.PI * 2));
      await wait(16);
    }
    await touch("touchEnd");
    await quiet(700);
    if (recorded) {
      const times = await recorded();
      if (times.length < 5) throw new Error("Chrome recorded no moves of the finger");
      return { "move-shown": Math.max(...times), "move-shown-middle": middle(times) };
    }
    const moves = (await speed()).moves.filter(([at]) => at >= dragStart).map(([, ms]) => ms);
    if (moves.length < 5) throw new Error("The map didn't get the finger's moves");
    run.move = Math.max(...moves);
    run.moveMiddle = middle(moves);

    await measure("form", () => tap(page, ".report-button"), ".modal .report-form");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal .report-form", { state: "detached" });
    await quiet(700);

    // A pin nothing lies over.
    const spot = await page.evaluate(() => {
      for (const pin of document.querySelectorAll(".pin-icon .pin")) {
        const box = pin.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
        if (x > 20 && x < innerWidth - 80 && y > 140 && y < innerHeight - 220 && document.elementFromPoint(x, y)?.closest(".pin") === pin) return { x, y };
      }
      return null;
    });
    if (!spot) throw new Error("No pin is free to tap");
    await measure("card", () => page.touchscreen.tap(spot.x, spot.y), ".detail-card");
    await page.keyboard.press("Escape");
    await quiet(700);

    await measure("menu", () => tap(page, ".panel-settings"), "#profile-menu");
    await measure("settings", () => tap(page, '#profile-menu [data-tab="account"]'), ".modal .settings");
    delete run["menu-shown"];
    return run;
  } finally {
    await context.close();
  }
}

const VISITS = {
  first: (url, lang) => firstVisit(url, lang, false),
  read: (url, lang) => firstVisit(url, lang, true),
  return: (url, lang) => returnVisit(url, lang),
  taps: (url, lang) => tapsVisit(url, lang),
  drag: (url, lang) => tapsVisit(url, lang, true),
};

// --- The sitting -----------------------------------------------------------

function middle(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}
const round = (value) => (typeof value === "number" ? Math.round(value * 10) / 10 : value);

async function stop(error, code = "visit-failed") {
  await browser.close().catch(() => {});
  fail(code, firstLine(error), "Check that the builds answer, run against the stand-ins, and that nothing else runs", 2);
}
process.on("unhandledRejection", (error) => void stop(error));

if (args.videos) {
  mkdirSync(args.videos, { recursive: true });
  const recordVideo = { dir: args.videos, size: { width: 390, height: 844 } };
  const made = [];
  for (const [i, url] of urls.entries()) {
    const state = await returningState(url, langs[0]).catch(stop);
    for (const [name, options] of [["first", {}], ["return", { storageState: state }]]) {
      const context = await newContext(langs[0], { recordVideo, ...options });
      const { page } = await openPage(context);
      await page.goto(url, { waitUntil: "commit" });
      if (name === "first") {
        await mark(page, "reacts");
        await wait(READING_MS);
        await tap(page, ".consent-agree");
      }
      await mark(page, "pin");
      await wait(3000);
      const video = page.video();
      await context.close();
      const file = join(args.videos, `${labels[i]}-${name}.webm`);
      renameSync(await video.path(), file);
      made.push([labels[i], name, file]);
    }
  }
  await browser.close();
  list("videos", ["build", "visit", "file"], made, { full: true });
  process.exit(0);
}

const started = new Date().toISOString();
const warmUp = await returnVisit(urls[0], "en", { cached: false }).catch(stop);

// The slowdown at which the first build's first pin takes 3.7 seconds: a
// straight line through the last two tries, then five visits to confirm it.
const calibration = [];
if (args.calibrate) {
  const pinAt = async (rate, runs) => {
    cpu = rate;
    const pins = [];
    for (let i = 0; i < runs; i++) pins.push((await returnVisit(urls[0], "en", { cached: false }).catch(stop)).pin);
    calibration.push({ cpu: rate, pins: pins.map(round), middle: round(middle(pins)) });
    return middle(pins);
  };
  let [low, high] = [2, 5];
  let [atLow, atHigh] = [await pinAt(low, 3), await pinAt(high, 3)];
  let found = false;
  for (let i = 0; i < 6 && !found; i++) {
    const slope = (atHigh - atLow) / (high - low);
    const guess = Math.min(20, Math.max(1, Math.round((low + (PIN_TARGET - atLow) / slope) * 20) / 20));
    const time = await pinAt(guess, RUNS);
    found = Math.abs(time - PIN_TARGET) <= PIN_WITHIN;
    if (Math.abs(guess - low) > Math.abs(guess - high)) [low, atLow] = [guess, time];
    else [high, atHigh] = [guess, time];
    if (low === high) break;
  }
  if (!found) await stop("No slowdown gives a first pin after 3.7 seconds", "not-calibrated");
}

const runs = [];
for (const lang of langs) {
  for (let i = 0; i < RUNS; i++) {
    for (const group of groups) {
      // The build that goes first changes every time.
      const order = i % 2 ? [...urls.keys()].reverse() : [...urls.keys()];
      for (const build of order) {
        const values = await VISITS[group](urls[build], lang).catch(stop);
        // The files of a visit are the same every time: once is enough.
        if (i) delete values.files;
        runs.push({ build: labels[build], lang, group, run: i + 1, ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, round(v)])) });
      }
    }
  }
}
await browser.close();

if (args.out) {
  mkdirSync(dirname(args.out), { recursive: true });
  // One run a line, so two files can be compared.
  const head = { started, finished: new Date().toISOString(), builds: labels, cpu, network: "1.6 Mbps down, 750 Kbps up, 150 ms", screen: "390x844", chrome: browser.version(), warmUp: round(warmUp.pin), calibration };
  const lines = runs.map((r) => `    ${JSON.stringify(r)}`).join(",\n");
  writeFileSync(args.out, `${JSON.stringify(head, null, 2).slice(0, -2)},\n  "runs": [\n${lines}\n  ]\n}\n`);
}

record("ran", ["builds", "langs", "groups", "runs", "cpu", "calibrated"], [labels.join(" "), langs.join(" "), groups.join(" "), RUNS, cpu, Boolean(args.calibrate)]);
const missed = [];
let judged = 0;
const rows = [];
for (const lang of langs) {
  for (const [name, [unit, target, kind]] of Object.entries(METRICS)) {
    const of = (label) => runs.filter((r) => r.build === label && r.lang === lang && r[name] !== undefined).map((r) => r[name]);
    const values = labels.map(of);
    if (!values[0].length) continue;
    const shown = (all) => `${round(middle(all))} ${unit} (${Math.min(...all)}-${Math.max(...all)})`;
    const last = middle(values.at(-1));
    // A limit holds within the machine's own noise: 5 percent or 50 ms.
    const most = target ?? (kind === "limit" && values.length === 2 ? Math.max(middle(values[0]) * 1.05, middle(values[0]) + 50) : null);
    const ok = most === null ? "" : last <= most ? "yes" : "no";
    if (ok) judged++;
    if (ok === "no") missed.push(`${lang} ${name}: ${round(last)} ${unit}, ${kind} ${round(most)}`);
    rows.push([lang, name, ...values.map(shown), target === null ? kind : `${kind} ${target}`, ok]);
  }
}
list("speed", ["lang", "what", ...labels, "target", "met"], rows, { full: true });
summary(["checks", "passed", "failed"], [judged, judged - missed.length, missed.length], missed);
next([args.out ? `Every run is in ${args.out}` : "Add --out <file> to keep every run", "node scripts/measure-speed.mjs --help"]);
process.exit(missed.length ? 1 : 0);
