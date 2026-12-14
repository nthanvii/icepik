// Checks ICEPik against the measurable lines of its WCAG 2.2 AA checklist
// (docs/accessibility-checklist.md), on every screen state, at the seven
// sizes of scripts/capture-layout.mjs, in light and dark mode:
//
//   1. Contrast on opaque surfaces (1.4.3, 1.4.11): text 4.5:1 (3:1 when
//      large), icons 3:1, and the edges of text boxes and choice cards 3:1.
//      Surfaces you can see through (glass, the lava lamp) can't be measured
//      from the page: scripts/glass-contrast.mjs proves them, and this script
//      runs it first. Text over the map is measured over white and over black.
//   2. Target size (2.5.8): every pointer target is at least 24x24 CSS px,
//      or a 24px circle on its centre touches no other target and no other
//      small target's circle. Exceptions, as in the W3C Understanding page:
//      map pins (essential: their place is the information) and the map
//      credits' links (inline, in a line of text).
//   3. Reflow (1.4.10): no sideways scroll at 320 CSS px wide, at 320x568 and
//      at 320x200 (1280x800 at 400% zoom).
//   4. Text spacing (1.4.12): with line height 1.5, paragraph spacing 2,
//      letter spacing 0.12 and word spacing 0.16 (times the font size), no
//      text is cut off that wasn't already. Text cut short on purpose at rest
//      (an ellipsis) is listed, not failed; so is the alert card's heading
//      when its button to show the rest is there.
//
//   node scripts/a11y-audit.mjs                  everything; exit 1 on a failure
//   Options: --sizes 1280x800,390x844  --schemes light,dark  --states home,alert
//            --url http://127.0.0.1:3000  --skip-glass  --verbose
//
// The alerts states need the app built with a throwaway
// NEXT_PUBLIC_VAPID_PUBLIC_KEY (any 65-byte P-256 point in base64url, never a
// real key); without one they fail with "state could not be reached".
//
// Needs the app on --url, built and started against the stand-in database
// (scripts/mock-supabase.mjs on port 54321), like scripts/capture-layout.mjs,
// and the demo's stand-in on port 54322 for the forgot-demo state. The
// account-recovery states save accounts on the stand-in, so they run last.
// Map tiles are blocked (the pin-spot check gets a local stand-in tile, see
// scripts/stand-in-tile.mjs), and the place search and reverse lookup are
// stubbed, so nothing here reaches CARTO or Nominatim. Nothing about the network is
// recorded: the output names elements by their classes, never by HTML or URL.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { blockCarto } from "./stand-in-tile.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = dirname(fileURLToPath(import.meta.url));

const SIZES = ["1280x800", "1024x768", "820x1180", "768x1024", "390x844", "360x667", "844x390"];
// Reflow sizes: checked in light mode only (the scheme changes no layout).
const NARROW = ["320x568", "320x200"];
const SCHEMES = ["light", "dark"];
const STATES = [
  "consent",
  "home",
  "map-only",
  "alert",
  "reports-nearby",
  "reports-selected",
  "reports-search",
  "search-results",
  "pick",
  "name",
  "report-form",
  "report-nearby",
  "report-error",
  "settings",
  "settings-places",
  "settings-alerts",
  "settings-general",
  "settings-privacy",
  "profile",
  "policy",
  "clear",
  "delete",
  "login",
  "login-error",
  "save",
  "save-error",
  "rights",
  "rights-details",
  "rights-report",
  "starter",
  // The setup's Account step on a device with no saved account: before the
  // recovery states, which save one.
  "setup-account",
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
  "nokey",
  // Alerts: they need the app built with a throwaway NEXT_PUBLIC_VAPID_PUBLIC_KEY
  // (see the top). The "on" states come last: they turn alerts on.
  "alerts",
  "alerts-refused",
  "alerts-ios",
  "alerts-blocked",
  "alerts-unsupported",
  "alerts-on",
  "alerts-last",
  // The rest of the setup (setup-screen.tsx), opened from Settings. Last: by
  // then an account is saved (setup-saved: "Keep using this account") and
  // alerts are on, so the Alerts step shows the test alert; setup-preview
  // allows location for the rest of the run.
  "setup-saved",
  "setup-location",
  "setup-places",
  "setup-alerts",
  "setup-done",
  "setup-preview",
];

