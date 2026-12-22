// The phone home screen and the icons in WebKit, the engine of iPhones.
//   PLAYWRIGHT_BROWSERS_PATH=<folder with webkit> ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node webkit-check.mjs <out folder>
// (npx playwright install webkit, and install-deps webkit, outside the repo.)
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { goTo, openContext, openMap, webkit } from "./lib/open.mjs";

const out = resolve(process.argv[2]);
mkdirSync(out, { recursive: true });
const browser = await webkit.launch();
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
console.log(`WebKit ${browser.version()}`);
for (const theme of ["dark", "light"])
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const context = await openContext(browser, { size: "phone", theme, scale: 2, reducedMotion });
    const errors = [];
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(String(error.message).split("\n")[0]));
    await page.close();
    const app = await openMap(context);
    const calm = reducedMotion === "reduce";
    const label = `${theme}${calm ? ", reduced motion" : ""}`;
    if (!calm) await app.screenshot({ path: join(out, `webkit-home-${theme}.png`) });
    check(`${label}: home shows its search, tabs, pins and map buttons`, await app.evaluate(() => [".search-field", ".rail", ".pin-icon", ".leaflet-container"].every((s) => document.querySelector(s)?.getClientRects().length)));
    check(`${label}: the page doesn't scroll sideways`, await app.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth));
    // The Reports icon on its way: a part of the way in the middle, all of it at the end.
    const read = () =>
      app.evaluate(() => {
        const icon = document.querySelector(".rail-reports .icon");
        const grow = icon.querySelector(".morph-grow");
        return { width: parseFloat(getComputedStyle(grow).strokeWidth), solid: parseFloat(getComputedStyle(icon.querySelector(".morph-solid")).opacity) };
      });
    const rest = await read();
    await app.evaluate(() => document.querySelector(".rail-reports").setAttribute("data-icon-on", ""));
    const seen = [];
    const from = Date.now();
    while (Date.now() - from < 700) seen.push(await read());
    const end = seen.at(-1);
    if (calm) check(`${label}: the icon fades, and nothing grows`, seen.every((s) => s.width === rest.width) && seen.some((s) => s.solid > 0.02 && s.solid < 0.98) && end.solid === 1);
    else check(`${label}: the icon fills from its edge`, seen.some((s) => s.width > rest.width * 1.15 && s.width < end.width * 0.9) && end.solid === 1 && end.width > rest.width, `${rest.width} to ${end.width}`);
    if (!calm) await app.locator(".rail-reports").screenshot({ path: join(out, `webkit-reports-icon-${theme}.png`) });
    await app.evaluate(() => document.querySelector(".rail-reports").removeAttribute("data-icon-on"));
    await goTo(app, "alert").catch((error) => errors.push(String(error.message).split("\n")[0]));
    if (!calm) await app.screenshot({ path: join(out, `webkit-alert-${theme}.png`) });
    check(`${label}: no page errors, and an alert card opens`, !errors.length && (await app.locator(".detail-card").count()) === 1, errors[0]);
    await context.close();
  }
await browser.close();
console.log(failed ? `${failed} FAILED` : "all pass");
process.exit(failed ? 1 : 0);
