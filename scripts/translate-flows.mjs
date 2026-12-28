// node scripts/translate-flows.mjs
// Like alerts-flows, owns its two mock databases and next dev. The three
// starts exercise the actual feature switch and the missing-key path.
// All descriptions here are synthetic. Never print requests or responses.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { guard, installInitScripts, passConsent } from "./lib/app-states.mjs";
import { cli, fail, next, record, summary } from "./lib/cli.mjs";

cli({
  name: "scripts/translate-flows.mjs",
  about: "checks translation on the map and demo using local stand-ins and next dev.",
  example: "node scripts/translate-flows.mjs",
});

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const en = require("../messages/en.json");
const app = "http://127.0.0.1:3240";
const map = "http://127.0.0.1:54331";
const demo = "http://127.0.0.1:54332";
const googleKey = randomUUID();
const secret = "test-secret-key";
const resultText = "Test result <strong>plain text</strong> & more";
const children = new Set();
const failures = [];
let checks = 0;
let stage = "starting the stand-ins";
let browser;
let leaked = false;
const sensitive = [googleKey, resultText];
function scan(text) {
  if (sensitive.some((value) => text.includes(value))) leaked = true;
}
function check(name, passed) {
  checks++;
  if (!passed) failures.push(name);
}

function start(args, env) {
  const child = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  children.add(child);
  child.on("exit", () => children.delete(child));
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => scan(chunk.toString()));
  return child;
}

async function stop(child) {
  if (!children.has(child)) return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}

async function waitFor(child, url) {
  for (let i = 0; i < 120 && children.has(child); i++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (response.ok) return;
    } catch {
      // The child hasn't started listening yet.
    }
    await delay(250);
  }
  throw new Error("startup");
}

const post = (url, data, headers = {}) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(data) });
const usage = async (base = map) => (await fetch(base + "/__mock/translation")).json();
const translationCalls = async (base) => {
  const rows = await (await fetch(base + "/__mock/requests")).json();
  return rows.filter(({ path }) => path.endsWith("/translation_description") || path.endsWith("/reserve_translation_characters"));
};

// The stand-in validates what arrived, including the charge *before* each
// call. It retains only counts and pass/fail flags, never a request body.
let mode = "ok";
let calls = 0;
let expectedText;
let expectedTarget = "en";
let expectedUsage = 0;
let correctRequests = true;
let chargedFirst = true;
const google = createServer(async (request, response) => {
  calls++;
  let body = "";
  request.setEncoding("utf8");
  for await (const part of request) body += part;
  const parsed = JSON.parse(body);
  correctRequests &&= request.method === "POST" && request.url === "/language/translate/v2?key=" + googleKey &&
    Object.keys(parsed).sort().join() === "format,q,target" && parsed.format === "text" &&
    parsed.q === expectedText && parsed.target === expectedTarget &&
    !request.headers.cookie && !request.headers.authorization && !request.headers["x-forwarded-for"];
  expectedUsage += Array.from(expectedText).length;
  chargedFirst &&= (await usage()) === expectedUsage;
  if (mode === "timeout") {
    // A server that sends headers but never finishes must still time out.
    response.writeHead(200).flushHeaders();
    return;
  }
  if (mode === "error") return response.writeHead(503).end();
  if (mode === "bad") return response.end("{}");
  const detectedSourceLanguage = mode === "same" ? parsed.target : "fr";
  response.end(JSON.stringify({ data: { translations: [{ translatedText: resultText, detectedSourceLanguage }] } }));
});

async function startApp(on, hasKey) {
  const child = start(["node_modules/next/dist/bin/next", "dev", "-p", "3240", "-H", "127.0.0.1"], {
    NEXT_PUBLIC_SUPABASE_URL: map,
    NEXT_PUBLIC_DEMO_SUPABASE_URL: demo,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-anon-key",
    NEXT_PUBLIC_DEMO_SUPABASE_PUBLISHABLE_KEY: "test-anon-key",
    SUPABASE_SECRET_KEY: secret,
    DEMO_SUPABASE_SECRET_KEY: secret,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
    NEXT_PUBLIC_FEATURES_FOR_CHECKS: on ? "descriptionTranslation" : "",
    NEXT_TELEMETRY_DISABLED: "1",
    GOOGLE_TRANSLATE_API_KEY: hasKey ? googleKey : "",
    GOOGLE_TRANSLATE_URL: "http://127.0.0.1:" + google.address().port,
    VERCEL_ENV: "",
  });
  await waitFor(child, app + "/");
  return child;
}

