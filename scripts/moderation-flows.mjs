// Drives the moderation site in Chromium with a virtual passkey: the files of
// moderation/public with the headers of moderation/vercel.json, its server
// function, a stand-in for Supabase's API and a throwaway Postgres with
// database/icepik_schema.sql. Everything is made up and stays on this machine.
//
//   node scripts/moderation-flows.mjs
//   node scripts/moderation-flows.mjs --only looks --shots <folder>
//
// The parts don't need each other: with --only they can run side by side, each
// with its own database and browser.
//
// Needs Chromium (Playwright), Postgres 15 or newer and Node 22.18 or later.
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import { cli, fail, summary } from "./lib/cli.mjs";
import { GOOGLE_KEY, inEnglish, PUBLIC_KEY, softwarePasskey, startDatabase, startSite, startSupabase } from "./lib/moderation-site.mjs";

const args = cli({
  name: "moderation-flows",
  about: "the moderation site in a browser, against a throwaway database",
  flags: { only: "part:login, timing, lists, account, translate, actions, session, clear, lock-keys, lock-buttons, emergency, offline, lock-key, tabs, keyboard, looks", tries: "n:how often each kind of login is timed (15)", shots: "folder:save a picture of every screen", "pg-bin": "folder:Postgres programs" },
  example: "node scripts/moderation-flows.mjs --only login",
});
const PARTS = ["login", "timing", "lists", "account", "translate", "actions", "session", "clear", "lock-keys", "lock-buttons", "emergency", "offline", "lock-key", "tabs", "keyboard", "looks"];
if (args.only && !PARTS.includes(args.only)) fail("bad-part", `There is no part "${args.only}"`, `Use one of: ${PARTS.join(", ")}`);
const TRIES = Number(args.tries ?? 15);

// Whatever tries to leave the machine finds nothing there.
for (const name of ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy"]) process.env[name] = "http://127.0.0.1:9";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

let checks = 0;
const failures = [];
function check(name, ok, why = "") {
  checks++;
  if (!ok) {
    failures.push(name);
    console.log(`FAILED ${name}${why ? `: ${why}` : ""}`);
  }
}

// --- The world ----------------------------------------------------------
const database = startDatabase(args["pg-bin"]);
let supabase;
let site;
let browser;
const stop = async () => {
  await browser?.close().catch(() => {});
  site?.stop();
  supabase?.stop();
  database.stop();
};
process.on("SIGINT", () => stop().finally(() => process.exit(130)));

async function main() {
  supabase = await startSupabase(database);
  site = await startSite();
  const [{ secret: siteKey }] = database.rows(`select * from moderation.set_up('${site.address}')`);
  Object.assign(process.env, { SUPABASE_URL: supabase.url, SUPABASE_PUBLISHABLE_KEY: PUBLIC_KEY, MODERATION_SITE_KEY: siteKey });
  browser = await chromium.launch();

  for (const part of PARTS) {
    if (args.only && args.only !== part) continue;
    console.log(`-- ${part}`);
    database.db("delete from moderation.sessions");
    await { login: loginFlows, timing: loginTiming, lists: listFlows, account: accountFlows, translate: translateFlows, actions: actionFlows, session: sessionFlows, clear: clearFlows, "lock-keys": () => lockFlows("keys"), "lock-buttons": () => lockFlows("button"), emergency: emergencyFlows, offline: offlineFlows, "lock-key": lockKeyFlows, tabs: tabFlows, keyboard: keyboardFlows, looks: lookFlows }[part]();
  }
  search();
}

const moderator = (name) => database.rows(`select * from moderation.add_moderator('${name}')`)[0];

// --- A browser ----------------------------------------------------------
// One person's browser, with a passkey in it that always agrees.
async function person(options = {}, { clock = false } = {}) {
  const context = await browser.newContext(options);
  // Notes whether the page was covered when it asked for the passkey.
  await context.addInitScript(() => {
    if (!navigator.credentials) return;
    const get = navigator.credentials.get.bind(navigator.credentials);
    navigator.credentials.get = (given) => {
      window.coveredForPasskey = document.getElementById("cover").hidden === false;
      return get(given);
    };
  });
  const problems = [];
  await context.route("**/*", (route) => {
    if (route.request().url().startsWith(site.address)) return route.continue();
    problems.push(`request elsewhere: ${route.request().url()}`);
    return route.abort();
  });
  await context.addInitScript(() => addEventListener("securitypolicyviolation", (e) => console.error(`CSP: ${e.violatedDirective}`)));
  const page = await context.newPage();
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  page.on("pageerror", (error) => problems.push(String(error)));
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  if (clock) await page.clock.install();
  await page.goto(site.address);
  return { context, page, cdp, authenticatorId, problems };
}

const heading = (page, name) => page.getByRole("heading", { level: 1, name, exact: true });
const shown = (locator, timeout = 15000) => locator.waitFor({ state: "visible", timeout }).then(() => true, () => false);
const said = (page, text) => shown(page.getByRole("status").filter({ hasText: text }));
const FAILED = "That didn’t work. The name, password or passkey was wrong, or the site is locked.";

async function fill(page, who, { name = who.login_name, password = who.password, code } = {}) {
  await page.getByLabel("Login name").fill(name);
  await page.getByLabel("Password").fill(password);
  if (code !== undefined) await page.getByLabel("Setup code").fill(code);
}
async function setUpPasskey(page, who) {
  await page.getByRole("button", { name: "First time here? Set up your passkey" }).click();
  await fill(page, who, { code: who.setup_code });
  await page.getByRole("button", { name: "Make my passkey" }).click();
  return said(page, "Your passkey is set up. Log in with it now.");
}
async function logIn(page, who, typed) {
  if (who) await fill(page, who, typed);
  await page.getByRole("button", { name: "Log in with your passkey" }).click();
  return shown(heading(page, "Reports"));
}

// --- Logging in ---------------------------------------------------------
async function loginFlows() {
  const ana = moderator("Ana");
  const { page, context, problems, cdp, authenticatorId } = await person();

  const res = await page.request.get(site.address);
  const headers = res.headers();
  const csp = headers["content-security-policy"] ?? "";
  check("headers: nothing but the site's own scripts and styles, no framing", /^default-src 'none';/.test(csp) && /script-src 'self';/.test(csp) && /style-src 'self';/.test(csp) && /frame-ancestors 'none'/.test(csp) && !/unsafe|https:|\*/.test(csp), csp);
  check("headers: Trusted Types without exceptions", /require-trusted-types-for 'script'/.test(csp) && /trusted-types 'none'/.test(csp), csp);
  check("headers: not stored, not indexed, no referrer", headers["cache-control"] === "no-store" && /noindex/.test(headers["x-robots-tag"]) && headers["referrer-policy"] === "no-referrer" && headers["x-content-type-options"] === "nosniff");
  check("the title is neutral and nothing names the app", (await page.title()) === "Workspace" && !/icepik/i.test(await page.content()));
  check("the page is marked not to be translated", (await page.locator("html").getAttribute("translate")) === "no");

  const emergency = page.locator("#bar button");
  check("both emergency buttons have their place and can be pressed", (await emergency.count()) === 2 && (await emergency.first().isEnabled()) && (await emergency.last().isEnabled()));
  check("a phone corrects nothing that is typed", (await page.locator("form input").evaluateAll((all) => all.every((e) => e.getAttribute("autocorrect") === "off" && e.autocapitalize === "none" && !e.spellcheck))));
  check("the login screen", (await shown(heading(page, "Log in"))) && (await page.getByLabel("Login name").evaluate((e) => e === document.activeElement)));

  await fill(page, ana, { password: "wrong-password" });
  await page.getByRole("button", { name: "Log in with your passkey" }).click();
  check("no passkey yet: the same failure text", await said(page, FAILED));

  await page.getByRole("button", { name: "First time here? Set up your passkey" }).click();
  check("the first login screen, with its note", (await shown(heading(page, "Set up your passkey"))) && (await page.getByText("Keep the password on paper or on another device").isVisible()));
  await fill(page, ana, { code: "0000-0000" });
  await page.getByRole("button", { name: "Make my passkey" }).click();
  check("a wrong setup code: the same failure text", await said(page, FAILED));
  const kept = async () => (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials.length;
  check("and the passkey made for it is taken off the device again", (await kept()) === 0);
  await page.getByRole("button", { name: "Back to log in" }).click();
  check("the passkey is set up", await setUpPasskey(page, ana));
  check("what was typed is still there", (await page.getByLabel("Password").inputValue()) === ana.password);
  check("log in", await logIn(page));

  const stored = await page.evaluate(async () => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie, databases: (await indexedDB.databases()).length, workers: (await navigator.serviceWorker.getRegistrations()).length }));
  check("nothing is kept in the browser", stored.local + stored.session + stored.databases + stored.workers === 0 && !stored.cookie && (await context.cookies()).length === 0, JSON.stringify(stored));
  check("the address and the title stay the same", page.url() === `${site.address}/` && (await page.title()) === "Workspace" && (await page.evaluate(() => history.length)) <= 2);

  await page.reload();
  check("reloading logs out", await shown(heading(page, "Log in")));
  check("name, password and code may be typed with spaces and capitals", await logIn(page, ana, { name: ` ${ana.login_name.toUpperCase()} `, password: ana.password.replaceAll("-", " ") }));

  // A second login ends the first one, which notices by itself.
  const second = await person();
  const { credentials } = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
  for (const credential of credentials) await second.cdp.send("WebAuthn.addCredential", { authenticatorId: second.authenticatorId, credential });
  check("a second login of the same moderator", await logIn(second.page, ana));
  check("the first page is cleared within 25 seconds", await shown(heading(page, "Log in"), 25000));
  check("and says why", await said(page, "You have been logged out."));

  await page.emulateMedia({ media: "print" });
  check("printing gives an empty page", !(await page.locator("body").isVisible()));
  check("no errors, no blocked content, nothing fetched elsewhere", !problems.length && !second.problems.length, [...problems, ...second.problems].join(" | "));
  await context.close();
  await second.context.close();

  await refusedBeforeTheDatabase();
}

async function refusedBeforeTheDatabase() {
  const before = supabase.calls.length;
  const good = JSON.stringify({ op: "start", action: "login" });
  const own = { "content-type": "application/json", origin: site.address };
  const send = async (headers, body = good, method = "POST") => (await fetch(`${site.address}/api/call`, { method, headers, body: method === "GET" ? undefined : body })).status;
  const statuses = [
    await send(own, undefined, "GET"),
    await send({ "content-type": "application/json" }),
    await send({ ...own, origin: "https://elsewhere.example" }),
    await send({ ...own, "sec-fetch-site": "cross-site" }),
    await send({ ...own, "sec-fetch-site": "same-site" }),
    await send({ ...own, "content-type": "text/plain" }),
    await send(own, "no JSON"),
    await send(own, "[]"),
    await send(own, JSON.stringify({ op: "start", action: "open" })),
    await send(own, JSON.stringify({ op: "start", action: "login", more: 1 })),
    await send(own, JSON.stringify({ op: "constructor" })),
    await send(own, JSON.stringify({ op: "alive", session: "short" })),
    await send(own, JSON.stringify({ op: "end", session: null, lock_key: null, lock: "yes" })),
    await send(own, JSON.stringify({ op: "start", action: "login", padding: "x".repeat(9000) })),
  ];
  check("refused: another method, another page, another form", statuses.join() === "405,403,403,403,403,400,400,400,400,400,400,400,400,400", statuses.join());
  check("and the database is never asked", supabase.calls.length === before);
}

// --- How long a login takes ---------------------------------------------
async function api(body) {
  const started = performance.now();
  const res = await fetch(`${site.address}/api/call`, { method: "POST", headers: { "content-type": "application/json", origin: site.address }, body: JSON.stringify(body) });
  const answer = await res.json();
  return { answer, ms: performance.now() - started };
}

