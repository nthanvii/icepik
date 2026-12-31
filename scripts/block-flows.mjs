// Drives the map's side of moderation (lib/features.ts, moderation) in
// Chromium: what a blocked person, and everybody else, sees and sends.
//
//   - marker: which browser gets the cookie, what it holds, when it goes;
//   - blocked: what still works with a marker, also without a connection;
//   - leaving: clearing the device and deleting the account, before and during
//     a block;
//   - refused: posts, votes and photos that the app didn't stop by itself;
//   - login: another account is refused, and the one that was there stays;
//   - hidden: reports that a moderator hid, and what their author is told;
//   - requests: what Supabase sees of a blocked person and of anybody else;
//   - off: a build with the feature switched off, which deletes every marker.
//
//   node scripts/block-flows.mjs [--only marker,blocked,...]
//   Options: --url http://127.0.0.1:3000  --shots <dir>
//
// Stand-in only. Build the app as in scripts/mock-supabase.mjs, with
// NEXT_PUBLIC_FEATURES_FOR_CHECKS=moderation, and start the app and the
// stand-in with the same made-up BLOCK_MARKER_KEY (64 hex characters), which
// this script needs too. --only off wants a build without the feature. The
// other parts leave it out, and each part can have a stand-in of its own.
import { createHmac, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import { holdToTheEnd as hold } from "./lib/app-states.mjs";
import { cli, fail, summary } from "./lib/cli.mjs";
import { liveFeed } from "./lib/live-feed.mjs";
import { opened } from "./lib/opened.mjs";
import { blockCarto } from "./stand-in-tile.mjs";

const args = cli({
  name: "scripts/block-flows.mjs",
  about: "drives the map's side of moderation in Chromium, against the stand-in.",
  flags: { url: "url:the app (default http://127.0.0.1:3000)", only: "a,b:only these parts (marker, blocked, leaving, refused, login, hidden, requests, off)", shots: "dir:screenshots for a person" },
  example: "node scripts/block-flows.mjs --only marker",
});
const url = args.url ?? "http://127.0.0.1:3000";
const MOCK = "http://127.0.0.1:54321";
const KEY = process.env.BLOCK_MARKER_KEY ?? "";
if (!/^[0-9a-f]{64}$/.test(KEY)) fail("no-key", "No BLOCK_MARKER_KEY", "Set the made-up key that the app and the stand-in were started with");
const only = args.only?.split(",");
const wants = (name) => (only ? only.includes(name) : name !== "off");

const { chromium } = createRequire(import.meta.url)("playwright");
const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
for (const event of ["unhandledRejection", "uncaughtException"]) {
  process.on(event, (error) => {
    const line = /block-flows\.mjs:(\d+)/g;
    console.error(`Stopped: ${firstLine(error)} (lines ${[...String(error?.stack).matchAll(line)].map((m) => m[1]).join(", ")})`);
    if (args.shots && last) void last.screenshot({ path: join(args.shots, "stopped.png") }).finally(() => process.exit(2));
    else process.exit(2);
  });
}
const results = [];
const failed = [];
function check(name, ok, detail = "") {
  results.push(ok);
  if (!ok) failed.push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `\n      ${detail}` : ""}`);
}

// --- Dates and markers --------------------------------------------------------

const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const markerFor = (date, key = KEY) =>
  `${date}.${createHmac("sha256", Buffer.from(key, "hex")).update(`icepik-until ${date}`).digest("base64url")}`;
// As the browser of these checks shows it: Philadelphia, where a block ends
// the evening before.
const shown = (date) => {
  const at = new Date(`${date}T00:00:00Z`);
  const part = (options) => at.toLocaleString("en-US", { timeZone: "America/New_York", ...options });
  return `${part({ month: "long", day: "numeric" })}, ${part({ hour: "numeric", minute: "2-digit" })}`;
};
const BLOCKED = (date) =>
  `You can't post, confirm or dispute sightings until ${shown(date)}, because a moderator blocked an account used in this browser. The map and your alerts still work.`;
const ACCOUNT = (date) =>
  `In this browser you can't save, make or log in to another account until ${shown(date)}. You can still log in to the blocked account.`;
const NO_DELETE = (date) => `You can't delete this account until ${shown(date)}, because a moderator blocked it.`;
const OTHER = (date) => `You can't use this account in this browser until ${shown(date)}.`;
const STAYS = (date) =>
  `One thing stays in this browser: the date until which you can't post (${shown(date)}). Under Privacy, “The cookie for a block” says what it can show.`;
// Without the narrow space that some versions of Chromium put before "PM".
const plain = (text) => (text ?? "").replace(/\s+/g, " ").trim();

// --- The stand-in ---------------------------------------------------------------

const mock = async (path, body) =>
  (await fetch(`${MOCK}${path}`, body && { method: "POST", body: JSON.stringify(body) })).json();
const requests = () => mock("/__mock/requests");
const forget = () => mock("/__mock/requests", {});
const block = (id, days, more = {}) => mock("/__mock/block", { id, until: inDays(days), ...more });
const lift = (id) => mock("/__mock/block", { id, lift: true });
const newPassword = () => `${randomBytes(9).toString("base64url")} bk test words`;
const newUsername = () => `bktest_${randomBytes(5).toString("hex")}`;
// A saved account made somewhere else, with a recovery key.
async function savedAccount() {
  const username = newUsername();
  const password = newPassword();
  const { user, access_token } = await mock("/auth/v1/signup", {});
  const headers = { authorization: `Bearer ${access_token}` };
  await fetch(`${MOCK}/auth/v1/user`, { method: "PUT", headers, body: JSON.stringify({ email: `${username}@icepik.invalid`, password }) });
  const login = await mock("/auth/v1/token?grant_type=password", { email: `${username}@icepik.invalid`, password });
  const key = await (await fetch(`${MOCK}/rest/v1/rpc/create_recovery_key`, { method: "POST", headers: { authorization: `Bearer ${login.access_token}` }, body: "{}" })).json();
  return { id: user.id, username, password, key };
}

// --- Driving the app ---------------------------------------------------------------

const browser = await chromium.launch();
let last = null;
async function newPage({ size = "1280x800", marker, feed, soon = false, agreed = true, go = true } = {}) {
  const [width, height] = size.split("x").map(Number);
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: args.shots ? 2 : 1,
    hasTouch: width < 1280,
    timezoneId: "America/New_York",
    locale: "en-US",
    permissions: ["geolocation"],
    // Beside the stand-in's first sighting, near enough to vote.
    geolocation: { latitude: 39.9526, longitude: -75.1652 },
  });
  context.setDefaultTimeout(15_000);
  if (marker) await giveCookie(context, marker);
  await context.addInitScript((soon) => {
    localStorage.setItem("icepik.location", "denied");
    localStorage.setItem("icepik.setup", "done");
    // A computer whose only network is its own counts as offline.
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => !window.__offline });
    // The author's message comes at a random moment: within two seconds here.
    if (soon) Math.random = () => 0.0009;
  }, soon);
  const live = feed ? await liveFeed(context, feed) : null;
  const page = await context.newPage();
  await blockCarto(page);
  await page.route("**/api/search**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify([{ display_name: "Rittenhouse Square, Philadelphia, Pennsylvania", lat: "39.9496", lon: "-75.1718" }]) }),
  );
  await page.route("**/api/reverse**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ street: "Walnut Street", block: null }) }),
  );
  page.on("pageerror", (error) => console.error(`      page error: ${firstLine(error)}`));
  page.live = live;
  last = page;
  if (go) {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    if (agreed) await agree(page);
  }
  return page;
}
async function agree(page) {
  await page.waitForSelector(".consent-text");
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
  await pins(page);
}
const pins = (page) => page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 60000 });
async function reopen(page) {
  await page.reload({ waitUntil: "domcontentloaded" });
  await pins(page);
}
const giveCookie = (context, value) =>
  context.addCookies([{ name: "__Host-icepik-until", value, domain: "127.0.0.1", path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
const markerOf = async (page) => (await page.context().cookies()).find((c) => c.name === "__Host-icepik-until") ?? null;
async function until(what, wanted, ms = 10_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await what();
    if (wanted(value) || Date.now() > end) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
const marker = (page, value) => until(async () => (await markerOf(page))?.value ?? null, (now) => now === value);
const sessionOf = async (page) => {
  const value = (await page.context().cookies(url)).find((c) => c.name === "sb-127-auth-token")?.value;
  try {
    return JSON.parse(Buffer.from(decodeURIComponent(value).replace(/^base64-/, ""), "base64url").toString("utf8"));
  } catch {
    return null;
  }
};
const account = async (page) => (await until(() => sessionOf(page), Boolean, 15_000))?.user.id;
// What the app says in its message box.
const notice = (page) =>
  page.evaluate(() => [...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1)?.textContent ?? "").then(plain);
const says = async (page, text, ms) => (await until(() => notice(page), (now) => now === text, ms)) === text;
const front = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const quiet = (page) => page.waitForLoadState("networkidle").catch(() => {});
async function openSettings(page, tab = "account") {
  await page.click((await page.locator(".rail-settings").isVisible()) ? ".rail-settings" : ".panel-settings");
  await page.click(`#profile-menu [data-tab="${tab}"]`);
  await opened(page, ".modal .settings");
}
async function closeSettings(page) {
  await page.keyboard.press("Escape");
  await page.waitForSelector(".modal", { state: "detached" });
}
// Clear this device: hold the button to the end, then answer the last question.
async function clear(page) {
  await hold(page);
  await page.click(".modal .form .danger-button");
}
const settingsText = (page) => page.locator(".modal .settings").innerText().then(plain);
async function login(page, { username, password }) {
  await openSettings(page);
  await page.click('[data-opens="login"]');
  await page.waitForSelector(".account-form");
  await page.getByLabel("Username").fill(username);
  await page.locator('.account-form input[type="password"]').fill(password);
  await page.press('.account-form input[type="password"]', "Enter");
}
const formError = (page) => page.waitForSelector(".modal .form-error", { timeout: 15000 }).then((e) => e.textContent()).then(plain);
async function openReport(page) {
  await page.fill(".search input", "rittenhouse square");
  await page.press(".search input", "Enter");
  await page.locator(".search-results button").first().click();
  await page.waitForTimeout(800);
  await page.click(".report-button");
  await opened(page, ".modal .report-form");
}
async function fillReport(page, text) {
  await page.locator(".modal .choice").first().click();
  const details = page.locator(".modal .add-details:not(.add-photos)");
  if (await details.count()) await details.click();
  await page.locator(".modal textarea").fill(text);
  await page.click(".modal .report-submit");
}
async function post(page, text) {
  await openReport(page);
  await fillReport(page, text);
  await page.waitForSelector(".modal", { state: "detached" });
  await page.keyboard.press("Escape");
}
const rows = (page) => page.locator(".report-list .report-row").count();
async function openCard(page, index = 0) {
  await page.locator(".report-list .report-row").nth(index).click();
  await page.waitForSelector(".detail-card");
  await page.waitForTimeout(550);
}
async function shot(page, name) {
  if (!args.shots) return;
  mkdirSync(args.shots, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(args.shots, `${name}.png`) });
}
const close = (page) => page.context().close();

const up = await Promise.all([url, `${MOCK}/__mock/block`].map((at) => fetch(at).then((r) => r.ok, () => false)));
if (!up.every(Boolean)) fail("not-running", "The app or the stand-in doesn't answer", "Start both (see the top of this file)");

// --- marker ----------------------------------------------------------------------

if (wants("marker")) {
  const page = await newPage();
  const id = await account(page);
  await quiet(page);
  check("Nobody has a marker without a block", (await markerOf(page)) === null);
  await block(id, 7);
  const said = await notice(page);
  await front(page);
  await quiet(page);
  await page.waitForTimeout(1500);
  check("A block that is made while ICEPik is open says nothing", (await notice(page)) === said && !(await page.locator(".modal").count()), await notice(page));
  await reopen(page);
  check("On opening ICEPik with the blocked account, the message says until when", await says(page, BLOCKED(inDays(7))), await notice(page));
  await shot(page, "blocked-message");
  check("This browser gets the marker: the date and its signature, nothing else", (await marker(page, markerFor(inDays(7)))) === markerFor(inDays(7)));
  const cookie = await markerOf(page);
  check(
    "The cookie is out of reach of scripts, only for this site, and ends with the block",
    cookie?.httpOnly && cookie.secure && cookie.sameSite === "Lax" && cookie.path === "/" && !cookie.domain.startsWith(".") && Math.abs(cookie.expires - Date.parse(`${inDays(7)}T00:00:00Z`) / 1000) < 5,
    JSON.stringify({ ...cookie, value: "" }),
  );
  const kept = await page.evaluate((date) => [localStorage, sessionStorage].some((store) => JSON.stringify(store).includes(date)), inDays(7));
  check("Nothing else in the browser holds the date", !kept);

  // Longer, shorter, lifted.
  await block(id, 1);
  await reopen(page);
  await quiet(page);
  await page.waitForTimeout(1000);
  check("A shorter block doesn't replace a longer one", (await markerOf(page))?.value === markerFor(inDays(7)));
  await block(id, 30);
  await reopen(page);
  check("A longer one does", (await marker(page, markerFor(inDays(30)))) === markerFor(inDays(30)));
  await lift(id);
  await reopen(page);
  check("A lifted block takes its marker away", (await marker(page, null)) === null);
  await page.waitForTimeout(500);
  await reopen(page);
  await quiet(page);
  check("...and then nothing says that there was one", !(await notice(page)).includes("moderator"), await notice(page));
  await giveCookie(page.context(), markerFor(inDays(7)));
  await reopen(page);
  check("...also an older marker, from before the block was made longer", (await marker(page, null)) === null);
  await giveCookie(page.context(), markerFor(inDays(31)));
  await reopen(page);
  await quiet(page);
  await page.waitForTimeout(1000);
  check("...but not a later one, which is another block's", (await markerOf(page))?.value === markerFor(inDays(31)));
  await close(page);

  // Markers that don't count.
  for (const [name, value] of [
    ["with a wrong signature", markerFor(inDays(7), "ab".repeat(32))],
    ["whose date was changed", `${inDays(30)}.${markerFor(inDays(7)).split(".")[1]}`],
    ["whose day has come", markerFor(inDays(0))],
    ["that is no marker at all", "2027"],
    // The stand-in's lifted_dates, which the server asked for after an earlier page.
    ["with a date on which no block counts any more", markerFor(inDays(9))],
  ]) {
    const other = await newPage({ marker: value });
    check(`A cookie ${name} goes, and stops nobody`, (await marker(other, null)) === null && Boolean(await account(other)));
    await close(other);
  }

  // Who gets one.
  const saved = await savedAccount();
  await block(saved.id, 7);
  const late = await newPage();
  await account(late);
  await login(late, saved);
  check("Logging in to the blocked account works, and says that it is blocked", await says(late, BLOCKED(inDays(7)), 15_000), await notice(late));
  await quiet(late);
  await reopen(late);
  await says(late, BLOCKED(inDays(7)));
  check("A browser that logs in during the block gets the marker too", (await marker(late, markerFor(inDays(7)))) === markerFor(inDays(7)));
  await close(late);

  // The server's list of dates that no longer count, ten minutes later. Its
  // own code runs here, with a clock and a database of ours.
  {
    const cookie = { value: markerFor(inDays(9)) };
    let now = Date.now();
    globalThis.blockMarkerParts = {
      "server-only": {},
      "node:crypto": await import("node:crypto"),
      "node:timers/promises": { setTimeout: async () => {} },
      "next/headers": { cookies: async () => ({ get: () => cookie, set: () => {} }) },
      "./features": { featureOn: () => true },
      "./supabase/admin": { createAdminClient: () => ({ rpc: async () => ({ data: [inDays(9)] }) }) },
      clock: { now: () => now },
    };
    const code = stripTypeScriptTypes(readFileSync("lib/block-marker.ts", "utf8"))
      .replace(/^import type .*$/gm, "")
      .replace(/^import "server-only";$/gm, "")
      .replace(/^import (\{.*\}) from "(.+)";$/gm, (_, names, from) => `const ${names.replace(" as ", ": ")} = globalThis.blockMarkerParts["${from}"];`)
      .replaceAll("Date.now()", "globalThis.blockMarkerParts.clock.now()");
    const { readMarker, renewLiftedDates } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
    await renewLiftedDates();
    const fresh = await readMarker();
    now += 11 * 60_000;
    const old = await readMarker();
    check("The list of dates that no longer count takes markers away for ten minutes, and an older one takes none", fresh.stale && !fresh.until && !old.stale && old.until === inDays(9), JSON.stringify([fresh, old]));
  }

  // An account that waits to be deleted.
  const before = (await mock("/__mock/block")).marked;
  const waits = await newPage();
  const waiting = await account(waits);
  await block(waiting, 30, { wait: true });
  await reopen(waits);
  const set = (await marker(waits, markerFor(inDays(30)))) === markerFor(inDays(30));
  const after = await until(async () => (await mock("/__mock/block")).marked, (now) => now > before, 20_000);
  check("The database hears once that a browser of an account to be deleted has its marker", set && after === before + 1, `${before}, ${after}`);
  await close(waits);
}

// --- blocked ---------------------------------------------------------------------

if (wants("blocked")) {
  for (const size of ["1280x800", "390x844"]) {
    const page = await newPage({ size, feed: {} });
    const id = await account(page);
    await quiet(page);
    await block(id, 7);
    await reopen(page);
    await says(page, BLOCKED(inDays(7)));
    await marker(page, markerFor(inDays(7)));
    await quiet(page);
    await shot(page, `blocked-${size}`);
    await forget();
    await page.click(".report-button");
    check(`Submit a report says why not, and opens nothing (${size})`, (await says(page, BLOCKED(inDays(7)))) && !(await page.locator(".pick-banner, .modal").count()));
    check(`...without a request (${size})`, (await requests()).length === 0, JSON.stringify(await requests()));
    await openSettings(page);
    const text = await settingsText(page);
    check(`Settings says it in place of Save account (${size})`, text.includes(ACCOUNT(inDays(7))) && !/Save it/.test(text) && !(await page.locator('[data-opens="save"]').count()) && (await page.locator('[data-opens="login"]').count()) === 1, text);
    await shot(page, `settings-${size}`);
    await page.click('[data-opens="clear"]').catch(() => {});
    if (!(await page.locator(".modal .settings").innerText()).includes("One thing stays")) {
      await closeSettings(page);
      await openSettings(page, "privacy");
      await page.click('[data-opens="clear"]');
    }
    check(`Clear this device says that the date stays (${size})`, (await settingsText(page)).includes(STAYS(inDays(7))), await settingsText(page));
    await shot(page, `clear-${size}`);
    await clear(page);
    await page.waitForSelector(".consent-text", { timeout: 20000 });
    check(`...and it does, but the account goes (${size})`, (await markerOf(page))?.value === markerFor(inDays(7)) && (await sessionOf(page)) === null);
    await forget();
    await agree(page);
    // The setup, as on a first visit.
    await opened(page, ".setup [data-setup-next]");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".setup", { state: "detached" });
    await quiet(page);
    await page.waitForTimeout(1500);
    check(`After it the map works, no account is made, and nothing mentions the block (${size})`, (await sessionOf(page)) === null && !(await requests()).some((r) => r.path === "/auth/v1/signup") && (await page.locator(".starter").count()) === 0 && !(await notice(page)).includes("moderator"), await notice(page));
    await page.click(".report-button");
    check(`...until somebody tries to post (${size})`, await says(page, BLOCKED(inDays(7))), await notice(page));
    await openSettings(page);
    const quietly = await settingsText(page);
    await page.click('[data-opens="login"]');
    await page.waitForSelector(".account-form");
    const aloud = await settingsText(page);
    check(`Settings then says it only in the log-in form (${size})`, !quietly.includes("blocked account") && aloud.includes(ACCOUNT(inDays(7))), `${quietly}\n      ${aloud}`);
    await closeSettings(page);
    await openSettings(page, "privacy");
    await page.click('[data-opens="clear"]');
    const again = await settingsText(page);
    check(`...and not in Clear this device (${size})`, again.includes("Clear this device") && !again.includes("One thing stays"), again);
    await close(page);
  }

  // A marker that came after the page was sent, before an account is made.
  {
    const page = await newPage({ agreed: false });
    await page.waitForSelector(".consent-text");
    await giveCookie(page.context(), markerFor(inDays(7)));
    await forget();
    await agree(page);
    await quiet(page);
    await page.waitForTimeout(1500);
    check("Before it makes an account, the app asks ICEPik's server for a marker", (await sessionOf(page)) === null && !(await requests()).some((r) => r.path === "/auth/v1/signup") && (await page.locator(".starter").count()) === 0);
    await close(page);
  }
  // A marker that no longer counts, but that the page still knows.
  {
    const page = await newPage({ marker: markerFor(inDays(7)), feed: {} });
    await quiet(page);
    await forget();
    await giveCookie(page.context(), markerFor(inDays(9)));
    const made = await account(page);
    const sent = await requests();
    check("Without an account, a page asks once more by itself whether its marker still counts, and Supabase hears nothing of it", Boolean(made) && (await markerOf(page)) === null && sent.find((r) => r.method !== "OPTIONS")?.path === "/auth/v1/signup", JSON.stringify(sent.slice(0, 4)));
    await close(page);
  }

  // Somebody blocked can still take their own sighting off the map: that ends
  // its link to their account.
  for (const size of ["1280x800", "390x844"]) {
    const page = await newPage({ size, feed: {} });
    const id = await account(page);
    await quiet(page);
    const headers = { authorization: `Bearer ${(await sessionOf(page)).access_token}` };
    await fetch(`${MOCK}/rest/v1/sightings`, { method: "POST", headers, body: JSON.stringify({ lat: 39.952, lng: -75.166, category: "patrol", location_label: "Own Street" }) });
    await block(id, 7);
    await reopen(page);
    await says(page, BLOCKED(inDays(7)));
    await marker(page, markerFor(inDays(7)));
    await quiet(page);
    const own = page.locator(".report-list .report-row").filter({ hasText: "Own Street" });
    const linked = async () => (await (await fetch(`${MOCK}/rest/v1/sighting_reporters`, { headers })).json()).length;
    const before = [await until(() => own.count(), (now) => now === 1), await linked()];
    // On a phone the list is a tab of its own, and the message lies over its top.
    await page.click(".notice button");
    if (size === "390x844") await page.click(".rail-reports");
    await own.first().click();
    await page.waitForSelector(".detail-card");
    await page.getByRole("button", { name: "Delete this sighting" }).click();
    await shot(page, `delete-own-${size}`);
    await page.locator(".confirm-row .danger-button").click();
    const said = await says(page, "Sighting deleted.");
    const after = [await until(() => own.count(), (now) => now === 0), await linked()];
    check(`A blocked person can delete their own sighting that is on the map, with a marker (${size})`, said && before.join() === "1,1" && after.join() === "0,0", `${before} then ${after}: ${await notice(page)}`);
    check(`...and the block and its marker stay (${size})`, (await markerOf(page))?.value === markerFor(inDays(7)) && (await page.click(".report-button"), await says(page, BLOCKED(inDays(7)))), await notice(page));
    await close(page);
  }

  // Voting, with an account and without one.
  const page = await newPage({ marker: markerFor(inDays(7)) });
  await quiet(page);
  await openCard(page);
  check("A browser with a marker makes no account", (await sessionOf(page)) === null);
  await page.click(".vote-up");
  check("...and a vote there says why not", await says(page, BLOCKED(inDays(7))), await notice(page));
  await close(page);

  // Without a connection.
  const away = await newPage();
  const id = await account(away);
  await quiet(away);
  await block(id, 7);
  await reopen(away);
  await marker(away, markerFor(inDays(7)));
  await quiet(away);
  await away.evaluate(() => {
    window.__offline = true;
    window.dispatchEvent(new Event("offline"));
  });
  await away.context().setOffline(true);
  await away.click(".report-button");
  check("Without a connection, Submit a report says it too", await says(away, BLOCKED(inDays(7))));
  check("...the sightings are still there", (await rows(away)) > 0);
  await openSettings(away, "privacy").catch(() => {});
  await away.click('[data-opens="clear"]');
  const start = Date.now();
  await clear(away);
  await away.waitForSelector(".consent-text", { timeout: 20000 }).catch(() => {});
  check("...and Clear this device works", (await sessionOf(away)) === null && (await markerOf(away)) !== null && Date.now() - start < 15_000, `${Date.now() - start} ms`);
  await close(away);

  // The setup.
  const setup = await newPage({ marker: markerFor(inDays(7)), go: false });
  await setup.addInitScript(() => localStorage.removeItem("icepik.setup"));
  await setup.goto(url, { waitUntil: "domcontentloaded" });
  await setup.waitForSelector(".consent-text");
  await agree(setup);
  await opened(setup, ".setup [data-setup-next]");
  for (let i = 0; i < 10 && !(await setup.locator(".setup-choice").filter({ hasText: "Log in to an existing account" }).count()); i++) {
    await setup.click("[data-setup-next]");
    await setup.waitForTimeout(600);
  }
  const step = plain(await setup.locator(".setup").innerText());
  check("Without an account, the setup offers to log in, not to create an account, and doesn't mention the block", !step.includes("block") && step.includes("Log in to an existing account") && !step.includes("Create an account"), step);
  await shot(setup, "setup");
  await setup.locator(".setup-choice").filter({ hasText: "Log in to an existing account" }).click();
  for (let i = 0; i < 3 && !(await setup.locator(".account-form").count()); i++) {
    await setup.click("[data-setup-next]");
    await setup.waitForTimeout(600);
  }
  const form = plain(await setup.locator(".account-form").innerText());
  check("...until somebody wants to log in: then the form says it", form.includes(ACCOUNT(inDays(7))), form);
  await shot(setup, "setup-login");
  await close(setup);
}

// --- leaving -----------------------------------------------------------------------

if (wants("leaving")) {
  // The last moment to get the marker.
  for (const answers of [true, false]) {
    const late = await newPage();
    const own = await account(late);
    await quiet(late);
    await openSettings(late, "privacy");
    await late.click('[data-opens="clear"]');
    await block(own, 7);
    if (!answers) await late.route("**/rest/v1/profiles**", () => {});
    const from = Date.now();
    await clear(late);
    await late.waitForSelector(".consent-text", { timeout: 20000 });
    const took = Date.now() - from;
    if (answers) check("Clear this device asks once more, so a new block's marker still comes", (await marker(late, markerFor(inDays(7)))) !== null, `${took} ms`);
    else check("...and clears after 3 seconds when no answer comes", (await sessionOf(late)) === null && took < 12_000, `${took} ms`);
    await close(late);
  }

  // A blocked account can't be deleted: known before, or only at the last moment.
  for (const known of [true, false]) {
    const mine = await savedAccount();
    const page = await newPage();
    await account(page);
    await login(page, mine);
    await until(() => sessionOf(page), (now) => now?.user.id === mine.id);
    await page.waitForSelector(".modal", { state: "detached" });
    await quiet(page);
    if (known) {
      await block(mine.id, 7);
      await reopen(page);
      await marker(page, markerFor(inDays(7)));
      await quiet(page);
    }
    await openSettings(page, "privacy");
    await page.click('[data-opens="delete"]');
    if (known) {
      const text = await settingsText(page);
      check("Delete my account says until when a blocked account can't be deleted, and has no button for it", text.includes(NO_DELETE(inDays(7))) && !(await page.locator(".modal .hold-button").count()), text);
      await shot(page, "delete-blocked");
    } else {
      await hold(page);
      await page.locator('.modal input[type="password"]').fill(mine.password);
      await block(mine.id, 7);
      await forget();
      await page.click(".modal .form .danger-button");
      const said = await formError(page);
      // The server's answer about the block tells the database, for everybody.
      const asked = (await requests()).filter((r) => r.method === "POST" && r.path !== "/rest/v1/rpc/marker_is_set").map((r) => r.path);
      check("...and says so under the form when the block came later, without asking the database to delete it", said === NO_DELETE(inDays(7)) && (await sessionOf(page))?.user.id === mine.id && !asked.length, `${said} ${asked}`);
    }
    const there = await mock("/auth/v1/token?grant_type=password", { email: `${mine.username}@icepik.invalid`, password: mine.password });
    check("...and it's still there", Boolean(there.access_token));
    await close(page);
  }

  // The database never refuses a blocked account that the app knew about, and
  // says nothing about it when it does.
  for (const saved of [true, false]) {
    const page = await newPage();
    let id = await account(page);
    const mine = saved ? await savedAccount() : null;
    if (mine) {
      await login(page, mine);
      id = (await until(() => sessionOf(page), (now) => now?.user.id === mine.id))?.user.id;
      await page.waitForSelector(".modal", { state: "detached" });
    }
    await quiet(page);
    const what = saved ? "a saved account" : "an unsaved one";
    const answer = async () => {
      await hold(page);
      if (mine) await page.locator('.modal input[type="password"]').fill(mine.password);
      await page.click(".modal .form .danger-button");
      return formError(page);
    };
    await openSettings(page, "privacy");
    await page.click('[data-opens="delete"]');
    await block(id, 7);
    await page.route("**/rest/v1/profiles**", (route) => route.abort());
    await forget();
    const unknown = await answer();
    check(`Without an answer about blocks, ${what} isn't deleted, and nobody asks for it`, unknown === "Something went wrong. Please try again." && !(await requests()).some((r) => r.path.endsWith("/delete_my_account")) && (await sessionOf(page))?.user.id === id, unknown);
    await page.unroute("**/rest/v1/profiles**");
    await lift(id);
    await closeSettings(page);
    await openSettings(page, "privacy");
    await page.click('[data-opens="delete"]');
    await page.route("**/rest/v1/rpc/delete_my_account**", async (route) => {
      if (route.request().method() === "POST") await block(id, 7);
      await route.continue();
    });
    const since = await answer();
    check(`...and blocked at that very moment, ${what} stays, and the message has its date`, since === NO_DELETE(inDays(7)) && (await sessionOf(page))?.user.id === id, since);
    await close(page);
  }

  // Another saved account can, in a browser with the marker.
  const saved = await savedAccount();
  const theirs = await newPage();
  await account(theirs);
  await login(theirs, saved);
  await theirs.waitForSelector(".account-form", { state: "detached" });
  await until(() => sessionOf(theirs), (now) => now?.user.id === saved.id);
  await quiet(theirs);
  await giveCookie(theirs.context(), markerFor(inDays(7)));
  await reopen(theirs);
  await quiet(theirs);
  await openSettings(theirs, "privacy").catch(() => {});
  if (!(await theirs.locator('[data-opens="delete"]').count())) {
    await closeSettings(theirs);
    await openSettings(theirs);
  }
  await theirs.click('[data-opens="delete"]');
  check("Delete my account says that the date stays", (await settingsText(theirs)).includes(STAYS(inDays(7))));
  await shot(theirs, "delete");
  await hold(theirs);
  await theirs.locator('.modal input[type="password"]').fill(saved.password);
  await theirs.click('.modal .form .danger-button');
  await until(() => sessionOf(theirs), (now) => now === null, 15_000);
  const gone = await mock("/auth/v1/token?grant_type=password", { email: `${saved.username}@icepik.invalid`, password: saved.password });
  check("...and deletes it, and the marker stays", (await sessionOf(theirs)) === null && gone.code === "invalid_credentials" && (await markerOf(theirs)) !== null);
  await close(theirs);

  // The screen doesn't know the account yet, because its session is still being
  // renewed: the marker comes all the same.
  {
    const page = await newPage();
    const own = await account(page);
    await quiet(page);
    await block(own, 7);
    let answer;
    const answered = new Promise((resolve) => (answer = resolve));
    await page.route("**/auth/v1/token?grant_type=refresh_token**", (route) => answered.then(() => route.continue()));
    // The session looks over to the page, before the app reads it.
    await page.addInitScript(() => {
      const name = "sb-127-auth-token";
      const value = document.cookie.split("; ").find((cookie) => cookie.startsWith(`${name}=`))?.slice(name.length + 1);
      if (!value) return;
      const bytes = Uint8Array.from(atob(decodeURIComponent(value).replace(/^base64-/, "").replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      const session = { ...JSON.parse(new TextDecoder().decode(bytes)), expires_at: 1 };
      document.cookie = `${name}=base64-${btoa(JSON.stringify(session)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}; path=/`;
    });
    await reopen(page);
    await openSettings(page, "privacy");
    await page.click('[data-opens="clear"]');
    await hold(page);
    const before = await markerOf(page);
    await page.click(".modal .form .danger-button");
    setTimeout(answer, 300);
    const after = await marker(page, markerFor(inDays(7)));
    check("Clear this device asks for the marker even while the session is being renewed", before === null && after !== null, `${before?.value}, ${after}`);
    await close(page);
  }
}

// --- refused -----------------------------------------------------------------------

if (wants("refused")) {
  // A marker that came by another tab: this one doesn't know of it.
  const page = await newPage();
  await account(page);
  await quiet(page);
  await openReport(page);
  await giveCookie(page.context(), markerFor(inDays(7)));
  await forget();
  await fillReport(page, "typed before");
  check("ICEPik's server refuses a report from a browser with a marker", await says(page, BLOCKED(inDays(7))), await notice(page));
  check("...before it reaches the database", !(await requests()).some((r) => r.path === "/rest/v1/sightings" && r.method === "POST"));
  check("...and what was typed is still there", (await page.locator(".modal textarea").inputValue()) === "typed before");
  await close(page);

  const voter = await newPage();
  await account(voter);
  await quiet(voter);
  await openCard(voter);
  await giveCookie(voter.context(), markerFor(inDays(7)));
  await forget();
  await voter.click(".vote-up");
  check("...and a vote", (await says(voter, BLOCKED(inDays(7)))) && !(await requests()).some((r) => r.path.endsWith("/vote_on_sighting")), await notice(voter));
  await close(voter);

  // Only the database knows of the block.
  const own = await newPage();
  const id = await account(own);
  await quiet(own);
  await openReport(own);
  await block(id, 7);
  await fillReport(own, "typed before");
  check("When the database refuses a blocked account, the app finds out and says the real reason", await says(own, BLOCKED(inDays(7))), await notice(own));
  check("...and what was typed is still there, too", (await own.locator(".modal textarea").inputValue()) === "typed before");
  await close(own);

  const second = await newPage();
  const other = await account(second);
  await quiet(second);
  await openCard(second);
  const before = await rows(second);
  await block(other, 7);
  await second.click(".vote-up");
  check("...also after a vote, and the sighting stays on the map", (await says(second, BLOCKED(inDays(7)))) && (await rows(second)) === before, `${await notice(second)} ${before} ${await rows(second)}`);
  await close(second);

  // A photo, when the marker comes between the report and its photo.
  const saved = await savedAccount();
  await mock("/__mock/age", { username: saved.username });
  const snap = await newPage();
  await account(snap);
  await login(snap, saved);
  await snap.waitForSelector(".modal", { state: "detached" });
  await until(() => sessionOf(snap), (now) => now?.user.id === saved.id);
  await quiet(snap);
  await reopen(snap);
  await quiet(snap);
  await openReport(snap);
  const picture = await snap.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: 240 });
    canvas.getContext("2d").fillRect(20, 20, 200, 100);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  const more = snap.locator(".modal .add-photos");
  if (await more.count()) await more.click();
  await snap.locator('.modal input[type="file"]').first().setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(picture, "base64") });
  await snap.waitForTimeout(1500);
  if (await snap.locator("dialog.photo-viewer[open]").count()) {
    await snap.keyboard.press("Escape");
    await snap.waitForTimeout(700);
  }
  await forget();
  await snap.route(`${url}/`, async (route) => {
    const response = await route.fetch();
    await giveCookie(snap.context(), markerFor(inDays(7)));
    await route.fulfill({ response });
  }, { times: 1 });
  await fillReport(snap, "with a photo");
  const heard = await says(snap, BLOCKED(inDays(7)));
  const sent = await requests();
  check("...and a photo, whose report was posted just before", heard && sent.some((r) => r.path === "/rest/v1/sightings" && r.method === "POST") && !sent.some((r) => /reserve_sighting_photo/.test(r.path)), `${await notice(snap)} ${JSON.stringify(sent.map((r) => r.path))}`);
  await close(snap);

  // Saving, when the block came after the form was opened.
  const saver = await newPage();
  const unsaved = await account(saver);
  await quiet(saver);
  await openSettings(saver);
  await saver.click('[data-opens="save"]');
  await saver.waitForSelector(".account-form");
  await block(unsaved, 7);
  const password = newPassword();
  await saver.getByLabel("Username").fill(newUsername());
  await saver.getByLabel("Password").first().fill(password);
  await saver.getByLabel("Repeat password").fill(password);
  await saver.click('.account-form button[type="submit"]');
  check("An account that was blocked while its owner fills in Save account isn't saved", (await formError(saver)) === ACCOUNT(inDays(7)) && (await sessionOf(saver)).user.is_anonymous === true);
  await close(saver);

  // Everybody else.
  const free = await newPage();
  await account(free);
  await quiet(free);
  await openCard(free);
  const all = await rows(free);
  await mock("/__mock/hide", { id: "00000000-0000-4000-8000-000000000001", level: 2 });
  await free.click(".vote-up");
  await until(() => rows(free), (now) => now === all - 1);
  check("Who isn't blocked hears that a sighting is gone, as before", (await rows(free)) === all - 1 && !(await notice(free)).includes("moderator"), await notice(free));
  await mock("/__mock/hide", { id: "00000000-0000-4000-8000-000000000001", level: 0 });
  await close(free);
}

