// Drives the phone side of push alerts in Chromium, against the stand-in
// database, and checks what the server is told and what the phone shows:
//
//   - /sw.js has its own headers, no page policy and no cookie;
//   - nothing of alerts exists before consent, or after consent, until
//     the Alerts screen prepares them (prepareAlerts());
//   - the tap that turns alerts on calls pushManager.subscribe() inside the
//     click, before the server action (which checks Turnstile);
//   - every push shows exactly one notification, with the right words,
//     tagged with the sighting id, even when the message is broken or empty;
//   - tapping one opens the sighting on /, with nothing in the URL,
//     and it is called gone only once an up-to-date list doesn't have it: not
//     while ICEPik, back from the background, is still loading what it missed;
//     its card is never behind something else: what only shows something closes,
//     and what the person is in the middle of stays, with the card after it;
//   - every change to what is watched reaches the server, and a failed one
//     is sent again when the network is back or on the next open;
//   - turning off, Clear this device and deleting the account delete on the
//     server, unsubscribe even if that failed, then remove the copy and the
//     worker; alerts that went off by themselves say why;
//   - a new Realtime sighting near the live position shows the in-app notice
//     once, and one farther away shows nothing;
//   - no endpoint, key, secret or coordinate reaches a URL, a console, the
//     server's output or this script's output.
//
//   - the Alerts screen: its warning, box and button, and what each state says;
//   - the sender (supabase/functions/push-sightings, run here in Node with a
//     stand-in for its network) asks again whom to alert when the database
//     doesn't answer, and still sends each alert once;
//
//   node scripts/alerts-flows.mjs           starts the stand-ins and `next dev`
//   Options: --only headers,fresh,enable,push,tap,asleep,busy,sync,stop,
//            teardown,realtime,screen,sender
//            --port 3210  --keep-logs <dir>  (the app's output is kept there)
//            --marker  the same with the marker of a block (lib/block-marker.ts)
//            in every browser, and moderation switched on. Such a browser makes
//            no account and can't post, so what needs that is left out, and said.
//
// It starts scripts/mock-supabase.mjs on port 54321, and `next dev` with NEXT_PUBLIC_TURNSTILE_SITE_KEY empty
// and a throwaway NEXT_PUBLIC_VAPID_PUBLIC_KEY made here (never a real key),
// so nothing reaches Supabase, Cloudflare or a push service. Map tiles are
// blocked and the place search and reverse lookup are stubbed. The browser's
// push subscription is a stub (PushManager.prototype.subscribe and
// getSubscription, through addInitScript), and pushes are delivered with
// CDP's ServiceWorker.deliverPushMessage. The app's alerts functions are
// reached through window.__icepikAlerts, which only `next dev` has.
//
// It prints only what passed and failed: never an endpoint, a key, a secret
// or a coordinate.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { createHmac, randomBytes, webcrypto } from "node:crypto";
import { mkdtempSync, readFileSync, createWriteStream, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { either, guard, holdToTheEnd, STEPS } from "./lib/app-states.mjs";
import { cli, summary } from "./lib/cli.mjs";
import { liveFeed } from "./lib/live-feed.mjs";
import { opened } from "./lib/opened.mjs";
import { loadSender } from "./lib/sender.mjs";

cli({
  name: "scripts/alerts-flows.mjs",
  about: "drives push alerts in Chromium against the stand-ins and checks what the server is told and the phone shows.",
  flags: { only: "a,b:only these parts (headers, fresh, enable, push, tap, asleep, busy, sync, stop, teardown, realtime, screen, sender)", port: "n:the app's port (default 3210)", "keep-logs": "dir:keep the app's output there" },
  switches: { marker: "with the marker of a block in every browser (leaves out what posts or needs an account)" },
  example: "node scripts/alerts-flows.mjs --only push,tap",
});

const { chromium } = createRequire(import.meta.url)("playwright");

function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}
const PORT = Number(option("port", "3210"));
const url = `http://127.0.0.1:${PORT}`;
const only = option("only")?.split(",");
const wants = (name) => !only || only.includes(name);
const withMarker = process.argv.includes("--marker");
const logDir = option("keep-logs") ?? mkdtempSync(join(tmpdir(), "icepik-alerts-"));
if (!existsSync(logDir)) mkdirSync(logDir, { recursive: true });
const MOCK = "http://127.0.0.1:54321";

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
const printed = [];
function say(line) {
  printed.push(line);
  console.log(line);
}
const children = [];
function stopChildren() {
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
}
for (const event of ["unhandledRejection", "uncaughtException"]) {
  process.on(event, (error) => {
    say(`Stopped: ${firstLine(error)}`);
    stopChildren();
    process.exit(2);
  });
}

// --- Results ---------------------------------------------------------------

const results = [];
const failed = [];
function check(name, ok, detail = "") {
  results.push(Boolean(ok));
  if (!ok) failed.push(name);
  say(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `\n      ${detail}` : ""}`);
  return ok;
}

// Everything this run must never leak: scanned for at the end, never printed.
const secrets = new Set();
const remember = (value) => {
  if (typeof value === "string" && value.length >= 6) secrets.add(value);
  return value;
};

// --marker: a made-up key and the marker of a block that ends in a week.
const markerKey = remember(randomBytes(32).toString("hex"));
const markerDate = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
const MARKER = remember(`${markerDate}.${createHmac("sha256", Buffer.from(markerKey, "hex")).update(`icepik-until ${markerDate}`).digest("base64url")}`);
const leaveOut = (what) => say(`LEFT OUT (--marker)  ${what}`);

// --- Test places (made up, in Philadelphia) --------------------------------

const PLACES = {
  home: { lat: 39.9612, lng: -75.1588 },
  work: { lat: 39.9811, lng: -75.1297 },
  custom: { id: "test-place-clinic", name: "Clinic", lat: 39.9405, lng: -75.1503 },
};
for (const p of Object.values(PLACES)) {
  remember(String(p.lat));
  remember(String(p.lng));
}
// The live position for the in-app notice: the stand-in's fixture centre.
const HERE = { lat: 39.9526, lng: -75.1652 };
remember(String(HERE.lat));
const FIXTURE_ID = "00000000-0000-4000-8000-000000000001";

// --- Stand-ins and the app ---------------------------------------------------

const { publicKey } = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
const VAPID_KEY = remember(Buffer.from(await webcrypto.subtle.exportKey("raw", publicKey)).toString("base64url"));

async function portBusy(port) {
  try {
    await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false;
  }
}
for (const port of [54321, 54322, PORT]) {
  if (await portBusy(port)) {
    say(`Stopped: port ${port} is already in use. Stop what runs there first.`);
    process.exit(2);
  }
}

const serverLogPath = join(logDir, "app-output.txt");
const serverLog = createWriteStream(serverLogPath);
function start(command, args, env, name) {
  const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (chunk) => serverLog.write(chunk));
  child.stderr.on("data", (chunk) => serverLog.write(chunk));
  child.on("exit", (code) => {
    if (code && code !== 143 && code !== null) serverLog.write(`[${name} exited ${code}]\n`);
  });
  children.push(child);
  return child;
}
const markerEnv = withMarker ? { BLOCK_MARKER_KEY: markerKey, NEXT_PUBLIC_FEATURES_FOR_CHECKS: "moderation" } : {};
start(process.execPath, ["scripts/mock-supabase.mjs"], { MOCK_PORT: "54321", ...markerEnv }, "mock");
const appEnv = {
  NEXT_PUBLIC_SUPABASE_URL: MOCK,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
  SUPABASE_SECRET_KEY: "test-secret-key",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: VAPID_KEY,
  TURNSTILE_SECRET_KEY: "",
  VERCEL_ENV: "",
  NEXT_TELEMETRY_DISABLED: "1",
  ...markerEnv,
};
start("node_modules/.bin/next", ["dev", "-p", String(PORT), "-H", "127.0.0.1"], appEnv, "next");

async function waitFor(test, timeoutMs, what) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    try {
      if (await test()) return;
    } catch {
      // Not yet.
    }
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}
await waitFor(async () => (await fetch(`${MOCK}/__mock/push`)).ok, 20000, "the stand-in");
await waitFor(async () => (await fetch(`${url}/sw.js`)).ok, 180000, "next dev");

const mockRows = async () => (await (await fetch(`${MOCK}/__mock/push`)).json());
const clearMockRows = () => fetch(`${MOCK}/__mock/push`, { method: "POST" });
const mockRequests = async () => (await (await fetch(`${MOCK}/__mock/requests`)).json());
const clearMockRequests = () => fetch(`${MOCK}/__mock/requests`, { method: "POST" });
const pushCalls = async () =>
  (await mockRequests()).map((r) => r.path.match(/\/rpc\/(push_\w+)$/)?.[1]).filter(Boolean);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- The browser -------------------------------------------------------------

// The full Chromium in its new headless mode: the headless shell reports
// notification permission as denied whatever is granted.
const browser = await chromium.launch({ channel: "chromium" });
const requestUrls = [];
const consoleLines = [];

// Runs in every page before its own scripts: a stand-in push subscription
// (kept in sessionStorage, so it outlives a reload), a log of the calls the
// alerts make, and a way to take notification permission away.
function pageStubs() {
  const log = (window.__alertLog = []);
  const record = (name, extra = {}) => log.push({ name, inClick: window.__inClick === true, ...extra });
  const KEY = "__pushStub";
  const b64 = (n) => {
    const bytes = crypto.getRandomValues(new Uint8Array(n));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const read = () => {
    try {
      return JSON.parse(sessionStorage.getItem(KEY));
    } catch {
      return null;
    }
  };
  const make = (state) =>
    state && {
      endpoint: state.endpoint,
      expirationTime: null,
      options: { userVisibleOnly: true },
      getKey: () => null,
      toJSON: () => ({ endpoint: state.endpoint, expirationTime: null, keys: { p256dh: state.p256dh, auth: state.auth } }),
      unsubscribe: () => {
        record("unsubscribe");
        sessionStorage.removeItem(KEY);
        return Promise.resolve(true);
      },
    };
  if (typeof PushManager !== "undefined") {
    PushManager.prototype.subscribe = function (options) {
      record("subscribe", {
        userVisibleOnly: options?.userVisibleOnly === true,
        hasKey: Boolean(options?.applicationServerKey),
      });
      // "Block", when the browser asks.
      if (sessionStorage.getItem("__block")) {
        sessionStorage.setItem("__perm", "denied");
        return Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
      }
      // As browsers do: one that is there already is handed out again.
      const state = read() ?? {
        endpoint: `https://fcm.googleapis.com/fcm/send/alerts-test-${b64(18)}`,
        p256dh: b64(65),
        auth: b64(16),
      };
      sessionStorage.setItem(KEY, JSON.stringify(state));
      return Promise.resolve(make(state));
    };
    PushManager.prototype.getSubscription = function () {
      record("getSubscription");
      return Promise.resolve(make(read()));
    };
  }
  // "__offline": the worker's file can't be downloaded.
  const register = ServiceWorkerContainer.prototype.register;
  ServiceWorkerContainer.prototype.register = function () {
    if (sessionStorage.getItem("__offline")) return Promise.reject(new TypeError("Failed to register a ServiceWorker"));
    return register.apply(this, arguments);
  };
  const realFetch = window.fetch;
  window.fetch = function (input, init) {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (headers.has("next-action")) record("action");
    return realFetch.apply(this, arguments);
  };
  if (typeof Notification !== "undefined") {
    const real = Object.getOwnPropertyDescriptor(Notification, "permission");
    Object.defineProperty(Notification, "permission", {
      configurable: true,
      get() {
        return sessionStorage.getItem("__perm") || real.get.call(Notification);
      },
    });
  }
}

async function newContext({ position = null } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    timezoneId: "UTC",
    locale: "en-US",
  });
  await context.grantPermissions(position ? ["notifications", "geolocation"] : ["notifications"], { origin: url });
  if (position) await context.setGeolocation({ latitude: position.lat, longitude: position.lng, accuracy: 20 });
  await context.addInitScript(
    (answer) => {
      if (!localStorage.getItem("icepik.location")) localStorage.setItem("icepik.location", answer);
      // The setup is checked by scripts/setup-flows.mjs.
      localStorage.setItem("icepik.setup", "done");
    },
    position ? "granted" : "denied",
  );
  await context.addInitScript(pageStubs);
  await context.route("**/*cartocdn.com/**", (route) => route.abort());
  await context.route("**/api/search**", (route) => route.fulfill({ contentType: "application/json", body: "[]" }));
  await context.route("**/api/reverse**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ street: "Market Street", block: null }) }),
  );
  context.on("request", (request) => requestUrls.push(request.url()));
  context.on("console", (message) => consoleLines.push(message.text()));
  if (withMarker) {
    await context.addCookies([{ name: "__Host-icepik-until", value: MARKER, domain: "127.0.0.1", path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
    // What was checked in this browser was checked with a marker that counts:
    // the server takes one away that doesn't, and only without one there is an
    // account.
    const close = context.close.bind(context);
    context.close = async () => {
      const cookies = await context.cookies();
      check(
        "The marker was in this browser to the end, and no account",
        cookies.some((c) => c.name === "__Host-icepik-until" && c.value === MARKER) && !cookies.some((c) => c.name.startsWith("sb-")),
        cookies.map((c) => c.name).join(" "),
      );
      await close();
    };
  }
  return context;
}

async function openPage(context, { consent = true } = {}) {
  const page = await context.newPage();
  page.on("console", (message) => consoleLines.push(message.text()));
  page.on("pageerror", (error) => {
    consoleLines.push(String(error));
    say(`      page error: ${firstLine(error)}`);
  });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  if (consent) await agree(page);
  return page;
}

// Another page of the site, without the app: a picture.
async function openPicture(context) {
  const page = await context.newPage();
  await page.goto(`${url}/icon.png`);
  return page;
}

async function agree(page) {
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
  await waitForMap(page);
}

async function waitForMap(page) {
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 120000 });
  await page.waitForFunction(() => window.__icepikAlerts && !document.querySelector(".starter"), null, {
    timeout: 60000,
  });
}

