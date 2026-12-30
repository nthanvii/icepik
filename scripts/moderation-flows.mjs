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
  flags: { only: "part:login, timing", tries: "n:how often each kind of login is timed (15)", "pg-bin": "folder:Postgres programs" },
  example: "node scripts/moderation-flows.mjs --only login",
});
const PARTS = ["login", "timing"];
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
    await { login: loginFlows, timing: loginTiming }[part]();
  }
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

try {
  await main();
} finally {
  await stop();
}
summary(["checks", "passed", "failed"], [checks, checks - failures.length, failures.length], failures);
process.exit(failures.length ? 1 : 0);
