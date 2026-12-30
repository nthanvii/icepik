// Checks "Translate with Google" under a sighting's description, in Chromium:
//
//   - nothing is sent before a press; then only the sighting's id and the
//     language, in the request body, without the reader's session;
//   - Google is sent the description from the database, the language and our
//     key in a header, and nothing else, after the characters were counted;
//   - a reader in every other language that is switched on gets that language,
//     and the button in it;
//   - each description is paid for once per language, however often one
//     reader looks and however many ask at once; a failed or an abandoned
//     request doesn't stop the next one;
//   - a vote doesn't wait for a slow translation;
//   - every failure keeps the original on screen and says what happened,
//     where it can be seen on a small phone; also when the database fails or
//     says nothing;
//   - a description that was changed by hand shows no old translation;
//   - other websites, languages that are switched off and sightings that are
//     off the map are refused, and the day's limit holds;
//   - Google's badge is beside every translation, fits, is in view, and opens
//     in a new tab; large text wraps;
//   - the server's "Translate:" lines say why something failed, and nothing
//     else; no key, text, id or browser's name reaches a log, an address or
//     the browser's storage;
//   - without the key or the address of a stand-in, the button is grey from
//     the start and says why, in every language, and a press sends nothing;
//   - with the switch off there is no button, and only the live site can reach
//     Google itself.
//
//   node scripts/translate-flows.mjs
//
// Like alerts-flows it owns what it needs: the stand-in database, a stand-in
// for Google, and `next dev`, started three times (switched on, without an
// address for Google, switched off), whatever lib/features.ts ships. Every
// description here is made up. It never prints a request or an answer.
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
const explanation = "an explanation that nobody should see";
const registry = readFileSync(new URL("../lib/i18n/languages.ts", import.meta.url), "utf8");
const languages = (enabled) => [...registry.matchAll(/^ {2}(\w+): \{.*enabled: (\w+)/gm)].filter((m) => m[2] === String(enabled)).map((m) => m[1]);
const [switchedOn, switchedOff] = [languages(true), languages(false)];

const failures = [];
let checks = 0;
let stage = "starting the stand-ins";
function check(name, passed) {
  checks++;
  if (!passed) failures.push(name);
}

// What must never be in a log, an address or the browser's storage.
const sensitive = [googleKey, resultText, explanation, "Mozilla/"];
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
let target = "";
let rightRequests = true;
let countedFirst = true;
const google = createServer(async (request, response) => {
  calls++;
  const how = nextAnswers.shift() ?? "ok";
  let body = "";
  request.setEncoding("utf8");
  for await (const part of request) body += part;
  const sent = JSON.parse(body);
  target = sent.target;
  rightRequests &&= request.method === "POST" && request.url === "/language/translate/v2" &&
    request.headers["x-goog-api-key"] === googleKey &&
    Object.keys(sent).sort().join() === "format,q,target" && sent.format === "text" && switchedOn.includes(target) &&
    descriptions.has(sent.q) &&
    !["cookie", "authorization", "x-forwarded-for", "referer", "origin"].some((name) => name in request.headers);
  spent += Array.from(sent.q).length;
  countedFirst &&= (await books()).used >= spent;
  await delay(slow);
  answered++;
  // A server that starts an answer but never finishes it must time out too.
  if (how === "timeout") return response.writeHead(200).flushHeaders();
  if (how === "error") return response.writeHead(503).end(explanation);
  if (how === "bad") return response.end("{}");
  if (how === "moved") return response.writeHead(307, { Location: `${database}/elsewhere` }).end();
  const translatedText = { empty: " ", tooLong: "x".repeat(4001), wordy: `${resultText}. `.repeat(12) }[how] ?? resultText;
  const translation = { translatedText, detectedSourceLanguage: how === "same" ? sent.target : "fr" };
  response.end(JSON.stringify({ data: { translations: [translation] } }));
});

async function startApp({ on = true, address = true }) {
  const child = start(["node_modules/next/dist/bin/next", "dev", "-p", "3240", "-H", "127.0.0.1"], {
    NEXT_PUBLIC_SUPABASE_URL: database,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-anon-key",
    SUPABASE_SECRET_KEY: secret,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
    NEXT_PUBLIC_FEATURES_FOR_CHECKS: `${on ? "" : "-"}descriptionTranslation`,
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
async function openCard(street = "Market Street", { sameReader, width = 390, height = 844, sharpness = 1, location, language = "en" } = {}) {
  let context = sameReader;
  if (!context) {
    context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: sharpness,
      colorScheme: "light",
      locale: language,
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
// The names of everything the browser keeps for this site.
const stored = async (page) => JSON.stringify([
  (await page.context().cookies()).map(({ name }) => name).sort(),
  await page.evaluate(() => [localStorage, sessionStorage].map((storage) => Object.keys(storage).sort())),
]);
async function expectNotice(page, key, original) {
  const notice = page.getByRole("status").and(page.locator("#translation-notice")).filter({ hasText: en[key] });
  const said = await notice.waitFor({ timeout: 15000 }).then(() => true, () => false);
  check(`${key} is said in view, with the original and no badge`, said && (await inView(notice)) &&
    (await description(page).textContent()) === original && (await badge(page).count()) === 0);
}
// Whether all of it shows in the card's middle part, above the fade (1rem)
// where there is more to scroll to. Scrolling rounds to whole pixels.
const inView = (locator) => locator.evaluate((element) => {
  const body = element.closest(".detail-body");
  const [a, box] = [element, body].map((e) => e.getBoundingClientRect());
  const more = body.scrollHeight - body.clientHeight - body.scrollTop > 1;
  return a.height > 0 && a.top >= box.top - 1 && a.bottom <= box.bottom - (more ? 16 : 0) + 1;
});

// How far the card has scrolled, and the free room between the message's place
// and the fade.
const scroll = (page) => page.evaluate(() => {
  const body = document.querySelector(".detail-body");
  const end = document.getElementById("translation-notice").getBoundingClientRect().bottom;
  return { top: body.scrollTop, spare: body.getBoundingClientRect().bottom - 16 - end };
});

const wraps = (page) => page.evaluate(() => {
  const body = document.querySelector(".detail-body");
  const row = body.querySelector(".translate-row");
  return body.scrollWidth <= body.clientWidth && row.scrollWidth <= row.clientWidth;
});

// The contrast of the button and of the text under it with the card, in light
// and in dark mode (this one is the page's).
function readable() {
  const context = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  const light = (color) => {
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const root = document.documentElement;
  const before = root.dataset.theme;
  const ratios = ["light", "dark"].flatMap((theme) => {
    root.dataset.theme = theme;
    let ground = document.querySelector("#translation-notice");
    while (/, 0\)$|transparent/.test(getComputedStyle(ground).backgroundColor)) ground = ground.parentElement;
    const behind = light(getComputedStyle(ground).backgroundColor);
    return [".translate-row button", "#translation-notice"].map((selector) => {
      const text = light(getComputedStyle(document.querySelector(selector)).color);
      return (Math.max(text, behind) + 0.05) / (Math.min(text, behind) + 0.05);
    });
  });
  if (before === undefined) delete root.dataset.theme;
  else root.dataset.theme = before;
  return ratios;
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
      rect.left >= b.right && rect.top < b.bottom &&
      [card, card.querySelector(".detail-body")].every((e) => e.scrollWidth <= e.clientWidth);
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
  const newSighting = async (text, street = "Somewhere else") => {
    const session = await (await post(`${database}/auth/v1/signup`, {})).json();
    user = { Authorization: `Bearer ${session.access_token}`, apikey: "test-anon-key" };
    const place = { lat: 40.05, lng: -75.05, category: "patrol", location_label: street };
    return (await post(`${database}/rest/v1/sightings`, { ...place, description: text }, user)).json();
  };
  const crowd = await newSighting("Six readers want this one");
  const abandoned = await newSighting("The server stopped halfway here");
  const stuck = await newSighting("Someone else is asking about this");
  const expired = await newSighting("Posted, then off the map");
  const pair = [await newSighting("The first of two"), await newSighting("The other of two")];
  const [unanswered, unsaved, refusing] = [
    await newSighting("The database says nothing about this"), await newSighting("The database can't save this one"),
    await newSighting("The database refuses this one"),
  ];
  const long = await newSighting("Two white vans outside the bakery and four people in vests near the corner. ".repeat(3).trim(), "Lehigh Avenue");
  const changed = "Shorter, without the name";
  sensitive.push(changed);
  descriptions.add(changed);
  for (const row of [...rows, crowd, abandoned, stuck, expired, ...pair, unanswered, unsaved, refusing, long]) {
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

  stage = "making the text twice as large";
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const large = [await wraps(page)];
  await originalButton(page).click();
  large.push(await wraps(page));
  check("text at 200 percent: the button wraps, and nothing scrolls sideways", large.every(Boolean));
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await translateButton(page).click();

  stage = "looking again";
  await originalButton(page).click();
  check("Show original brings the original back", (await description(page).textContent()) === first.description &&
    (await description(page).getAttribute("lang")) === null && (await badge(page).count()) === 0);
  await translateButton(page).click();
  check("looking again asks nobody", (await description(page).textContent()) === resultText && requests.length === 1 && calls === 1);

  // The vote gave this reader an account. A second tab has its session too.
  const tab = await openCard("Fairmount Avenue", { sameReader: page.context() });
  const before = await stored(tab);
  await translateButton(tab).click();
  await originalButton(tab).waitFor();
  check("a press adds nothing to what the browser keeps", (await stored(tab)) === before);
  const sent = requests.at(-1);
  const session = (await page.context().cookies(app)).some(({ name }) => name.startsWith("sb-"));
  check("a press sends the id and the language in the body, and not the reader's session", requests.length === 2 && session &&
    sent.method() === "POST" && sent.url() === `${app}/api/translate` &&
    sent.postData() === JSON.stringify({ id: second.id, language: "en" }) && !("cookie" in (await sent.allHeaders())));
  scan(JSON.stringify(await page.context().storageState({ indexedDB: true })));
  scan(await page.evaluate(() => JSON.stringify(sessionStorage)));
  // Someone took a name out of the description while its card is open.
  await books({ describe: { [second.id]: changed } });
  await tab.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await description(tab).filter({ hasText: changed }).waitFor().catch(() => {});
  check("a changed description shows no old translation", (await description(tab).textContent()) === changed &&
    (await translateButton(tab).count()) === 1 && (await badge(tab).count()) === 0);
  await page.context().close();

  stage = "another reader";
  const badges = [];
  const loadsBadge = (request) => { if (request.url().includes("/google-translate/")) badges.push(request.url().split("/").pop()); };
  const other = await openCard("Market Street", { width: 320, height: 740 });
  other.on("request", loadsBadge);
  await translateButton(other).scrollIntoViewIfNeeded();
  const resting = await scroll(other);
  await translateButton(other).click();
  await originalButton(other).waitFor();
  await badge(other).evaluate((image) => image.decode());
  check("the next reader gets the same translation, already paid for", (await description(other).textContent()) === resultText &&
    calls === 2 && (await books()).used === spent);
  check("only the badge that fits is loaded", badges.join() === "color-short.png");
  check("on a small phone the badge is in view after a press", await inView(badge(other)));
  const moved = await scroll(other);
  check("...and the card scrolled no further than that", moved.top === resting.top || moved.spare <= 1);
  await other.context().close();
  const sharp = await openCard("Girard Avenue", { height: 664, sharpness: 3 });
  sharp.on("request", loadsBadge);
  nextAnswers.push("wordy");
  await translateButton(sharp).click();
  await originalButton(sharp).waitFor();
  check("a long translation starts in view", await description(sharp).evaluate((text) =>
    text.getBoundingClientRect().top >= text.closest(".detail-body").getBoundingClientRect().top));
  check("a sharp screen gets its own badge", await badge(sharp).evaluate((image) =>
    image.decode().then(() => image.naturalWidth === 176, () => false)) && badges.join() === "color-short.png,color-regular@3x.png");
  await sharp.context().close();
  // Whoever has scrolled past its first line, down to the button.
  const far = await openCard(long.location_label, { height: 664 });
  nextAnswers.push("wordy");
  await translateButton(far).click();
  await originalButton(far).waitFor();
  await badge(far).evaluate((image) => image.decode());
  check("a press at the end of a long description leaves the button and the badge in view",
    (await inView(button(far))) && (await inView(badge(far))));
  await far.context().close();

  for (const language of switchedOn.filter((code) => code !== "en")) {
    stage = `reading in ${language}`;
    // A text that isn't translated yet shows in English.
    const texts = { ...en, ...require(`../messages/${language}.json`) };
    const from = calls;
    const reader = await openCard("Market Street", { width: 320, height: 740, language });
    const before = await button(reader).textContent();
    const press = reader.waitForRequest(`${app}/api/translate`).catch(() => null);
    await button(reader).click();
    const asksFor = (await press)?.postDataJSON().language;
    await badge(reader).waitFor();
    check(`${language}: the reader's language goes to our server and to Google, and marks the translation`,
      (await reader.locator("html").getAttribute("lang")) === language && asksFor === language && target === language &&
      (await description(reader).getAttribute("lang")) === language && (await description(reader).textContent()) === resultText);
    check(`${language}: the button speaks the language, and it and the badge fit and are in view`,
      before === texts["card.translate"] && (await button(reader).textContent()) === texts["card.showOriginal"] &&
      (await wraps(reader)) && (await inView(button(reader))) && (await inView(badge(reader))));
    check(`${language}: paid for once, beside the English one`, done(await ask(first.id, language)) && done(await ask(first.id)) && calls === from + 1);
    // English is picked in Settings, in another tab, with the translation open.
    await reader.evaluate(() => {
      localStorage.setItem("icepik.language", "en");
      window.dispatchEvent(new StorageEvent("storage", { key: "icepik.language", newValue: "en" }));
    });
    const back = await translateButton(reader).waitFor().then(() => description(reader).textContent(), () => null);
    const second = reader.waitForRequest(`${app}/api/translate`).catch(() => null);
    await button(reader).click();
    check(`${language}: another language starts the card fresh, and the next press asks for that one`,
      back === first.description && (await second)?.postDataJSON().language === "en");
    await reader.context().close();
  }

  stage = "failing in every way";
  const unlucky = await openCard("Washington Avenue", { height: 664 });
  // The description disappeared after the reader opened the card.
  await unlucky.route(`${app}/api/translate`, (route) =>
    route.continue({ postData: JSON.stringify({ id: blank.id, language: "en" }) }), { times: 1 });
  await translateButton(unlucky).click();
  await expectNotice(unlucky, "error.translationGone", failing.description);
  check("the button keeps the keyboard's focus", await button(unlucky).evaluate((e) => e === document.activeElement));
  await unlucky.context().setOffline(true);
  await translateButton(unlucky).click();
  await expectNotice(unlucky, "error.offline", failing.description);
  await unlucky.context().setOffline(false);
  for (const how of ["error", "bad", "empty", "tooLong", "moved"]) {
    nextAnswers.push(how);
    await translateButton(unlucky).click();
    await expectNotice(unlucky, "error.translationFailed", failing.description);
    check(`"${how}" is not kept, so the next press asks again`, !(`${failing.id}|en` in (await books()).kept));
  }
  check("Google can't send the key on to another address", (await asked(/elsewhere/)) === 0);
  // At the same time: a server that stopped halfway left its request behind,
  // and the database fails for three other sightings.
  await books({ trouble: { [unanswered.id]: "start_translation", [unsaved.id]: "finish_translation", [refusing.id]: "error" } });
  check("a database that refuses is said to have failed", refused(await ask(refusing.id), "translationFailed"));
  await rpc("start_translation", { p_sighting_id: stuck.id, p_language: "en", p_limit: LIMIT });
  spent += Array.from(stuck.description).length;
  const callsBefore = calls;
  const began = Date.now();
  const saving = ask(unsaved.id).then((answer) => check("a reader gets the translation although the database can't save it",
    done(answer) && Date.now() - began < 7000));
  await until(async () => calls > callsBefore, 5000);
  nextAnswers.push("timeout");
  await Promise.all([
    saving,
    ask(unanswered.id).then((answer) => check("a database that doesn't answer is given up on",
      refused(answer, "translationFailed") && Date.now() - began < 7000)),
    ask(stuck.id).then((answer) => check("a reader waits nine seconds for another's request, then gives up",
      refused(answer, "translationTimeout") && Date.now() - began >= 8900 && Date.now() - began < 13000)),
    (async () => {
      await translateButton(unlucky).click();
      await expectNotice(unlucky, "error.translationTimeout", failing.description);
      check("Google gets eight seconds", Date.now() - began >= 7900 && Date.now() - began < 12000);
    })(),
  ]);
  nextAnswers.push("same");
  const since = Date.now();
  await translateButton(unlucky).click();
  await expectNotice(unlucky, "card.alreadyInLanguage", failing.description);
  check("a request that took too long doesn't hold up the next one", Date.now() - since < 4000);
  const soFar = calls;
  await button(unlucky).click({ force: true });
  const again = await ask(failing.id);
  check("a description already in the language is kept too, and its button looks and is inactive",
    again.ok && again.data === null && calls === soFar && (await look(unlucky)) !== alive &&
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
  // The page was opened before the server lost its key.
  const turnedOff = await openCard("Chestnut Street");
  await turnedOff.route(`${app}/api/translate`, (route) => route.fulfill({ json: { ok: false, code: "translationNotConfigured" } }));
  await translateButton(turnedOff).click();
  await expectNotice(turnedOff, "error.translationNotConfigured", last.description);
  check("a server that can't translate any more turns the button grey", (await button(turnedOff).getAttribute("aria-disabled")) === "true");
  await turnedOff.context().close();
  // The longest message, now taller than the card's middle part. The browser
  // scrolls by whole pixels, so how near its top comes depends on the size.
  for (const [width, height] of [[390, 844], [390, 664], [320, 568]]) {
    const enlarged = await openCard("Chestnut Street", { width, height });
    await enlarged.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await enlarged.waitForTimeout(600); // the card takes its new size
    const button = translateButton(enlarged);
    const notice = enlarged.locator("#translation-notice").filter({ hasText: en["error.translationLimit"] });
    const inView = [];
    // By keyboard, which doesn't scroll between the presses.
    await button.focus();
    for (let press = 0; press < 2; press++) {
      const answer = enlarged.waitForResponse((response) => response.url().endsWith("/api/translate")).catch(() => null);
      await enlarged.keyboard.press("Enter");
      const pressed = (await answer) !== null;
      await enlarged.waitForTimeout(300);
      await notice.waitFor();
      inView.push(pressed && await notice.evaluate((e) => {
        const [message, box] = [e, e.closest(".detail-body")].map((element) => element.getBoundingClientRect());
        return message.height > box.height && message.top >= box.top - 1 && message.top < box.bottom - 48;
      }));
    }
    check(`${width}x${height}, text at 200 percent: a message starts in view, after a second press too`, inView.join() === "true,true");
    await enlarged.context().close();
  }
}

async function run() {
  if ((await answers(app)) || (await answers(`${database}/__mock/translation`))) throw new Error("startup");
  google.listen(0, "127.0.0.1");
  await once(google, "listening");
  const standIn = `http://127.0.0.1:${google.address().port}`;
  const mock = start(["scripts/mock-supabase.mjs"], {
    MOCK_PORT: new URL(database).port, MOCK_TRANSLATION: "1", MOCK_SECRET_KEY: secret, MOCK_COUNT: "8",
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
  for (const [language, width] of languages(true).flatMap((code) => [[code, 390], [code, 320]])) {
    const missing = await openCard("Market Street", { width, language });
    const texts = require(`../messages/${language}.json`);
    const sent = [];
    missing.on("request", (request) => { if (request.url().includes("/api/translate")) sent.push(request); });
    const notice = missing.locator("#translation-notice");
    const where = `without a key, ${language} at ${width}`;
    check(`${where}: the button is grey from the start, and the text under it says why`,
      (await button(missing).textContent()) === texts["card.translate"] && (await button(missing).getAttribute("aria-disabled")) === "true" &&
      (await button(missing).getAttribute("aria-describedby")) === "translation-notice" &&
      (await notice.textContent()) === texts["error.translationNotConfigured"] && /default, *none/.test((await look(missing)).slice(-13)));
    const read = await missing.evaluate(readable);
    check(`${where}: both can be read`, read.every((ratio) => ratio >= 4.5), read.map((ratio) => ratio.toFixed(2)).join(" "));
    check(`${where}: it fits, and the card starts at its top`, (await wraps(missing)) && (await scroll(missing)).top === 0);
    // By mouse, although it is grey, and by keyboard, which still reaches it.
    await button(missing).click({ force: true });
    await button(missing).focus();
    await missing.keyboard.press("Enter");
    await missing.waitForTimeout(700);
    check(`${where}: a press sends nothing and changes nothing`, !sent.length && (await description(missing).textContent()) === row.description &&
      (await button(missing).evaluate((e) => e === document.activeElement)) && (await notice.textContent()) === texts["error.translationNotConfigured"]);
    await missing.context().close();
  }
  check("without a key, the route refuses", refused(await ask(row.id), "translationNotConfigured"));
  await stop(server);

  stage = "checking the switch";
  await startApp({ on: false });
  const off = await openCard();
  check("switched off, the card has the description and no button", (await description(off).textContent()) === row.description &&
    (await button(off).count()) === 0);
  check("switched off, the route refuses", refused(await ask(row.id), "translationOff"));
  check("without a set-up or switched off, nobody is asked", calls === total && (await asked(/\/(start|finish)_translation$/)) === 0);

  const known = [
    "Google answered 503", "Google answered 307", "Google took too long", "no usable answer from Google",
    "the database answered PGRST202", "the database answered nothing", "not kept, the database answered nothing",
  ].map((text) => `Translate: ${text}`);
  check("the server's log says what failed, and nothing else", known.every((line) => translateLog.includes(line)) &&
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