function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}
const list = (value, all) => (value ? value.split(",").filter((v) => all.includes(v)) : all);

const url = option("url", "http://127.0.0.1:3000");
const sizes = list(option("sizes"), [...SIZES, ...NARROW]);
const schemes = list(option("schemes"), SCHEMES);
const states = list(option("states"), STATES);
const verbose = process.argv.includes("--verbose");

// Errors print their first line only: Playwright's call logs can hold
// request headers.
const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
process.on("unhandledRejection", (error) => {
  console.error(firstLine(error));
  process.exit(2);
});

// --- 0. Glass and lamp contrast --------------------------------------------

let glassFailed = false;
if (!process.argv.includes("--skip-glass")) {
  const run = spawnSync(process.execPath, [join(here, "glass-contrast.mjs")], { encoding: "utf8" });
  const summary = run.stdout.trim().split("\n").at(-1);
  glassFailed = run.status !== 0;
  console.log(`Glass and lamp contrast (scripts/glass-contrast.mjs): ${summary}`);
  if (glassFailed) console.log("  FAIL: run scripts/glass-contrast.mjs for the details.");
}

// --- Driving the app (as in scripts/capture-layout.mjs) --------------------

const SEARCH_RESULTS = [
  { display_name: "City Hall, Philadelphia, Pennsylvania", lat: "39.9524", lon: "-75.1636" },
  {
    display_name: "Rittenhouse Square, Philadelphia, Pennsylvania",
    lat: "39.9496",
    lon: "-75.1718",
  },
];

async function guard(page) {
  // Nothing reaches CARTO; the pin-spot check gets a stand-in tile
  // (scripts/stand-in-tile.mjs), so the report form can be checked.
  await blockCarto(page);
  await page.route("**/api/search**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(SEARCH_RESULTS) }),
  );
  await page.route("**/api/reverse**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ label: "Market Street" }) }),
  );
}

async function settle(page) {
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

async function passConsent(page) {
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

async function openApp(page) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".pin-icon", { state: "attached" });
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
  await page.waitForSelector(".modal .settings");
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

// The report form, started at a searched place ("Submit a report" with a
// place in the search box), as the README describes. The map opens on the
// whole country, where a tap can fall outside the places pins can go, and an
// emulated tap on a touch screen doesn't reliably reach the map, so the
// search starts it instead. City Hall is within 200 m of a fixture sighting,
// so the form lists the sightings nearby; Rittenhouse Square has none near.
async function startReportAt(page, onPin, layout) {
  if (layout === "phone") {
    await openReports(page, true);
    await page.click(".panel-tabs button:nth-child(2)");
  }
  await page.fill(".search input", onPin ? "city hall" : "rittenhouse square");
  await page.press(".search input", "Enter");
  await page.waitForSelector(".search-results button");
  await page.locator(".search-results button").nth(onPin ? 0 : 1).click();
  await settle(page);
  // Upright phones: the Reports sheet covers the map and its button.
  if (layout === "phone") await page.click(".rail-home");
  await page.click(".report-button");
  await page.waitForSelector(".modal .report-form");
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
    await page.waitForSelector(".pin-icon", { state: "attached" });
    await page.waitForFunction(() => !document.querySelector(".starter"));
    await settle(page);
    await openForgot(page);
  },
  async key(page) {
    await openSettings(page);
    await page.click('[data-opens="save"]');
    await page.waitForSelector(".account-form");
    await page.fill(".account-form input[autocomplete='username']", newUsername());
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
    await page.getByRole("button", { name: "Random emoji" }).click();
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
    await page.getByRole("button", { name: "Copy" }).click();
    await page.waitForFunction(() => document.querySelector(".copy-block [role=status]")?.textContent);
    await page.getByRole("button", { name: "Done" }).click();
    await page.waitForSelector(".account-form .form-error");
  },
  async nokey(page) {
    const username = await accountWithoutKey();
    await openSettings(page);
    await page.click('[data-opens="login"]');
    await page.waitForSelector(".account-form");
    await page.fill(".account-form input[autocomplete='username']", username);
    await page.fill('.account-form input[type="password"]', PASSWORD);
    await page.click('.account-form button[type="submit"]');
    await page.waitForSelector(".account-form .primary-button:text('Make my recovery key')");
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
  await page.waitForSelector(".pin-icon", { state: "attached" });
}

async function openAlerts(page) {
  await openSettings(page, "alerts");
  await page.click('[data-opens="alerts"]');
  await page.waitForSelector("#alerts-view-title");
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
  await page.waitForFunction(() => /Ready to turn on/.test(document.body.textContent), null, { timeout: 20000 });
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
  },
  async "alerts-last"(page) {
    await alertsOn(page);
    await page.locator("#last-label").locator("xpath=ancestor::label//input").click();
    await page.waitForSelector("#last-title");
  },
};

