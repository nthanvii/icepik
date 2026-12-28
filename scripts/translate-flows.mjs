// Checks "Translate with Google" under a sighting's description, in Chromium:
//
//   - nothing is sent before a press; then only the sighting's id and the
//     language, in the request body, without the reader's session;
//   - Google is sent the description from the database, the language and our
//     key in a header, and nothing else, after the characters were counted;
//   - each description is paid for once per language, however often one
//     reader looks and however many ask at once; a failed or an abandoned
//     request doesn't stop the next one;
//   - a vote doesn't wait for a slow translation;
//   - every failure keeps the original on screen and says what happened;
//   - other websites, languages that are switched off and sightings that are
//     off the map are refused, and the day's limit holds;
//   - Google's badge is beside every translation, fits, and opens in a new tab;
//   - the server's log says why Google failed, and nothing else; no key, text
//     or id reaches a log, an address or the browser's storage;
//   - with the switch off, or without the key or the address of a stand-in,
//     nothing happens, and only the live site can reach Google itself.
//
//   node scripts/translate-flows.mjs
//
// Like alerts-flows it owns what it needs: the stand-in database, a stand-in
// for Google, and `next dev`, started three times (switched on, without an
// address for Google, switched off). Every description here is made up. It
// never prints a request or an answer.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { guard, installInitScripts, passConsent } from "./lib/app-states.mjs";
import { cli, fail, next, record, summary } from "./lib/cli.mjs";

cli({
  name: "scripts/translate-flows.mjs",
  about: "checks the Translate with Google button and its server route, with stand-ins and next dev.",
  example: "node scripts/translate-flows.mjs",
});

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const en = require("../messages/en.json");
const app = "http://127.0.0.1:3240";
const database = "http://127.0.0.1:54331";
const secret = "test-secret-key";
const googleKey = randomUUID();
const LIMIT = 15000;
const resultText = "Test result <strong>plain text</strong> & more";
const registry = readFileSync(new URL("../lib/i18n/languages.ts", import.meta.url), "utf8");
const switchedOff = [...registry.matchAll(/^ {2}(\w+): \{.*enabled: false/gm)].map((m) => m[1]);

const failures = [];
let checks = 0;
let stage = "starting the stand-ins";
function check(name, passed) {
  checks++;
  if (!passed) failures.push(name);
}

// What must never be in a log, an address or the browser's storage.
const sensitive = [googleKey, resultText];
let leaked = false;
const scan = (text) => {
  if (sensitive.some((value) => text.includes(value))) leaked = true;
};

const children = new Set();
const translateLog = [];
function start(args, env) {
  const child = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  children.add(child);
  child.on("exit", () => children.delete(child));
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => {
      const text = chunk.toString();
      scan(text);
      translateLog.push(...(text.match(/Translate: .*/g) ?? []));
    });
  }
  return child;
}
async function stop(child) {
  if (!children.has(child)) return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}
async function until(test, ms = 30000, every = 100) {
  for (const end = Date.now() + ms; Date.now() < end; await delay(every)) if (await test()) return true;
  return false;
}
const answers = (address) => fetch(address, { signal: AbortSignal.timeout(20000) }).then((r) => r.ok, () => false);
async function ready(child, address) {
  if (!(await until(async () => !children.has(child) || (await answers(address)), 60000, 250)) || !children.has(child)) {
    throw new Error("startup");
  }
}

const post = (address, data, headers = {}) =>
  fetch(address, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(data) });
const asServer = { apikey: secret, Authorization: `Bearer ${secret}` };
const rpc = (name, input, headers = asServer) => post(`${database}/rest/v1/rpc/${name}`, input, headers);
// The stand-in database's own page: { used, kept: { "id|language": "asking" or "kept" } }.
const books = async (change) => (await (change ? post(`${database}/__mock/translation`, change) : fetch(`${database}/__mock/translation`))).json();
// How many requests for this path the stand-in database got.
const asked = async (path) =>
  (await (await fetch(`${database}/__mock/requests`)).json()).filter((request) => path.test(request.path)).length;