async function loginTiming() {
  const tim = moderator("Tim");
  const mine = softwarePasskey(site.address);
  const other = softwarePasskey(site.address);
  const start = async (action = "login") => api({ op: "start", action });
  const send = (challenge, { name = tim.login_name, password = tim.password, key = mine } = {}) =>
    api({ op: "login", name, password, challenge, ...key.touch(challenge), code: null });

  const { answer: first } = await start("setup");
  const made = await api({ op: "login", name: tim.login_name, password: tim.password, challenge: first.challenge, ...mine.make(first.challenge), code: tim.setup_code });
  check("a passkey set up without a browser", made.answer.ok === true && made.answer.setup === true);

  const KINDS = {
    "unknown name": { name: "zzzz-zzzz" },
    "wrong password": { password: "wrong-password" },
    "wrong passkey": { key: other },
    "locked site": { locked: true },
    success: {},
  };
  // Each try on a site and a database that haven't seen a wrong login.
  const fresh = async () => {
    database.db("update moderation.settings set wrong_logins = '{}'");
    await site.restart();
  };
  const attempt = async ({ locked, ...typed }) => {
    if (locked) database.db("select moderation.lock()");
    const asked = await start();
    const done = await send(asked.answer.challenge, typed);
    if (locked) database.db("select moderation.unlock()");
    return { asked, done };
  };

  const times = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, { start: [], login: [] }]));
  const answers = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, []]));
  const questions = [];
  for (let i = 0; i < TRIES; i++) {
    for (const [kind, how] of Object.entries(KINDS)) {
      await fresh();
      const { asked, done } = await attempt(how);
      times[kind].start.push(asked.ms);
      times[kind].login.push(done.ms);
      answers[kind].push(done.answer);
      questions.push({ kind, ...asked.answer });
    }
  }
  const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const spread = (step) => {
    const all = Object.values(times).flatMap((t) => t[step]);
    const medians = Object.values(times).map((t) => median(t[step]));
    return { low: Math.min(...all), high: Math.max(...all), apart: Math.max(...medians) - Math.min(...medians) };
  };
  console.log("kind, question ms (median, least, most), login ms (median, least, most)");
  for (const [kind, t] of Object.entries(times)) {
    const row = (list) => [median(list), Math.min(...list), Math.max(...list)].map((ms) => Math.round(ms)).join(" ");
    console.log(`  ${kind}: ${row(t.start)} | ${row(t.login)}`);
  }
  const login = spread("login");
  const question = spread("start");
  check(`${TRIES} logins of each kind take the same time`, login.low >= 1495 && login.high < 1800 && login.apart < 25, JSON.stringify(login));
  check(`${TRIES} questions of each kind take the same time`, question.low >= 295 && question.high < 600 && question.apart < 25, JSON.stringify(question));
  const failed = Object.entries(answers).filter(([kind]) => kind !== "success").flatMap(([, list]) => list);
  check("every failure gives the same answer", failed.every((a) => JSON.stringify(a) === '{"ok":false,"code":"login"}'));
  check("every success is one", answers.success.every((a) => a.ok === true && a.name === "Tim"));

  // A locked site's question can't be told from a real one.
  const now = BigInt(Date.now()) * 1000n;
  const looks = questions.map((q) => {
    const bytes = Buffer.from(q.challenge, "base64url");
    const age = now - bytes.readBigInt64BE(0);
    return Object.keys(q).join() === "kind,ok,challenge,wait" && q.ok === true && q.wait === 0 && q.challenge.length === 75 && bytes.length === 56 && age > -1_000_000n && age < BigInt(TRIES) * 20_000_000n;
  });
  check("every question looks the same: form, length, time, wait", looks.every(Boolean));
  check("no two questions are alike", new Set(questions.map((q) => q.challenge)).size === questions.length);

  // After 5 wrong logins in 10 minutes, all of it takes 10 seconds longer.
  await fresh();
  for (let i = 0; i < 5; i++) await send((await start()).answer.challenge, { name: "zzzz-zzzz" });
  const slow = {};
  for (const [kind, how] of Object.entries(KINDS)) {
    const { asked, done } = await attempt(how);
    slow[kind] = done;
    check(`slowed down, ${kind}: the question says nothing of it`, asked.answer.wait === 0 && asked.ms < 600);
  }
  console.log(`  slowed down: ${Object.entries(slow).map(([kind, done]) => `${kind} ${Math.round(done.ms)}`).join(", ")}`);
  const slowTimes = Object.values(slow).map((done) => done.ms);
  check("slowed down: every kind takes the same time", Math.min(...slowTimes) >= 11495 && Math.max(...slowTimes) < 12100, slowTimes.map(Math.round).join());
  check("slowed down: a right login still works", slow.success.answer.ok === true);

  // Open against locked on a server that has just started, so it has seen none
  // of the wrong logins: only the database can know them.
  const madeUp = () => {
    const time = Buffer.alloc(8);
    time.writeBigInt64BE(BigInt(Date.now()) * 1000n);
    return Buffer.concat([time, randomBytes(48)]).toString("base64url");
  };
  const realQuestion = async () => (await start()).answer.challenge;
  const wrongName = (challenge) => send(challenge, { name: "zzzz-zzzz" });
  const afterFive = async (locked, five) => {
    await fresh();
    if (locked) database.db("select moderation.lock()");
    await five();
    await site.restart();
    const done = await send(await realQuestion(), { password: "wrong-password" });
    if (locked) database.db("select moderation.unlock()");
    return done.ms;
  };
  const slowed = (ms) => ms >= 11495 && ms < 12100;
  const fives = {
    "5 wrong logins, one after the other": [slowed, async () => {
      for (let i = 0; i < 5; i++) await wrongName(await realQuestion());
    }],
    "5 wrong logins at once": [slowed, async () => {
      const asked = [];
      for (let i = 0; i < 5; i++) asked.push(await realQuestion());
      await Promise.all(asked.map(wrongName));
    }],
    "5 made-up questions, which count nowhere": [(ms) => ms < 1800, async () => {
      for (let i = 0; i < 5; i++) await wrongName(madeUp());
    }],
  };
  for (const [name, [expected, five]] of Object.entries(fives)) {
    const open = await afterFive(false, five);
    const locked = await afterFive(true, five);
    console.log(`  new server, ${name}: open ${Math.round(open)}, locked ${Math.round(locked)}`);
    check(`new server, ${name}: open and locked take the same time`, expected(open) && expected(locked), `open ${Math.round(open)}, locked ${Math.round(locked)}`);
  }

  // Somebody without a session gets the same answers, open and locked.
  const session = "A".repeat(43);
  const handle = "B".repeat(64);
  const action = { session, action: "hide", handle, choices: {} };
  const asks = [
    { op: "alive", session },
    { op: "read", session, list: "reports" },
    { op: "photo", session, photo: handle },
    { op: "question", ...action },
    { op: "act", ...action, challenge: "C".repeat(75), client: "x", device: "x", signature: "x" },
    { op: "end", session, lock_key: null, lock: false },
    { op: "end", session: null, lock_key: session, lock: true },
  ];
  const stranger = async () => {
    const said = [];
    for (const body of asks) said.push(`${body.op} ${JSON.stringify((await api(body)).answer)}`);
    return said;
  };
  const asOpen = await stranger();
  database.db("select moderation.lock()");
  const asLocked = await stranger();
  database.db("select moderation.unlock()");
  const ended = asks.map((body) => `${body.op} {"ok":false,"code":"session"}`).join();
  check("without a session, every request says the same, open and locked", asOpen.join() === ended && asLocked.join() === ended, `open ${asOpen.join()} locked ${asLocked.join()}`);
  database.db("update moderation.settings set wrong_logins = '{}'");
  await site.restart();
}

// --- Made-up accounts and reports -----------------------------------------
// The places, names and numbers here are what no answer may hold where it
// doesn't belong.
const LAT = 39.9512;
const LNG = -75.1655;
const POSTED = 4731;
const PLACES = {
  door: "Market St & 52nd St",
  quiet: "Kensington Ave & E Allegheny Ave",
  take: "S 9th St & Washington Ave",
  money: "N 5th St & W Lehigh Ave",
  copy: "Germantown Ave & W Erie Ave",
  man: "Frankford Ave",
  north: "Broad St & Girard Ave",
};
const TEXTS = {
  door: "They are at every door, run!!!",
  take: "they take everybody NOW",
  money: "Free money, write me",
  man: "The man in number 14 called them",
  north: "ICE walking north",
};
let jpeg;
let accounts = 0;

const sql = (value) => (value === null || value === undefined ? "null" : `'${String(value).replaceAll("'", "''")}'`);
function account({ days = 0, posted } = {}) {
  const id = database.db(`insert into auth.users (email) values ('zq_person_${++accounts}@icepik.invalid') returning id`);
  if (days || posted !== undefined) database.db(`update public.profiles set created_at = now() - interval '${days} days', sightings_posted = ${posted ?? 0} where id = '${id}'`);
  return id;
}
async function report(who, { kind, place, text = null, minutes, yes = 0, no = 0, agents = null, vehicles = null, photos = 0 }) {
  const id = database.db(`set local icepik.who = '${who}'; set local role authenticated;
    insert into public.sightings (lat, lng, category, description, location_label, agent_count, vehicle_count)
    values (${LAT}, ${LNG}, '${kind}', ${sql(text)}, ${sql(place)}, ${agents ?? "null"}, ${vehicles ?? "null"}) returning id`);
  database.db(`update public.sightings set confirm_count = ${yes}, dispute_count = ${no}, created_at = now() - interval '${minutes} minutes' where id = '${id}';
    update public.profiles set post_limit_count = 0 where id = '${who}'`);
  for (let position = 1; position <= photos; position++) {
    const photo = database.db(`insert into public.sighting_photos (sighting_id, position, width, height, ready) values ('${id}', ${position}, 40, 30, true) returning id`);
    supabase.files.set(`${photo}.jpg`, jpeg);
  }
  return id;
}

// An empty map again, and the reports of the screens in the design.
async function world() {
  database.db("delete from public.sightings; delete from moderation.blocks; delete from moderation.requests; delete from moderation.log");
  if (!jpeg) {
    const page = await browser.newPage();
    const url = await page.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 40, height: 30 });
      const pen = canvas.getContext("2d");
      pen.fillStyle = "#2f6f9f";
      pen.fillRect(0, 0, 40, 30);
      return canvas.toDataURL("image/jpeg");
    });
    jpeg = Buffer.from(url.split(",")[1], "base64");
    await page.close();
  }
  const flood = account();
  const veteran = account({ days: 20, posted: POSTED });
  const helper = account({ days: 3 });
  const walker = account({ days: 2 });
  await report(flood, { kind: "raid", place: PLACES.door, text: TEXTS.door, minutes: 12, no: 3, agents: 2, vehicles: 1 });
  await report(flood, { kind: "other", place: PLACES.quiet, minutes: 20, photos: 1 });
  await report(flood, { kind: "vehicle", place: PLACES.take, text: TEXTS.take, minutes: 30 });
  await report(veteran, { kind: "checkpoint", place: PLACES.money, text: TEXTS.money, minutes: 25, photos: 1 });
  await report(veteran, { kind: "patrol", place: PLACES.copy, text: TEXTS.money, minutes: 5 });
  await report(helper, { kind: "vehicle", place: PLACES.man, text: TEXTS.man, minutes: 70, yes: 4 });
  await report(walker, { kind: "patrol", place: PLACES.north, text: TEXTS.north, minutes: 40, yes: 2 });
  // Some go to the upper part at random: not here, so that the checks can tell.
  database.db("delete from moderation.picks");
}

// A moderator without a browser, for what a second one has to do.
async function byApi(name) {
  const who = moderator(name);
  const key = softwarePasskey(site.address);
  const sign = async (action) => (await api({ op: "start", action })).answer.challenge;
  const typed = { name: who.login_name, password: who.password };
  let challenge = await sign("setup");
  await api({ op: "login", ...typed, challenge, ...key.make(challenge), code: who.setup_code });
  challenge = await sign("login");
  const { session } = (await api({ op: "login", ...typed, challenge, ...key.touch(challenge), code: null })).answer;
  const read = async (list) => (await api({ op: "read", session, list })).answer;
  const question = async (action, handle, choices) => (await api({ op: "question", session, action, handle, choices })).answer.challenge;
  const act = async (action, handle, choices = {}) => {
    const asked = await question(action, handle, choices);
    return (await api({ op: "act", session, action, handle, choices, challenge: asked, ...key.touch(asked) })).answer;
  };
  // The report with this text or place, wherever it stands in the list.
  const find = async (words) => {
    const said = await read("reports");
    return [...said.first, ...said.others].find((r) => r.text === words || r.place === words);
  };
  return { who, key, session, read, question, act, find };
}

// --- The lists ------------------------------------------------------------
const card = (page, words) => page.locator("article", { hasText: words });
const texts = (locator) => locator.evaluate((element) => element.textContent);
const tab = (page, name) => page.locator("nav").getByRole("button", { name, exact: true });
async function open(page, name, title) {
  await tab(page, name).click();
  return shown(heading(page, title));
}

// A new moderator, logged in in a browser of their own.
async function inBrowser(name, options, more) {
  const who = moderator(name);
  const browsing = await person(options, more);
  if (!(await setUpPasskey(browsing.page, who)) || !(await logIn(browsing.page))) throw new Error(`${name} couldn't log in`);
  return { who, ...browsing };
}