// The setup, from Settings' "Open setup", moved on to its nth step.
async function openSetup(page, steps = 0) {
  await openSettings(page, "general");
  await page.click('.settings button:text-is("Open setup")');
  await page.waitForSelector('.modal-layer[data-kind="setup"]:not([hidden]) .setup');
  for (let i = 0; i < steps; i++) {
    const before = await page.textContent("[data-setup-heading]");
    await page.click(".setup-actions .primary-button");
    await page.waitForFunction((text) => document.querySelector("[data-setup-heading]")?.textContent !== text, before);
  }
  await page.waitForTimeout(300);
}

const SETUP_STEPS = {
  async "setup-account"(page) {
    await openSetup(page);
  },
  async "setup-create"(page) {
    await openSetup(page);
    await page.click('.setup-choice:has-text("Create an account")');
  },
  async "setup-saved"(page) {
    await openSetup(page);
  },
  async "setup-location"(page) {
    await openSetup(page, 1);
  },
  async "setup-places"(page) {
    await openSetup(page, 2);
  },
  async "setup-alerts"(page) {
    await openSetup(page, 3);
  },
  async "setup-done"(page) {
    await openSetup(page, 4);
  },
  // The map while the setup steps aside: the blue dot, its label and the
  // banner. The pointer rests on the banner, so the setup waits.
  async "setup-preview"(page) {
    await page.context().grantPermissions(["geolocation"], { origin: url });
    await page.context().setGeolocation({ latitude: 39.9526, longitude: -75.1652, accuracy: 20 });
    await openSetup(page, 1);
    await page.click("[data-setup-location]");
    await page.waitForSelector(".pick-banner .primary-button");
    await page.hover(".pick-banner");
    await page.waitForSelector(".my-location-label", { timeout: 20000 });
    await page.waitForTimeout(800);
  },
};