// --- login --------------------------------------------------------------------------

if (wants("login")) {
  const theirs = await savedAccount();
  const blocked = await savedAccount();
  await block(blocked.id, 7);

  // An unsaved account with a live report, in a browser with a marker.
  const page = await newPage({ feed: {} });
  const id = await account(page);
  await quiet(page);
  await post(page, "my own report");
  await giveCookie(page.context(), markerFor(inDays(7)));
  await reopen(page);
  await quiet(page);
  await forget();
  await login(page, theirs);
  const said = await formError(page);
  check("Another account is refused in a browser with a marker", said === OTHER(inDays(7)), said);
  await shot(page, "login-refused");
  await quiet(page);
  const reported = (r) => r.path === "/rest/v1/rpc/marker_is_set";
  const during = await until(requests, (list) => list.some(reported) && list.some((r) => r.path === "/auth/v1/logout"));
  check("...after one log-in, which is ended again", during.filter((r) => r.query.includes("grant_type=password")).length === 1 && during.filter((r) => r.path === "/auth/v1/logout").length === 1, JSON.stringify(during.map((r) => r.path + r.query)));
  await closeSettings(page);
  await reopen(page);
  await quiet(page);
  const mine = page.locator(".report-list .report-row").filter({ hasText: "Walnut Street" });
  await mine.first().click();
  await page.waitForSelector(".detail-card");
  const card = plain(await page.locator(".detail-card").innerText());
  check("...and the unsaved account that was there is still there, with its report", (await sessionOf(page))?.user.id === id && /delete/i.test(card), card);
  const alive = await fetch(`${MOCK}/auth/v1/user`, { headers: { authorization: `Bearer ${(await sessionOf(page)).access_token}` } });
  check("...and still logged in", alive.ok, String(alive.status));
  const stored = await page.evaluate(() => [localStorage, sessionStorage].flatMap((store) => Object.keys(store)).join(" "));
  check("...and nothing of the other one is kept", !stored.includes("log-in") && !(await page.context().cookies(url)).some((c) => c.name.includes("log-in")), stored);

  // When the profile can't be read, it's refused as well.
  await page.keyboard.press("Escape");
  await page.reload({ waitUntil: "domcontentloaded" });
  await pins(page);
  await quiet(page);
  await page.route("**/rest/v1/profiles**", (route) => route.abort());
  await login(page, blocked);
  check("An account whose profile can't be read is refused too", (await formError(page)) === OTHER(inDays(7)) && (await sessionOf(page))?.user.id === id);
  await page.unroute("**/rest/v1/profiles**");
  await closeSettings(page);

  // The blocked account itself.
  await login(page, blocked);
  await until(() => sessionOf(page), (now) => now?.user.id === blocked.id, 15_000);
  check("The blocked account can log in there", (await sessionOf(page))?.user.id === blocked.id && (await says(page, BLOCKED(inDays(7)))), await notice(page));
  await close(page);

  // The marker takes longer than the 3 seconds that the log-in waits for it.
  {
    const slow = await newPage();
    const own = await account(slow);
    await quiet(slow);
    await block(own, 7);
    const after = (ms) => async (route) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.continue();
    };
    await slow.route("**/rest/v1/profiles**", after(3300));
    await slow.route("**/auth/v1/token?grant_type=password**", after(2000));
    await login(slow, theirs);
    check("Another account is refused also when the marker comes only during the log-in", (await formError(slow)) === OTHER(inDays(7)) && (await sessionOf(slow))?.user.id === own);
    await close(slow);
  }

  // "Logged in as" doesn't take the place of the block's message.
  {
    const other = await newPage();
    await account(other);
    await quiet(other);
    await other.route("**/rest/v1/rpc/has_recovery_key", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await login(other, blocked);
    await other.waitForSelector(".modal", { state: "detached" });
    await other.waitForTimeout(500);
    check("After logging in to the blocked account, its message stays", (await notice(other)) === BLOCKED(inDays(7)), await notice(other));
    await close(other);
  }

  // Without a marker, as before.
  const free = await newPage({ feed: {} });
  await account(free);
  await quiet(free);
  await reopen(free);
  await quiet(free);
  await forget();
  await login(free, theirs);
  await until(() => sessionOf(free), (now) => now?.user.id === theirs.id, 15_000);
  await free.waitForSelector(".modal", { state: "detached" });
  await quiet(free);
  const usual = await until(requests, (list) => list.some(reported));
  check("Without a marker, logging in works as before, with one log-in", (await sessionOf(free))?.user.id === theirs.id && usual.filter((r) => r.query.includes("grant_type=password")).length === 1, JSON.stringify(usual.map((r) => r.path + r.query)));
  // Up to where the app knows which account it is, nothing tells the two apart.
  // ICEPik's server reports the marker just after it has answered, while the
  // browser goes on with the log-in: which of the two comes first is chance.
  const upTo = (list) => {
    const others = list.filter((r) => !reported(r));
    const at = others.findIndex((r) => r.query.includes("grant_type=password"));
    return JSON.stringify(others.slice(0, at + 2).map((r) => `${r.method} ${r.path}${r.query}`));
  };
  check("...and the requests up to there are the same with a marker", upTo(usual) === upTo(during), `${upTo(usual)}\n      ${upTo(during)}`);
  // Until the next account's own rows are read, which only happens without one.
  const reports = (list) => {
    const next = list.findIndex((r, i) => r.path === "/rest/v1/sighting_reporters" && list.slice(0, i).some((r) => r.path === "/auth/v1/logout"));
    return list.slice(0, next < 0 ? undefined : next).filter(reported).length;
  };
  check("...and the server reports a marker as often without one", reports(usual) === reports(during) && reports(during) > 0, `${reports(usual)} without, ${reports(during)} with`);
  await reopen(free);
  check("...and the account is there after a reload", (await account(free)) === theirs.id);
  await close(free);

  // The reset.
  const reset = await newPage();
  const mineToo = await account(reset);
  await giveCookie(reset.context(), markerFor(inDays(7)));
  await reopen(reset);
  await quiet(reset);
  await openSettings(reset);
  await reset.click('[data-opens="login"]');
  await reset.waitForSelector(".account-form");
  await reset.click('[data-opens="forgot"]');
  await reset.waitForSelector(".account-form input[maxlength='64']");
  check("The password reset says before it starts that another account can't be used here", (await settingsText(reset)).includes(ACCOUNT(inDays(7))));
  await shot(reset, "reset");
  const password = newPassword();
  await reset.getByLabel("Username").fill(theirs.username);
  await reset.getByRole("textbox", { name: "Recovery key" }).fill(theirs.key);
  await reset.getByLabel("New password").first().fill(password);
  await reset.getByLabel("Repeat new password").fill(password);
  await reset.click('.account-form button[type="submit"]');
  await reset.waitForSelector(".recovery-key", { timeout: 20000 });
  await reset.waitForTimeout(500);
  check("...then it resets the password, shows the new key, and keeps the account that was there", (await sessionOf(reset))?.user.id === mineToo && (await says(reset, OTHER(inDays(7)))), await notice(reset));
  const works = await mock("/auth/v1/token?grant_type=password", { email: `${theirs.username}@icepik.invalid`, password });
  check("...and the new password works", Boolean(works.access_token));
  await close(reset);
}