let pageError = false;
let external = false;
let keyInBrowser = false;
async function openCard(path = "/", street = "Market Street") {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" });
  await installInitScripts(context);
  const page = await context.newPage();
  page.on("pageerror", () => { pageError = true; });
  page.on("console", (msg) => scan(msg.text()));
  page.on("request", (req) => scan(req.url()));
  page.on("response", async (response) => {
    const req = response.request();
    if (!["document", "script"].includes(req.resourceType()) && !req.headers()["next-action"]) return;
    const body = await response.text().catch(() => "");
    if (body.includes(googleKey)) keyInBrowser = true;
  });
  await page.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    if ([app, map, demo].includes(origin)) return route.continue();
    external = true;
    return route.abort();
  });
  await guard(page);
  await page.goto(app + path, { waitUntil: "domcontentloaded" });
  await passConsent(page);
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
  await page.waitForFunction(() => !document.querySelector(".starter"));
  await page.click(".rail-reports");
  await page.locator(".report-list .report-row").filter({ hasText: street }).first().click();
  await page.waitForSelector(".detail-card");
  return page;
}

const translateButton = (page) => page.getByRole("button", { name: en["card.translate"], exact: true });
const originalButton = (page) => page.getByRole("button", { name: en["card.showOriginal"], exact: true });
const description = (page) => page.locator(".detail-description");
async function expectNotice(page, key) {
  await page.getByRole("status").filter({ hasText: en[key] }).waitFor({ timeout: 15000 });
  check(key + " keeps the original and omits attribution",
    await description(page).textContent() === expectedText && await page.locator(".detail-body a img").count() === 0);
}

async function checkBadge(page, width, scheme, size, override = false) {
  stage = "checking " + scheme + " attribution at " + width;
  await page.setViewportSize({ width, height: 844 });
  if (override) {
    // An explicit setting wins over the device, even in an already open card.
    await page.evaluate((theme) => {
      localStorage.setItem("icepik.theme", theme);
      window.dispatchEvent(new StorageEvent("storage", { key: "icepik.theme", newValue: theme }));
    }, scheme);
  } else {
    await page.emulateMedia({ colorScheme: scheme });
  }
  const color = scheme === "dark" ? "white" : "color";
  const badge = page.locator(".detail-body a img");
  await page.waitForFunction((file) => {
    const image = document.querySelector(".detail-body a img");
    return image?.complete && image.naturalWidth && image.currentSrc.endsWith(file);
  }, "/google-translate/svg/" + color + "-" + size + ".svg", { timeout: 5000 });
  await badge.scrollIntoViewIfNeeded();
  const fits = await badge.evaluate((img) => {
    const link = img.closest("a");
    const button = link.parentElement.querySelector("button");
    const a = link.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    const card = img.closest(".detail-card");
    const box = card.getBoundingClientRect();
    const rect = img.getBoundingClientRect();
    return link.getAttribute("href") === "http://translate.google.com" && img.alt &&
      rect.width === img.naturalWidth && rect.height === img.naturalHeight &&
      a.height >= 24 && b.height >= 24 && parseFloat(getComputedStyle(button).fontSize) >= 16 &&
      rect.top >= box.top && rect.bottom <= box.bottom && rect.left >= box.left && rect.right <= box.right &&
      rect.left >= b.right && rect.top < b.bottom && card.scrollWidth <= card.clientWidth;
  });
  check("visible " + color + " " + size + " badge beside Show original at " + width, fits);
}