const STEPS = {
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
    await page.click(".panel-tabs button:nth-child(2)");
    await page.waitForSelector(".search-pane", { state: "visible" });
  },
  async "search-results"(page, { layout }) {
    if (layout === "phone") {
      await openReports(page, true);
      await page.click(".panel-tabs button:nth-child(2)");
    }
    await page.fill(".search input", "city hall");
    await page.press(".search input", "Enter");
    await page.waitForSelector(".search-results button");
  },
  async pick(page) {
    await page.click(".report-button");
    await page.waitForSelector(".pick-banner");
  },
  async name(page) {
    await openSettings(page, "places");
    await page.getByRole("button", { name: "Add a place" }).click();
    await page.waitForSelector(".pick-banner");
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
  async delete(page) {
    await openSettings(page, "privacy");
    await page.click('[data-opens="delete"]');
    await page.waitForSelector(".modal .form");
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
    await page.waitForSelector(".modal .rights");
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

// --- The checks, run in the page -------------------------------------------

// Contrast, targets and reflow. Returns { contrast, targets, reflow, counts }.
function inPageChecks() {
  const parse = (text) => {
    if (!text || text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    let m = text.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return { r: p[0] / 255, g: p[1] / 255, b: p[2] / 255, a: p[3] ?? 1 };
    }
    m = text.match(/^color\(srgb ([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 };
    }
    return null;
  };
  const over = (top, bottom) => {
    const ch = (c) => top.a * top[c] + (1 - top.a) * bottom[c];
    return { r: ch("r"), g: ch("g"), b: ch("b"), a: 1 };
  };
  const lum = ({ r, g, b }) => {
    const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const ratio = (fg, bg) => {
    const solid = fg.a < 1 ? over(fg, bg) : fg;
    const [a, b] = [lum(solid), lum(bg)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  };
  const WHITE = { r: 1, g: 1, b: 1, a: 1 };
  const BLACK = { r: 0, g: 0, b: 0, a: 1 };

  const name = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      const cls = typeof e.className === "string" ? e.className.trim().split(/\s+/)[0] : "";
      parts.unshift(cls ? `${e.tagName.toLowerCase()}.${cls}` : e.tagName.toLowerCase());
    }
    return parts.join(" > ") || el.tagName.toLowerCase();
  };
  const shown = (el) => {
    if (!el.getClientRects().length) return false;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || parseFloat(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (el.closest(".visually-hidden, [aria-hidden='true'] .visually-hidden")) return false;
    if (s.clipPath && s.clipPath.startsWith("inset(50%")) return false;
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  // Is el what you see at its own centre (not under a dialog or a sheet)?
  const onTop = (el, rect = el.getBoundingClientRect()) => {
    const x = Math.min(Math.max(rect.left + rect.width / 2, 0), innerWidth - 1);
    const y = Math.min(Math.max(rect.top + rect.height / 2, 0), innerHeight - 1);
    const top = document.elementFromPoint(x, y);
    return Boolean(top && (top === el || el.contains(top) || top.contains(el) || top.closest("label")?.contains(el)));
  };
  const inactive = (el) =>
    Boolean(el.closest("[inert], [aria-disabled='true'], :disabled, fieldset:disabled"));

  // What's behind el: an opaque colour, or { see: "glass" | "map", layers }.
  // Glass (a gradient or backdrop filter on the way) is proved by
  // glass-contrast.mjs. The map is measured over white and over black.
  const backdrop = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (e.classList.contains("leaflet-container") || e.classList.contains("map-shell"))
        return { see: "map", layers };
      if (e.classList.contains("lava") || e.querySelector(":scope > .lava")) {
        const bg = parse(s.backgroundColor);
        if (!bg || bg.a < 1) return { see: "glass" };
      }
      const filter = s.backdropFilter || s.webkitBackdropFilter;
      if ((filter && filter !== "none") || (s.backgroundImage !== "none" && !s.backgroundImage.startsWith("url(")))
        return { see: "glass" };
      const bg = parse(s.backgroundColor);
      if (bg === null) return { see: "glass" };
      if (bg.a > 0) layers.push(bg);
      if (bg.a >= 1) break;
    }
    let color = layers.length && layers.at(-1).a >= 1 ? layers.at(-1) : null;
    if (!color) return { see: "map", layers };
    for (let i = layers.length - 2; i >= 0; i--) color = over(layers[i], color);
    return { color };
  };
  const ratios = (fg, back) => {
    if (back.color) return [ratio(fg, back.color)];
    const flat = (base) => back.layers.reduceRight((c, layer) => over(layer, c), base);
    return [ratio(fg, flat(WHITE)), ratio(fg, flat(BLACK))];
  };

  const contrast = [];
  const counts = { text: 0, icon: 0, edge: 0, glass: 0, targets: 0 };
  const report = (kind, el, value, need, extra) =>
    contrast.push({ kind, at: name(el), value: Math.round(value * 100) / 100, need, extra });

  // Text: every element with its own visible text.
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const el = node.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    if (el.closest("script, style, noscript, svg, .visually-hidden")) continue;
    if (!shown(el) || inactive(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1 || !onTop(el, rect)) continue;
    const s = getComputedStyle(el);
    const fg = parse(s.color);
    if (!fg) continue;
    const back = backdrop(el);
    if (back.see === "glass") {
      counts.glass++;
      continue;
    }
    counts.text++;
    const size = parseFloat(s.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    const value = Math.min(...ratios({ ...fg, a: fg.a * parseFloat(s.opacity) }, back));
    if (value < need) report("text", el, value, need, back.color ? "" : "over the map");
  }

  // Icons: SVGs in controls and the status chips and dots.
  for (const svg of document.querySelectorAll("svg")) {
    // Icons that carry meaning: the only content of a control, or a status
    // or place chip. An icon beside a control's words is decoration.
    const chip = svg.closest(".row-icon, .list-empty-icon, .place-icon, .rights-card-icon");
    const control = svg.closest("button, a");
    const words = control
      ? [...control.childNodes].some((n) => (n.nodeType === 3 ? n.textContent.trim() : n.matches?.(":not(svg):not(.visually-hidden)") && n.textContent.trim()))
      : false;
    if (!chip && (!control || words)) continue;
    if (!shown(svg) || inactive(svg) || !onTop(svg)) continue;
    if (svg.closest(".leaflet-marker-icon, .leaflet-container .leaflet-pane")) continue;
    const shape = svg.querySelector("path, circle, rect");
    const ss = shape ? getComputedStyle(shape) : null;
    const paint =
      ss && ss.stroke !== "none" && parse(ss.stroke)?.a ? ss.stroke : ss && ss.fill !== "none" ? ss.fill : getComputedStyle(svg).color;
    const fg = parse(paint) ?? parse(getComputedStyle(svg).color);
    const back = backdrop(svg.parentElement);
    if (!fg || back.see === "glass") {
      counts.glass++;
      continue;
    }
    counts.icon++;
    const value = Math.min(...ratios(fg, back));
    if (value < 3) report("icon", svg, value, 3, back.color ? "" : "over the map");
  }
  for (const dot of document.querySelectorAll(".stat-dot")) {
    if (!shown(dot) || !onTop(dot)) continue;
    const back = backdrop(dot.parentElement);
    if (back.see === "glass") {
      counts.glass++;
      continue;
    }
    counts.icon++;
    const value = Math.min(...ratios(parse(getComputedStyle(dot).backgroundColor), back));
    if (value < 3) report("icon", dot, value, 3);
  }

  // Edges of text boxes, choice cards, the search box and the switch (not the
  // Alerts distance slider, which has no box: its filled track and thumb
  // measured 3.11:1, its empty track 14.6:1, on the dark dialog): an
  // edge (border or shadow) or the box's own fill must reach 3:1 against
  // what's around it.
  const edgeColors = (s) => {
    const out = [];
    for (const side of ["Top", "Right", "Bottom", "Left"]) {
      if (parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== "none") {
        const c = parse(s[`border${side}Color`]);
        if (c?.a) out.push(c);
      }
    }
    if (s.boxShadow !== "none") {
      for (const part of s.boxShadow.split(/,(?![^(]*\))/)) {
        const color = part.match(/(rgba?\([^)]*\)|color\([^)]*\))/)?.[1];
        const lengths = part.replace(/(rgba?\([^)]*\)|color\([^)]*\))/, "").match(/-?[\d.]+px/g) ?? [];
        const spread = parseFloat(lengths[3] ?? "0");
        if (color && spread > 0) {
          const c = parse(color);
          if (c?.a) out.push(c);
        }
      }
    }
    return out;
  };
  const fields = document.querySelectorAll(
    'input:not([type="radio"]):not([type="checkbox"]):not([type="range"]):not([type="hidden"]), textarea, select, .report-form .choice, .search-field, .switch-track',
  );
  for (const field of fields) {
    if (!shown(field) || inactive(field) || !onTop(field)) continue;
    if (field.closest(".search-field") && field !== field.closest(".search-field")) continue;
    const around = backdrop(field.parentElement);
    if (around.see === "glass") {
      counts.glass++;
      continue;
    }
    counts.edge++;
    const s = getComputedStyle(field);
    const fill = parse(s.backgroundColor);
    const candidates = [...edgeColors(s)];
    if (fill?.a) candidates.push(fill);
    const best = candidates.length ? Math.max(...candidates.map((c) => Math.min(...ratios(c, around)))) : 1;
    if (best < 3) report("edge", field, best, 3, around.color ? "" : "over the map");
  }

  // Targets (2.5.8).
  const targets = [];
  const candidates = document.querySelectorAll(
    'a[href], button, input:not([type="hidden"]), textarea, select, [role="button"], [role="switch"], [role="tab"], [tabindex]:not([tabindex="-1"])',
  );
  for (const el of candidates) {
    if (inactive(el)) continue;
    if (el.matches(".leaflet-marker-icon, .leaflet-container, .consent-text, .skip-link:not(:focus)")) continue;
    // Map credits: links inside a line of text (the inline exception).
    if (el.closest(".leaflet-control-attribution")) continue;
    let rect = el.getBoundingClientRect();
    // A field inside its label: the label takes the tap too.
    const label = el.closest("label");
    if (label && el.matches("input, textarea, select")) {
      const l = label.getBoundingClientRect();
      if (getComputedStyle(el).opacity === "0" || el.closest(".switch")) rect = l;
      else
        rect = new DOMRect(
          Math.min(rect.left, l.left),
          Math.min(rect.top, l.top),
          Math.max(rect.right, l.right) - Math.min(rect.left, l.left),
          Math.max(rect.bottom, l.bottom) - Math.min(rect.top, l.top),
        );
    }
    const probe = label && getComputedStyle(el).opacity === "0" ? label : el;
    if (!shown(probe) || !onTop(probe, rect)) continue;
    // Inline: a link or button in a sentence (a <p> with other text).
    const sentence = el.closest("p, li");
    const inline =
      el.matches("a, button") &&
      sentence &&
      sentence.textContent.trim().length > el.textContent.trim().length + 3 &&
      getComputedStyle(el).display.startsWith("inline");
    targets.push({ el, rect, inline });
  }
  counts.targets = targets.length;
  const small = targets.filter((t) => !t.inline && (t.rect.width < 23.95 || t.rect.height < 23.95));
  const centre = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const circleHitsRect = (c, r) => {
    const x = Math.max(r.left, Math.min(c.x, r.right));
    const y = Math.max(r.top, Math.min(c.y, r.bottom));
    return Math.hypot(c.x - x, c.y - y) < 12 - 0.01;
  };
  const targetFails = [];
  for (const t of small) {
    const c = centre(t.rect);
    const clash = targets.find((o) => {
      if (o === t || o.el.contains(t.el) || t.el.contains(o.el)) return false;
      if (circleHitsRect(c, o.rect)) return true;
      const isSmall = small.includes(o);
      return isSmall && Math.hypot(c.x - centre(o.rect).x, c.y - centre(o.rect).y) < 24 - 0.01;
    });
    targetFails.push({
      at: name(t.el),
      size: `${Math.round(t.rect.width * 10) / 10}x${Math.round(t.rect.height * 10) / 10}`,
      spaced: !clash,
      clash: clash ? `${name(clash.el)} [${clash.el.tagName} ${Math.round(clash.rect.width)}x${Math.round(clash.rect.height)}]` : "",
    });
  }

  // Reflow: the page and every scroll box with sideways overflow.
  const reflow = [];
  const doc = document.scrollingElement;
  if (doc.scrollWidth > innerWidth + 1) reflow.push(`page ${doc.scrollWidth}px wide in ${innerWidth}px`);
  for (const el of document.querySelectorAll("body *")) {
    if (el.closest(".leaflet-container")) continue;
    const s = getComputedStyle(el);
    if (!["auto", "scroll"].includes(s.overflowX)) continue;
    if (el.scrollWidth > el.clientWidth + 1 && shown(el))
      reflow.push(`${name(el)} scrolls sideways (${el.scrollWidth}px in ${el.clientWidth}px)`);
  }

  return { contrast, small: targetFails, reflow, counts };
}

// Text that is cut off by its own box or by a box around it that doesn't
// scroll. Returns { key: description } for every cut-off text element.
function clippedText() {
  const out = {};
  const name = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      const cls = typeof e.className === "string" ? e.className.trim().split(/\s+/)[0] : "";
      parts.unshift(cls ? `${e.tagName.toLowerCase()}.${cls}` : e.tagName.toLowerCase());
    }
    return parts.join(" > ");
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const done = new Set();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const el = node.parentElement;
    if (!el || done.has(el) || el.closest("script, style, svg, .visually-hidden, .skip-link:not(:focus), .leaflet-container")) continue;
    done.add(el);
    if (!el.getClientRects().length || getComputedStyle(el).visibility === "hidden") continue;
    if (el.closest("[inert]")) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    if (text.width < 1) continue;
    // Cut short with a button that shows the rest (the alert card's
    // heading): nothing is lost.
    if (el.closest(".detail-head")?.querySelector('.detail-title-toggle[aria-expanded="false"]')) continue;
    // Its own box: an ellipsis or a line clamp.
    const own = getComputedStyle(el);
    if (["hidden", "clip"].includes(own.overflowX) || ["hidden", "clip"].includes(own.overflowY)) {
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
        out[`${name(el)}|${node.textContent.trim().slice(0, 24)}`] = "cut off by its own box";
        continue;
      }
    }
    // A box around it that hides what spills over and doesn't scroll. Text
    // in a box that scrolls can be scrolled into that box's view, so past a
    // scrolling box only the part inside it counts (Settings' section scrolls
    // inside a dialog that hides what spills over its rounded corners).
    const at = { left: text.left, right: text.right, top: text.top, bottom: text.bottom };
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      const hides = (v) => v === "hidden" || v === "clip";
      const scrolls = (v) => v === "auto" || v === "scroll";
      if (scrolls(s.overflowX) || scrolls(s.overflowY)) {
        const box = a.getBoundingClientRect();
        if (scrolls(s.overflowX)) {
          at.left = Math.max(at.left, box.left);
          at.right = Math.min(at.right, box.right);
        }
        if (scrolls(s.overflowY)) {
          at.top = Math.max(at.top, box.top);
          at.bottom = Math.min(at.bottom, box.bottom);
        }
        continue;
      }
      if (!hides(s.overflowX) && !hides(s.overflowY)) continue;
      const box = a.getBoundingClientRect();
      const cut =
        (hides(s.overflowX) && (at.left < box.left - 1 || at.right > box.right + 1)) ||
        (hides(s.overflowY) && (at.top < box.top - 1 || at.bottom > box.bottom + 1));
      if (cut) out[`${name(el)}|${node.textContent.trim().slice(0, 24)}`] = `cut off by ${name(a)}`;
      break;
    }
  }
  return out;
}