// Miles or kilometers as another tab would change it (null: as the language).
async function chooseUnits(page, units) {
  await page.evaluate((units) => {
    if (units) localStorage.setItem("icepik.units", units);
    else localStorage.removeItem("icepik.units");
    window.dispatchEvent(new StorageEvent("storage", { key: "icepik.units" }));
  }, units);
}

async function reload(page) {
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMap(page);
}

// Saves the test places on the real map (as the map's own buttons would).
async function savePlaces(page, { home = true, work = true, custom = true } = {}) {
  await page.evaluate(
    ({ PLACES, home, work, custom }) => {
      const places = {};
      if (home) places.home = PLACES.home;
      if (work) places.work = PLACES.work;
      localStorage.setItem("icepik.places", JSON.stringify(places));
      localStorage.setItem("icepik.custom-places", JSON.stringify(custom ? [PLACES.custom] : []));
      window.dispatchEvent(new StorageEvent("storage", { key: "icepik.places" }));
    },
    { PLACES, home, work, custom },
  );
}

const alerts = (page, name, ...args) =>
  page.evaluate(({ name, args }) => window.__icepikAlerts[name](...args), { name, args });

const settings = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("icepik.alerts") ?? "null"));

// What exists of alerts in this browser.
const footprint = (page) =>
  page.evaluate(async () => ({
    workers: (await navigator.serviceWorker.getRegistrations()).length,
    database: (await indexedDB.databases()).some((db) => db.name === "icepik-alerts"),
    caches: (await caches.keys()).length,
  }));

// Reads keys of the alerts' IndexedDB copy without creating it.
const readCopy = (page, keys) =>
  page.evaluate(
    (keys) =>
      new Promise((resolve) => {
        const request = indexedDB.open("icepik-alerts");
        request.onupgradeneeded = () => request.transaction.abort();
        request.onerror = () => resolve(null);
        request.onsuccess = () => {
          const db = request.result;
          const out = {};
          const tx = db.transaction("copy", "readonly");
          for (const key of keys) {
            const get = tx.objectStore("copy").get(key);
            get.onsuccess = () => (out[key] = get.result ?? null);
          }
          tx.oncomplete = () => {
            db.close();
            resolve(out);
          };
        };
      }),
    keys,
  );

const writeCopyKey = (page, key, value) =>
  page.evaluate(
    ({ key, value }) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("icepik-alerts");
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("copy", "readwrite");
          tx.objectStore("copy").put(value, key);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { key, value },
  );

// The squares the app would send for the current settings, worked out in
// the page with the same code (lib/push-cells.ts through the app).
const expectedCells = (page, last = null) =>
  page.evaluate(
    (last) => {
      const s = JSON.parse(localStorage.getItem("icepik.alerts"));
      const saved = JSON.parse(localStorage.getItem("icepik.places") ?? "{}");
      const custom = JSON.parse(localStorage.getItem("icepik.custom-places") ?? "[]");
      const spots = s.placeIds
        .map((id) => (id === "home" || id === "work" ? saved[id] : custom.find((p) => p.id === id)))
        .filter(Boolean);
      return window.__icepikAlerts.alertCells(spots, last, s.distanceMiles);
    },
    last,
  );

// Keeps the secrets of the current subscription and device out of every
// output: scanned for at the end.
async function rememberDevice(page) {
  const stub = await page.evaluate(() => sessionStorage.getItem("__pushStub"));
  if (stub) {
    const { endpoint, p256dh, auth } = JSON.parse(stub);
    remember(endpoint);
    remember(p256dh);
    remember(auth);
  }
  const copy = await readCopy(page, ["device"]);
  if (copy?.device) {
    remember(copy.device.id);
    remember(copy.device.secret);
  }
}

// The tap that turns alerts on, from a real click on a button of this
// test's own (the Alerts screen comes in part B). Marks the click so the
// stub can tell whether subscribe() ran inside it.
async function startEnabling(page) {
  await page.evaluate(() => {
    document.querySelector("#test-enable")?.remove();
    const button = document.createElement("button");
    button.id = "test-enable";
    button.type = "button";
    button.textContent = "Test: turn on alerts";
    button.style.cssText = "position:fixed;top:0;left:0;z-index:2147483647;padding:12px";
    button.addEventListener("click", () => {
      window.__inClick = true;
      window.__enabling = window.__icepikAlerts.enableAlerts("", true);
      window.__inClick = false;
    });
    document.body.append(button);
  });
  await page.click("#test-enable");
  await page.evaluate(() => document.querySelector("#test-enable")?.remove());
}

async function tapEnable(page) {
  await startEnabling(page);
  const result = await page.evaluate(() => window.__enabling);
  await rememberDevice(page);
  return result;
}

// Holds back the server's answer to the request that turns alerts on: the
// server has its row, and the phone doesn't know yet. letGo() lets it through.
async function holdCreate(page) {
  let letGo;
  const gate = new Promise((resolve) => (letGo = resolve));
  let answered;
  const there = new Promise((resolve) => (answered = resolve));
  await page.route(`${url}/`, async (route) => {
    if (!route.request().postData()?.includes("captchaToken")) return route.fallback();
    const response = await route.fetch();
    answered();
    await gate;
    // The page may be gone by now.
    await route.fulfill({ response }).catch(() => undefined);
  });
  return {
    there: () => Promise.race([there, sleep(20000).then(() => Promise.reject(new Error("push_create never came")))]),
    letGo: async () => {
      letGo();
      await sleep(1000);
      await page.unroute(`${url}/`);
    },
  };
}

// A limit of the app's runs out after 1 second in this page.
const hurry = (page, limit) =>
  page.evaluate((limit) => {
    const real = window.setTimeout;
    window.setTimeout = (run, ms, ...rest) => real(run, ms === limit ? 1000 : ms, ...rest);
  }, limit);

// ICEPik comes back into view, after this many hours.
const comeBack = (page, hours = 0) =>
  page.evaluate((hours) => {
    const now = Date.now;
    if (hours) Date.now = () => now() + hours * 3600_000 + 1000;
    document.dispatchEvent(new Event("visibilitychange"));
  }, hours);

// Settings, Alerts, as a person gets there; then the box and the button.
async function openAlertsScreen(page) {
  await page.click((await page.locator(".rail-settings").isVisible()) ? ".rail-settings" : ".panel-settings");
  await page.click('#profile-menu [data-tab="alerts"]');
  await opened(page);
  await page.waitForSelector("#alerts-warning-title");
  await waitFor(async () => (await footprint(page)).workers === 1, 20000, "the worker to register");
}
async function pressTurnOn(page) {
  await page.locator('.settings input[type="checkbox"]:not([role])').check();
  await page.click(".settings .primary-button", { force: true });
}

async function enableWith(page, patch = { placeIds: ["home"] }) {
  await alerts(page, "updateAlertSettings", patch);
  const ready = await alerts(page, "prepareAlerts");
  if (!ready) throw new Error("prepareAlerts failed");
  const result = await tapEnable(page);
  if (!result.ok) throw new Error(`enableAlerts refused: ${result.message}`);
  return result;
}

// A tap on an alert: handleClick is public/sw.js's notificationclick handler.
const alertsWorker = async (context) =>
  context.serviceWorkers().find((w) => w.url() === `${url}/sw.js`) ?? (await context.waitForEvent("serviceworker"));
const tapAlert = (worker, data) =>
  worker.evaluate((data) => handleClick({ notification: { data, close() {} } }), data);

