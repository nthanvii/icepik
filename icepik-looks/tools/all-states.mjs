// Every screen the checks know, plus empty, failed and loading, in both modes.
//   ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node all-states.mjs <folder> <phone|desktop>
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { app, chromium, layoutOf, openContext, openMap } from "./lib/open.mjs";
const [out, size] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const browser = await chromium.launch(); let bad = 0;
const names = [...Object.keys(app.STEPS).filter((n) => !/demo$/.test(n)), "x-empty", "x-error", "x-loading", "x-noresults", "x-consent", "x-splash"];
const from = process.argv[4]; const skip = new Set(existsSync(out) ? readdirSync(out).map((f) => f.replace(".png", "")) : []);
const jobs = names.flatMap((n) => ["light", "dark"].map((theme) => [n, theme])).filter(([n, theme]) => from !== "missing" || !skip.has(`${n}-${theme}`));
const extra = {
  "x-empty": (c) => c.route("**/rest/v1/sightings**", (r) => r.fulfill({ contentType: "application/json", body: "[]" })),
  "x-error": (c) => c.route("**/rest/v1/sightings**", (r) => r.fulfill({ status: 500, contentType: "application/json", body: "{}" })),
  "x-loading": (c) => c.route("**/rest/v1/sightings**", () => {}),
};
async function one([n, theme]) {
  const context = await openContext(browser, { size, theme, scale: 1 });
  try {
    if (extra[n]) {
      await extra[n](context); const page = await context.newPage(); await page.goto(app.url, { waitUntil: "domcontentloaded" }); await page.waitForSelector(".map-shell"); await page.waitForTimeout(1200);
      const { compact } = await layoutOf(page); if (compact) await page.click(".rail-reports"); await page.waitForTimeout(700); await page.screenshot({ path: join(out, `${n}-${theme}.png`) });
    } else if (n === "x-consent" || n === "x-splash") {
      const c = await browser.newContext({ viewport: size === "phone" ? { width: 390, height: 844 } : { width: 1280, height: 800 }, colorScheme: theme }); await c.route("**/*cartocdn.com/**", (r) => r.abort());
      const page = await c.newPage(); if (n === "x-splash") await c.route("**/_next/static/**/*.js", () => {}); await page.goto(app.url, { waitUntil: "commit" }); await page.waitForTimeout(n === "x-splash" ? 900 : 1800); await page.screenshot({ path: join(out, `${n}-${theme}.png`) }); await c.close();
    } else if (n === "x-noresults") {
      const page = await openMap(context); await page.route("**/api/search**", (r) => r.fulfill({ contentType: "application/json", body: "[]" })); await page.fill(".search input", "zzzz"); await page.press(".search input", "Enter"); await page.waitForTimeout(700); await page.screenshot({ path: join(out, `${n}-${theme}.png`) });
    } else {
      const page = await openMap(context); const ok = await app.STEPS[n](page, await layoutOf(page)); if (ok === false) return; await app.settle(page); await page.waitForTimeout(500); await page.screenshot({ path: join(out, `${n}-${theme}.png`) });
    }
  } catch (e) { bad++; console.log(`${n} ${theme}: ${String(e.message).split("\n")[0]}`); } finally { await context.close(); }
}
await Promise.all([0, 1, 2, 3].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await one(j); }));
await browser.close(); console.log(bad ? `${bad} FAILED` : "all taken");
