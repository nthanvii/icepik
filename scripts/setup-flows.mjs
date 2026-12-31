// Drives the setup (app/_components/setup-screen.tsx) in Chromium and checks
// what the person sees and what the browser keeps:
//
//   - it opens by itself after the terms, once: finishing or closing it is
//     remembered on this device; the tab's title names it as long as it is
//     open;
//   - it never asks for location by itself: the Location step asks, "Not
//     now" is remembered and nothing asks after it, and closing the setup
//     early leaves the map's own first-visit ask as it was;
//   - the language comes first, light or dark second: the app, the map (pictures and vectors) and
//     the browser bar change at once and follow the device until one is
//     picked, the choice is there from the first frame of the next visit,
//     and Settings and "Clear this device" change and forget it;
//   - no page needs scrolling, on a small phone or a small laptop, and Back
//     (the browser's too) goes one page back;
//   - each account choice shows its own warnings; Log in and Save account
//     open Settings' own forms inside the setup, and Back returns;
//   - "Show where I am": the setup steps aside, the map centers on the
//     person, the blue dot pops out with "This is your location", and the
//     setup comes back by itself (sooner with "Back to setup" or Escape,
//     later while the pointer is on the banner), with focus where it was;
//     with reduced motion nothing moves (a fade is fine); outside the covered places the
//     setup stays and says why;
//   - after "Allow", nothing asks for an answer any more while the position
//     takes its time, and when it comes after the person has left that step,
//     the setup doesn't make way for the map;
//   - places chosen on the map from the setup are saved on this device only,
//     and the setup comes back with focus on the button that chose them; a
//     place searched for while the map waits is taken as the spot;
//   - the Alerts step warns first, and once alerts are on its test alert is
//     shown on the phone without telling ICEPik's server (only the
//     notification's icon loads, as for a real alert);
//   - Settings' "Open setup" opens it again, and focus goes back to Settings;
//     while a report or a place is being chosen on the map, that ends first,
//     after a question if something was typed;
//   - on phones, + and − come with a tap on the map and go again, and
//     "Submit a report" shrinks to its + while the map moves;
//   - every way to move the map works: dragging, the wheel, a double press, a
//     box drawn with Shift, the keyboard and two fingers; it names its sources,
//     and a circle shows how exact the person's position is;
//   - while the terms are read, the map's own files load in the background,
//     and until "I agree" no other service is contacted, nothing is sent and
//     location isn't asked for;
//   - a returning person's map: if its code can't be downloaded the screen
//     says so and "Try again" works, also after a while without a connection
//     and when a newer version of the site is out, a pin check asks again for the outline of
//     the covered places, the first position moves the map however late
//     Leaflet arrives, the sightings are asked for before the map's code
//     is here, the map behind the pins starts after them, and a dialog opens only
//     with its code and texts, or says that they couldn't be downloaded;
//   - pressed in the first moments: a dialog or a report comes once its code and
//     the account are here, or a message does, and never over what the person
//     went on to do; without live updates the list says so;
//   - answers that come late: an older reload of the sightings never takes away
//     what a newer one brought, nor does one of the person's own votes undo a
//     vote made meanwhile, or another account's posts replace this one's, and
//     after a reload that failed they are still theirs; the answer to a delete
//     or a vote closes only the card it is about, and focus goes to the map;
//   - what was said, or looked at, once doesn't stay when it isn't true any
//     more, and a message never covers what the person needs next;
//   - a change of language keeps what is open (only on a build made with
//     NEXT_PUBLIC_I18N_DEV=1, after npm run i18n:pseudo; skipped on others);
//   - on a phone on its side, Settings' menu opens on top of Know Your Rights;
//   - Escape and Close end it, and keyboard focus is always in it;
//   - a part that breaks while it is drawn leaves the rest, and code that
//     never arrives is said, both in the phone's language, but not while
//     more of it keeps coming;
//   - no coordinates reach a request URL, the console or the server's output.
//
//   node scripts/setup-flows.mjs       against the stand-ins (see below)
//   Options: --url http://127.0.0.1:3000  --server-log <file with the app's
//            output>  --only terms,first,theme,account,location,preview,motion,outside,
//            places,alerts,pages,finish,settings,gone,phone,crash,loading,outline,
//            waiting,late,position,map,messages,outdated,cards,twice,
//            pins,moves,gestures,drawing,search,spot,sea,language,picker
//            --shots <dir>
//
// Stand-ins: build and start the app as for scripts/recovery-flows.mjs: the
// stand-in database on 54321, NEXT_PUBLIC_TURNSTILE_SITE_KEY empty and a
// throwaway NEXT_PUBLIC_VAPID_PUBLIC_KEY (never a real key) for the alerts flow. Map
// tiles are blocked, the place search and reverse lookup are stubbed, the
// position is Playwright's, and the push subscription is a stub, so nothing
// reaches CARTO, Nominatim, a geocoder or a push service.
//
// It prints only what passed and failed: never a coordinate, an id or an
// endpoint.
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { either, guard, holdToTheEnd, languageMessages, setupPage, setupTo, STEPS } from "./lib/app-states.mjs";
import { cli, summary } from "./lib/cli.mjs";
import { liveFeed } from "./lib/live-feed.mjs";
import { opened } from "./lib/opened.mjs";
import { blockCarto } from "./stand-in-tile.mjs";

cli({
  name: "scripts/setup-flows.mjs",
  about: "drives the setup screen in Chromium, against the stand-ins.",
  flags: { url: "url:the app (default http://127.0.0.1:3000)", "server-log": "file:the app's output, checked for leaks", only: "a,b:only these parts (terms, first, account, …, language)", shots: "dir:screenshots for a person" },
  example: "node scripts/setup-flows.mjs --only first,finish",
});

const { chromium } = createRequire(import.meta.url)("playwright");

function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}
const url = option("url", "http://127.0.0.1:3000");
const serverLog = option("server-log");
const shots = option("shots");
const only = option("only")?.split(",");
const wants = (name) => !only || only.includes(name);

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
for (const event of ["unhandledRejection", "uncaughtException"]) {
  process.on(event, (error) => {
    console.error(`Stopped: ${firstLine(error)}`);
    process.exit(2);
  });
}

// --- Results ---------------------------------------------------------------

const results = [];
const failed = [];
function check(name, ok, detail = "") {
  results.push(ok);
  if (!ok) failed.push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `\n      ${detail}` : ""}`);
  return ok;
}

// Test positions, chosen so their digits are easy to find in any output:
// Philadelphia (covered) and London (not covered).
const PHILADELPHIA = { latitude: 39.95267, longitude: -75.16511 };
const LONDON = { latitude: 51.50731, longitude: -0.12763 };
const DIGITS = ["39.9526", "75.1651", "51.5073", "0.12763"];

// --- Driving the app -------------------------------------------------------

const browser = await chromium.launch();
// Notifications need the full Chromium: its headless shell reports
// notification permission as denied whatever is granted.
let fullBrowser = null;
const requestUrls = [];
const consoleLines = [];

// Runs before the app's own scripts. The browser's location permission
// reads "prompt", as on a first visit, until a check allows it
// (allowLocation), every call that would make the browser ask is counted, and
// a position can be held back (holdPosition), as it takes a while indoors.
// The push subscription is a stand-in (as in
// scripts/alerts-flows.mjs); nothing reaches a push service.
function pageStubs() {
  window.__geoCalls = 0;
  const geo = navigator.geolocation;
  if (geo) {
    for (const name of ["watchPosition", "getCurrentPosition"]) {
      const real = geo[name].bind(geo);
      geo[name] = (found, ...rest) => {
        window.__geoCalls++;
        return real(async (fix) => {
          await window.__positionHeld;
          found(fix);
        }, ...rest);
      };
    }
  }
  const query = navigator.permissions?.query?.bind(navigator.permissions);
  if (query) {
    window.__geoPermission = { name: "geolocation", state: "prompt", onchange: null };
    navigator.permissions.query = (descriptor) =>
      descriptor?.name === "geolocation" ? Promise.resolve(window.__geoPermission) : query(descriptor);
  }
  if (typeof PushManager !== "undefined") {
    const KEY = "__pushStub";
    const b64 = (n) =>
      btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n))))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    const make = (state) =>
      state && {
        endpoint: state.endpoint,
        expirationTime: null,
        options: { userVisibleOnly: true },
        getKey: () => null,
        toJSON: () => ({ endpoint: state.endpoint, expirationTime: null, keys: { p256dh: state.p256dh, auth: state.auth } }),
        unsubscribe: () => {
          sessionStorage.removeItem(KEY);
          return Promise.resolve(true);
        },
      };
    PushManager.prototype.subscribe = function () {
      const state = { endpoint: `https://fcm.googleapis.com/fcm/send/setup-test-${b64(18)}`, p256dh: b64(65), auth: b64(16) };
      sessionStorage.setItem(KEY, JSON.stringify(state));
      return Promise.resolve(make(state));
    };
    PushManager.prototype.getSubscription = function () {
      try {
        return Promise.resolve(make(JSON.parse(sessionStorage.getItem(KEY))));
      } catch {
        return Promise.resolve(null);
      }
    };
  }
}

// One grey dot, for the map's pictures.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function newContext({ size = "1280x800", position = null, reducedMotion = "no-preference", notifications = false, home = false, state, locale = "en-US" } = {}) {
  const [width, height] = size.split("x").map(Number);
  if (notifications && !fullBrowser) fullBrowser = await chromium.launch({ channel: "chromium" });
  const context = await (notifications ? fullBrowser : browser).newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: width < 1280,
    timezoneId: "UTC",
    locale,
    reducedMotion,
    storageState: state,
  });
  const allowed = [...(position ? ["geolocation"] : []), ...(notifications ? ["notifications"] : [])];
  if (allowed.length) await context.grantPermissions(allowed, { origin: url });
  if (position) await context.setGeolocation({ ...position, accuracy: 20 });
  await context.addInitScript(pageStubs);
  if (home) await context.addInitScript(() => localStorage.setItem("icepik.places", JSON.stringify({ home: { lat: 39.95, lng: -75.16 } })));
  await context.route("**/*cartocdn.com/**", (route) => route.abort());
  await context.route("**/api/search**", (route) => route.fulfill({ contentType: "application/json", body: "[]" }));
  await context.route("**/api/reverse**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ street: "Market Street", block: null }) }),
  );
  context.on("request", (request) => requestUrls.push(request.url()));
  return context;
}

// slowness: how many times slower than this computer the page runs.
async function openPage(context, slowness = 1) {
  const page = await context.newPage();
  if (slowness > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: slowness });
  page.on("console", (message) => consoleLines.push(message.text()));
  page.on("pageerror", (error) => {
    consoleLines.push(String(error));
    console.error(`      page error: ${firstLine(error)}`);
  });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  return page;
}

async function pressAgree(page) {
  await page.waitForSelector(".consent-text", { timeout: 120000 });
  await page.waitForFunction(
    () => {
      const box = document.querySelector(".consent-text");
      box.scrollTop = box.scrollHeight;
      return document.querySelector(".consent-agree")?.getAttribute("aria-disabled") === "false";
    },
    null,
    { polling: 250, timeout: 60000 },
  );
  await page.click(".consent-agree");
}

async function agree(page) {
  await pressAgree(page);
  await waitForMap(page);
}

async function waitForMap(page) {
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 120000 });
  await page.waitForFunction(() => !document.querySelector(".starter"), null, { timeout: 60000 });
}

// A first visit: the terms, then the map with the setup over it.
async function firstVisit(options = {}) {
  const context = await newContext(options);
  const page = await openPage(context);
  await agree(page);
  return page;
}

const SETUP = '.modal-layer[data-kind="setup"]';
const setupOpen = (page) => page.locator(`${SETUP}:not([hidden])`).count().then(Boolean);
const setupIsThere = (page, timeout = 15000) => page.waitForSelector(`${SETUP}:not([hidden]) .setup, ${SETUP}:not([hidden]) .account-form`, { timeout });
// ...and takes presses: for half a second after it came, or came back, it
// ignores them (lib/double-press.ts).
async function waitSetupShown(page, timeout) {
  await setupIsThere(page, timeout);
  await page.waitForTimeout(550);
}
const waitSetupAway = (page) => page.waitForSelector(`${SETUP}[hidden]`, { state: "attached", timeout: 15000 });
const heading = (page) => page.evaluate(() => document.querySelector("#setup-step-title")?.textContent ?? "");
// "Step 3 of 6: Account": read by screen readers with the heading that takes focus.
const progress = (page) => page.evaluate(() => document.querySelector("[data-setup-heading] #setup-step-place")?.textContent ?? "");
// Focus moves a frame after the screen changes: wait up to a second for it.
const activeIs = (page, selector) =>
  page
    .waitForFunction((s) => document.activeElement?.matches(s), selector, { timeout: 1000 })
    .then(() => true, () => false);
const stored = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);
const geoCalls = (page) => page.evaluate(() => window.__geoCalls);
// From here on the device finds no position until sendPosition.
const holdPosition = (page) => page.evaluate(() => void (window.__positionHeld = new Promise((send) => (window.__sendPosition = send))));
const sendPosition = (page) => page.evaluate(() => window.__sendPosition());
// "Allow" in the browser's question: the browser tells the page at once.
const allowLocation = (page) =>
  page.evaluate(() => {
    window.__geoPermission.state = "granted";
    window.__geoPermission.onchange?.(new Event("change"));
  });
// The app's notice, as screen readers hear it (the last status line on the page).
const notice = (page) =>
  page.evaluate(() => [...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1)?.textContent ?? "");
const setupStatus = (page) => page.evaluate(() => document.querySelector(".setup-status")?.textContent ?? "");

// The button that goes on (Next, Not now, Continue…, Go to the map).
const NEXT = `${SETUP} [data-setup-next]`;
async function next(page) {
  const before = await heading(page);
  await page.click(NEXT);
  await page.waitForFunction((text) => document.querySelector("[data-setup-heading]")?.textContent !== text, before);
}

// An account choice, by its English label or its en-XA form.
const choice = (page, label) => page.locator(".setup-choice").filter({ hasText: either(label) }).click();

async function toStep(page, name) {
  for (let i = 0; i < 10 && !either(name).test(await progress(page)); i++) await next(page);
}

// On from any page of the Alerts step to the summary.
const toSummary = (page) => setupTo(page, "done");

// What a page needs is on it: nothing to scroll to.
const scrolls = (page) =>
  page.evaluate(() => {
    const boxes = [document.querySelector('.modal-layer[data-kind="setup"] .modal'), ...document.querySelectorAll('.modal-layer[data-kind="setup"] .split-pane')];
    return Math.max(...boxes.map((box) => box.scrollHeight - box.clientHeight));
  });

async function shot(page, name) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `${name}.png`) });
}

// A free spot on the map, away from pins and controls.
async function mapPoint(page) {
  return page.evaluate(() => {
    const map = document.querySelector(".map").getBoundingClientRect();
    const free = (x, y) => {
      const el = document.elementFromPoint(x, y);
      return el && el.closest(".leaflet-container") && !el.closest(".leaflet-control-container, .leaflet-marker-icon");
    };
    for (const fy of [0.35, 0.45, 0.25, 0.55])
      for (const fx of [0.7, 0.6, 0.8, 0.5]) {
        const x = map.left + map.width * fx;
        const y = map.top + map.height * fy;
        if (free(x, y)) return { x, y };
      }
    throw new Error("No free point on the map");
  });
}

// --- The flows -------------------------------------------------------------

// Only ICEPik's own site, and only reading from it, until "I agree".
// The terms, as each frame of a visit shows them. code "none": none of the
// app's code ever comes.
async function visit({ code = "comes", stored = {}, blocked = false, colorScheme = "dark", size } = {}) {
  const context = await newContext({ position: PHILADELPHIA, size });
  const logos = [];
  context.on("request", (request) => /icepik-logo/.test(request.url()) && logos.push(/dark-text/.test(request.url()) ? "dark" : "light"));
  if (code === "none") await context.route(/\/_next\/static\/.*\.js$/, (route) => route.abort());
  await context.addInitScript(
    ({ stored, blocked }) => {
      if (blocked) Object.defineProperty(window, "localStorage", { get: () => { throw new DOMException("no", "SecurityError"); } });
      else if (!sessionStorage.getItem("seeded")) {
        sessionStorage.setItem("seeded", "yes");
        for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
      }
      window.__frames = [];
      requestAnimationFrame(function frame() {
        const seen = (selector) => Boolean(document.querySelector(selector)?.checkVisibility());
        if (document.body) {
          window.__frames.push(
            JSON.stringify({
              terms: seen(".consent-text"),
              title: seen("#consent-title") ? document.querySelector("#consent-title").innerText : null,
              pause: seen(".lava-toggle"),
              moves: seen(".lava") && getComputedStyle(document.querySelector(".lava__blob")).animationPlayState === "running",
            }),
          );
        }
        requestAnimationFrame(frame);
      });
    },
    { stored, blocked },
  );
  const page = await context.newPage();
  await page.emulateMedia({ colorScheme });
  page.on("pageerror", (error) => code === "none" || console.error(`      page error: ${firstLine(error)}`));
  page.on("console", (message) => consoleLines.push(message.text()));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  if (code === "none") await page.waitForTimeout(1500);
  else await page.waitForFunction(() => !document.documentElement.hasAttribute("data-start") && document.querySelector(".consent, .leaflet-container"), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const frames = await page.evaluate(() => [...new Set(window.__frames)].map((frame) => JSON.parse(frame)));
  return { context, page, frames, logos, last: frames.at(-1) };
}

const ENGLISH = JSON.parse(readFileSync(new URL("../messages/en.json", import.meta.url), "utf8"));

// The file with the texts for the map, among ICEPik's own (holdFile).
const ALL_TEXTS = /"alerts\.privateTitle"\s*:\s*"/;

if (wants("terms")) {
  const context = await newContext({ position: PHILADELPHIA });
  const asked = [];
  context.on("request", (request) => asked.push({ method: request.method(), url: new URL(request.url()) }));
  const sockets = [];
  context.on("page", (opened) => opened.on("websocket", (socket) => sockets.push(new URL(socket.url()).host)));
  const page = await openPage(context);
  await page.waitForSelector(".consent-text");
  const has = (part) => asked.some(({ url: { pathname } }) => pathname.includes(part));
  for (let i = 0; i < 100 && !has("maplibre-gl-worker"); i++) await page.waitForTimeout(200);
  check("The map's files load while the terms are read, up to MapLibre's worker", has("maplibre-gl-worker"));
  await page.waitForTimeout(1000);
  const elsewhere = asked.filter((r) => r.url.origin !== new URL(url).origin).map((r) => r.url.origin);
  check("Before \"I agree\", no other service is contacted", !elsewhere.length && !sockets.length, [...new Set([...elsewhere, ...sockets])].join(", "));
  check("...and nothing is sent to ICEPik's own server", asked.every((r) => r.method === "GET" && !r.url.pathname.startsWith("/api/")));
  // (Next.js names ICEPik's own site here: the browser is connected to it already.)
  const hints = [
    ...(await page.locator('link[rel~="preconnect"], link[rel~="dns-prefetch"]').evaluateAll((links) => links.map((link) => link.href))),
    ...((await context.request.get(url)).headers().link ?? "").split(/,\s*(?=<)/).filter((link) => /preconnect|dns-prefetch/.test(link)).map((link) => new URL(link.match(/<([^>]*)>/)[1], url).href),
  ];
  const others = hints.filter((href) => new URL(href).origin !== new URL(url).origin);
  check("...and the page doesn't open a connection to anyone else ahead of time", !others.length, others.join(", "));
  check("...and the browser keeps nothing of ICEPik's, and location isn't asked for", (await page.evaluate(async () => localStorage.length + sessionStorage.length + document.cookie.length + (await indexedDB.databases()).length)) === 0 && (await geoCalls(page)) === 0);
  await agree(page);
  check("After it, the sightings are asked for", asked.some((r) => r.url.pathname === "/rest/v1/sightings"));
  await context.close();

  // All the app's texts are a file of their own: the page brings the terms'.
  let broken = true;
  const alone = await newContext({ position: PHILADELPHIA });
  await holdFile(alone, ALL_TEXTS, () => (broken ? "fail" : null));
  const terms = await openPage(alone);
  const shown = await terms.waitForSelector(".consent-text", { timeout: 8000 }).then(() => true, () => false);
  check("The terms show without the file with the map's texts", shown);
  if (shown) {
    const plain = (text) => text.replace(/<\/?\w+>/g, "").replace(/\s+/g, " ").trim();
    const page = plain(await terms.locator(".consent").innerText());
    const wanted = Object.keys(ENGLISH).filter((key) => /^(policy\.|consent\.(titleFirst|intro|agree)$)/.test(key));
    const missing = wanted.filter((key) => !page.includes(plain(ENGLISH[key])));
    check("...with every word of them", wanted.length > 25 && !missing.length, missing.join(", "));
    await pressAgree(terms);
    const failed = await terms.waitForSelector(".map-failed button", { timeout: 15000 }).then(() => true, () => false);
    check("...and without it, the map's screen says it couldn't load", failed && !/[a-z]+\.[a-z]+[A-Z.]/.test(await terms.locator(".map-failed").innerText()));
    broken = false;
    if (failed) await terms.click(".map-failed button");
    check('...until "Try again"', await terms.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 15000 }).then(() => true, () => false));
  }
  await alone.close();

  // One long word that can't break makes every line of its list wider. Each
  // language that is switched on has its own long words.
  const registry = readFileSync(new URL("../lib/i18n/languages.ts", import.meta.url), "utf8");
  const switchedOn = [...registry.matchAll(/^ {2}(\w+): \{.*enabled: true/gm)].map((match) => match[1]);
  check("The languages to measure the terms in are found", switchedOn.includes("en"), switchedOn.join());
  for (const code of switchedOn) {
    for (const size of ["320x568", "390x844"]) {
      const large = await newContext({ size });
      await large.addInitScript((code) => localStorage.setItem("icepik.language", code), code);
      const text = await openPage(large);
      const first = languageMessages(code)["policy.terms.sightings"];
      const shown = await text
        .waitForFunction((first) => document.querySelector(".consent-text")?.textContent.includes(first), first, { timeout: 15000 })
        .then(() => true, () => false);
      const tooWide = [];
      for (const percent of [100, 150, 200]) {
        await text.evaluate((percent) => { document.documentElement.style.fontSize = `${percent}%`; }, percent);
        await text.waitForTimeout(300);
        const over = await text.locator(".consent-text").evaluate((box) => box.scrollWidth - box.clientWidth);
        if (over > 1) tooWide.push(`${over} px at ${percent} percent`);
      }
      check(`${code} ${size}: the terms fit their box, with large text too`, shown && !tooWide.length, shown ? tooWide.join(", ") : "not shown in this language");
      await large.close();
    }
  }

  // The server draws the terms: they are there before any of the app's code.
  const { agreedTo, policyKey } = await (async () => {
    const context = await returning();
    const probe = await openPage(context);
    const stored = await probe.evaluate(() => Object.entries(localStorage).find(([key]) => /policy/.test(key)));
    await context.close();
    return { policyKey: stored[0], agreedTo: stored[1] };
  })();
  const EARLIER = { [policyKey]: "2020-01-01" };

  for (const colorScheme of ["light", "dark"]) {
    const { context, page, last, logos } = await visit({ code: "none", colorScheme });
    const lettering = colorScheme === "light" ? "dark" : "light";
    check(`The terms are there before any of the app's code (${colorScheme})`, last.terms && last.title === ENGLISH["consent.titleFirst"] && (await page.locator(".consent-text li").count()) > 20, JSON.stringify(last));
    check("...with one logo, in this mode's lettering", logos.length === 1 && logos[0] === lettering && (await page.locator(".consent-logo img:visible").count()) === 1, logos.join(", "));
    check('...and "I agree" says that it can\'t be pressed yet', (await page.getAttribute(".consent-agree", "aria-disabled")) === "true");
    await context.close();
  }
  for (const code of ["none", "comes"]) {
    const when = code === "none" ? "before the code" : "with the code";
    const agreed = await visit({ code, stored: { [policyKey]: agreedTo } });
    check(`Someone who agreed never sees the terms (${when})`, agreed.frames.length && agreed.frames.every((frame) => !frame.terms), JSON.stringify(agreed.frames));
    if (code === "comes") {
      // Everything is cleared, here from another tab.
      const other = await agreed.context.newPage();
      await other.goto(`${url}/icon.png`);
      await other.evaluate(() => localStorage.clear());
      const back = await agreed.page.waitForFunction(() => document.querySelector(".consent-text")?.checkVisibility(), null, { timeout: 5000 }).then(() => true, () => false);
      check("...until this device is cleared: then they are there again", back);
    }
    await agreed.context.close();
    const again = await visit({ code, stored: { ...EARLIER, "icepik.background-motion": "off" } });
    const shown = again.frames.filter((frame) => frame.title);
    check(`Someone who agreed to an earlier version reads that they changed, from the first frame (${when})`, shown.length && shown.every((frame) => frame.title === ENGLISH["consent.titleUpdated"]), JSON.stringify(shown));
    check("...and the background they turned off doesn't move, and has no pause button", shown.length && shown.every((frame) => !frame.moves && !frame.pause), JSON.stringify(shown));
    await again.context.close();
    const first = await visit({ code, blocked: true });
    check(`With the browser's storage blocked, the terms show (${when})`, first.last.terms && first.last.title === ENGLISH["consent.titleFirst"], JSON.stringify(first.last));
    if (code === "comes") {
      await pressAgree(first.page);
      check('...and "I agree" says that site data is blocked', (await first.page.locator(".consent .form-error").innerText()).length > 20);
    }
    await first.context.close();
  }
}

if (wants("first")) {
  const page = await firstVisit();
  await waitSetupShown(page);
  check("The setup opens by itself after the terms", await setupOpen(page));
  check("It starts at Step 1 of 6: Language", (await progress(page)) === "Step 1 of 6: Language");
  const focus = await page.evaluate(() => {
    const dialog = document.activeElement?.closest('[role="dialog"]');
    return dialog ? document.getElementById(dialog.getAttribute("aria-labelledby"))?.textContent : null;
  });
  check("Focus is in the dialog, named Set up ICEPik", focus === "Set up ICEPik", String(focus));
  check("The map and its buttons are out of reach behind it", await page.evaluate(() => document.querySelector("main").inert && document.querySelector(".rail").inert));
  await page.waitForTimeout(2500);
  check("Nothing asks for location while the setup is open", (await geoCalls(page)) === 0);
  check("The map's location line isn't shown over the setup", !(await notice(page)).includes("asks for your location"));
  await shot(page, "setup-language");

  // Close (X): remembered, and the map asks for location as a first visit does.
  await page.click(`${SETUP} .modal-head .icon-button`);
  await page.waitForSelector(SETUP, { state: "detached" });
  check("Close ends the setup and remembers it", (await stored(page, "icepik.setup")) === "done");
  check("Focus goes to the start of the map", await activeIs(page, "#main"));
  await page.waitForFunction(() => window.__geoCalls > 0, null, { timeout: 10000 }).catch(() => {});
  check("Closed without an answer, the map asks for location as before", (await geoCalls(page)) > 0);
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMap(page);
  await page.waitForTimeout(1000);
  check("It doesn't open again on this device", !(await page.locator(SETUP).count()));
  await page.context().close();

  // Back on a very slow phone, the terms agreed to and the setup not finished:
  // it opens while React is still taking over what the server sent. A title in
  // the page's metadata comes last there and would be written over the
  // setup's (app/page.tsx).
  const served = (await (await fetch(url)).text()).match(/<title[^<]*<\/title>/g)?.join("");
  check("The page comes with one title, its own", served === "<title>ICEPik</title>", served);
  const before = await firstVisit({ size: "390x844" });
  await waitSetupShown(before);
  const state = await before.context().storageState();
  await before.context().close();
  let slow;
  const titles = [];
  for (let i = 0; i < 2; i++) {
    await slow?.context().close();
    slow = await openPage(await newContext({ size: "390x844", state }), 12);
    await waitSetupShown(slow, 60000);
    await slow.waitForTimeout(2000);
    titles.push(await slow.title());
  }
  check("On a slow phone the tab's title still names the setup a while after it opened", titles.join() === "Set up · ICEPik,Set up · ICEPik", titles.join());
  await slow.click(`${SETUP} .modal-head .icon-button`);
  await slow.waitForSelector(SETUP, { state: "detached" });
  await slow.waitForTimeout(500);
  check("...and is the page's own again once the setup is closed", (await slow.title()) === "ICEPik", await slow.title());
  await slow.context().close();
}

