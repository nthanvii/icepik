// The screen states of ICEPik, and how to reach each one, shared by
// scripts/a11y-audit.mjs and scripts/i18n/leftovers.mjs. Moved out of
// a11y-audit.mjs as it was: the same states, steps and stand-ins.
//
// Needs the app on --url (default http://127.0.0.1:3000), built and started
// against the stand-in database (scripts/mock-supabase.mjs on port 54321).
// Map tiles are blocked and the place search and reverse lookup are stubbed
// (see guard), so nothing here reaches CARTO or Nominatim.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { blockCarto } from "../stand-in-tile.mjs";
import { pseudo } from "../i18n/pseudo.mjs";
import { opened } from "./opened.mjs";

function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}

export const url = option("url", "http://127.0.0.1:3000");

// --- Running the app in a language (--lang) -----------------------------------

// --lang <code>: the scripts that take it (capture-layout.mjs, a11y-audit.mjs,
// scripts/i18n/fit.mjs, scripts/i18n/review-export.mjs) run the app in that
// language. Without it, nothing here changes what they do.
export const lang = option("lang", null);
const messagesDir = join(dirname(fileURLToPath(import.meta.url)), "../../messages");

// The language's texts (messages/<code>.json), or null.
export function languageMessages(code = lang) {
  const file = join(messagesDir, `${code}.json`);
  return code && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}
const LANG_MESSAGES = lang && lang !== "en" ? languageMessages(lang) : null;
if (lang && lang !== "en" && !LANG_MESSAGES) {
  console.error(
    `No messages/${lang}.json. ${lang === "en-XA" ? "Run npm run i18n:pseudo first." : "Translate it first, or pick another language."}`,
  );
  process.exit(2);
}

// Shows the app in a language through the development override
// (lib/i18n/dev.ts): it needs a build with NEXT_PUBLIC_I18N_DEV=1, which also
// shows a language that is switched off, as long as it has a load() line.
// The texts of messages/<code>.json as it is now go through the override
// too, so an edited file needs no rebuild. texts: wording to try (key: text),
// shown instead of the file's. Without a language or texts, it does nothing.
export async function showLanguage(context, code = lang, texts = {}) {
  const all = { ...(code && code !== "en" ? (languageMessages(code) ?? {}) : {}), ...texts };
  if ((!code || code === "en") && !Object.keys(all).length) return;
  await context.addInitScript(
    (value) => localStorage.setItem("icepik.dev.i18n-override", value),
    JSON.stringify({ lang: code ?? "en", texts: all }),
  );
}

// The screen is final once the app shell has decided what to show: it takes
// the inline script's marks off <html> (data-start, lib/start-script.ts), and
// the splash is gone. Until then the terms are the server's, which don't
// react yet. Then <html lang> must be the language asked for: a language that
// couldn't load falls back to English, which must never pass as “no problems”.
export async function waitForLanguage(page, code = lang) {
  await page.waitForFunction(
    () => document.body && !document.documentElement.hasAttribute("data-start") && !document.querySelector(".splash"),
    null,
    { timeout: 30000 },
  );
  if (!code) return;
  const shown = await page.evaluate(() => document.documentElement.lang);
  if (shown !== code) {
    throw new LanguageError(
      `The page is in “${shown}”, not “${code}”. Build the app with NEXT_PUBLIC_I18N_DEV=1, and check that ` +
        `lib/i18n/languages.ts has a load() line for ${code} and messages/${code}.json exists.`,
    );
  }
}
export class LanguageError extends Error {}

// Some steps find a control by its words. Once a text is a message (and in
// the fake language en-XA, scripts/i18n/leftovers.mjs), the words are not the
// English ones, so a control is found by either: the English text, its en-XA
// form or, with --lang, its text in messages/<code>.json. Under English alone
// this finds exactly what the plain text did.
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ENGLISH = JSON.parse(readFileSync(join(messagesDir, "en.json"), "utf8"));
// The translations of the English text: of the messages that are that text,
// else of those that contain it. Placeholders match any words.
function translationsOf(english) {
  if (!LANG_MESSAGES) return [];
  let keys = Object.keys(ENGLISH).filter((key) => ENGLISH[key] === english);
  if (!keys.length) keys = Object.keys(ENGLISH).filter((key) => ENGLISH[key].includes(english));
  return [...new Set(keys.map((key) => LANG_MESSAGES[key]).filter(Boolean))].map((text) =>
    text
      .replace(/<\/?\w+>/g, "")
      .split(/\{\w+\}/)
      .map(escapeRegExp)
      .join(".+?"),
  );
}
const eitherSource = (english, whole) => {
  const body = [escapeRegExp(english), escapeRegExp(pseudo(english)), ...translationsOf(english)].join("|");
  return whole ? `^\\s*(?:${body})\\s*$` : `(?:${body})`;
};
// For getByRole's name and filter({ hasText }): a substring, or the whole text.
export const either = (english, whole = false) => new RegExp(eitherSource(english, whole));