// Google's stand-in. It checks what arrives, and that it was counted before.
// `next answers` are used up in turn, then it is "ok"; `slow` is how long each
// answer takes. It keeps counts only, never a text.
const nextAnswers = [];
const descriptions = new Set();
let slow = 0;
let calls = 0;
let answered = 0;
let spent = 0;
let rightRequests = true;
let countedFirst = true;
const google = createServer(async (request, response) => {
  calls++;
  const how = nextAnswers.shift() ?? "ok";
  let body = "";
  request.setEncoding("utf8");
  for await (const part of request) body += part;
  const sent = JSON.parse(body);
  rightRequests &&= request.method === "POST" && request.url === "/language/translate/v2" &&
    request.headers["x-goog-api-key"] === googleKey &&
    Object.keys(sent).sort().join() === "format,q,target" && sent.format === "text" && sent.target === "en" &&
    descriptions.has(sent.q) &&
    !["cookie", "authorization", "x-forwarded-for", "referer", "origin"].some((name) => name in request.headers);
  spent += Array.from(sent.q).length;
  countedFirst &&= (await books()).used >= spent;
  await delay(slow);
  answered++;
  // A server that starts an answer but never finishes it must time out too.
  if (how === "timeout") return response.writeHead(200).flushHeaders();
  if (how === "error") return response.writeHead(503).end("an explanation that nobody should see");
  if (how === "bad") return response.end("{}");
  if (how === "moved") return response.writeHead(307, { Location: `${database}/elsewhere` }).end();
  const translation = { translatedText: resultText, detectedSourceLanguage: how === "same" ? sent.target : "fr" };
  response.end(JSON.stringify({ data: { translations: [translation] } }));
});

async function startApp({ on = true, address = true }) {
  const child = start(["node_modules/next/dist/bin/next", "dev", "-p", "3240", "-H", "127.0.0.1"], {
    NEXT_PUBLIC_SUPABASE_URL: database,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-anon-key",
    NEXT_PUBLIC_DEMO_SUPABASE_URL: "",
    NEXT_PUBLIC_DEMO_SUPABASE_PUBLISHABLE_KEY: "",
    SUPABASE_SECRET_KEY: secret,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
    NEXT_PUBLIC_FEATURES_FOR_CHECKS: on ? "descriptionTranslation" : "",
    NEXT_TELEMETRY_DISABLED: "1",
    GOOGLE_TRANSLATE_API_KEY: googleKey,
    GOOGLE_TRANSLATE_URL: address ? `http://127.0.0.1:${google.address().port}` : "",
    VERCEL_ENV: "",
  });
  await ready(child, `${app}/`);
  await ask("the first request, so that the route is ready");
  return child;
}

// The route, asked directly: the answer, or its status if it isn't JSON.
async function send(body, headers = {}, method = "POST") {
  const init = method === "POST" ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {};
  const response = await fetch(`${app}/api/translate`, { method, headers: { "Content-Type": "application/json", ...headers }, ...init });
  const text = await response.text();
  scan(JSON.stringify([...response.headers]));
  if (text.includes(googleKey)) keyInBrowser = true;
  return response.ok ? JSON.parse(text) : response.status;
}
const ask = (id, language = "en") => send({ id, language });
const done = (answer) => answer?.ok === true && answer.data === resultText;
const refused = (answer, code) => answer?.ok === false && answer.code === code;