// Light or dark: the setup's second step, Settings, the device's own setting,
// the browser bar's colour and the map, drawn both ways.
if (wants("theme")) {
  const shown = (page) => page.evaluate(() => document.documentElement.dataset.theme);
  const bar = (page) => page.evaluate(() => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content));
  const surface = (page) =>
    page.evaluate(() => {
      const probe = document.createElement("i");
      probe.style.color = "var(--surface)";
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      const hex = (c) => `#${c.match(/[\d.]+/g).slice(0, 3).map((v) => Math.round(+v).toString(16).padStart(2, "0")).join("")}`;
      return { surface: hex(color), page: hex(getComputedStyle(document.body).backgroundColor) };
    });
  const pick = (page, value) => page.click(`[data-theme-option="${value}"]`);
  const picked = (page) => page.evaluate(() => document.querySelector(".theme-option input:checked")?.value);
  const watchFirstPaint = (context) =>
    context.addInitScript(() => {
      window.__modes = [];
      const note = () => window.__modes.push(document.documentElement?.dataset.theme ?? "none");
      requestAnimationFrame(function frame() {
        note();
        if (window.__modes.length < 30) requestAnimationFrame(frame);
      });
    });

  const context = await newContext();
  await watchFirstPaint(context);
  let page = await openPage(context);
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await agree(page);
  await waitSetupShown(page);
  await toStep(page, "Light or dark");
  check("Same as this device is picked at the start", (await picked(page)) === "device" && (await shown(page)) === "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark", null, { timeout: 3000 }).catch(() => {});
  check("Unpicked, the app follows the device while it is open", (await shown(page)) === "dark");
  await pick(page, "light");
  check("Light changes the app at once, behind the setup", (await shown(page)) === "light" && (await setupOpen(page)));
  check("The choice is kept on this device", (await stored(page, "icepik.theme")) === "light");
  let colors = await surface(page);
  let bars = await bar(page);
  check("One browser bar colour, the page's own", bars.length === 1 && bars[0] === colors.surface && colors.page === colors.surface, JSON.stringify({ bars, colors }));
  await shot(page, "setup-theme-light");
  await toStep(page, "Alerts");
  await toSummary(page);
  check("The last step lists the choice", (await page.locator(".setup-summary div").nth(1).textContent()) === "Light or darkLight");
  await page.click(NEXT);
  await page.waitForSelector(SETUP, { state: "detached" });

  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMap(page);
  const modes = await (await page.waitForFunction(() => window.__modes.length > 3 && window.__modes)).jsonValue();
  check("A saved choice is there from the first frame (the device is dark)", modes.every((mode) => mode === "light"), JSON.stringify([...new Set(modes)]));
  colors = await surface(page);
  bars = await bar(page);
  check("Still one browser bar colour once the page has loaded", bars.length === 1 && bars[0] === colors.surface, JSON.stringify({ bars, colors }));
  await page.emulateMedia({ colorScheme: "light" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(200);
  check("A picked mode stays when the device changes", (await shown(page)) === "light");

  await page.click(".rail-settings");
  await page.click('#profile-menu [data-tab="general"]');
  await opened(page, ".modal .theme-choice");
  check("Settings shows the same choice", (await picked(page)) === "light");
  await pick(page, "dark");
  bars = await bar(page);
  colors = await surface(page);
  check("Settings changes it, and the browser bar with it", (await shown(page)) === "dark" && bars.length === 1 && bars[0] === colors.surface, JSON.stringify({ bars, colors }));
  await page.locator(".theme-option input").last().focus();
  await page.keyboard.press("ArrowUp");
  check("The arrow keys move the choice", (await shown(page)) === "light" && (await picked(page)) === "light");
  await pick(page, "device");
  check("Same as this device forgets the choice", (await stored(page, "icepik.theme")) === null && (await shown(page)) === "dark");
  await pick(page, "light");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".modal .settings", { state: "detached" });
  await page.click(".rail-settings");
  await page.click('#profile-menu [data-tab="privacy"]');
  await opened(page);
  await page.click('[data-opens="clear"]');
  await holdToTheEnd(page);
  await page.click(".modal .form .danger-button");
  await page.waitForSelector(".consent-text", { timeout: 60000 });
  check("Clear this device removes the choice", (await stored(page, "icepik.theme")) === null && (await shown(page)) === "dark");
  await context.close();

  // The map, drawn as pictures (no WebGL2) and from vectors. Every request is
  // answered here: nothing reaches CARTO.
  const raster = await newContext();
  await raster.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl2" ? null : real.call(this, type, ...rest);
    };
  });
  const asked = [];
  let hold = null;
  await raster.route("**/*cartocdn.com/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    asked.push(pathname);
    if (hold && pathname.includes("light_all")) await hold;
    return route.fulfill({ contentType: "image/png", body: PIXEL }).catch(() => {});
  });
  page = await openPage(raster);
  await page.emulateMedia({ colorScheme: "dark" });
  await agree(page);
  await waitSetupShown(page);
  await toStep(page, "Light or dark");
  await page.waitForFunction(() => document.querySelectorAll(".leaflet-tile-loaded").length > 3, null, { timeout: 15000 });
  check("The map's pictures are the dark ones in dark mode", asked.some((p) => p.includes("dark_nolabels")) && !asked.some((p) => p.includes("light_all")));
  let release;
  hold = new Promise((done) => (release = done));
  await pick(page, "light");
  await page.waitForTimeout(600);
  const during = await page.evaluate(() => [...document.querySelectorAll(".leaflet-tile-pane img")].filter((i) => i.src.includes("dark_nolabels") && i.classList.contains("leaflet-tile-loaded")).length);
  check("They stay until the light ones have loaded, so the map never shows empty", during > 3 && asked.some((p) => p.includes("light_all")), String(during));
  release();
  await page.waitForFunction(() => ![...document.querySelectorAll(".leaflet-container img")].some((i) => i.src.includes("dark_")), null, { timeout: 10000 }).catch(() => {});
  check("Then only the light pictures are left", await page.evaluate(() => {
    const tiles = [...document.querySelectorAll(".leaflet-container .leaflet-tile")].map((i) => i.src);
    return tiles.length > 3 && tiles.every((src) => src.includes("light_all"));
  }));
  await raster.close();

  const vector = await newContext();
  const styles = [];
  await vector.route("**/*cartocdn.com/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (!pathname.endsWith("style.json")) return route.abort();
    const dark = pathname.includes("dark-matter");
    styles.push(dark ? "dark" : "light");
    return route.fulfill({
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": dark ? "#0e0e0e" : "#fafaf8" } }] }),
    });
  });
  page = await openPage(vector);
  await page.emulateMedia({ colorScheme: "dark" });
  await agree(page);
  await waitSetupShown(page);
  await toStep(page, "Light or dark");
  await page.waitForSelector(".leaflet-gl-layer canvas", { timeout: 15000 }).catch(() => {});
  if (await page.locator(".leaflet-gl-layer canvas").count()) {
    await page.waitForTimeout(500);
    await pick(page, "light");
    await page.waitForTimeout(800);
    check("The vector map follows the choice, on the same canvas", styles.join(" ") === "dark light" && (await page.locator(".leaflet-gl-layer canvas").count()) === 1, styles.join(" "));
  } else check("The vector map follows the choice, on the same canvas", false, "no WebGL2 in this browser");
  await vector.close();

  {
    // A translation tool changes the terms before React starts, and React
    // builds the page anew.
    const context = await newContext();
    let start;
    const started = new Promise((done) => (start = done));
    await context.route(/\/_next\/static\/.*\.js/, async (route) => {
      await started;
      await route.continue();
    });
    const page = await context.newPage();
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(url, { waitUntil: "commit" });
    await page.waitForSelector("#consent-title");
    await page.evaluate(() => (document.querySelector("#consent-title").innerHTML = "<font>Changed</font>"));
    start();
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-start"), null, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(500);
    const anew = await page.evaluate(() => !document.querySelector("#consent-title font"));
    const bars = await bar(page);
    check("The browser bar keeps the page's colour when a tool changes the terms early", anew && bars.length === 1 && bars[0] === (await surface(page)).surface, JSON.stringify({ anew, bars }));
    await context.close();
  }
}

if (wants("account")) {
  const page = await firstVisit({ size: "390x844" });
  await waitSetupShown(page);
  await toStep(page, "Account");
  const labels = await page.locator(".setup-choice .choice-label").allTextContents();
  check("Three account choices: anonymous, log in, create", labels.join(" | ") === "Stay anonymous | Log in to an existing account | Create an account", labels.join(" | "));
  const risks = {};
  for (const label of labels) {
    await choice(page, label);
    await next(page);
    risks[label] = {
      title: await heading(page),
      focused: await activeIs(page, "[data-setup-heading]"),
      place: await progress(page),
      items: await page.locator(".setup .setup-risks li").count(),
      // The warnings are in the section that heading names.
      named: (await page.locator('.setup section[aria-labelledby="setup-step-title"] .setup-risks').count()) === 1,
      next: await page.textContent(NEXT),
    };
    if (label === "Create an account") await shot(page, "setup-create-warnings");
    await page.click(`${SETUP} [data-setup-back]`);
    await page.waitForSelector(`${SETUP} .setup-choices`);
  }
  check("Each choice has its own warnings on the next page, named and focused for screen readers", labels.every((l) => risks[l].title.includes(l) && risks[l].items >= 2 && risks[l].named && risks[l].focused));
  check("That page says where it is", labels.every((l) => risks[l].place === "Step 3 of 6: Account, part 2 of 2"), risks[labels[0]].place);
  check("Back keeps the choice", (await page.locator(".setup-choice:has(input:checked) .choice-label").textContent()) === labels.at(-1));

  await choice(page, "Log in to an existing account");
  check("Log in's button says where it goes", risks["Log in to an existing account"].next === "Continue to Log in");
  await next(page);
  await page.click(NEXT);
  await page.waitForSelector(`${SETUP} .account-form`);
  check("Log in opens Settings' Log in form inside the setup", (await page.locator(`${SETUP} .account-form input[autocomplete="username"]`).count()) === 1);
  await page.click(`${SETUP} .account-form .secondary-button:text-is("Back")`);
  await page.waitForSelector(`${SETUP} .setup-risks`);
  check("Its Back returns to the page it came from", (await setupPage(page)) === "account-risks" && (await heading(page)).includes("Log in to an existing account"));
  await page.goBack();
  await page.waitForSelector(`${SETUP} .setup-choices`);
  check("The browser's Back goes one page back, not out of the setup", (await heading(page)) === "How do you want to use ICEPik?");

  await choice(page, "Create an account");
  await next(page);
  await page.click(NEXT);
  await page.waitForSelector(`${SETUP} .account-form`);
  check("Create an account opens Save account inside the setup", (await page.locator(`${SETUP} .account-form input[autocomplete="new-password"]`).count()) >= 1);
  await shot(page, "setup-save-account");
  await page.click(`${SETUP} .account-form .secondary-button:text-is("Back")`);
  await page.waitForSelector(`${SETUP} .setup-risks`);
  await page.click(`${SETUP} [data-setup-back]`);
  await page.waitForSelector(`${SETUP} .setup-choices`);
  await choice(page, "Stay anonymous");
  await next(page);
  await next(page);
  check("Stay anonymous goes on to Location", (await progress(page)) === "Step 4 of 6: Location");
  check("Each new step's heading takes focus", await activeIs(page, "[data-setup-heading]"));
  await page.context().close();

  // With room, one page: the choices, and the picked one's warnings under them.
  const wide = await firstVisit({ size: "1280x800" });
  await waitSetupShown(wide);
  await setupTo(wide, "account-choose");
  const under = [];
  for (const label of labels) {
    await choice(wide, label);
    under.push({ title: await wide.textContent(`${SETUP} .setup-risk-title`), text: await wide.textContent(`${SETUP} .setup-risks`), next: await wide.textContent(NEXT) });
  }
  check("Desktop: each choice's warnings are on the same page, and change with it", labels.every((l, i) => under[i].title.includes(l)) && new Set(under.map((u) => u.text)).size === 3, under.map((u) => u.title).join(" | "));
  check("Desktop: Next says where Log in goes", under[1].next === "Continue to Log in", under[1].next);
  await shot(wide, "setup-account-desktop");
  await wide.context().close();
}

if (wants("location")) {
  const page = await firstVisit();
  await waitSetupShown(page);
  await toStep(page, "Location");
  check("Unanswered, the step's button is Not now", (await page.textContent(NEXT)) === "Not now");
  await shot(page, "setup-location");
  const text = await page.textContent(`${SETUP} .warning-list`);
  check("Location warns about screens, what is sent, CARTO and the phone's service", ["screen", "stays on this device", "CARTO", "location service"].every((t) => text.includes(t)));
  check("Looking at it asks nothing", (await geoCalls(page)) === 0 && (await stored(page, "icepik.location")) === null);
  await next(page);
  check("Not now is remembered as declined", (await stored(page, "icepik.location")) === "declined");
  check("Not now didn't ask the browser", (await geoCalls(page)) === 0);
  await page.click(`${SETUP} .modal-head .icon-button`);
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMap(page);
  await page.waitForTimeout(2500);
  check("After Not now, the map doesn't ask by itself", (await geoCalls(page)) === 0 && !(await notice(page)).includes("asks for your location"));
  await page.context().close();
}

if (wants("preview")) {
  const page = await firstVisit({ position: PHILADELPHIA });
  await waitSetupShown(page);
  await toStep(page, "Location");
  await page.click("[data-setup-location]");
  await waitSetupAway(page);
  check("Show where I am: the setup steps aside", !(await setupOpen(page)));
  await page.waitForSelector(".my-location-label", { timeout: 15000 });
  check("The dot pops out", await page.evaluate(() => document.querySelector(".my-location")?.classList.contains("my-location-pop")));
  check("The dot's label says This is your location", (await page.textContent(".my-location-label")) === "This is your location");
  check("The label is near the dot", await page.evaluate(() => {
    const dot = document.querySelector(".my-location").getBoundingClientRect();
    const label = document.querySelector(".my-location-label").getBoundingClientRect();
    return label.bottom <= dot.top + 2 && label.bottom > dot.top - 30 && Math.abs((label.left + label.right) / 2 - (dot.left + dot.right) / 2) < 4;
  }));
  check("The map centers on the person", await page.evaluate(() => {
    const dot = document.querySelector(".my-location").getBoundingClientRect();
    return dot.left > 0 && dot.right < innerWidth && dot.top > 0 && dot.bottom < innerHeight;
  }));
  const banner = await page.textContent(".pick-banner [role=status]");
  check("The banner says it in words, and that the location stays on this device", banner.includes("blue dot") && banner.includes("stays on this device"));
  await shot(page, "setup-preview");
  await page.mouse.move(2, 2);
  const started = Date.now();
  await waitSetupShown(page);
  const took = Date.now() - started;
  check("The setup comes back by itself", took > 3000 && took < 12000, `${took} ms`);
  check("Focus returns to Show where I am", await activeIs(page, "[data-setup-location]"));
  check("The label goes with the banner", !(await page.locator(".my-location-label").count()));
  check("The step says location is on", (await setupStatus(page)).startsWith("Location is on"));
  check("The answer is remembered as allowed", (await stored(page, "icepik.location")) === "granted");

  // Back to setup, at once.
  await page.click("[data-setup-location]");
  await page.waitForSelector(".pick-banner .primary-button");
  await page.click(".pick-banner .primary-button");
  await waitSetupShown(page, 3000);
  check("Back to setup returns at once", await activeIs(page, "[data-setup-location]"));

  // Escape, from the keyboard: the banner holds while it has keyboard focus.
  await page.keyboard.press("Enter");
  await page.waitForSelector(".pick-banner .primary-button");
  await page.waitForSelector(".my-location-label");
  check("From the keyboard, focus goes to Back to setup", await activeIs(page, ".pick-banner .primary-button"));
  await page.waitForTimeout(7500);
  check("While the keyboard is in the banner, the setup waits", !(await setupOpen(page)));
  await page.keyboard.press("Escape");
  await waitSetupShown(page, 3000);
  check("Escape returns to the setup, not out of it", (await progress(page)) === "Step 4 of 6: Location");

  // The pointer on the banner holds it too.
  await page.click("[data-setup-location]");
  await page.waitForSelector(".my-location-label");
  await page.hover(".pick-banner");
  await page.waitForTimeout(7500);
  check("While the pointer is on the banner, the setup waits", !(await setupOpen(page)));
  await page.mouse.move(2, 2);
  await waitSetupShown(page);
  await page.context().close();
}

if (wants("motion")) {
  const page = await firstVisit({ position: PHILADELPHIA, reducedMotion: "reduce" });
  await waitSetupShown(page);
  await toStep(page, "Location");
  await page.click("[data-setup-location]");
  await page.waitForSelector(".my-location-label", { timeout: 15000 });
  // A calm fade is fine (only the opacity changes); anything that moves,
  // grows or turns isn't.
  const moving = await page.evaluate(() =>
    [document.querySelector(".my-location"), document.querySelector(".my-location-label")].some((el) =>
      el.getAnimations().some((animation) =>
        animation.effect.getKeyframes().some((frame) =>
          Object.keys(frame).some((key) => !["offset", "computedOffset", "easing", "composite", "opacity"].includes(key)),
        ),
      ),
    ),
  );
  check("With reduced motion, the dot and label just appear or fade in", !moving);
  await page.context().close();
}

if (wants("outside")) {
  const page = await firstVisit({ position: LONDON });
  await waitSetupShown(page);
  await toStep(page, "Location");
  await page.click("[data-setup-location]");
  await page.waitForFunction(() => document.querySelector(".setup-status")?.textContent.includes("outside"), null, { timeout: 15000 });
  check("Outside the covered places, the setup stays and says why", await setupOpen(page));
  check("…and the map doesn't move there", !(await page.locator(".my-location-label").count()));
  await page.context().close();
}

if (wants("places")) {
  const page = await firstVisit();
  await waitSetupShown(page);
  await toStep(page, "Places");
  check("Places says your places stay on this device", (await page.textContent(".setup-note h4")) === "Your places stay on this device");
  await setupTo(page, "places-list");
  await page.click('[data-setup-pick="home"]');
  await waitSetupAway(page);
  await opened(page, ".pick-banner");
  check("Set on map: the setup steps aside for the map", await page.locator(".pick-banner").isVisible());
  const point = await mapPoint(page);
  await page.mouse.click(point.x, point.y);
  await waitSetupShown(page);
  check("Home is saved on this device", Boolean(JSON.parse((await stored(page, "icepik.places")) ?? "{}").home));
  check("The setup comes back with focus on Home's button", await activeIs(page, '[data-setup-pick="home"]'));
  check("Home's row says it's saved", (await page.locator(".place-row").filter({ hasText: either("Home") }).locator(".row-meta").textContent()) === "Saved on this device");

  // Another place, named.
  await page.click('[data-setup-pick="custom"]');
  await waitSetupAway(page);
  await opened(page, ".pick-banner");
  const other = await mapPoint(page);
  await page.mouse.click(other.x, other.y);
  await opened(page, ".place-form input");
  await page.fill(".place-form input", "Clinic");
  await page.click(".place-form .primary-button");
  await waitSetupShown(page);
  check("A named place is saved and listed in the setup", (await page.locator(".place-row:has-text('Clinic')").count()) === 1);
  check("Focus returns to Add another place", await activeIs(page, '[data-setup-pick="custom"]'));

  // Cancel while choosing: back to the setup, nothing saved.
  await page.click('[data-setup-pick="work"]');
  await waitSetupAway(page);
  await opened(page, ".pick-banner");
  await page.keyboard.press("Escape");
  await waitSetupShown(page);
  check("Escape while choosing returns to the setup, with nothing saved", !JSON.parse((await stored(page, "icepik.places")) ?? "{}").work);
  await shot(page, "setup-places");
  await page.context().close();

  // Searched for only once the map waits for the spot.
  const FOUND = [
    { display_name: "12 Elm Street, Philadelphia, Pennsylvania", lat: "39.9512", lon: "-75.1634", category: "building", type: "house", place_rank: 30 },
    { display_name: "Corner Clinic, Oak Street, Philadelphia, Pennsylvania", lat: "39.9571", lon: "-75.1702", category: "amenity", type: "clinic", place_rank: 30 },
    { display_name: "Philadelphia, Pennsylvania", lat: "39.9527", lon: "-75.1635", category: "boundary", type: "administrative", place_rank: 12 },
  ];
  const [HOUSE, CLINIC, CITY] = [0, 1, 2];
  for (const size of ["390x844", "1280x800"]) {
    const map = await firstVisit({ size });
    await map.route("**/api/search**", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(FOUND) }));
    await waitSetupShown(map);
    await toStep(map, "Places");
    await setupTo(map, "places-list");
    const choose = async (place) => {
      await map.click(`[data-setup-pick="${place}"]`);
      await waitSetupAway(map);
      await opened(map, ".pick-banner");
    };
    const searchFor = async (n) => {
      await map.fill(".search input", "elm street");
      await map.press(".search input", "Enter");
      await map.locator(".search-results button").nth(n).click();
      // A form that opens ignores presses for half a second (lib/opened.mjs).
      await map.waitForTimeout(600);
    };
    const banner = () => map.locator(".pick-banner #pick-help").textContent({ timeout: 1000 }).catch(() => "");
    const save = map.locator(".pick-banner .primary-button");
    const kept = async (key) => JSON.parse((await stored(map, key)) ?? "null");
    const at = (spot, n) => Boolean(spot) && Math.abs(spot.lat - FOUND[n].lat) < 1e-4 && Math.abs(spot.lng - FOUND[n].lon) < 1e-4;

    await choose("home");
    await searchFor(HOUSE);
    check(`${size}: a place searched for while the map waits for Home is where Home goes`, (await banner()).startsWith("Home goes at 12 Elm Street") && (await save.count()) === 1, await banner());
    check("...and it isn't saved yet", !(await kept("icepik.places"))?.home);
    await shot(map, `setup-places-searched-${size}`);
    if (await save.count()) await save.click();
    else await map.click(".pick-banner .secondary-button");
    await waitSetupShown(map);
    check("...until Save home", at((await kept("icepik.places"))?.home, HOUSE));

    await choose("work");
    check("The next place starts empty, not at the last one's address", (await banner()).startsWith("Tap your workplace") && (await map.inputValue(".search input")) === "", await banner());
    // Within the 20 seconds that "Home saved on this device." stays.
    await map.fill(".search input", "elm street");
    await map.press(".search input", "Enter");
    await map.waitForSelector(".search-results");
    const covered = () =>
      map.evaluate(() =>
        [...document.querySelectorAll(".search-results button")].filter((button) => {
          const { left, top, width, height } = button.getBoundingClientRect();
          return !button.contains(document.elementFromPoint(left + width / 2, top + height / 2));
        }).length,
      );
    check("A message on screen doesn't cover the results", (await notice(map)).includes("Home saved") && (await covered()) === 0, `${await covered()} covered, ${await notice(map)}`);
    await searchFor(HOUSE);
    await searchFor(CLINIC);
    check("Another search moves it", (await banner()).startsWith("Work goes at Corner Clinic"), await banner());
    await searchFor(CITY);
    check("A whole city is too vague: tap it instead", (await banner()).startsWith("Tap your workplace") && !(await save.count()) && (await notice(map)).includes("large area"), await banner());
    await searchFor(CLINIC);
    check("...and the message goes once a real address is chosen", !(await notice(map)).includes("large area"), await notice(map));
    const spot = await mapPoint(map);
    await map.mouse.click(spot.x, spot.y);
    check("A tap after a search only moves it", (await save.count()) === 1 && !(await kept("icepik.places"))?.work);
    await searchFor(CLINIC);
    await map.locator(".leaflet-container").focus();
    await map.keyboard.press("Escape");
    await waitSetupShown(map);
    check("Escape after a search saves nothing", !(await kept("icepik.places"))?.work);

    await choose("custom").catch(() => {});
    if (await map.locator(".place-form").count()) await map.click(".place-form .secondary-button");
    await waitSetupShown(map);
    await map.evaluate(() => document.querySelector(".search-clear")?.click());
    await choose("custom");
    await searchFor(HOUSE);
    const name = map.locator(".place-form input");
    const named = () => name.inputValue({ timeout: 1000 }).catch(() => null);
    check("Another place: a search opens the form that names it", (await named()) === "12 Elm Street", String(await named()));
    await searchFor(CLINIC);
    check("...and another search brings its own name", (await named()) === "Corner Clinic", String(await named()));
    if (await name.count()) {
      await name.fill("Doctor");
      await searchFor(HOUSE);
      check("...but not over one the person typed", (await named()) === "Doctor", String(await named()));
      await map.click(".place-form .primary-button");
      await waitSetupShown(map);
      const [doctor] = (await kept("icepik.custom-places")) ?? [];
      check("...and Save keeps the last place searched for", doctor?.name === "Doctor" && at(doctor, HOUSE));
    // Removed, then set again: the line about removing it goes.
    const line = () => map.locator(`${SETUP} .setup [role=status]`).allTextContents().then((all) => all.join(""));
    await map.getByRole("button", { name: either("Remove Home", true) }).click();
    const removed = (await line()).startsWith("Home removed");
    // Another tab changes the language: the place's name in the line follows.
    const SPANISH = languageMessages("es");
    const beside = await map.context().newPage();
    await beside.goto(`${url}/sw.js`);
    const changeTo = (code) => beside.evaluate((value) => localStorage.setItem("icepik.language", value), code);
    const choice = await map.evaluate(() => localStorage.getItem("icepik.language"));
    await changeTo("es");
    await map.waitForFunction(() => document.documentElement.lang.startsWith("es"));
    const inSpanish = SPANISH["settings.placeRemoved"].replace("{place}", SPANISH["place.home"]);
    check("Removed, then another language: the line is all in the new one", (await line()) === inSpanish, await line());
    await beside.evaluate((value) => (value === null ? localStorage.removeItem("icepik.language") : localStorage.setItem("icepik.language", value)), choice);
    await map.waitForFunction(() => document.documentElement.lang.startsWith("en"));
    await beside.close();
    await map.click('[data-setup-pick="home"]');
    await map.waitForSelector(".pick-banner");
    await map.waitForTimeout(600);
    const again = await mapPoint(map);
    await map.mouse.click(again.x, again.y);
    await setupIsThere(map);
    check("Removed and set again: nothing says it's removed", removed && (await line()) === "", await line());
    }
    await map.context().close();
  }
}

// The names of the areas a screen reader finds inside, "" for one without a
// name, and whether one is empty or a name comes twice.
function areas(page, inside) {
  return page.evaluate((selector) => {
    const box = document.querySelector(selector);
    const all = [...box.querySelectorAll("section"), ...(box.matches("section") ? [box] : [])].filter((el) => el.checkVisibility());
    const names = all.map((el) => el.getAttribute("aria-label") ?? document.getElementById(el.getAttribute("aria-labelledby"))?.textContent.trim() ?? "");
    const named = names.filter(Boolean);
    return { names, wrong: new Set(named).size < named.length || all.some((el) => !el.textContent.trim()) };
  }, inside);
}

if (wants("alerts")) {
  // The distance is a page of its own on phones, and beside the places on desktop.
  for (const [size, behind] of [["390x844", "alerts-distance"], ["1280x800", "alerts-places"]]) {
    const context = await newContext({ size, notifications: true });
    await context.addInitScript(() => {
      localStorage.setItem("icepik.places", JSON.stringify({ home: { lat: 39.95, lng: -75.16 } }));
    });
    const page = await openPage(context);
    await agree(page);
    await waitSetupShown(page);
    await toStep(page, "Alerts");
    check("The Alerts step starts with what alerts do and the places, and Not now beside Next", (await setupPage(page)) === "alerts-ask" && (await page.textContent("[data-setup-skip]")) === "Not now");
    await shot(page, "setup-alerts");
    const heard = { ask: await areas(page, ".setup") };
    await page.click(NEXT);
    await page.waitForFunction(() => [...document.querySelectorAll(".setup [role=status]")].some((el) => el.textContent.trim()));
    check("With no place on, Next stays and says what's needed", (await setupPage(page)) === "alerts-ask" && (await page.locator(".setup [role=status]").allTextContents()).includes("Switch on at least one place first."));
    await page.getByRole("switch", { name: either("Home", true) }).check();
    // Every warning, word for word and in order, before the button.
    const warned = [];
    await setupTo(page, "alerts-distance");
    if (await page.getByRole("button", { name: either("Turn on alerts") }).count()) warned.push("TOO EARLY");
    heard.distance = await areas(page, ".setup");
    await setupTo(page, "alerts-warn");
    heard.warn = await areas(page, ".setup");
    warned.push(...(await page.locator(".setup .setup-warning p").allTextContents()));
    check("The warnings page starts by saying where the button is", (await page.textContent(`${SETUP} [data-setup-heading] + p`)) === "Read this first. “Turn on alerts” is at the end.");
    check("The button comes after every warning", await page.evaluate(() => {
      const button = document.querySelector(".setup .button-row .primary-button");
      return [...document.querySelectorAll(".setup .setup-warning")].every((box) => box.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
    }));
    const warnings = [1, 2, 3, 4, 5, 6].map((n) => ENGLISH[`alerts.warning${n}`]);
    check("The Alerts step gives all six warnings before alerts can be turned on", warned.join("\n") === warnings.join("\n"), `${warned.length} paragraphs`);
    check("No test alert before alerts are on", !(await page.locator("#alerts-test-title").count()));
    await shot(page, "setup-alerts-turn-on");
    await page.getByLabel(/understand/i).check();
    await page.getByRole("button", { name: either("Turn on alerts") }).click();
    await page.waitForSelector("#alerts-test-title", { timeout: 30000 });
    check("Turned on, the page says so and its heading takes focus", (await heading(page)) === "Alerts are on" && (await activeIs(page, "[data-setup-heading]")));
    heard.on = await areas(page, ".setup");
    const twice = Object.entries(heard).filter(([, found]) => found.wrong);
    check(`${size}: on no page of the Alerts step does a screen reader find an empty area or a name twice`, !twice.length, JSON.stringify(twice));
    const before = requestUrls.length;
    await page.getByRole("button", { name: either("Send a test alert") }).click();
    await page.waitForFunction(() => /Test alert sent/.test(document.querySelector(`.modal [role=status][aria-live]`)?.textContent ?? ""), null, { timeout: 10000 });
    check("After a test alert, focus is still on its button", await page.evaluate(() => document.activeElement?.closest("section")?.getAttribute("aria-labelledby") === "alerts-test-title"));
    const shown = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      return (await reg.getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, badge: n.badge }));
    });
    check("The test alert shows on the phone", shown.some((n) => n.title === "ICEPik test alert" && n.tag === "icepik-test" && n.body.includes("No sighting")));
    check("...with the sign real alerts have in Android's status bar", shown.some((n) => n.badge.endsWith("/icons/badge-96.png")), JSON.stringify(shown.map((n) => n.badge)));
    // The notification's icon is the only thing it may load, as a real alert does.
    const sent = requestUrls.slice(before).filter((u) => u.startsWith(url) && !new URL(u).pathname.startsWith("/icons/"));
    check("The test alert sends ICEPik's server nothing (only its icon loads)", sent.length === 0, sent.map((u) => new URL(u).pathname).join(", "));
    await shot(page, "setup-alerts-test");
    const where = await progress(page);
    const [part, parts] = where.match(/\d+/g).slice(2).map(Number);
    await page.goBack();
    await page.waitForFunction(() => document.querySelector(".setup")?.dataset.page !== "alerts-on");
    check("Back from there passes over the pages that turned them on", (await setupPage(page)) === behind, await setupPage(page));
    check("...and is one part back, of as many", (await progress(page)) === `Step 6 of 6: Alerts, part ${part - 1} of ${parts}`, `${where} -> ${await progress(page)}`);
    await page.click(NEXT);
    await page.waitForFunction((was) => document.querySelector(".setup")?.dataset.page !== was, behind);
    check("...and Next returns to Alerts are on", (await setupPage(page)) === "alerts-on" && (await progress(page)) === where, `${await setupPage(page)}, ${await progress(page)}`);
    await toSummary(page);
    check("Done says alerts are on", (await page.locator(".setup-summary div").filter({ hasText: either("Alerts") }).locator("dd").textContent()) === "On");

    // The setup opened again, with alerts only for where ICEPik was last
    // opened: every place is switched off.
    await page.click(NEXT);
    await page.waitForSelector(SETUP, { state: "detached" });
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const settings = JSON.parse(localStorage.getItem("icepik.alerts"));
          localStorage.setItem("icepik.alerts", JSON.stringify({ ...settings, placeIds: [], lastLocation: true }));
          window.dispatchEvent(new StorageEvent("storage", { key: "icepik.alerts" }));
          const request = indexedDB.open("icepik-alerts");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const tx = request.result.transaction("copy", "readwrite");
            tx.objectStore("copy").put({ lat: 39.95, lng: -75.16 }, "last");
            tx.oncomplete = () => (request.result.close(), resolve());
          };
        }),
    );
    await page.click((await page.locator(".rail-settings").isVisible()) ? ".rail-settings" : ".panel-settings");
    await page.click('#profile-menu [data-tab="general"]');
    await opened(page, ".modal .settings");
    await page.locator(".settings button").filter({ hasText: either("Open setup", true) }).click();
    await waitSetupShown(page);
    await setupTo(page, "alerts-on");
    await page.click(NEXT);
    await page.waitForSelector('.setup[data-page="alerts-places"]');
    await page.click(NEXT);
    await page.waitForTimeout(500);
    check("With alerts only for where ICEPik was last opened, Next goes on from the places", (await setupPage(page)) === (size === "390x844" ? "alerts-distance" : "done"), await setupPage(page));
    // The same page for somebody who has deleted every saved place since.
    const savedPlaces = (values) =>
      page.evaluate((values) => {
        const old = {};
        for (const [key, value] of Object.entries(values)) {
          old[key] = localStorage.getItem(key);
          if (value === null) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
          window.dispatchEvent(new StorageEvent("storage", { key }));
        }
        return old;
      }, values);
    const had = await savedPlaces({ "icepik.places": null, "icepik.custom-places": null });
    while ((await setupPage(page)) !== "alerts-places") await page.click(`${SETUP} [data-setup-back]`);
    await page.waitForTimeout(300);
    const says = await page.locator(`${SETUP} .settings-section`).allTextContents();
    check("Without a saved place, the setup's page about places says so", says.some((text) => text.includes("You haven't saved any places yet.")), JSON.stringify(says));
    await savedPlaces(had);
    await page.waitForTimeout(300);

    while ((await setupPage(page)) !== "alerts-on") await page.click(`${SETUP} [data-setup-back]`);
    await page.getByRole("button", { name: either("Turn off alerts") }).click();
    await page.waitForSelector('.setup[data-page="alerts-ask"]');
    const saysOff = () => page.waitForFunction(() => [...document.querySelectorAll(".setup [role=status]")].some((el) => el.textContent.trim() === "Alerts are off."), null, { timeout: 1500 }).then(() => true, () => false);
    check("Turned off, the page that comes says so", await saysOff());

    // On again, and off again, all in the same visit.
    await setupTo(page, "alerts-warn");
    await page.getByLabel(/understand/i).check();
    await page.locator(".setup").getByText("Ready to turn on.").waitFor({ timeout: 10000 }).catch(() => undefined);
    await page.getByRole("button", { name: either("Turn on alerts") }).click();
    const onAgain = await page.waitForSelector("#alerts-test-title", { timeout: 5000 }).then(() => true, () => false);
    check("Alerts can be turned on again after turning them off, without leaving the setup", onAgain, (await page.locator(".setup [role=status]").allTextContents()).join(" "));
    if (onAgain) {
      await page.getByRole("button", { name: either("Turn off alerts") }).click();
      await page.waitForSelector("#alerts-test-title", { state: "detached" });
      check("...and that page says so too when they are off again", await saysOff());
    }
    await context.close();
  }

  // "Block", when the browser asks if ICEPik may show notifications.
  const context = await newContext({ size: "390x844", notifications: true, home: true });
  await context.exposeBinding("__block", async ({ page }) => {
    const devtools = await context.newCDPSession(page);
    const { targetInfo } = await devtools.send("Target.getTargetInfo");
    await devtools.send("Browser.setPermission", { permission: { name: "notifications" }, setting: "denied", origin: url, browserContextId: targetInfo.browserContextId });
  });
  await context.addInitScript(() => {
    PushManager.prototype.subscribe = async () => {
      await window.__block();
      throw new DOMException("Permission denied", "NotAllowedError");
    };
  });
  const page = await openPage(context);
  await agree(page);
  await waitSetupShown(page);
  await setupTo(page, "alerts-warn");
  const was = await progress(page);
  await page.getByLabel(/understand/i).check();
  await page.getByRole("button", { name: either("Turn on alerts") }).click();
  await page.locator(".setup").getByText("Notifications are blocked for ICEPik.").waitFor();
  await page.waitForTimeout(300);
  const focused = await page.evaluate(() => `${document.activeElement.tagName} ${document.activeElement.innerText.trim().slice(0, 60)}`);
  check("Notifications blocked: focus goes to what explains it", focused.startsWith("P Notifications are blocked for ICEPik."), focused);
  check("...the step still says where it is", (await progress(page)) === was, `${was} -> ${await progress(page)}`);
  check("...and the sentence about the button goes with the button", !(await page.locator(".setup").getByText("is at the end").count()));
  await context.close();
}