export const STATES = [
  "consent",
  "home",
  "map-only",
  "alert",
  "card-photos",
  "photo-viewer",
  "reports-nearby",
  "reports-selected",
  "reports-search",
  "search-results",
  "pick",
  "name",
  "report-form",
  "report-nearby",
  "report-error",
  "report-check",
  "settings",
  "settings-places",
  "settings-alerts",
  "settings-general",
  "settings-privacy",
  "profile",
  "policy",
  "clear",
  "clear-confirm",
  "delete",
  "delete-confirm",
  "login",
  "login-error",
  "save",
  "save-error",
  "rights",
  "rights-details",
  "rights-report",
  "starter",
  // The setup's first steps (the language, light or dark), and its Account step on a device
  // with no saved account: before the recovery states, which save one.
  "setup-language",
  "setup-theme",
  "setup-account",
  "setup-risks",
  "setup-login",
  "setup-create",
  // Account recovery: these save accounts on the stand-in, so they come last.
  "forgot",
  "forgot-error",
  "forgot-demo",
  "key",
  "settings-saved",
  "profile-saved",
  "profile-emoji",
  "newkey",
  "newkey-error",
  "key-error",
  // Photos on a report: the account saved in "key" is too new, then an hour
  // older (on the stand-in, and logged in again).
  "report-photos-wait",
  "report-photos",
  // A chosen photo opened large, by itself after choosing; then with a cover.
  "report-photo-viewer",
  "report-photo-cover",
  "nokey",
  // Alerts: they need the app built with a throwaway NEXT_PUBLIC_VAPID_PUBLIC_KEY
  // (see the top). The "on" states come last: they turn alerts on.
  "alerts",
  "alerts-refused",
  "alerts-ios",
  "alerts-blocked",
  "alerts-unsupported",
  // The setup's pages before alerts are on.
  "setup-alerts-ask",
  "setup-alerts-distance",
  "setup-alerts-warn",
  "setup-alerts-warn-end",
  "alerts-on",
  "alerts-last",
  // The rest of the setup (setup-screen.tsx), opened from Settings. Last: by
  // then an account is saved (setup-saved: "Keep using this account") and
  // alerts are on, so the Alerts step opens on the test alert; setup-preview
  // allows location for the rest of the run.
  "setup-saved",
  "setup-location",
  "setup-places",
  "setup-places-list",
  "setup-alerts",
  "setup-alerts-options",
  "setup-done",
  "setup-preview",
];

// --- Driving the app (as in scripts/capture-layout.mjs) --------------------

const SEARCH_RESULTS = [
  { display_name: "City Hall, Philadelphia, Pennsylvania", lat: "39.9524", lon: "-75.1636" },
  {
    display_name: "Rittenhouse Square, Philadelphia, Pennsylvania",
    lat: "39.9496",
    lon: "-75.1718",
  },
];

export async function guard(page) {
  // Nothing reaches CARTO; the pin-spot check gets a stand-in tile
  // (scripts/stand-in-tile.mjs), so the report form can be checked.
  await blockCarto(page);
  await page.route("**/api/search**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(SEARCH_RESULTS) }),
  );
  await page.route("**/api/reverse**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ street: "Market Street", block: null }) }),
  );
}