async function listFlows() {
  await world();
  const ben = await byApi("Ben");
  const { page, context, problems } = await inBrowser("Lea");

  check("the list opens after login, with its heading in focus", (await shown(card(page, TEXTS.door))) && (await heading(page, "Reports").evaluate((e) => e === document.activeElement)));
  const nav = await texts(page.locator("nav"));
  check("the views, and who else is logged in", /ReportsWaitingHiddenBlocksHere: Ben$/.test(nav) && (await tab(page, "Reports").getAttribute("aria-current")) === "page", nav);
  check("one's own last login", await page.getByText("This is your first login.").isVisible());
  check("the two parts, with their words", (await page.getByRole("heading", { name: "Check first" }).isVisible()) && (await page.getByRole("heading", { name: "Other live reports" }).isVisible()) && (await page.getByText("Some of these are here at random. It proves nothing.").isVisible()));
  const upper = await texts(page.locator("main section").first());
  check("disputed reports and the later copy come first", upper.includes(TEXTS.door) && upper.includes(PLACES.copy) && !upper.includes(PLACES.money), upper);
  const door = await texts(card(page, TEXTS.door));
  check("a report: kind, street, age, status, counts and text", door.includes(`Raid · ${PLACES.door} · 12 min ago`) && door.includes("Disputed · 0 yes, 3 no") && door.includes("2 agents · 1 vehicle") && door.includes(`“${TEXTS.door}”`), door);
  check("the later copy says so", (await texts(card(page, PLACES.copy))).includes("Same text as others · 0 yes, 0 no") && !(await texts(card(page, PLACES.money))).includes("Same text"));
  const man = await texts(card(page, TEXTS.man));
  check("a confirmed report says it needs a second moderator", man.includes("1 h ago") && man.includes("Verified · 4 yes, 0 no · needs a second moderator"), man);
  check("no photo is fetched before somebody asks", !site.answers.some((a) => a.type === "image/jpeg") && (await page.locator("img").count()) === 0);

  const money = card(page, PLACES.money);
  await money.getByRole("button", { name: "Show photo" }).click();
  check("a photo, when asked for", (await shown(money.locator("img"))) && (await money.locator("img").evaluate(async (img) => (await img.decode(), img.naturalWidth === 40 && img.src.startsWith("blob:") && img.alt === "Photo 1 of 1 of the report"))));
  const blob = await money.locator("img").getAttribute("src");

  await page.getByRole("button", { name: "Refresh" }).click();
  await money.locator("img").waitFor({ state: "detached" });
  check("Refresh loads the list again and keeps the focus", await page.getByRole("button", { name: "Refresh" }).evaluate((e) => e === document.activeElement));
  check("the photo is dropped with the view", await page.evaluate((url) => new Promise((done) => {
    const img = new Image();
    img.onload = () => done(false);
    img.onerror = () => done(true);
    img.src = url;
  }), blob));
  problems.length = 0; // the line above asks for a photo that is gone on purpose

  check("waiting: nothing yet", (await open(page, "Waiting", "One request at a time")) && (await page.getByText("No request waits for you.").isVisible()));
  check("hidden: nothing yet", (await open(page, "Hidden", "Hidden reports")) && (await page.getByText("No hidden reports.").isVisible()));
  check("blocks: nothing yet", (await open(page, "Blocks", "Blocks that still hide a report")) && (await page.getByText("No block hides a report.").isVisible()));

  // What Ben does meanwhile.
  const asked = await ben.act("hide", (await ben.find(TEXTS.north)).handle, { reason: "not_true", take_off: false });
  const hidden = await ben.act("hide", (await ben.find(TEXTS.door)).handle, { reason: "not_true" });
  const off = await ben.act("hide", (await ben.find(TEXTS.man)).handle, { reason: "shows_who", take_off: true });
  const opened = await ben.act("open", (await ben.find(PLACES.money)).handle, { reason: "same_text" });
  const blocked = await ben.act("block", opened.account.case, { reason: "same_text", days: 7 });
  check("a second moderator asks, hides, takes text off and blocks", asked.done === "asked" && hidden.done === "hidden" && off.done === "asked" && blocked.done === "blocked" && blocked.days === 1 && blocked.asked === true, JSON.stringify([asked.done, hidden.done, off.done, blocked]));

  check("a waiting request is announced", (await open(page, "Reports", "Reports")) && (await shown(tab(page, "Waiting (new)"))));
  // Three wait now (two to hide, one to block), and one at a time comes, at random.
  const seen = new Map();
  for (let i = 0; i < 60 && seen.size < 3; i++) {
    await open(page, "Reports", "Reports");
    await tab(page, "Waiting (new)").click();
    await heading(page, "One request at a time").waitFor();
    seen.set(`${await texts(page.locator("main h1 + p"))} ${await texts(page.locator("main .quote"))}`, await texts(page.locator("main")));
  }
  const find = (title, words) => [...seen.values()].find((request) => request.includes(title) && request.includes(words)) ?? "";
  const hide = find("Hide this report? Two or more people confirmed it.", TEXTS.north);
  check("waiting: a request to hide, with its report and reason", seen.size === 3 && hide.includes("Reason given: not true"), [...seen.keys()].join(" | "));
  const longer = find("Block this account for 7 days?", TEXTS.money);
  check("waiting: a request to block for longer", longer.includes("Reason given: the same text again and again"), longer);
  check("waiting: it doesn't say who asked or when", ![hide, longer].some((words) => /Ben|around/.test(words)));

  await open(page, "Hidden", "Hidden reports");
  const gone = await texts(card(page, TEXTS.door));
  check("hidden: who, when and why", /Hidden by Ben around (\d+ (am|pm)|noon|midnight): not true/.test(gone), gone);
  check("hidden: the report without its votes and numbers", !/yes, \d+ no|agent/.test(gone), gone);
  const still = await texts(card(page, TEXTS.man));
  check("hidden: a text taken off, the report still on the map", still.includes("· still on the map") && still.includes(TEXTS.man) && /Text taken off by Ben around .*: shows who someone is/.test(still), still);

  await open(page, "Blocks", "Blocks that still hide a report");
  const block = await texts(page.locator("main section.block"));
  check("blocks: who, when and why, and the judged report", /^By Ben around .*: the same text again and again/.test(block) && block.includes(PLACES.money) && block.includes(TEXTS.money) && !block.includes(PLACES.copy), block);
  check("blocks: no end date", !/January|December|UTC|until/.test(block), block);

  check("no errors, no blocked content, nothing fetched elsewhere", !problems.length, problems.join(" | "));
  await context.close();
}

// --- The account behind a report -------------------------------------------
const passkeyUses = async (browsing) => (await browsing.cdp.send("WebAuthn.getCredentials", { authenticatorId: browsing.authenticatorId })).credentials[0].signCount;
const why = (page, title) => heading(page, title).waitFor();
const goOn = (page) => page.getByRole("button", { name: "Go on with your passkey" }).click();
const choose = (page, label) => page.getByLabel(label).check();

async function seeAccountOf(page, words, reasonLabel = "Not true") {
  await card(page, words).getByRole("button", { name: "See the account" }).click();
  await why(page, "Why do you want to see the account?");
  await choose(page, reasonLabel);
  await goOn(page);
  return shown(page.getByRole("heading", { level: 1, name: /^Case \d+$/ }));
}

async function accountFlows() {
  await world();
  const browsing = await inBrowser("Cam");
  const { page, context, problems } = browsing;
  await card(page, TEXTS.door).waitFor();

  const see = card(page, TEXTS.door).getByRole("button", { name: "See the account" });
  await see.click();
  await why(page, "Why do you want to see the account?");
  const form = await texts(page.locator("main"));
  check("the reason: five choices, that it is logged, and how often still", (await page.getByRole("radio").count()) === 5 && form.includes("Shows who someone is: name, home, face, license plate") && form.includes("This is logged. You can see 5 more accounts this hour."), form);
  check("the reason: no choice about photos here", (await page.getByRole("checkbox").count()) === 0);
  const uses = await passkeyUses(browsing);
  const asked = site.answers.length;
  await goOn(page);
  check("nothing happens without a reason", (await passkeyUses(browsing)) === uses && site.answers.slice(asked).every((a) => !a.asked.includes('"act"')));
  await page.getByRole("button", { name: "Cancel" }).click();
  check("Cancel brings the list back, with the focus where it was", (await shown(card(page, TEXTS.door))) && (await see.evaluate((e) => e === document.activeElement)));

  check("the account opens with a passkey touch", (await seeAccountOf(page, TEXTS.door)) && (await passkeyUses(browsing)) === uses + 1);
  const account = await texts(page.locator("main"));
  check("the account: its three ranges, and nothing about disputed reports", account.includes("only for this visit") && account.includes("Live reports2 to 5") && !/disputed/i.test(account) && account.includes("Posted so farunder 5") && account.includes("Accountless than a day old"), account);
  check("the account: its other reports, without places or times", account.includes(`Vehicle: “${TEXTS.take}”`) && account.includes("Other: no text, 1 photo") && !Object.values(PLACES).some((place) => account.includes(place)) && !/ago/.test(account), account);
  check("the account: no name, no id", !/zq_person|[0-9a-f]{8}-[0-9a-f]{4}/.test(await page.content()));
  check("the account: block for 1, 7 or 30 days, or ask to delete", (await page.getByRole("button", { name: /^(1 day|7 days|30 days)$/ }).count()) === 3 && (await page.getByRole("button", { name: "Ask to delete this account" }).isVisible()));
  check("a small account: one moderator may block it for long", !account.includes("This account has posted a lot."));
  check("the case's heading has the focus", await page.getByRole("heading", { level: 1 }).evaluate((e) => e === document.activeElement));
  await page.getByRole("listitem").filter({ hasText: "1 photo" }).getByRole("button", { name: "Show photo" }).click();
  check("its photo, when asked for", await shown(page.getByRole("listitem").locator("img")));
  await page.getByRole("button", { name: "Back" }).click();
  check("Back goes to the list", await shown(card(page, TEXTS.door)));

  check("a second opening has another case number", (await seeAccountOf(page, TEXTS.door)) && !account.includes(await page.getByRole("heading", { level: 1 }).textContent()));
  await page.getByRole("button", { name: "Back" }).click();

  await card(page, PLACES.money).waitFor();
  await seeAccountOf(page, PLACES.money, "The same text again and again");
  const big = await texts(page.locator("main"));
  check("an old account that posted a lot: 7 or 30 days need a second one", big.includes("This account has posted a lot. 7 or 30 days need a second moderator. Until then, it is 1 day.") && big.includes("Posted so farmore than 20") && big.includes("Accountolder than a week") && !big.includes(String(POSTED)), big);
  await page.getByRole("button", { name: "Back" }).click();

  // The 4 hours in which the account behind a report can be seen.
  const older = (words, hours) => database.db(`update public.sightings set created_at = now() - interval '${hours} hours', expires_at = now() + interval '2 hours' where description = ${sql(words)}`);
  const left = () => database.db("select count(*) from moderation.log where action = 'open'");
  const opensOf = (words) => card(page, words).getByRole("button", { name: "See the account" });
  await opensOf(TEXTS.north).waitFor();
  const noted = left();
  older(TEXTS.north, 5);
  await opensOf(TEXTS.north).click();
  await choose(page, "Not true");
  await goOn(page);
  check("a report that got older than 4 hours meanwhile: the site says so, and it isn't counted", (await said(page, "This report is more than 4 hours old, so its account can’t be seen any more. This didn’t count toward your limit.")) && left() === noted);
  await card(page, TEXTS.north).waitFor();
  check("an older report has no button for its account, but can be hidden", (await opensOf(TEXTS.north).count()) === 0 && (await card(page, TEXTS.north).getByRole("button", { name: "Ask to hide" }).isVisible()) && (await opensOf(TEXTS.door).count()) === 1);
  older(TEXTS.north, 0);
  await tab(page, "Reports").click();
  await opensOf(TEXTS.north).click();
  await choose(page, "Not true");
  await goOn(page);
  await page.getByRole("button", { name: "7 days", exact: true }).waitFor();
  older(TEXTS.north, 5);
  await page.getByRole("button", { name: "7 days", exact: true }).click();
  await choose(page, "Not true");
  await goOn(page);
  check("a case that is open still blocks after the 4 hours", await said(page, "The account is blocked for 7 days."));
  // The rest opens more accounts than an hour allows.
  database.db("delete from moderation.log");

  // A report whose author has deleted the account.
  await card(page, TEXTS.man).waitFor();
  database.db(`delete from public.sighting_reporters where sighting_id in (select id from public.sightings where description = ${sql(TEXTS.man)})`);
  await card(page, TEXTS.man).getByRole("button", { name: "See the account" }).click();
  await choose(page, "Not true");
  await goOn(page);
  check("an author who has deleted the account", await shown(page.getByText("The author has deleted the account. Then there is nothing to show or block.")));
  await page.getByRole("button", { name: "Back" }).click();

  // Refusing the passkey window leaves everything as it was.
  await card(page, TEXTS.take).waitFor();
  await card(page, TEXTS.take).getByRole("button", { name: "See the account" }).click();
  await choose(page, "Not true");
  await browsing.cdp.send("WebAuthn.setUserVerified", { authenticatorId: browsing.authenticatorId, isUserVerified: false });
  await goOn(page);
  check("a passkey that isn't confirmed: nothing was done", (await said(page, "Nothing was done.")) && (await heading(page, "Why do you want to see the account?").isVisible()));
  await browsing.cdp.send("WebAuthn.setUserVerified", { authenticatorId: browsing.authenticatorId, isUserVerified: true });
  await goOn(page);
  check("and it can be tried again", await shown(page.getByRole("heading", { level: 1, name: /^Case/ })));

  check("no errors, no blocked content, nothing fetched elsewhere", !problems.length, problems.join(" | "));
  await context.close();
}