// --- hidden --------------------------------------------------------------------------

if (wants("hidden")) {
  const SOMEBODYS = "00000000-0000-4000-8000-000000000003";
  const HIDDEN = "A moderator hid your report.";
  const TEXT = "A moderator hid the text and photos of your report.";
  // The author's newest report.
  const ownId = async (page) => {
    const { access_token } = await sessionOf(page);
    const list = await (await fetch(`${MOCK}/rest/v1/sighting_reporters`, { headers: { authorization: `Bearer ${access_token}` } })).json();
    return list.at(-1)?.sighting_id;
  };

  const page = await newPage({ feed: {} });
  await account(page);
  await quiet(page);
  await until(() => page.live.listening(), Boolean);
  await page.waitForTimeout(500);
  const all = await rows(page);
  await mock("/__mock/hide", { id: SOMEBODYS, level: 2 });
  page.live.hide(SOMEBODYS);
  await until(() => rows(page), (now) => now === all - 1);
  check("A sighting that a moderator hides leaves an open map at once", (await rows(page)) === all - 1);
  await reopen(page);
  await quiet(page);
  check("...and isn't there on the next visit", (await rows(page)) === all - 1);
  page.live.insert({ ...(await mock("/rest/v1/sightings"))[0], id: "00000000-0000-4000-8000-00000000abcd", hidden: 2 });
  await page.waitForTimeout(500);
  check("One that arrives marked as hidden isn't shown", (await rows(page)) === all - 1);
  await post(page, "hidden soon");
  await quiet(page);
  const mine = await ownId(page);
  await mock("/__mock/hide", { id: mine, level: 2 });
  page.live.hide(mine);
  await page.waitForTimeout(3000);
  check("The author hears nothing at that moment", !(await notice(page)).includes("moderator"), await notice(page));
  await close(page);

  // The same with the random moment moved to within two seconds.
  async function author() {
    const page = await newPage({ feed: {}, soon: true });
    await account(page);
    await quiet(page);
    await until(() => page.live.listening(), Boolean);
    await post(page, "about to go");
    await quiet(page);
    return { page, id: await ownId(page) };
  }
  {
    const { page, id } = await author();
    await mock("/__mock/hide", { id, level: 2 });
    page.live.hide(id);
    check("Later, the author is told", await says(page, HIDDEN), await notice(page));
    await shot(page, "author");
    await post(page, "and another one");
    const next = await ownId(page);
    await mock("/__mock/hide", { id: next, level: 2 });
    page.live.hide(next);
    await page.waitForTimeout(4000);
    check("...once per visit", (await notice(page)) !== HIDDEN, await notice(page));
    await close(page);
  }
  {
    const { page, id } = await author();
    await mock("/__mock/hide", { id, level: 1 });
    await reopen(page);
    check("When only the text and photos went, the author is told that", await says(page, TEXT), await notice(page));
    await close(page);
  }
  {
    const { page, id } = await author();
    await mock("/__mock/expire", { id });
    page.live.remove(id);
    await page.waitForTimeout(4000);
    check("A report that its author deleted, or that expired, is announced to nobody", !(await notice(page)).includes("moderator"), await notice(page));
    await close(page);
  }
  {
    const { page, id } = await author();
    await mock("/__mock/hide", { id, level: 2 });
    page.live.hide(id);
    await mock("/__mock/hide", { id, level: 0 });
    page.live.insert((await mock("/rest/v1/sightings")).find((r) => r.id === id));
    await page.waitForTimeout(4000);
    check("...nor one that came back in the meantime", !(await notice(page)).includes("moderator"), await notice(page));
    await close(page);
  }

  // A phone stops a page's timers in the background, and runs the overdue ones
  // when somebody opens it again.
  {
    const page = await newPage({ feed: {}, go: false });
    await page.clock.install();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await agree(page);
    await account(page);
    await quiet(page);
    await until(() => page.live.listening(), Boolean);
    await post(page, "phone in a pocket");
    await quiet(page);
    const id = await ownId(page);
    await mock("/__mock/hide", { id, level: 2 });
    const before = await rows(page);
    page.live.hide(id);
    await until(() => rows(page), (now) => now === before - 1);
    await page.clock.fastForward(31 * 60_000);
    await page.waitForTimeout(2000);
    check("An author whose phone slept past the moment isn't told when it's opened", !(await notice(page)).includes("moderator"), await notice(page));
    await close(page);
  }

  // An answer that is as long as Supabase allows leaves out the oldest ones.
  for (const length of [1000, 999]) {
    const { page, id } = await author();
    const [one] = await mock("/rest/v1/sightings");
    const many = Array.from({ length }, (_, i) => ({ ...one, id: `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`, created_at: new Date().toISOString() }));
    // One is over by this device's clock: the answer is as long all the same.
    if (length === 1000) many[0].expires_at = new Date(Date.now() - 60_000).toISOString();
    await page.route("**/rest/v1/sightings?**", (route) => route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(many) }));
    await front(page);
    await until(() => rows(page), (now) => now > 20);
    await quiet(page);
    await front(page);
    await page.waitForTimeout(4000);
    const heard = (await notice(page)) === HIDDEN;
    check(length === 1000 ? "A report that a full answer leaves out isn't called hidden" : "...but one that is missing from a shorter answer is", heard === (length < 1000), `${id} ${await notice(page)}`);
    await close(page);
  }

  // The second channel doesn't work.
  const without = await newPage({ feed: { refuse: "map-removals" }, go: false });
  await without.clock.install();
  await without.goto(url, { waitUntil: "domcontentloaded" });
  await agree(without);
  await until(() => without.live.listening(), Boolean);
  await quiet(without);
  const listed = await rows(without);
  const stale = await without.locator(".live-status, [data-live]").allInnerTexts();
  await mock("/__mock/hide", { id: "00000000-0000-4000-8000-000000000004", level: 2 });
  await without.clock.runFor(60_000);
  const still = await rows(without);
  await without.clock.runFor(5 * 60_000);
  await until(() => rows(without), (now) => now === listed - 1);
  check("While the second channel is down, the list is loaded again every 5 minutes", still === listed && (await rows(without)) === listed - 1, `${listed}, ${still}, ${await rows(without)} ${stale}`);
  without.live.remove("00000000-0000-4000-8000-000000000005");
  await until(() => rows(without), (now) => now === listed - 2);
  check("...and the map's own channel goes on", (await rows(without)) === listed - 2);
  await close(without);
  for (const id of [SOMEBODYS, "00000000-0000-4000-8000-000000000004"]) await mock("/__mock/hide", { id, level: 0 });
}