export async function settle(page) {
  await page.evaluate(async () => {
    const running = document
      .getAnimations()
      .filter((a) => a.effect?.getTiming().iterations !== Infinity)
      .map((a) => a.finished.catch(() => {}));
    await Promise.race([Promise.all(running), new Promise((r) => setTimeout(r, 3000))]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await page.waitForTimeout(300);
}

export async function passConsent(page) {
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
}

// Holds the red button of Delete my account or Clear this device (0.5 s more
// than its seconds) until the next step shows: the password or a question.
export async function holdToTheEnd(page) {
  const button = page.locator(".modal .hold-button");
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await button.waitFor({ state: "detached", timeout: 20000 });
  await page.mouse.up();
}

export async function openApp(page) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
  await page.waitForFunction(() => !document.querySelector(".starter"));
  await settle(page);
}

const visible = (page, selector) =>
  page.evaluate((s) => {
    const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length);
    return Boolean(el && getComputedStyle(el).visibility !== "hidden" && getComputedStyle(el).display !== "none");
  }, selector);

async function openProfileMenu(page) {
  const button = (await visible(page, ".rail-settings")) ? ".rail-settings" : ".panel-settings";
  await page.click(button);
  await page.waitForSelector("#profile-menu");
}

// Settings, at one of its tabs, from the profile menu (one entry per tab).
async function openSettings(page, tab = "account") {
  await openProfileMenu(page);
  await page.click(`#profile-menu [data-tab="${tab}"]`);
  await opened(page, ".modal .settings");
}

async function mapPoint(page) {
  return page.evaluate(() => {
    const map = document.querySelector(".map").getBoundingClientRect();
    const free = (x, y) => {
      const el = document.elementFromPoint(x, y);
      return el && el.closest(".leaflet-container") && !el.closest(".leaflet-control-container, .leaflet-marker-icon");
    };
    for (const fy of [0.45, 0.35, 0.55, 0.25, 0.65]) {
      for (const fx of [0.7, 0.6, 0.8, 0.5, 0.4, 0.3]) {
        const x = map.left + map.width * fx;
        const y = map.top + map.height * fy;
        if (free(x, y)) return { x, y };
      }
    }
    // A very small window (400% zoom): any free spot will do.
    for (let y = map.top + 4; y < map.bottom; y += 4)
      for (let x = map.left + 4; x < map.right; x += 4) if (free(x, y)) return { x, y };
    throw new Error("No free point on the map");
  });
}

async function openReports(page, compact) {
  if (compact) await page.click(".rail-reports");
  await page.waitForSelector(".report-list .report-row");
}

// Photos ship switched off (lib/features.ts). Their states are checked only
// on a build made with NEXT_PUBLIC_FEATURES_FOR_CHECKS=photos; on any other
// build their steps return false (skipped), and the checks say so in one line.
// The sign is the app's own: the photo row of the card or the form, which a
// build with photos off never shows.
export const PHOTO_STATES = [
  "card-photos",
  "photo-viewer",
  "report-photos-wait",
  "report-photos",
  "report-photo-viewer",
  "report-photo-cover",
];
export const PHOTOS_SKIPPED =
  "Photo states skipped: this build has photos switched off (build with NEXT_PUBLIC_FEATURES_FOR_CHECKS=photos to check them).";
// The report form of an account saved over an hour ago (made in "key"),
// with 3 photos chosen: the first is then open large.
async function reportWithPhotos(page, layout) {
  await fetch(`${STAND_IN}/__mock/age`, { method: "POST", body: JSON.stringify({ username: savedUsernames.get(page) }) });
  await logInAgain(page);
  await openApp(page);
  await startReportAt(page, false, layout);
  if (!(await shows(page, ".modal .photo-section"))) return false;
  await page.setInputFiles('.modal .photo-section input[type="file"]', await testPhotos(page));
  await page.waitForFunction(() => document.querySelectorAll(".modal .photo-previews img").length === 3, null, {
    timeout: 30000,
  });
  await page.waitForSelector("dialog.photo-viewer[open] .cover-stage img");
  await page.waitForFunction(() => document.querySelector("dialog.photo-viewer[open] .cover-stage img")?.complete);
  return true;
}

async function shows(page, selector) {
  return page
    .waitForSelector(selector, { state: "attached", timeout: 5000 })
    .then(() => true)
    .catch(() => false);
}

// The card of the stand-in's pin with two photos, with both loaded; false
// when this build shows no photos.
async function openCardWithPhotos(page, compact) {
  await openReports(page, compact);
  await page.locator(".report-list .report-row").filter({ hasText: "Spring Garden Street" }).click();
  await page.waitForSelector(".detail-card");
  if (!(await shows(page, ".detail-card .detail-photos"))) return false;
  await page.waitForFunction(() => document.querySelectorAll(".detail-photos .detail-photo img").length === 2, null, {
    timeout: 30000,
  });
  return true;
}

// The report form, started at a searched place ("Submit a report" with a
// place in the search box), as the README describes. The map opens on the
// whole country, where a tap can fall outside the places pins can go, and an
// emulated tap on a touch screen doesn't reliably reach the map, so the
// search starts it instead. City Hall is within 200 m of a fixture sighting,
// so the form lists the sightings nearby; Rittenhouse Square has none near.
async function startReportAt(page, onPin, layout) {
  if (layout === "phone") {
    await openReports(page, true);
  }
  await page.fill(".search input", onPin ? "city hall" : "rittenhouse square");
  await page.press(".search input", "Enter");
  await page.waitForSelector(".search-results button");
  await page.locator(".search-results button").nth(onPin ? 0 : 1).click();
  await settle(page);
  // Upright phones: the Reports sheet covers the map and its button.
  if (layout === "phone") await page.click(".rail-home");
  await page.click(".report-button");
  await opened(page, ".modal .report-form");
}

// --- Account recovery (as in scripts/capture-layout.mjs) --------------------

// A test password for the stand-in, never printed.
const PASSWORD = `${randomBytes(9).toString("base64url")} audit check`;
const newUsername = () => `rktest_${randomBytes(5).toString("hex")}`;
const STAND_IN = "http://127.0.0.1:54321";

async function openForgot(page) {
  await openSettings(page);
  await page.click('[data-opens="login"]');
  await page.waitForSelector(".account-form");
  await page.click('[data-opens="forgot"]');
  await page.waitForSelector(".account-form input[maxlength='64']");
}

async function openNewKey(page) {
  await openSettings(page);
  await page.click('[data-opens="newkey"]');
  await page.waitForSelector(".account-form");
}

// A saved account with no recovery key, made straight on the stand-in (as
// an interrupted save leaves one).
async function accountWithoutKey() {
  const headers = { apikey: "test-anon-key", "Content-Type": "application/json" };
  const session = await (await fetch(`${STAND_IN}/auth/v1/signup`, { method: "POST", headers, body: "{}" })).json();
  const username = newUsername();
  await fetch(`${STAND_IN}/auth/v1/user`, {
    method: "PUT",
    headers: { ...headers, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ email: `${username}@icepik.invalid`, password: PASSWORD }),
  });
  return username;
}