// Each page whole on a small phone, a common one, both ways a tablet is held
// and a small laptop: with a saved place, through every page. Only the alerts'
// warnings are longer, and say so.
if (wants("pages")) {
  for (const size of ["360x640", "390x664", "768x1024", "1024x768", "1280x720"]) {
    const page = await firstVisit({ size, notifications: true, home: true });
    await waitSetupShown(page);
    const wide = (await page.locator('.setup[data-layout="wide"]').count()) > 0;
    const tall = [];
    const look = async () => {
      const over = await scrolls(page);
      if (over > 0) tall.push(`${await setupPage(page)} by ${over} px`);
    };
    for (const name of ["language", "theme", "account-choose"]) {
      await setupTo(page, name);
      await look();
    }
    for (const label of ["Log in to an existing account", "Create an account", "Stay anonymous"]) {
      await choice(page, label);
      if (wide) {
        await look();
        continue;
      }
      await next(page);
      await look();
      if (label === "Stay anonymous") break;
      await page.click(`${SETUP} [data-setup-back]`);
      await page.waitForSelector(`${SETUP} .setup-choices`);
    }
    for (const name of ["location", "places-note", "places-list", "alerts-ask", "alerts-distance"]) {
      await setupTo(page, name);
      await look();
    }
    await setupTo(page, "alerts-warn");
    await page.getByLabel(/understand/i).check();
    await page.getByRole("button", { name: either("Turn on alerts") }).click();
    await page.waitForSelector("#alerts-test-title", { timeout: 30000 });
    for (const name of ["alerts-on", "alerts-options", "done"]) {
      await setupTo(page, name);
      await look();
    }
    check(`${size}: only the alerts' warnings need scrolling`, tall.length === 0, tall.join(", "));
    await page.context().close();
  }
}

if (wants("finish")) {
  const page = await firstVisit();
  await waitSetupShown(page);
  await toStep(page, "Alerts");
  await toSummary(page);
  check("The last step is a summary", (await heading(page)) === "You're all set");
  await shot(page, "setup-done");
  await page.click(`${SETUP} [data-setup-back]`);
  check("Back on the summary returns to the last step", /^Step 6 of 6: Alerts/.test(await progress(page)), await progress(page));
  await toSummary(page);
  await page.click(NEXT);
  await page.waitForSelector(SETUP, { state: "detached" });
  check("Go to the map ends it and remembers it", (await stored(page, "icepik.setup")) === "done");
  check("Focus goes to the start of the map", await activeIs(page, "#main"));
  await page.context().close();

  // Allowed, but the phone takes its time to find itself.
  const context = await newContext({ position: PHILADELPHIA });
  await context.addInitScript(() => {
    window.__geoPermission.state = "granted";
    window.__positionHeld = new Promise(() => {});
  });
  const slow = await openPage(context);
  await agree(slow);
  await waitSetupShown(slow);
  await toSummary(slow);
  const line = await slow.locator(".setup-summary div").filter({ hasText: "Location" }).locator("dd").textContent();
  check("While the location is being found, the summary says it is on", line === ENGLISH["setup.doneLocationOn"], line);
  await context.close();
}

if (wants("settings")) {
  const context = await newContext();
  await context.addInitScript(() => localStorage.setItem("icepik.setup", "done"));
  const page = await openPage(context);
  await agree(page);
  await page.waitForTimeout(500);
  check("Once done, the setup doesn't open by itself", !(await page.locator(SETUP).count()));
  await page.click(".rail-settings");
  // The button opens the profile menu; "Open setup" is on Settings' General tab.
  await page.click('#profile-menu [data-tab="general"]');
  await opened(page, ".modal .settings");
  await page.click('.settings button:text-is("Open setup")');
  await waitSetupShown(page);
  check("Settings' Open setup opens it in Settings' place", (await progress(page)) === "Step 1 of 6: Language" && !(await page.locator('.modal-layer[data-kind="settings"]').count()));
  await page.keyboard.press("Escape");
  await page.waitForSelector(SETUP, { state: "detached" });
  check("Escape closes it, and focus goes back to Settings", await activeIs(page, ".rail-settings"));
  // Tab stays in the dialog.
  await page.click(".rail-settings");
  // The button opens the profile menu; "Open setup" is on Settings' General tab.
  await page.click('#profile-menu [data-tab="general"]');
  await opened(page);
  await page.click('.settings button:text-is("Open setup")');
  await waitSetupShown(page);
  // Past the last control the browser's own buttons come next (the page's
  // body here); never a control of the page behind.
  const outside = new Set();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    const where = await page.evaluate(() => {
      const el = document.activeElement;
      return !el || el === document.body || el.closest('.modal-layer[data-kind="setup"]') ? null : el.className || el.tagName;
    });
    if (where) outside.add(where);
  }
  check("Tab never leaves the setup for the page behind it", outside.size === 0, [...outside].join(", "));

  // A phone on its side: Settings stays in reach beside the Know Your Rights
  // page, and its menu opens on top of that page.
  await page.goto(url);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => document.querySelector(".rail-item.rail-home")?.getClientRects().length);
  await page.click(".rail-rights");
  await opened(page);
  await page.waitForSelector('.modal-layer[data-kind="rights"]');
  await page.click(".rail-settings");
  await page.waitForSelector("#profile-menu");
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));
  const covered = await page.evaluate(() =>
    [...document.querySelectorAll("#profile-menu button")].filter((button) => {
      button.scrollIntoView({ block: "nearest" });
      const box = button.getBoundingClientRect();
      return !button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }).length,
  );
  check("Beside Know Your Rights, Settings' menu opens on top of the page", covered === 0, `${covered} buttons covered`);
  await shot(page, "rights-menu");
  await page.keyboard.press("Escape");
  check("Escape closes the menu and leaves the page", !(await page.locator("#profile-menu").count()) && (await page.locator('.modal-layer[data-kind="rights"]').count()) === 1);
  await page.click(".rail-settings");
  await page.click('#profile-menu [data-tab="general"]');
  await opened(page, ".modal .settings");
  check("From there, Settings opens in the page's place", !(await page.locator('.modal-layer[data-kind="rights"]').count()));
  await context.close();

  // Settings opens while a spot is being chosen on the map too. What is chosen
  // there next takes its place, instead of coming up when it ends.
  {
    const context = await returning();
    const page = await openPage(context);
    await blockCarto(page);
    await waitForMap(page);
    const fromSettings = async (tab, button) => {
      await page.click(".rail-settings");
      await page.click(`#profile-menu [data-tab="${tab}"]`);
      await opened(page);
      await page.click(`.settings button:text-is("${button}")`);
    };
    const setupComes = () => waitSetupShown(page, 3000).then(() => true, () => false);
    const closeSetup = async () => {
      await page.keyboard.press("Escape");
      await page.waitForSelector(SETUP, { state: "detached", timeout: 3000 }).catch(() => {});
    };
    const tapSpot = async () => {
      const spot = await mapPoint(page);
      await page.mouse.click(spot.x, spot.y);
      await page.waitForSelector(".pick-banner .primary-button:not([disabled])");
    };
    const settings = page.locator('.modal-layer[data-kind="settings"]');
    const form = page.locator('.modal-layer[data-kind="report"]');
    const newPin = page.locator('.leaflet-marker-icon[title="New sighting"]');
    const nothingLeft = async () => !(await form.count()) && !(await newPin.count()) && !(await page.locator(".pick-banner").count());

    await page.click(".report-button");

    await opened(page);
    await tapSpot();
    await fromSettings("general", "Open setup");
    const came = await setupComes();
    await closeSetup();
    check("Open setup while a report's spot is being chosen: the setup comes at once, and the choosing has ended", came && (await nothingLeft()), `came ${came}`);

    // A report with something typed, its pin being moved: it asks first.
    await page.goto(url);
    await waitForMap(page);
    await page.click(".report-button");
    await opened(page);
    await tapSpot();
    await page.click(".pick-banner .primary-button");
    await opened(page, ".modal .report-form");
    await form.locator("textarea").fill("Two cars by the corner");
    await form.locator('button:text-is("Move pin")').click();
    await opened(page, ".pick-banner");
    const asked = [];
    let answer = "dismiss";
    page.on("dialog", (dialog) => {
      asked.push(dialog.message());
      void dialog[answer]();
    });
    await fromSettings("general", "Open setup");
    await page.waitForTimeout(500);
    const kept = !(await setupOpen(page)) && (await settings.count()) === 1 && (await form.count()) === 1;
    check("...with a report typed, it asks first, and No keeps the report", kept && asked.length === 1 && asked[0].startsWith("Discard this report?"), JSON.stringify([kept, asked]));
    answer = "accept";
    if (await settings.count()) await settings.locator('button:text-is("Open setup")').click();
    const cameToo = await setupComes();
    await closeSetup();
    check("...and Yes opens the setup, without the report behind it", cameToo && (await nothingLeft()), `came ${cameToo}`);

    // A place to set, from Settings, in the same two moments.
    for (const [place, used] of [["home", false], ["work", true]]) {
      await page.goto(url);
      await waitForMap(page);
      await page.click(".report-button");
      await opened(page);
      await tapSpot();
      if (used) {
        await page.click(".pick-banner .primary-button");
        await opened(page, ".modal .report-form");
        await form.locator('button:text-is("Move pin")').click();
        await opened(page, ".pick-banner");
      }
      await fromSettings("places", "Set on map");
      await page.waitForTimeout(500);
      const banner = await page.locator(".pick-banner").textContent({ timeout: 1000 }).catch(() => "");
      const gone = !(await form.count()) && !(await newPin.count());
      const spot = await mapPoint(page).catch(() => null);
      if (spot) await page.mouse.click(spot.x, spot.y);
      const saved = await until(async () => Boolean(JSON.parse((await stored(page, "icepik.places")) ?? "{}")[place]), 3000);
      check(`Setting ${place} on the map while a report's pin is being ${used ? "moved" : "placed"}: only the place is chosen, and the report doesn't come back`, gone && banner.includes(`Tap your ${place}`) && saved && (await nothingLeft()), JSON.stringify([gone, banner.slice(0, 30), saved]));
    }
    await context.close();
  }

  // The logo above Log in and Save account shows on large screens only.
  for (const size of ["390x844", "1280x800"]) {
    const large = size === "1280x800";
    const context = await returning({ size });
    const page = await openPage(context);
    await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
    await page.waitForTimeout(500);
    let logos = 0;
    page.on("request", (request) => /icepik-logo/.test(request.url()) && logos++);
    await page.click(large ? ".rail-settings" : ".panel-settings");
    await page.click('#profile-menu [data-tab="account"]');
    await opened(page, ".modal .settings");
    await page.waitForTimeout(500);
    if (!large) {
      check("On a phone, opening Settings doesn't download the logo nobody sees", logos === 0, `${logos} downloads`);
    } else {
      await page.click('[data-opens="login"]');
      const logo = page.locator(".account-logo img");
      await logo.waitFor({ timeout: 3000 }).catch(() => {});
      const there = await logo.evaluate((img) => img.decode().then(() => img.naturalWidth > 0 && img.getBoundingClientRect().height > 50, () => false));
      check("On a large screen, the logo shows above Log in", there);
    }
    await context.close();
  }
}

// A visit by someone who agreed and finished the setup before.
async function returning(options = {}) {
  const page = await firstVisit(options);
  await setupIsThere(page);
  await page.keyboard.press("Escape");
  await page.waitForSelector(SETUP, { state: "detached" });
  await page.close();
  return page.context();
}

if (wants("gone")) {
  // The demo that ICEPik had at /demo: what it kept in this browser goes, and
  // its address doesn't exist.
  const context = await returning();
  const seed = await context.newPage();
  await seed.goto(`${url}/icon.png`);
  const own = await seed.evaluate(() => {
    const own = Object.keys(localStorage);
    for (const name of ["places", "custom-places", "setup", "avatar-emoji"]) localStorage.setItem(`icepik.demo.${name}`, "[]");
    return own;
  });
  await context.addCookies(["", ".0", ".1", "-code-verifier"].map((end) => ({ name: `sb-icepik-demo-auth-token${end}`, value: "x", url })));
  const page = await openPage(context);
  await waitForMap(page);
  const left = await page.evaluate(() => [...Object.keys(localStorage), document.cookie].filter((text) => /demo/.test(text)));
  const cookies = (await context.cookies(url)).filter((cookie) => /demo/.test(cookie.name)).length;
  check("What the old demo kept in this browser goes when ICEPik opens", !left.length && !cookies, `${left.length} left, ${cookies} cookies`);
  const kept = await page.evaluate(() => Object.keys(localStorage));
  check("...and everything else stays", own.length > 1 && own.every((key) => kept.includes(key)), `${kept.length} of ${own.length}`);
  for (const path of ["/demo", "/demo/nothing"]) {
    const lost = await context.newPage();
    const asked = [];
    lost.on("request", (request) => asked.push(new URL(request.url()).pathname));
    const answer = await lost.goto(url + path);
    await lost.waitForTimeout(1500);
    const wrong = asked.filter((path) => /\/rest\/|map-files/.test(path));
    check(`${path} doesn't exist, and asks for no sightings`, answer.status() === 404 && new URL(lost.url()).pathname === path && !wrong.length, `${answer.status()} ${wrong.join(" ")}`);
    await lost.close();
  }
  await context.close();
}

// Holds back the app's own files with a certain text in them (Leaflet's code,
// the outline of the covered places): act() answers "fail", or a promise to
// wait for, or nothing. Every other file goes through. Style files name much of
// what the code does too, so they are looked at only where `files` says so.
async function holdFile(context, holds, act, files = /\/_next\/static\/.*\.(js|json)(\?|$)/) {
  await context.route(files, async (route) => {
    // Still under way when a check closes its page: nothing to answer.
    const response = await route.fetch().catch(() => null);
    const body = await response?.text().catch(() => null);
    if (body == null) return;
    if (holds.test(body)) {
      if ((await act(body)) === "fail") return route.abort();
    }
    await route.fulfill({ response, body }).catch(() => {});
  });
}
// The map's files that app/api/map-files names for a phone in this language, in
// their order. A file of texts stands there once for each language.
async function namedFiles(context, lang) {
  const answer = await (await context.request.get(`${url}/api/map-files`)).text();
  const names = JSON.parse(answer.match(/\}\)\((\[.*\])\)\s*$/)[1]);
  return names.flatMap((name) => (typeof name === "string" ? name : (name[lang] ?? []))).map((name) => `/_next/${name}`);
}
// A long text that only this language has, in letters that a build leaves as
// they are: one of those the map brings, and one of those that come with the
// dialogs (lib/i18n/text-parts.cjs).
// (An older version has one file, with the recovery key's texts in it.)
const { isLater } = await import("../lib/i18n/text-parts.cjs").then((m) => m.default, () => ({ isLater: (key) => key.startsWith("recovery.") }));
const TEXTS_OF = ["en", "es", "id"].map((code) => [code, JSON.parse(readFileSync(new URL(`../messages/${code}.json`, import.meta.url), "utf8"))]);
const longText = (withDialogs) =>
  Object.fromEntries(
    TEXTS_OF.map(([code, texts]) => {
      const own = Object.entries(texts).filter(([key, text]) => isLater(key) === withDialogs && /^[\p{L}\p{M}\p{N} ,.]+$/u.test(text) && !TEXTS_OF.some(([other, others]) => other !== code && Object.values(others).includes(text)));
      return [code, own.map(([, text]) => text).sort((a, b) => b.length - a.length)[0]];
    }),
  );
const MAP_TEXT = longText(false);
const DIALOG_TEXT = longText(true);
const LEAFLET = /Map container is already initialized/;
const OUTLINE = /american_samoa"?:\s*\{"?type/;
const MAPLIBRE = /maplibregl-canvas-container/;
const CLIENT = /GoTrueClient/;
const REACT_DOM = /__reactFiber\$/;
const REPORT_FORM = /spot-searched-return/;