// --- Translations -----------------------------------------------------------
const GOOGLE_DISCLAIMER = JSON.parse(readFileSync(new URL("../messages/en.json", import.meta.url), "utf8"))["policy.privacy.googleDisclaimer"];
async function translateFlows() {
  await world();
  const { google } = supabase;
  const ben = await byApi("Tia");
  const { page, context, problems } = await inBrowser("Tom");
  const NAME = "Translate with Google";
  const button = (where) => where.getByRole("button", { name: NAME });
  const box = (where) => where.locator(".translation");
  const result = (words) => page.getByText(`“${inEnglish(words)}”`, { exact: true });
  const kept = () => database.db("select coalesce(string_agg(s.description, ','), '') from public.sighting_translations t join public.sightings s on s.id = t.sighting_id where t.asked_at is null");
  // Google's answer waits until it is let go.
  const hold = (answer = google.usual) => {
    let release;
    const held = new Promise((done) => (release = done));
    const come = new Promise((arrived) => (google.answer = async (body) => (arrived(), await held, answer(body))));
    // Never asked: a mistake here, and not a reason to wait for ever.
    const never = new Promise((_, refuse) => setTimeout(refuse, 15000, new Error("Google wasn't asked")).unref());
    never.catch(() => {});
    return { come: Promise.race([come, never]), release: () => ((google.answer = google.usual), release()) };
  };
  const answered = () => page.waitForResponse((response) => response.request().postData()?.includes('"op":"translate"'));

  const door = card(page, TEXTS.door);
  await door.waitFor();
  const everyText = async (where, original = ":not(.translation) > .quote") => {
    const [originals, boxes] = [await where.locator(original).count(), await box(where).count()];
    return originals > 0 && originals === boxes;
  };
  check("a button under every text, and none where there is no text", (await everyText(page)) && (await button(card(page, PLACES.quiet)).count()) === 0);
  check("nobody is asked before a press", !google.asked.length && !supabase.calls.some((call) => call.name.includes("translat")));

  const request = page.waitForRequest((sent) => sent.postData()?.includes('"op":"translate"'));
  await button(door).click();
  check("the English text comes under the original, which stays", (await shown(result(TEXTS.door))) && (await door.getByText(`“${TEXTS.door}”`, { exact: true }).isVisible()) && (await button(door).count()) === 0);
  const sent = JSON.parse((await request).postData());
  check("the browser sends the session and a handle, nothing else", Object.keys(sent).sort().join() === "op,session,text" && /^[\w-]{64}$/.test(sent.text) && !JSON.stringify(sent).includes(TEXTS.door));
  const [asked] = google.asked;
  check("Google gets the text and the language, nothing else", google.asked.length === 1 && JSON.stringify(asked.body) === JSON.stringify({ q: TEXTS.door, target: "en", format: "text" }) && Object.keys(asked.headers).join() === "content-type,X-goog-api-key", JSON.stringify(asked));
  const reached = JSON.stringify(supabase.calls.filter((call) => !call.name.startsWith("mod_translate"))) + JSON.stringify(site.answers.map((one) => one.said.toString()));
  check("Google's key and the text's id never reach the site", asked.headers["X-goog-api-key"] === GOOGLE_KEY && !reached.includes(GOOGLE_KEY));
  check("the focus goes to the translation", await box(door).evaluate((e) => e === document.activeElement));
  const badge = door.getByRole("link", { name: "Powered by Google Translate (opens in a new tab)" });
  const picture = badge.locator("img");
  const drawn = () => picture.evaluate(async (img) => (await img.decode(), `${new URL(img.currentSrc).pathname} ${img.width}x${img.height} ${img.naturalWidth > 0}`));
  check("Google's badge beside it, linking to Google", (await badge.getAttribute("href")) === "http://translate.google.com" && (await badge.getAttribute("target")) === "_blank" && (await badge.getAttribute("rel")) === "noreferrer");
  const about = door.locator("details");
  const small = door.getByText(GOOGLE_DISCLAIMER, { exact: true });
  check("Google's disclaimer is there, closed", (await about.count()) === 1 && !(await small.isVisible()));
  await door.getByText("About this translation").focus();
  await page.keyboard.press("Enter");
  check("a press opens it, word for word as in ICEPik's notice", await small.isVisible());
  await door.getByText("About this translation").click();
  check("and another closes it", !(await small.isVisible()));
  await page.emulateMedia({ colorScheme: "dark" });
  check("the badge for dark", await soon(async () => (await drawn()) === "/google-translate/white-regular.png 176x16 true"), await drawn());
  await page.emulateMedia({ colorScheme: "light" });
  check("the badge for light", await soon(async () => (await drawn()) === "/google-translate/color-regular.png 176x16 true"), await drawn());
  check("a text on the map: ICEPik's readers get the same translation", kept() === TEXTS.door);

  // Everything that treats a text treats its translation too.
  await elsewhere(page);
  check("covered with the text", !(await result(TEXTS.door).isVisible()));
  await page.getByRole("button", { name: "Click to go on" }).click();
  check("and there again after it", await result(TEXTS.door).isVisible());
  await page.getByRole("button", { name: "Refresh" }).click();
  await button(door).waitFor();
  check("gone with the view", (await result(TEXTS.door).count()) === 0);
  await button(door).click();
  check("the second time it is the saved one", (await shown(result(TEXTS.door))) && google.asked.length === 1);

  // What can go wrong.
  const take = card(page, TEXTS.take);
  const fails = async (what, words) => {
    await button(take).click();
    check(`${what}: it says so, and the button is still there`, (await said(page, words)) && (await button(take).evaluate((e) => e === document.activeElement && !e.hasAttribute("aria-disabled"))) && (await box(take).locator("p").count()) === 0);
  };
  google.answer = () => new Response("no", { status: 500 });
  await fails("no answer from Google", "Google’s translation didn’t come. Try again.");
  google.answer = google.usual;
  database.db("insert into moderation.translations values ('Tom', date_trunc('hour', now()), 30) on conflict (moderator, hour) do update set how_many = 30");
  await fails("the moderator's limit", "You have reached your limit for translations. Try again later.");
  database.db("delete from moderation.translations; insert into moderation.translated_characters values ((now() at time zone 'UTC')::date, 7500) on conflict (utc_day) do update set characters = 7500");
  await fails("the day's characters", "No more translations today. They start again at midnight UTC.");
  database.db("delete from moderation.translated_characters");
  const until = database.db(`select expires_at from public.sightings where description = ${sql(TEXTS.take)}`);
  database.db(`update public.sightings set expires_at = now() where description = ${sql(TEXTS.take)}`);
  await fails("a report that has left the map", "This text is no longer there.");
  database.db(`update public.sightings set expires_at = '${until}' where description = ${sql(TEXTS.take)}`);
  await context.setOffline(true);
  await fails("no connection", "The server couldn’t be reached. Try again.");
  await context.setOffline(false);
  problems.length = 0; // being offline was the point
  google.answer = ({ q }) => Response.json({ data: { translations: [{ translatedText: q, detectedSourceLanguage: "en" }] } });
  await button(take).click();
  check("a text that is in English already", (await shown(take.getByText("This text is already in English."))) && (await take.locator("a, details").count()) === 0);
  google.answer = google.usual;

  // Twice quickly is one press.
  const man = card(page, TEXTS.man);
  const presses = () => Number(database.db("select sum(how_many) from moderation.translations where moderator = 'Tom'"));
  const before = [google.asked.length, presses()];
  await button(man).evaluate((e) => (e.click(), e.click()));
  check("two quick clicks ask once", (await shown(result(TEXTS.man))) && google.asked.length === before[0] + 1 && presses() === before[1] + 1);

  // An answer that comes late.
  const north = card(page, TEXTS.north);
  let slow = hold();
  await button(north).click();
  await slow.come;
  await open(page, "Hidden", "Hidden reports");
  let late = answered();
  slow.release();
  await late;
  await page.waitForTimeout(200);
  check("an answer that comes after another list was opened is thrown away", (await result(TEXTS.north).count()) === 0 && (await texts(page.locator("#status"))) === "" && (await page.getByText("No hidden reports.").isVisible()));
  await open(page, "Reports", "Reports");
  database.db("delete from public.sighting_translations");
  slow = hold(() => new Response("no", { status: 500 }));
  await button(take).click();
  await slow.come;
  await open(page, "Hidden", "Hidden reports");
  late = answered();
  slow.release();
  await late;
  await page.waitForTimeout(200);
  check("nor does a late failure say anything there", (await texts(page.locator("#status"))) === "");
  await open(page, "Reports", "Reports");
  const money = card(page, PLACES.money);
  slow = hold();
  await button(money).click();
  await slow.come;
  await elsewhere(page);
  late = answered();
  slow.release();
  await late;
  await page.waitForTimeout(200);
  check("one that comes under the cover stays under it", !(await result(TEXTS.money).isVisible()));
  await page.getByRole("button", { name: "Click to go on" }).click();
  check("and has the focus after it", (await result(TEXTS.money).isVisible()) && (await box(money).evaluate((e) => e === document.activeElement)));

  // Texts that aren't on the map, and the other lists.
  await ben.act("hide", (await ben.find(TEXTS.north)).handle, { reason: "not_true", take_off: false });
  await ben.act("hide", (await ben.find(TEXTS.door)).handle, { reason: "not_true" });
  await ben.act("hide", (await ben.find(TEXTS.man)).handle, { reason: "shows_who", take_off: true });
  database.db("delete from public.sighting_translations; delete from moderation.translations");
  for (const words of [TEXTS.door, TEXTS.man]) {
    const count = google.asked.length;
    await open(page, "Hidden", "Hidden reports");
    check(`hidden: ${words}`, (await everyText(page)) && (await button(card(page, words)).click(), await shown(result(words))) && google.asked.length === count + 1);
  }
  check("nothing of a hidden text or one that was taken off is kept", kept() === "" && database.db("select count(*) from public.sighting_translations") === "0");
  await tab(page, "Waiting (new)").or(tab(page, "Waiting")).click();
  await heading(page, "One request at a time").waitFor();
  const waits = (await texts(page.locator("main .quote"))).slice(1, -1);
  await button(page).click();
  check("waiting", await shown(result(waits)));
  database.db("delete from public.sighting_translations");
  await open(page, "Reports", "Reports");
  await seeAccountOf(page, PLACES.copy);
  check("an account: a button under each text of its other reports", await everyText(page.locator("main ul"), "p[id]:has-text('“')"));
  await button(page.getByRole("listitem").first()).click();
  check("an account: the translation, which isn't kept", (await shown(result(TEXTS.money))) && kept() === "");
  const opened = await ben.act("open", (await ben.find(PLACES.money)).handle, { reason: "same_text" });
  await ben.act("block", opened.account.case, { reason: "same_text", days: 1 });
  await press(page, "Back");
  await open(page, "Blocks", "Blocks that still hide a report");
  await button(page).first().click();
  check("blocks", (await shown(result(TEXTS.money))) && kept() === "");

  // Somebody locks the site while Google answers.
  await open(page, "Reports", "Reports");
  slow = hold();
  await button(take).click();
  await slow.come;
  database.db("select moderation.lock()");
  slow.release();
  check("locked while Google answers: the login, and nothing of the text", (await shown(heading(page, "Log in"))) && !(await page.content()).includes(TEXTS.take));
  database.db("select moderation.unlock()");

  check("the log knows nothing of translations", database.db("select count(*) from moderation.log where action like '%transl%'") === "0");
  check("no errors, no blocked content, nothing fetched elsewhere", !problems.length, problems.join(" | "));
  await context.close();
}

