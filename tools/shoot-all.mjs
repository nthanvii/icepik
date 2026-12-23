// Every screen, in light and dark. Like all-states.mjs, but the screens that
// need an earlier one (a saved account, photos, alerts on) are walked in
// order in one browser, so none is missed. Adds screens the checks don't have.
//   ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node shoot-all.mjs <folder> <phone|desktop|WxH> [--only a,b] [--scale 2] [--themes light,dark]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { app, chromium, layoutOf, openContext, openMap, tiles } from "./lib/open.mjs";
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const [out, sizeArg] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const size = /x/.test(sizeArg) ? sizeArg.split("x").map(Number) : sizeArg;
const phone = size === "phone" || (Array.isArray(size) && size[0] < 768);
const scale = Number(arg("scale", phone ? 2 : 1));
const only = arg("only", "")?.split(",").filter(Boolean);
const themes = arg("themes", "light,dark").split(",");
const want = (n) => !only.length || only.includes(n);
const S = app.STEPS;
const browser = await chromium.launch();
let bad = 0;
const shot = async (page, n, theme) => {
  await page.mouse.move(1, 1).catch(() => {});
  await app.settle(page); await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, `${n}-${theme}.png`) });
};
const fail = (n, theme, e) => { bad++; console.log(`${n} ${theme}: ${String(e.message).split("\n")[0]}`); };

// Screens reached from a fresh start, each in its own browser.
const FRESH = ["home", "map-only", "alert", "card-photos", "photo-viewer", "reports-nearby", "reports-selected", "reports-search", "search-results", "pick", "name", "report-form", "report-nearby", "report-error", "report-check",
  "settings", "settings-places", "settings-alerts", "settings-general", "settings-privacy", "profile", "policy", "clear", "delete", "login", "login-error", "save", "save-error", "rights", "rights-details", "rights-report",
  "setup-theme", "setup-account", "setup-create", "setup-location", "setup-places", "setup-done", "setup-preview", "forgot", "forgot-error"];
const cardFor = async (page, compact) => { if (compact) await page.click(".rail-reports"); await page.click(".report-list .report-row"); await page.waitForSelector(".detail-card"); };
// Screens the checks don't have.
const MORE = {
  "y-card-vote": { extra: {}, geo: "at", step: async (page, l) => { await cardFor(page, l.compact); await page.waitForSelector(".vote-row"); } },
  "y-card-nolocation": { locate: false, step: async (page, l) => { await cardFor(page, l.compact); } },
  "y-list-bottom": { step: async (page, l) => { if (l.compact) await page.click(".rail-reports"); await page.waitForSelector(".report-row"); await page.evaluate(() => { for (const e of document.querySelectorAll(".panel, .panel *")) e.scrollTop = 99999; }); } },
  "y-list-places": { places: true, step: async (page, l) => { if (l.compact) await page.click(".rail-reports"); await page.waitForSelector(".report-row"); await page.evaluate(() => { for (const e of document.querySelectorAll(".panel, .panel *")) e.scrollTop = 99999; }); } },
  "y-settings-places-set": { places: true, step: async (page) => S["settings-places"](page) },
  "y-setup-login": { step: async (page) => { await S["setup-account"](page); await page.locator(".setup-choice").nth(1).click(); } },
  "y-setup-places-set": { places: true, step: async (page) => S["setup-places"](page) },
  "y-report-details": { step: async (page, l) => { await S["report-form"](page, l); await page.click(".add-details").catch(() => {}); } },
  "y-settings-list": { step: async (page, l) => { await S.settings(page); if (l.compact) { await page.locator(".settings .back-link, .settings button").first().click(); await page.waitForTimeout(400); } } },
};
const net = {
  "x-empty": (c) => c.route("**/rest/v1/sightings**", (r) => r.fulfill({ contentType: "application/json", body: "[]" })),
  "x-error": (c) => c.route("**/rest/v1/sightings**", (r) => r.fulfill({ status: 500, contentType: "application/json", body: "{}" })),
  "x-loading": (c) => c.route("**/rest/v1/sightings**", () => {}),
};
const placesInit = () => { localStorage.setItem("icepik.places", JSON.stringify({ home: { lat: 39.9612, lng: -75.1588 } })); localStorage.setItem("icepik.custom-places", JSON.stringify([{ id: "place-clinic", name: "Clinic", lat: 39.9405, lng: -75.1503 }])); };
async function fresh(n, theme) {
  if (n === "x-consent" || n === "x-splash") {
    const c = await browser.newContext({ viewport: size === "phone" ? { width: 390, height: 844 } : size === "desktop" ? { width: 1280, height: 800 } : { width: size[0], height: size[1] }, deviceScaleFactor: scale, colorScheme: theme, proxy: { server: "http://127.0.0.1:9", bypass: "127.0.0.1,localhost" } });
    const page = await c.newPage(); if (n === "x-splash") await c.route("**/_next/static/**/*.js", () => {});
    await page.goto(app.url, { waitUntil: "commit" }); await page.waitForTimeout(n === "x-splash" ? 900 : 1800); await page.screenshot({ path: join(out, `${n}-${theme}.png`) }); return c.close();
  }
  const more = MORE[n];
  const context = await openContext(browser, { size, theme, scale, locate: more?.locate !== false });
  try {
    if (more?.places) await context.addInitScript(placesInit);
    if (net[n]) {
      await net[n](context); const page = await context.newPage(); await page.goto(app.url, { waitUntil: "domcontentloaded" }); await page.waitForSelector(".map-shell"); await page.waitForTimeout(1200);
      if ((await layoutOf(page)).compact) await page.click(".rail-reports"); await page.waitForTimeout(700); return await shot(page, n, theme);
    }
    const page = await openMap(context); const l = await layoutOf(page);
    if (n === "x-noresults") { if (l.compact) { await page.click(".rail-reports"); await page.click(".panel-tabs button:nth-child(2)", { timeout: 500 }).catch(() => {}); } await page.route("**/api/search**", (r) => r.fulfill({ contentType: "application/json", body: "[]" })); await page.fill(".search input", "zzzz"); await page.press(".search input", "Enter"); await page.waitForTimeout(700); return await shot(page, n, theme); }
    if (more?.geo === "at") {
      // Stand next to the first report, so the vote buttons show.
      const near = await page.evaluate(() => 0); void near;
      await context.setGeolocation({ latitude: 39.9526, longitude: -75.1652, accuracy: 20 });
    }
    const ok = await (more ? more.step(page, l) : S[n](page, l)); if (ok === false) return;
    await tiles(page); await shot(page, n, theme);
  } catch (e) { fail(n, theme, e); } finally { await context.close(); }
}
const jobs = [...FRESH, ...Object.keys(MORE), ...Object.keys(net), "x-noresults", "x-consent", "x-splash"].filter(want).flatMap((n) => themes.map((t) => [n, t]));
await Promise.all([0, 1, 2, 3].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await fresh(...j).catch((e) => fail(j[0], j[1], e)); }));