// (These pages count as offline where the checks run without a network.)
async function saidNotLoaded(page) {
  for (let i = 0; i < 50; i++) {
    if (/^(Something went wrong|You're offline)/.test(await notice(page))) return true;
    await page.waitForTimeout(100);
  }
  return false;
}

if (wants("position")) {
  // Allowed, and the position takes a few seconds: nothing asks any more.
  const page = await firstVisit({ position: PHILADELPHIA });
  await waitSetupShown(page);
  await toStep(page, "Location");
  await holdPosition(page);
  await page.click("[data-setup-location]");
  await page.waitForFunction(() => document.querySelector(".setup-status")?.textContent);
  const asking = await setupStatus(page);
  await allowLocation(page);
  await page.waitForTimeout(300);
  check("After Allow, the step says it is finding the person, not that it waits for an answer", asking.startsWith("Waiting for your answer") && (await setupStatus(page)) === "Finding where you are…", `"${asking}", then "${await setupStatus(page)}"`);
  await page.context().close();

  const onMap = await firstVisit({ position: PHILADELPHIA });
  await waitSetupShown(onMap);
  await holdPosition(onMap);
  await onMap.keyboard.press("Escape");
  const asks = await until(async () => (await notice(onMap)).includes("asks for your location"));
  await until(async () => (await geoCalls(onMap)) === 1);
  await allowLocation(onMap);
  await onMap.waitForTimeout(300);
  check("On the map, the line about the browser's question goes with the answer", asks && !(await notice(onMap)), asks ? `still "${await notice(onMap)}"` : "it never came");
  await onMap.context().close();

  // "Show where I am" pressed, and the person goes on before the position
  // comes: the map isn't shown for the setup any more.
  const waitingAtLocation = async () => {
    const page = await firstVisit({ position: PHILADELPHIA });
    await waitSetupShown(page);
    await toStep(page, "Location");
    await holdPosition(page);
    await page.click("[data-setup-location]");
    await allowLocation(page);
    return page;
  };
  // On the whole country Philadelphia is far to the right; once the map has
  // flown there, it is in the middle of the part beside the panel.
  const atMe = (page) =>
    page.evaluate(() => {
      const map = document.querySelector(".leaflet-container").getBoundingClientRect();
      const dot = document.querySelector(".my-location-icon")?.getBoundingClientRect();
      return Boolean(dot) && (dot.left - map.left) / map.width < 0.75;
    });
  const banner = (page) => page.locator(".pick-banner").count();
  {
    const page = await waitingAtLocation();
    await page.keyboard.press("Escape");
    await page.waitForSelector(SETUP, { state: "detached" });
    await sendPosition(page);
    const flown = await until(() => atMe(page));
    check("The setup closed before the position came: the map flies to the person's city", flown && !(await banner(page)));
    await page.context().close();
  }
  {
    const page = await waitingAtLocation();
    await next(page);
    await sendPosition(page);
    let stayed = true;
    for (let i = 0; i < 20; i++) {
      stayed &&= (await setupOpen(page)) && !(await banner(page));
      await page.waitForTimeout(100);
    }
    check("On the next step already: the setup stays, and doesn't make way for the map", stayed && either("Places").test(await progress(page)));
    await page.context().close();
  }
  {
    const page = await waitingAtLocation();
    await toStep(page, "Places");
    await page.click('[data-setup-pick="home"]');
    await waitSetupAway(page);
    const asked = await page.textContent(".pick-banner");
    await sendPosition(page);
    await page.waitForSelector(".my-location-icon", { state: "attached" });
    await page.waitForTimeout(2000);
    check("Choosing Home on the map already: the map stays where the person is looking", !(await atMe(page)) && (await page.textContent(".pick-banner")) === asked);
    await page.context().close();
  }
  {
    // The position is here at once, and the outline of the covered places
    // isn't: the button can be pressed again while it waits for that.
    const context = await newContext({ position: PHILADELPHIA });
    let send;
    const outline = new Promise((go) => (send = go));
    await holdFile(context, OUTLINE, () => outline);
    const page = await openPage(context);
    await agree(page);
    await waitSetupShown(page);
    await toStep(page, "Location");
    await page.click("[data-setup-location]");
    await until(async () => (await setupStatus(page)).startsWith("Location is on"));
    await page.click("[data-setup-location]");
    const waits = await setupOpen(page);
    await page.keyboard.press("Escape");
    await page.waitForSelector(SETUP, { state: "detached" });
    send();
    const flown = await until(() => atMe(page));
    await page.waitForTimeout(500);
    check("Closed while the covered places were loading: no Back to setup without a setup, and the map flies to the city", waits && flown && !(await banner(page)), JSON.stringify([waits, flown, await banner(page)]));
    await context.close();
  }
}

// A part of the screen that breaks while it is drawn: here because a sighting
// has something in it that no version of ICEPik would send, or the browser
// refuses an answer.
if (wants("crash")) {
  for (const [locale, code] of [["en-US", "en"], ["es-US", "es"], ["id-ID", "id"]]) {
    const texts = code === "en" ? ENGLISH : languageMessages(code);
    const context = await browser.newContext({ javaScriptEnabled: false, locale, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await guard(page);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    check(`Without JavaScript the terms say that ICEPik needs it (${code})`, (await page.locator(".consent noscript, .consent .form-error").allInnerTexts()).join(" ").includes(texts["consent.noScript"]) && (await page.locator(".consent-text").isVisible()) && !(await page.locator(".start-failed").isVisible()));
    const inView = await page.locator(".consent .form-error").boundingBox().then((box) => box.y + box.height < 844, () => false);
    const logos = await page.locator(".consent-logo").evaluateAll((all) => all.filter((logo) => logo.checkVisibility()).length);
    check("...at once, without scrolling, under one logo", inView && logos === 1, JSON.stringify({ inView, logos }));
    if (shots) await page.screenshot({ path: join(shots, `no-script-${code}.png`) });
    await context.close();
  }
  const faulty = async (context, faults) => {
    await context.route(/\/rest\/v1\/sightings\?/, async (route) => {
      const answer = await route.fetch();
      const rows = await answer.json();
      await route.fulfill({ response: answer, json: rows.map((row, i) => ({ ...row, ...faults(i) })) });
    });
    await context.route(/\/realtime\/v1\//, (route) => route.abort());
  };
  for (const size of ["1280x800", "390x844"]) {
    const context = await returning({ size });
    await faulty(context, (i) => (i === 0 ? { description: {} } : {}));
    const page = await openPage(context);
    await waitForMap(page);
    if (size === "390x844") await page.click(".rail-reports");
    const open = async (n) => {
      await page.locator(".report-row").nth(n).click();
      await page.waitForSelector(".detail-card");
      await page.waitForTimeout(600);
      return page.locator(".detail-card").innerText();
    };
    let broken = null;
    const rows = await page.locator(".report-row").count();
    for (let n = 0; n < rows && broken === null; n++) {
      if ((await open(n)).includes(ENGLISH["error.generic"])) broken = n;
      else {
        await page.click(`.detail-card [aria-label="${ENGLISH["card.closeLabel"]}"]`);
        if (size === "390x844" && !(await page.locator(".report-row").first().isVisible())) await page.click(".rail-reports");
        await page.waitForTimeout(600);
      }
    }
    const map = await page.locator(".pin-icon, .cluster-icon").count();
    check(`${size}: a sighting that can't be drawn leaves the map, and its card says so`, broken !== null && map > 0, JSON.stringify({ broken, map }));
    if (broken !== null) {
      if (shots) await page.screenshot({ path: join(shots, `crash-card-${size}.png`) });
      await page.click(".detail-card .link-button");
      await page.waitForTimeout(300);
      check("...\"Try again\" doesn't take more away", (await page.locator(".detail-card").innerText()).includes(ENGLISH["error.generic"]) && (await page.locator(".report-button").count()) === 1);
      await page.click(`.detail-card [aria-label="${ENGLISH["card.closeLabel"]}"]`);
      await page.waitForSelector(".detail-card", { state: "detached" });
      if (size === "390x844" && !(await page.locator(".report-row").first().isVisible())) await page.click(".rail-reports");
      await page.waitForTimeout(600);
      const other = await open(broken ? 0 : 1);
      check("...it closes, and another sighting opens as always", !other.includes(ENGLISH["error.generic"]), other.slice(0, 60));
    }
    await context.close();
  }
  {
    const page = await openPage(await returning());
    await waitForMap(page);
    await page.evaluate(() => Object.defineProperty(navigator, "languages", { configurable: true, get: () => { throw new Error("no answer"); } }));
    await page.click(".rail-settings");
    await page.click('#profile-menu [data-tab="general"]');
    await page.waitForSelector(".modal .list-empty");
    check("Settings that can't be drawn keep their title and Close, over the map", (await page.locator("#modal-title").innerText()) === ENGLISH["modal.settings.title"] && (await page.locator(".modal .list-empty").innerText()).includes(ENGLISH["error.generic"]) && (await page.locator(".report-button").count()) === 1);
    if (shots) await page.screenshot({ path: join(shots, "crash-settings.png") });
    check("...and focus stays in the dialog", await page.evaluate(() => Boolean(document.activeElement?.closest(".modal"))));
    await page.evaluate(() => delete navigator.languages);
    // Sooner it would count as the rest of the press that opened Settings.
    await page.waitForTimeout(600);
    await page.click(".modal .list-empty .link-button");
    check('..."Try again" brings them back', await page.waitForSelector(".modal .settings", { timeout: 3000 }).then(() => true, () => false));
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal", { state: "detached" });
    await page.context().close();
  }
  for (const [locale, theme] of [["en-US", "light"], ["es-US", "dark"]]) {
    const TEXTS = locale === "en-US" ? ENGLISH : languageMessages("es");
    const context = await returning({ locale });
    await context.addInitScript((value) => localStorage.setItem("icepik.theme", value), theme);
    let broken = true;
    await faulty(context, () => (broken ? { location_label: {} } : {}));
    const page = await openPage(context);
    const screen = page.locator("main.map-failed");
    const shown = await screen.waitFor({ timeout: 15000 }).then(() => screen.innerText(), () => "");
    const kept = await page.evaluate(() => document.documentElement.dataset.theme);
    check(`${locale}: when the whole screen breaks, ICEPik says so itself, in the phone's language and light or dark as chosen`, shown.includes(TEXTS["error.generic"]) && shown.includes(TEXTS["map.list.retry"]) && kept === theme, JSON.stringify({ shown, kept }));
    if (shown) {
      if (shots) await page.screenshot({ path: join(shots, `crash-screen-${locale}.png`) });
      check("...with focus on its button", await activeIs(page, "main.map-failed .link-button"));
      await screen.locator(".link-button").click();
      await page.waitForTimeout(1500);
      check("...a try that fails leaves the message there", await screen.isVisible());
      broken = false;
      await screen.locator(".link-button").click();
      check('...and "Try again" brings the map once it can be drawn', await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 10000 }).then(() => true, () => false));
    }
    await context.close();
  }
}

if (wants("loading")) {
  // The app's own first files don't come: nothing of the app can say so, the
  // page itself does (start-failed.tsx).
  // The 30 seconds of the page's script pass sooner.
  const sooner = () => {
    const real = window.setTimeout;
    window.setTimeout = (run, ms, ...rest) => real(run, ms === 30000 ? 4000 : ms, ...rest);
  };
  for (const who of ["someone who agreed before", "someone on a first visit"]) {
    for (const how of ["is lost", "stalls"]) {
      const SPANISH = languageMessages("es");
      const options = { size: "390x844", locale: "es-US" };
      const context = who === "someone who agreed before" ? await returning(options) : await newContext(options);
      let broken = true;
      const release = {};
      release.wait = new Promise((go) => (release.go = go));
      await holdFile(context, REACT_DOM, () => (how === "stalls" ? release.wait : broken && "fail"));
      await context.addInitScript(sooner);
      const page = await openPage(context);
      const failed = page.locator(".start-failed");
      check(`A first file that ${how}, for ${who}: not said too early`, !(await failed.isVisible()));
      const said = await failed.waitFor({ timeout: 12000 }).then(() => failed.innerText(), () => "");
      check(`...then the page says so, in its language`, said.includes(SPANISH["error.listLoadFailedTitle"]) && said.includes(SPANISH["map.list.retry"]) && !(await page.locator(".consent").isVisible()), said.slice(0, 80));
      if (shots) await page.screenshot({ path: join(shots, `start-${how === "stalls" ? "stalls" : "lost"}.png`) });
      broken = false;
      if (how === "stalls") release.go();
      else if (said) await failed.locator("a").click();
      const next = who === "someone who agreed before" ? ".pin-icon, .cluster-icon" : ".consent-agree";
      const back = await page.waitForSelector(next, { state: "attached", timeout: 15000 }).then(() => true, () => false);
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-start"), null, { timeout: 10000 }).catch(() => {});
      check(how === "stalls" ? "...and it goes by itself when the file comes after all" : '...and "Try again" loads the page anew', back && !(await failed.isVisible()));
      await context.close();
    }
  }
  {
    // A very slow connection: the app's files come one by one, a second
    // apart, which takes longer than the wait for a single one. The last one
    // doesn't come until later.
    const context = await newContext();
    let arrived = 0;
    let lastAt = 0;
    let turn = Promise.resolve();
    let open = false;
    let release;
    const later = new Promise((go) => (release = go));
    await holdFile(context, /./, (body) => {
      if (open) return null;
      if (REACT_DOM.test(body)) return later;
      return (turn = turn.then(() => new Promise((go) => setTimeout(go, 1000))).then(() => {
        arrived++;
        lastAt = Date.now();
      }));
    });
    await context.addInitScript(sooner);
    const page = await openPage(context);
    const failed = page.locator(".start-failed");
    const files = (await page.locator("script[src]:not([nomodule])").count()) - 1;
    const said = failed.waitFor({ timeout: 30000 }).then(() => ({ arrived, at: Date.now() }), () => null);
    const all = await until(() => arrived === files, 30000);
    const message = await said;
    check("While the app's files keep coming, however slowly, a slow start isn't taken for a failed one", all && files > 5 && message?.arrived === files, `said after ${message?.arrived} of ${files} files`);
    const pause = message ? message.at - lastAt : null;
    check("...it is once no other file has come for as long as the page waits", pause > 3500 && pause < 8000, `${pause} ms after the last one`);
    open = true;
    release();
    const back = await page.waitForSelector(".consent-agree", { state: "attached", timeout: 15000 }).then(() => true, () => false);
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-start"), null, { timeout: 10000 }).catch(() => {});
    check("...and the terms come when the last one does", back && !(await failed.isVisible()));
    await context.close();
  }
  {
    // Only the request for the map's files fails, and the app's code is slow.
    const context = await returning();
    const slow = new Promise((go) => setTimeout(go, 6000));
    await holdFile(context, REACT_DOM, () => slow);
    let asked = 0;
    await context.route("**/api/map-files", (route) => {
      asked++;
      return route.abort();
    });
    const page = await openPage(context);
    await page.waitForTimeout(4500);
    check("Without the names of the map's files, a slow start isn't taken for a failed one", asked === 1 && !(await page.locator(".start-failed").isVisible()), `${asked} asked`);
    const there = await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 15000 }).then(() => true, () => false);
    check("...and the map comes", there);
    await context.close();
  }
  for (const size of ["1280x800", "390x844"]) {
    const context = await returning({ size });
    let broken = true;
    await holdFile(context, LEAFLET, () => broken && "fail");
    const page = await openPage(context);
    const again = page.getByRole("button", { name: "Try again" });
    const said = await again.waitFor({ timeout: 10000 }).then(() => page.locator("main").innerText(), () => page.locator("main").innerText());
    check(`${size}: without the map's code, the screen says it couldn't load`, said.includes("Couldn't load sightings") && said.includes("Try again"), JSON.stringify(said.slice(0, 200)));
    broken = false;
    // Meanwhile all sightings but one were taken down.
    await context.route(/\/rest\/v1\/sightings\?/, async (route) => {
      const answer = await route.fetch();
      await route.fulfill({ response: answer, json: (await answer.json()).slice(0, 1) });
    });
    await context.route(/\/realtime\/v1\//, (route) => route.abort());
    await page.evaluate(() => (window.WebSocket = class extends EventTarget { close() {} send() {} }));
    await again.focus();
    await page.keyboard.press("Enter");
    const back = await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 8000 }).then(() => true, () => false);
    check(`${size}: "Try again" brings the map and its pins`, back);
    check("...with the sightings of now, not those from when the page was opened", (await page.locator(".pin-icon").count()) === 1, `${await page.locator(".pin-icon").count()} pins`);
    const focused = size === "390x844" ? "#main" : "#nearby-title";
    check(`...and the focus goes to ${focused === "#main" ? "the main content, because the list is closed" : "the list's heading"}`, await activeIs(page, focused));
    await context.close();
  }
  {
    // The download stalls when it is tried again.
    const context = await returning();
    let stalls = false;
    let pages = 0;
    context.on("request", (request) => request.isNavigationRequest() && pages++);
    await holdFile(context, LEAFLET, () => (pages > 1 ? null : stalls ? new Promise(() => {}) : "fail"));
    const page = await context.newPage();
    await guard(page);
    await page.clock.install();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const again = page.locator(".map-failed button");
    await again.waitFor({ timeout: 10000 });
    stalls = true;
    await again.click();
    await page.waitForTimeout(1000);
    const waiting = pages === 1 && (await again.getAttribute("aria-disabled")) === "true";
    await page.clock.fastForward(16000);
    const back = await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 8000 }).then(() => true, () => false);
    check("A new try that stalls ends after 15 seconds, and the page is loaded again", waiting && back && pages === 2, JSON.stringify({ waiting, back, pages }));
    await context.close();
  }
  for (const gone of ["the connection", "this version"]) {
    // The connection is gone, or the files of this version are and only a new
    // page has others.
    const context = await returning();
    let pages = 0;
    let broken = true;
    context.on("request", (request) => request.isNavigationRequest() && pages++);
    await holdFile(context, LEAFLET, () => broken && (gone === "the connection" || pages === 1) && "fail");
    const page = await openPage(context);
    const again = page.getByRole("button", { name: "Try again" });
    await again.waitFor({ timeout: 10000 });
    if (gone === "the connection") {
      await context.setOffline(true);
      await again.click();
      await page.waitForTimeout(1500);
      const there = await again.isVisible().catch(() => false);
      check("Without a connection, \"Try again\" keeps ICEPik's own message", there && page.url().startsWith(url) && (await activeIs(page, ".map-failed button")), page.url().split(":")[0]);
      await context.setOffline(false);
      broken = false;
    }
    if (await again.isVisible().catch(() => false)) await again.click();
    const back = await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 8000 }).then(() => true, () => false);
    check(gone === "the connection" ? "...and once it is back, the same button brings the map" : "If this version's files are gone, \"Try again\" loads the page again", back && pages === (gone === "the connection" ? 1 : 2), `${pages} pages`);
    await context.close();
  }

  {
    // The page names the map's files itself (app/api/map-files): they must be
    // the ones the map really loads, or they are downloaded for nothing. (Also
    // true of a build with NEXT_DEPLOYMENT_ID, which adds "?dpl=" to them.)
    // In the language of the phone, and in one that was picked in ICEPik. (A
    // build with NEXT_PUBLIC_I18N_DEV=1 asks for no texts early and fails.)
    const before = await returning();
    const state = await before.storageState();
    await before.close();
    for (const [lang, locale, picked] of [["en", "en-US"], ["es", "es-MX"], ["id", "en-US", true]]) {
      const context = await newContext({ state, locale });
      if (picked) await context.addInitScript((code) => localStorage.setItem("icepik.language", code), lang);
      const asked = [];
      context.on("request", (request) => {
        const { pathname, search } = new URL(request.url());
        if (/^\/_next\/static\/.*\.(js|css)$/.test(pathname)) asked.push(pathname + search);
      });
      await context.addInitScript(() => {
        new MutationObserver((_, observer) => {
          if (!document.querySelector(".pin-icon, .cluster-icon")) return;
          window.__pinsAt = performance.now();
          observer.disconnect();
        }).observe(document, { childList: true, subtree: true });
      });
      let release;
      const held = new Promise((done) => (release = done));
      // React's own code comes last: until then only the script can ask.
      await holdFile(context, /./, (body) => (REACT_DOM.test(body) ? held : null));
      const page = await context.newPage();
      await guard(page);
      await page.goto(url, { waitUntil: "commit" });
      const version = await page.evaluate(() => new URL(document.querySelector('script[src*="/_next/static/"]').src).search);
      const names = (await namedFiles(context, lang)).map((name) => name + version);
      for (let i = 0; i < 50 && !names.every((name) => asked.includes(name)); i++) await page.waitForTimeout(100);
      const early = names.filter((name) => asked.includes(name));
      check(`The map's files are asked for while the page's own code is still arriving (${lang})`, names.length > 3 && early.length === names.length, `${early.length} of ${names.length}`);
      // The screen can be prepared without Leaflet, but not without its texts
      // and styles.
      const kinds = [];
      for (const name of asked.filter((name) => names.includes(name))) {
        const body = await (await context.request.get(url + name)).text();
        const texts = Object.keys(MAP_TEXT).find((code) => body.includes(MAP_TEXT[code]));
        kinds.push(texts ? `texts ${texts}` : LEAFLET.test(body) ? "Leaflet" : name.split("?")[0].endsWith(".css") ? "styles" : "code");
      }
      check("...with the texts of this phone's language, and no others", kinds.filter((kind) => kind.startsWith("texts")).join() === `texts ${lang}`, kinds.join(", "));
      const first = kinds.slice(0, kinds.indexOf("Leaflet"));
      check("...and Leaflet, the largest, after the styles and the texts", first.includes("styles") && first.includes(`texts ${lang}`), kinds.join(", "));
      release();
      const pins = await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 10000 }).then(() => true, () => false);
      const used = await page.evaluate(() => [...document.querySelectorAll("script[src],link[rel=stylesheet]")].map((el) => new URL(el.src || el.href)).map((address) => address.pathname + address.search));
      const unused = names.filter((name) => !used.includes(name));
      const twice = asked.filter((name, i) => asked.indexOf(name) !== i);
      check("...the map uses every one of them, and none is downloaded twice", pins && !unused.length && !twice.length, JSON.stringify({ pins, unused, twice }));
      // The texts of the dialogs, which nobody sees yet (lib/i18n/text-parts.cjs).
      let dialogs = null;
      const looked = new Set();
      for (let i = 0; i < 50 && !dialogs; i++) {
        for (const name of asked.filter((name) => !looked.has(name))) {
          looked.add(name);
          if ((await (await context.request.get(url + name)).text()).includes(DIALOG_TEXT[lang])) dialogs ??= name;
        }
        if (!dialogs) await page.waitForTimeout(100);
      }
      const times = await page.evaluate((name) => ({ pins: window.__pinsAt, dialogs: performance.getEntriesByType("resource").find((entry) => name && entry.name.endsWith(name))?.startTime }), dialogs);
      check("...and the texts of the dialogs are asked for after the first pins", times.dialogs > times.pins, JSON.stringify(times));
      await context.close();
    }
  }
  for (const cameBack of [false, true]) {
    // Whoever reads the terms gets the font ahead of everything. Someone with
    // an account waits for the pins: no font before the map's files.
    const context = cameBack ? await returning() : await newContext();
    if (cameBack) for (let i = 0; i < 50 && !(await context.cookies()).some(({ name }) => /auth-token/.test(name)); i++) await new Promise((done) => setTimeout(done, 100));
    const page = await context.newPage();
    await guard(page);
    const asked = [];
    page.on("request", (request) => /\/_next\/static\//.test(request.url()) && asked.push(new URL(request.url()).pathname));
    const answer = await page.goto(url, { waitUntil: "commit" });
    const named = /\.woff2/.test((await answer.allHeaders()).link ?? "");
    await page.waitForSelector(cameBack ? ".pin-icon, .cluster-icon" : ".consent-agree", { state: "attached", timeout: 10000 }).catch(() => {});
    const drawn = await page.waitForFunction(() => [...document.fonts].some(({ family, status }) => /Outfit/.test(family) && status === "loaded"), null, { timeout: 5000 }).then(() => true, () => false);
    const names = await namedFiles(context, "en");
    const fonts = asked.filter((path) => path.endsWith(".woff2"));
    const before = asked.slice(0, asked.indexOf(fonts[0]));
    if (cameBack) check("Someone who comes back gets the map's files before the font", !named && names.length > 3 && names.every((name) => before.includes(name)), `${names.filter((name) => before.includes(name)).length} of ${names.length} files before it`);
    else check("On a first visit the page itself asks for the font", named, String(named));
    check("...and the text is drawn with it, from one download", drawn && fonts.length === 1, `${drawn}, ${fonts.length}`);
    await context.close();
  }
  {
    // The map's own file takes two seconds longer than the screen's code.
    const context = await returning();
    let come;
    let answered;
    const leaflet = new Promise((done) => (come = done));
    const sightings = new Promise((done) => (answered = done));
    // The screen's code comes when the sightings are here.
    await holdFile(context, /./, async (body) => {
      if (LEAFLET.test(body)) await leaflet;
      else if (/report-row/.test(body)) await sightings.then(() => new Promise((done) => setTimeout(done, 300)));
    });
    // One sighting is over by the time the map shows: the clock goes on by ten
    // minutes while it waits.
    const over = new Date(Date.now() + 5 * 60000).toISOString();
    await context.route(/\/rest\/v1\/sightings\?/, async (route) => {
      const response = await route.fetch();
      const rows = await response.json();
      await route.fulfill({ response, json: rows.map((row, i) => (i ? row : { ...row, expires_at: over, location_label: "Over by now" })) });
      answered();
    });
    await context.route(/\/realtime\/v1\//, (route) => route.abort());
    const page = await openPage(context);
    await page.waitForSelector(".app", { state: "attached", timeout: 8000 }).catch(() => {});
    const hidden = await page.evaluate(() => {
      const app = document.querySelector(".app");
      return { there: Boolean(app), seen: Boolean(app?.checkVisibility()), splash: Boolean(document.querySelector(".splash")?.checkVisibility()) };
    });
    check("While the map's own file is on its way, the screen is prepared out of sight", hidden.there && !hidden.seen && hidden.splash, JSON.stringify(hidden));
    // Nothing is listed before the map knows what it shows.
    await sightings;
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const real = Date.now;
      Date.now = () => real() + 10 * 60000;
    });
    come();
    await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 8000 }).catch(() => {});
    check("...and then shows with its pins and its list", (await page.locator(".pin-icon, .cluster-icon").count()) > 0 && (await page.locator(".report-row").count()) > 1 && (await page.locator(".app").isVisible()) && !(await page.locator(".splash").count()));
    const late = await page.locator(".report-row").filter({ hasText: "Over by now" }).count();
    check("...without a sighting that ended meanwhile", !late, `${late} in the list`);
    await context.close();
  }

  {
    // The map's code takes two seconds; the first request for the sightings
    // fails, or the Supabase client's code does.
    for (const broken of [null, "sightings", "client"]) {
      const context = await returning();
      const asked = [];
      let codeAt = 0;
      let fails = broken;
      await context.route(/\/rest\/v1\/sightings\?/, async (route) => {
        if (route.request().method() === "GET") asked.push({ at: Date.now(), headers: await route.request().allHeaders() });
        if (fails === "sightings" && asked.length === 1) return route.fulfill({ status: 500, body: "" });
        await route.fallback();
      });
      await holdFile(context, /./, async (body) => {
        if (CLIENT.test(body) && fails === "client") return "fail";
        if (!LEAFLET.test(body)) return;
        await new Promise((done) => setTimeout(done, 2000));
        codeAt = Date.now();
      });
      const page = await openPage(context);
      const pins = await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 10000 }).then(() => true, () => false);
      if (!broken) {
        check("The sightings are asked for before the map's code is here", pins && asked[0]?.at < codeAt, JSON.stringify({ pins, before: codeAt - asked[0]?.at }));
        const { cookie, authorization } = asked[0]?.headers ?? {};
        check("...with the public key alone, not the person's account", !cookie && authorization === "Bearer test-anon-key", `cookie ${Boolean(cookie)}, account ${authorization?.length > 30}`);
      } else if (broken === "sightings") check("If that request fails, the client asks again", pins && asked.length > 1);
      else {
        check("Without the Supabase client's code, the pins show all the same", pins && !(await page.locator("main .list-empty").count()));
        await page.click(".report-button");
        check("...a report can't start, and a message says so", await saidNotLoaded(page), await notice(page));
        fails = null;
        // The code and then the account can take longer than a press waits.
        let started = false;
        for (let i = 0; i < 5 && !started; i++) {
          await page.click(".report-button");
          started = await page.waitForSelector(".pick-banner", { timeout: 2000 }).then(() => true, () => false);
        }
        check("...a later press asks for it again, then a report starts", started, await notice(page));
      }
      await context.close();
    }
  }

  for (const late of [true, false]) {
    // The sightings arrive after a second and a half, or never.
    const context = await returning();
    const seen = {};
    const saw = (name) => (seen[name] ??= Date.now());
    await context.route(/\/rest\/v1\/sightings\?/, async (route) => {
      saw("asked");
      if (!late) return;
      await new Promise((done) => setTimeout(done, 1500));
      saw("answered");
      await route.fallback();
    });
    await holdFile(context, /./, (body) => {
      if (OUTLINE.test(body)) saw("outline");
      if (MAPLIBRE.test(body)) saw("maplibre");
    });
    const page = await context.newPage();
    await guard(page);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    if (late) await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
    for (let i = 0; i < 70 && !(seen.maplibre && seen.outline); i++) await page.waitForTimeout(100);
    const after = (name, since) => (seen[name] && seen[since] ? seen[name] - seen[since] : null);
    if (late) check("The outline and MapLibre wait for the pins", after("outline", "answered") > 0 && after("maplibre", "answered") > 0, JSON.stringify([after("outline", "answered"), after("maplibre", "answered")]));
    else check("...but for three seconds at most, if the sightings don't come", after("outline", "asked") > 1500 && after("maplibre", "asked") > 1500 && after("maplibre", "asked") < 5000, JSON.stringify([after("outline", "asked"), after("maplibre", "asked")]));
    await context.close();
  }

  {
    // The setup's own code can't be downloaded on a first visit.
    const context = await newContext({ position: PHILADELPHIA });
    let broken = true;
    await holdFile(context, /create_recovery_key/, () => broken && "fail");
    const page = await openPage(context);
    await agree(page);
    await waitForMap(page);
    await page.waitForFunction(() => window.__geoCalls > 0, null, { timeout: 6000 }).catch(() => {});
    check("Without the setup's code, the map goes on and asks for location itself", (await geoCalls(page)) > 0 && !(await page.locator(SETUP).count()) && (await stored(page, "icepik.setup")) === null);
    broken = false;
    await page.reload({ waitUntil: "domcontentloaded" });
    check("...and the setup opens at the next visit", await waitSetupShown(page).then(() => true, () => false));
    await context.close();
  }

  for (const { name, file, press, dialog, focus } of [
    { name: "Settings", file: /create_recovery_key/, press: async (page) => { await page.click(".rail-settings"); await page.click('#profile-menu [data-tab="general"]'); }, dialog: ".modal .settings", focus: "#settings-tab-general" },
    { name: "Know Your Rights", file: /rights-checked/, press: (page) => page.click(".rail-rights"), dialog: '.modal-layer[data-kind="rights"] .modal', focus: '.modal-layer[data-kind="rights"] .modal' },
  ]) {
    // The dialog's own file fails, then takes a second and a half.
    const context = await returning();
    let answer = "fail";
    let asked = 0;
    await holdFile(context, file, (body) => {
      if (LEAFLET.test(body)) return null;
      asked++;
      return answer === "fail" ? answer : new Promise((done) => setTimeout(done, 1500));
    });
    const page = await openPage(context);
    await waitForMap(page);
    await page.waitForTimeout(1500);
    await press(page);
    const told = await saidNotLoaded(page);
    check(`${name}: if its code can't be downloaded, a message says so`, told && asked > 0, `${asked} requests, "${await notice(page)}"`);
    answer = "late";
    await page.waitForTimeout(550); // Sooner, it would be the rest of a double press.
    await press(page);
    await page.waitForTimeout(400);
    const early = await page.locator(".modal").count();
    const open = await page.waitForSelector(dialog, { timeout: 5000 }).then(() => true, () => false);
    check(`...the next press asks again, and it opens once it is all there, with focus in it`, !early && open && (await activeIs(page, focus)), JSON.stringify({ early, open }));
    await context.close();
  }

  {
    // The dialogs' texts are a download of their own, in the language on
    // screen. Without them a dialog doesn't open, or it would show their keys.
    const before = await returning();
    const context = await newContext({ state: await before.storageState(), locale: "es-MX" });
    await before.close();
    let broken = true;
    let asked = 0;
    await holdFile(context, new RegExp(DIALOG_TEXT.es.slice(0, 80)), () => (asked++, broken && "fail"));
    const texts = Object.fromEntries(TEXTS_OF);
    const page = await openPage(context);
    await waitForMap(page);
    await page.waitForTimeout(1500);
    const pressSettings = async () => {
      await page.click(".rail-settings");
      await page.click('#profile-menu [data-tab="general"]');
    };
    await pressSettings();
    const told = await page.waitForFunction((texts) => texts.some((text) => document.querySelector(".notice")?.textContent.includes(text)), [texts.es["error.generic"], texts.es["error.offline"]], { timeout: 5000 }).then(() => true, () => false);
    check("If the dialogs' texts can't be downloaded, a message says so in the language on screen", told && asked > 0 && !(await page.locator(".modal").count()), `${asked} requests, "${await notice(page)}"`);
    broken = false;
    await page.waitForTimeout(550); // Sooner, it would be the rest of a double press.
    await pressSettings();
    const open = await page.waitForSelector(".modal .settings", { timeout: 5000 }).then(() => true, () => false);
    // A text that isn't here shows its key.
    const keys = () => page.evaluate(() => document.body.innerText.match(/\b[a-z]+\.[a-z]\w*(\.\w+)*\b/gi)?.filter((word) => /^(settings|setup|report|rights|recovery|alerts|map|error)\./.test(word)) ?? []);
    // The later texts that it shows now.
    const inDialog = async () => (open ? await page.locator(".modal").evaluate((el) => el.textContent) : "");
    const text = await inDialog();
    const shown = Object.keys(texts.es).filter((key) => isLater(key) && texts.es[key].length > 6 && text.includes(texts.es[key]));
    check("...the next press asks again and opens it, with all its texts", open && shown.length > 5 && !(await keys()).length, `${open}, ${shown.length} texts, keys: ${await keys()}`);
    if (open) {
      await page.waitForTimeout(600); // Sooner, it would be the rest of a double press.
      await page.click('.modal [data-language-option="id"]');
      let missing = shown;
      for (let i = 0; i < 50 && missing.length; i++) {
        await page.waitForTimeout(100);
        const now = await inDialog();
        missing = shown.filter((key) => !now.includes(texts.id[key]));
      }
      check("...and another language picked there comes with them too", !missing.length && !(await keys()).length, `missing: ${missing}, keys: ${await keys()}`);
    }
    await context.close();
  }

  for (const broken of [false, true]) {
    // The map screen's styles come late, or not at all.
    const context = await returning();
    let there = false;
    await holdFile(context, /\.report-row\b[^{}]*\{/, async () => {
      await new Promise((done) => setTimeout(done, 1500));
      there = true;
      return broken && "fail";
    }, /\/_next\/static\/.*\.css$/);
    const page = await openPage(context);
    const shown = await page.waitForSelector(broken ? ".map-failed button" : ".app", { timeout: 8000 }).then(() => true, () => false);
    if (broken) {
      const look = shown && (await page.locator(".map-failed button").evaluate((el) => [getComputedStyle(el).display, el.getBoundingClientRect().left > 200]));
      check("Without the map's styles, the screen says it couldn't load, and looks as it should", shown && there && look[0] === "flex" && look[1], JSON.stringify(look));
      // The panel's place comes from globals.css.
    } else check("The map never shows without its styles", shown && there && (await page.locator(".panel").evaluate((el) => getComputedStyle(el).position !== "static")));
    await context.close();
  }

  {
    // Leaflet arrives late, long after a position could have.
    const context = await returning({ position: PHILADELPHIA });
    await holdFile(context, LEAFLET, () => new Promise((done) => setTimeout(done, 2000)));
    await context.addInitScript(() => {
      navigator.permissions.query = (d) => Promise.resolve({ name: d.name, state: "granted", onchange: null });
    });
    const page = await openPage(context);
    await page.waitForSelector(".my-location-icon", { state: "attached" });
    // On the whole country Philadelphia is far to the right; once the map has
    // flown there, it is in the middle of the part beside the panel.
    const flown = await page.waitForFunction(() => {
      const map = document.querySelector(".leaflet-container").getBoundingClientRect();
      const dot = document.querySelector(".my-location-icon").getBoundingClientRect();
      return (dot.left - map.left) / map.width < 0.75;
    }, null, { timeout: 6000 }).then(() => true, () => false);
    check("When Leaflet arrives late, the first position still brings the map to it", flown);
    await context.close();
  }
}

if (wants("outline")) {
  {
    const context = await returning();
    let broken = true;
    await holdFile(context, OUTLINE, () => broken && "fail");
    const page = await context.newPage();
    await guard(page);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await waitForMap(page);
    const reportForm = () => STEPS["report-form"](page, { layout: "desktop" }).then(() => true, () => false);
    page.setDefaultTimeout(6000);
    const first = await reportForm();
    check("Without the outline of the covered places, a pin can't be checked", !first && (await notice(page)) === "Couldn't check this spot. Try again.", await notice(page));
    await page.keyboard.press("Escape");
    broken = false;
    check("The next pin asks for the outline again, and the form opens", await reportForm(), await notice(page));
    await context.close();
  }

  {
    // The outline also keeps the map on the covered places.
    const context = await returning();
    let asked = 0;
    await holdFile(context, OUTLINE, () => (asked++, "fail"));
    const page = await openPage(context);
    await waitForMap(page);
    for (let i = 0; i < 40 && !asked; i++) await page.waitForTimeout(100);
    await page.waitForTimeout(1000);
    const before = asked;
    await page.focus(".leaflet-container");
    await page.keyboard.press("ArrowRight");
    for (let i = 0; i < 30 && asked === before; i++) await page.waitForTimeout(100);
    check("Without the outline, the map's next move asks for it again", before > 0 && asked > before, `${before}, then ${asked}`);
    await context.close();
  }
}