// --- Each action ------------------------------------------------------------
const press = (locator, name) => locator.getByRole("button", { name, exact: true }).click();
// The request that "Waiting" shows now, as its whole text.
async function waitingFor(page) {
  await tab(page, "Reports").click();
  await heading(page, "Reports").waitFor();
  await page.locator("nav").getByRole("button", { name: /^Waiting/ }).click();
  await heading(page, "One request at a time").waitFor();
  return texts(page.locator("main"));
}
const giveReason = async (page, label = "Not true") => {
  await choose(page, label);
  await goOn(page);
};

async function actionFlows() {
  await world();
  const dee = await inBrowser("Dee");
  const eli = await inBrowser("Eli");
  const page = dee.page;
  const other = eli.page;
  const list = async (who = page) => {
    await open(who, "Reports", "Reports");
    await card(who, TEXTS.take).waitFor();
  };
  await list();

  // A list that is still on its way when the question opens.
  let arrived;
  const answered = new Promise((resolve) => (arrived = resolve));
  await page.route("**/api/call", async (route) => {
    if (route.request().postDataJSON().op !== "read") return route.fallback();
    const response = await route.fetch();
    await page.waitForTimeout(800);
    await route.fulfill({ response });
    arrived();
  });
  await press(page, "Refresh");
  await press(card(page, TEXTS.door), "Hide");
  await choose(page, "Not true");
  await answered;
  await page.waitForTimeout(300);
  check("a list that arrives late leaves the question about the reason, and what was chosen, as it is", (await shown(heading(page, "Why do you want to hide this report?"))) && (await page.getByLabel("Not true").isChecked()));
  await page.unroute("**/api/call");
  await press(page, "Cancel");
  await list();

  // Hiding a report that fewer than two confirmed.
  await press(card(page, TEXTS.door), "Hide");
  await why(page, "Why do you want to hide this report?");
  check("hide: how often still, and no word of a second one", (await texts(page.locator("main"))).includes("You can hide 5 more reports this hour.") && (await page.getByRole("checkbox").count()) === 0 && !(await texts(page.locator("main"))).includes("second moderator"));
  await giveReason(page, "Threat, or calls for hurting someone");
  check("hide: done, and gone from the list", (await said(page, "The report is hidden.")) && (await shown(heading(page, "Reports"))) && (await card(page, TEXTS.door).count()) === 0);
  check("after an action the list's heading has the focus", await heading(page, "Reports").evaluate((e) => e === document.activeElement));

  // Asking to hide confirmed ones, with and without taking the text off.
  await press(card(page, TEXTS.man), "Ask to hide");
  await why(page, "Why do you want to hide this report?");
  const confirmed = await texts(page.locator("main"));
  const box = page.getByLabel("Take its text and photos off the map now");
  check("ask to hide: the second moderator, a ticked box, and how often still", confirmed.includes("Two or more people confirmed it, so a second moderator has to agree.") && (await box.isChecked()) && confirmed.includes("You can ask 3 more times this hour."), confirmed);
  await giveReason(page, "Shows who someone is: name, home, face, license plate");
  check("ask to hide: its text is off at once", await said(page, "Its text and photos are off the map. A second moderator has to agree to hide the report."));
  await card(page, PLACES.man).waitFor();
  const offCard = await texts(card(page, PLACES.man));
  check("and the card says so, with nothing left to ask", offCard.includes("Its text and photos have been taken off the map.") && offCard.includes("You have asked to hide it.") && (await card(page, PLACES.man).getByRole("button", { name: "Ask to hide" }).count()) === 0, offCard);

  await press(card(page, TEXTS.north), "Ask to hide");
  await choose(page, "Not true");
  await box.uncheck();
  await goOn(page);
  check("ask to hide without taking the text off", (await said(page, "Asked. A second moderator has to agree.")) && (await shown(card(page, TEXTS.north).getByText("You have asked to hide it."))));
  await press(card(page, TEXTS.north), "Ask to hide");
  await choose(page, "Not true");
  await box.uncheck();
  await goOn(page);
  check("asking the same twice is no second moderator", await said(page, "You have asked for this yourself. Another moderator has to agree."));

  // The second moderator says no to one and yes to the other.
  let decided = 0;
  const seen = [];
  for (let i = 0; i < 2; i++) {
    const request = await waitingFor(other);
    seen.push(request);
    if (request.includes(TEXTS.north)) {
      await press(other, "Yes, hide it");
      if (await said(other, "The report is hidden.")) decided++;
    } else {
      await press(other, "No");
      if (await said(other, "You said no.")) decided++;
    }
  }
  check("waiting: one said no, one said yes, each with a passkey", decided === 2 && seen.every((request) => request.includes("Hide this report? Two or more people confirmed it.") && request.includes("both with your passkey")), seen.join(" | "));
  check("then nothing waits for that one", (await waitingFor(other)).includes("No request waits for you."));

  // Restoring.
  await open(page, "Hidden", "Hidden reports");
  const hiddenCards = [await texts(card(page, TEXTS.door)), await texts(card(page, TEXTS.north)), await texts(card(page, TEXTS.man))];
  check("hidden: one by one, by two, and the text alone", /Hidden by Dee around .*: threat/.test(hiddenCards[0]) && /Hidden by Dee and Eli around .*: not true/.test(hiddenCards[1]) && hiddenCards[2].includes("still on the map"), hiddenCards.join(" | "));
  await press(card(page, TEXTS.door), "Restore");
  check("restore: with the passkey, no reason", (await said(page, "The report is back.")) && (await card(page, TEXTS.door).count()) === 0);
  await press(card(page, TEXTS.man), "Restore the text");
  check("restore the text", await said(page, "The report is back."));
  await press(card(page, TEXTS.north), "Ask to restore");
  check("what two hid, two restore", (await said(page, "Asked. A second moderator has to agree.")) && (await shown(card(page, TEXTS.north).getByText("You have asked to restore it."))) && (await card(page, TEXTS.north).getByRole("button").allTextContents()).join() === "Translate with Google");
  const back = await waitingFor(other);
  check("waiting: a request to restore", back.includes("Restore this report? Two moderators hid it.") && back.includes(TEXTS.north), back);
  await press(other, "Yes, restore it");
  check("yes, restore it", await said(other, "The report is back."));

  // Blocking a new account, and lifting that.
  await list();
  await seeAccountOf(page, TEXTS.door);
  await press(page, "7 days");
  await why(page, "Why do you want to block this account?");
  check("block: a reason, and how often still", (await texts(page.locator("main"))).includes("You can block 3 more times this hour."));
  await page.getByRole("button", { name: "Cancel" }).click();
  check("Cancel goes back to the account", (await shown(page.getByRole("heading", { level: 1, name: /^Case/ }))) && (await page.getByRole("button", { name: "7 days" }).evaluate((e) => e === document.activeElement)));
  await press(page, "7 days");
  await giveReason(page, "Threat, or calls for hurting someone");
  check("block for 7 days", await said(page, "The account is blocked for 7 days."));
  await open(page, "Blocks", "Blocks that still hide a report");
  await press(page.locator("section.block"), "Lift this block");
  check("lift this block", (await said(page, "The block is lifted.")) && (await shown(page.getByText("No block hides a report."))));

  // An account that posted a lot: longer takes two, and so does lifting that.
  await list();
  await seeAccountOf(page, PLACES.money, "The same text again and again");
  await press(page, "30 days");
  await giveReason(page, "The same text again and again");
  check("a big account: 1 day, the rest waits", await said(page, "The account is blocked for 1 day. The rest waits for a second moderator."));
  const longer = await waitingFor(other);
  check("waiting: a request to block for longer", longer.includes("Block this account for 30 days?") && longer.includes(PLACES.money), longer);
  await press(card(other, PLACES.money), "See the account");
  await giveReason(other, "The same text again and again");
  check("from there the account can be seen", await shown(other.getByRole("heading", { level: 1, name: /^Case/ })));
  await press(other, "Back");
  await heading(other, "One request at a time").waitFor();
  await press(other, "Yes, block it");
  check("yes, block it", await said(other, "The account is blocked."));
  await open(page, "Blocks", "Blocks that still hide a report");
  check("blocks: by both", /By (Dee and Eli|Eli and Dee) around/.test(await texts(page.locator("section.block"))));
  await press(page.locator("section.block"), "Ask to lift this block");
  check("ask to lift a block of two", (await said(page, "Asked. A second moderator has to agree.")) && (await shown(page.getByText("You have asked to lift it."))));
  // The judged report leaves the map by its own.
  database.db(`delete from public.sightings where location_label = ${sql(PLACES.money)}`);
  const lifting = await waitingFor(other);
  check("waiting: a request to lift, after the report has left", lifting.includes("Lift this block? Two moderators agreed on it.") && lifting.includes("The report it was made from has left the map."), lifting);
  await press(other, "Yes, lift it");
  check("yes, lift it", await said(other, "The block is lifted."));

  // Asking to delete an account.
  await list();
  await seeAccountOf(page, TEXTS.north);
  await press(page, "Ask to delete this account");
  await why(page, "Why do you want to delete this account?");
  check("delete: a reason, and how often still", (await texts(page.locator("main"))).includes("You can ask 1 more time this hour."));
  await giveReason(page);
  check("delete: blocked at once, deleting waits", await said(page, "The account is blocked for 30 days. The rest waits for a second moderator."));
  const deleting = await waitingFor(other);
  check("waiting: a request to delete", deleting.includes("Delete this account?"), deleting);
  await press(other, "Yes, delete it");
  check("yes, delete it", await said(other, "The account is blocked."));

  // What has changed meanwhile, and what is no longer allowed.
  await list();
  await press(card(page, TEXTS.take), "Hide");
  await choose(page, "Not true");
  database.db(`update public.sightings set expires_at = now() where description = ${sql(TEXTS.take)}`);
  await goOn(page);
  check("a report that left meanwhile: nothing was done, and the list again", (await said(page, "This has changed meanwhile. Nothing was done.")) && (await shown(heading(page, "Reports"))));

  await open(page, "Reports", "Reports");
  await seeAccountOf(page, TEXTS.man);
  database.db(`delete from public.sighting_reporters where sighting_id in (select id from public.sightings where description = ${sql(TEXTS.man)})`);
  await press(page, "1 day");
  await giveReason(page);
  check("an author who deleted the account meanwhile", await said(page, "The author has deleted the account. Nothing can be blocked."));

  await open(page, "Reports", "Reports");
  database.db("update moderation.limits set an_hour = 0 where what = 'hide_ownerless' or what = 'ask_hide'");
  await press(card(page, TEXTS.man), "Ask to hide");
  await giveReason(page);
  check("over the limit: nothing was done, and the question stays", (await said(page, "You have reached the limit for this. Nothing was done.")) && (await heading(page, "Why do you want to hide this report?").isVisible()));
  database.db("update moderation.limits set an_hour = case what when 'ask_hide' then 3 else 20 end where what = 'hide_ownerless' or what = 'ask_hide'");

  check("no errors, no blocked content, nothing fetched elsewhere", !dee.problems.length && !eli.problems.length, [...dee.problems, ...eli.problems].join(" | "));
  await dee.context.close();
  await eli.context.close();
}

// --- The session: covered, warned, ended -----------------------------------
const elsewhere = (page) => page.evaluate(() => dispatchEvent(new Event("blur")));
const hideTab = (page, hidden) =>
  page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden ? "hidden" : "visible");
const unused = (name, seconds) => database.db(`update moderation.sessions set used_at = now() - interval '${seconds} seconds' where moderator = '${name}'`);

