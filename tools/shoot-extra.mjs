// Pictures of moments shoot-all.mjs doesn't have, for the review page: phone, light.
//   ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node shoot-extra.mjs <folder>
import { mkdirSync } from "node:fs";
import { app, chromium, layoutOf, openContext, openMap } from "./lib/open.mjs";
const S = app.STEPS, out = process.argv[2]; mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const only = process.argv[3]?.split(",");
async function one(name, fn) {
  if (only && !only.includes(name)) return;
  const c = await openContext(browser, { size: "phone", theme: "light", scale: 2, locate: false });
  try { await app.installInitScripts(c).catch(() => {}); const page = await openMap(c); await fn(page, await layoutOf(page)); await app.settle(page); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${name}-light.png` }); console.log("ok", name); }
  catch (e) { console.log("FAILED", name, String(e.message).split("\n")[0]); } await c.close();
}
await one("e-photo-two", async (page, l) => { await S.key(page, l); await page.goto(app.url); await page.waitForSelector(".pin-icon", { state: "attached" }); await S["report-photo-viewer"](page, l); await page.click("dialog.photo-viewer[open] .cover-actions .primary-button"); await page.waitForFunction(() => document.querySelector("dialog.photo-viewer[open] h2")?.textContent.startsWith("Photo 2 ")); });
await one("e-username-left", async (page, l) => { await S.save(page, l); await page.locator('.account-form input[autocomplete="username"]').fill("Bad Name!"); await page.keyboard.press("Tab"); });
await one("e-key-left", async (page, l) => { await S.forgot(page, l); await page.locator('.account-form input[autocomplete="off"]').fill("1234"); await page.keyboard.press("Tab"); });
await one("e-counter", async (page, l) => { await S["report-form"](page, l); await page.click(".add-details").catch(() => {}); await page.locator(".report-form textarea").fill("Two cars without markings are parked at the corner. People in vests are talking to drivers. ".repeat(3).slice(0, 262)); });
await one("e-keep", async (page, l) => { await S.key(page, l); await page.goto(app.url); await page.waitForSelector(".pin-icon", { state: "attached" }); await S["setup-account"](page, l); });
const end = (page) => page.evaluate(() => { for (const e of document.querySelectorAll(".modal-layer, .modal, .split-pane")) e.scrollTop = 99999; });
await one("e-location-end", async (page, l) => { await S["setup-location"](page, l); await end(page); });
await one("e-places-end", async (page, l) => { await S["setup-places"](page, l); await end(page); });
await browser.close();