if (wants("waiting")) {
  {
    // The Supabase client's code fails, as with a lost connection.
    const context = await returning();
    let broken = true;
    let asked = 0;
    await holdFile(context, CLIENT, () => (asked++, broken && "fail"));
    const page = await openPage(context);
    await waitForMap(page);
    const saysNotLive = (yes, timeout) =>
      page.waitForFunction((want) => /^Not live/.test(document.querySelector(".nearby-card .card-head span")?.textContent ?? "") === want, yes, { timeout }).then(() => true, () => false);
    check("Without the Supabase client's code, the list says that it isn't live", await saysNotLive(true, 8000));
    // It is asked for after 2 seconds, then 4, then 8: after 7 seconds the
    // next try by itself is far enough away.
    await page.waitForTimeout(4000);
    broken = false;
    const before = asked;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForTimeout(2000);
    check("...it is asked for again as soon as the connection is back", asked > before, `${before}, then ${asked}`);
    check("...and then the list is live again", await saysNotLive(false, 3000));
    await context.close();
  }

  {
    // Pressed in the first moments. The Supabase client's code, which the saved
    // account and Settings need, comes when the check says so; or the report
    // form's (`holds`). first: what the person did before.
    const press = async (then, holds = CLIENT, first = null, size = "1280x800") => {
      const context = await returning({ size });
      let release;
      const held = new Promise((done) => (release = done));
      await holdFile(context, holds, () => held);
      const page = await openPage(context);
      await waitForMap(page);
      // The report form's code: the account has been read by then.
      if (holds !== CLIENT) await page.waitForTimeout(1500);
      await first?.(page);
      await page.click(".report-button");
      await then(page);
      release();
      const started = await page.waitForSelector(".pick-banner", { timeout: 2500 }).then(() => true, () => false);
      return { context, page, started };
    };
    const soon = await press((page) => page.waitForTimeout(100));
    check("A report asked for before the account could be read starts once it has been", soon.started, await notice(soon.page));
    await soon.context.close();
    let told = "";
    const slow = await press(async (page) => {
      await page.waitForTimeout(2000);
      told = await notice(page);
    });
    check("...when that takes longer than a second, a message says so", told === "Your account is still being set up. Try again in a moment.", told);
    check("...and the report doesn't start by itself later", !slow.started);
    await slow.page.click(".report-button");
    check("...the next press starts it", await slow.page.waitForSelector(".pick-banner", { timeout: 5000 }).then(() => true, () => false));
    await slow.context.close();
    const search = ".search input";
    const typing = await press(async (page) => {
      await page.focus(search);
      await page.keyboard.type("Mark");
    }, REPORT_FORM);
    check("...and nothing starts for a person who went on to type something else", !typing.started && (await activeIs(typing.page, search)));
    await typing.context.close();
    const shortcut = await press((page) => page.keyboard.press("Control+k"), REPORT_FORM);
    check("...or went to the search with Ctrl+K", !shortcut.started && (await activeIs(shortcut.page, search)));
    await shortcut.context.close();
    const back = await press(
      async (page) => {
        // The held file can keep the page from ever counting as loaded.
        await page.goBack({ waitUntil: "commit" });
        await page.waitForSelector(".detail-card", { state: "detached", timeout: 3000 }).catch(() => {});
      },
      REPORT_FORM,
      async (page) => {
        await page.click(".report-list .report-row");
        await page.waitForSelector(".detail-card");
      },
    );
    check("...or closed a card with Back", !back.started && !(await back.page.locator(".detail-card").count()));
    await back.context.close();
    // A press within half a second counts as the rest of a double press.
    const late = await press(async (page) => {
      await page.waitForTimeout(550);
      await page.click(search);
      await page.keyboard.type("Mark");
    }, REPORT_FORM);
    const typed = await late.page.inputValue(search);
    check("...nor when the report form's code comes late", !late.started && typed === "Mark" && (await activeIs(late.page, search)), typed);
    await late.context.close();
    const toSettings = async (page) => {
      await page.waitForTimeout(550);
      await page.click(".rail-settings");
      await page.click('#profile-menu [data-tab="general"]');
      await page.waitForTimeout(550);
    };
    const settings = await press(toSettings);
    check("Settings pressed after it opens once its code is here, and only Settings", !settings.started && (await settings.page.locator(".modal .settings").count()) === 1);
    await settings.context.close();
    // The menu closes at the first press, so the second lands on what was under
    // it: a sighting's row, or "Submit a report" on a tablet. Each press counts
    // as the first, as on iPhones.
    for (const size of ["1280x800", "820x1180"]) {
      const twice = await press(async (page) => {
        await page.waitForTimeout(550);
        await page.click(".rail-settings");
        const box = await page.locator('#profile-menu [data-tab="general"]').boundingBox();
        for (let i = 0; i < 2; i++) {
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          await page.waitForTimeout(120);
        }
      }, CLIENT, null, size);
      const cards = await twice.page.locator(".detail-card").count();
      check(`${size}: ...and nothing else with it after a double press`, (await twice.page.locator(".modal .settings").count()) === 1 && !twice.started && !cards, `report ${twice.started}, ${cards} cards`);
      await twice.context.close();
    }
    {
      // On a phone the second tap lands on the map, which would zoom in at a
      // double click. Where the pins are among themselves tells the zoom.
      const pins = (page) => page.evaluate(() => JSON.stringify([...document.querySelectorAll(".leaflet-marker-icon")].map((pin) => pin.style.transform)));
      let before = "";
      const taps = await press(async (page) => {
        await page.waitForTimeout(550);
        await page.click(".panel-settings");
        const box = await page.locator('#profile-menu [data-tab="general"]').boundingBox();
        before = await pins(page);
        for (let i = 0; i < 2; i++) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { clickCount: i + 1, delay: 20 });
        await page.waitForTimeout(700);
      }, CLIENT, null, "390x844");
      const after = await pins(taps.page);
      check("390x844: ...nor does the map zoom in", (await taps.page.locator(".modal .settings").count()) === 1 && after === before, `${before.length}, then ${after.length}`);
      await taps.context.close();
      const moved = await press(async (page) => {
        await page.waitForTimeout(550);
        await page.click(".panel-settings");
        await page.click('#profile-menu [data-tab="general"]');
        await page.waitForTimeout(700);
        const finger = await page.context().newCDPSession(page);
        const touch = (type, x, y) => finger.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
        const { x, y } = await mapPoint(page);
        await touch("touchStart", x, y);
        for (let i = 1; i <= 8; i++) await touch("touchMove", x - 10 * i, y);
        await touch("touchEnd");
      }, CLIENT, null, "390x844");
      check("390x844: ...and it doesn't open over a map that is being moved", !(await moved.page.locator(".modal .settings").count()));
      await moved.context.close();
      // A phone that is busy gets to both presses late, one right after the
      // other. They were made most of a second apart, so they are two.
      const busy = await press(async (page) => {
        await page.waitForTimeout(550);
        await page.click(".rail-settings");
        const from = await page.locator('#profile-menu [data-tab="general"]').boundingBox();
        const to = await page.locator(".search input").boundingBox();
        const mouse = await page.context().newCDPSession(page);
        const press = ({ x, y, width, height }) =>
          ["mousePressed", "mouseReleased"].map((type) => mouse.send("Input.dispatchMouseEvent", { type, x: x + width / 2, y: y + height / 2, button: "left", clickCount: 1 }));
        await page.evaluate(() => void setTimeout(() => { for (const end = performance.now() + 1600; performance.now() < end; ); }, 20));
        await new Promise((later) => setTimeout(later, 100));
        const first = press(from);
        await new Promise((later) => setTimeout(later, 900));
        await Promise.all([...first, ...press(to)]);
        await page.waitForTimeout(100);
      });
      check("A busy phone doesn't take the next press for a double press", !(await busy.page.locator(".modal .settings").count()) && (await activeIs(busy.page, search)));
      await busy.context.close();
    }
    let focus = false;
    const away = await press(async (page) => {
      await toSettings(page);
      focus = await activeIs(page, ".rail-settings");
      await page.click(search);
      await page.keyboard.type("Mark");
    });
    check("...until then focus waits on its button", focus);
    check("...and it doesn't open over what the person went on to do", !(await away.page.locator(".modal .settings").count()) && (await activeIs(away.page, search)));
    await away.context.close();
    const escape = await press(async (page) => {
      await toSettings(page);
      await page.keyboard.press("Escape");
    });
    check("...nor after Escape", !(await escape.page.locator(".modal .settings").count()));
    await escape.context.close();
  }
}

// The page comes back to the front, or the connection does: both load what is
// on the map, and the person's own posts and votes, once more.
const comeBack = (page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
const backOnline = (page) => page.evaluate(() => void window.dispatchEvent(new Event("online")));

// Holds back the answers to the page's own requests for one of the database's
// tables, from hold.start() on: hold.held has them, oldest first.
async function holdReads(context, table) {
  const hold = { held: [], on: false, start: () => (hold.on = true), waiting: (count) => until(() => hold.held.length >= count) };
  await context.route(new RegExp(`/rest/v1/${table}\\?`), async (route) => {
    if (!hold.on || route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    const rows = await response.json();
    hold.held.push({ rows, answer: (json = rows) => route.fulfill({ response, json }), fail: () => route.fulfill({ status: 500, body: "" }) });
  });
  return hold;
}
async function until(done, timeout = 8000) {
  for (const end = Date.now() + timeout; Date.now() < end; ) {
    if (await done()) return true;
    await new Promise((later) => setTimeout(later, 50));
  }
  return false;
}
const row = (page, text) => page.locator(".report-list .report-row").filter({ hasText: text });
const shows = (locator, timeout = 5000) => locator.first().waitFor({ timeout }).then(() => true, () => false);
// The stand-in's sightings are numbered from 1.
const pinId = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
// The second, less than 1 km from PHILADELPHIA, so it can be voted on from there.
const NEAR = "Spring Garden Street";
const YOUR_VOTE = "Your vote: confirmed";
async function confirmSighting(page, name = NEAR) {
  await row(page, name).click();
  // The blue dot is on the map: nobody has to press "Use my location" first.
  await page.click(".detail-footer .vote-up");
}
const cardSays = (page, text, timeout) => shows(page.locator(".detail-card .detail-body").filter({ hasText: text }), timeout);

// A saved account with a report on the map, made straight on the stand-in.
async function someoneElse(label) {
  const ask = async (path, method, body, token = "test-anon-key") => {
    const headers = { apikey: "test-anon-key", "Content-Type": "application/json", Authorization: `Bearer ${token}` };
    return (await fetch(`http://127.0.0.1:54321${path}`, { method, headers, body: JSON.stringify(body) })).json();
  };
  const { access_token } = await ask("/auth/v1/signup", "POST", {});
  const username = `setup_${randomBytes(5).toString("hex")}`;
  const password = `${randomBytes(9).toString("base64url")} setup check`;
  await ask("/auth/v1/user", "PUT", { email: `${username}@icepik.invalid`, password }, access_token);
  await ask("/rest/v1/sightings", "POST", { lat: 39.949, lng: -75.172, category: "patrol", location_label: label }, access_token);
  return { username, password };
}

if (wants("late")) {
  for (const newer of ["answers", "fails"]) {
    // Two reloads at once. A sighting is posted after the first was answered in
    // the database; that first answer arrives last.
    const context = await returning();
    const reloads = await holdReads(context, "sightings");
    const page = await openPage(context);
    await waitForMap(page);
    await page.waitForTimeout(1000);
    reloads.start();
    await backOnline(page);
    await reloads.waiting(1);
    await comeBack(page);
    await reloads.waiting(2);
    const [older, latest] = reloads.held;
    const between = [...latest.rows, { ...latest.rows[1], id: pinId(900), location_label: "Posted in between" }];
    if (newer === "answers") {
      await latest.answer(between);
      const there = await shows(row(page, "Posted in between"));
      await older.answer();
      await page.waitForTimeout(500);
      check("A reload that answers late doesn't take away what a newer one brought", there && (await row(page, "Posted in between").count()) === 1, JSON.stringify({ there }));
    } else {
      await latest.fail();
      await page.waitForTimeout(500);
      await older.answer(between);
      check("...but it counts when the newer one failed", await shows(row(page, "Posted in between")));
    }
    await context.close();
  }

  for (const first of [false, true]) {
    // A vote while the person's own votes are being loaded: again, or for the
    // first time. The answer is from before the vote.
    const context = await returning({ position: PHILADELPHIA });
    const reads = await holdReads(context, "sighting_votes");
    if (first) reads.start();
    const page = await openPage(context);
    await waitForMap(page);
    await page.waitForTimeout(1000);
    if (!first) {
      reads.start();
      await comeBack(page);
    }
    await reads.waiting(1);
    await confirmSighting(page);
    const early = await cardSays(page, YOUR_VOTE);
    for (const read of reads.held) await read.answer([]);
    await page.waitForTimeout(500);
    const kept = await cardSays(page, YOUR_VOTE, 500);
    if (first) check("...nor one made before they were loaded at all", early && kept, JSON.stringify({ early, kept }));
    else check("A slow reload doesn't undo a vote made meanwhile", early && kept, JSON.stringify({ early, kept }));
    await context.close();
  }

  {
    // Back in the app without a connection: the client gives up after about
    // seven seconds.
    const context = await returning();
    let lost = false;
    let gone = 0;
    const own = (table, body) =>
      context.route(new RegExp(`/rest/v1/${table}\\?`), async (route) => {
        if (lost) gone++;
        return lost ? route.abort() : route.fulfill({ json: body, headers: { "Access-Control-Allow-Origin": "*" } });
      });
    await own("sighting_votes", [{ sighting_id: pinId(2), vote: "confirm" }]);
    await own("sighting_reporters", [{ sighting_id: pinId(3) }]);
    await own("profiles", { sightings_posted: 41, votes_cast: 52 });
    const page = await openPage(context);
    await waitForMap(page);
    await row(page, NEAR).click();
    const both = async (timeout) => [await cardSays(page, YOUR_VOTE, timeout), await shows(row(page, "South 9th Street").filter({ hasText: "Your post" }), timeout)];
    const before = await both();
    lost = true;
    await comeBack(page);
    await until(() => gone >= 12, 15000);
    await page.waitForTimeout(500);
    const after = await both(500);
    check("After a reload that failed, your own report and votes are still yours", gone >= 12 && [...before, ...after].every(Boolean), JSON.stringify({ before, after, gone }));
    await page.click(".rail-settings");
    await page.click('#profile-menu [data-tab="account"]');
    await opened(page);
    const totals = await page.locator(".modal .settings dl dd").allTextContents();
    check("...and Settings still shows your totals", totals.join().includes("41") && totals.join().includes("52"), totals.join());
    await context.close();
  }

  {
    // Logged in to another account, while the last one's posts are still on
    // their way.
    const label = "Posted by the other account";
    const other = await someoneElse(label);
    const context = await returning();
    const reads = await holdReads(context, "sighting_reporters");
    const page = await openPage(context);
    await waitForMap(page);
    await page.waitForTimeout(1000);
    reads.start();
    await comeBack(page);
    await page.click(".rail-settings");
    await page.click('#profile-menu [data-tab="account"]');
    await opened(page);
    await page.click('[data-opens="login"]');
    await page.fill(".account-form input[autocomplete='username']", other.username);
    await page.fill('.account-form input[type="password"]', other.password);
    await page.click('.account-form button[type="submit"]');
    await until(() => reads.held.some((read) => read.rows.length));
    for (const read of reads.held.filter((held) => held.rows.length)) await read.answer();
    const mine = row(page, label).filter({ hasText: "Your post" });
    const there = await shows(mine);
    const last = reads.held.filter((held) => !held.rows.length);
    for (const read of last) await read.answer();
    await page.waitForTimeout(500);
    check("The last account's posts, arriving late, don't replace this one's", there && last.length > 0 && (await mine.count()) === 1, JSON.stringify({ there, late: last.length }));
    await context.close();
  }

  for (const what of ["a delete", "a vote on a sighting that is gone"]) {
    // With the keyboard: the person deletes their own report, or votes on one
    // that the server doesn't have, and goes on to another sighting or waits.
    for (const goesOn of [true, false]) {
      const context = await returning({ position: PHILADELPHIA });
      const page = await context.newPage();
      await guard(page);
      await page.route(/\/rest\/v1\/sightings\?/, async (route) => {
        const response = await route.fetch();
        const rows = await response.json();
        await route.fulfill({ response, json: [...rows, { ...rows[1], id: pinId(901), location_label: "Gone since" }] });
      });
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await waitForMap(page);
      if (what === "a delete") {
        await STEPS["report-form"](page, { layout: "desktop" });
        await page.locator(".modal .choice").first().click();
        await page.click(".modal .report-submit");
        await page.getByRole("button", { name: "Delete this sighting" }).click();
      } else {
        await row(page, "Gone since").click();
      }
      let answer;
      const held = new Promise((done) => (answer = done));
      let asked = false;
      await page.route(`${url}/`, async (route) => {
        if (route.request().method() === "POST") await ((asked = true), held);
        await route.fallback();
      });
      const button = page.locator(what === "a delete" ? ".detail-footer .danger-button" : ".detail-footer .vote-up");
      await button.focus();
      await page.keyboard.press("Enter");
      await until(() => asked);
      if (goesOn) await row(page, "Market Street & 15th").click();
      answer();
      const told = await page
        .waitForFunction((text) => [...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1)?.textContent === text, what === "a delete" ? "Sighting deleted." : "This sighting is no longer on the map.", { timeout: 5000 })
        .then(() => true, () => false);
      await page.waitForTimeout(300);
      const card = await page.locator(".detail-card h2").allTextContents();
      if (goesOn) check(`A late answer to ${what} leaves another card open`, told && card.length === 1 && card[0].includes("Market Street & 15th"), JSON.stringify({ told, card, notice: await notice(page) }));
      else check(`After ${what}, the card closes and focus goes to the map`, told && !card.length && (await activeIs(page, ".leaflet-container")), JSON.stringify({ told, card, notice: await notice(page) }));
      await context.close();
    }
  }
}

// The check decides what the device answers when it is asked for the position:
// __fix or __noFix. __permission is what the browser says about asking.
const device = (context) =>
  context.addInitScript(() => {
    let asked = null;
    navigator.geolocation.watchPosition = (found, failed) => {
      window.__geoCalls++;
      asked = { found, failed };
      return window.__geoCalls;
    };
    navigator.geolocation.clearWatch = () => (asked = null);
    window.__fix = ({ latitude, longitude }) => asked.found({ coords: { latitude, longitude, accuracy: 20 }, timestamp: Date.now() });
    window.__noFix = (code) => asked.failed({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
    window.__permission = "prompt";
    navigator.permissions.query = async () => ({ state: window.__permission });
  });
// Two more sightings, at one spot far from the others: a group on the map.
const sameSpot = (context) =>
  context.route(/\/rest\/v1\/sightings\?/, async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    const more = [801, 802].map((n) => ({ ...rows[1], lat: 39.7392, lng: -104.9903, id: pinId(n), location_label: `Same spot ${n}` }));
    await route.fulfill({ response, json: [...rows, ...more] });
  });
const group = (page) => page.locator(".cluster-icon").filter({ hasText: /^2$/ });
const LOCATE = ".map-controls > .map-control";
const asks = (page, times) => page.waitForFunction((n) => window.__geoCalls >= n, times, { timeout: 5000 }).then(() => true, () => false);
// What the page's live line says to screen readers, which is also what the
// message on screen says.
const says = (page, start, timeout = 3000) =>
  page
    .waitForFunction((text) => [...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1)?.textContent.startsWith(text), start, { timeout })
    .then(() => true, () => false);
const DENIED = "ICEPik can't see your location.";
const NOT_FOUND = "Your device couldn't find your location.";
const GONE = "That sighting is no longer on the map.";

// The device's position, and what the map says and does about it; and an open
// card whose sighting is taken down by somebody else.
if (wants("position")) {
  // answered: what the browser remembers of the last visit.
  const visit = async ({ answered = null, size, before } = {}) => {
    const context = await returning({ size, home: true });
    await device(context);
    await before?.(context);
    await context.addInitScript((answer) => (answer ? localStorage.setItem("icepik.location", answer) : localStorage.removeItem("icepik.location")), answered);
    const page = await openPage(context);
    await waitForMap(page);
    return page;
  };
  // How far home and the blue dot are apart on screen (some 500 m on the
  // ground): what tells how close the map is. -1: not both on the map.
  const apart = async (page) => {
    await page.waitForTimeout(2500);
    return page.evaluate(() => {
      const middle = (selector) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return box && { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
      };
      const [dot, home] = [middle(".my-location"), middle(".leaflet-container .saved-place-home")];
      return dot && home ? Math.round(Math.hypot(dot.x - home.x, dot.y - home.y)) : -1;
    });
  };
  {
    const page = await visit({ answered: "declined" });
    await page.click(LOCATE);
    await asks(page, 1);
    await page.evaluate(() => window.__noFix(1));
    check("The location button says why when the browser is told no", await says(page, DENIED), await notice(page));
    await page.keyboard.press("Escape");
    await page.click(".notice-close");
    await page.evaluate(() => void (window.__permission = "denied"));
    await page.click(LOCATE);
    check("...and again at the next press, without asking the browser", (await says(page, DENIED)) && (await geoCalls(page)) === 1, await notice(page));
    await page.context().close();
  }
  {
    // Chrome says "no" as well when the question is closed without an answer.
    const page = await visit({ answered: "declined" });
    await page.click(LOCATE);
    await asks(page, 1);
    await page.evaluate(() => window.__noFix(1));
    await says(page, DENIED);
    await page.click(LOCATE);
    check("The browser's question was only closed: the next press asks again", await asks(page, 2));
    await page.context().close();
  }
  {
    const page = await visit({ answered: "declined" });
    await page.click(LOCATE);
    await asks(page, 1);
    await page.evaluate(() => window.__noFix(2));
    check("It says so when the device finds no position", await says(page, NOT_FOUND), await notice(page));
    await page.click(".notice-close");
    await page.click(LOCATE);
    check("...and the next press tries again", await asks(page, 2));
    await page.evaluate(() => window.__noFix(3));
    check("...and says so again", await says(page, NOT_FOUND), await notice(page));
    await page.click(LOCATE);
    await asks(page, 3);
    await page.evaluate((spot) => window.__fix(spot), PHILADELPHIA);
    const close = await apart(page);
    check("...until there is one: then the map shows the streets around the person", close > 90 && close < 260, `${close} px`);
    await page.context().close();
  }
  {
    const page = await visit();
    const asked = await asks(page, 1);
    await page.evaluate((spot) => window.__fix(spot), PHILADELPHIA);
    const close = await apart(page);
    check("The first position by itself: the map shows the person's city", asked && close > 20 && close < 65, `${close} px`);
    await page.context().close();
  }
  {
    const page = await visit();
    await asks(page, 1);
    await page.click(".report-list .report-row");
    await page.waitForSelector(".detail-card");
    await page.evaluate((spot) => window.__fix(spot), PHILADELPHIA);
    const far = await apart(page);
    check("...but not while a sighting is open", far < 20, `${far} px`);
    await page.evaluate(() => window.__noFix(2));
    check("...and a signal lost later says nothing", !(await says(page, NOT_FOUND)));
    await page.context().close();
  }
  {
    // The outline of the covered places is still on its way when the position
    // comes, and a sighting is opened meanwhile.
    let send;
    const held = new Promise((done) => (send = done));
    const page = await visit({ before: async (context) => {
      await holdFile(context, OUTLINE, () => held);
      await sameSpot(context);
    } });
    await asks(page, 1);
    await page.evaluate((spot) => window.__fix(spot), PHILADELPHIA);
    await page.waitForTimeout(500);
    await group(page).locator(".cluster").click();
    await page.waitForSelector(".detail-card");
    send();
    const far = await apart(page);
    check("...nor away from sightings that were opened while the map worked out where it may go", far < 20, `${far} px`);
    await page.context().close();
  }
  {
    const page = await visit({ answered: "declined" });
    await page.click(LOCATE);
    await asks(page, 1);
    await page.evaluate((spot) => window.__fix(spot), LONDON);
    check("Outside the places ICEPik covers, the button says so", await says(page, "You're outside the places ICEPik covers"), await notice(page));
    await page.context().close();
  }
  for (const size of ["1280x800", "1024x768"]) {
    const context = await returning({ size });
    const feed = await liveFeed(context);
    // Enough sightings to scroll through.
    await context.route(/\/rest\/v1\/sightings\?/, async (route) => {
      const response = await route.fetch();
      const rows = await response.json();
      const more = Array.from({ length: 25 }, (_, i) => ({ ...rows[1], id: pinId(700 + i), location_label: `Taken down ${i}` }));
      await route.fulfill({ response, json: [...rows, ...more] });
    });
    const page = await openPage(context);
    await waitForMap(page);
    await until(() => feed.listening());
    const list = page.locator("#panel-cards");
    await row(page, "Taken down 12").scrollIntoViewIfNeeded();
    const before = await list.evaluate((box) => box.scrollTop);
    await row(page, "Taken down 12").focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector(".detail-card");
    await page.locator(".detail-card .icon-button").first().focus();
    feed.remove(pinId(712));
    const gone = await says(page, GONE);
    await page.waitForTimeout(300);
    const after = await list.evaluate((box) => box.scrollTop);
    const closed = !(await page.locator(".detail-card").count());
    check(`An open sighting is taken down (${size}): the card closes and a message says so`, gone && closed, await notice(page));
    check(`...focus goes to the map, and the list is where it was (${size})`, (await activeIs(page, ".leaflet-container")) && before > 100 && Math.abs(after - before) < 5, `${before}, then ${after}`);
    await context.close();
  }
}

// What the map's own element tells the keyboard and screen readers.
if (wants("map")) {
  const context = await returning({ size: "390x844" });
  const page = await openPage(context);
  await waitForMap(page);
  const says = () =>
    page.evaluate(() => {
      const map = document.querySelector(".map-shell > .map");
      const help = map.getAttribute("aria-describedby");
      return { same: map.matches(".leaflet-container"), inert: map.inert, help: help && (document.getElementById(help)?.textContent.trim() || "nothing") };
    });
  const first = await says();
  check("The map can be reached, and has no description of its own", first.same && !first.inert && !first.help, JSON.stringify(first));
  await page.click(".rail-reports");
  await page.waitForTimeout(700);
  const under = await says();
  check("Under the phone's Reports sheet the map is out of reach", under.inert, JSON.stringify(under));
  await page.click(".rail-home");
  await page.waitForTimeout(700);
  const back = await says();
  check("...and back once the sheet has closed", !back.inert, JSON.stringify(back));
  await page.click(".report-button");
  await page.waitForSelector(".pick-banner");
  const picking = await says();
  check("While it waits for a spot, the map is described by the banner's words", Boolean(picking.help) && picking.help !== "nothing", JSON.stringify(picking));
  await page.waitForTimeout(600);
  await page.click(".pick-banner .secondary-button");
  await page.waitForSelector(".pick-banner", { state: "detached" });
  const after = await says();
  check("...and no longer after Cancel", !after.help && !after.inert, JSON.stringify(after));
  await context.close();

  // Search results that come late, over what the person went on to.
  for (const [size, press, what] of [
    ["390x844", ".rail-reports", "the list of reports stays in sight"],
    ["1024x768", ".report-button", "they don't open while a spot is chosen"],
    ["1280x800", ".report-button", "they don't open while a spot is chosen"],
  ]) {
    const slow = await returning({ size });
    let send;
    const held = new Promise((done) => (send = done));
    await slow.route("**/api/search**", async (route) => {
      await held;
      const found = [{ place_id: 1, display_name: "Market Street, Philadelphia", lat: "39.95", lon: "-75.16" }];
      await route.fulfill({ contentType: "application/json", body: JSON.stringify(found) }).catch(() => {});
    });
    const searching = await openPage(slow);
    await waitForMap(searching);
    await searching.fill(".search input", "Market Street");
    await searching.keyboard.press("Enter");
    await searching.waitForTimeout(300);
    await searching.click(press);
    await searching.waitForTimeout(700);
    send();
    await searching.waitForTimeout(800);
    const results = await searching.locator(".search-results").count();
    const list = await searching.locator("#panel-cards").isVisible();
    check(`${size}: search results that come after that press: ${what}`, !results && list === (press === ".rail-reports" || size !== "390x844"), `${results} open, list ${list}`);
    await slow.close();
  }
}

// The messages at the top: how long they stay, and that they stay true.
if (wants("messages")) {
  const visit = async ({ short = false } = {}) => {
    const context = await returning();
    await device(context);
    await context.addInitScript(() => localStorage.setItem("icepik.location", "declined"));
    // The 20 seconds of a message, in 1.5.
    if (short) {
      await context.addInitScript(() => {
        const real = window.setTimeout;
        window.setTimeout = (run, ms, ...rest) => real(run, ms === 20000 ? 1500 : ms, ...rest);
      });
    }
    const page = await openPage(context);
    await waitForMap(page);
    return page;
  };
  // A message from the map's own buttons: 2, no position was found; 1, not allowed.
  let asked = 0;
  const say = async (page, code, start) => {
    await page.focus(LOCATE);
    await page.keyboard.press("Enter");
    await asks(page, ++asked);
    await page.evaluate((why) => window.__noFix(why), code);
    return says(page, start);
  };
  const stays = async (page, ms = 2500) => {
    await page.waitForTimeout(ms);
    return (await page.locator(".notice").count()) === 1;
  };
  {
    asked = 0;
    const page = await visit({ short: true });
    const came = await say(page, 2, NOT_FOUND);
    check("A message goes by itself after its time", came && !(await stays(page)));
    await say(page, 2, NOT_FOUND);
    await page.hover(".notice p");
    check("...but stays while the pointer is on it", await stays(page));
    await say(page, 1, DENIED);
    check("...also when another message takes its place under the pointer", (await stays(page)) && (await notice(page)).startsWith(DENIED), await notice(page));
    await page.context().close();
  }
  {
    asked = 0;
    const page = await visit({ short: true });
    await say(page, 2, NOT_FOUND);
    await page.hover(".notice p");
    await page.focus(".notice-close");
    await page.mouse.move(640, 700);
    check("It stays while its button has focus, after the pointer has left", await stays(page));
    await page.focus(LOCATE);
    check("It goes once neither is on it", !(await stays(page)));
    const next = await say(page, 2, NOT_FOUND);
    check("...and so does the next one", next && !(await stays(page)));
    // The browser asks for the location while a message is on screen. The
    // message is closed, and the answer brings the next one.
    await say(page, 2, NOT_FOUND);
    await page.focus(LOCATE);
    await page.keyboard.press("Enter");
    await asks(page, ++asked);
    await page.click(".notice-close");
    await page.mouse.move(640, 700);
    await page.evaluate(() => window.__noFix(1));
    const denied = await says(page, DENIED);
    check("...and the one after a message that was closed", denied && !(await stays(page)), `${denied}, ${await notice(page)}`);
    await page.context().close();
  }
  {
    asked = 0;
    const LOST = "Connection lost.";
    const page = await visit();
    const online = (yes) => page.evaluate((name) => void window.dispatchEvent(new Event(name)), yes ? "online" : "offline");
    await page.waitForTimeout(1000);
    await online(false);
    check("Without a connection a message says so", await says(page, LOST, 15000), await notice(page));
    await online(true);
    const live = () => page.waitForFunction(() => !/^Not live/.test(document.querySelector(".nearby-card .card-head span")?.textContent ?? ""), null, { timeout: 15000 }).then(() => true, () => false);
    const back = await live();
    await page.waitForTimeout(500);
    check("...and it goes when the connection is back", back && !(await page.locator(".notice").count()), await notice(page));
    await online(false);
    await says(page, LOST, 15000);
    await say(page, 2, NOT_FOUND);
    await online(true);
    await live();
    await page.waitForTimeout(500);
    check("...but another message that came meanwhile stays", (await notice(page)).startsWith(NOT_FOUND), await notice(page));
    await page.context().close();
  }
}

// What was true when it was said, or when the app looked, and isn't any more:
// messages, lines in a form, how far away a sighting is, the last report's
// address. And a message on screen doesn't cover what the person needs next.
if (wants("outdated")) {
  const place = (name, lat, lon, more = {}) => ({ display_name: `${name}, Philadelphia, Pennsylvania`, lat, lon, ...more });
  const FOUND = {
    elm: [place("12 Elm Street", "39.9496", "-75.1718")],
    city: [{ display_name: "Philadelphia, Pennsylvania", lat: "39.9527", lon: "-75.1635", category: "boundary", type: "administrative", place_rank: 12 }],
    nothing: [],
  };
  const visit = async ({ size = "390x844", before, options = {} } = {}) => {
    const context = await returning({ size, ...options });
    await context.route("**/api/search**", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify(FOUND[route.request().postDataJSON().q]) }),
    );
    await before?.(context);
    const page = await openPage(context);
    page.setDefaultTimeout(10000);
    page.tiles = { broken: false };
    await blockCarto(page);
    await page.route("**/*cartocdn.com/**/*.mvt*", (route) => (page.tiles.broken ? route.abort() : route.fallback()).catch(() => {}));
    await waitForMap(page);
    await page.waitForTimeout(2500);
    return page;
  };
  const search = async (page, words) => {
    await page.fill(".search input", words);
    await page.press(".search input", "Enter");
    await page.locator(".search-results button").first().click();
    await page.waitForTimeout(700);
  };
  const banner = (page, start) =>
    page
      .waitForFunction((text) => document.querySelector("#pick-help")?.textContent.startsWith(text), start, { timeout: 8000 })
      .then(() => page.waitForTimeout(550))
      .then(() => true, () => false);
  const formIsOpen = (page) => opened(page, '.modal-layer[data-kind="report"]:not([hidden]) .report-form').then(() => true, () => false);
  const tap = async (page, dx = 0, dy = 0) => {
    const { x, y } = await mapPoint(page);
    await page.mouse.click(x + dx, y + dy);
    await page.waitForTimeout(600);
  };
  const LARGE = "That's a large area.";
  // Whether the message on screen lies over an element.
  const overlaps = (page, selector) =>
    page.evaluate((wanted) => {
      const box = document.querySelector(".app > .notice");
      if (!box || getComputedStyle(box).visibility === "hidden") return false;
      const [a, b] = [box, document.querySelector(wanted)].map((element) => element.getBoundingClientRect());
      return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    }, selector);
  {
    const page = await visit({ options: { position: PHILADELPHIA } });
    await page.click(".report-button");
    await banner(page, "Tap the map");
    page.tiles.broken = true;
    await tap(page);
    const refused = await says(page, "Couldn't check this spot.", 20000);
    page.tiles.broken = false;
    await tap(page, 40, 60);
    check("A spot that was refused: the message goes once another one is fine", refused && (await banner(page, "Drag the pin")) && (await notice(page)) === "", await notice(page));
    await page.locator(".pick-banner .secondary-button").click();
    await page.waitForTimeout(900);
    for (const [how, after] of [
      ["the map is tapped instead", () => tap(page)],
      ["the report is cancelled", () => page.locator(".pick-banner .secondary-button").click()],
      ["the search is cleared", () => page.click(".search-clear")],
    ]) {
      await page.click(".report-button");
      await banner(page, "Tap the map");
      await search(page, "city");
      const said = await says(page, LARGE);
      await after();
      check(`"That's a large area" goes when ${how}`, said && (await until(async () => (await notice(page)) === "")), await notice(page));
      if (await page.locator(".pick-banner").count()) await page.locator(".pick-banner .secondary-button").click();
      await page.waitForTimeout(900);
      if (await page.inputValue(".search input")) await page.click(".search-clear");
    }
    await page.fill(".search input", "nothing");
    await page.press(".search input", "Enter");
    const none = await shows(page.locator(".search-empty"));
    await page.locator(".search input").pressSequentially(" e");
    check("\"No places found.\" goes as soon as something else is typed", none && !(await page.locator(".search-empty").count()));
    await page.click(".search-clear");

    // A report at a searched place, and then another one.
    await search(page, "elm");
    await page.click(".report-button");
    await formIsOpen(page);
    await page.locator(".report-submit").click();
    const line = page.locator(".report-actions .form-error");
    const asked = await shows(line);
    await page.locator(".report-form .choice").first().click();
    check("\"Choose what you saw.\" goes once a kind is chosen", asked && !(await line.count()) && !(await page.locator(".report-form [aria-invalid]").count()));
    const agents = page.locator(".report-form input[type=number]").first();
    await agents.fill("100000");
    await page.locator(".report-submit").click();
    const wrong = await shows(line);
    await agents.fill("2");
    check("...and so does the one about a count, once it's right", wrong && !(await line.count()) && !(await page.locator(".report-form [aria-invalid]").count()));
    await page.locator(".report-submit").click();
    await opened(page, "dialog[open]");
    await page.locator("dialog[open] .primary-button").click();
    const posted = await says(page, "Sighting posted.", 15000);
    check("After a report at a searched place, the search has ended", posted && (await page.inputValue(".search input")) === "" && !(await page.locator(".searched-place").count()));
    await page.waitForTimeout(600);
    await page.locator(".detail-card").getByRole("button", { name: either("Close", false) }).first().click();
    await page.waitForTimeout(700);
    await page.click(".report-button");
    check("...so the next report asks where, and doesn't start at the last one's address", (await banner(page, "Tap the map")) && !(await page.locator(".report-form").count()));
    await page.locator(".pick-banner .secondary-button").click();
    await page.waitForTimeout(700);
    // The other parts count the sightings.
    await page.click(".rail-reports");
    await row(page, "Market Street").filter({ hasText: "Your post" }).first().click();
    await page.locator(".detail-footer .secondary-button").click();
    await page.locator(".detail-footer .danger-button").click();
    check("(The test's own report is deleted again)", await says(page, "Sighting deleted", 10000), await notice(page));
    await page.context().close();
  }
  {
    // Farther away than 1 km, then nearer, with the card open all the time.
    const page = await visit({ size: "1280x800", options: { position: PHILADELPHIA } });
    await page.context().setGeolocation({ latitude: 40.02, longitude: -75.16511, accuracy: 20 });
    await page.waitForTimeout(1000);
    await row(page, NEAR).click();
    const far = await shows(page.locator(".detail-footer").getByText("You need to be within"));
    await page.context().setGeolocation({ ...PHILADELPHIA, accuracy: 20 });
    check("Too far away to vote, then closer: the open card lets them vote", far && (await shows(page.locator(".detail-footer .vote-up"), 15000)), await page.locator(".detail-footer").textContent());
    await page.context().setGeolocation({ latitude: 40.02, longitude: -75.16511, accuracy: 20 });
    check("...and says so when they are too far away again", await shows(page.locator(".detail-footer").getByText("You need to be within"), 15000));
    await page.context().close();
  }
  {
    // The browser said no; then the person allows it in its settings.
    const page = await visit({
      before: async (context) => {
        await device(context);
        await context.addInitScript(() => {
          window.__allowed = { state: "denied", onchange: null };
          navigator.permissions.query = async () => window.__allowed;
        });
      },
    });
    await page.click(LOCATE);
    const said = await says(page, DENIED);
    await page.evaluate(() => {
      window.__allowed.state = "granted";
      window.__allowed.onchange();
    });
    await page.evaluate((here) => window.__fix(here), PHILADELPHIA);
    check("\"ICEPik can't see your location\" goes once it can", said && (await until(async () => (await notice(page)) === "")), await notice(page));
    await page.context().close();
  }
  {
    // A new account that takes a while.
    const context = await newContext({ size: "1280x800" });
    let send;
    const held = new Promise((done) => (send = done));
    await context.route("**/auth/v1/signup**", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue().catch(() => {});
    });
    const page = await openPage(context);
    await pressAgree(page);
    await waitSetupShown(page);
    await page.waitForSelector(".starter");
    await setupTo(page, "account-choose");
    await page.locator(".setup-choice").filter({ hasText: "Create an account" }).click();
    await page.click(NEXT);
    const line = () => page.locator(".setup [role=status]").allTextContents().then((all) => all.join(""));
    const waits = (await line()).startsWith("Your anonymous account is still being set up.");
    await page.keyboard.press("Escape");
    await page.waitForSelector(SETUP, { state: "detached" });
    await page.waitForTimeout(600);
    await page.click(".report-button");
    const said = await says(page, "Your account is still being set up.");
    // The set-up message on a phone on its side: beside the rail...
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(500);
    const beside = await page.evaluate(() => {
      const [message, rail] = [".starter", ".rail"].map((what) => document.querySelector(what)?.getBoundingClientRect());
      return Boolean(message && rail) && message.left >= rail.right && message.right <= window.innerWidth;
    });
    check("On a phone on its side, the account message leaves the menu free, Settings too", beside);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(500);
    // ...and over the setup.
    page.setDefaultTimeout(10000);
    await page.locator(".panel-settings:visible, .rail-settings:visible").first().click();
    await page.click('#profile-menu [data-tab="general"]');
    await opened(page, ".modal .settings");
    await page.getByRole("button", { name: either("Open setup", true) }).click();
    await waitSetupShown(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(500);
    const free = await page.evaluate((next) => {
      const message = document.querySelector(".starter")?.getBoundingClientRect();
      return Boolean(message) && message.top > 0 && message.bottom <= document.querySelector(next).closest(".setup-actions").getBoundingClientRect().top + 1;
    }, NEXT);
    check("On a phone on its side, the account message doesn't cover the setup's buttons", free);
    send();
    check("\"Your account is still being set up\" goes once it's ready", waits && said && (await until(async () => (await notice(page)) === "")), `${waits}, ${await notice(page)}`);
    await context.close();
  }
  for (const size of ["390x844", "320x568", "844x390"]) {
    const page = await visit({ size, options: { position: PHILADELPHIA } });
    const places = async () => {
      await page.locator(".panel-settings:visible, .rail-settings:visible").first().click();
      await page.waitForTimeout(500);
      const covered = await overlaps(page, "#profile-menu");
      await page.click('#profile-menu [data-tab="places"]');
      await opened(page, ".modal .settings");
      return covered;
    };
    await places();
    await page.getByRole("button", { name: either("Set on map: Home", true) }).click();
    await banner(page, "Tap your home");
    await tap(page);
    const saved = await says(page, "Home saved");
    check(`${size}: a message doesn't cover the profile menu`, saved && !(await places()) && (await notice(page)).startsWith("Home saved"), await notice(page));
    await page.getByRole("button", { name: either("Add a place", true) }).click();
    await banner(page, "Tap");
    await tap(page);
    await page.waitForSelector(".place-form");
    const covers = [];
    for (const what of [".place-form", ".rail", ".search"]) if (await overlaps(page, what)) covers.push(what);
    const box = await page.evaluate(() => document.querySelector(".app > .notice")?.getBoundingClientRect().toJSON());
    const [width, height] = size.split("x").map(Number);
    check("...nor the form that names a place", covers.length === 0 && box && box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height, `${covers.join(", ")} ${JSON.stringify(box)}`);
    // Back in a dialog: at its bottom, above the buttons, its title in view.
    await page.locator(".place-form .secondary-button").click();
    await page.waitForTimeout(600);
    await page.locator(".panel-settings:visible, .rail-settings:visible").first().click();
    await page.click('#profile-menu [data-tab="general"]');
    await opened(page, ".modal .settings");
    const inside = async (...whats) => {
      const hit = [];
      for (const what of whats) if (await overlaps(page, what)) hit.push(what);
      const box = await page.evaluate(() => document.querySelector(".app > .notice")?.getBoundingClientRect().toJSON());
      return { fine: Boolean(box) && !hit.length && box.top >= 0 && box.bottom <= height && box.left >= 0 && box.right <= width, why: `${hit.join(", ")} ${JSON.stringify(box)}` };
    };
    const settings = await inside(".modal-head", "#settings-pane-title");
    check("In Settings a message covers neither the title nor the way back", settings.fine, settings.why);
    await page.getByRole("button", { name: either("Open setup", true) }).click();
    await waitSetupShown(page);
    const setup = await inside(".modal-head", "[data-setup-heading]", ".setup-actions");
    check("...and in the setup neither the step's title nor its buttons", setup.fine, setup.why);
    await page.context().close();
  }
}

// The card of several sightings at one spot, and the list under it.
if (wants("cards")) {
  const visit = async (size) => {
    const context = await returning({ size });
    const feed = await liveFeed(context);
    await sameSpot(context);
    const page = await openPage(context);
    await waitForMap(page);
    await until(() => feed.listening());
    await page.waitForTimeout(500);
    return { context, page, feed };
  };
  const card = (page) => page.locator(".detail-card");
  {
    const { context, page, feed } = await visit("1280x800");
    await group(page).locator(".cluster").click();
    await page.waitForSelector(".detail-card");
    check("Two sightings at one spot open one card", (await card(page).textContent()).includes("2 sightings here"));
    await page.locator(".detail-card .icon-button").first().focus();
    feed.remove(pinId(801));
    await page.waitForTimeout(500);
    const left = (await card(page).count()) ? await card(page).textContent() : "no card";
    check("One of them is taken down: the card stays with the other", left.includes("1 sighting here") && left.includes("Same spot 802"), left.slice(0, 80));
    feed.remove(pinId(802));
    const gone = await says(page, GONE);
    await page.waitForTimeout(300);
    check("Both are gone: the card closes, and a message says so", gone && !(await card(page).count()), await notice(page));
    check("...and focus goes to the map", await activeIs(page, ".leaflet-container"));
    await context.close();
  }
  {
    const { context, page } = await visit("1024x768");
    const list = page.locator("#panel-cards");
    await list.evaluate((box) => (box.scrollTop = 60));
    const before = await list.evaluate((box) => box.scrollTop);
    await group(page).focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector(".detail-card");
    await page.waitForTimeout(600);
    await page.locator(".detail-card .icon-button").first().focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector(".detail-card", { state: "detached" });
    await page.waitForTimeout(300);
    const after = await list.evaluate((box) => box.scrollTop);
    check("The card of a group closes: focus goes back to the group on the map", await activeIs(page, ".cluster-icon"), await page.evaluate(() => document.activeElement.className));
    check("...and the list is where it was", before > 0 && after === before, `${before}, then ${after}`);
    await context.close();
  }
}

// The pins and circles on the map, with the keyboard.
const PIN = ".leaflet-marker-pane .pin-icon";
// The clock that takes expired sightings away ticks every second here.
const fastClock = (context) =>
  context.addInitScript(() => {
    const real = window.setInterval;
    window.setInterval = (run, ms, ...rest) => real(run, ms === 15000 ? 1000 : ms, ...rest);
  });
// Moves the map with the mouse.
async function drag(page, dx, dy, from) {
  const { x, y } = from ?? (await mapPoint(page));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 6 });
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(700);
}
if (wants("pins")) {
  // In Philadelphia, the pins are apart.
  const visit = async ({ size, near = true, before } = {}) => {
    const context = await returning({ size, position: near ? PHILADELPHIA : null });
    await fastClock(context);
    await before?.(context);
    const page = await openPage(context);
    await waitForMap(page);
    await page.waitForTimeout(near ? 3500 : 1000);
    return page;
  };
  const keep = (locator) => locator.evaluate((pin) => void (window.__pin = pin));
  const onIt = (page) => page.evaluate(() => document.activeElement === window.__pin && window.__pin.isConnected);
  const pressed = (page) => page.evaluate(() => window.__pin.getAttribute("aria-pressed"));
  {
    const context = await returning({ position: PHILADELPHIA });
    await fastClock(context);
    const feed = await liveFeed(context);
    const page = await openPage(context);
    await waitForMap(page);
    await until(() => feed.listening());
    await page.waitForTimeout(3500);
    // The names come a moment after the pins (1.42).
    const nameless = () => page.evaluate(() => [...document.querySelectorAll(".leaflet-marker-pane :is(.pin-icon, .cluster-icon)")].filter((pin) => !pin.title).length);
    check("Every pin has its name", (await nameless()) === 0, `${await nameless()} without`);
    const pin = page.locator(PIN).nth(2);
    await pin.focus();
    await keep(pin);
    await page.waitForTimeout(2500);
    check("A pin keeps the keyboard's focus while the clock ticks", await onIt(page));
    feed.insert({
      id: pinId(900), created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 36e5).toISOString(), lat: 39.99, lng: -75.12,
      category: "other", description: null, agent_count: 1, vehicle_count: 0, location_label: "Just posted", confirm_count: 0, dispute_count: 0, photo_count: 0,
    });
    await page.locator(".report-row").filter({ hasText: "Just posted" }).waitFor();
    check("...and when a new sighting comes", await onIt(page));
    check("The new pin has a name too", (await nameless()) === 0 && (await page.locator('.pin-icon[title^="Just posted"]').count()) === 1, `${await nameless()} without`);
    await comeBack(page);
    await page.waitForTimeout(700);
    check("...and when the list is loaded again", await onIt(page));
    await page.evaluate(() => window.__pin.focus());
    await page.keyboard.press("Enter");
    const opens = await shows(page.locator(".detail-card"));
    check("Enter opens its card, focus stays on it, and it says that it is chosen", opens && (await onIt(page)) && (await pressed(page)) === "true", `card ${opens}, ${await pressed(page)}`);
    await page.locator(".detail-card .icon-button").first().focus({ timeout: 2000 }).catch(() => {});
    const inside = await activeIs(page, ".detail-card .icon-button");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    check("Closed from inside the card, focus is back on the pin", inside && (await onIt(page)) && (await pressed(page)) === "false");
    await drag(page, -60, 0);
    await page.evaluate(() => window.__pin.focus());
    await page.keyboard.press("Space");
    check("Space opens it as well, also after the map was dragged", await shows(page.locator(".detail-card"), 2000));
    await context.close();
  }
  {
    const page = await visit({ near: false });
    // Other parts can have left a sighting there.
    const all = await (await fetch("http://127.0.0.1:54321/rest/v1/sightings?select=id", { headers: { apikey: "test-anon-key" } })).json();
    const circles = await page.locator(".cluster-icon .cluster").allTextContents();
    check("The view of the whole country shows the sightings of one city as one circle", all.length >= 8 && circles.join() === String(all.length) && !(await page.locator(PIN).count()), `${circles.join()} of ${all.length} and ${await page.locator(PIN).count()} pins`);
    // The group two sightings share in one spot, or the first circle there is.
    await page.locator(".cluster-icon").first().focus().catch(() => {});
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1500);
    const apart = await page.locator(PIN).count();
    check("Enter on it zooms in to its pins, and focus is on the map", apart > 1 && (await activeIs(page, ".leaflet-container")), `${apart} pins`);
    await page.context().close();
  }
  {
    // Two sightings at the two ends of a city: as wide as the whole map, one
    // of them would be under the list.
    const page = await visit({
      near: false,
      before: (context) =>
        context.route(/\/rest\/v1\/sightings\?/, async (route) => {
          const response = await route.fetch();
          const rows = await response.json();
          await route.fulfill({ response, json: rows.slice(0, 2).map((row, i) => ({ ...row, lat: 39.95, lng: i ? -75.0 : -75.3 })) });
        }),
    });
    await page.getByRole("button", { name: either("Zoom in") }).click();
    await page.waitForTimeout(1000);
    await page.locator(".cluster-icon .cluster").click();
    await page.waitForTimeout(2500);
    const at = await page.evaluate(() => {
      const list = document.querySelector("#panel-cards").getBoundingClientRect().right;
      return { list, pins: [...document.querySelectorAll(".pin-icon .pin")].map((pin) => pin.getBoundingClientRect()).map(({ left, right }) => [left, right].map(Math.round)) };
    });
    check("A tapped circle's pins come beside the list, not under it", at.pins.length === 2 && at.pins.every(([left, right]) => left >= at.list && right <= 1280), JSON.stringify(at));
    await page.context().close();
  }
  // Tab from pin to pin, with the pins moved under the list or over an edge.
  for (const [size, dx, dy, where] of [
    ["1280x800", -430, 0, "under the list"],
    ["1280x800", 560, 0, "over the right edge"],
    ["390x844", 0, -330, "over the top edge"],
    ["390x844", 0, 520, "over the bottom edge"],
  ]) {
    const page = await visit({ size });
    await drag(page, dx, dy, size === "390x844" ? { x: 60, y: dy < 0 ? 600 : 200 } : { x: dx < 0 ? 900 : 640, y: 650 });
    await page.focus(".leaflet-container");
    const hidden = [];
    let seen = 0;
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      await page.waitForTimeout(450);
      const state = await page.evaluate(() => {
        const at = document.activeElement;
        const pin = at.closest(".leaflet-marker-pane")?.contains(at) && at.querySelector(".pin, .cluster");
        if (!pin) return null;
        const box = pin.getBoundingClientRect();
        return Boolean(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 3)?.closest(".leaflet-marker-pane"));
      });
      if (state === null) continue;
      seen++;
      if (!state) hidden.push(i);
    }
    check(`${size}: no pin takes focus where nobody can see it (${where})`, seen >= 4 && !hidden.length, `${hidden.length} of ${seen} hidden`);
    await page.context().close();
  }
  {
    const context = await returning();
    const page = await openPage(context);
    await blockCarto(page);
    await waitForMap(page);
    const map = await page.evaluate(() => {
      const { role, ariaLabel } = document.querySelector(".map");
      return { role, ariaLabel };
    });
    check("The map says what it is", map.role === "region" && map.ariaLabel === "ICEPik map", JSON.stringify(map));
    await page.click(".report-button");
    await opened(page);
    const spot = await mapPoint(page);
    await page.mouse.click(spot.x, spot.y);
    await page.waitForSelector(".pick-banner .primary-button:not([disabled])");
    const draft = await page.evaluate(() => {
      const pin = document.querySelector(".pin-draft").closest(".leaflet-marker-icon");
      return { stop: pin.tabIndex >= 0, role: pin.role, name: pin.ariaLabel ?? pin.title };
    });
    check("The pin being placed isn't a button nor a Tab stop", !draft.stop && draft.role === "img" && draft.name === "New sighting", JSON.stringify(draft));
    await context.close();
  }
}

