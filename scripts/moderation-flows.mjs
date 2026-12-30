// Drives the moderation site in Chromium with a virtual passkey: the files of
// moderation/public with the headers of moderation/vercel.json, its server
// function, a stand-in for Supabase's API and a throwaway Postgres with
// database/icepik_schema.sql. Everything is made up and stays on this machine.
//
//   node scripts/moderation-flows.mjs
//
// Needs Chromium (Playwright), Postgres 15 or newer and Node 22.18 or later.
import { createRequire } from "node:module";

import { cli, fail, summary } from "./lib/cli.mjs";
import { PUBLIC_KEY, softwarePasskey, startDatabase, startSite, startSupabase } from "./lib/moderation-site.mjs";

const args = cli({
  name: "moderation-flows",
  about: "the moderation site in a browser, against a throwaway database",
  flags: { only: "part:login, timing, lists, account, actions", tries: "n:how often each kind of login is timed (15)", "pg-bin": "folder:Postgres programs" },
  example: "node scripts/moderation-flows.mjs --only login",
});
const PARTS = ["login", "timing", "lists", "account", "actions"];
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
    await { login: loginFlows, timing: loginTiming, lists: listFlows, account: accountFlows, actions: actionFlows }[part]();
  }
  search();
}

const moderator = (name) => database.rows(`select * from moderation.add_moderator('${name}')`)[0];

// --- A browser ----------------------------------------------------------
// One person's browser, with a passkey in it that always agrees.
async function person(options = {}) {
  const context = await browser.newContext(options);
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
  check("both emergency buttons have their place, and don't work yet", (await emergency.count()) === 2 && (await emergency.first().isDisabled()) && (await emergency.last().isDisabled()));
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
    await send(own, JSON.stringify({ op: "start", action: "login", padding: "x".repeat(9000) })),
  ];
  check("refused: another method, another page, another form", statuses.join() === "405,403,403,403,403,400,400,400,400,400,400,400,400", statuses.join());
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
async function inBrowser(name, options) {
  const who = moderator(name);
  const browsing = await person(options);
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
  // Two wait now, and one at a time comes, at random.
  const seen = new Map();
  for (let i = 0; i < 30 && seen.size < 2; i++) {
    await open(page, "Reports", "Reports");
    await tab(page, "Waiting (new)").click();
    await heading(page, "One request at a time").waitFor();
    seen.set(await texts(page.locator("main h1 + p")), await texts(page.locator("main")));
  }
  const hide = seen.get("Hide this report? Two or more people confirmed it.") ?? "";
  check("waiting: a request to hide, with its report and reason", hide.includes(TEXTS.north) && hide.includes("Reason given: not true"), [...seen.keys()].join(" | "));
  const longer = seen.get("Block this account for 7 days?") ?? "";
  check("waiting: a request to block for longer", longer.includes("Reason given: the same text again and again"), longer);
  check("waiting: it doesn't say who asked or when", ![hide, longer].some((words) => /Ben|around/.test(words)));

  await open(page, "Hidden", "Hidden reports");
  const gone = await texts(card(page, TEXTS.door));
  check("hidden: who, when and why", /Hidden by Ben around (\d+ (am|pm)|noon|midnight): not true/.test(gone), gone);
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
  check("the account: its four ranges", account.includes("only for this visit") && account.includes("Live reports2 to 5") && account.includes("Disputedsome of them") && account.includes("Posted so farunder 5") && account.includes("Accountless than a day old"), account);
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
  check("what two hid, two restore", (await said(page, "Asked. A second moderator has to agree.")) && (await shown(card(page, TEXTS.north).getByText("You have asked to restore it."))) && (await card(page, TEXTS.north).getByRole("button").count()) === 0);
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

// --- What no answer may hold ----------------------------------------------
const KEYS = new Set(("ok code challenge wait setup name session lock_key last_login idle ends here new left open hide hide_ownerless ask_hide block lift delete yes no restore " +
  "first others handle kind place minutes text agents vehicles status photos taken_off needs_second disputed same_text asked more request what days reason report " +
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
      if (Object.keys(answer.account).sort().join() !== "age,block_needs_second,case,case_number,disputed,gone,live,others,posted") problems.add("an account with other members");
      for (const other of answer.account.others) if (Object.keys(other).sort().join() !== "kind,photos,text") problems.add("an account's report with a place or a time");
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