let browser;
let pageError = false;
let external = false;
let keyInBrowser = false;
async function openCard(street = "Market Street", { sameReader, width = 390, location } = {}) {
  let context = sameReader;
  if (!context) {
    context = await browser.newContext({
      viewport: { width, height: 844 },
      colorScheme: "light",
      ...(location && { geolocation: location, permissions: ["geolocation"] }),
    });
    await installInitScripts(context);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", () => { pageError = true; });
  page.on("console", (message) => scan(message.text()));
  page.on("request", (request) => scan(request.url()));
  page.on("response", async (response) => {
    if (!["document", "script"].includes(response.request().resourceType())) return;
    if ((await response.text().catch(() => "")).includes(googleKey)) keyInBrowser = true;
  });
  await page.route("**/*", (route) => {
    if ([app, database].includes(new URL(route.request().url()).origin)) return route.continue();
    external = true;
    return route.abort();
  });
  await guard(page);
  await page.goto(`${app}/`, { waitUntil: "domcontentloaded" });
  if (!sameReader) await passConsent(page);
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
  await page.waitForFunction(() => !document.querySelector(".starter"));
  await page.click(".rail-reports");
  await page.locator(".report-list .report-row").filter({ hasText: street }).first().click();
  await page.waitForSelector(".detail-card");
  return page;
}
const button = (page) => page.locator(".translate-row button");
const translateButton = (page) => page.getByRole("button", { name: en["card.translate"], exact: true });
const originalButton = (page) => page.getByRole("button", { name: en["card.showOriginal"], exact: true });
const description = (page) => page.locator(".detail-description");
const badge = (page) => page.locator(".detail-body a img");
// How the button looks with the pointer somewhere else.
const look = async (page) => {
  await page.mouse.move(1, 1);
  return button(page).evaluate((e) => {
    const s = getComputedStyle(e);
    return [s.color, s.cursor, s.textDecorationLine].join();
  });
};
async function expectNotice(page, key, original) {
  const notice = page.getByRole("status").and(page.locator("#translation-notice")).filter({ hasText: en[key] });
  const said = await notice.waitFor({ timeout: 15000 }).then(() => true, () => false);
  check(`${key} is said, with the original and no badge`,
    said && (await description(page).textContent()) === original && (await badge(page).count()) === 0);
}

async function checkBadge(page, width, scheme, size, chosen = false) {
  stage = `checking the ${scheme} badge at ${width}`;
  await page.setViewportSize({ width, height: 844 });
  if (chosen) {
    // The theme chosen in Settings wins over the phone's, also in an open card.
    await page.evaluate((theme) => {
      localStorage.setItem("icepik.theme", theme);
      window.dispatchEvent(new StorageEvent("storage", { key: "icepik.theme", newValue: theme }));
    }, scheme);
  } else {
    await page.emulateMedia({ colorScheme: scheme });
  }
  const file = `/google-translate/${scheme === "dark" ? "white" : "color"}-${size}.png`;
  const loaded = await page.waitForFunction((name) => {
    const image = document.querySelector(".detail-body a img");
    return image?.complete && image.naturalWidth && image.currentSrc.endsWith(name);
  }, file, { timeout: 5000 }).then(() => true, () => false);
  await badge(page).scrollIntoViewIfNeeded();
  const fits = await badge(page).evaluate((image) => {
    const link = image.closest("a");
    const button = link.parentElement.querySelector("button");
    const card = image.closest(".detail-card");
    const [a, b, box, rect] = [link, button, card, image].map((e) => e.getBoundingClientRect());
    return link.getAttribute("href") === "http://translate.google.com" && link.target === "_blank" && link.rel === "noreferrer" &&
      rect.width === image.naturalWidth && rect.height === image.naturalHeight &&
      a.height >= 24 && b.height >= 24 && parseFloat(getComputedStyle(button).fontSize) >= 16 &&
      rect.top >= box.top && rect.bottom <= box.bottom && rect.left >= box.left && rect.right <= box.right &&
      rect.left >= b.right && rect.top < b.bottom && card.scrollWidth <= card.clientWidth;
  });
  const name = `${en[size === "short" ? "card.googleShort" : "card.googleRegular"]} ${en["rights.opensNewTab"]}`;
  check(`the ${size} badge for ${scheme}${chosen ? " chosen in Settings" : ""} fits beside the button at ${width}`,
    loaded && fits && (await page.getByRole("link", { name, exact: true }).count()) === 1);
}

// lib/translate.ts alone: which address and key a deployment would use.
async function setup(env) {
  const child = spawn(process.execPath, [
    "--conditions=react-server", "--experimental-strip-types", "--no-warnings", "--input-type=module",
    "-e", 'const { googleSetup } = await import("./lib/translate.ts"); console.log(JSON.stringify(googleSetup()));',
  ], { env: { PATH: process.env.PATH, ...env }, stdio: ["ignore", "pipe", "ignore"] });
  let text = "";
  child.stdout.on("data", (chunk) => { text += chunk; });
  await once(child, "close");
  return JSON.parse(text);
}

async function switchedOnChecks() {
  const rows = await (await fetch(`${database}/rest/v1/sightings`)).json();
  const [first, blank, direct, second, failing, last] = rows;
  // Another sighting, posted by a new account: they have an hourly limit.
  let user;
  const newSighting = async (text) => {
    const session = await (await post(`${database}/auth/v1/signup`, {})).json();
    user = { Authorization: `Bearer ${session.access_token}`, apikey: "test-anon-key" };
    const place = { lat: 40.05, lng: -75.05, category: "patrol", location_label: "Somewhere else" };
    return (await post(`${database}/rest/v1/sightings`, { ...place, description: text }, user)).json();
  };
  const crowd = await newSighting("Six readers want this one");
  const abandoned = await newSighting("The server stopped halfway here");
  const stuck = await newSighting("Someone else is asking about this");
  const expired = await newSighting("Posted, then off the map");
  const pair = [await newSighting("The first of two"), await newSighting("The other of two")];
  for (const row of [...rows, crowd, abandoned, stuck, expired, ...pair]) {
    sensitive.push(row.id);
    if (!row.description) continue;
    sensitive.push(row.description);
    descriptions.add(row.description);
  }

  stage = "translating while voting";
  const page = await openCard("Market Street", { location: { latitude: first.lat, longitude: first.lng } });
  const requests = [];
  page.context().on("request", (request) => { if (request.url().includes("/api/translate")) requests.push(request); });
  check("one button, the original, and nothing sent before a press", (await translateButton(page).count()) === 1 &&
    (await description(page).textContent()) === first.description && requests.length === 0 && calls === 0);
  const alive = await look(page);
  await page.locator(".vote-up").waitFor();
  slow = 5000;
  await button(page).click();
  await page.locator(".vote-up").click();
  const voted = await until(async () => (await asked(/\/vote_on_sighting$/)) > 0, 4000);
  check("a vote doesn't wait for a slow translation", voted && answered === 0);
  await button(page).click({ force: true });
  check("while it works the button says so and does nothing", (await button(page).textContent()) === en["card.translating"] &&
    (await button(page).getAttribute("aria-disabled")) === "true" && (await look(page)) !== alive && requests.length === 1);
  await originalButton(page).waitFor();
  slow = 0;
  check("the translation is marked with its language and shown as plain text", (await description(page).getAttribute("lang")) === "en" &&
    (await description(page).textContent()) === resultText && (await description(page).locator("*").count()) === 0);

  for (const theme of ["light", "dark"]) {
    await checkBadge(page, 320, theme, "short");
    await checkBadge(page, 390, theme, "regular");
  }
  await checkBadge(page, 390, "light", "regular", true);

  stage = "looking again";
  await originalButton(page).click();
  check("Show original brings the original back", (await description(page).textContent()) === first.description &&
    (await description(page).getAttribute("lang")) === null && (await badge(page).count()) === 0);
  await translateButton(page).click();
  check("looking again asks nobody", (await description(page).textContent()) === resultText && requests.length === 1 && calls === 1);

  // The vote gave this reader an account. A second tab has its session too.
  const tab = await openCard("Fairmount Avenue", { sameReader: page.context() });
  await translateButton(tab).click();
  await originalButton(tab).waitFor();
  const sent = requests.at(-1);
  const session = (await page.context().cookies(app)).some(({ name }) => name.startsWith("sb-"));
  check("a press sends the id and the language in the body, and not the reader's session", requests.length === 2 && session &&
    sent.method() === "POST" && sent.url() === `${app}/api/translate` &&
    sent.postData() === JSON.stringify({ id: second.id, language: "en" }) && !("cookie" in (await sent.allHeaders())));
  scan(JSON.stringify(await page.context().storageState({ indexedDB: true })));
  scan(await page.evaluate(() => JSON.stringify(sessionStorage)));
  await page.context().close();

  stage = "another reader";
  const badges = [];
  const other = await openCard("Market Street", { width: 320 });
  other.on("request", (request) => { if (request.url().includes("/google-translate/")) badges.push(request.url()); });
  await translateButton(other).click();
  await originalButton(other).waitFor();
  await badge(other).evaluate((image) => image.decode());
  check("the next reader gets the same translation, already paid for", (await description(other).textContent()) === resultText &&
    calls === 2 && (await books()).used === spent);
  check("only the badge that fits is loaded", badges.length === 1 && badges[0].endsWith("/color-short.png"));
  await other.context().close();

  stage = "failing in every way";
  const unlucky = await openCard("Washington Avenue");
  // The description disappeared after the reader opened the card.
  await unlucky.route(`${app}/api/translate`, (route) =>
    route.continue({ postData: JSON.stringify({ id: blank.id, language: "en" }) }), { times: 1 });
  await translateButton(unlucky).click();
  await expectNotice(unlucky, "error.translationGone", failing.description);
  await unlucky.context().setOffline(true);
  await translateButton(unlucky).click();
  await expectNotice(unlucky, "error.offline", failing.description);
  await unlucky.context().setOffline(false);
  for (const how of ["error", "bad", "moved"]) {
    nextAnswers.push(how);
    await translateButton(unlucky).click();
    await expectNotice(unlucky, "error.translationFailed", failing.description);
    check(`"${how}" is not kept, so the next press asks again`, !(`${failing.id}|en` in (await books()).kept));
  }
  check("Google can't send the key on to another address", (await asked(/elsewhere/)) === 0);
  // At the same time: a server that stopped halfway left its request behind.
  await rpc("start_translation", { p_sighting_id: stuck.id, p_language: "en", p_limit: LIMIT });
  spent += Array.from(stuck.description).length;
  nextAnswers.push("timeout");
  const began = Date.now();
  await Promise.all([
    ask(stuck.id).then((answer) => check("a reader waits nine seconds for another's request, then gives up",
      refused(answer, "translationTimeout") && Date.now() - began >= 8900 && Date.now() - began < 13000)),
    (async () => {
      await translateButton(unlucky).click();
      await expectNotice(unlucky, "error.translationTimeout", failing.description);
      check("Google gets eight seconds", Date.now() - began >= 7900 && Date.now() - began < 12000);
    })(),
  ]);
  nextAnswers.push("same");
  await translateButton(unlucky).click();
  await expectNotice(unlucky, "card.alreadyInLanguage", failing.description);
  const before = calls;
  await button(unlucky).click({ force: true });
  const again = await ask(failing.id);
  check("a description already in the language is kept too, and its button looks and is inactive",
    again.ok && again.data === null && calls === before && (await look(unlucky)) !== alive &&
    (await button(unlucky).getAttribute("aria-disabled")) === "true");
  await unlucky.context().close();
  const empty = await openCard("Spring Garden Street");
  check("a card without a description has no button", (await button(empty).count()) === 0);
  await empty.context().close();

  stage = "asking at the same time";
  slow = 700;
  let from = calls;
  let used = (await books()).used;
  const all = await Promise.all(Array.from({ length: 6 }, () => ask(crowd.id)));
  check("six readers at once: one request to Google, counted once", all.every(done) && calls === from + 1 &&
    (await books()).used === used + Array.from(crowd.description).length);
  from = calls;
  const ticket = (await (await rpc("start_translation", { p_sighting_id: abandoned.id, p_language: "en", p_limit: LIMIT })).json()).ticket;
  spent += Array.from(abandoned.description).length;
  const waiting = ask(abandoned.id);
  await delay(600);
  await books({ asked: 15000 });
  check("after 15 seconds someone else may ask instead", done(await waiting) && calls === from + 1);
  await rpc("finish_translation", { p_sighting_id: abandoned.id, p_language: "en", p_ticket: ticket, p_answered: true, p_translated: "late" });
  await rpc("finish_translation", { p_sighting_id: abandoned.id, p_language: "en", p_ticket: ticket, p_answered: false, p_translated: null });
  check("an answer that comes too late changes nothing", done(await ask(abandoned.id)) && calls === from + 1);

  stage = "asking the route directly";
  check("a posted description is translated", done(await ask(expired.id)));
  await post(`${database}/__mock/expire`, { id: expired.id });
  from = calls;
  used = (await books()).used;
  const good = { id: direct.id, language: "en" };
  check("other websites and typed addresses are refused", (await Promise.all(["cross-site", "same-site", "none"].map((site) =>
    send(good, { "Sec-Fetch-Site": site })))).every((status) => status === 403));
  check("only POST is answered", (await send(null, {}, "GET")) === 405);
  for (const [reason, id] of [
    ["one without a description", blank.id], ["an unknown one", randomUUID()], ["one off the map, though its translation is kept", expired.id],
    ["text instead of an id", "a text"], ["an object instead of an id", { description: "another text" }], ["no id", undefined],
  ]) check(`refused: ${reason}`, refused(await ask(id), "translationGone"));
  for (const language of ["xx", "EN", "constructor", "", 5, null, ["en"], ...switchedOff]) {
    check(`refused: the language ${JSON.stringify(language)}`, refused(await send({ ...good, language }), "translationLanguage"));
  }
  for (const body of ["", "null", "[]", "5", "not json"]) {
    check(`refused: the body ${JSON.stringify(body)}`, refused(await send(body), "translationLanguage"));
  }
  check("refusals cost nothing", calls === from && (await books()).used === used);
  check("words sent along are ignored", done(await send({ ...good, text: "other words", q: "other words" })) && calls === from + 1);
  for (const headers of [{ apikey: "test-anon-key" }, user]) {
    for (const name of ["start_translation", "finish_translation"]) {
      const answer = await rpc(name, { p_sighting_id: good.id, p_language: "en", p_limit: LIMIT }, headers);
      check(`a browser can't call ${name}`, (await answer.json()).code === "42501");
    }
  }
  await post(`${database}/__mock/purge`, {});
  const { kept } = await books();
  check("the cleanup forgets translations of what is off the map, and only those",
    !(`${expired.id}|en` in kept) && kept[`${first.id}|en`] === "kept");

  stage = "using up the day's limit";
  const size = Array.from(pair[0].description).length;
  await books({ used: LIMIT - size });
  spent = LIMIT - size;
  from = calls;
  const race = await Promise.all(pair.map(({ id }) => ask(id)));
  check("only one of two at once fits, up to exactly the limit", race.filter(done).length === 1 && calls === from + 1 &&
    race.filter((answer) => refused(answer, "translationLimit")).length === 1 && (await books()).used === LIMIT);
  check("at the limit, translations that are kept still work", done(await ask(first.id)));
  await books({ used: 0 });
  spent = 0;
  check("the next day the other one works", (await Promise.all(pair.map(({ id }) => ask(id)))).every(done) && calls === from + 2);
  await books({ used: LIMIT });
  spent = LIMIT;
  const late = await openCard("Chestnut Street");
  await translateButton(late).click();
  await expectNotice(late, "error.translationLimit", last.description);
  await late.context().close();
}

async function run() {
  if ((await answers(app)) || (await answers(`${database}/__mock/translation`))) throw new Error("startup");
  google.listen(0, "127.0.0.1");
  await once(google, "listening");
  const standIn = `http://127.0.0.1:${google.address().port}`;
  const mock = start(["scripts/mock-supabase.mjs"], {
    MOCK_PORT: new URL(database).port, MOCK_DEMO: "0", MOCK_TRANSLATION: "1", MOCK_SECRET_KEY: secret, MOCK_COUNT: "8",
  });
  await ready(mock, `${database}/__mock/translation`);

  stage = "reading the set-up";
  const [live, noKey, preview, laptop, checked] = await Promise.all([
    setup({ VERCEL_ENV: "production", GOOGLE_TRANSLATE_API_KEY: googleKey, GOOGLE_TRANSLATE_URL: standIn }),
    setup({ VERCEL_ENV: "production", GOOGLE_TRANSLATE_API_KEY: " " }),
    setup({ VERCEL_ENV: "preview", GOOGLE_TRANSLATE_API_KEY: googleKey }),
    setup({ GOOGLE_TRANSLATE_API_KEY: googleKey }),
    setup({ GOOGLE_TRANSLATE_API_KEY: googleKey, GOOGLE_TRANSLATE_URL: standIn }),
  ]);
  check("the live site always asks Google itself", live?.address === "https://translation.googleapis.com" && live.key === googleKey);
  check("without a key it asks nobody", noKey === null);
  check("a preview or a laptop with the key never reaches Google by itself", preview === null && laptop === null && checked?.address === standIn);

  stage = "starting next dev and Chromium";
  browser = await chromium.launch();
  let server = await startApp({});
  await switchedOnChecks();
  await stop(server);
  check("Google got the right requests, with the key in a header and nothing about the reader", rightRequests);
  check("every request was counted before Google was asked", countedFirst);

  const [row] = await (await fetch(`${database}/rest/v1/sightings`)).json();
  await books({ used: 0 });
  await post(`${database}/__mock/requests`, {});
  const total = calls;
  stage = "checking a missing set-up";
  server = await startApp({ address: false });
  const missing = await openCard();
  await translateButton(missing).click();
  await expectNotice(missing, "error.translationNotConfigured", row.description);
  await missing.context().close();
  await stop(server);

  stage = "checking the switch";
  await startApp({ on: false });
  const off = await openCard();
  check("switched off, the card has the description and no button", (await description(off).textContent()) === row.description &&
    (await button(off).count()) === 0);
  check("switched off, the route refuses", refused(await ask(row.id), "translationOff"));
  check("without a set-up or switched off, nobody is asked", calls === total && (await asked(/\/(start|finish)_translation$/)) === 0);

  const known = ["Google answered 503", "Google took too long", "no usable answer from Google"].map((text) => `Translate: ${text}`);
  check("the server's log says why Google failed, and nothing else", known.every((line) => translateLog.includes(line)) &&
    translateLog.every((line) => known.includes(line)));
  check("the reader's browser reached no outside service and had no error", !external && !pageError);
  check("the key stays out of pages, scripts and answers", !keyInBrowser);
  check("no key, text or id in logs, addresses or the browser's storage", !leaked);
}

let stopped = false;
try {
  await run();
} catch {
  stopped = true;
} finally {
  await browser?.close();
  await Promise.all([...children].map(stop));
  google.closeAllConnections();
  google.close();
}
if (stopped) {
  for (const name of failures) console.log(`  ${name}`);
  fail("stopped", stage, "Check the stand-ins, next dev and Chromium, then rerun", checks ? 1 : 2);
}
record("ran", ["widths", "themes"], ["320 390", "light dark"]);
summary(["checks", "passed", "failed"], [checks, checks - failures.length, failures.length], failures);
next([failures.length ? "node scripts/translate-flows.mjs" : "npm run i18n:check"]);
process.exitCode = failures.length ? 1 : 0;