// Phones: text a person reads is at least 16px (the rule in app/globals.css).
// Its exceptions there: the tab labels and the map's credits.
function smallText() {
  const out = [];
  const name = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      const cls = typeof e.className === "string" ? e.className.trim().split(/\s+/)[0] : "";
      parts.unshift(cls ? `${e.tagName.toLowerCase()}.${cls}` : e.tagName.toLowerCase());
    }
    return parts.join(" > ");
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const done = new Set();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const el = node.parentElement;
    if (!el || done.has(el)) continue;
    done.add(el);
    if (el.closest("script, style, svg, .visually-hidden, [inert], .leaflet-control-attribution, .rail, .panel-tabs, .skip-link:not(:focus)")) continue;
    if (!el.getClientRects().length || getComputedStyle(el).visibility === "hidden") continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 15.95) out.push({ at: name(el), size: Math.round(size * 10) / 10, dialog: Boolean(el.closest(".modal-layer")) });
  }
  return out;
}

const SPACING = `
  *:not(.leaflet-container):not(.leaflet-container *) {
    line-height: 1.5 !important;
    letter-spacing: 0.12em !important;
    word-spacing: 0.16em !important;
  }
  p { margin-bottom: 2em !important; }
`;

// --- Running ---------------------------------------------------------------