// The account saved in "key", logged in again after the stand-in made it an
// hour older (/__mock/age), so this browser learns its new age.
// Per page: the sizes run side by side, each with its own account.
const savedUsernames = new WeakMap();
async function logInAgain(page) {
  await openSettings(page);
  await page.click('[data-opens="login"]');
  await page.waitForSelector(".account-form");
  await page.fill(".account-form input[autocomplete='username']", savedUsernames.get(page));
  await page.fill('.account-form input[type="password"]', PASSWORD);
  await page.click('.account-form button[type="submit"]');
  await page.waitForSelector(".account-form", { state: "detached" });
  // Logging in refreshes the page's data; let it finish before moving on.
  await page.waitForLoadState("networkidle").catch(() => {});
  await settle(page);
}

// Three test photos drawn in the page (a JPEG, a PNG and a WebP), as files
// for the report form's file input.
async function testPhotos(page) {
  const made = await page.evaluate(async () => {
    const draw = async (width, height, type, sky) => {
      const canvas = new OffscreenCanvas(width, height);
      const g = canvas.getContext("2d");
      g.fillStyle = sky;
      g.fillRect(0, 0, width, height);
      g.fillStyle = "#77786f";
      g.fillRect(0, height * 0.62, width, height);
      g.fillStyle = "#282c34";
      g.fillRect(width * 0.2, height * 0.45, width * 0.5, height * 0.25);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.9 })).arrayBuffer());
      let text = "";
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(text);
    };
    return [
      await draw(1600, 1200, "image/jpeg", "#96b4cd"),
      await draw(1200, 1600, "image/png", "#cdbea0"),
      await draw(1600, 900, "image/webp", "#a0c8b4"),
    ];
  });
  return [
    { name: "street.jpg", mimeType: "image/jpeg", buffer: Buffer.from(made[0], "base64") },
    { name: "corner.png", mimeType: "image/png", buffer: Buffer.from(made[1], "base64") },
    { name: "van.webp", mimeType: "image/webp", buffer: Buffer.from(made[2], "base64") },
  ];
}