// Every way a person moves the map. It is drawn as pictures here (no WebGL2),
// because their addresses say how close it is.
if (wants("gestures")) {
  const pictures = async (size, before) => {
    const context = await returning({ size, position: PHILADELPHIA });
    await before?.(context);
    await context.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return type === "webgl2" ? null : real.call(this, type, ...rest);
      };
    });
    await context.route("**/*cartocdn.com/**", (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
    const page = await openPage(context);
    await waitForMap(page);
    await page.waitForSelector(".leaflet-tile-loaded", { timeout: 15000 });
    // The flight to the person's city.
    await page.waitForTimeout(2500);
    return page;
  };
  // How close the map is (the largest level among its pictures), and where.
  const state = (page) =>
    page.evaluate(() => {
      const levels = [...document.querySelectorAll(".leaflet-tile-loaded")].map((tile) => Number(new URL(tile.src).pathname.match(/\/(\d+)\/\d+\/\d+/)?.[1]));
      return { level: levels.at(-1), place: getComputedStyle(document.querySelector(".leaflet-map-pane")).transform };
    });
  // What an action does: "closer", "farther", "moved" or "nothing".
  const result = async (page, act) => {
    const before = await state(page);
    await act();
    let after;
    for (let i = 0; i < 25; i++) {
      await page.waitForTimeout(100);
      after = await state(page);
      if (after.level !== before.level) break;
    }
    await page.waitForTimeout(400);
    return after.level > before.level ? "closer" : after.level < before.level ? "farther" : after.place !== before.place ? "moved" : "nothing";
  };
  const expect = async (page, what, wanted, act) => {
    const got = await result(page, act);
    check(what, got === wanted, got);
  };
  {
    const page = await pictures("1280x800");
    const at = await mapPoint(page);
    const { keyboard, mouse } = page;
    await expect(page, "Dragging with the mouse moves the map", "moved", () => drag(page, -120, 60, at));
    await expect(page, "The wheel brings it closer", "closer", async () => {
      await mouse.move(at.x, at.y);
      await mouse.wheel(0, -240);
    });
    await expect(page, "...and farther away", "farther", () => mouse.wheel(0, 240));
    await expect(page, "A double click brings it closer", "closer", async () => {
      const spot = await mapPoint(page);
      await mouse.dblclick(spot.x, spot.y);
    });
    await expect(page, "A box drawn with Shift held brings it closer", "closer", async () => {
      await keyboard.down("Shift");
      await drag(page, -90, 60, await mapPoint(page));
      await keyboard.up("Shift");
    });
    await page.focus(".leaflet-container");
    await expect(page, "The arrow keys move it", "moved", () => keyboard.press("ArrowRight"));
    await expect(page, "The − key takes it farther away", "farther", () => keyboard.press("-"));
    await expect(page, "The + key brings it closer", "closer", () => keyboard.press("+"));
    const drawn = await page.evaluate(() => ({
      credit: document.querySelector(".leaflet-control-attribution")?.textContent ?? "",
      circle: document.querySelectorAll(".leaflet-me-accuracy-pane path").length,
      pictures: document.querySelectorAll(".leaflet-tile-loaded").length,
    }));
    check("The map names its sources", /OpenStreetMap/.test(drawn.credit) && /CARTO/.test(drawn.credit), drawn.credit.length ? "other words" : "nothing");
    check("A circle shows how exact the person's position is", drawn.circle === 1, String(drawn.circle));
    await page.context().close();
  }
  {
    let feed;
    const page = await pictures("390x844", async (context) => {
      feed = await liveFeed(context);
      // Three in a row, about 100 pixels apart where the map ends up.
      await context.route(/\/rest\/v1\/sightings\?/, async (route) => {
        const response = await route.fetch();
        const rows = await response.json();
        await route.fulfill({ response, json: rows.slice(0, 3).map((row, i) => ({ ...row, lat: 39.95, lng: -75.182 + i * 0.017 })) });
      });
    });
    const touch = await page.context().newCDPSession(page);
    const { x, y } = await mapPoint(page);
    const fingers = (type, points) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([dx, dy], id) => ({ x: x + dx, y: y + dy, id })) });
    // Two fingers from one distance to another, and on to further ones.
    const pinch = async (from, to, during, back) => {
      await fingers("touchStart", [[-from, 0], [from, 0]]);
      const go = async (start, end) => {
        for (let i = 1; i <= 10; i++) {
          const now = start + ((end - start) * i) / 10;
          await fingers("touchMove", [[-now, 0], [now, 0]]);
          await page.waitForTimeout(30);
        }
      };
      await go(from, to);
      if (back) {
        await during();
        await go(to, back);
      }
      await fingers("touchEnd", []);
    };
    await expect(page, "On a phone, dragging with a finger moves the map", "moved", async () => {
      await fingers("touchStart", [[0, 0]]);
      for (let i = 1; i <= 8; i++) await fingers("touchMove", [[-10 * i, 6 * i]]);
      await fingers("touchEnd", []);
    });
    // Fingers together and back again: as close as before, so in the same groups.
    const markers = () => page.evaluate(() => [...document.querySelectorAll(".leaflet-marker-pane :is(.pin-icon, .cluster-icon)")].map((marker) => marker.title).sort());
    const apart = await markers();
    await until(() => feed.listening());
    await pinch(
      90,
      30,
      async () => {
        feed.insert({
          id: pinId(901), created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 36e5).toISOString(), lat: 41.88, lng: -87.63,
          category: "other", description: null, agent_count: 1, vehicle_count: 0, location_label: "Far away", confirm_count: 0, dispute_count: 0, photo_count: 0,
        });
        await page.waitForTimeout(400);
      },
      88,
    );
    await page.waitForTimeout(1200);
    const later = await markers();
    check("A sighting that comes while two fingers are on the map leaves the other pins apart", later.length === apart.length + 1 && apart.every((title) => later.includes(title)), `${apart.length} pins and circles, then ${later.length}`);
    await expect(page, "Two fingers moved apart bring it closer", "closer", () => pinch(20, 80));
    await expect(page, "...and together farther away", "farther", () => pinch(80, 20));
    await expect(page, "A double tap brings it closer", "closer", async () => {
      for (let i = 0; i < 2; i++) await page.touchscreen.tap(x, y);
    });
    await page.context().close();
  }
}

// Where the map goes by itself, and how.
if (wants("moves")) {
  // How many different places the map was in while it moved: one after a jump,
  // many during a flight.
  const steps = async (page, act) => {
    await page.evaluate(() => {
      const seen = (window.__seen = new Set());
      const look = () => {
        seen.add([...document.querySelectorAll(".leaflet-map-pane, .leaflet-marker-icon")].map((el) => getComputedStyle(el).transform).join());
        window.__look = requestAnimationFrame(look);
      };
      look();
    });
    await act();
    await page.waitForTimeout(2200);
    return page.evaluate(() => (cancelAnimationFrame(window.__look), window.__seen.size));
  };
  const dotAt = async (page) => {
    const dot = await page.locator(".my-location-icon").boundingBox();
    return dot && [Math.round(dot.x), Math.round(dot.y)];
  };
  for (const reducedMotion of ["reduce", "no-preference"]) {
    const still = reducedMotion === "reduce";
    const context = await returning({ reducedMotion, home: true });
    await device(context);
    const page = await openPage(context);
    await waitForMap(page);
    await asks(page, 1);
    await page.waitForTimeout(500);
    const pins = () => page.locator(".pin-icon").count();
    const went = async (what, act, there) => {
      const count = await steps(page, act);
      const arrived = await there();
      check(still ? `With reduced motion the map jumps ${what}` : `Without it, the map glides ${what}`, (still ? count <= 4 : count > 5) && arrived, `${count} steps, ${arrived ? "there" : "somewhere else"}`);
    };
    await went("to the person's city", () => page.evaluate((spot) => window.__fix(spot), PHILADELPHIA), async () => (await pins()) > 0);
    // The button puts the person's dot in the same place every time.
    await page.click(LOCATE);
    await page.waitForTimeout(2500);
    const place = await dotAt(page);
    await drag(page, -200, 120, await mapPoint(page));
    const away = await dotAt(page);
    await went("to the person, with the location button", () => page.click(LOCATE), async () => {
      const now = await dotAt(page);
      return Math.hypot(now[0] - place[0], now[1] - place[1]) < 5 && Math.hypot(now[0] - away[0], now[1] - away[1]) > 100;
    });
    for (let i = 0; i < 4; i++) {
      await page.locator(".map-control-group .map-control").last().click();
      await page.waitForTimeout(350);
    }
    const before = await pins();
    await went("to the pins of a circle", () => page.locator(".cluster-icon .cluster").first().click(), async () => (await pins()) > before);
    await context.close();
  }
  // One sighting in each of six cities.
  const sixCities = async (size) => {
    const context = await returning({ size });
    await device(context);
    await context.route(/\/rest\/v1\/sightings\?/, async (route) => {
      const response = await route.fetch();
      const rows = await response.json();
      const cities = [[39.95, -75.17], [40.71, -74.01], [40.22, -74.76], [39.74, -75.54], [39.29, -76.61], [38.91, -77.04]];
      await route.fulfill({ response, json: rows.slice(0, 6).map((row, i) => ({ ...row, lat: cities[i][0], lng: cities[i][1] })) });
    });
    const page = await openPage(context);
    await waitForMap(page);
    await asks(page, 1);
    await page.waitForTimeout(500);
    return { context, page };
  };
  for (const size of ["1280x800", "390x844"]) {
    // Their circle, pressed on the way to the person's city: the map must not
    // end up between the cities, where nothing is.
    for (const after of [500, 1000]) {
      const { context, page } = await sixCities(size);
      await page.evaluate((spot) => window.__fix(spot), PHILADELPHIA);
      await page.waitForTimeout(after);
      const pressed = await page.evaluate(() => {
        const circle = document.querySelector(".cluster-icon .cluster");
        if (!circle) return { says: "nothing", x: 0, y: 0 };
        const { x, y, width, height } = circle.getBoundingClientRect();
        return { says: circle.textContent, x: x + width / 2, y: y + height / 2 };
      });
      await page.mouse.click(pressed.x, pressed.y);
      await page.waitForTimeout(2500);
      const seen = await page.evaluate(() => {
        const inside = (element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return document.elementFromPoint(x + width / 2, y + height / 2)?.closest(".leaflet-marker-pane");
        };
        const circles = [...document.querySelectorAll(".cluster-icon .cluster")].filter(inside);
        return circles.reduce((sum, { textContent }) => sum + Number(textContent), [...document.querySelectorAll(".pin-icon .pin")].filter(inside).length);
      });
      check(`${size}: the circle of six cities pressed ${after} ms into the flight to the person's city shows all six`, pressed.says === "6" && seen === 6, `${pressed.says} pressed, ${seen} on the map`);
      await context.close();
    }
  }
  for (const size of ["1280x800", "390x844"]) {
    // A drag ends the flight to the person's city in the middle, at a zoom of
    // its own: the pins must be apart as they are at that zoom.
    const { context, page } = await sixCities(size);
    const from = await mapPoint(page);
    await page.evaluate((spot) => window.__fix(spot), PHILADELPHIA);
    await page.waitForTimeout(900);
    await drag(page, -30, 25, from);
    await page.waitForTimeout(1000);
    const [pins, circles] = [await page.locator(".pin-icon").count(), await page.locator(".cluster-icon").count()];
    check(`${size}: a drag that ends the flight to the person's city leaves the sightings of six cities apart`, pins === 6 && !circles, `${pins} pins, ${circles} circles`);
    await context.close();
  }
  {
    // Guam lies west of the date line: dragged there, the map must not end up
    // in a second world, beside the sightings of the first.
    const context = await returning({ size: "1040x800" });
    await context.route(/\/rest\/v1\/sightings\?/, async (route) => {
      const response = await route.fetch();
      const rows = await response.json();
      await route.fulfill({ response, json: [...rows, { ...rows[1], lat: 13.45, lng: 144.78, id: pinId(810), location_label: "On Guam" }] });
    });
    const page = await openPage(context);
    await waitForMap(page);
    for (let i = 0; i < 3; i++) {
      await page.locator(".map-control-group .map-control").last().click();
      await page.waitForTimeout(400);
    }
    const map = await page.locator(".map").boundingBox();
    const middle = { x: map.x + map.width / 2, y: map.y + map.height / 2 };
    // 117 degrees of longitude and 24 of latitude, at the lowest zoom.
    for (const [dx, dy] of [[330, 0], [330, -140]]) await drag(page, dx, dy, { x: middle.x - 200, y: middle.y + 60 });
    const nearby = await page.locator(".report-list").textContent();
    check("Dragged west to Guam, the list has the sightings there", nearby.includes("On Guam"), nearby.slice(0, 60));
    await page.click(".rail-settings");
    await page.click('#profile-menu [data-tab="places"]');
    await opened(page);
    await page.click('.settings button:text-is("Set on map")');
    await opened(page, ".pick-banner");
    await page.focus(".leaflet-container");
    await page.keyboard.press("Enter");
    await until(async () => Boolean(await stored(page, "icepik.places")), 4000);
    const { home } = JSON.parse((await stored(page, "icepik.places")) ?? "{}");
    check("...and a place chosen there is stored where it is", home?.lng > 100 && home.lng < 180, home ? (home.lng < -180 ? "a turn too far west" : "somewhere else") : "not stored");
    await context.close();
  }
}