const problems = [];
const notes = new Map();
const totals = { states: 0, text: 0, icon: 0, edge: 0, glass: 0, targets: 0 };

async function audit(page, where, layout) {
  await settle(page);
  totals.states++;
  const note = (text) => {
    if (!notes.has(text)) notes.set(text, where);
  };
  if (layout === "phone") {
    for (const t of await page.evaluate(smallText)) {
      // In dialogs and pages (Settings, the forms): a failure. Elsewhere
      // listed, so a later pass can look at it.
      if (t.dialog) problems.push(`${where}: phone text ${t.size}px (needs 16px) ${t.at}`);
      else note(`phone text ${t.size}px ${t.at}`);
    }
  }
  const result = await page.evaluate(inPageChecks);
  for (const key of ["text", "icon", "edge", "glass", "targets"]) totals[key] += result.counts[key];
  for (const c of result.contrast)
    problems.push(`${where}: contrast ${c.kind} ${c.value}:1 (needs ${c.need}:1) ${c.at}${c.extra ? `, ${c.extra}` : ""}`);
  for (const t of result.small) {
    if (t.spaced) note(`target ${t.at} ${t.size}, spaced (2.5.8 spacing exception)`);
    else problems.push(`${where}: target ${t.size} ${t.at}, its 24px circle touches ${t.clash}`);
  }
  for (const r of result.reflow) {
    if (where.includes(" 320x")) problems.push(`${where}: reflow: ${r}`);
    else note(`reflow: ${r}`);
  }

  // Text spacing.
  const before = await page.evaluate(clippedText);
  const style = await page.addStyleTag({ content: SPACING });
  // Long enough for the alert card to notice its heading is cut short.
  await page.waitForTimeout(400);
  const after = await page.evaluate(clippedText);
  await style.evaluate((node) => node.remove());
  for (const [key, how] of Object.entries(after)) {
    if (!(key in before))
      problems.push(`${where}: text spacing cuts off "${key.split("|")[1]}" (${key.split("|")[0]}, ${how})`);
  }
  for (const [key, how] of Object.entries(before))
    note(`cut short at rest: "${key.split("|")[1]}…" ${key.split("|")[0]} (${how})`);
}