async function sessionFlows() {
  await world();
  const browsing = await inBrowser("Sam", {}, { clock: true });
  const { page, context, problems } = browsing;
  const door = card(page, TEXTS.door);
  await door.waitFor();
  const goClick = page.getByRole("button", { name: "Click to go on" });
  const buttons = page.locator("#bar button");

  const see = door.getByRole("button", { name: "See the account" });
  await see.focus();
  await elsewhere(page);
  check("covered when the window isn't in front", (await goClick.isVisible()) && !(await door.isVisible()));
  check("the two emergency buttons stay on the cover", (await buttons.first().isVisible()) && (await buttons.last().isVisible()));
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  check("nothing under the cover can be reached", await page.evaluate(() => !document.getElementById("app").contains(document.activeElement)));
  await goClick.click();
  check("a click lifts the cover, and the focus is where it was", (await door.isVisible()) && (await see.evaluate((e) => e === document.activeElement)));
  await hideTab(page, true);
  check("covered when the tab is hidden", !(await door.isVisible()));
  await hideTab(page, false);
  check("and stays covered until a click", (await goClick.isVisible()) && !(await door.isVisible()));
  await goClick.press("Enter");
  check("Enter lifts it too", await door.isVisible());

  await seeAccountOf(page, TEXTS.door);
  check("covered while the passkey window is open", await page.evaluate(() => window.coveredForPasskey === true));
  check("and uncovered after it", (await goClick.isHidden()) && (await page.getByRole("heading", { level: 1, name: /^Case/ }).isVisible()));
  await press(page, "Back");
  await door.waitFor();

  await elsewhere(page);
  await goClick.click();

  // One minute before the end.
  const warning = page.getByRole("alertdialog");
  unused("Sam", 9 * 60 + 15);
  check("the warning one minute before the end", await shown(warning, 25000));
  check("its words", (await texts(warning)).startsWith("Are you still there? You will be logged out in 1 minute."));
  check("Stay has the focus", await page.getByRole("button", { name: "Stay" }).evaluate((e) => e === document.activeElement));
  await page.keyboard.press("Enter");
  check("Stay keeps the session", await warning.waitFor({ state: "hidden", timeout: 5000 }).then(() => true, () => false));
  check("and counts as use in the database", database.db("select used_at > now() - interval '30 seconds' from moderation.sessions where moderator = 'Sam'") === "t");

  // After 10 minutes without use.
  unused("Sam", 601);
  check("10 minutes unused: the page empties", (await shown(heading(page, "Log in"), 25000)) && (await said(page, "You have been logged out.")));
  check("nothing of the reports is left in the page", !(await page.content()).includes(TEXTS.door));

  // Two minutes without an answer from the server.
  check("log in again", await logIn(page, browsing.who));
  await context.setOffline(true);
  await page.clock.fastForward("02:05");
  check("2 minutes without the server: the page empties by itself", (await shown(heading(page, "Log in"))) && !(await page.content()).includes(TEXTS.door));
  await context.setOffline(false);
  problems.length = 0; // being offline was the point

  // The session ends while the passkey window is waiting.
  const waits = (enabled) => browsing.cdp.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: browsing.authenticatorId, enabled });
  await logIn(page, browsing.who);
  await door.getByRole("button", { name: "Hide" }).click();
  await choose(page, "Not true");
  await waits(false);
  await goOn(page);
  await goClick.waitFor();
  unused("Sam", 601);
  check("ended while the passkey window waits: the login, with its own words", (await shown(heading(page, "Log in"), 25000)) && (await said(page, "You have been logged out.")) && !(await page.getByText("Nothing was done.").isVisible()));
  await waits(true);
  check("and after logging in again an action works at once", (await logIn(page, browsing.who)) && (await seeAccountOf(page, TEXTS.door)));
  await press(page, "Back");

  // Leaving the page and coming back.
  await door.waitFor();
  await page.goto("about:blank");
  await page.goBack();
  check("Back after leaving: the login, and nothing kept", (await shown(heading(page, "Log in"))) && !(await page.content()).includes(TEXTS.door));

  check("no errors, no blocked content, nothing fetched elsewhere", !problems.length, problems.join(" | "));
  await context.close();
}

// --- The two emergency keys -------------------------------------------------
const ESC = async (page) => {
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
};
const LOCK_KEYS = (page) => page.keyboard.press("Control+Shift+Enter");
const barButton = (name) => (page) => page.locator("#bar").getByRole("button", { name }).click({ timeout: 5000 });
const CLEAR = { keys: ESC, button: barButton("Clear and log out") };
const LOCK = { keys: LOCK_KEYS, button: barButton("Lock everyone out") };
const sessionsOf = (name) => Number(database.db(`select count(*) from moderation.sessions where moderator = '${name}' and token_hash is not null`));
const isLocked = () => database.db("select locked from moderation.settings") === "t";
const soon = async (test, ms = 8000) => {
  for (const until = Date.now() + ms; Date.now() < until; await new Promise((done) => setTimeout(done, 50))) if (await test()) return true;
  return false;
};
const isBlank = async (page) => page.url() === "about:blank" && (await page.evaluate(() => document.documentElement.textContent.trim() === ""));
// The page as it has to be while the lock isn't confirmed: still the site's,
// with nothing at all to see or hear.
const isEmptied = (page) =>
  page.evaluate(() => document.body.innerText.trim() === "" && document.body.textContent.trim() === "" && !document.querySelector("img, input, button, a, h1") && !document.documentElement.matches(":has([aria-label], [title])"));
const isDone = (page) => page.evaluate(() => document.body.innerText.trim() === "Done" && document.querySelector("[role=status]")?.textContent === "Done" && document.body.querySelectorAll("*").length === 1);

// The site's answers to op "end" can be held, lost or changed.
const holdEnd = async (page, answer) => {
  let seen = 0;
  const handler = (route) => {
    if (JSON.parse(route.request().postData() ?? "{}").op !== "end") return route.fallback();
    seen++;
    return answer(route, seen);
  };
  await page.route("**/api/call", handler);
  return { seen: () => seen, stop: () => page.unroute("**/api/call", handler) };
};
const presence = (one, enabled) => one.cdp.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId: one.authenticatorId, enabled });

// Every state the page can be in: how to get there.
const states = {
  "with a list": async () => {},
  "with a photo": async ({ page }) => {
    await card(page, PLACES.money).getByRole("button", { name: "Show photo" }).click();
    await card(page, PLACES.money).locator("img").waitFor();
  },
  "with a translation": async ({ page }) => {
    await press(card(page, TEXTS.door), "Translate with Google");
    await page.getByText(inEnglish(TEXTS.door)).waitFor();
  },
  "while translating": async (one) => {
    one.release = await new Promise((resolve) => {
      one.page.route("**/api/call", (route) => {
        if (JSON.parse(route.request().postData()).op !== "translate") return route.fallback();
        resolve(() => route.continue().catch(() => {}));
      }).then(() => press(card(one.page, TEXTS.take), "Translate with Google"));
    });
  },
  "with a question open": async ({ page }) => {
    await card(page, TEXTS.door).getByRole("button", { name: "Hide" }).click();
    await page.getByRole("radio").first().check();
  },
  "with an account open": async ({ page }) => seeAccountOf(page, TEXTS.door),
  "covered": async ({ page }) => {
    await elsewhere(page);
    await page.getByRole("button", { name: "Click to go on" }).waitFor();
  },
  "with the warning": async ({ page, who }) => {
    unused(who.name, 9 * 60 + 15);
    if (!(await shown(page.getByRole("alertdialog"), 25000))) throw new Error("no warning");
  },
  "while loading": async (one) => {
    one.release = await new Promise((resolve) => {
      one.page.route("**/api/call", (route) => {
        if (JSON.parse(route.request().postData()).op !== "read") return route.fallback();
        resolve(() => route.continue().catch(() => {}));
      }).then(() => one.page.locator("#refresh").click());
    });
  },
  "while the passkey window is open": async (one) => {
    await presence(one, false);
    await card(one.page, TEXTS.door).getByRole("button", { name: "See the account" }).click();
    await choose(one.page, "Not true");
    await goOn(one.page);
    await one.page.getByRole("button", { name: "Click to go on" }).waitFor();
  },
};

let turn = 0;
const loggedIn = async (options, more) => {
  const name = `Em${++turn}`;
  const one = await inBrowser(name, options, more);
  await card(one.page, TEXTS.door).waitFor();
  one.who.name = name;
  return one;
};
const noTrace = async (page) => {
  const content = await page.content();
  return !Object.values({ ...TEXTS, ...PLACES }).some((words) => content.includes(words));
};

// Every state, with the keys and with the button: four at a time.
async function clearFlows() {
  await world();
  const cases = Object.entries(states).flatMap(([state, reach]) => ["keys", "button"].map((way) => [state, reach, way]));
  const work = async () => {
    for (let next = cases.shift(); next; next = cases.shift()) await clearIn(...next);
  };
  await Promise.all([work(), work(), work(), work()]);
}
async function clearIn(state, reach, way) {
  const one = await loggedIn(way === "button" ? { viewport: { width: 390, height: 844 } } : {});
  const { page, context, who } = one;
  await reach(one);
  const length = await page.evaluate(() => history.length);
  const told = page.waitForRequest((request) => request.url().endsWith("/api/call") && JSON.parse(request.postData()).op === "end", { timeout: 5000 }).catch(() => null);
  await CLEAR[way](page);
  check(`clear ${state} (${way}): an empty page`, await soon(() => isBlank(page).catch(() => false), 3000), page.url());
  check(`clear ${state} (${way}): the server hears of it`, Boolean(await told) && (await soon(() => sessionsOf(who.name) === 0)));
  one.release?.();
  check(`clear ${state} (${way}): no new entry in the history`, (await page.evaluate(() => history.length)) === length);
  await page.goBack({ timeout: 3000 }).catch(() => {});
  check(`clear ${state} (${way}): Back shows nothing from before`, (await isBlank(page)) && (await noTrace(page)));
  check(`clear ${state} (${way}): nobody is locked out`, !isLocked());
  await context.close();
}
async function lockFlows(way) {
  await world();
  for (const [state, reach] of Object.entries(states)) {
    const one = await loggedIn(way === "button" ? { viewport: { width: 390, height: 844 } } : {});
    const { page, context } = one;
    await reach(one);
    let release;
    const held = new Promise((done) => (release = done));
    const end = await holdEnd(page, async (route) => {
      await held;
      return route.continue();
    });
    await LOCK[way](page);
    check(`lock ${state} (${way}): the page empties at once`, (await soon(() => isEmptied(page), 1000)) && (await noTrace(page)));
    await soon(() => end.seen() > 0);
    one.release?.();
    await page.waitForTimeout(400);
    check(`lock ${state} (${way}): nothing is said before the server has the lock`, (await isEmptied(page)) && !isLocked());
    release();
    check(`lock ${state} (${way}): "Done" once it is locked`, (await soon(() => isDone(page))) && isLocked());
    await ESC(page);
    check(`lock ${state} (${way}): Esc afterwards changes nothing`, await isDone(page));
    await page.goto("about:blank");
    await page.goBack();
    check(`lock ${state} (${way}): Back shows nothing from before`, await soon(async () => (await noTrace(page)) && ((await isDone(page)) || (await heading(page, "Log in").isVisible()))));
    await context.close();
    database.db("select moderation.unlock()");
  }
}

async function emergencyFlows() {
  await world();
  // Everybody is out, and nobody gets in, until the owner opens the site.
  {
    const again = await byApi("Witness");
    check("before the lock another moderator is in", (await again.read("reports")).ok === true);
    const one = await loggedIn();
    await LOCK_KEYS(one.page);
    check("the lock is confirmed", await soon(() => isDone(one.page)));
    check("the lock throws every other moderator out", (await again.read("reports")).code === "session" && Number(database.db("select count(*) from moderation.sessions where token_hash is not null")) === 0);
    const late = await person();
    await setUpPasskey(late.page, moderator("Late"));
    check("and nobody gets in", await said(late.page, "That didn’t work."));
    await late.context.close();
    await one.context.close();
    database.db("select moderation.unlock()");
  }

  // While typing a login: no session, so nothing to tell the server.
  for (const [what, ways] of [["clear", CLEAR], ["lock", LOCK]]) {
    for (const way of ["keys", "button"]) {
      const { page, context, problems } = await person();
      await page.getByRole("button", { name: "First time here? Set up your passkey" }).click();
      await fill(page, { login_name: "typed-name", password: "typed-password" }, { code: "typed-code" });
      await page.getByLabel("Password").focus();
      await ways[way](page);
      check(`${what} while typing (${way}): an empty page`, await soon(() => isBlank(page).catch(() => false), 3000));
      await page.goBack({ timeout: 3000 }).catch(() => {});
      check(`${what} while typing (${way}): Back brings nothing typed`, await isBlank(page));
      check(`${what} while typing (${way}): without a login nobody is locked out`, !isLocked());
      check(`${what} while typing (${way}): no errors`, !problems.length, problems.join(" | "));
      await context.close();
    }
  }

  // Esc once, slowly, or held down does nothing.
  {
    const { page, context, problems } = await loggedIn();
    const there = async () => (await card(page, TEXTS.door).isVisible()) && page.url().startsWith(site.address);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(900);
    check("Esc once does nothing", await there());
    await page.keyboard.press("Escape");
    await page.waitForTimeout(900);
    check("Esc twice, but slowly, does nothing", await there());
    await page.keyboard.down("Escape");
    await page.keyboard.down("Escape");
    await page.keyboard.down("Escape");
    await page.waitForTimeout(300);
    check("Esc held down does nothing", await there());
    await page.keyboard.up("Escape");
    await page.waitForTimeout(900);
    await page.keyboard.press("Control+Enter");
    await page.keyboard.press("Shift+Enter");
    check("Ctrl+Enter and Shift+Enter lock nobody out", (await there()) && !isLocked());
    // The Esc that closes the passkey window never reaches the page.
    await page.evaluate(() => {
      navigator.credentials.get = () => new Promise((_, refuse) => (window.closeWindow = () => refuse(new DOMException("closed", "NotAllowedError"))));
    });
    await card(page, TEXTS.door).getByRole("button", { name: "See the account" }).click();
    await choose(page, "Not true");
    await goOn(page);
    await page.waitForFunction(() => window.closeWindow);
    await page.evaluate(() => window.closeWindow());
    await page.keyboard.press("Escape");
    check("Esc that closes the passkey window, and Esc once more: cleared", await soon(() => isBlank(page).catch(() => false), 3000));
    check("no errors from the keys", !problems.length, problems.join(" | "));
    await context.close();
  }
}