// The app's notices as screen readers hear them (its status lines),
// collected as they change.
async function watchNotices(page) {
  await page.evaluate(() => {
    window.__notices = [];
    const read = () => {
      for (const el of document.querySelectorAll("[role=status]")) {
        const text = el.textContent.trim();
        if (text && !window.__notices.includes(text)) window.__notices.push(text);
      }
    };
    // What shows already (a notice from the open), then every change.
    read();
    new MutationObserver(read).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
}
const notices = (page) => page.evaluate(() => window.__notices ?? []);

// --- 1. /sw.js headers ---------------------------------------------------------

if (wants("headers")) {
  const sw = await fetch(`${url}/sw.js`);
  const body = await sw.text();
  check(
    "/sw.js: Content-Type application/javascript; charset=utf-8",
    sw.headers.get("content-type") === "application/javascript; charset=utf-8",
    sw.headers.get("content-type"),
  );
  check(
    "/sw.js: Cache-Control no-cache, no-store, must-revalidate",
    sw.headers.get("cache-control") === "no-cache, no-store, must-revalidate",
    sw.headers.get("cache-control"),
  );
  check(
    "/sw.js: its own CSP only (default-src 'self'; script-src 'self')",
    sw.headers.get("content-security-policy") === "default-src 'self'; script-src 'self'",
    sw.headers.get("content-security-policy"),
  );
  check("/sw.js: no Set-Cookie", !sw.headers.has("set-cookie"));
  check("public/sw.js has no fetch handler", !/addEventListener\(\s*["']fetch["']/.test(body) && !/onfetch/.test(body));
  check("public/sw.js uses no Cache Storage", !/\bcaches\./.test(body));
  const home = await fetch(`${url}/`);
  const csp = home.headers.get("content-security-policy") ?? "";
  check("/ still has the page CSP and Referrer-Policy", csp.includes("worker-src 'self' blob:") && home.headers.get("referrer-policy") === "strict-origin-when-cross-origin");
  check(
    "/ can't be framed, and a site that opens it keeps no handle on it",
    home.headers.get("x-frame-options") === "DENY" && home.headers.get("cross-origin-opener-policy") === "same-origin-allow-popups",
  );
  // A page a browser fetches ahead of time is the page it then shows.
  const ahead = await fetch(`${url}/`, { headers: { Purpose: "prefetch" } });
  const guards = ["x-frame-options", "x-content-type-options", "referrer-policy", "permissions-policy", "cross-origin-opener-policy"];
  const lost = guards.filter((name) => !home.headers.has(name) || ahead.headers.get(name) !== home.headers.get(name));
  if (!/script-src [^;]*'nonce-/.test(ahead.headers.get("content-security-policy") ?? "")) lost.push("content-security-policy");
  check("/ has the same protection when a browser fetches it ahead of time", lost.length === 0, `not the same: ${lost.join(", ")}`);
  // Empty requests, so that nothing could go on to Nominatim even if let in.
  for (const path of ["/api/search", "/api/reverse", "/api/push/renew"]) {
    const from = (site) =>
      fetch(`${url}${path}`, { method: "POST", headers: { "Content-Type": "application/json", "Sec-Fetch-Site": site }, body: "{}" }).then((r) => r.status);
    const [other, own] = [await from("cross-site"), await from("same-origin")];
    check(`${path} refuses another website's request, not the app's own`, other === 403 && own !== 403, `${other}, ${own}`);
  }
}

// --- 2. Nothing before the Alerts screen ----------------------------------------

if (wants("fresh")) {
  const context = await newContext();
  const page = await openPage(context, { consent: false });
  await page.waitForSelector(".consent-text", { timeout: 120000 });
  let seen = await footprint(page);
  check("Before consent: no service worker, no icepik-alerts database", !seen.workers && !seen.database, JSON.stringify(seen));
  await agree(page);
  await sleep(1500);
  seen = await footprint(page);
  check("After consent on /: no service worker, no database", !seen.workers && !seen.database, JSON.stringify(seen));
  await reload(page);
  await sleep(1500);
  seen = await footprint(page);
  check("After a reload: still none", !seen.workers && !seen.database, JSON.stringify(seen));
  const support = await alerts(page, "alertSupport");
  check("alertSupport() is ok here", support === "ok", support);
  check("prepareAlerts() registers the worker and waits until it's active", await alerts(page, "prepareAlerts"));
  seen = await footprint(page);
  const active = await page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration("/"))?.active));
  check("...then exactly one worker, active, and still no database", seen.workers === 1 && active && !seen.database, JSON.stringify(seen));
  await alerts(page, "releaseAlerts");
  seen = await footprint(page);
  check("releaseAlerts() with alerts off leaves nothing", !seen.workers && !seen.database, JSON.stringify(seen));
  await context.close();
}

// --- 3. Turning alerts on: subscribe() inside the tap -----------------------------

if (wants("enable") || wants("push") || wants("tap")) {
  await clearMockRows();
  await clearMockRequests();
  const context = await newContext();
  const page = await openPage(context);
  await savePlaces(page);
  await sleep(300);

  if (wants("enable")) {
    await alerts(page, "prepareAlerts");
    await page.evaluate(() => (window.__alertLog.length = 0));
    const noPlace = await page.evaluate(() => window.__icepikAlerts.enableAlerts("", true));
    check("enableAlerts() refuses with no place switched on", !noPlace.ok && /at least one place/.test(noPlace.message), noPlace.message);
    await alerts(page, "updateAlertSettings", { placeIds: ["home"] });
    const unticked = await page.evaluate(() => window.__icepikAlerts.enableAlerts("", false));
    check("...and with the warning's box unticked", !unticked.ok && /Tick the box/.test(unticked.message), unticked.message);
    const calls = await page.evaluate(() => window.__alertLog.map((e) => e.name));
    check("...and then calls neither subscribe() nor the server", !calls.includes("subscribe") && !calls.includes("action") && !(await pushCalls()).includes("push_create"), calls.join(","));
    await clearMockRequests();
  }

  if (wants("enable")) {
    // A new version of the site went live: the server doesn't know this
    // page's actions any more.
    const outdated = (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 404, headers: { "x-nextjs-action-not-found": "1", "content-type": "text/plain" }, body: "Server action not found." })
        : route.fallback();
    await page.route(page.url(), outdated);
    const old = await tapEnable(page);
    check("After an update of the site, turning alerts on says so", !old.ok && /was updated/.test(old.message), old.message);
    await page.unroute(page.url(), outdated);
    await clearMockRequests();
  }

  // Without what the page asked for as it opened (whether photos work).
  await page.evaluate(() => (window.__alertLog.length = 0));
  const result = await enableWith(page, { placeIds: ["home", "test-place-clinic"] });
  check("Turning alerts on works", result.ok, result.message);
  const log = await page.evaluate(() => window.__alertLog);
  const subscribeAt = log.findIndex((e) => e.name === "subscribe");
  const actionAt = log.findIndex((e) => e.name === "action");
  check(
    "subscribe() runs inside the click, before anything waits",
    subscribeAt > -1 && log[subscribeAt].inClick === true,
    JSON.stringify(log.map((e) => `${e.name}${e.inClick ? "*" : ""}`)),
  );
  check("subscribe() asks for userVisibleOnly with the VAPID key", log[subscribeAt]?.userVisibleOnly && log[subscribeAt]?.hasKey);
  check(
    "createPushSubscription (with its Turnstile check) comes after subscribe(), outside the click",
    actionAt > subscribeAt && log[actionAt].inClick === false,
  );
  check("The server got push_create", (await pushCalls()).includes("push_create"));
  let rows = await mockRows();
  const expected = await expectedCells(page);
  check("The server keeps one row with the squares of the watched places", rows.length === 1 && JSON.stringify(rows[0].cells) === JSON.stringify(expected), `${rows.length} rows`);
  const s = await settings(page);
  check("Settings say on", s?.on === true);
  const copy = await readCopy(page, ["device", "places", "settings", "texts", "pending"]);
  check(
    "The device copy holds the device, the watched places with labels, the settings and the texts",
    copy?.device?.id === rows[0]?.id &&
      /^[A-Za-z0-9_-]{43}$/.test(copy.device.secret) &&
      copy.places.length === 2 &&
      copy.places.map((p) => p.label).join(",") === "Home,Clinic" &&
      copy.settings.distanceMiles === 1 &&
      copy.texts?.v === 1 &&
      copy.pending === null,
  );

  if (wants("enable")) {
    // A second tap with an old subscription the server already has.
    const before = await page.evaluate(() => sessionStorage.getItem("__pushStub"));
    await page.evaluate(() => localStorage.setItem("icepik.alerts", JSON.stringify({ ...JSON.parse(localStorage.getItem("icepik.alerts")), on: false })));
    const taken = await page.evaluate(
      (stub) =>
        new Promise((resolve) => {
          // Keep the old endpoint: the stub hands out the stored one.
          const realSubscribe = PushManager.prototype.subscribe;
          PushManager.prototype.subscribe = function (options) {
            const out = realSubscribe.call(this, options);
            sessionStorage.setItem("__pushStub", stub);
            return out.then(() => this.getSubscription());
          };
          window.__inClick = true;
          const run = window.__icepikAlerts.enableAlerts("", true);
          window.__inClick = false;
          run.then((r) => {
            PushManager.prototype.subscribe = realSubscribe;
            resolve(r);
          });
        }),
      before,
    );
    check("endpoint_taken: refused with 'tap again', and the old subscription is dropped", !taken.ok && /tap Turn on alerts again/.test(taken.message) && (await page.evaluate(() => sessionStorage.getItem("__pushStub"))) === null);
    // Back to the working state for the next sections.
    await clearMockRows();
    await page.evaluate(() => sessionStorage.removeItem("__pushStub"));
    await alerts(page, "disableAlerts");
    await enableWith(page, { placeIds: ["home", "test-place-clinic"] });
    rows = await mockRows();
    check("...and a fresh tap turns alerts on again", rows.length === 1);

    // The switches and the distance can be used while alerts are being turned on.
    const changedMeanwhile = async (patch) => {
      await alerts(page, "disableAlerts");
      await alerts(page, "updateAlertSettings", { placeIds: ["home"], distanceMiles: 1 });
      await alerts(page, "prepareAlerts");
      const held = await holdCreate(page);
      await startEnabling(page);
      await held.there();
      await rememberDevice(page);
      const saved = await alerts(page, "updateAlertSettings", patch);
      await held.letGo();
      return saved.ok;
    };
    const cellsAgree = async () => JSON.stringify((await mockRows())[0]?.cells) === JSON.stringify(await expectedCells(page));
    const accepted = await changedMeanwhile({ placeIds: ["home", "work"], distanceMiles: 2 });
    const phone = (await readCopy(page, ["places", "settings"])) ?? {};
    await waitFor(cellsAgree, 5000, "the server's squares").catch(() => undefined);
    check(
      "A place and a distance changed while alerts are being turned on reach the phone's copy and the server",
      accepted && (await cellsAgree()) && phone.places?.map((p) => p.label).join() === "Home,Work" && phone.settings?.distanceMiles === 2,
      `the server ${(await cellsAgree()) ? "has" : "doesn't have"} the squares, the copy has ${phone.places?.map((p) => p.label).join()} at ${phone.settings?.distanceMiles} mi`,
    );
    await changedMeanwhile({ placeIds: [] });
    await waitFor(async () => (await mockRows()).length === 0, 5000, "alerts off").catch(() => undefined);
    check("The only place switched off meanwhile: alerts go off again, on the server too", (await mockRows()).length === 0 && (await settings(page)).on === false);
    await clearMockRows();
    await page.evaluate(() => sessionStorage.removeItem("__pushStub"));
    await alerts(page, "disableAlerts");

    // The server's answer hangs: "Turning on…" ends (after 30 s, here 1 s),
    // and a row that turns out to be there after all is deleted.
    await clearMockRows();
    await alerts(page, "updateAlertSettings", { placeIds: ["home"] });
    await alerts(page, "prepareAlerts");
    const hung = await holdCreate(page);
    await hurry(page, 30000);
    await startEnabling(page);
    await hung.there();
    await rememberDevice(page);
    const ended = await page.evaluate(() => Promise.race([window.__enabling, new Promise((resolve) => setTimeout(() => resolve(null), 5000))]));
    check("Turning alerts on ends when the server doesn't answer, and says so", ended?.ok === false && /couldn't reach its server/.test(ended.message), JSON.stringify(ended));
    check("...with the browser's subscription ended", (await page.evaluate(() => sessionStorage.getItem("__pushStub"))) === null);
    await hung.letGo();
    await waitFor(async () => (await mockRows()).length === 0, 5000, "the row to go").catch(() => undefined);
    check("...and a late answer's row is deleted on the server", (await mockRows()).length === 0 && (await settings(page)).on === false, `${(await mockRows()).length} rows`);
    await clearMockRows();
    await alerts(page, "disableAlerts");
    await enableWith(page, { placeIds: ["home", "test-place-clinic"], distanceMiles: 1 });
  }

  // --- 4. Pushes ---------------------------------------------------------------

  if (wants("push")) {
    const cdp = await context.newCDPSession(page);
    const registrations = [];
    cdp.on("ServiceWorker.workerRegistrationUpdated", (event) => registrations.push(...event.registrations));
    await cdp.send("ServiceWorker.enable");
    await waitFor(() => registrations.some((r) => !r.isDeleted && r.scopeURL === `${url}/`), 10000, "the registration");
    const registrationId = registrations.filter((r) => !r.isDeleted && r.scopeURL === `${url}/`).at(-1).registrationId;

    const message = (fields) => {
      const payload = { v: 1, ...fields, pad: "" };
      payload.pad = " ".repeat(512 - JSON.stringify(payload).length);
      return JSON.stringify(payload);
    };
    const near = { lat: 39.963, lng: -75.157 }; // 0.16 mi from Home
    const far = { lat: 39.99, lng: -75.2 }; // ~3 mi from the nearest watched place
    remember(String(near.lat));
    remember(String(far.lat));
    const shown = () =>
      page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration("/");
        return (await reg.getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, icon: n.icon, badge: n.badge, data: n.data, timestamp: n.timestamp, requireInteraction: n.requireInteraction }));
      });
    const closeAll = () =>
      page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration("/");
        (await reg.getNotifications()).forEach((n) => n.close());
      });
    let n = 0;
    async function deliver(data) {
      await closeAll();
      await waitFor(async () => (await shown()).length === 0, 5000, "no notifications");
      await cdp.send("ServiceWorker.deliverPushMessage", { origin: url, registrationId, data });
      await waitFor(async () => (await shown()).length >= 1, 10000, "a notification");
      await sleep(400);
      return shown();
    }
    const id = () => `00000000-0000-4000-8000-${String(900 + ++n).padStart(12, "0")}`;
    const at = "2026-11-27T12:00:00.000Z";

    let sid = id();
    let list = await deliver(message({ id: sid, ...near, cat: "raid", at }));
    check(
      "Push inside the distance (private): one notification, category and 'near one of your places'",
      list.length === 1 && list[0].title === "Raid reported near one of your places" && list[0].body === "Open ICEPik to see where.",
      JSON.stringify(list.map((x) => [x.title, x.body])),
    );
    check("...tagged with the sighting id, with the icon and badge, the time and { id, lat, lng }", list[0]?.tag === sid && list[0].icon.endsWith("/icons/icon-192.png") && list[0].badge?.endsWith("/icons/badge-96.png") && list[0].timestamp === Date.parse(at) && list[0].data?.id === sid && typeof list[0].data.lat === "number" && !list[0].requireInteraction);
    sid = id();
    list = await deliver(message({ id: sid, ...far, cat: "patrol", at }));
    check(
      "Push beyond the distance (private): the same words, no place, no distance",
      list.length === 1 && list[0].title === "Patrol reported near one of your places" && list[0].body === "Open ICEPik to see where." && list[0].tag === sid,
      JSON.stringify(list.map((x) => [x.title, x.body])),
    );
    check("updateAlertSettings({ showDetails: true })", (await alerts(page, "updateAlertSettings", { showDetails: true })).ok);
    sid = id();
    list = await deliver(message({ id: sid, ...near, cat: "checkpoint", at }));
    check(
      "Push inside the distance (details on): place and distance",
      list.length === 1 && list[0].title === "Checkpoint 0.2 mi from Home" && list[0].body === "Open ICEPik to see it on the map." && list[0].tag === sid,
      JSON.stringify(list.map((x) => [x.title, x.body])),
    );
    sid = id();
    list = await deliver(message({ id: sid, ...far, cat: "other", at }));
    check(
      "Push beyond the distance (details on): says it's farther than the alert distance",
      list.length === 1 && /^Sighting \d+\.\d mi from (Home|Clinic)$/.test(list[0].title) && list[0].body === "Farther than your 1 mi alert distance." && list[0].tag === sid,
      JSON.stringify(list.map((x) => [x.title, x.body])),
    );
    // Kilometers, as chosen in Settings, General: the worker's texts follow.
    await chooseUnits(page, "km");
    await waitFor(async () => (await readCopy(page, ["texts"])).texts?.units === "km", 5000, "the texts in kilometers");
    sid = id();
    list = await deliver(message({ id: sid, ...near, cat: "checkpoint", at }));
    check("Kilometers: a near push says meters, rounded to 100", list.length === 1 && /^Checkpoint \d00 m from Home$/.test(list[0].title), JSON.stringify(list.map((x) => x.title)));
    sid = id();
    list = await deliver(message({ id: sid, ...far, cat: "other", at }));
    check(
      "Kilometers: a far push says kilometers, and the alert distance too",
      list.length === 1 && /^Sighting \d+\.\d km from (Home|Clinic)$/.test(list[0].title) && list[0].body === "Farther than your 1.6 km alert distance.",
      JSON.stringify(list.map((x) => [x.title, x.body])),
    );
    await chooseUnits(page, null);
    await waitFor(async () => (await readCopy(page, ["texts"])).texts?.units === "mi", 5000, "the texts in miles again");
    // A copy stored before kilometers existed.
    const textsNow = (await readCopy(page, ["texts"])).texts;
    const oldTexts = { ...textsNow, detailBodyFar: "Farther than your {limit} mi alert distance." };
    for (const key of ["units", "distanceMeters", "distanceKilometers"]) delete oldTexts[key];
    await writeCopyKey(page, "texts", oldTexts);
    sid = id();
    list = await deliver(message({ id: sid, ...far, cat: "other", at }));
    check(
      "Texts stored before kilometers existed still read right, in miles",
      list.length === 1 && /^Sighting \d+\.\d mi from (Home|Clinic)$/.test(list[0].title) && list[0].body === "Farther than your 1 mi alert distance.",
      JSON.stringify(list.map((x) => [x.title, x.body])),
    );
    await writeCopyKey(page, "texts", textsNow);
    const savedPlaces = (await readCopy(page, ["places"])).places;
    await writeCopyKey(page, "places", []);
    sid = id();
    list = await deliver(message({ id: sid, ...near, cat: "vehicle", at }));
    check(
      "Push with no watched place stored: category and 'Open ICEPik for details.'",
      list.length === 1 && list[0].title === "Vehicle reported" && list[0].body === "Open ICEPik for details." && list[0].tag === sid,
      JSON.stringify(list.map((x) => [x.title, x.body])),
    );
    await writeCopyKey(page, "places", savedPlaces);
    list = await deliver("this is not json");
    check("Broken push: one notification, 'New ICEPik alert'", list.length === 1 && list[0].title === "New ICEPik alert", JSON.stringify(list.map((x) => x.title)));
    list = await deliver("");
    check("Empty push: one notification, 'New ICEPik alert'", list.length === 1 && list[0].title === "New ICEPik alert", JSON.stringify(list.map((x) => x.title)));
    list = await deliver(message({ id: "not-a-uuid", ...near, cat: "raid", at }));
    check("Push with a bad id: one notification, 'New ICEPik alert'", list.length === 1 && list[0].title === "New ICEPik alert");
    await closeAll();
    await alerts(page, "updateAlertSettings", { showDetails: false });
    const seen = await footprint(page);
    check("Cache Storage stays empty", seen.caches === 0);
    await cdp.detach();
  }

  // --- 5. Tapping a notification ------------------------------------------------

  if (wants("tap")) {
    const worker = await alertsWorker(context);
    const tap = (data) => tapAlert(worker, data);
    await page.evaluate(() => document.querySelector(".detail-card") === null);
    await tap({ id: FIXTURE_ID, lat: 39.953, lng: -75.165 });
    remember("39.953");
    await page.waitForSelector(".detail-card", { timeout: 10000 }).catch(() => undefined);
    const card = await page.evaluate(() => document.querySelector(".detail-card")?.textContent ?? "");
    check("Tapping an alert with / open shows its sighting there", /Market Street & 15th/.test(card), card.slice(0, 80));
    check("...and the URL stays exactly /", page.url() === `${url}/`, page.url().replace(/[?#].*/, "?…"));
    check("...and pendingOpen is cleared", (await readCopy(page, ["pendingOpen"]))?.pendingOpen === null);
    await page.keyboard.press("Escape");
    await watchNotices(page);
    await tap({ id: "00000000-0000-4000-8000-000000000999", lat: 39.95, lng: -75.17 });
    await waitFor(async () => (await notices(page)).includes("That sighting is no longer on the map."), 10000, "the gone notice").catch(() => undefined);
    check("An alert for a sighting that's gone centres the map and says so", (await notices(page)).includes("That sighting is no longer on the map."));

    // Only another page of the site open: the tap opens /, which shows it.
    const picture = await openPicture(context);
    await page.close();
    const opened = await worker.evaluate(async (data) => {
      const urls = [];
      const real = self.clients.openWindow.bind(self.clients);
      self.clients.openWindow = (u) => {
        urls.push(u);
        return Promise.resolve(null);
      };
      await handleClick({ notification: { data, close() {} } });
      self.clients.openWindow = real;
      return urls;
    }, { id: FIXTURE_ID, lat: 39.953, lng: -75.165 });
    check("With the map not open, the tap opens / (nothing in the URL)", opened.length === 1 && opened[0] === "/", JSON.stringify(opened));
    const fresh = await openPage(context, { consent: false });
    await waitForMap(fresh);
    await fresh.waitForSelector(".detail-card", { timeout: 15000 }).catch(() => undefined);
    const freshCard = await fresh.evaluate(() => document.querySelector(".detail-card")?.textContent ?? "");
    check("...and / opens the sighting from pendingOpen when it loads", /Market Street & 15th/.test(freshCard));
    await picture.close();
    await alerts(fresh, "disableAlerts");
    await context.close();
  } else {
    await alerts(page, "disableAlerts");
    await context.close();
  }
}

// --- 5b. An alert tapped while ICEPik slept in the background ---------------------

if (wants("asleep")) {
  await clearMockRows();
  const GONE = "That sighting is no longer on the map.";
  const context = await newContext();
  // The page's own reads of the sightings, held back while reads.on.
  const reads = { on: false, held: [] };
  await context.route(/\/rest\/v1\/sightings\?/, async (route) => {
    if (!reads.on || route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    const rows = await response.json();
    reads.held.push({ rows, answer: (json = rows) => route.fulfill({ response, json }), fail: () => route.fulfill({ response, status: 500, json: {} }) });
  });
  const page = await openPage(context);
  await savePlaces(page);
  await enableWith(page);
  const worker = await alertsWorker(context);
  await watchNotices(page);
  await sleep(1000);

  // Each alert is far from the one before it, next to a pin that shows once
  // the map is there.
  const spots = [
    { near: "Washington Avenue", lat: 39.9403, lng: -75.1753 },
    { near: "Fairmount Avenue", lat: 39.9623, lng: -75.1723 },
  ];
  for (const { lat, lng } of spots) {
    remember(String(lat));
    remember(String(lng));
  }
  let n = 0;
  let near;
  const alert = () => {
    const { lat, lng, near: street } = spots[++n % 2];
    near = street;
    return { id: `00000000-0000-4000-8000-${String(700 + n).padStart(12, "0")}`, lat, lng };
  };
  const setVisible = (visible) =>
    page.evaluate((visible) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (visible ? "visible" : "hidden") });
      document.dispatchEvent(new Event("visibilitychange"));
    }, visible);
  const saysGone = async () => (await notices(page)).includes(GONE);
  const mapIsThere = () =>
    page
      .waitForFunction(
        (street) => {
          const pin = document.querySelector(`.pin-icon[title*="${street}"]`);
          const box = pin?.getBoundingClientRect();
          return pin?.contains(document.elementFromPoint(box?.x + box?.width / 2, box?.y + box?.height / 3));
        },
        near,
        { timeout: 5000 },
      )
      .then(() => true, () => false);
  const cardSays = (text) =>
    page.locator(".detail-card h2").filter({ hasText: text }).waitFor({ timeout: 5000 }).then(() => true, () => false);
  // The notice from before goes first, so only a new one counts.
  async function freshNotices() {
    const close = page.locator(".notice-close");
    if (await close.count()) await close.click();
    await close.waitFor({ state: "detached" });
    await page.evaluate(() => (window.__notices = []));
  }
  // Asleep, then tapped awake. The worker's message can come before the page
  // hears that it shows again, or after.
  async function tapAwake(data, order) {
    await freshNotices();
    reads.held.length = 0;
    reads.on = true;
    await setVisible(false);
    if (order === "page first") {
      await setVisible(true);
      await waitFor(() => reads.held.length > 0, 5000, "the reload");
    }
    await tapAlert(worker, data);
    await waitFor(async () => (await readCopy(page, ["pendingOpen"]))?.pendingOpen === null, 5000, "the page to read the alert");
    await sleep(500);
    if (order === "message first") await setVisible(true);
    await waitFor(() => reads.held.length > 0, 5000, "the reload");
    await sleep(500);
    reads.on = false;
  }

  for (const order of ["message first", "page first"]) {
    const data = alert();
    await tapAwake(data, order);
    const early = { gone: await saysGone(), there: await mapIsThere() };
    const [read] = reads.held;
    await read.answer([...read.rows, { ...read.rows[1], ...data, location_label: `Posted meanwhile ${n}` }]);
    const card = await cardSays(`Posted meanwhile ${n}`);
    check(
      `Asleep, ${order}: the map goes to the spot, and the card opens once the reload brings the sighting`,
      !early.gone && early.there && card && !(await saysGone()),
      JSON.stringify({ ...early, card, goneLater: await saysGone() }),
    );
    check("...with no more than that one reload", reads.held.length === 1, `${reads.held.length} reloads`);
    await page.keyboard.press("Escape");
  }

  await tapAwake(alert(), "page first");
  const before = await saysGone();
  await reads.held[0].answer();
  await waitFor(saysGone, 5000, "the gone notice").catch(() => undefined);
  check("A sighting that the reload doesn't bring is gone, and only then the app says so", !before && (await saysGone()) && (await mapIsThere()), JSON.stringify({ before }));

  await tapAwake(alert(), "page first");
  await reads.held[0].fail();
  await sleep(1000);
  let after = { there: await mapIsThere(), gone: await saysGone() };
  check("If the reload fails, the map goes to the spot and nothing says that the sighting is gone", after.there && !after.gone, JSON.stringify(after));

  await freshNotices();
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await tapAlert(worker, alert());
  await sleep(1000);
  after = { there: await mapIsThere(), gone: await saysGone() };
  check("...nor while the list isn't live", after.there && !after.gone, JSON.stringify(after));
  await page.evaluate(() => window.dispatchEvent(new Event("online")));

  await alerts(page, "disableAlerts");
  await context.close();
}