async function auditSize(browser, size, scheme) {
  const [width, height] = size.split("x").map(Number);
  // The app's phone layout (app/globals.css), known before the map loads.
  const sizeLayout = width < 768 || (width < 1280 && height < 500) ? "phone" : "wide";
  const contextOptions = {
    viewport: { width, height },
    deviceScaleFactor: 1,
    colorScheme: scheme,
    hasTouch: width < 1280,
    timezoneId: "UTC",
    locale: "en-US",
  };
  const context = await browser.newContext(contextOptions);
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
  const page = await context.newPage();
  await guard(page);
  page.on("pageerror", (error) => console.error(`  ${size} ${scheme}: page error: ${firstLine(error)}`));

  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".consent-card");
  if (states.includes("consent")) await audit(page, `${size} ${scheme} consent`, sizeLayout);
  await passConsent(page);
  await page.waitForSelector(".pin-icon", { state: "attached" });
  const layout = await page.evaluate(
    () => getComputedStyle(document.documentElement).getPropertyValue("--layout").trim() || "desktop",
  );
  const compact = layout !== "desktop";

  for (const state of states) {
    if (state === "consent" || state === "starter") continue;
    await openApp(page);
    try {
      if ((await STEPS[state](page, { layout, compact })) === false) continue;
      await audit(page, `${size} ${scheme} ${state}`, sizeLayout);
    } catch (error) {
      problems.push(`${size} ${scheme} ${state}: state could not be reached (${firstLine(error)})`);
      // A picture of where it stopped, for finding out why (outside the repo).
      if (process.env.A11Y_FAILURE_SHOTS) {
        await page
          .screenshot({ path: join(process.env.A11Y_FAILURE_SHOTS, `${size}-${scheme}-${state}.png`) })
          .catch(() => {});
      }
    }
  }
  const storage = await context.storageState();
  await context.close();

  if (states.includes("starter")) {
    const policy = storage.origins
      .flatMap((o) => o.localStorage)
      .find((item) => item.name === "icepik.policy-version");
    const starter = await browser.newContext(contextOptions);
    await starter.addInitScript(
      ({ version }) => {
        localStorage.setItem("icepik.policy-version", version);
        localStorage.setItem("icepik.location", "denied");
        localStorage.setItem("icepik.setup", "done");
        localStorage.setItem("icepik.demo.setup", "done");
      },
      { version: policy?.value ?? "" },
    );
    const sp = await starter.newPage();
    await guard(sp);
    await sp.route("**/auth/v1/signup**", () => {});
    await sp.goto(url, { waitUntil: "domcontentloaded" });
    await sp.waitForSelector(".starter");
    await audit(sp, `${size} ${scheme} starter`, sizeLayout);
    await starter.close();
  }
}