// Screens that need the ones before them.
const CHAINS = [
  ["key", "settings-saved", "profile-saved", "profile-emoji", "newkey", "newkey-error", "key-error", "report-photos-wait", "report-photos", "report-photo-viewer", "report-photo-cover", "z-delete-saved", "nokey"],
  ["alerts", "alerts-refused", "alerts-ios", "alerts-blocked", "alerts-unsupported", "alerts-on", "alerts-last", "setup-alerts"],
  ["y-mine", "y-mine-delete", "y-mine-row", "y-posted"],
];
// Posts a report and keeps it: the poster's own card, row and message.
const post = async (page, l) => { await S["report-form"](page, l); await page.locator(".modal .choice").first().click(); await page.click(".report-submit"); if (l.layout === "phone") await page.click(".post-check .primary-button"); await page.waitForSelector(".modal .report-form", { state: "detached" }); await page.waitForTimeout(700); };
const OWN = {
  "z-delete-saved": async (page) => S.delete(page),
  "y-posted": async (page, l) => post(page, l),
  "y-mine": async (page, l) => { await post(page, l); if (!(await page.locator(".detail-card").count())) await page.locator(".pin-icon").first().click(); await page.waitForSelector(".detail-card"); await page.locator(".notice button, .map-notice button").first().click({ timeout: 1500 }).catch(() => {}); },
  "y-mine-delete": async (page, l) => { if (l.compact) await page.click(".rail-reports"); await page.locator(".report-row").filter({ hasText: /your post/i }).first().click(); await page.locator(".detail-footer .secondary-button").click(); },
  "y-mine-row": async (page, l) => { if (l.compact) await page.click(".rail-reports"); await page.waitForSelector(".report-row"); },
};
async function chain(list, theme) {
  const last = Math.max(...list.map((n, i) => (want(n) ? i : -1))); if (last < 0) return;
  const context = await openContext(browser, { size, theme, scale, locate: false });
  await app.installInitScripts(context);
  const page = await openMap(context);
  for (const n of list.slice(0, last + 1)) {
    // Only what later screens need, when some are asked for.
    if (!want(n) && !["key", "alerts-on", "y-mine"].includes(n)) continue;
    try { await openAgain(page); const l = await layoutOf(page); if ((await (OWN[n] ?? S[n])(page, l)) === false) continue; if (want(n)) await shot(page, n, theme); } catch (e) { fail(n, theme, e); }
  }
  await context.close();
}
async function openAgain(page) { await page.goto(app.url, { waitUntil: "domcontentloaded" }); await page.waitForSelector(".pin-icon", { state: "attached" }); await page.waitForFunction(() => !document.querySelector(".starter")); await tiles(page); await app.settle(page); }
const chains = CHAINS.flatMap((c) => themes.map((t) => [c, t]));
await Promise.all([0, 1, 2].map(async () => { for (let j = chains.shift(); j; j = chains.shift()) await chain(...j).catch((e) => fail("chain", j[1], e)); }));
await browser.close(); console.log(bad ? `${bad} FAILED` : "all taken");