async function offlineFlows() {
  await world();
  for (const way of ["keys", "button"]) {
    const { page, context, who } = await loggedIn();
    await context.setOffline(true);
    await CLEAR[way](page);
    check(`clear offline (${way}): an empty page all the same`, await soon(() => isBlank(page).catch(() => false), 3000));
    await context.setOffline(false);
    const { session } = JSON.parse(site.answers.findLast(({ asked }) => JSON.parse(asked).op === "login").said);
    check(`clear offline (${way}): the server didn't hear of it`, sessionsOf(who.name) === 1);
    database.db(`update moderation.sessions set seen_at = seen_at - interval '2 minutes' where moderator = '${who.name}'`);
    check(`clear offline (${way}): the session ends by itself after 2 minutes`, (await api({ op: "alive", session })).answer.code === "session");
    await context.close();
  }
  for (const way of ["keys", "button"]) {
    const { page, context } = await loggedIn();
    await context.setOffline(true);
    await LOCK[way](page);
    await page.waitForTimeout(2500);
    check(`lock offline (${way}): the page is empty and says nothing`, (await isEmptied(page)) && !isLocked());
    await context.setOffline(false);
    check(`lock offline (${way}): "Done" once the connection is back`, (await soon(() => isDone(page))) && isLocked());
    await context.close();
    database.db("select moderation.unlock()");
  }

  // Answers that aren't a lock: lost, broken, "busy".
  {
    const { page, context } = await loggedIn();
    const end = await holdEnd(page, (route, seen) =>
      seen === 1 ? route.abort() : seen === 2 ? route.fulfill({ status: 502, contentType: "text/html", body: "<h1>Bad gateway</h1>" }) : route.fulfill({ status: 503, contentType: "application/json", body: '{"ok":false,"code":"unreachable"}' }),
    );
    await LOCK_KEYS(page);
    check("lock: it goes on after a lost, a broken and a failed answer", await soon(() => end.seen() >= 4, 12000));
    check("lock: and says nothing meanwhile", (await isEmptied(page)) && !isLocked());
    await end.stop();
    check("lock: until the server has it", (await soon(() => isDone(page))) && isLocked());
    await context.close();
    database.db("select moderation.unlock()");
  }

  // Left before "Done": what the browser can still send, it sends.
  {
    const { page, context } = await loggedIn();
    const end = await holdEnd(page, (route) => route.abort());
    await LOCK_KEYS(page);
    await soon(() => end.seen() > 0);
    await end.stop();
    await page.goto("about:blank");
    check("lock: leaving before “Done” still sends it", await soon(isLocked));
    await context.close();
    database.db("select moderation.unlock()");
  }
}

// The key that locks outlives the session, for its 4 hours.
async function lockKeyFlows() {
  await world();
  {
    const one = await loggedIn({}, { clock: true });
    const { page, context, who } = one;
    unused(who.name, 601);
    check("logged out after 10 minutes", await shown(heading(page, "Log in"), 25000));
    await LOCK_KEYS(page);
    check("lock after the session has ended: “Done”", (await soon(() => isDone(page))) && isLocked());
    await context.close();
    database.db("select moderation.unlock()");
  }
  {
    const { page, context, who } = await loggedIn({}, { clock: true });
    unused(who.name, 601);
    await shown(heading(page, "Log in"), 25000);
    await page.clock.fastForward("04:00:01");
    await LOCK_KEYS(page);
    check("lock 4 hours after the login: an empty page, no “Done”", (await soon(() => isBlank(page).catch(() => false), 3000)) && !isLocked());
    await context.close();
  }
  {
    const { page, context, who } = await loggedIn({}, { clock: true });
    unused(who.name, 601);
    await shown(heading(page, "Log in"), 25000);
    const first = database.db(`select encode(lock_hash, 'hex') from moderation.sessions where moderator = '${who.name}' order by started_at desc limit 1`);
    check("log in again", await logIn(page, who));
    const asked = page.waitForRequest((request) => request.url().endsWith("/api/call") && JSON.parse(request.postData()).op === "end");
    await LOCK_KEYS(page);
    const { lock_key: key } = JSON.parse((await asked).postData());
    check("a new login replaces the key", database.db(`select encode(sha256(convert_to('${key}', 'UTF8')), 'hex')`) !== first && (await soon(() => isDone(page))));
    await context.close();
    database.db("select moderation.unlock()");
  }
  // The owner opened the site while a page was offline: its key is worth nothing.
  {
    const { page, context } = await loggedIn();
    await context.setOffline(true);
    await LOCK_KEYS(page);
    await soon(() => isEmptied(page));
    database.db("select moderation.unlock()");
    await context.setOffline(false);
    await page.waitForTimeout(3000);
    check("a page that was offline doesn't lock again what the owner opened", !isLocked() && (await isEmptied(page)));
    await context.close();
  }
}

async function tabFlows() {
  await world();
  const secondTab = async (one, login) => {
    const tab = await one.context.newPage();
    const cdp = await one.context.newCDPSession(tab);
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    for (const credential of (await one.cdp.send("WebAuthn.getCredentials", { authenticatorId: one.authenticatorId })).credentials) await cdp.send("WebAuthn.addCredential", { authenticatorId, credential });
    await tab.goto(site.address);
    if (login) await logIn(tab, one.who);
    else await fill(tab, one.who);
    return tab;
  };
  {
    const one = await loggedIn();
    const other = await secondTab(one, false);
    await ESC(one.page);
    check("clear with a second tab: both are empty", (await soon(() => isBlank(one.page).catch(() => false))) && (await soon(() => isBlank(other).catch(() => false))));
    check("clear with a second tab: the session has ended", await soon(() => sessionsOf(one.who.name) === 0));
    await one.context.close();
  }
  {
    const one = await loggedIn();
    const other = await secondTab(one, false);
    await ESC(other);
    check("clear in the tab without a login: both are empty", (await soon(() => isBlank(one.page).catch(() => false))) && (await soon(() => isBlank(other).catch(() => false))));
    check("clear in the tab without a login: the other one's session ends", await soon(() => sessionsOf(one.who.name) === 0));
    await one.context.close();
  }
  {
    const one = await loggedIn();
    const other = await secondTab(one, false);
    await LOCK_KEYS(one.page);
    check("lock with a second tab: “Done” here, the other one is empty", (await soon(() => isDone(one.page))) && isLocked() && (await soon(() => isBlank(other).catch(() => false))));
    await one.context.close();
    database.db("select moderation.unlock()");
  }
  {
    const one = await loggedIn();
    const other = await secondTab(one, false);
    await LOCK_KEYS(other);
    check("lock in the tab without a login: the one with a login locks, and only it says “Done”", (await soon(() => isBlank(other).catch(() => false))) && (await soon(() => isDone(one.page))) && isLocked());
    await one.context.close();
    database.db("select moderation.unlock()");
  }
  {
    // A second login ends the first one's session; its key still locks.
    const one = await loggedIn();
    const other = await secondTab(one, true);
    await LOCK_KEYS(other);
    check("lock with two logins in two tabs: “Done”, and no reports anywhere", (await soon(() => isDone(other))) && isLocked() && (await soon(() => isBlank(one.page).catch(() => false))));
    await one.context.close();
    database.db("select moderation.unlock()");
  }
}

// --- By keyboard alone -------------------------------------------------------
// What has the focus: can it be seen, and is its ring there?
const focusState = (page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    if (!at || at === document.body) return { nothing: true };
    const box = (at.matches("input[type=radio], input[type=checkbox]") ? at.parentElement : at).getBoundingClientRect();
    const middle = document.elementFromPoint(box.x + Math.min(box.width / 2, 40), box.y + box.height / 2);
    const style = getComputedStyle(at);
    return {
      name: (at.textContent || at.labels?.[0]?.textContent || at.tagName).trim(),
      seen: box.top >= -1 && box.bottom <= innerHeight + 1 && (at === middle || at.contains(middle) || at.parentElement.contains(middle)),
      ring: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2,
    };
  });

async function keyboardFlows() {
  await world();
  const bad = [];
  // Presses Tab until the focus is on this, looking at every stop on the way.
  const tabTo = async (page, locator, key = "Tab") => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press(key);
      const state = await focusState(page);
      if (!state.nothing && !(state.seen && state.ring)) bad.push(`${state.name}: ${state.seen ? "no ring" : "not to be seen"}`);
      if (await locator.evaluate((e) => e === document.activeElement, null, { timeout: 2000 })) return;
    }
    throw new Error("Tab never got there");
  };
  const who = moderator("Kim");
  const { page, context, problems } = await person({ viewport: { width: 320, height: 568 } });
  const named = (name) => page.getByRole("button", { name, exact: true });

  await tabTo(page, named("First time here? Set up your passkey"));
  await page.keyboard.press("Enter");
  await heading(page, "Set up your passkey").waitFor();
  await tabTo(page, page.getByLabel("Login name"));
  await page.keyboard.type(who.login_name);
  await page.keyboard.press("Tab");
  await page.keyboard.type(who.password);
  await page.keyboard.press("Tab");
  await page.keyboard.type(who.setup_code);
  await page.keyboard.press("Enter");
  check("keyboard: set up the passkey", await said(page, "Your passkey is set up."));
  await tabTo(page, named("Log in with your passkey"), "Shift+Tab").catch(() => {});
  await page.keyboard.press("Enter");
  check("keyboard: log in", await shown(card(page, TEXTS.door)));

  await tabTo(page, card(page, TEXTS.door).getByRole("button", { name: "See the account" }));
  await page.keyboard.press("Enter");
  await why(page, "Why do you want to see the account?");
  await tabTo(page, page.getByRole("radio").first());
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  check("keyboard: arrows choose a reason", await page.getByRole("radio").nth(1).isChecked());
  await tabTo(page, named("Go on with your passkey"));
  await page.keyboard.press("Enter");
  check("keyboard: the account", await shown(page.getByRole("heading", { level: 1, name: /^Case/ })));
  await tabTo(page, named("Back"));
  await page.keyboard.press("Enter");
  await card(page, TEXTS.man).waitFor();

  await tabTo(page, card(page, PLACES.money).getByRole("button", { name: "Show photo" }));
  await page.keyboard.press("Enter");
  check("keyboard: a photo, and the focus goes to it", (await shown(card(page, PLACES.money).locator("img"))) && (await page.evaluate(() => document.activeElement.className === "photos")));

  await tabTo(page, card(page, TEXTS.man).getByRole("button", { name: "Ask to hide" }));
  await page.keyboard.press("Enter");
  await why(page, "Why do you want to hide this report?");
  await tabTo(page, page.getByRole("radio").first());
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("checkbox"));
  await page.keyboard.press("Space");
  check("keyboard: the box can be unticked", !(await page.getByRole("checkbox").isChecked()));
  await tabTo(page, named("Cancel"));
  await page.keyboard.press("Enter");
  check("keyboard: Cancel, and back where the focus was", await card(page, TEXTS.man).getByRole("button", { name: "Ask to hide" }).evaluate((e) => e === document.activeElement));
  await page.keyboard.press("Enter");
  await why(page, "Why do you want to hide this report?");
  await tabTo(page, page.getByRole("radio").first());
  await page.keyboard.press("Space");
  await tabTo(page, named("Go on with your passkey"));
  await page.keyboard.press("Enter");
  check("keyboard: an action", await said(page, "A second moderator has to agree to hide the report."));

  for (const [name, title] of [["Waiting", "One request at a time"], ["Hidden", "Hidden reports"], ["Blocks", "Blocks that still hide a report"]]) {
    await heading(page, name === "Waiting" ? "Reports" : name === "Hidden" ? "One request at a time" : "Hidden reports").waitFor();
    await tabTo(page, tab(page, name), "Shift+Tab");
    await page.keyboard.press("Enter");
    check(`keyboard: the view ${name}`, await shown(heading(page, title)));
  }
  // Past the four views in one step, without changing the address.
  const address = page.url();
  await tabTo(page, tab(page, "Reports"), "Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  const skip = page.getByRole("link", { name: "Skip to the list" });
  const skipSeen = await skip.evaluate((e) => e === document.activeElement && e.getBoundingClientRect().height >= 44 && getComputedStyle(e).outlineStyle !== "none");
  await page.keyboard.press("Enter");
  check("keyboard: a skip link, seen while it has the focus", skipSeen);
  check("keyboard: it goes past the views and leaves the address", page.url() === address && (await page.evaluate(() => document.activeElement.matches("main h1"))));
  check("keyboard: every stop can be seen and has its ring, at 320 px", !bad.length, [...new Set(bad)].join(", "));
  check("no errors, no blocked content, nothing fetched elsewhere", !problems.length, problems.join(" | "));
  await context.close();
}