const RECOVERY_STEPS = {
  async forgot(page) {
    await openForgot(page);
  },
  async "forgot-error"(page) {
    await openForgot(page);
    await page.click('.account-form button[type="submit"]');
    await page.waitForSelector(".account-form .form-error");
  },
  async "forgot-demo"(page) {
    await page.goto(`${url}/demo`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
    await page.waitForFunction(() => !document.querySelector(".starter"));
    await settle(page);
    await openForgot(page);
  },
  async key(page) {
    await openSettings(page);
    await page.click('[data-opens="save"]');
    await page.waitForSelector(".account-form");
    savedUsernames.set(page, newUsername());
    await page.fill(".account-form input[autocomplete='username']", savedUsernames.get(page));
    for (const input of await page.locator('.account-form input[type="password"]').all()) await input.fill(PASSWORD);
    await page.click('.account-form button[type="submit"]');
    await page.waitForSelector(".recovery-key");
  },
  async "settings-saved"(page) {
    await openSettings(page);
    await page.waitForSelector('[data-opens="newkey"]');
  },
  // The profile menu of a saved account: its pattern, then an emoji.
  async "profile-saved"(page) {
    await page.evaluate(() => localStorage.removeItem("icepik.avatar-emoji"));
    await openProfileMenu(page);
    await page.waitForSelector("#profile-menu .avatar-pattern");
  },
  async "profile-emoji"(page) {
    await openProfileMenu(page);
    await page.waitForSelector("#profile-menu .avatar-pattern");
    await page.getByRole("button", { name: either("Random emoji") }).click();
    await page.waitForSelector("#profile-menu .avatar-emoji");
  },
  async newkey(page) {
    await openNewKey(page);
  },
  async "newkey-error"(page) {
    await openNewKey(page);
    await page.click('.account-form button[type="submit"]');
    await page.waitForSelector(".account-form .form-error");
  },
  // A new key, with what Copy did and the message for Done before the box.
  async "key-error"(page) {
    await openNewKey(page);
    await page.fill('.account-form input[type="password"]', PASSWORD);
    await page.click('.account-form button[type="submit"]');
    await page.waitForSelector(".recovery-key");
    await page.getByRole("button", { name: either("Copy") }).click();
    await page.waitForFunction(() => document.querySelector(".copy-block [role=status]")?.textContent);
    await page.getByRole("button", { name: either("Done") }).click();
    await page.waitForSelector(".account-form .form-error");
  },
  async "report-photos-wait"(page, { layout }) {
    await startReportAt(page, false, layout);
    if (!(await shows(page, ".modal .photo-section"))) return false;
    await page.waitForSelector(".modal .photo-locked");
  },
  // Three photos chosen: the first opens large by itself, to cover what
  // shouldn't be seen, and closing each shows the next. Escape on each, then
  // the form with 3 tiles.
  async "report-photos"(page, { layout }) {
    if (!(await reportWithPhotos(page, layout))) return false;
    for (let left = 3; left > 0; left--) {
      const heading = await page.locator("dialog.photo-viewer[open] h2").textContent();
      await page.keyboard.press("Escape");
      await page.waitForFunction(
        (before) => document.querySelector("dialog.photo-viewer[open] h2")?.textContent !== before,
        heading,
      );
    }
    await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
  },
  async "report-photo-viewer"(page, { layout }) {
    return reportWithPhotos(page, layout);
  },
  // A tap on the photo: a cover there, picked, with its four corners and
  // Remove cover.
  async "report-photo-cover"(page, { layout }) {
    if (!(await reportWithPhotos(page, layout))) return false;
    const photo = page.locator("dialog.photo-viewer[open] .cover-stage img");
    const box = await photo.boundingBox();
    // Just after it opened, a tap is taken for the rest of a double tap.
    await page.waitForTimeout(550);
    await photo.click({ position: { x: box.width * 0.62, y: box.height * 0.42 } });
    await page.waitForSelector('dialog.photo-viewer[open] .photo-cover[aria-pressed="true"]');
  },
  async nokey(page) {
    const username = await accountWithoutKey();
    await openSettings(page);
    await page.click('[data-opens="login"]');
    await page.waitForSelector(".account-form");
    await page.fill(".account-form input[autocomplete='username']", username);
    await page.fill('.account-form input[type="password"]', PASSWORD);
    await page.click('.account-form button[type="submit"]');
    await page.locator(".account-form .primary-button").filter({ hasText: either("Make my recovery key") }).waitFor();
  },
};


// --- Alerts (Settings > Alerts) ---------------------------------------------
// The browser's push subscription is a stand-in (see alertStubs), and the
// states that depend on the browser (an iPhone outside the Home Screen app,
// blocked or missing notifications) are made with a flag kept in
// sessionStorage, read by alertStubs on each load.
const ALERT_PLACES = {
  home: { lat: 39.9612, lng: -75.1588 },
  custom: [{ id: "a11y-place-clinic", name: "Clinic", lat: 39.9405, lng: -75.1503 }],
};

async function alertsState(page, flag) {
  await page.evaluate(
    ({ flag, places }) => {
      if (flag) sessionStorage.setItem("__a11y_alerts", flag);
      else sessionStorage.removeItem("__a11y_alerts");
      localStorage.setItem("icepik.places", JSON.stringify({ home: places.home }));
      localStorage.setItem("icepik.custom-places", JSON.stringify(places.custom));
    },
    { flag, places: ALERT_PLACES },
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
}

async function openAlerts(page) {
  await openSettings(page, "alerts");
  await page.waitForSelector("#alert-distance");
  await page.waitForTimeout(800);
}

// Alerts on, through the real button, with the stand-in subscription.
async function alertsOn(page) {
  await alertsState(page, null);
  await openAlerts(page);
  if (await page.locator("#alerts-on-title").count()) return;
  const home = page.locator("#alert-place-home").locator("xpath=ancestor::label//input");
  if (!(await home.isChecked())) await home.click();
  await page.locator('.settings input[type="checkbox"]:not([role])').check();
  await page.waitForFunction((source) => new RegExp(source).test(document.body.textContent), eitherSource("Ready to turn on."), {
    timeout: 20000,
  });
  await page.click(".settings .primary-button");
  await page.waitForSelector("#alerts-on-title", { timeout: 20000 });
  await page.waitForTimeout(500);
}

const ALERT_STEPS = {
  async alerts(page) {
    await alertsState(page, null);
    await openAlerts(page);
  },
  async "alerts-refused"(page) {
    await STEPS.alerts(page);
    await page.click(".settings .primary-button", { force: true });
    await page.waitForFunction(() => document.querySelector(".settings [role=status]")?.textContent.trim());
  },
  async "alerts-ios"(page) {
    await alertsState(page, "ios");
    await openAlerts(page);
  },
  async "alerts-blocked"(page) {
    await alertsState(page, "blocked");
    await openAlerts(page);
  },
  async "alerts-unsupported"(page) {
    await alertsState(page, "unsupported");
    await openAlerts(page);
  },
  async "alerts-on"(page) {
    await alertsOn(page);
    // The switches fade back from being busy.
    await page.waitForTimeout(400);
  },
  async "alerts-last"(page) {
    await alertsOn(page);
    await page.locator("#last-label").locator("xpath=ancestor::label//input").click();
    await page.waitForSelector("#last-title");
  },
};

// The setup, from Settings' "Open setup", moved on to a page of it (a step, or
// step-page: data-page in setup-screen.tsx) with Next, as a person would.
async function openSetup(page, target = "language") {
  await openSettings(page, "general");
  await page.locator(".settings button").filter({ hasText: either("Open setup", true) }).click();
  await opened(page, '.modal-layer[data-kind="setup"]:not([hidden]) .setup');
  await setupTo(page, target);
  await page.waitForTimeout(300);
}

export const setupPage = (page) => page.getAttribute(".setup", "data-page");

// Tablets and desktop show these as part of another page.
const SHOWN_WITH = {
  "account-risks": ["account-choose"],
  "places-list": ["places-note"],
  "alerts-distance": ["alerts-ask", "alerts-places"],
  "alerts-options": ["alerts-on"],
};

export async function setupTo(page, target) {
  const wide = (await page.locator('.setup[data-layout="wide"]').count()) > 0;
  for (let i = 0; i < 20; i++) {
    const now = await setupPage(page);
    if (now === target || (wide && SHOWN_WITH[target]?.includes(now))) return;
    // Alerts need a place, or else "Not now" passes over them.
    const none = page.locator(".setup [data-setup-skip]");
    if (now === "alerts-ask" && target === "done" && (await none.count())) await none.click();
    else {
      const watch = page.locator('.setup input[aria-labelledby^="alert-place-"]');
      if (/^alerts-(ask|places)$/.test(now) && (await watch.count()) && !(await watch.and(page.locator(":checked")).count())) {
        await watch.first().check();
      }
      await page.click("[data-setup-next]");
    }
    await page.waitForFunction((was) => document.querySelector(".setup")?.dataset.page !== was, now);
  }
  throw new Error(`The setup never got to ${target}`);
}

const setupStep = (target) => (page) => openSetup(page, target);
// With alerts off and two saved places, as before alerts are turned on.
const setupBeforeAlerts = (target) => async (page) => {
  await alertsState(page, null);
  await openSetup(page, target);
};

const SETUP_STEPS = {
  "setup-language": setupStep("language"),
  "setup-theme": setupStep("theme"),
  "setup-account": setupStep("account-choose"),
  "setup-risks": setupStep("account-risks"),
  async "setup-create"(page) {
    await openSetup(page, "account-choose");
    await page.locator(".setup-choice").filter({ hasText: either("Create an account") }).click();
    await setupTo(page, "account-risks");
  },
  async "setup-login"(page) {
    await openSetup(page, "account-choose");
    await page.locator(".setup-choice").filter({ hasText: either("Log in to an existing account") }).click();
    await setupTo(page, "account-risks");
  },
  "setup-saved": setupStep("account-choose"),
  "setup-location": setupStep("location"),
  "setup-places": setupStep("places-note"),
  "setup-places-list": setupStep("places-list"),
  "setup-alerts-ask": setupBeforeAlerts("alerts-ask"),
  "setup-alerts-distance": setupBeforeAlerts("alerts-distance"),
  "setup-alerts-warn": setupBeforeAlerts("alerts-warn"),
  // The same page, scrolled to its button.
  async "setup-alerts-warn-end"(page) {
    await setupBeforeAlerts("alerts-warn")(page);
    await page.locator(".setup .button-row").scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
  },
  "setup-alerts": setupStep("alerts-on"),
  "setup-alerts-options": setupStep("alerts-options"),
  "setup-done": setupStep("done"),
  // The map while the setup steps aside: the blue dot, its label and the
  // banner. The pointer rests on the banner, so the setup waits.
  async "setup-preview"(page) {
    await page.context().grantPermissions(["geolocation"], { origin: url });
    await page.context().setGeolocation({ latitude: 39.9526, longitude: -75.1652, accuracy: 20 });
    await openSetup(page, "location");
    await page.click("[data-setup-location]");
    await page.waitForSelector(".pick-banner .primary-button");
    await page.hover(".pick-banner");
    await page.waitForSelector(".my-location-label", { timeout: 20000 });
    await page.waitForTimeout(800);
  },
};

export const STEPS = {
  ...RECOVERY_STEPS,
  ...ALERT_STEPS,
  ...SETUP_STEPS,
  async home() {},
  async "map-only"(page, { compact }) {
    await page.click(compact ? ".rail-home" : ".rail-reports");
  },
  async alert(page, { compact }) {
    await openReports(page, compact);
    await page.click(".report-list .report-row");
    await page.waitForSelector(".detail-card");
  },
  // The card of the stand-in's sighting with two photos (Spring Garden
  // Street), and its first photo opened large.
  async "card-photos"(page, { compact }) {
    return openCardWithPhotos(page, compact);
  },
  async "photo-viewer"(page, { compact }) {
    if (!(await openCardWithPhotos(page, compact))) return false;
    await page.locator(".detail-photos .detail-photo").first().click();
    await page.waitForSelector("dialog.photo-viewer[open] img");
  },
  async "reports-nearby"(page, { compact }) {
    await openReports(page, compact);
  },
  // A row stays pressed while its card is open (phones: open the list again).
  async "reports-selected"(page, { compact, layout }) {
    if (layout === "tablet") return false;
    await openReports(page, compact);
    await page.click(".report-list .report-row");
    await page.waitForSelector(".detail-card");
    if (compact) await page.click(".rail-reports");
    await page.waitForSelector('.report-row[aria-pressed="true"]');
  },
  async "reports-search"(page, { layout }) {
    if (layout !== "phone") return false;
    await openReports(page, true);
    await page.click(".search input");
  },
  async "search-results"(page, { layout }) {
    if (layout === "phone") {
      await openReports(page, true);
    }
    await page.fill(".search input", "city hall");
    await page.press(".search input", "Enter");
    await page.waitForSelector(".search-results button");
  },
  async pick(page) {
    await page.click(".report-button");
    await opened(page, ".pick-banner");
  },
  async name(page) {
    await openSettings(page, "places");
    await page.getByRole("button", { name: either("Add a place") }).click();
    await opened(page, ".pick-banner");
    const { x, y } = await mapPoint(page);
    await page.mouse.click(x, y);
    await page.waitForSelector(".place-form");
  },
  async "report-form"(page, { layout }) {
    await startReportAt(page, false, layout);
  },
  async "report-nearby"(page, { layout }) {
    await startReportAt(page, true, layout);
    await page.waitForSelector(".modal .nearby");
  },
  async "report-error"(page, { layout }) {
    await startReportAt(page, false, layout);
    await page.click(".report-submit");
    await page.waitForSelector(".modal .form-error");
  },
  // Phones only: the safety tip, asked after "Post sighting" is pressed.
  async "report-check"(page, { layout }) {
    if (layout !== "phone") return false;
    await startReportAt(page, false, layout);
    await page.locator(".modal .choice").first().click();
    await page.click(".report-submit");
    await page.waitForSelector(".post-check[open]");
    await page.waitForTimeout(400);
  },
  async settings(page) {
    await openSettings(page);
  },
  // Settings' other tabs (Account is "settings").
  async "settings-places"(page) {
    await openSettings(page, "places");
  },
  async "settings-alerts"(page) {
    await openSettings(page, "alerts");
  },
  async "settings-general"(page) {
    await openSettings(page, "general");
  },
  async "settings-privacy"(page) {
    await openSettings(page, "privacy");
  },
  // The profile menu, for an account that isn't saved: the silhouette.
  async profile(page) {
    await openProfileMenu(page);
    await page.waitForSelector("#profile-menu .avatar-generic");
  },
  async policy(page) {
    await openSettings(page, "privacy");
    await page.click('[data-opens="policy"]');
    await page.waitForSelector(".modal .policy");
  },
  async clear(page) {
    await openSettings(page, "privacy");
    await page.click('[data-opens="clear"]');
    await page.waitForSelector(".modal .form");
  },
  async "clear-confirm"(page) {
    await STEPS.clear(page);
    await holdToTheEnd(page);
  },
  async delete(page) {
    await openSettings(page, "privacy");
    await page.click('[data-opens="delete"]');
    await page.waitForSelector(".modal .form");
  },
  async "delete-confirm"(page) {
    await STEPS.delete(page);
    await holdToTheEnd(page);
  },
  async login(page) {
    await openSettings(page);
    await page.click('[data-opens="login"]');
    await page.waitForSelector(".account-form");
  },
  async "login-error"(page) {
    await STEPS.login(page);
    await page.click('.account-form button[type="submit"]');
    await page.waitForSelector(".account-form .form-error");
  },
  async save(page) {
    await openSettings(page);
    await page.click('[data-opens="save"]');
    await page.waitForSelector(".account-form");
  },
  async "save-error"(page) {
    await STEPS.save(page);
    await page.click('.account-form button[type="submit"]');
    await page.waitForSelector(".account-form .form-error");
  },
  // As it opens: the first group beside the sidebar (tablets, desktop), or
  // the list of groups (phones).
  async rights(page) {
    await page.click(".rail-rights");
    await opened(page, ".modal .rights");
  },
  // The first group, with every resource's "What you'll find and languages"
  // opened (on phones, opened from the list). It has a highlighted DHS or
  // ICE resource.
  async "rights-details"(page) {
    await STEPS.rights(page);
    if (await page.locator("[data-group-row]").count()) await page.click("[data-group-row]");
    await page.waitForSelector(".modal .resource-list");
    await page.evaluate(() => document.querySelectorAll(".modal .resource-more").forEach((d) => (d.open = true)));
  },
  // The group of complaints: every resource in it is highlighted.
  async "rights-report"(page) {
    await STEPS.rights(page);
    await page.click('[data-group-row="report"], #rights-tab-report');
    await page.waitForSelector(".modal .resource-caution");
  },
};


// The init scripts of every context that reaches these states: location
// answered "no", the setup done, and the stand-in push subscription.
export async function installInitScripts(context) {
  // Location answered "no", and the setup (audited in its own states) done.
  await context.addInitScript(() => {
    localStorage.setItem("icepik.location", "denied");
    localStorage.setItem("icepik.setup", "done");
    localStorage.setItem("icepik.demo.setup", "done");
  });
  await context.addInitScript(() => {
    // Stand-in push subscription and the "browser can't" flags of the
    // Alerts states (see ALERT_STEPS). Nothing reaches a push service.
    const flag = sessionStorage.getItem("__a11y_alerts");
    const KEY = "__a11yPushStub";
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
          sessionStorage.removeItem(KEY);
          return Promise.resolve(true);
        },
      };
    if (typeof PushManager !== "undefined") {
      PushManager.prototype.subscribe = () => {
        const state = { endpoint: `https://fcm.googleapis.com/fcm/send/a11y-${b64(18)}`, p256dh: b64(65), auth: b64(16) };
        sessionStorage.setItem(KEY, JSON.stringify(state));
        return Promise.resolve(make(state));
      };
      PushManager.prototype.getSubscription = () => Promise.resolve(make(read()));
    }
    const permission = flag === "blocked" ? "denied" : "granted";
    if (typeof Notification !== "undefined") {
      Object.defineProperty(Notification, "permission", { configurable: true, get: () => permission });
    }
    if (flag === "ios") {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
      });
      delete window.PushManager;
    }
    if (flag === "unsupported") delete window.Notification;
  });
}