// Replay a local action as a direct caller with changed arguments. A
// response must contain the specific code, not just an HTTP error.
let action;
async function send(...args) {
  const response = await post(app + "/", args, {
    Origin: app, "Next-Action": action, "Content-Type": "text/plain;charset=UTF-8", Accept: "text/x-component",
  });
  return response.text();
}
const refused = (body, code) => body.includes('"ok":false,"code":"' + code + '"') && !body.includes('"ok":true');

async function run() {
  for (const addr of [map, demo, app]) {
    const busy = await fetch(addr).then(() => true, () => false);
    if (busy) throw new Error("startup");
  }
  google.listen(0, "127.0.0.1");
  await once(google, "listening");
  for (const base of [map, demo]) {
    const child = start(["scripts/mock-supabase.mjs"], {
      MOCK_PORT: new URL(base).port, MOCK_DEMO: base === demo ? "1" : "0",
      MOCK_TRANSLATION: "1", MOCK_SECRET_KEY: secret,
    });
    await waitFor(child, base + "/__mock/translation");
  }
  const [row, blank] = await (await fetch(map + "/rest/v1/sightings")).json();
  const [sample] = await (await fetch(demo + "/rest/v1/sightings")).json();
  sensitive.push(row.description, sample.description, row.id, JSON.stringify([row.id, "en", false]));
  expectedText = row.description;
  stage = "starting next dev and Chromium";
  let server = await startApp(true, true);
  browser = await chromium.launch();
  stage = "opening a sighting";
  const page = await openCard();
  const button = translateButton(page);
  check("original with one translation button and no automatic request", await button.count() === 1 &&
    await description(page).textContent() === row.description && calls === 0);
  stage = "translating a description";
  const request = page.waitForRequest((req) => Boolean(req.headers()["next-action"]));
  await button.click();
  const sent = await request;
  action = sent.headers()["next-action"];
  check("only id, target and demo flag leave the card", sent.postData() === JSON.stringify([row.id, "en", false]));
  await originalButton(page).waitFor();
  check("English result is marked and rendered as plain text", await description(page).getAttribute("lang") === "en" &&
    await description(page).textContent() === resultText && await description(page).locator("*").count() === 0);
  for (const theme of ["light", "dark"]) {
    await checkBadge(page, 320, theme, "short");
    await checkBadge(page, 390, theme, "regular");
  }
  await checkBadge(page, 390, "light", "regular", true);
  scan(JSON.stringify(await page.context().storageState({ indexedDB: true })));
  scan(await page.evaluate(() => JSON.stringify(sessionStorage)));
  await originalButton(page).click();
  check("Show original restores the description locally", await description(page).textContent() === row.description &&
    await description(page).getAttribute("lang") === null && calls === 1);

  // Simulate the description disappearing after the reader opened the card.
  await page.route(app + "/", (route) => {
    if (route.request().headers()["next-action"] !== action) return route.fallback();
    return route.continue({ postData: JSON.stringify([blank.id, "en", false]) });
  }, { times: 1 });
  await button.click();
  await expectNotice(page, "error.translationGone");

  for (const [failure, code] of [["error", "translationFailed"], ["bad", "translationFailed"], ["timeout", "translationTimeout"], ["same", "same"]]) {
    stage = "checking " + failure;
    mode = failure;
    const startTime = Date.now();
    await button.click();
    await expectNotice(page, code === "same" ? "card.alreadyInLanguage" : "error." + code);
    if (failure === "timeout") check("eight-second timeout", Date.now() - startTime >= 7900 && Date.now() - startTime < 12000);
  }
  await page.context().close();
  mode = "ok";
  stage = "checking empty descriptions";
  const empty = await openCard("/", "Spring Garden Street");
  check("empty card has no translation button", await translateButton(empty).count() === 0);
  await empty.context().close();

  stage = "checking direct requests";
  const session = await (await post(map + "/auth/v1/signup", {})).json();
  const user = { Authorization: "Bearer " + session.access_token, apikey: "test-anon-key" };
  const posted = await (await post(map + "/rest/v1/sightings", { description: "Expired fixture" }, user)).json();
  await post(map + "/__mock/expire", { id: posted.id });
  const before = calls;
  for (const [reason, id] of [
    ["empty", blank.id], ["missing", randomUUID()], ["expired", posted.id],
    ["malformed", "text instead of an id"], ["object", { description: "other text" }],
  ]) {
    check(reason + " sighting refused", refused(await send(id, "en", false), "translationGone"));
  }
  check("unknown language refused", refused(await send(row.id, "xx", false), "translationLanguage"));
  check("non-boolean project refused", refused(await send(row.id, "en", "true"), "translationGone"));
  check("refusals spend nothing", calls === before && await usage() === expectedUsage);
  const reserve = map + "/rest/v1/rpc/reserve_translation_characters";
  for (const headers of [{ apikey: "test-anon-key" }, user]) {
    const lookup = await post(map + "/rest/v1/rpc/translation_description", { p_sighting_id: row.id }, headers);
    check("client cannot call the description RPC", (await lookup.json()).code === "42501");
    const response = await post(reserve, { p_characters: 1, p_limit: 15000 }, headers);
    check("client cannot reserve characters", (await response.json()).code === "42501");
  }
  for (const target of ["es", "id"]) {
    expectedTarget = target;
    check("registered target uses only the stored description",
      (await send(row.id, target, false, "extra client text")).includes(resultText));
  }
  expectedTarget = "en";
  expectedText = sample.description;
  stage = "checking demo isolation";
  const demoPage = await openCard("/demo");
  await translateButton(demoPage).click();
  await originalButton(demoPage).waitFor();
  check("demo reads its own text and shares the primary budget", correctRequests && await usage(demo) === 0 &&
    await usage() === expectedUsage);
  await originalButton(demoPage).click();
  check("every request used the Basic v2 format with no reader data", correctRequests);
  check("every request charged Unicode characters before calling, including failures and same-language results",
    chargedFirst && calls === 8);

  stage = "checking the daily limit";
  const remaining = 15000 - expectedUsage - Array.from(expectedText).length;
  await post(reserve, { p_characters: remaining, p_limit: 15000 }, { apikey: secret, Authorization: "Bearer " + secret });
  expectedUsage += remaining;
  const pair = await Promise.all([send(sample.id, "en", true), send(sample.id, "en", true)]);
  check("only one concurrent request fits, up to exactly 15,000", pair.filter((r) => refused(r, "translationLimit")).length === 1 &&
    pair.some((r) => r.includes(resultText)) && await usage() === 15000);
  await translateButton(demoPage).click();
  await expectNotice(demoPage, "error.translationLimit");
  check("limit blocks both maps before Google", refused(await send(row.id, "en", false), "translationLimit") && calls === 9);
  await demoPage.context().close();
  await stop(server);

  for (const base of [map, demo]) await post(base + "/__mock/requests", {});
  stage = "checking the missing key";
  server = await startApp(true, false);
  const noKey = await openCard();
  expectedText = row.description;
  await translateButton(noKey).click();
  await expectNotice(noKey, "error.translationNotConfigured");
  await noKey.context().close();
  await stop(server);

  stage = "checking the disabled feature";
  await startApp(false, true);
  const off = await openCard();
  check("switch off hides the button on a description", await description(off).textContent() === row.description &&
    await translateButton(off).count() === 0);
  check("switch off refuses direct calls for both projects", refused(await send(row.id, "en", false), "translationOff") &&
    refused(await send(sample.id, "en", true), "translationOff") && calls === 9);
  check("no database lookup or charge with the switch off or key missing",
    (await translationCalls(map)).length === 0 && (await translationCalls(demo)).length === 0);
  check("no reader request to an outside service or browser error", !external && !pageError);
  check("the API key stays out of page HTML, scripts and action responses", !keyInBrowser);
  check("no translation data or credentials in logs, URLs or browser storage", !leaked);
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
if (stopped) fail("stopped", stage, "Check the stand-ins, next dev and Chromium, then rerun", checks ? 1 : 2);
record("ran", ["maps", "widths", "themes"], [2, "320 390", "light dark"]);
summary(["checks", "passed", "failed"], [checks, checks - failures.length, failures.length], failures);
next([failures.length ? "node scripts/translate-flows.mjs" : "npm run i18n:check"]);
process.exitCode = failures.length ? 1 : 0;