// The map stays on the places ICEPik covers: out at sea it glides back.
if (wants("sea")) {
  for (const [size, step] of [["1280x800", 220], ["390x844", 130]]) {
    const context = await returning({ size });
    const page = await openPage(context);
    await waitForMap(page);
    // The outline of those places has come.
    await page.waitForTimeout(2500);
    const at = () => page.evaluate(() => Math.round(document.querySelector(".leaflet-marker-icon .cluster").getBoundingClientRect().left));
    // How far the map went with the mouse, and how far it came back by itself.
    const pull = async (dx) => {
      const { x, y } = await mapPoint(page);
      const from = await at();
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx / 2, y, { steps: 5 });
      await page.mouse.move(x + dx, y, { steps: 5 });
      await page.waitForTimeout(150);
      const there = await at();
      await page.mouse.up();
      await page.waitForTimeout(1300);
      return { went: from - there, back: (await at()) - there };
    };
    const land = await pull(-40);
    check(`${size}: over land the map stays where it was dragged`, Math.abs(land.went - 40) < 4 && Math.abs(land.back) < 3, JSON.stringify(land));
    const sea = [];
    while (sea.length < 6 && !(sea.at(-1)?.back > 20)) sea.push(await pull(-step));
    check("...and out at sea it glides back", sea.at(-1).back > 20 && sea.at(-1).back <= step + 3, JSON.stringify(sea));
    const again = await pull(-step);
    check("...each time", again.back > 20 && Math.abs(again.went - again.back) < 60, JSON.stringify(again));
    await context.close();
  }
}

// What the map draws, and when.
if (wants("drawing")) {
  {
    // Opened in a background tab: a page nobody looks at draws nothing, so
    // the picture can't be late there. The limit is a second here.
    const context = await returning();
    await context.route("**/*cartocdn.com/**", (route) => (new URL(route.request().url()).pathname.endsWith("style.json") ? undefined : route.abort()));
    await context.addInitScript(() => {
      const real = window.setTimeout;
      window.setTimeout = (run, ms, ...rest) => real(run, ms === 12000 ? 1000 : ms, ...rest);
      let hidden = true;
      Object.defineProperty(document, "hidden", { get: () => hidden });
      Object.defineProperty(document, "visibilityState", { get: () => (hidden ? "hidden" : "visible") });
      window.__look = () => {
        hidden = false;
        document.dispatchEvent(new Event("visibilitychange"));
      };
    });
    const page = await openPage(context);
    await waitForMap(page);
    const own = () => page.locator(".leaflet-gl-layer").count();
    await until(async () => (await own()) === 1, 10000);
    await page.waitForTimeout(2500);
    check("In a background tab, the map keeps waiting for its own picture", (await own()) === 1);
    await page.evaluate(() => window.__look());
    const kept = await own();
    check("...and once somebody looks, the simpler one comes if its own doesn't", kept === 1 && (await until(async () => (await own()) === 0, 5000)), `${kept} at first`);
    await context.close();
  }
  {
    const context = await returning({ home: true });
    const page = await openPage(context);
    await blockCarto(page);
    await waitForMap(page);
    await page.click(".rail-settings");
    await opened(page, "#profile-menu");
    await page.click('#profile-menu [data-tab="places"]');
    await opened(page);
    await page.getByRole("button", { name: either("Add a place") }).click();
    await opened(page, ".pick-banner");
    const spot = await mapPoint(page);
    await page.mouse.click(spot.x, spot.y);
    await opened(page, ".place-form input");
    await page.evaluate(() => (window.__places = [...document.querySelectorAll(".saved-place-icon")]));
    await page.locator(".place-form input").pressSequentially("Aunt");
    const same = await page.evaluate(() => ({ count: window.__places.length, same: window.__places.every((place) => place.isConnected) }));
    check("Typing a place's name leaves the places on the map alone", same.count === 2 && same.same, JSON.stringify(same));
    await context.close();
  }
}

// The search: Escape, answers that come late, and what a cancelled report puts
// back.
if (wants("search")) {
  const place = (name, lat, lon) => ({ place_id: name.length, display_name: `${name}, Philadelphia, Pennsylvania`, lat, lon });
  const SQUARES = [place("Rittenhouse Square", "39.9496", "-75.1718"), place("Rittenhouse Square Drive", "39.9490", "-75.1710")];
  // What is typed says what comes back, and when: a promise is waited for.
  const visit = async (size, answers) => {
    const context = await returning({ size });
    await context.route("**/api/search**", async (route) => {
      const answer = await answers[route.request().postDataJSON().q];
      await route.fulfill(answer ? { contentType: "application/json", body: JSON.stringify(answer) } : { status: 503, body: "" }).catch(() => {});
    });
    const page = await openPage(context);
    await blockCarto(page);
    await waitForMap(page);
    return page;
  };
  const type = async (page, words) => {
    await page.fill(".search input", words);
    await page.press(".search input", "Enter");
  };
  const state = (page) =>
    page.evaluate(() => ({
      words: document.querySelector(".search input").value,
      results: [...document.querySelectorAll(".search-results button")].map((button) => button.textContent.split(",")[0]).join("+"),
      line: document.querySelector(".search-empty")?.textContent ?? "",
      waiting: Boolean(document.querySelector(".search-status")),
      place: document.querySelectorAll(".searched-place").length,
      inBox: document.activeElement === document.querySelector(".search input"),
    }));
  const is = async (page, what, wanted) => {
    const now = await state(page);
    check(what, Object.entries(wanted).every(([key, value]) => now[key] === value), JSON.stringify(now));
  };
  const BOTH = "Rittenhouse Square+Rittenhouse Square Drive";
  const later = () => {
    let send;
    const answer = new Promise((done) => (send = done));
    return { answer, send };
  };
  {
    const slow = later();
    const page = await visit("1280x800", { slow: slow.answer, square: SQUARES, market: [place("Market Street", "39.9516", "-75.1650")], nothing: [], broken: null });
    await type(page, "slow");
    await page.waitForSelector(".search-status");
    await page.keyboard.press("Escape");
    await is(page, "Escape while a search is under way ends it, and keeps the words", { words: "slow", waiting: false, inBox: true });
    await type(page, "slow");
    await page.waitForSelector(".search-status");
    await type(page, "square");
    await page.waitForSelector(".search-results button");
    slow.send([place("Too late", "39.95", "-75.16")]);
    await page.waitForTimeout(600);
    await is(page, "Answers that come late don't show", { words: "square", results: BOTH, waiting: false });
    const held = later();
    await page.route("**/api/search**", async (route) => {
      await held.answer;
      await route.fallback();
    });
    await type(page, "market");
    await page.waitForSelector(".search-status");
    await is(page, "The results from before stay until the new ones are there", { results: BOTH, waiting: true });
    held.send();
    await page.waitForFunction(() => document.querySelectorAll(".search-results button").length === 1);
    await is(page, "...and then make room", { results: "Market Street", waiting: false });
    await type(page, "nothing");
    await page.waitForFunction(() => !document.querySelector(".search-status") && !document.querySelector(".search-results button"));
    await is(page, "A search that finds nothing says so", { line: "No places found.", results: "" });
    await type(page, "broken");
    await page.waitForFunction((line) => ![line, undefined].includes(document.querySelector(".search-empty")?.textContent), "No places found.");
    check("...and one that fails says that", (await state(page)).line.length > 20, (await state(page)).line);
    await page.keyboard.press("Escape");
    await is(page, "Escape closes that line, and keeps the words", { line: "", words: "broken", inBox: true });
    await type(page, "square");
    await page.locator(".search-results button").first().focus();
    await page.keyboard.press("Escape");
    await is(page, "Escape in the results closes them, with focus back in the box", { results: "", words: "square", inBox: true });
    await type(page, "square");
    await page.locator(".search-results button").first().focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(800);
    await is(page, "A result chosen with the keyboard: the place is on the map, and focus in the box", { results: "", words: SQUARES[0].display_name, place: 1, inBox: true });
    await page.keyboard.press("Escape");
    await is(page, "The next Escape ends the search", { words: "", place: 0, inBox: true });
    await type(page, "square");
    await page.waitForSelector(".search-results button");
    const { x, y } = await mapPoint(page);
    await page.mouse.click(x, y);
    await is(page, "A click elsewhere closes the results, and keeps the words", { results: "", words: "square" });
    await type(page, "square");
    await page.waitForSelector(".search-results button");
    for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
    await is(page, "...as does the Tab key, once it is out of them", { results: "", inBox: false });
    await type(page, "square");
    await page.locator(".search-results button").first().click();
    await page.fill(".search input", "");
    await page.waitForTimeout(300);
    await is(page, "With the box emptied, the place leaves the map", { words: "", place: 0 });
    await page.context().close();
  }
  for (const size of ["1280x800", "390x844"]) {
    const phone = size === "390x844";
    const page = await visit(size, { square: SQUARES });
    if (phone) {
      await page.click('[data-tab-bar="reports"], .rail-reports');
      await page.waitForTimeout(600);
    }
    await type(page, "square");
    await page.waitForSelector(".search-results button");
    if (phone) {
      for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
      await is(page, `${size}: in the Reports sheet, the results stay when focus goes on`, { results: BOTH });
    }
    await page.locator(".search-results button").first().click();
    if (phone) await page.click(".rail-home");
    await page.waitForTimeout(1200);
    const where = () => page.evaluate(() => [...document.querySelectorAll(".searched-place")].map((mark) => mark.getBoundingClientRect()).map(({ left, top }) => `${Math.round(left)},${Math.round(top)}`).join());
    const before = await where();
    await page.click(".report-button");
    const form = await page.waitForSelector(".modal .report-form", { timeout: 15000 }).then(() => true, () => false);
    await page.waitForTimeout(700);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal .report-form", { state: "detached", timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await is(page, `${size}: a cancelled report puts the search back`, { words: SQUARES[0].display_name, place: 1, results: "" });
    const [ax, ay] = before.split(",").map(Number);
    const after = await where();
    const [bx, by] = after.split(",").map(Number);
    check(`${size}: ...and the map where it was`, form && Math.abs(ax - bx) < 3 && Math.abs(ay - by) < 3, `form ${form}, ${ax - bx} and ${ay - by} px off`);
    await page.context().close();
  }
}

// A report's spot: choosing it, checks that overtake each other, moving the
// pin, going back, and Cancel.
if (wants("spot")) {
  const PLACES = {
    square: { place_id: 1, display_name: "Rittenhouse Square, Philadelphia, Pennsylvania", lat: "39.9496", lon: "-75.1718" },
    market: { place_id: 2, display_name: "Market Street, Philadelphia, Pennsylvania", lat: "39.9626", lon: "-75.2100" },
    // Not searched for before in their check: no map data is here yet.
    north: { place_id: 4, display_name: "Lehigh Avenue, Philadelphia, Pennsylvania", lat: "39.9920", lon: "-75.1300" },
    south: { place_id: 5, display_name: "Snyder Avenue, Philadelphia, Pennsylvania", lat: "39.9230", lon: "-75.1650" },
    city: { place_id: 3, display_name: "Philadelphia, Pennsylvania", lat: "39.9527", lon: "-75.1635", category: "boundary", type: "administrative", place_rank: 12 },
  };
  // tiles.held: the map data a spot is checked with waits for tiles.go().
  // tiles.broken: it can't be downloaded.
  const visit = async (size) => {
    const context = await returning({ size, position: PHILADELPHIA });
    await context.route("**/api/search**", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify([PLACES[route.request().postDataJSON().q]]) }),
    );
    const page = await openPage(context);
    const tiles = { held: null, broken: false, asked: 0 };
    await blockCarto(page);
    await page.route("**/*cartocdn.com/**/*.mvt*", async (route) => {
      tiles.asked++;
      await tiles.held;
      await (tiles.broken ? route.abort() : route.fallback()).catch(() => {});
    });
    tiles.hold = () => (tiles.held = new Promise((done) => (tiles.go = done)));
    await waitForMap(page);
    // The map has gone to the person's city.
    await page.waitForTimeout(2500);
    return { page, tiles };
  };
  const search = async (page, name = "square") => {
    await page.fill(".search input", name);
    await page.press(".search input", "Enter");
    await page.locator(".search-results button").first().click();
    await page.waitForTimeout(1200);
  };
  const banner = (page) => page.evaluate(() => document.querySelector("#pick-help")?.firstChild.textContent ?? "");
  const waitBanner = async (page, start) => {
    const came = await page
      .waitForFunction((text) => document.querySelector("#pick-help")?.textContent.startsWith(text), start, { timeout: 8000 })
      .then(() => true, () => false);
    // Presses right after something opened are ignored (lib/double-press.ts).
    await page.waitForTimeout(550);
    return came;
  };
  const DRAG = "Drag the pin";
  const CHECKING = "Checking the spot";
  // Where the tip of something is on the screen: the report's pin, or the mark
  // of the searched place.
  const at = (page, selector) =>
    page.evaluate((wanted) => {
      const element = document.querySelector(wanted)?.closest(".leaflet-marker-icon");
      if (!element) return null;
      const { left, top } = element.getBoundingClientRect();
      return { x: Math.round(left), y: Math.round(top) };
    }, selector);
  const PIN = ".pin-draft";
  const PLACE = ".searched-place > *, .searched-place";
  const apart = (a, b) => (a && b ? Math.round(Math.hypot(a.x - b.x, a.y - b.y)) : -1);
  // How far the pin is from the searched place.
  const fromPlace = async (page) => apart(await at(page, PIN), await at(page, PLACE));
  const form = (page, timeout = 8000) => page.waitForSelector('.modal-layer[data-kind="report"]:not([hidden]) .report-form', { timeout }).then(() => page.waitForTimeout(550).then(() => true), () => false);
  const formShown = (page) => page.locator('.modal-layer[data-kind="report"]:not([hidden])').count().then(Boolean);
  const button = (page, name) => page.getByRole("button", { name: either(name, true) });
  const settled = (page) => page.waitForTimeout(900);
  const firstPin = (page) => at(page, ".leaflet-marker-icon .pin:not(.pin-draft), .leaflet-marker-icon .cluster");

  for (const size of ["1280x800", "390x844"]) {
    const { page, tiles } = await visit(size);
    const before = await firstPin(page);
    await page.click(".report-button");
    check(`${size}: "Submit a report" asks for a tap on the map`, await waitBanner(page, "Tap the map"), await banner(page));
    check("...and the map has focus, ready for Enter", await activeIs(page, ".leaflet-container"));
    const spot = await mapPoint(page);
    await page.mouse.click(spot.x, spot.y);
    const placed = await waitBanner(page, DRAG);
    await settled(page);
    const middle = await at(page, PIN);
    check("...a tap puts the pin there, in the middle of the free part of the map", placed && middle !== null, `${JSON.stringify(middle)}, ${await banner(page)}, ${await notice(page)}, ${tiles.asked} asked`);
    // Somewhere else, where the map data isn't here yet: two taps, and both
    // answers come after the second.
    await drag(page, size === "390x844" ? -300 : -500, 0, spot);
    await drag(page, size === "390x844" ? -300 : -500, 0, spot);
    await drag(page, size === "390x844" ? -300 : -500, 0, spot);
    const asked = tiles.asked;
    tiles.hold();
    await page.mouse.click(spot.x, spot.y);
    await waitBanner(page, CHECKING);
    await settled(page);
    // The map stays: this spot is in view.
    const second = { x: middle.x - 90, y: middle.y + 120 };
    await page.mouse.click(second.x, second.y);
    await settled(page);
    const during = await banner(page);
    tiles.go();
    await waitBanner(page, DRAG);
    await settled(page);
    const later = await at(page, PIN);
    check("A second tap overtakes the first, still being checked: the pin goes to the second", during.startsWith(CHECKING) && tiles.asked > asked && apart(later, second) < 25, `${during}, ${tiles.asked - asked} asked, ${apart(later, second)} px from the second tap`);
    // No answer: a message, and the pin stays where it was.
    for (let i = 0; i < 3; i++) await drag(page, 0, size === "390x844" ? -250 : -300, spot);
    const where = await at(page, PIN);
    tiles.broken = true;
    await page.mouse.click(spot.x, spot.y);
    const said = await says(page, "Couldn't check this spot.", 20000);
    await settled(page);
    const pin = await at(page, PIN);
    check("A spot that can't be checked: a message says so, and the pin stays where it was", said && pin !== null && apart(pin, where) < 3 && (await banner(page)).startsWith(DRAG), `${said}, ${JSON.stringify([where, pin])}, ${await banner(page)}`);
    tiles.broken = false;
    await button(page, "Use this spot").click();
    check("...and can still be used", await form(page));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1500);
    check("Escape in the form ends the report", !(await formShown(page)) && (await at(page, PIN)) === null && !(await banner(page)));
    const after = await firstPin(page);
    check("...and the map is where it was before", apart(before, after) >= 0 && apart(before, after) < 4, `${apart(before, after)} px off`);
    check("...with focus on the button that started it", await activeIs(page, ".report-button"));
    await page.waitForTimeout(550);
    await page.click(".report-button");
    await waitBanner(page, "Tap the map");
    await button(page, "Cancel").click();
    await page.waitForTimeout(500);
    check("The banner's Cancel ends it too, with focus on that button", !(await banner(page)) && (await activeIs(page, ".report-button")));
    await page.context().close();
  }
  for (const size of ["1280x800", "390x844"]) {
    const { page, tiles } = await visit(size);
    await search(page);
    // Stopped while the spot near the searched place is being checked.
    tiles.hold();
    await page.click(".report-button");
    await page.waitForTimeout(700);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    tiles.go();
    await page.waitForTimeout(1200);
    check(`${size}: Escape while the spot near a searched place is checked: no form opens`, !(await formShown(page)) && (await at(page, PIN)) === null);
    await page.click(".report-button");
    check("...and the next press opens it", await form(page));
    await settled(page);
    const start = await fromPlace(page);
    check("...with the pin at the searched place", start >= 0 && start < 30, `${start} px`);
    await button(page, "Move pin").click();
    await waitBanner(page, DRAG);
    check('"Move pin": the form steps aside, and the pin can be moved', !(await formShown(page)) && (await button(page, "Back to the form").isVisible()));
    const spot = await mapPoint(page);
    await page.mouse.click(spot.x, spot.y);
    await page.waitForTimeout(200);
    await waitBanner(page, DRAG);
    await settled(page);
    const moved = await fromPlace(page);
    check("...to where the map is tapped", moved > 60, `${moved} px`);
    await button(page, "Use this spot").click();
    await form(page);
    await page.waitForTimeout(600);
    await button(page, "Move pin").click();
    await waitBanner(page, DRAG);
    // Away from there, with the answer still to come.
    for (let i = 0; i < 3; i++) await drag(page, size === "390x844" ? -300 : -500, 0, await mapPoint(page));
    tiles.hold();
    const away = await mapPoint(page);
    await page.mouse.click(away.x, away.y);
    await waitBanner(page, CHECKING);
    await button(page, "Back to the form").click();
    await form(page);
    tiles.go();
    await page.waitForTimeout(1200);
    const kept = await fromPlace(page);
    check('"Back to the form" drops a spot still being checked: the pin is where it was', (await formShown(page)) && Math.abs(kept - moved) <= 2, `${kept} px, before ${moved}`);
    await page.getByRole("button", { name: /^Move the pin back to the searched place/ }).click();
    await page.waitForTimeout(600);
    const returned = await fromPlace(page);
    check("The form's search button puts the pin back at the searched place", returned === start, `${returned} px, first ${start}`);
    await page.locator(".report-form").getByRole("button", { name: either("Cancel", true) }).click();
    await page.waitForTimeout(1200);
    check("Cancel ends the report", !(await formShown(page)) && (await at(page, PIN)) === null);
    // Another place is chosen while the spot near the first is checked.
    await search(page, "market");
    tiles.hold();
    await page.waitForTimeout(550);
    await page.click(".report-button");
    await page.waitForTimeout(500);
    await search(page, "square");
    tiles.go();
    await page.waitForTimeout(1500);
    check("Another place searched for meanwhile: no form opens for the first", !(await formShown(page)) && (await at(page, PIN)) === null);
    await page.context().close();
  }
  // Searched for only once the map waits for the spot.
  for (const size of ["1280x800", "390x844"]) {
    const { page, tiles } = await visit(size);
    const start = async () => {
      await page.click(".report-button");
      return waitBanner(page, "Tap the map");
    };
    const searchedName = () => page.locator(".spot-searched-name").textContent({ timeout: 1000 }).catch(() => "");
    await start();
    await search(page);
    const placed = await waitBanner(page, DRAG);
    await settled(page);
    const first = await fromPlace(page);
    check(`${size}: a place searched for while a report waits for its spot: the pin goes there`, placed && first >= 0 && first < 30, `${first} px, ${await banner(page)}`);
    check("...and the form waits for \"Use this spot\"", !(await formShown(page)) && (await button(page, "Use this spot").isEnabled()));
    await button(page, "Use this spot").click();
    check("...then names the place", (await form(page)) && (await searchedName()).includes("Rittenhouse Square"), await searchedName());
    await button(page, "Move pin").click();
    await waitBanner(page, DRAG);
    await search(page, "market");
    await waitBanner(page, DRAG);
    await settled(page);
    const second = await fromPlace(page);
    check('"Move pin", then another search: the pin goes to that place', second >= 0 && second < 30, `${second} px`);
    await button(page, "Use this spot").click();
    await form(page);
    check("...and the form names that one", (await searchedName()).includes("Market Street"), await searchedName());
    const label = page.locator('.report-form input:not([type="radio"]):not([type="number"]):not([type="file"])').first();
    await label.fill("My own words");
    await button(page, "Move pin").click();
    await waitBanner(page, DRAG);
    const near = await at(page, PIN);
    await page.mouse.click(near.x + 60, near.y);
    await page.waitForTimeout(200);
    await waitBanner(page, DRAG);
    await button(page, "Use this spot").click();
    await form(page);
    check("A location typed in the form stays when the pin is moved by hand", (await label.inputValue()) === "My own words", await label.inputValue());
    await button(page, "Move pin").click();
    await waitBanner(page, DRAG);
    await search(page);
    await waitBanner(page, DRAG);
    await button(page, "Use this spot").click();
    await form(page);
    check("...but not when another place is searched for: the street there fills the box", await until(async () => (await label.inputValue()) === "Market Street"), await label.inputValue());
    await page.locator(".report-form").getByRole("button", { name: either("Cancel", true) }).click();
    await page.waitForTimeout(1200);
    check("Cancel puts the search box back as it was", !(await formShown(page)) && (await at(page, PIN)) === null && (await page.inputValue(".search input")) === "");

    // A city: too vague for a pin.
    await start();
    await search(page, "city");
    check("A whole city: a message, and no pin", (await says(page, "That's a large area.", 8000)) && (await at(page, PIN)) === null && (await banner(page)).startsWith("Tap the map"), await banner(page));
    // A tap while the searched place is still being checked.
    tiles.hold();
    await search(page, "north");
    const waited = (await banner(page)).startsWith(CHECKING);
    const tap = await mapPoint(page);
    await page.mouse.click(tap.x, tap.y);
    await page.waitForTimeout(300);
    tiles.go();
    await waitBanner(page, DRAG);
    await settled(page);
    const tapped = await fromPlace(page);
    check("A tap overtakes a searched place still being checked", waited && tapped > 60, `${tapped} px from the place`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1200);
    // Cancelled while it is checked.
    await start();
    tiles.hold();
    await search(page, "south");
    const busy = (await banner(page)).startsWith(CHECKING);
    await page.locator(".pick-banner .secondary-button").click();
    tiles.go();
    await page.waitForTimeout(1500);
    check("Cancel while it is checked: no pin comes later", busy && (await at(page, PIN)) === null && !(await banner(page)) && !(await formShown(page)));
    await page.context().close();
  }
}