// --- requests ------------------------------------------------------------------------

if (wants("requests")) {
  // The same visit, twice: opened, brought to the front, opened again, cleared.
  async function visit(state) {
    const page = await newPage({ feed: {} });
    const id = await account(page);
    await quiet(page);
    if (state && state !== "listed") await block(id, 7, state === "waits" ? { wait: true } : {});
    if (state === "lifted") await lift(id);
    const parts = [];
    // What ICEPik's own server sends: the page, and the answers about a block.
    const answers = [];
    page.on("response", (response) => {
      const request = response.request();
      if (new URL(response.url()).origin !== new URL(url).origin) return;
      if (request.method() === "POST" || request.isNavigationRequest()) answers.push(response);
    });
    const part = async (name, step) => {
      await forget();
      await step();
      await quiet(page);
      await page.waitForTimeout(1200);
      const list = (await requests()).filter((r) => !/lifted_dates/.test(r.path));
      for (const response of answers.splice(0)) {
        const head = (await response.headersArray()).reduce((sum, { name: key, value }) => sum + key.length + value.length, 0);
        const { length } = await response.body();
        parts.push(`${name}: ICEPik ${response.request().method()} ${new URL(response.url()).pathname} ${response.status()} ${head} ${length}`);
      }
      parts.push(...list.map((r) => `${name}: ${r.method} ${r.path}${r.query.replace(/[0-9a-f-]{36}/g, "id")} ${r.bytes}`).sort());
    };
    const listed = () => state === "listed" && giveCookie(page.context(), markerFor(inDays(9)));
    await listed();
    await part("open", () => reopen(page));
    await part("front", () => front(page));
    await listed();
    await part("again", () => reopen(page));
    await openSettings(page, "privacy");
    await page.click('[data-opens="clear"]');
    await part("clear", async () => {
      await clear(page);
      await page.waitForSelector(".consent-text", { timeout: 20000 });
    });
    await close(page);
    return parts.join("\n");
  }
  const usual = await visit(null);
  for (const [state, name] of [["blocked", "who is blocked"], ["waits", "whose account waits to be deleted"], ["lifted", "whose block was lifted"], ["listed", "whose marker's date no longer counts"]]) {
    const theirs = await visit(state);
    const count = (text, line) => text.split("\n").filter((other) => other === line).length;
    const diff = [...new Set(`${theirs}\n${usual}`.split("\n"))].filter((line) => count(theirs, line) !== count(usual, line)).map((line) => `${line}: ${count(theirs, line)} times, not ${count(usual, line)}`);
    check(`Supabase and ICEPik's own server get the same requests, with answers of the same length, from somebody ${name}`, theirs === usual, diff.slice(0, 8).join("\n      "));
  }
  check("...and they aren't none", usual.includes("blocked_until") && usual.includes("marker_is_set") && usual.includes("ICEPik POST") && usual.split("\n").length > 10, usual);
}

// --- off -------------------------------------------------------------------------------

if (wants("off")) {
  const page = await newPage({ marker: markerFor(inDays(7)), feed: {} });
  check("With the feature switched off, every marker goes", (await marker(page, null)) === null);
  await account(page);
  await quiet(page);
  await forget();
  await post(page, "works");
  check("...and stops nobody", (await requests()).some((r) => r.method === "POST" && r.path === "/rest/v1/sightings"));
  await reopen(page);
  await quiet(page);
  const all = await requests();
  check("...and nothing asks for blocks", !all.some((r) => r.query.includes("blocked_until") || /lifted_dates|marker_is_set/.test(r.path)) && all.some((r) => r.path === "/rest/v1/profiles"));
  await close(page);
}

await browser.close();
const failures = results.filter((ok) => !ok).length;
console.log(`\n${failures ? `${failures} check(s) FAILED` : "All checks passed"} (${results.length} checks).`);
summary(["checks", "passed", "failed"], [results.length, results.length - failures, failures], failed);
process.exit(failures ? 1 : 0);