// --- 5c. An alert tapped while something else is open ------------------------------

if (wants("busy")) {
  await clearMockRows();
  const context = await newContext();
  const page = await openPage(context);
  await guard(page);
  await savePlaces(page);
  await enableWith(page);
  const worker = await alertsWorker(context);
  async function tap(id = FIXTURE_ID) {
    await tapAlert(worker, { id, lat: 39.953, lng: -75.165 });
    await waitFor(async () => (await readCopy(page, ["pendingOpen"]))?.pendingOpen === null, 5000, "the page to read the alert");
  }
  remember("39.953");
  const desktop = { layout: "desktop", compact: false };
  // The alert's card, with nothing over it.
  const cardShows = (timeout = 5000) =>
    page
      .waitForFunction(
        () => {
          const card = document.querySelector(".detail-card");
          if (!card?.checkVisibility({ visibilityProperty: true }) || card.closest("[inert]")) return false;
          const { x, y, width, height } = card.getBoundingClientRect();
          return /Market Street & 15th/.test(card.querySelector("h2").textContent) && card.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        },
        null,
        { timeout },
      )
      .then(() => true, () => false);
  const there = (selector) => page.locator(selector).count().then(Boolean);
  const focusIn = (selector) =>
    page
      .waitForFunction((s) => document.activeElement?.closest(s), selector, { timeout: 3000 })
      .then(() => true, () => false);
  const closeCard = async () => {
    await page.click(".detail-card .detail-head .icon-button");
    await page.waitForSelector(".detail-card", { state: "detached" });
  };

  // What only shows something closes.
  for (const [what, open, selector, focus] of [
    ["Settings", STEPS["settings-general"], ".modal", ".detail-card"],
    ["Know Your Rights", STEPS.rights, ".modal", ".detail-card"],
    ["The profile menu", STEPS.profile, "#profile-menu", ".rail-settings"],
  ]) {
    await open(page, desktop);
    await tap();
    const seen = { card: await cardShows(), open: await there(selector), focus: await focusIn(focus) };
    check(`${what} gives way to a tapped alert's card, and focus isn't lost`, seen.card && !seen.open && seen.focus, JSON.stringify(seen));
    if (seen.open) await page.keyboard.press("Escape");
    await closeCard();
  }

  // What the person is in the middle of stays as it is; the card comes after it.
  const username = ".account-form input[autocomplete='username']";
  for (const [what, open, field, close] of [
    ["Log in", STEPS.login, username, ".modal-head .icon-button"],
    ["Delete my account", STEPS.delete, null, ".modal-head .icon-button"],
    ["The setup", STEPS["setup-theme"], null, '.modal-layer[data-kind="setup"] .modal-head .icon-button'],
    ["Choosing a spot", STEPS.pick, null, ".pick-banner .secondary-button"],
    ["The report form", STEPS["report-form"], ".modal textarea", ".modal .form-actions .secondary-button"],
    ["Naming a place", STEPS.name, ".place-form input", ".place-form .secondary-button"],
  ]) {
    if (withMarker && ["Delete my account", "Choosing a spot", "The report form"].includes(what)) {
      leaveOut(`${what} stays when an alert is tapped`);
      continue;
    }
    // Another card is open before: Cancel puts it back, and the alert's comes over it.
    if (what === "Choosing a spot") await page.locator(".report-list .report-row").filter({ hasText: "South 9th Street" }).click();
    await open(page, desktop);
    if (field) await page.fill(field, "Half written");
    await tap();
    const meanwhile = { card: await cardShows(1000), open: await there(close), text: field ? await page.inputValue(field).catch(() => null) : "Half written" };
    if (meanwhile.open) await page.click(close);
    const after = await cardShows();
    check(`${what} stays when an alert is tapped, and its card shows once that is closed`, !meanwhile.card && meanwhile.open && meanwhile.text === "Half written" && after, JSON.stringify({ meanwhile, after }));
    if (await there(".detail-card")) await closeCard();
    if (what === "The report form") await page.click(".search-clear");
  }

  // On a phone the lists and pages cover the whole map.
  await page.setViewportSize({ width: 390, height: 844 });
  await STEPS.rights(page);
  await tap();
  check("On a phone, Know Your Rights gives way to the card", (await cardShows()) && !(await there(".modal")));
  if (await there(".modal")) await page.click(".modal-head .icon-button");
  if (await there(".detail-card")) await closeCard();
  if (withMarker) leaveOut("...choosing a spot stays");
  else {
    await STEPS.pick(page);
    await tap();
    const early = (await cardShows(1000)) || !(await there(".pick-banner"));
    await page.click(".pick-banner .secondary-button");
    check("...choosing a spot stays, and the card shows once that is closed", !early && (await cardShows()));
    if (await there(".detail-card")) await closeCard();
  }
  await watchNotices(page);
  await page.click(".rail-reports");
  await tap("00000000-0000-4000-8000-000000000998");
  await waitFor(async () => (await notices(page)).includes("That sighting is no longer on the map."), 5000, "the gone notice").catch(() => undefined);
  check(
    "...and the list gives way to the map when the sighting is gone",
    (await notices(page)).includes("That sighting is no longer on the map.") && (await there('.app[data-panel="closed"]')),
  );

  await alerts(page, "disableAlerts");
  await context.close();
}