// The second press of a double press, on what has just opened under it. Each
// press counts as the first, as on iPhones.
if (wants("twice")) {
  const twice = async (page, x, y, wait = 120) => {
    await page.mouse.click(x, y);
    await page.waitForTimeout(wait);
    await page.mouse.click(x, y);
  };
  const middle = async (page, selector) => {
    const box = await page.locator(selector).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const visit = async (size, options = {}) => {
    const page = await openPage(await returning({ size, ...options }));
    await waitForMap(page);
    // Every dialog's code is here: it opens at once.
    await page.waitForTimeout(2500);
    return page;
  };
  const picking = (page) => page.locator(".pick-banner").count().then(Boolean);
  const dialog = (page) => page.locator(".modal-layer .modal").count().then(Boolean);
  for (const size of ["390x844", "820x1180", "1280x800"]) {
    const page = await visit(size);
    const [x, y] = await middle(page, ".report-button");
    await twice(page, x, y);
    await page.waitForTimeout(1500);
    check(`${size}: "Submit a report" pressed twice waits for the spot, once`, (await picking(page)) && !(await dialog(page)) && !(await notice(page)), `${await picking(page)}, ${await notice(page)}`);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".pick-banner", { state: "detached" });
    await page.click(".report-button");
    await page.waitForSelector(".pick-banner");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    check(`${size}: Escape right after it stops it at once`, !(await picking(page)));
    await page.waitForTimeout(550);
    await page.click(".report-button");
    await page.waitForSelector(".pick-banner");
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(200);
    check(`${size}: ...and so does Back`, !(await picking(page)) && (await page.locator(".report-button").count()) === 1);
    await page.waitForTimeout(550);
    await page.click(".report-button");
    await page.waitForSelector(".pick-banner");
    await page.waitForTimeout(600);
    await page.click(".pick-banner .secondary-button");
    await page.waitForTimeout(200);
    check(`${size}: Cancel works after half a second`, !(await picking(page)));
    await page.context().close();
  }
  for (const size of ["820x1180", "1280x800"]) {
    const page = await visit(size);
    const [x, y] = await middle(page, ".rail-rights");
    await twice(page, x, y);
    await page.waitForTimeout(500);
    check(`${size}: Know Your Rights pressed twice stays open`, await dialog(page));
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal-layer .modal", { state: "detached" });
    await page.mouse.click(x, y);
    await page.waitForTimeout(700);
    await page.mouse.click(x, y);
    await page.waitForTimeout(500);
    check(`${size}: ...and a press beside it after half a second closes it`, !(await dialog(page)));
    await page.click(".rail-settings");
    await twice(page, ...(await middle(page, '#profile-menu [data-tab="general"]')));
    await page.waitForTimeout(500);
    check(`${size}: Settings opened with two presses stays open`, (await page.locator(".modal .settings").count()) === 1);
    await page.context().close();
  }
  {
    const context = await returning({ size: "390x844" });
    // English is picked, so "Same as this device", which comes up under the
    // finger, would change the choice.
    await context.addInitScript(() => localStorage.setItem("icepik.language", "en"));
    const page = await openPage(context);
    await waitForMap(page);
    await page.waitForTimeout(2500);
    await page.click(".panel-settings");
    const [x, y] = await middle(page, '#profile-menu [data-tab="general"]');
    await twice(page, x, y);
    await page.waitForTimeout(500);
    const language = () => page.evaluate(() => localStorage.getItem("icepik.language"));
    check("390x844: General pressed twice opens it, and changes no setting", (await page.locator(".modal .settings").count()) === 1 && (await language()) === "en", String(await language()));
    await page.waitForTimeout(600);
    await page.mouse.click(x, y);
    await page.waitForTimeout(300);
    check("390x844: ...and the choice under it works after half a second", (await language()) !== "en", String(await language()));
    await context.close();
  }
  // What comes back is held back too: the form after its pin was moved, and the
  // setup after a place was chosen.
  {
    const page = await openPage(await returning({ size: "1280x800", position: PHILADELPHIA }));
    await blockCarto(page);
    await waitForMap(page);
    await page.waitForTimeout(3500);
    const posts = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && (request.postData() ?? "").includes('"category"')) posts.push(1);
    });
    const spot = await mapPoint(page);
    await page.click(".report-button");
    await opened(page);
    const ready = () => page.waitForFunction(() => document.querySelector(".pick-banner .primary-button:not([disabled])") && document.querySelector("#pick-help").textContent.startsWith("Drag"), null, { timeout: 20000 });
    await page.mouse.click(spot.x, spot.y);
    await ready();
    await page.click(".pick-banner .primary-button");
    await opened(page, ".modal .report-form");
    await page.locator(".modal .choice").first().click();
    const form = () => page.locator(".modal .report-form").count().then(Boolean);
    const chosen = () => page.locator(".modal .choice input:checked").count();
    for (const [name, selector] of [["Back to the form", ".secondary-button"], ["Use this spot", ".primary-button"]]) {
      await page.getByRole("button", { name: "Move pin" }).click();
      await opened(page, ".pick-banner");
      await ready();
      // Over all of the button: the form's own buttons are under a part of it.
      const box = await page.locator(`.pick-banner ${selector}`).boundingBox();
      await twice(page, box.x + box.width * 0.6, box.y + box.height / 2);
      await page.waitForTimeout(1500);
      check(`"${name}" pressed twice neither posts the report nor throws it away`, (await form()) && !posts.length && (await chosen()) === 1, `form ${await form()}, ${posts.length} posted`);
      if (!(await form())) break;
    }
    await page.context().close();
  }
  for (const size of ["390x844", "1280x800"]) {
    const page = await visit(size);
    await page.click(size === "390x844" ? ".panel-settings" : ".rail-settings");
    await page.click('#profile-menu [data-tab="places"]');
    await opened(page);
    const set = page.locator('.settings button:text-is("Set on map")').first();
    await set.scrollIntoViewIfNeeded();
    const box = await set.boundingBox();
    await twice(page, box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(1500);
    const saved = Boolean(await stored(page, "icepik.places"));
    check(`${size}: "Set on map" pressed twice waits for the spot, and saves none`, (await picking(page)) && !saved, `${await picking(page)}, ${saved ? "saved" : "not saved"}`);
    await page.context().close();
  }
  for (const size of ["390x844", "1280x800"]) {
    const page = await firstVisit({ size });
    await waitSetupShown(page);
    await toStep(page, "Places");
    await setupTo(page, "places-list");
    await page.click('[data-setup-pick="home"]');
    await waitSetupAway(page);
    await page.waitForTimeout(600);
    // A place on the map where one of the setup's buttons is when it is back.
    const spot = await page.evaluate(() => {
      const layer = document.querySelector('.modal-layer[data-kind="setup"]');
      layer.hidden = false;
      const middles = [...layer.querySelectorAll("button")].map((button) => button.getBoundingClientRect()).filter(({ width }) => width).map(({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 }));
      layer.hidden = true;
      return middles.find(({ x, y }) => {
        const there = document.elementFromPoint(x, y);
        return there?.closest(".leaflet-container") && !there.closest(".leaflet-marker-icon, .leaflet-control");
      });
    });
    const step = await progress(page);
    await twice(page, spot.x, spot.y);
    await page.waitForTimeout(1500);
    const now = await page.evaluate(() => ({ shown: !document.querySelector('.modal-layer[data-kind="setup"]')?.hidden, list: Boolean(document.querySelector('[data-setup-pick="home"]')) }));
    check(`${size}: a place chosen with two taps: the setup is back where it was, and nothing in it was pressed`, now.shown && now.list && (await progress(page)) === step, JSON.stringify(now));
    await page.context().close();
  }
  // The other way round: what closes leaves the map, and the second press of a
  // double press lands on what is there.
  for (const size of ["390x844", "820x1180"]) {
    const page = await visit(size);
    const cancel = async () => {
      await page.click(".report-button");
      await page.waitForSelector(".pick-banner");
      await page.waitForTimeout(700);
      return middle(page, ".pick-banner .secondary-button");
    };
    await twice(page, ...(await cancel()), 130);
    await page.waitForTimeout(500);
    check(`${size}: Cancel over the map pressed twice starts no new report`, !(await picking(page)) && !(await dialog(page)));
    const [x, y] = await cancel();
    const settings = await middle(page, (await page.locator(".rail-settings").isVisible()) ? ".rail-settings" : ".panel-settings");
    await page.mouse.click(x, y);
    await page.waitForTimeout(130);
    await page.mouse.click(...settings);
    await page.waitForTimeout(300);
    check(`${size}: ...but a quick press somewhere else still works`, (await page.locator("#profile-menu").count()) === 1);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await page.mouse.click(...(await middle(page, ".report-button")));
    await page.waitForTimeout(300);
    check(`${size}: ...and so does the button there a moment later`, await picking(page));
    await page.context().close();
  }
  for (const button of ["secondary", "primary"]) {
    const page = await visit("820x1180");
    await page.click(".rail-settings");
    await page.click('#profile-menu [data-tab="places"]');
    await opened(page, ".modal .settings");
    await page.click('.settings button:text-is("Add a place")');
    await page.waitForSelector(".pick-banner");
    await page.waitForTimeout(700);
    const point = await mapPoint(page);
    await page.mouse.click(point.x, point.y);
    await opened(page, ".place-form input");
    await page.fill(".place-form input", "Clinic");
    await page.waitForTimeout(700);
    await twice(page, ...(await middle(page, `.place-form .${button}-button`)), 130);
    await page.waitForTimeout(700);
    check(`820x1180: ${button === "primary" ? "Save" : "Cancel"} of a new place's name pressed twice opens no report`, !(await page.locator(".report-form, .place-form").count()) && !(await picking(page)));
    await page.context().close();
  }
  {
    // The keyboard is never held back. Enter on a button that has just come up:
    const page = await visit("1280x800", { position: PHILADELPHIA });
    await blockCarto(page);
    await page.focus(".rail-rights");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".modal .rights");
    await page.focus(".modal .modal-head .icon-button");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    check("Enter on Close right after a dialog opened closes it", !(await dialog(page)));
    // ...and on the map that has just started to wait for the spot.
    await page.waitForTimeout(550);
    await page.click(".report-button");
    await page.waitForSelector(".pick-banner");
    await page.waitForFunction(() => document.activeElement?.matches(".leaflet-container"));
    await page.keyboard.press("Enter");
    const placed = await page.waitForSelector(".pick-banner .primary-button:not([disabled]), .modal .report-form", { timeout: 15000 }).then(() => true, () => false);
    check("Enter on the map right after places the pin", placed, await notice(page));
    await page.context().close();
  }
}

if (wants("language")) {
  // This phone's language can't be downloaded at first. The terms, which the
  // server sent in it, stay in it.
  {
    const SPANISH = languageMessages("es");
    const context = await newContext({ locale: "es-US" });
    let refused = 0;
    let refuse = true;
    await holdFile(context, new RegExp(MAP_TEXT.es.slice(0, 80)), () => (refuse ? (refused++, "fail") : undefined));
    const page = await openPage(context);
    await page.waitForSelector(".consent-text");
    for (let i = 0; i < 60 && !refused; i++) await page.waitForTimeout(100);
    await page.waitForTimeout(500);
    const title = await page.locator("#consent-title").textContent();
    check("The terms stay in the phone's language when its other texts can't be downloaded", refused > 0 && title === SPANISH["consent.titleFirst"], `${refused} refused, ${title}`);
    await agree(page);
    const lang = () => page.evaluate(() => document.documentElement.lang);
    check("...and the map opens in English", (await lang()) === "en", await lang());
    refuse = false;
    await backOnline(page);
    const back = await page.waitForFunction(() => document.documentElement.lang === "es", null, { timeout: 5000 }).then(() => true, () => false);
    check("Back online, the phone's language comes by itself", back && (await page.locator(".report-button").innerText()).includes(SPANISH["report.open"] ?? SPANISH["map.report"] ?? ""), await lang());
    await context.close();
  }

  const context = await returning();
  const probe = await context.newPage();
  await probe.goto(url, { waitUntil: "domcontentloaded" });
  await probe.waitForSelector(".leaflet-container");
  const change = (code) => probe.evaluate((c) => (c ? localStorage.setItem("icepik.language", c) : localStorage.removeItem("icepik.language")), code);
  await change("en-XA");
  await probe.reload({ waitUntil: "domcontentloaded" });
  await probe.waitForSelector(".leaflet-container");
  const fake = await probe.waitForFunction(() => document.documentElement.lang === "en-XA", null, { timeout: 2000 }).then(() => true, () => false);
  await change(null);
  if (!fake) console.log("SKIP  language: needs a build with NEXT_PUBLIC_I18N_DEV=1, made after npm run i18n:pseudo");
  else {
    const page = await openPage(context);
    await waitForMap(page);
    await page.fill(".search input", "Market Street");
    await page.click(".rail-settings");
    await page.click('#profile-menu [data-tab="general"]');
    await opened(page, ".modal .settings");
    await page.evaluate(() => (document.querySelector(".leaflet-container").dataset.kept = "yes"));
    await change("en-XA");
    await page.waitForFunction(() => document.documentElement.lang === "en-XA", null, { timeout: 10000 });
    await page.waitForTimeout(500);
    const kept = await page.evaluate(() => ({
      map: document.querySelector(".leaflet-container")?.dataset.kept === "yes",
      dialog: Boolean(document.querySelector(".modal .settings")),
      search: document.querySelector(".search input")?.value === "Market Street",
      words: /^\[/.test(document.querySelector(".modal h2")?.textContent ?? ""),
    }));
    const terms = await visit({ stored: { "icepik.language": "en-XA" } });
    const titles = terms.frames.map((frame) => frame.title).filter(Boolean);
    check("The terms never show in another language than this phone's", titles.length && titles.every((title) => title.startsWith("[")), JSON.stringify(titles));
    await terms.context.close();
    check("A change of language keeps the map, the open dialog and what was typed", kept.map && kept.dialog && kept.search, JSON.stringify(kept));
    check("...and changes the words, the dialog's and the map's", kept.words && (await page.locator(".report-button").innerText()).startsWith("["), JSON.stringify(kept));
  }
  await context.close();
}

// Where focus and the page's title go, and small things around the dialogs.
if (wants("focus")) {
  const titled = (page) => page.title().then((title) => title.replace(/ · /g, " | "));
  const tab = (page, name) => page.evaluate((n) => document.querySelector(`#settings-tab-${n}`)?.getAttribute("aria-selected") === "true", name);
  const settingsButton = async (page) => ((await page.locator(".rail-settings").isVisible()) ? ".rail-settings" : ".panel-settings");
  const openSettings = async (page, name) => {
    await page.click(await settingsButton(page));
    await page.click(`#profile-menu [data-tab="${name}"]`);
    await opened(page, ".modal-layer:not([hidden]) .modal .settings");
  };

  // Settings opened while the setup waits behind the map for a place.
  for (const size of ["1280x800", "390x844"]) {
    const page = await openPage(await returning({ size }));
    await waitForMap(page);
    await openSettings(page, "general");
    await page.click('.settings button:text-is("Open setup")');
    await waitSetupShown(page);
    await toStep(page, "Places");
    if (!(await page.locator('[data-setup-pick="home"]').count())) await next(page);
    await page.click('[data-setup-pick="home"]');
    await page.waitForSelector(".pick-banner");
    await page.waitForTimeout(700);
    await openSettings(page, "account");
    await page.click('.modal-layer:not([hidden]) [data-opens="login"]');
    await page.waitForSelector(".account-form");
    const onHeading = await page
      .waitForFunction(() => document.activeElement?.matches(".modal-layer:not([hidden]) .account-form h3"), null, { timeout: 2000 })
      .then(() => true, () => false);
    check(`Log in opened while the setup waits for a place: its heading takes focus (${size})`, onHeading, await page.evaluate(() => document.activeElement?.className || document.activeElement?.tagName));
    await page.context().close();
  }

  // The terms come back: "Clear this device", here and in another tab.
  {
    const context = await returning();
    const page = await openPage(context);
    await waitForMap(page);
    const other = await openPage(context);
    await waitForMap(other);
    await other.click(".rail-rights");
    await opened(other);
    check("The tab is called Know Your Rights", /Know Your Rights/.test(await titled(other)), await titled(other));
    await openSettings(page, "privacy");
    await page.click('[data-opens="clear"]');
    await holdToTheEnd(page);
    await page.click(".modal .danger-button");
    for (const [tab, where] of [[page, "in this tab"], [other, "in another tab"]]) {
      await tab.waitForSelector(".consent-text");
      await tab.waitForTimeout(300);
      check(`After Clear this device, the tab is called ICEPik again (${where})`, (await titled(tab)) === ENGLISH["page.title"].replace(/ · /g, " | "), await titled(tab));
      check(`...and the terms' heading has focus (${where})`, await activeIs(tab, "#consent-title"), await tab.evaluate(() => document.activeElement?.className || document.activeElement?.tagName));
    }
    await context.close();
  }
  // The terms on an ordinary first visit don't take focus. New terms, agreed
  // to again: the map takes it, as no setup opens.
  {
    const context = await returning();
    const fresh = await openPage(await newContext());
    await fresh.waitForSelector(".consent-text");
    await fresh.waitForTimeout(1000);
    check("On a first visit the terms leave focus at the start of the page", await activeIs(fresh, "body"));
    await fresh.context().close();
    await context.addInitScript(() => sessionStorage.getItem("older") || (sessionStorage.setItem("older", "1"), localStorage.setItem("icepik.policy-version", "2020-01-01")));
    const page = await openPage(context);
    await agree(page);
    check("After agreeing to new terms, focus is at the start of the map", await activeIs(page, "#main"), await page.evaluate(() => document.activeElement?.className || document.activeElement?.tagName));
    await context.close();
  }

  // The profile menu when the phone is turned: its button isn't there any more.
  {
    const page = await openPage(await returning({ size: "390x844" }));
    await waitForMap(page);
    await page.click(".panel-settings");
    await page.waitForSelector("#profile-menu");
    await page.setViewportSize({ width: 844, height: 390 });
    const closed = await page.waitForSelector("#profile-menu", { state: "detached", timeout: 2000 }).then(() => true, () => false);
    check("The profile menu closes when the phone is turned", closed);
    check("...and focus goes to the button that is there now", await activeIs(page, ".rail-settings"));
    await page.context().close();
  }

  // The lamp's pause button fades 10 seconds after it is first on screen, not
  // after Settings opened (here after 1 second).
  {
    const context = await returning();
    await context.addInitScript(() => {
      const real = window.setTimeout;
      window.setTimeout = (run, ms, ...rest) => real(run, ms === 10000 ? 1000 : ms, ...rest);
    });
    const page = await openPage(context);
    await waitForMap(page);
    await openSettings(page, "account");
    await page.waitForTimeout(1500);
    await page.click('[data-opens="login"]');
    const pause = page.locator(".lava-toggle");
    await pause.waitFor();
    const faded = () => pause.evaluate((button) => button.hasAttribute("data-idle"));
    const first = await faded();
    await page.waitForTimeout(1500);
    check("The lamp's pause button is at full strength when it comes, and fades later", !first && (await faded()), `${first} ${await faded()}`);
    await context.close();
  }

  // A touch that becomes a scroll doesn't play the icon under the finger.
  {
    const page = await openPage(await returning({ size: "390x844" }));
    await waitForMap(page);
    const marks = await page.evaluate(() => {
      const button = document.querySelector(".rail-reports");
      const send = (type) => button.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "touch" }));
      send("pointerdown");
      const down = button.hasAttribute("data-tapped");
      send("pointercancel");
      return [down, button.hasAttribute("data-tapped")];
    });
    check("A touch that becomes a scroll takes the icon's fill back at once", marks.join() === "true,false", marks.join());
    await page.context().close();
  }

  // Shortcuts with an arrow key belong to the browser, also on Settings' tabs.
  {
    const page = await openPage(await returning());
    await waitForMap(page);
    await openSettings(page, "places");
    await page.focus("#settings-tab-places");
    await page.evaluate(() => {
      window.__taken = [];
      window.addEventListener("keydown", (event) => event.defaultPrevented && window.__taken.push(event.key));
    });
    for (const keys of ["Alt+ArrowLeft", "Meta+ArrowLeft", "Control+Home", "Shift+End"]) await page.keyboard.press(keys);
    const taken = await page.evaluate(() => window.__taken);
    check("Alt+Left and other shortcuts on Settings' tabs stay the browser's", !taken.length && (await tab(page, "places")), taken.join(", "));
    await page.keyboard.press("ArrowDown");
    check("...and the arrow keys alone still change the tab", await tab(page, "alerts"));
    if (!(await tab(page, "alerts"))) await page.click("#settings-tab-alerts");
    await page.waitForSelector(".settings .settings-section", { timeout: 10000 }).catch(() => {});
    const heard = await areas(page, ".settings");
    check("Settings, Alerts: a screen reader finds no empty area, and no name twice", heard.names.length > 0 && !heard.wrong, JSON.stringify(heard));
    await page.context().close();
  }

  // Safari drops the list from a list without markers, unless it is in a nav
  // or says that it is one.
  {
    const page = await openPage(await returning());
    await waitForMap(page);
    const silent = async (where) => (await page.evaluate(() =>
      [...document.querySelectorAll("ul, ol")]
        .filter((list) => list.checkVisibility() && !list.closest("nav, [aria-hidden='true']") && getComputedStyle(list).listStyleType === "none" && list.getAttribute("role") !== "list")
        .map((list) => list.className || list.tagName),
    )).map((name) => `${where}: ${name}`);
    const found = await silent("map");
    for (const name of ["places", "privacy"]) {
      await openSettings(page, name);
      found.push(...(await silent(name)));
      await page.keyboard.press("Escape");
      await page.waitForSelector(".modal-layer:not([hidden])", { state: "hidden" });
      await page.waitForTimeout(600);
    }
    check("Lists without markers say that they are lists", !found.length, found.join(", "));
    await page.context().close();
  }

  // The profile menu before the saved account has been read.
  {
    const context = await returning();
    const read = {};
    read.wait = new Promise((go) => (read.go = go));
    await holdFile(context, CLIENT, () => read.wait);
    const page = await openPage(context);
    await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
    await page.click(".rail-settings");
    await page.waitForSelector("#profile-menu");
    const head = () => page.locator(".profile-menu-head").innerText().then((text) => text.replace(/\s+/g, " ").trim());
    const before = await head();
    const height = () => page.locator(".profile-menu-head").evaluate((el) => el.getBoundingClientRect().height);
    const high = await height();
    const name = await page.locator("#profile-menu").evaluate((el) => el.getAttribute("aria-label") || el.getAttribute("aria-labelledby").split(" ").map((id) => document.getElementById(id)?.textContent.trim()).join(" "));
    check("Until the account has been read, the profile menu says nothing about it", before === "" && name.trim() !== "", JSON.stringify({ before, name }));
    read.go();
    const known = await page.waitForFunction(() => /Anonymous account/.test(document.querySelector(".profile-menu-head")?.textContent ?? ""), null, { timeout: 10000 }).then(() => true, () => false);
    check("...and then whose it is, in the same place", known && Math.abs((await height()) - high) < 1, `${high} ${await height()}`);
    await context.close();
  }
}

// Choosing a language, in the setup and in Settings (language-choice.tsx).
if (wants("picker")) {
  const SPANISH = languageMessages("es");
  const INDONESIAN = languageMessages("id");
  const pick = (page, value) => page.click(`[data-language-option="${value}"]`);
  const picked = (page) => page.evaluate(() => document.querySelector("[data-language-option] input:checked")?.value);
  const htmlLang = (page, lang) =>
    page.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 5000 }).then(() => true, () => false);
  const kept = (page) => stored(page, "icepik.language");
  const context = await newContext();
  let page = await openPage(context);
  await agree(page);
  await waitSetupShown(page);
  const names = await page.locator("[data-language-option] .choice-label").allTextContents();
  check("The first step names each language in itself", names.includes("English") && names.includes("Español") && names.includes("Bahasa Indonesia"), names.join());
  check("...marked with its own language", await page.evaluate(() => [...document.querySelectorAll("[data-language-option]:not([data-language-option=device]) .choice-label")].every((el) => el.lang === el.closest("label").dataset.languageOption)));
  check("Same as this device is picked at the start, and nothing is stored", (await picked(page)) === "device" && (await kept(page)) === null);

  // Its texts can't be downloaded: what is on screen stays.
  const before = new Set(await page.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name)));
  await context.setOffline(true);
  await pick(page, "es");
  await page.waitForSelector(`${SETUP} .form-error`, { timeout: 5000 }).catch(() => {});
  check("Offline, it says so, and ICEPik stays as it was", (await page.locator(`${SETUP} .form-error`).textContent().catch(() => "")) === ENGLISH["error.languageLoadFailed"] && (await picked(page)) === "device" && (await kept(page)) === null && (await page.evaluate(() => document.documentElement.lang)) === "en");
  await context.setOffline(false);
  await pick(page, "es");
  check("Back online, picking it again works", (await htmlLang(page, "es")) && (await kept(page)) === "es" && !(await page.locator(`${SETUP} .form-error`).count()));
  const asked = await page.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name));
  const fresh = [...new Set(asked)].filter((name) => !before.has(name));
  // The texts for the map, and those for the dialogs.
  const spanishFiles = [];
  for (const name of fresh.filter((name) => name.includes("/chunks/"))) {
    const body = await (await fetch(name)).text();
    if (body.includes(MAP_TEXT.es) || body.includes(DIALOG_TEXT.es)) spanishFiles.push(name);
  }
  const spanish = ({ href }) => spanishFiles.includes(href);
  check("The choice is in no address", spanishFiles.length > 0 && !fresh.some((name) => /[?&/](lang|language|locale|es)([=/&]|$)/.test(name)));
  check("...and in no cookie", !(await context.cookies()).some(({ name, value }) => /lang|locale/i.test(name) || value === "es"));
  check("The setup is in Spanish, still on its first step, with Español picked", (await page.locator("#setup-step-title").textContent()) === SPANISH["setup.languageHeading"] && (await picked(page)) === "es" && (await setupPage(page)) === "language");
  check("Focus stays on the language", await activeIs(page, '[data-language-option="es"] input'));
  await shot(page, "picker-setup-es");
  await setupTo(page, "done");
  check("The last step lists the language first", (await page.locator(".setup-summary div").first().textContent()) === `${SPANISH["setup.doneLanguage"]}Español`);
  await page.click(NEXT);
  await page.waitForSelector(SETUP, { state: "detached" });

  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMap(page);
  check("The next visit is in the chosen language", await htmlLang(page, "es"));
  await page.click(".rail-settings");
  await page.click('#profile-menu [data-tab="general"]');
  await opened(page, "[data-language-option]");
  check("Settings shows the same choice", (await picked(page)) === "es");
  await shot(page, "picker-settings-es");
  await page.evaluate(() => (document.querySelector(".leaflet-container").dataset.kept = "yes"));
  await pick(page, "id");
  check("Settings changes it, with the map and Settings kept open", (await htmlLang(page, "id")) && (await page.locator("#language-label").textContent()) === INDONESIAN["language.label"] && (await page.evaluate(() => document.querySelector(".leaflet-container").dataset.kept === "yes")));
  check("Distances follow the language: kilometers", (await page.locator('[data-units-option="language"] .choice-hint').textContent()) === INDONESIAN["units.kilometers"]);
  // Quickly, one after another: the last one counts.
  await page.locator('[data-language-option="id"] input').focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  check("The arrow keys move the choice, and the last one counts", (await htmlLang(page, "en")) && (await picked(page)) === "en" && (await kept(page)) === "en");
  await pick(page, "es");
  await htmlLang(page, "es");
  await pick(page, "device");
  check("Same as this device forgets the choice", (await htmlLang(page, "en")) && (await kept(page)) === null && (await picked(page)) === "device");
  await pick(page, "es");
  await htmlLang(page, "es");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".modal .settings", { state: "detached" });
  await page.click(".rail-settings");
  await page.click('#profile-menu [data-tab="privacy"]');
  await opened(page);
  await page.click('[data-opens="clear"]');
  await holdToTheEnd(page);
  await page.click(".modal .form .danger-button");
  await page.waitForSelector(".consent-text", { timeout: 60000 });
  check("Clear this device removes the choice", (await kept(page)) === null && (await htmlLang(page, "en")));
  await context.close();

  // The Spanish texts fail as ICEPik opens: English, and a tap on Español,
  // which is picked already, asks for them again.
  const failing = await returning();
  await failing.addInitScript(() => localStorage.setItem("icepik.language", "es"));
  await failing.route(spanish, (route) => route.abort());
  page = await openPage(failing);
  await waitForMap(page);
  const openGeneral = async () => {
    await page.click(".rail-settings");
    await page.click('#profile-menu [data-tab="general"]');
    await opened(page, "[data-language-option]");
  };
  await openGeneral();
  const english = (await page.locator("#language-label").textContent()) === ENGLISH["language.label"] && (await picked(page)) === "es";
  await failing.unroute(spanish);
  await pick(page, "es");
  check("A language that failed as ICEPik opened comes with a tap on it", english && (await htmlLang(page, "es")), `in English before: ${english}`);
  await failing.close();

  // "Clear this device" while the texts of the choice are on their way.
  const slow = await returning();
  let letGo;
  const until = new Promise((resolve) => (letGo = resolve));
  await slow.route(spanish, async (route) => {
    await until;
    await route.continue().catch(() => {});
  });
  page = await openPage(slow);
  await waitForMap(page);
  await openGeneral();
  await pick(page, "es");
  await page.click("#settings-tab-privacy");
  await page.click('[data-opens="clear"]');
  await holdToTheEnd(page);
  await page.click(".modal .form .danger-button");
  await page.waitForSelector(".consent-text", { timeout: 60000 });
  letGo();
  await page.waitForTimeout(2000);
  check("A choice still on its way isn't kept after Clear this device", (await kept(page)) === null && (await page.evaluate(() => document.documentElement.lang)) === "en", String(await kept(page)));
  await slow.close();
  for (const size of ["320x640", "390x844"]) {
    page = await firstVisit({ size });
    await waitSetupShown(page);
    check(`${size}: the language step fits without scrolling, up or sideways`, (await scrolls(page)) <= 0 && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
    await shot(page, `picker-setup-${size}`);
    await page.context().close();
  }
}

if (wants("phone")) {
  for (const size of ["390x844", "844x390"]) {
    const page = await firstVisit({ size, position: PHILADELPHIA });
    await waitSetupShown(page);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('.modal-layer[data-kind="setup"] *')]
        .filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
        .filter((el) => el.getClientRects().length && parseFloat(getComputedStyle(el).fontSize) < 16)
        .map((el) => el.className || el.tagName),
    );
    check(`${size}: no setup text under 16px`, small.length === 0, [...new Set(small)].join(", "));
    await toStep(page, "Location");
    await page.click("[data-setup-location]");
    await page.waitForSelector(".my-location-label", { timeout: 15000 });
    const inView = await page.evaluate(() => {
      const label = document.querySelector(".my-location-label").getBoundingClientRect();
      const banner = document.querySelector(".pick-banner").getBoundingClientRect();
      return label.top > 0 && label.left > 0 && label.right < innerWidth && label.bottom < banner.top;
    });
    check(`${size}: the dot and its label show above the banner`, inView);
    await shot(page, `setup-preview-${size}`);
    await page.click(".pick-banner .primary-button");
    await waitSetupShown(page, 3000);
    const steps = ["Location", "Places", "Alerts"];
    let fits = true;
    for (const step of steps) {
      await toStep(page, step);
      fits &&= await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    }
    check(`${size}: no sideways scrolling`, fits);

    // + and − come with a tap on the map and go again, but never for the
    // keyboard or a screen reader.
    await page.evaluate(() => localStorage.setItem("icepik.setup", "done"));
    await page.goto(url);
    await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
    await page.waitForTimeout(1500);
    const zoomShown = () => page.evaluate(() => getComputedStyle(document.querySelector(".map-control-group")).opacity === "1");
    const buttons = page.getByRole("button", { name: /^Zoom (in|out)$/ });
    check(`${size}: + and - are out of sight, but not for screen readers`, !(await zoomShown()) && (await buttons.count()) === 2);
    const box = await page.locator(".map-control-group").boundingBox();
    await page.touchscreen.tap(box.x + 20, box.y + 20);
    await page.waitForTimeout(500);
    check(`${size}: a tap on the map shows them, also where they are`, await zoomShown());
    await page.waitForTimeout(5300);
    check(`${size}: they go after five seconds`, !(await zoomShown()));
    await page.locator(".map-control").first().focus();
    await page.keyboard.press("Tab");
    await page.waitForTimeout(400);
    check(`${size}: the keyboard shows them too`, await zoomShown());

    // "Submit a report" is only its + while the map is dragged; its name stays.
    await page.evaluate(() => document.activeElement.blur());
    const wide = await page.locator(".report-button").boundingBox();
    const start = await mapPoint(page);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - 60, start.y - 20, { steps: 8 });
    await page.waitForTimeout(500);
    const round = await page.locator(".report-button").boundingBox();
    const named = await page.getByRole("button", { name: "Submit a report" }).count();
    await page.mouse.up();
    await page.waitForTimeout(1800);
    const after = await page.locator(".report-button").boundingBox();
    check(`${size}: Submit a report shrinks to its + while the map moves, and opens again`, Math.abs(round.width - round.height) < 1 && named === 1 && Math.abs(after.width - wide.width) < 1);
    await page.context().close();
  }
}

await browser.close();
await fullBrowser?.close();

// No coordinates anywhere they could leak.
const leaks = (text) => DIGITS.some((d) => text.includes(d));
check("No coordinates in any request URL", !leaks(requestUrls.join("\n")));
check("No coordinates in the browser console", !leaks(consoleLines.join("\n")));
if (serverLog && existsSync(serverLog)) {
  check("No coordinates in the server's output", !leaks(readFileSync(serverLog, "utf8")));
}

const failures = results.filter((ok) => !ok).length;
console.log(`\n${failures ? `${failures} check(s) FAILED` : "All checks passed"} (${results.length} checks).`);
summary(["checks", "passed", "failed"], [results.length, results.length - failures, failures], failed);
process.exit(failures ? 1 : 0);