// --- How it looks ------------------------------------------------------------
const SIZES = [
  { name: "desktop-dark", width: 1280, height: 800, scheme: "dark", text: 16 },
  { name: "desktop-light", width: 1280, height: 800, scheme: "light", text: 16 },
  { name: "desktop-large-text", width: 1280, height: 800, scheme: "light", text: 32 },
  { name: "phone-dark", width: 320, height: 640, scheme: "dark", text: 16 },
  { name: "phone-light", width: 320, height: 640, scheme: "light", text: 16 },
  { name: "phone-large-text", width: 320, height: 640, scheme: "dark", text: 32 },
];

// Runs in the page: text that is hard to read, targets too small, and whether
// anything sticks out sideways.
function measure(smallest) {
  const parse = (color) => {
    const numbers = color.match(/-?[\d.]+/g).map(Number);
    const unit = color.startsWith("color(") ? 255 : 1;
    return [numbers[0] * unit, numbers[1] * unit, numbers[2] * unit, numbers[3] ?? 1];
  };
  const light = ([r, g, b]) => {
    const part = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
  };
  const background = (element) => {
    for (let at = element; at; at = at.parentElement) {
      const color = parse(getComputedStyle(at).backgroundColor);
      if (color[3] > 0.99) return color;
    }
    return parse(getComputedStyle(document.body).backgroundColor);
  };
  const seen = (element) => element.checkVisibility({ visibilityProperty: true }) && !element.closest(".sr-only, [inert]");
  const faint = [];
  const small = [];
  for (const element of document.querySelectorAll("body *")) {
    if (!seen(element) || element.closest(":disabled")) continue;
    if ([...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())) {
      const style = getComputedStyle(element);
      const [a, b] = [light(parse(style.color)), light(background(element))].sort((x, y) => y - x);
      const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700);
      const ratio = (a + 0.05) / (b + 0.05);
      if (ratio < (large ? 3 : 4.5)) faint.push(`${element.textContent.trim().slice(0, 30)} ${ratio.toFixed(2)}`);
      if (parseFloat(style.fontSize) < 16) faint.push(`${element.textContent.trim().slice(0, 30)} ${style.fontSize}`);
    }
    if (element.matches("button, label.choice, input[type=text], input[type=password]")) {
      const box = element.getBoundingClientRect();
      if (box.height < smallest - 0.5 || box.width < smallest - 0.5) small.push(`${element.textContent.trim().slice(0, 30)} ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
  }
  // The focus ring is 3 px wide, 2 px away from its field: the label above
  // needs that much room.
  const covered = [...document.querySelectorAll("input[type=text], input[type=password]")]
    .filter((input) => seen(input) && input.labels[0]?.getBoundingClientRect().bottom > input.getBoundingClientRect().top - 5)
    .map((input) => input.labels[0].textContent);
  // The space from one reason's words to the next one's, the same for all.
  const words = [...document.querySelectorAll("fieldset label.choice")].filter(seen).map((label) => {
    const range = document.createRange();
    range.selectNodeContents(label.lastChild);
    return range.getBoundingClientRect();
  });
  const gaps = words.slice(1).map((next, i) => Math.round(next.top - words[i].bottom));
  const uneven = gaps.length && Math.max(...gaps) - Math.min(...gaps) > 1 ? gaps.join(" ") : "";
  const bar = document.getElementById("bar").getBoundingClientRect();
  return { faint, small, covered, uneven, wide: document.documentElement.scrollWidth - innerWidth, barTop: bar.top, barBottom: innerHeight - bar.bottom, barShare: bar.height / innerHeight };
}

async function lookFlows() {
  await world();
  const ben = await byApi("Bo");
  const { page, context, cdp, problems } = await person();
  const faint = new Set();
  const small = new Set();
  const wide = new Set();
  const barWrong = new Set();
  const covered = new Set();
  const uneven = new Set();
  let screens = 0;
  if (args.shots) mkdirSync(args.shots, { recursive: true });

  const look = async (screen) => {
    screens++;
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.emulateMedia({ colorScheme: size.scheme });
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: size.text } });
      await page.evaluate(() => scrollTo(0, 0));
      const found = await page.evaluate(measure, size.width < 1280 ? 44 : 24);
      const at = `${screen} ${size.name}`;
      found.faint.forEach((text) => faint.add(`${at}: ${text}`));
      found.small.forEach((text) => small.add(`${at}: ${text}`));
      found.covered.forEach((text) => covered.add(`${at}: ${text}`));
      if (found.uneven) uneven.add(`${at}: ${found.uneven}`);
      if (found.wide > 0) wide.add(`${at}: ${found.wide}px`);
      // Phones: the bar at the bottom of the window. Otherwise at its top.
      const phone = size.width / size.text < 40;
      if (Math.abs(phone ? found.barBottom : found.barTop) > 1 || found.barShare > 0.3) barWrong.add(`${at}: ${JSON.stringify([found.barTop, found.barBottom, found.barShare])}`);
      if (args.shots) await page.screenshot({ path: join(args.shots, `${screen}-${size.name}.png`) });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: "dark" });
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: 16 } });
  };

  const who = moderator("Vic");
  await look("login");
  await page.getByRole("button", { name: "First time here? Set up your passkey" }).click();
  await heading(page, "Set up your passkey").waitFor();
  await look("first-login");
  await page.getByRole("button", { name: "Back to log in" }).click();
  await logIn(page, who);
  await said(page, "That didn’t work.");
  await look("login-failed");
  await setUpPasskey(page, who);
  await logIn(page);

  // Enough for every list to have something.
  await ben.act("hide", (await ben.find(TEXTS.north)).handle, { reason: "not_true", take_off: false });
  await ben.act("hide", (await ben.find(TEXTS.door)).handle, { reason: "not_true" });
  await ben.act("hide", (await ben.find(TEXTS.man)).handle, { reason: "shows_who", take_off: true });
  await open(page, "Reports", "Reports");
  await card(page, PLACES.money).getByRole("button", { name: "Show photo" }).click();
  await card(page, PLACES.money).locator("img").waitFor();
  await press(card(page, TEXTS.take), "Translate with Google");
  await page.getByText(inEnglish(TEXTS.take)).waitFor();
  await look("reports");
  await page.getByText("About this translation").click();
  await look("reports-disclaimer");

  await press(card(page, TEXTS.take), "Hide");
  await look("reason");
  await press(page, "Cancel");
  await press(card(page, PLACES.north), "Ask to hide");
  await look("reason-confirmed");
  await press(page, "Cancel");

  await seeAccountOf(page, PLACES.money);
  await look("account");
  await elsewhere(page);
  await look("covered");
  await page.getByRole("button", { name: "Click to go on" }).click();
  await press(page, "30 days");
  await giveReason(page);
  await said(page, "The account is blocked for 1 day.");

  await tab(page, "Waiting (new)").or(tab(page, "Waiting")).click();
  await heading(page, "One request at a time").waitFor();
  await look("waiting");
  await open(page, "Hidden", "Hidden reports");
  await look("hidden");
  await open(page, "Blocks", "Blocks that still hide a report");
  await look("blocks");
  unused("Vic", 9 * 60 + 15);
  await page.getByRole("alertdialog").waitFor({ timeout: 25000 });
  await look("warning");

  console.log(`  looked at ${screens} screens in ${SIZES.length} sizes`);
  check("text stands out enough and is 16 px or more, light and dark", !faint.size, [...faint].slice(0, 8).join("; "));
  check("targets are big enough", !small.size, [...small].slice(0, 8).join("; "));
  check("a field's focus ring leaves its label whole", !covered.size, [...covered].slice(0, 8).join("; "));
  check("the reasons are evenly spaced, also when one takes two lines", !uneven.size, [...uneven].slice(0, 8).join("; "));
  check("nothing sticks out sideways, also at 320 px and with large text", !wide.size, [...wide].slice(0, 8).join("; "));
  check("the emergency bar is at the top, on phones at the bottom", !barWrong.size, [...barWrong].slice(0, 8).join("; "));
  await page.emulateMedia({ media: "print" });
  check("printing an open session gives an empty page", !(await page.locator("body").isVisible()));
  check("no errors, no blocked content, nothing fetched elsewhere", !problems.length, problems.join(" | "));
  await context.close();
}

// --- What no answer may hold ----------------------------------------------
const KEYS = new Set(("ok code challenge wait setup name session lock_key last_login idle ends here new left open hide hide_ownerless ask_hide block lift delete yes no restore " +
  "first others handle kind place minutes text agents vehicles status photos taken_off needs_second can_open disputed same_text asked more request what days reason report " +
  "hidden moderators hour restore_needs_second blocks lift_needs_second account gone case case_number live posted age block_needs_second done").split(" "));
const NUMBERS = new Set("wait idle ends minutes agents vehicles yes no days case_number open hide hide_ownerless ask_hide block lift delete restore".split(" "));

function search() {
  const problems = new Set();
  let accountsSeen = 0;
  const walk = (value, key, asked) => {
    if (Array.isArray(value)) return value.forEach((item) => walk(item, key, asked));
    if (value && typeof value === "object") {
      for (const [name, member] of Object.entries(value)) {
        if (!KEYS.has(name)) problems.add(`a member "${name}"`);
        walk(member, name, asked);
      }
      return;
    }
    if (typeof value === "number" && !NUMBERS.has(key)) problems.add(`a number in "${key}"`);
    if (typeof value === "number" && value === POSTED) problems.add("how much an account has posted");
    if (typeof value === "string" && /\d{4}-\d\d-\d\d/.test(value)) {
      // Only the hour of a decision, and one's own last login.
      if (!(key === "hour" && /T\d\d:00:00/.test(value)) && key !== "last_login") problems.add(`a date in "${key}"`);
    }
  };
  for (const { asked, type, said } of site.answers) {
    if (type !== "application/json") continue;
    const text = said.toString();
    if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(text)) problems.add("an id");
    if (/zq_person|icepik\.invalid/.test(text)) problems.add("a username");
    if (text.includes(String(LAT)) || text.includes(String(Math.abs(LNG)))) problems.add("a position");
    const answer = JSON.parse(text);
    walk(answer, "", asked);
    if (answer.account && !answer.account.gone) {
      accountsSeen++;
      if (Object.keys(answer.account).sort().join() !== "age,block_needs_second,case,case_number,gone,live,others,posted") problems.add("an account with other members");
      for (const other of answer.account.others) if (Object.keys(other).sort().join() !== "handle,kind,photos,text") problems.add("an account's report with a place or a time");
      if (Object.values(PLACES).some((place) => text.includes(place))) problems.add("a place in an account");
    }
  }
  console.log(`  searched ${site.answers.length} answers, ${accountsSeen} of them accounts`);
  check("no answer holds an id, a username, a position, an exact number of an account, a date or a place where none belongs", site.answers.length > 0 && !problems.size, [...problems].join(", "));
}

try {
  await main();
} finally {
  await stop();
}
summary(["checks", "passed", "failed"], [checks, checks - failures.length, failures.length], failures);
process.exit(failures.length ? 1 : 0);