// --- 6. Keeping the server in step ----------------------------------------------

if (wants("sync")) {
  await clearMockRows();
  const context = await newContext({ position: HERE });
  const page = await openPage(context);
  await savePlaces(page);
  await enableWith(page, { placeIds: ["home"] });
  const serverCells = async () => JSON.stringify((await mockRows())[0]?.cells ?? null);
  const agrees = async (last = null) => (await serverCells()) === JSON.stringify(await expectedCells(page, last));
  const settle = async (last = null) => {
    await waitFor(agrees.bind(null, last), 8000, "the server's squares").catch(() => undefined);
    return agrees(last);
  };

  check("Distance 2 mi reaches the server", (await alerts(page, "updateAlertSettings", { distanceMiles: 2 })).ok && (await settle()));
  check("Switching a place on reaches the server", (await alerts(page, "updateAlertSettings", { placeIds: ["home", "work"] })).ok && (await settle()));
  check("Switching a place off reaches the server", (await alerts(page, "updateAlertSettings", { placeIds: ["work"] })).ok && (await settle()));
  const keep = await alerts(page, "updateAlertSettings", { placeIds: [] });
  check("Switching off the last place is refused, and the old settings stay", !keep.ok && /Keep at least one place/.test(keep.message) && (await settings(page)).placeIds.join() === "work");
  const six = await alerts(page, "updateAlertSettings", { placeIds: ["home", "work", "a", "b", "c", "d"] });
  check("A sixth place is refused", !six.ok && (await settings(page)).placeIds.join() === "work");
  await page.evaluate(() => {
    localStorage.setItem("icepik.places", JSON.stringify({ ...JSON.parse(localStorage.getItem("icepik.places")), work: { lat: 40.0011, lng: -75.1102 } }));
    window.dispatchEvent(new StorageEvent("storage", { key: "icepik.places" }));
  });
  remember("40.0011");
  check("Moving a watched place reaches the server", await settle());

  // A failed call is kept and sent again when the network is back.
  const before = await serverCells();
  await page.route(`${url}/`, (route) => (route.request().headers()["next-action"] ? route.abort() : route.continue()));
  await alerts(page, "updateAlertSettings", { distanceMiles: 5 });
  await sleep(2500);
  const pending = (await readCopy(page, ["pending"]))?.pending;
  check("Offline: the change waits in 'pending' and the server keeps the old squares", (await serverCells()) === before && Array.isArray(pending) && pending.length > 0);
  await page.unroute(`${url}/`);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  check("Back online: the pending squares reach the server", await settle());
  await waitFor(async () => (await readCopy(page, ["pending"]))?.pending === null, 5000, "pending cleared").catch(() => undefined);
  check("...and 'pending' is cleared", (await readCopy(page, ["pending"]))?.pending === null);

  // A failed call is sent again on the next open.
  await page.route(`${url}/`, (route) => (route.request().headers()["next-action"] ? route.abort() : route.continue()));
  await alerts(page, "updateAlertSettings", { distanceMiles: 1 });
  await sleep(2500);
  check("Offline again: the server still has the old squares", !(await agrees()));
  await page.unroute(`${url}/`);
  await clearMockRequests();
  await reload(page);
  check("Next open: the current squares reach the server", await settle());
  check("...with one push_update (the renewal) and no push_create", (await pushCalls()).filter((c) => c === "push_update").length >= 1 && !(await pushCalls()).includes("push_create"));

  // The last-opened option.
  const lastOn = await alerts(page, "updateAlertSettings", { lastLocation: true });
  check("Turning the last-opened option on is accepted", lastOn.ok);
  const lastSpot = { lat: Math.round(HERE.lat * 1000) / 1000, lng: Math.round(HERE.lng * 1000) / 1000 };
  await waitFor(async () => (await readCopy(page, ["last"]))?.last?.lat === lastSpot.lat, 10000, "the last spot").catch(() => undefined);
  const stored = (await readCopy(page, ["last"]))?.last;
  check("The live position becomes the last-opened spot, rounded to 0.001°", stored?.lat === lastSpot.lat && stored?.lng === lastSpot.lng);
  check("...and its squares reach the server", await settle(lastSpot));
  check("With the last-opened spot known, switching off every place is allowed", (await alerts(page, "updateAlertSettings", { placeIds: [] })).ok && (await settle(lastSpot)));
  check("Turning the last-opened option off with places switched on reaches the server", (await alerts(page, "updateAlertSettings", { placeIds: ["home"] })).ok && (await alerts(page, "updateAlertSettings", { lastLocation: false })).ok && (await settle()));
  check("...and forgets the last-opened spot", (await readCopy(page, ["last"]))?.last === null);

  // Coming back to an ICEPik that stayed open: after an hour the spot is taken
  // again, from the first position after that or from one found just before.
  await alerts(page, "updateAlertSettings", { lastLocation: true });
  await waitFor(async () => (await readCopy(page, ["last"]))?.last, 5000, "the last spot").catch(() => undefined);
  const moveTo = async (lat) => {
    remember(String(lat));
    await context.setGeolocation({ latitude: lat, longitude: HERE.lng, accuracy: 20 });
    await sleep(1500);
  };
  const spotIs = async (lat) => {
    await waitFor(async () => (await readCopy(page, ["last"]))?.last?.lat === lat, 4000, "the spot").catch(() => undefined);
    return (await readCopy(page, ["last"]))?.last?.lat === lat && (await settle({ lat, lng: lastSpot.lng }));
  };
  const away = [0.05, 0.1, 0.15, 0.2].map((step) => Math.round((lastSpot.lat + step) * 1000) / 1000);
  await moveTo(away[0]);
  await comeBack(page);
  await sleep(1000);
  check("Coming back within the hour leaves the last-opened spot", await spotIs(lastSpot.lat));
  await comeBack(page, 1);
  await sleep(1000);
  const old = (await readCopy(page, ["last"]))?.last?.lat;
  await moveTo(away[1]);
  check("Coming back after an hour: the first position after that becomes the last-opened spot", old === lastSpot.lat && (await spotIs(away[1])));
  await moveTo(away[2]);
  check("...and only the first one", await spotIs(away[1]));
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 3600_000 + 1000;
  });
  await moveTo(away[3]);
  await comeBack(page);
  check("...and a position found just before coming back counts too", await spotIs(away[3]));

  // Location blocked for ICEPik: the spot is forgotten. Its question only
  // closed: it stays.
  const answerIs = (answer) =>
    page.evaluate((answer) => {
      localStorage.setItem("icepik.location", answer);
      window.dispatchEvent(new StorageEvent("storage", { key: "icepik.location" }));
    }, answer);
  await answerIs("denied");
  await sleep(1000);
  check("The browser's question about location closed: the spot stays", Boolean((await readCopy(page, ["last"]))?.last));
  await answerIs("granted");
  await page.evaluate(() => sessionStorage.setItem("__perm", "granted"));
  await context.clearPermissions();
  await context.grantPermissions(["notifications"], { origin: url });
  await waitFor(async () => (await readCopy(page, ["last"]))?.last === null, 5000, "the spot to go").catch(() => undefined);
  check("Location blocked: the last-opened spot is forgotten, on the server too", (await readCopy(page, ["last"]))?.last === null && (await settle()));
  await alerts(page, "updateAlertSettings", { lastLocation: false });

  // Allowed only once, or reset: the browser would ask again.
  await context.grantPermissions(["notifications", "geolocation"], { origin: url });
  await alerts(page, "updateAlertSettings", { lastLocation: true });
  await reload(page);
  await waitFor(async () => (await readCopy(page, ["last"]))?.last, 10000, "the last spot").catch(() => undefined);
  const again = Boolean((await readCopy(page, ["last"]))?.last);
  await context.clearPermissions();
  await answerIs("denied");
  await sleep(1500);
  const state = await page.evaluate(async () => (await navigator.permissions.query({ name: "geolocation" })).state);
  check("Location allowed only once: the last-opened spot stays, on the server too", again && state === "prompt" && Boolean((await readCopy(page, ["last"]))?.last), `${again}, ${state}`);
  const hint = async () => {
    await page.click((await page.locator(".rail-settings").isVisible()) ? ".rail-settings" : ".panel-settings");
    await page.click('#profile-menu [data-tab="alerts"]');
    await opened(page);
    await sleep(500);
    const text = await page.locator(".settings").innerText();
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal", { state: "detached" });
    return /near the last place where ICEPik could see your location/.test(text) ? /there is no spot to watch/.test(text) : null;
  };
  check("...and the Alerts screen doesn't say that there is none", (await hint()) === false);
  await context.grantPermissions(["notifications"], { origin: url });
  await reload(page);
  await waitFor(async () => (await readCopy(page, ["last"]))?.last === null, 5000, "the spot to go").catch(() => undefined);
  await sleep(600);
  check("...and with location blocked, it goes at the next open, and the screen says so", (await hint()) === true && (await readCopy(page, ["last"]))?.last === null);
  await alerts(page, "updateAlertSettings", { lastLocation: false });

  // Places renamed or removed on the map.
  await page.evaluate(() => {
    localStorage.setItem("icepik.places", JSON.stringify({ work: JSON.parse(localStorage.getItem("icepik.places")).work }));
    window.dispatchEvent(new StorageEvent("storage", { key: "icepik.places" }));
  });
  await watchNotices(page);
  await waitFor(async () => (await settings(page)).on === false, 8000, "alerts off").catch(() => undefined);
  const off = await settings(page);
  check("Removing the last watched place turns alerts off ('no-places')", off.on === false && (await mockRows()).length === 0);
  await waitFor(async () => (await notices(page)).some((t) => /no places are left/.test(t)), 5000, "the notice").catch(() => undefined);
  check("...with a notice saying why", (await notices(page)).some((t) => /no places are left/.test(t)));
  const seen = await footprint(page);
  check("...and no worker or database is left", !seen.workers && !seen.database, JSON.stringify(seen));
  await context.close();
}

// --- 7. Alerts that stop by themselves ---------------------------------------------