for (const [name, target] of [
  ["app", url],
  ["stand-in database", "http://127.0.0.1:54321/rest/v1/sightings"],
]) {
  try {
    await fetch(target);
  } catch {
    console.error(`The ${name} isn't running on ${target}. See the top of this file.`);
    process.exit(2);
  }
}

const browser = await chromium.launch();
const jobs = sizes.flatMap((size) =>
  (NARROW.includes(size) ? schemes.slice(0, 1) : schemes).map((scheme) => [size, scheme]),
);
const queue = [...jobs];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      await auditSize(browser, ...job);
      console.log(`checked ${job[0]} ${job[1]}`);
    }
  }),
);
await browser.close();

console.log(
  `\n${totals.states} screen states: ${totals.text} text elements, ${totals.icon} icons and ` +
    `${totals.edge} field edges measured on opaque surfaces (${totals.glass} on glass, ` +
    `proved by glass-contrast.mjs); ${totals.targets} pointer targets.`,
);
if (notes.size && verbose) {
  console.log(`\nNotes (not failures):`);
  for (const [note, where] of notes) console.log(`  ${note}  [first seen: ${where}]`);
} else if (notes.size) {
  console.log(`${notes.size} notes (not failures); --verbose lists them.`);
}
if (problems.length || glassFailed) {
  console.log(`\n${problems.length + (glassFailed ? 1 : 0)} failure(s):`);
  for (const line of problems) console.log(`  ${line}`);
  process.exit(1);
}
console.log("\nNo failures.");
