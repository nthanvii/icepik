// Opens the app the way the pictures show it: terms agreed, setup done, a
// made-up street map, invented sightings and a blue dot in the made-up city.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { REPO } from "./stand-in.mjs";
import { streetMap, useStreetMap } from "./street-map.mjs";

export { REPO };
export const { chromium, webkit } = createRequire(import.meta.url)("playwright");
export const app = await import(pathToFileURL(join(REPO, "scripts/lib/app-states.mjs")).href);
export const POLICY = readFileSync(join(REPO, "app/_components/policy.tsx"), "utf8").match(/POLICY_VERSION = "([^"]+)"/)[1];
const map = streetMap(REPO);

// The seven screens of part 1, and the state of app-states.mjs that opens
// each. On desktop the reports list is part of home, so the row of the open
// report is shown pressed there.
export const SCREENS = {
  home: "home",
  reports: "reports-nearby",
  alert: "alert",
  report: "report-form",
  settings: "settings-general",
  login: "login",
  theme: "setup-theme",
};
export const SIZES = { phone: [390, 844], desktop: [1280, 800] };

const TEXTS = [
  "Two cars without markings stopped at the corner. People in vests talked to drivers.",
  "One white van, parked. Nobody got out while I was there.",
  "Someone said they saw a car. I looked and there was nothing.",
  "Three people in green vests in front of the market.",
  "Officers at the door of a shop. Two cars, lights off.",
  "Two dark cars drove slowly around the block twice.",
  "It was a parking officer, not ICE.",
  "A van and a car next to the bus stop.",
];

// Reports of all ages, from a few minutes to over five hours (they expire after six).
const AGES = [7, 24, 52, 96, 143, 208, 271, 334];
const aged = (row) => {
  const born = Date.now() - AGES[(Number(String(row.id).slice(-4)) - 1) % AGES.length] * 60000;
  return row.created_at && Number.isFinite(born) ? { created_at: new Date(born).toISOString(), expires_at: new Date(born + 6 * 3600000).toISOString() } : {};
};

export async function openContext(browser, { size = "phone", theme = "dark", scale = 2, reducedMotion = "no-preference", choice = null, setup = "done", locate = true, extra = {} } = {}) {
  const [width, height] = SIZES[size] ?? size;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme: theme,
    hasTouch: width < 1280,
    isMobile: width < 768 && browser.browserType().name() === "chromium",
    // Nothing but this machine can be reached, whatever a page asks for. The
    // stand-ins below answer first, but once the app's service worker runs,
    // WebKit goes round them: without this it loads real map tiles.
    proxy: { server: "http://127.0.0.1:9", bypass: "127.0.0.1,localhost" },
    timezoneId: "America/New_York",
    locale: "en-US",
    reducedMotion,
    ...extra,
  });
  if (locate) {
    await context.grantPermissions(["geolocation"], { origin: app.url }).catch(() => {});
    await context.setGeolocation({ latitude: 39.9502, longitude: -75.1622, accuracy: 20 });
  }
  await context.addInitScript(
    ({ policy, choice, setup, locate }) => {
      if (location.protocol === "about:" || sessionStorage.getItem("__opened")) return;
      sessionStorage.setItem("__opened", "1");
      localStorage.setItem("icepik.policy-version", policy);
      localStorage.setItem("icepik.location", locate ? "granted" : "denied");
      if (setup) localStorage.setItem("icepik.setup", setup);
      if (choice) localStorage.setItem("icepik.theme", choice);
    },
    { policy: POLICY, choice, setup, locate },
  );
  await useStreetMap(context, map);
  await context.route("**/rest/v1/**", async (route) => {
    if (route.request().method() === "OPTIONS") return route.continue();
    const response = await route.fetch().catch(() => null);
    if (!response) return route.abort().catch(() => {});
    let body = await response.text();
    if (body.includes("Fixture sighting"))
      body = JSON.stringify(
        JSON.parse(body, (key, value) => value).map?.((row) => ({ ...row, ...aged(row), description: TEXTS[(Number(String(row.id).slice(-4)) - 1) % TEXTS.length] })) ?? JSON.parse(body.replaceAll("Fixture sighting", TEXTS[0])),
      );
    return route.fulfill({ response, body }).catch(() => {});
  });
  return context;
}

export async function openMap(context, path = "/") {
  const page = await context.newPage();
  await page.route("**/api/search**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify([
        { display_name: "City Hall, Philadelphia, Pennsylvania", lat: "39.9524", lon: "-75.1636" },
        { display_name: "Rittenhouse Square, Philadelphia, Pennsylvania", lat: "39.9496", lon: "-75.1718" },
      ]),
    }),
  );
  await page.route("**/api/reverse**", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ street: "Market Street", block: null }) }));
  page.on("pageerror", (error) => console.error(`  page error: ${String(error.message).split("\n")[0]}`));
  await page.goto(new URL(path, app.url).href, { waitUntil: "domcontentloaded" });
  await ready(page);
  return page;
}

export async function ready(page) {
  await page.waitForSelector(".pin-icon", { state: "attached", timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector(".starter"));
  await tiles(page);
  await app.settle(page);
}

// Every map picture on screen has loaded, and the map has stopped.
export async function tiles(page) {
  await page
    .waitForFunction(() => {
      const all = [...document.querySelectorAll(".leaflet-tile")];
      return all.length && all.every((tile) => tile.complete) && !document.querySelector(".leaflet-zoom-anim .leaflet-zoom-animated.leaflet-zoom-hide");
    }, null, { timeout: 15000 })
    .catch(() => {});
  await page.waitForTimeout(500);
}

export async function layoutOf(page) {
  const layout = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--layout").trim() || "desktop");
  return { layout, compact: layout !== "desktop" };
}

export async function goTo(page, screen) {
  const where = await layoutOf(page);
  if (screen === "reports" && !where.compact) {
    // Desktop: the list with one report open.
    await app.STEPS["reports-selected"](page, where);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  } else await app.STEPS[SCREENS[screen] ?? screen](page, where);
  // No stray hover or focus ring in the pictures.
  await page.mouse.move(1, 1);
  await tiles(page);
  await app.settle(page);
}