if (wants("stop")) {
  await clearMockRows();
  const context = await newContext();
  const page = await openPage(context);
  await savePlaces(page);
  await enableWith(page);
  // The server's row is gone (expired and purged).
  await clearMockRows();
  await reload(page);
  await watchNotices(page);
  await waitFor(async () => (await settings(page)).on === false, 10000, "alerts off").catch(() => undefined);
  check("not_found on open turns alerts off ('expired')", (await settings(page)).on === false);
  await waitFor(async () => (await notices(page)).some((t) => /no longer signed up/.test(t)), 5000, "the notice").catch(() => undefined);
  check("...and a notice says they can be turned on again in Settings", (await notices(page)).some((t) => /no longer signed up.*Settings/.test(t)));
  let seen = await footprint(page);
  check("...and no worker or database is left", !seen.workers && !seen.database, JSON.stringify(seen));

  await enableWith(page);
  await page.evaluate(() => sessionStorage.setItem("__perm", "denied"));
  await clearMockRequests();
  await reload(page);
  await watchNotices(page);
  await waitFor(async () => (await settings(page)).on === false, 10000, "alerts off").catch(() => undefined);
  check("Permission taken away: alerts turn off ('blocked') on open", (await settings(page)).on === false);
  check("...and the server row is deleted", (await mockRows()).length === 0 && (await pushCalls()).includes("push_delete"));
  await waitFor(async () => (await notices(page)).some((t) => /blocked/.test(t)), 5000, "the notice").catch(() => undefined);
  check("...with a notice", (await notices(page)).some((t) => /notifications for ICEPik were blocked/.test(t)));
  await page.evaluate(() => sessionStorage.removeItem("__perm"));

  // The same while ICEPik stays open.
  await enableWith(page);
  await watchNotices(page);
  await clearMockRequests();
  await page.evaluate(() => {
    sessionStorage.setItem("__perm", "denied");
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await waitFor(async () => (await settings(page)).on === false, 5000, "alerts off").catch(() => undefined);
  await sleep(500);
  check("Permission taken away while ICEPik is open: alerts turn off on coming back", (await settings(page)).on === false && (await mockRows()).length === 0);
  check("...with a notice, and one delete", (await notices(page)).some((t) => /were blocked/.test(t)) && (await pushCalls()).join() === "push_delete", (await pushCalls()).join());
  await page.evaluate(() => sessionStorage.removeItem("__perm"));
  if ((await settings(page)).on) await alerts(page, "disableAlerts");

  await enableWith(page);
  await page.evaluate(() => sessionStorage.removeItem("__pushStub"));
  await reload(page);
  await watchNotices(page);
  await waitFor(async () => (await settings(page)).on === false, 10000, "alerts off").catch(() => undefined);
  check("Subscription gone from the browser: alerts turn off on open", (await settings(page)).on === false && (await mockRows()).length === 0);
  const endedSays = async () => {
    await waitFor(async () => (await notices(page)).length > 0, 3000, "the notice").catch(() => undefined);
    const said = (await notices(page)).join(" | ");
    return [/no longer signed up/.test(said) && !/blocked/.test(said), said];
  };
  check("...and the notice doesn't speak of blocked notifications", ...(await endedSays()));

  // ICEPik has a new VAPID key, or what the phone kept is damaged.
  for (const [what, damage] of [["The subscription was made with another key", { vapidKey: "another-key" }], ["The phone's copy is damaged", { id: 7 }]]) {
    await clearMockRows();
    await enableWith(page);
    await writeCopyKey(page, "device", { ...(await readCopy(page, ["device"])).device, ...damage });
    await reload(page);
    await watchNotices(page);
    await waitFor(async () => (await settings(page)).on === false, 5000, "alerts off").catch(() => undefined);
    check(`${what}: alerts turn off on open`, (await settings(page)).on === false && (damage.id === 7 || (await mockRows()).length === 0));
    check("...with the notice that this phone is no longer signed up", ...(await endedSays()));
    if ((await settings(page)).on) await alerts(page, "disableAlerts");
  }
  await clearMockRows();

  // A new endpoint the worker couldn't hand over is sent on open.
  await enableWith(page);
  await writeCopyKey(page, "needsRenew", true);
  await page.evaluate(() => {
    const stub = JSON.parse(sessionStorage.getItem("__pushStub"));
    stub.endpoint = `${stub.endpoint}-renewed`;
    sessionStorage.setItem("__pushStub", JSON.stringify(stub));
  });
  await rememberDevice(page);
  await reload(page);
  await waitFor(async () => (await readCopy(page, ["needsRenew"]))?.needsRenew === false, 10000, "the renewal").catch(() => undefined);
  const renewed = await readCopy(page, ["needsRenew", "device"]);
  check("needsRenew: the new endpoint reaches the server on open", renewed?.needsRenew === false && renewed.device.endpoint.endsWith("-renewed"));

  // The same, but the phone has no network yet when ICEPik comes back to the
  // front.
  await writeCopyKey(page, "needsRenew", true);
  await page.evaluate(() => {
    const stub = JSON.parse(sessionStorage.getItem("__pushStub"));
    stub.endpoint = `${stub.endpoint}-again`;
    sessionStorage.setItem("__pushStub", JSON.stringify(stub));
  });
  await rememberDevice(page);
  await page.route(`${url}/`, (route) => (route.request().headers()["next-action"] ? route.abort() : route.continue()));
  const refreshed = await alerts(page, "refreshAlerts");
  await page.unroute(`${url}/`);
  const waiting = await readCopy(page, ["pending", "needsRenew"]);
  check("Without a network the refresh fails, and the new endpoint waits", refreshed === "failed" && Array.isArray(waiting?.pending) && waiting.needsRenew === true);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await waitFor(async () => (await readCopy(page, ["pending"]))?.pending === null, 10000, "the retry").catch(() => undefined);
  await sleep(300);
  const back = await readCopy(page, ["pending", "needsRenew", "device"]);
  check(
    "Back online: the server gets the new endpoint too, not only the squares",
    back?.pending === null && back.needsRenew === false && back.device.endpoint.endsWith("-again"),
    `pending: ${back?.pending !== null}, needsRenew: ${back?.needsRenew}, the new endpoint is ${back?.device.endpoint.endsWith("-again") ? "" : "not "}confirmed`,
  );

  // The worker's own renewal (pushsubscriptionchange) through /api/push/renew.
  const worker = context.serviceWorkers().find((w) => w.url() === `${url}/sw.js`);
  if (worker) {
    const stub = JSON.parse(await page.evaluate(() => sessionStorage.getItem("__pushStub")));
    const next = { endpoint: `${stub.endpoint}-2`, p256dh: stub.p256dh, auth: stub.auth };
    remember(next.endpoint);
    await worker.evaluate(
      (next) =>
        handleSubscriptionChange({
          newSubscription: { toJSON: () => ({ endpoint: next.endpoint, keys: { p256dh: next.p256dh, auth: next.auth } }) },
        }),
      next,
    );
    const after = await readCopy(page, ["needsRenew", "device"]);
    check("pushsubscriptionchange: the worker hands the new endpoint to /api/push/renew (204)", after?.needsRenew === false && after.device.endpoint === next.endpoint);
    await clearMockRows();
    await worker.evaluate(
      (next) =>
        handleSubscriptionChange({
          newSubscription: { toJSON: () => ({ endpoint: `${next.endpoint}-3`, keys: { p256dh: next.p256dh, auth: next.auth } }) },
        }),
      next,
    );
    check("...and sets needsRenew when the server refuses", (await readCopy(page, ["needsRenew"]))?.needsRenew === true);
  } else {
    check("The worker is reachable for the pushsubscriptionchange check", false, "no service worker handle");
  }
  await alerts(page, "disableAlerts");
  seen = await footprint(page);
  check("disableAlerts() leaves nothing", !seen.workers && !seen.database);

  // ICEPik is closed while alerts are being turned on, before the server's
  // answer is here. The subscription belongs to the browser, so the next page
  // gets the stand-in's too.
  await clearMockRows();
  await alerts(page, "updateAlertSettings", { placeIds: ["home"] });
  await alerts(page, "prepareAlerts");
  const held = await holdCreate(page);
  await startEnabling(page);
  await held.there();
  await rememberDevice(page);
  const stub = await page.evaluate(() => sessionStorage.getItem("__pushStub"));
  const crash = await context.newCDPSession(page);
  const crashed = page.waitForEvent("crash");
  crash.send("Page.crash").catch(() => undefined);
  await crashed;
  await page.close();
  const left = await openPicture(context);
  seen = await footprint(left);
  check("Closed while alerts are being turned on: the worker is still there", seen.workers === 1, JSON.stringify(seen));
  await left.close();
  await context.addInitScript((stub) => {
    if (!sessionStorage.getItem("__stubGiven")) sessionStorage.setItem("__pushStub", stub);
    sessionStorage.setItem("__stubGiven", "1");
  }, stub);
  const next = await openPage(context, { consent: false });
  await waitForMap(next);
  await waitFor(async () => (await footprint(next)).workers === 0, 5000, "the worker to go").catch(() => undefined);
  seen = await footprint(next);
  const alive = await next.evaluate(() => sessionStorage.getItem("__pushStub") !== null);
  check(
    "...and the next open, with alerts off, ends the subscription and removes the worker",
    !alive && !seen.workers && !seen.database && (await settings(next)).on === false,
    `subscription: ${alive}, ${JSON.stringify(seen)}`,
  );

  // A worker without a subscription belongs to a tab that shows Alerts.
  await alerts(next, "prepareAlerts");
  const other = await openPicture(context);
  await other.evaluate(() => sessionStorage.removeItem("__pushStub"));
  await other.goto(`${url}/`, { waitUntil: "domcontentloaded" });
  await waitForMap(other);
  await sleep(1500);
  check("A tab opened while another one shows Alerts leaves that one's worker alone", (await footprint(other)).workers === 1);
  await context.close();
}

// --- 8. Teardown ------------------------------------------------------------------

if (wants("teardown")) {
  await clearMockRows();
  const context = await newContext();
  const page = await openPage(context);
  await savePlaces(page);

  const order = async (run) => {
    await page.evaluate(() => (window.__alertLog.length = 0));
    await clearMockRequests();
    await run();
    const log = await page.evaluate(() => window.__alertLog.map((e) => e.name));
    return { log, calls: await pushCalls(), seen: await footprint(page), s: await settings(page) };
  };

  await enableWith(page);
  let r = await order(() => alerts(page, "disableAlerts"));
  check(
    "Turning off: delete on the server, then unsubscribe, then no copy and no worker",
    r.calls.join() === "push_delete" && r.log.indexOf("action") > -1 && r.log.indexOf("action") < r.log.indexOf("unsubscribe") && !r.seen.workers && !r.seen.database && r.s.on === false && (await mockRows()).length === 0,
    `${r.log.join(",")} | ${r.calls.join(",")} | ${JSON.stringify(r.seen)}`,
  );

  await enableWith(page);
  await page.route(`${url}/`, (route) => (route.request().headers()["next-action"] ? route.abort() : route.continue()));
  r = await order(() => alerts(page, "disableAlerts"));
  await page.unroute(`${url}/`);
  check(
    "Turning off offline: the delete fails, but unsubscribe still runs and nothing is left",
    r.log.includes("unsubscribe") && !r.seen.workers && !r.seen.database && r.s.on === false,
    `${r.log.join(",")} | ${JSON.stringify(r.seen)}`,
  );
  const goes = async () => {
    const left = (await mockRows()).length;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await waitFor(async () => (await mockRows()).length === 0, 5000, "the row to go").catch(() => undefined);
    return [left === 1 && (await mockRows()).length === 0, `${left} rows, then ${(await mockRows()).length}`];
  };
  check("...and the server's row goes once the connection is back", ...(await goes()));
  await clearMockRows();

  // Closed while the server doesn't answer: no alert may come any more.
  await enableWith(page);
  let first = true;
  await page.route(`${url}/`, (route) => {
    if (!first || !route.request().headers()["next-action"]) return route.continue();
    first = false;
  });
  await page.evaluate(() => {
    window.__alertLog.length = 0;
    void window.__icepikAlerts.disableAlerts();
  });
  const stops = () => page.evaluate(() => window.__alertLog.some((e) => e.name === "unsubscribe"));
  await waitFor(stops, 3000, "the subscription to end").catch(() => undefined);
  check("Turning off on a connection that hangs: the phone stops at once, not after the server's 10 seconds", await stops());
  const kept = (await mockRows()).length;
  await reload(page);
  await waitFor(async () => (await settings(page)).on === false && (await mockRows()).length === 0, 10000, "the row to go").catch(() => undefined);
  await page.unroute(`${url}/`);
  check("...and closed meanwhile, the next open deletes the server's row", kept === 1 && (await settings(page)).on === false && (await mockRows()).length === 0, `${kept} rows, then ${(await mockRows()).length}`);
  if ((await settings(page)).on) await alerts(page, "disableAlerts");
  await clearMockRows();

  // Clear this device, on /.
  await enableWith(page);
  await page.evaluate(() => (window.__alertLog.length = 0));
  await clearMockRequests();
  const rail = await page.locator(".rail-settings").isVisible();
  await page.click(rail ? ".rail-settings" : ".panel-settings");
  // The button opens the profile menu, with an entry for each of Settings' tabs.
  await page.click('#profile-menu [data-tab="privacy"]');
  await opened(page);
  await page.click('[data-opens="clear"]');
  await holdToTheEnd(page);
  await page.click(".modal .danger-button");
  await page.waitForSelector(".consent-text", { timeout: 30000 });
  const clearLog = await page.evaluate(() => window.__alertLog.map((e) => e.name));
  let seen = await footprint(page);
  check(
    "Clear this device on /: delete on the server, unsubscribe, no copy, no worker, settings gone",
    (await pushCalls()).includes("push_delete") && clearLog.includes("unsubscribe") && !seen.workers && !seen.database && (await settings(page)) === null && (await mockRows()).length === 0,
    `${clearLog.join(",")} | ${JSON.stringify(seen)}`,
  );

  // The same on a connection that hangs: the delete is sent again at the end.
  await page.reload({ waitUntil: "domcontentloaded" });
  await agree(page);
  await savePlaces(page);
  await enableWith(page);
  let stuck = 0;
  await page.route(`${url}/`, (route) => (route.request().headers()["next-action"] && stuck++ === 0 ? undefined : route.fallback()));
  await hurry(page, 10000);
  await page.click(rail ? ".rail-settings" : ".panel-settings");
  await page.click('#profile-menu [data-tab="privacy"]');
  await opened(page);
  await page.click('[data-opens="clear"]');
  await holdToTheEnd(page);
  await page.click(".modal .danger-button");
  await page.waitForSelector(".consent-text", { timeout: 30000 });
  await waitFor(async () => (await mockRows()).length === 0, 5000, "the row to go").catch(() => undefined);
  check("Clear this device while the connection hangs: the server's row goes once it is back", stuck > 0 && (await mockRows()).length === 0, `${(await mockRows()).length} rows, ${stuck} requests`);
  await page.unroute(`${url}/`);
  await clearMockRows();

  // And without any connection.
  await page.reload({ waitUntil: "domcontentloaded" });
  await agree(page);
  await savePlaces(page);
  await enableWith(page);
  await page.route(`${url}/`, (route) => (route.request().headers()["next-action"] ? route.abort() : route.fallback()));
  await page.click(rail ? ".rail-settings" : ".panel-settings");
  await page.click('#profile-menu [data-tab="privacy"]');
  await opened(page);
  await page.click('[data-opens="clear"]');
  await holdToTheEnd(page);
  await page.click(".modal .danger-button");
  await page.waitForSelector(".consent-text", { timeout: 30000 });
  await sleep(1000);
  await page.unroute(`${url}/`);
  check("Clear this device offline: the server's row goes once the connection is back", ...(await goes()));
  await clearMockRows();

  // Clear this device while alerts are being turned on, before the server's
  // answer is here: it comes while the device is being cleared, or not in time.
  // The reload leaves out the setup, which a cleared device shows again.
  for (const inTime of [true, false]) {
    await page.reload({ waitUntil: "domcontentloaded" });
    await agree(page);
    await savePlaces(page);
    await alerts(page, "updateAlertSettings", { placeIds: ["home"] });
    const held = await holdCreate(page);
    await openAlertsScreen(page);
    await pressTurnOn(page);
    await held.there();
    await rememberDevice(page);
    if (inTime) check("While alerts are being turned on, the server has its row and the phone nothing yet", (await mockRows()).length === 1 && (await settings(page)).on === false);
    await page.click("#settings-tab-privacy");
    await page.click('[data-opens="clear"]');
    await holdToTheEnd(page);
    await page.click(".modal .danger-button");
    if (inTime) {
      await page.waitForTimeout(1000);
      await held.letGo();
    }
    const cleared = await page.waitForSelector(".consent-text", { timeout: 20000 }).then(() => true, () => false);
    if (!inTime) {
      await held.letGo();
      await page.waitForTimeout(1500);
    }
    seen = await footprint(page);
    const kept = await settings(page);
    const rows = (await mockRows()).length;
    const nothing = cleared && !seen.workers && !seen.database && kept === null && !(await page.evaluate(() => sessionStorage.getItem("__pushStub")));
    const detail = `${JSON.stringify(seen)} | settings ${kept === null ? "none" : `on: ${kept.on}`} | ${rows} rows`;
    if (inTime) check("Clear this device meanwhile: nothing of the alerts is left, on the phone or the server, when the terms show", nothing && rows === 0, detail);
    // The server's row can't be reached then: it goes with the next push to it.
    else check("...and when the answer doesn't come in time, it brings nothing back to the phone", nothing, detail);
    await clearMockRows();
  }

  // Clear this device, in a second tab. The reload leaves out the setup, as
  // before.
  await page.reload({ waitUntil: "domcontentloaded" });
  await agree(page);
  await savePlaces(page);
  await enableWith(page);
  // The subscription is the browser's: the second tab has it too.
  const stub = await page.evaluate(() => sessionStorage.getItem("__pushStub"));
  const second = await openPicture(context);
  await second.evaluate((stub) => sessionStorage.setItem("__pushStub", stub), stub);
  await second.goto(url, { waitUntil: "domcontentloaded" });
  await waitForMap(second);
  await clearMockRequests();
  await second.click((await second.locator(".rail-settings").isVisible()) ? ".rail-settings" : ".panel-settings");
  // The button opens the profile menu, with an entry for each of Settings' tabs.
  await second.click('#profile-menu [data-tab="privacy"]');
  await opened(second);
  await second.click('[data-opens="clear"]');
  await holdToTheEnd(second);
  await second.click(".modal .danger-button");
  await second.waitForSelector(".consent-text", { timeout: 30000 });
  seen = await footprint(second);
  check(
    "Clear this device in a second tab turns the browser's alerts off",
    (await pushCalls()).includes("push_delete") && !seen.workers && !seen.database && (await mockRows()).length === 0,
    JSON.stringify(seen),
  );
  await second.close();

  if (withMarker) leaveOut("Deleting the account turns alerts off");
  else {
    // Deleting the account (an anonymous one, as the stand-in makes). Clearing
    // the device in the other tab brings the terms back in this one too: a reload
    // before that would catch the tab halfway, with its history not in order.
    await page.waitForSelector(".consent-text", { timeout: 30000 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await agree(page);
    await savePlaces(page);
    await enableWith(page);
    await clearMockRequests();
    await page.click((await page.locator(".rail-settings").isVisible()) ? ".rail-settings" : ".panel-settings");
    // The button opens the profile menu, with an entry for each of Settings' tabs.
    await page.click('#profile-menu [data-tab="privacy"]');
    await opened(page);
    await page.click('[data-opens="delete"]');
    await holdToTheEnd(page);
    await page.click('.modal button[type="submit"].danger-button');
    await waitFor(async () => (await settings(page))?.on === false, 15000, "alerts off").catch(() => undefined);
    seen = await footprint(page);
    check(
      "Deleting the account on / turns alerts off (delete, unsubscribe, no copy, no worker)",
      (await pushCalls()).includes("push_delete") && !seen.workers && !seen.database && (await mockRows()).length === 0,
      JSON.stringify(seen),
    );
  }
  await context.close();
}

// --- 9. The in-app notice -----------------------------------------------------------

if (wants("realtime")) {
  const context = await newContext({ position: HERE });
  const feed = await liveFeed(context);
  const page = await openPage(context);
  await waitFor(() => feed.listening(), 15000, "the Realtime join");
  // Time for the first position.
  await sleep(3000);
  await watchNotices(page);
  const sighting = (n, lat, lng) => ({
    id: `00000000-0000-4000-8000-${String(800 + n).padStart(12, "0")}`,
    agent_count: 1,
    vehicle_count: null,
    category: "raid",
    confirm_count: 0,
    dispute_count: 0,
    created_at: new Date().toISOString(),
    description: "Realtime fixture",
    expires_at: new Date(Date.now() + 3600000).toISOString(),
    lat,
    lng,
    location_label: `Realtime street ${n}`,
    verification_score: null,
    verification_status: "unverified",
  });
  const nearby = sighting(1, 39.956, -75.163); // ~0.27 mi away
  feed.insert(nearby);
  feed.insert(nearby);
  await sleep(3500);
  let seenNotices = (await notices(page)).filter((t) => t.startsWith("New sighting near you"));
  check("A new Realtime sighting within the distance shows the in-app notice once", seenNotices.length === 1 && seenNotices[0] === "New sighting near you: Raid, 0.3 mi away.", JSON.stringify(seenNotices));
  feed.insert(sighting(2, 39.99, -75.21)); // ~3.6 mi away
  await sleep(3500);
  seenNotices = (await notices(page)).filter((t) => t.startsWith("New sighting near you"));
  check("One beyond the distance shows nothing", seenNotices.length === 1);
  await context.close();
}

// --- 9b. The Alerts screen ----------------------------------------------------------

if (wants("screen")) {
  const context = await newContext({ position: HERE });
  const page = await openPage(context);
  await savePlaces(page, { work: false });
  await reload(page);
  const openSettings = async () => {
    const rail = await page.locator(".rail-settings").isVisible();
    await page.click(rail ? ".rail-settings" : ".panel-settings");
    // The button opens the profile menu, with an entry for each of Settings' tabs.
    await page.click('#profile-menu [data-tab="account"]');
    await opened(page, ".modal .settings");
  };
  const calls = () => page.evaluate(() => window.__alertLog.map((e) => e.name));
  const status = () => page.locator(".settings [role=status]").last().textContent();
  const focusedText = () => page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");
  const focusedOn = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return `focus on ${el?.tagName.toLowerCase()}.${el?.className} "${el?.textContent?.trim().slice(0, 40)}"`;
    });
  const tap = async () => {
    await page.evaluate(() => (window.__alertLog.length = 0));
    await page.click(".settings .primary-button", { force: true });
    await sleep(400);
  };

  await openSettings();
  check("Settings on / has an Alerts entry", (await page.locator("#settings-tab-alerts").count()) === 1);
  let seen = await footprint(page);
  check("Settings opening doesn't register a worker or create the database", !seen.workers && !seen.database, JSON.stringify(seen));

  await page.click("#settings-tab-alerts");
  await page.waitForSelector("#alerts-warning-title");
  check("Opening Alerts shows its settings at once, with focus on its tab", (await focusedText()) === "Alerts", await focusedText());
  check("...and alerts off: the warnings, and the button to turn them on", (await page.getByRole("button", { name: either("Turn on alerts") }).count()) === 1);
  await waitFor(async () => (await footprint(page)).workers === 1, 20000, "the worker to register");
  seen = await footprint(page);
  check("...and registers the worker, with no database yet", seen.workers === 1 && !seen.database, JSON.stringify(seen));

  const slider = page.locator("#alert-distance");
  const read = () => slider.evaluate((el) => ({ type: el.type, min: el.min, max: el.max, step: el.step, value: el.value, text: el.getAttribute("aria-valuetext") }));
  check("The distance is a slider with three stops, at 1 mile first", JSON.stringify(await read()) === '{"type":"range","min":"0","max":"2","step":"1","value":"0","text":"1 mile"}', JSON.stringify(await read()));
  check("...with a visible label", (await page.locator('label[for="alert-distance"]').textContent()).startsWith("Alert distance"));
  await slider.focus();
  await page.keyboard.press("End");
  await waitFor(async () => (await settings(page))?.distanceMiles === 5, 5000, "5 mi to be saved");
  check("The keyboard moves it to 5 mi, and it's saved", (await read()).text === "5 miles");
  await page.keyboard.press("Home");
  await waitFor(async () => (await settings(page))?.distanceMiles === 1, 5000, "1 mi to be saved");
  check("...and back to 1 mi", (await read()).text === "1 mile");
  await chooseUnits(page, "km");
  await waitFor(async () => (await read()).text.replace(/\s/g, " ") === "1.6 km", 5000, "the slider in kilometers");
  const stops = await page.locator(".settings .switch-row[aria-hidden] span").allTextContents();
  check("In kilometers the same three stops read 1.6, 3.2 and 8 km, and the saved distance stays", JSON.stringify(stops.map((s) => s.replace(/\s/g, " "))) === '["1.6 km","3.2 km","8 km"]' && (await settings(page))?.distanceMiles !== 1.6, JSON.stringify(stops));
  await chooseUnits(page, null);
  await waitFor(async () => (await read()).text === "1 mile", 5000, "the slider in miles again");
  check("...with the line about farther alerts", (await page.locator(".settings").textContent()).includes("a little farther away"));

  const text = await page.locator(".settings").textContent();
  // The second name is the one of builds before stage 3.
  const place = (id) => page.locator(`#alert-place-${id}-label, #alert-place-${id}`);
  check("An unset place says Not set and can't be switched on", text.includes("Not set") && (await place("work").evaluate((el) => el.closest("label").querySelector("input").disabled)));
  const order = await page.evaluate(() => {
    const at = (el) => (el ? [...document.querySelectorAll("*")].indexOf(el) : -1);
    const heading = document.querySelector("#alerts-warning-title");
    const box = document.querySelector('.settings input[type="checkbox"]:not([role])');
    const button = document.querySelector(".settings .primary-button");
    return [at(heading), at(box), at(button)];
  });
  check("The warning comes before the checkbox and the button", order[0] > 0 && order[0] < order[1] && order[1] < order[2], JSON.stringify(order));
  check("The warning is page content, not an alert region", (await page.locator(".settings [role=alert]").count()) === 0);
  check("The box starts unticked", !(await page.locator('.settings input[type="checkbox"]:not([role])').isChecked()));

  await tap();
  let log = await calls();
  check("No place and an unticked box: the tap calls neither subscribe nor the server", !log.includes("subscribe") && !log.includes("action"), log.join(","));
  check("...and a polite live region says why", (await status()).length > 0, await status());

  await place("home").evaluate((el) => el.closest("label").querySelector("input").click());
  await waitFor(async () => (await settings(page))?.placeIds?.includes("home"), 5000, "Home to switch on");
  await tap();
  log = await calls();
  check("A place on but the box unticked: neither is called", !log.includes("subscribe") && !log.includes("action"), log.join(","));
  check("...and the message asks for the box", (await status()).includes("Tick the box"), await status());

  await place("home").evaluate((el) => el.closest("label").querySelector("input").click());
  await waitFor(async () => !(await settings(page))?.placeIds?.includes("home"), 5000, "Home to switch off");
  await page.locator('.settings input[type="checkbox"]:not([role])').check();
  await tap();
  log = await calls();
  check("The box ticked but no place on: neither is called", !log.includes("subscribe") && !log.includes("action"), log.join(","));
  check("...and the message asks for a place", (await status()).includes("at least one place"), await status());

  await place("home").evaluate((el) => el.closest("label").querySelector("input").click());
  await waitFor(async () => (await settings(page))?.placeIds?.includes("home"), 5000, "Home to switch on");
  await sleep(1500);
  await clearMockRows();
  await page.evaluate(() => (window.__alertLog.length = 0));
  await page.click(".settings .primary-button", { force: true });
  await page.waitForSelector("#alerts-on-title", { timeout: 20000 });
  await rememberDevice(page);
  log = await page.evaluate(() => window.__alertLog);
  const sub = log.findIndex((e) => e.name === "subscribe");
  const act = log.findIndex((e) => e.name === "action");
  check("The real button calls subscribe() before the server action (inside the click: shown with the test's own button in part 3)", sub > -1 && (act === -1 || sub < act), log.map((e) => e.name).join(","));
  check("...the server now has one row", (await mockRows()).length === 1);
  await waitFor(async () => (await focusedText()) === "Alerts are on", 3000, "focus").catch(() => {});
  check("Alerts are on: focus moves to its heading", (await focusedText()) === "Alerts are on", await focusedText());
  check("...with the 30-day line and Turn off alerts", (await page.locator(".settings").textContent()).includes("30 days") && (await page.getByRole("button", { name: either("Turn off alerts") }).count()) === 1);

  const lastBox = page.locator("#last-label").locator("xpath=ancestor::label//input");
  const lastHint = () => page.locator("#last-label").locator("xpath=ancestor::label").textContent();
  const hints = {};
  for (const answer of ["denied", "unavailable", "granted"]) {
    await page.evaluate((answer) => {
      localStorage.setItem("icepik.location", answer);
      window.dispatchEvent(new StorageEvent("storage", { key: "icepik.location" }));
    }, answer);
    await sleep(100);
    hints[answer] = /isn't allowed/.test(await lastHint());
  }
  check("The option's hint says that location isn't allowed only when it is refused", hints.denied && !hints.unavailable && !hints.granted, JSON.stringify(hints));
  await lastBox.click();
  check("Turning on the last-opened option shows its warning first", (await page.locator("#last-title").count()) === 1 && (await settings(page)).lastLocation === false);
  check("...with focus on its heading", (await focusedText()) === "Alerts near where you last opened ICEPik", await focusedText());
  await page.getByRole("button", { name: either("Cancel", true) }).click();
  const focusedLabel = () => page.evaluate(() => document.activeElement?.getAttribute("aria-labelledby"));
  await waitFor(async () => (await focusedLabel()) === "last-label", 3000, "focus").catch(() => {});
  check(
    "Cancel leaves it off and returns focus to the switch",
    (await settings(page)).lastLocation === false && (await focusedLabel()) === "last-label",
    await focusedOn(),
  );
  await lastBox.click();
  await page.getByRole("button", { name: either("Turn on", true) }).click();
  await waitFor(async () => (await settings(page)).lastLocation === true, 5000, "the last-opened option");
  check("Turn on in that warning switches it on", true);
  await waitFor(async () => (await focusedLabel()) === "last-label", 3000, "focus").catch(() => {});
  check("...and returns focus to the switch too", (await focusedLabel()) === "last-label", await focusedOn());
  await lastBox.click();
  await waitFor(async () => (await settings(page)).lastLocation === false, 5000, "the option to switch off");
  check("Turning it off needs no confirmation", (await page.locator("#last-title").count()) === 0);

  // The server takes its time.
  const slow = async (route) => {
    if (route.request().headers()["next-action"]) await sleep(1500);
    await route.continue();
  };
  await page.route(`${url}/`, slow);
  await page.getByRole("button", { name: either("Turn off alerts") }).click();
  await sleep(700);
  check("While alerts are being turned off, focus stays on the button, which says so", (await focusedText()) === "Turning off…", await focusedOn());
  await waitFor(async () => (await mockRows()).length === 0, 15000, "the server row to go");
  await page.unroute(`${url}/`, slow);
  await page.waitForSelector("#alerts-warning-title");
  check("Turn off alerts deletes the server row and shows the warning again", (await page.locator("#alerts-warning-title").count()) === 1);
  check("...with the box unticked again", !(await page.locator('.settings input[type="checkbox"]:not([role])').isChecked()));

  // Whether a press turns them on, once the screen says it can.
  const turnsOn = async () => {
    await page.locator('.settings input[type="checkbox"]:not([role])').check();
    await page.getByText("Ready to turn on.").waitFor({ timeout: 5000 }).catch(() => undefined);
    await page.click(".settings .primary-button", { force: true });
    const on = await page.waitForSelector("#alerts-on-title", { timeout: 5000 }).then(() => true, () => false);
    if (on) await rememberDevice(page);
    return on;
  };
  const turnOffAgain = async () => {
    await page.getByRole("button", { name: either("Turn off alerts") }).click();
    await page.waitForSelector("#alerts-warning-title");
  };
  let onAgain = await turnsOn();
  check("They can be turned on again at once, without leaving Alerts", onAgain && (await mockRows()).length === 1, await status());
  if (onAgain) await turnOffAgain();

  // Alerts open in two tabs. Leaving them in one removes the worker of both;
  // the other has it again when the person comes back to it.
  const twin = await openPage(context, { consent: false });
  await waitForMap(twin);
  await openAlertsScreen(twin);
  await twin.click("#settings-tab-general");
  await waitFor(async () => (await footprint(page)).workers === 0, 10000, "the worker to go");
  await twin.close();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await waitFor(async () => (await footprint(page)).workers === 1, 5000, "the worker to come back").catch(() => undefined);
  check("Alerts closed in another tab: this one gets its worker back when the person returns", (await footprint(page)).workers === 1);
  onAgain = await turnsOn();
  check("...and alerts can be turned on", onAgain, await status());
  if (onAgain) await turnOffAgain();

  // Without a connection when Alerts opens, so the worker can't come.
  const needs = () => page.locator(".settings .button-row + .detail-hint").textContent();
  const gotReady = () => waitFor(async () => (await needs()) === "Ready to turn on.", 5000, "alerts to get ready").then(() => true, () => false);
  for (const [name, again] of [
    ["they get ready once the connection is back", () => page.evaluate(() => window.dispatchEvent(new Event("online")))],
    ["a press that finds them not ready makes the next one work", tap],
  ]) {
    await page.click("#settings-tab-general");
    await waitFor(async () => (await footprint(page)).workers === 0, 10000, "the worker to go");
    await page.evaluate(() => sessionStorage.setItem("__offline", "yes"));
    await page.click("#settings-tab-alerts");
    await page.locator('.settings input[type="checkbox"]:not([role])').check();
    await sleep(500);
    const missing = await needs();
    await page.evaluate(() => {
      sessionStorage.removeItem("__offline");
      window.__alertLog.length = 0;
    });
    await again();
    const ready = await gotReady();
    check(`Alerts opened without a connection: ${name}`, missing === "Still needed: wait while alerts get ready." && ready && !(await calls()).includes("subscribe"), `${missing} -> ${await needs()}`);
  }

  await page.click("#settings-tab-general");
  await waitFor(async () => (await footprint(page)).workers === 0, 10000, "the worker to go");
  seen = await footprint(page);
  check("Leaving with alerts off removes the worker and the database", !seen.workers && !seen.database && !seen.caches, JSON.stringify(seen));

  // The last-opened option on, alerts off, and alerts on again.
  const turnOn = async () => {
    await page.click("#settings-tab-alerts");
    await waitFor(async () => (await footprint(page)).workers === 1, 20000, "the worker to register");
    await pressTurnOn(page);
    await page.waitForSelector("#alerts-on-title", { timeout: 20000 });
    await rememberDevice(page);
  };
  await turnOn();
  await lastBox.click();
  await page.getByRole("button", { name: either("Turn on", true) }).click();
  await waitFor(async () => (await mockRows())[0]?.cells.length > (await expectedCells(page)).length, 10000, "the squares around the position");
  await page.getByRole("button", { name: either("Turn off alerts") }).click();
  await page.waitForSelector("#alerts-warning-title");
  await page.click("#settings-tab-general");
  await waitFor(async () => (await footprint(page)).workers === 0, 10000, "the worker to go");
  await turnOn();
  await sleep(2500);
  check(
    "The last-opened option doesn't come back by itself: off after turning alerts off and on, and the server has only the places",
    !(await lastBox.isChecked()) && (await settings(page)).lastLocation === false && JSON.stringify((await mockRows())[0]?.cells) === JSON.stringify(await expectedCells(page)),
    `switch: ${await lastBox.isChecked()}, ${(await mockRows())[0]?.cells.length} squares on the server, ${(await expectedCells(page)).length} around the places`,
  );
  await page.getByRole("button", { name: either("Turn off alerts") }).click();
  await page.waitForSelector("#alerts-warning-title");
  await page.click("#settings-tab-general");
  await waitFor(async () => (await footprint(page)).workers === 0, 10000, "the worker to go");

  // Another section and back while alerts are being turned on, and then a
  // second press, before the server's answer is here.
  const subscribed = () => page.evaluate(() => sessionStorage.getItem("__pushStub") !== null);
  await page.click("#settings-tab-alerts");
  await waitFor(async () => (await footprint(page)).workers === 1, 20000, "the worker to register");
  const held = await holdCreate(page);
  await pressTurnOn(page);
  await held.there();
  await rememberDevice(page);
  await page.click("#settings-tab-general");
  await page.waitForSelector("#alerts-warning-title", { state: "detached" });
  await page.click("#settings-tab-alerts");
  await page.waitForSelector("#alerts-warning-title");
  await sleep(1000);
  check("Leaving Alerts during 'Turning on…' and coming back doesn't end the subscription", await subscribed());
  await pressTurnOn(page);
  await held.letGo();
  await page.waitForSelector("#alerts-on-title", { timeout: 20000 });
  await sleep(1500);
  check(
    "...and after a second press too, 'Alerts are on' is true: one subscription, one row, alerts on",
    (await subscribed()) && (await mockRows()).length === 1 && (await settings(page)).on === true && (await page.locator("#alerts-on-title").count()) === 1,
    `subscription: ${await subscribed()}, ${(await mockRows()).length} rows, on: ${(await settings(page)).on}, ${await status()}`,
  );
  await alerts(page, "disableAlerts");

  // Blocked, then allowed in the browser's settings, with this page open all
  // the time: "then come back here" is enough.
  await reload(page);
  await page.evaluate(() => sessionStorage.setItem("__perm", "denied"));
  await openSettings();
  await page.click("#settings-tab-alerts");
  const help = page.locator(".settings").getByText("Notifications are blocked for ICEPik.");
  const button = page.getByRole("button", { name: either("Turn on alerts") });
  await help.waitFor();
  const none = (await button.count()) === 0;
  await page.evaluate(() => {
    sessionStorage.removeItem("__perm");
    window.dispatchEvent(new Event("focus"));
  });
  await button.waitFor({ timeout: 5000 }).catch(() => undefined);
  check("Notifications allowed in the browser's settings: Alerts can be turned on, without opening it again", none && (await button.count()) === 1 && (await help.count()) === 0);
  await waitFor(async () => !(await page.locator(".settings").textContent()).includes("wait while alerts get ready"), 20000, "alerts to get ready").catch(() => undefined);
  await page.locator(".settings input[type=checkbox]:not([role])").check();
  check("...and nothing is still missing", (await page.locator(".settings").textContent()).includes("Ready to turn on"), (await page.locator(".settings .button-row + .detail-hint").textContent()));
  await page.evaluate(() => sessionStorage.setItem("__block", "yes"));
  await button.click();
  await help.waitFor();
  await sleep(300);
  check("Notifications blocked when the browser asks: focus goes to what explains it", (await focusedText()).startsWith("Notifications are blocked for ICEPik."), await focusedOn());
  await context.close();
}

// --- 9c. The sender -----------------------------------------------------------------

if (wants("sender")) {
  const sender = await loadSender();
  const b64 = (bytes) => Buffer.from(bytes).toString("base64url");
  const phone = await webcrypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const p256dh = b64(await webcrypto.subtle.exportKey("raw", phone.publicKey));
  const auth = b64(webcrypto.getRandomValues(new Uint8Array(16)));
  const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const phones = (count) =>
    Array.from({ length: count }, (_, i) => ({ id: uuid(i + 1), endpoint: `https://fcm.googleapis.com/fcm/send/sender-test-${i}`, p256dh, auth }));
  const sighting = { id: uuid(999), lat: 39.95, lng: -75.17, category: "raid", created_at: new Date().toISOString() };
  const first = { type: "INSERT", table: "sightings", record: sighting };

  // One call. targets: what the database answers each time it is asked whom to
  // alert (the last one again after that).
  async function run(body, targets) {
    const seen = { asked: 0, sent: [], next: 0 };
    const result = await sender.call(body, (url) => {
      if (url.endsWith("/rpc/push_targets")) return targets[Math.min(seen.asked++, targets.length - 1)]();
      if (url.endsWith("/functions/v1/push-sightings")) seen.next++;
      else if (!url.includes("/rpc/")) seen.sent.push(url);
      return url.endsWith("/rpc/push_vapid_get") ? Response.json(null) : new Response(null, { status: 204 });
    });
    return { ...seen, ...result, each: new Set(seen.sent).size };
  }
  const rows = (count) => () => Response.json(phones(count));
  const refuses = () => new Response("{}", { status: 503 });
  const breaks = () => {
    throw new TypeError("fetch failed");
  };
  const told = ({ asked, sent, each, next, waits, log }) => JSON.stringify({ asked, sent: sent.length, each, next, waits, log });

  let r = await run(first, [rows(3)]);
  check("The sender asks once whom to alert, and sends each phone one alert", r.asked === 1 && r.sent.length === 3 && r.each === 3, told(r));
  r = await run(first, [refuses, breaks, rows(200)]);
  check(
    "When the database doesn't answer it asks again, 2 and then 6 seconds later, and each phone still gets one alert",
    r.asked === 3 && r.waits.join() === "2000,6000" && r.sent.length === 200 && r.each === 200 && r.next === 1,
    told(r),
  );
  r = await run({ next: { sighting, after: uuid(200) } }, [refuses, rows(3)]);
  check("...on a later page too", r.asked === 2 && r.sent.length === 3 && r.each === 3 && r.next === 0, told(r));
  r = await run(first, [breaks]);
  check("After the third time it gives up, and logs only that", r.asked === 3 && !r.sent.length && r.log === '{"event":"push-sightings","error":"unexpected"}', told(r));
  r = await run(first, [() => (sender.pass(100_000), refuses()), rows(3)]);
  check("It doesn't ask again when it is too late to send", r.asked === 1 && !r.sent.length, told(r));
  await new Promise((done) => setTimeout(done, 500));
  check("It sends nothing any more once its work is done", sender.strays() === 0, `${sender.strays()} requests`);
}

await browser.close();
stopChildren();
serverLog.end();
await new Promise((resolve) => serverLog.on("finish", resolve));

// --- 10. Leaks ---------------------------------------------------------------------

const holds = (text) => [...secrets].some((secret) => text.includes(secret));
check("No endpoint, key, secret, id or coordinate in any request URL", !holds(requestUrls.join("\n")));
check("...nor in any console message", !holds(consoleLines.join("\n")));
const appOutput = readFileSync(serverLogPath, "utf8");
const leakingLines = appOutput.split("\n").filter(holds);
check(
  "...nor in the app's output",
  leakingLines.length === 0,
  leakingLines.every((line) => line.trimStart().startsWith("└─ ƒ"))
    ? `${leakingLines.length} line(s), all from next dev's own log of Server Function arguments (next.config.ts logging.serverFunctions)`
    : `${leakingLines.length} line(s)`,
);
check("...nor in this script's output", !holds(printed.join("\n")));

const failures = results.filter((ok) => !ok).length;
console.log(`\n${failures ? `${failures} check(s) FAILED` : "All checks passed"} (${results.length} checks).`);
console.log(`The app's output is in ${serverLogPath}`);
summary(["checks", "passed", "failed"], [results.length, results.length - failures, failures], failed);
process.exit(failures ? 1 : 0);
