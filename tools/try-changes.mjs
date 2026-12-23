// Uses the controls the clean-up changed, as a person would, on a phone.
//   ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node try-changes.mjs [phone|desktop]
import { app, chromium, layoutOf, openContext, openMap } from "./lib/open.mjs";
const S = app.STEPS, size = process.argv[2] ?? "phone";
const browser = await chromium.launch(); let bad = 0;
const check = (n, ok) => { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${n}`); };
const vis = (page, s) => page.locator(s).first().isVisible();
async function run(name, fn) {
  const context = await openContext(browser, { size, theme: "light", scale: 1, locate: false });
  const errors = [];
  try { await app.installInitScripts(context).catch(() => {}); const page = await openMap(context); page.on("pageerror", (e) => errors.push(e.message)); await fn(page, await layoutOf(page)); }
  catch (e) { check(`${name}: ${String(e.message).split("\n")[0]}`, false); }
  check(`${name}: no script errors ${errors.join("; ")}`, !errors.length); await context.close();
}
const only = process.argv[3]?.split(","); const go = (n, f) => (!only || only.includes(n) ? run(n, f) : 0);
await go("2.1", async (page, l) => {
  if (l.compact) await page.click(".rail-reports");
  const list = () => vis(page, ".report-list .report-row");
  const search = async () => { await page.fill(".search input", "city hall"); await page.press(".search input", "Enter"); await page.waitForSelector(".search-results button"); };
  await search(); if (l.compact) check("2.1 results take the list's place", !(await list()));
  await page.click(".search-clear"); check("2.1 clearing brings the list back", await list());
  await search(); await page.click(".rail-reports"); if (l.compact) check("2.1 the Reports tab brings the list back", await list()); else await page.click(".rail-reports");
  await search(); await page.locator(".search-results button").first().click(); await page.waitForTimeout(800);
  check("2.1 choosing a place closes the results", !(await vis(page, ".search-results")));
  if (l.compact) { await search(); await page.goBack(); await page.waitForTimeout(400); check("2.1 the phone's Back closes the results first", await list()); }
});
await go("4", async (page, l) => {
  await S["report-nearby"](page, l); const href = await page.locator(".nearby-row .chevron").count(); check("4.2 the row has its chevron", href > 0);
  await page.locator(".nearby-row").first().click(); await page.waitForTimeout(500); check("4.2 the row opens the sighting", await vis(page, ".detail-card"));
  await app.openApp?.(page); await page.goto(app.url); await page.waitForSelector(".pin-icon", { state: "attached" });
  await S["report-form"](page, l); await page.click(".add-details").catch(() => {});
  const box = page.locator(".report-form textarea"); await box.fill("a".repeat(239)); check("4.4 no counter with 41 left", !(await page.locator(".counter").count()));
  await box.fill("a".repeat(240)); check("4.4 the counter shows with 40 left", (await page.locator(".counter").textContent()).replace(/\s/g, "") === "240/280");
});
await go("4.1", async (page, l) => {
  await S.key(page, l); await page.goto(app.url); await page.waitForSelector(".pin-icon", { state: "attached" });
  await S["report-photo-viewer"](page, l);
  const at = async (n) => { await page.waitForFunction((k) => document.querySelector("dialog.photo-viewer[open] h2")?.textContent.startsWith(`Photo ${k} `), n, { timeout: 5000 }); return true; };
  const next = () => page.click("dialog.photo-viewer[open] .cover-actions .primary-button"); const nav = () => page.locator("dialog.photo-viewer[open] .photo-nav-button");
  check("4.1 starts at photo 1, no nav row", (await at(1)) && (await nav().count()) === 0);
  await next(); check("4.1 Next photo goes to 2, only Previous there", (await at(2)) && (await nav().count()) === 1);
  await nav().first().click(); await at(1); await next(); check("4.1 back to 1 and on goes to 2, none skipped", await at(2));
  await next(); check("4.1 then 3, with Done", (await at(3)) && /Done/.test(await page.locator("dialog.photo-viewer[open] .cover-actions .primary-button").textContent()));
  await next(); await page.waitForSelector("dialog.photo-viewer", { state: "detached" }); check("4.1 all 3 photos kept", (await page.locator(".photo-tile").count()) === 3);
});
await go("5", async (page, l) => {
  await S["settings-privacy"](page, l); await page.click('[data-opens="delete"]'); await page.waitForTimeout(300); check("5.4 the row opens the page with the red button", await vis(page, ".settings .danger-button"));
  check("5.4 the warning is there word for word", /This permanently deletes your account.*This can't be undone\./s.test(await page.locator(".settings").innerText()));
  await page.locator(".settings .secondary-button").last().click(); await page.waitForTimeout(300); check("5.4 Cancel puts focus back on the row", (await page.evaluate(() => document.activeElement?.getAttribute("data-opens"))) === "delete");
});
await go("5.1", async (page, l) => {
  await S["alerts-on"](page, l); check("5.1 alerts turn on", await vis(page, "#alerts-on-title"));
  await page.getByRole("button", { name: "Turn off alerts" }).click(); await page.waitForSelector("#alerts-warning-title"); check("5.1 alerts turn off, all six warnings show", (await page.locator('section[aria-labelledby="alerts-warning-title"] > p:not(.detail-hint)').count()) >= 6);
  if (l.compact) { await page.click(".back-link"); check("5.1 All settings goes back to the list", await vis(page, "[data-tab-row]")); }
});
await go("6.2", async (page, l) => {
  await S.save(page, l); const name = page.locator('.account-form input[autocomplete="username"]'); await name.fill("Bad Name!"); await page.keyboard.press("Tab"); await page.waitForTimeout(200);
  check("6.2 the username rule shows on leaving the field", /3 to 20 lowercase/.test(await page.locator(".form-error").innerText())); check("6.2 the field points at it", (await name.getAttribute("aria-describedby")) === (await page.locator(".form-error").getAttribute("id")));
  await name.fill("good_name"); check("6.2 it goes when the name is changed", !(await page.locator(".form-error").count()));
  await name.fill("Bad Name!"); await page.locator(".account-form .form-actions .secondary-button").click(); await page.waitForTimeout(300); check("6.2 Back works with a bad name", !(await vis(page, ".account-form")));
  await page.goto(app.url); await page.waitForSelector(".pin-icon", { state: "attached" }); await S.forgot(page, l);
  const key = page.locator('.account-form input[autocomplete="off"]'); await key.fill("1234"); await page.keyboard.press("Tab"); await page.waitForTimeout(200); check("6.2 the key rule shows on leaving the field", /8 groups of 4/.test(await page.locator(".form-error").innerText()));
});
await go("3.2", async (page, l) => {
  await S["report-form"](page, l); await page.locator(".modal .choice").first().click(); await page.click(".report-submit"); if (l.layout === "phone") await page.click(".post-check .primary-button"); await page.waitForSelector(".modal .report-form", { state: "detached" }); await page.waitForTimeout(700);
  if (l.compact) await page.click(".rail-reports"); await page.locator(".report-row").filter({ hasText: /your post/i }).first().click(); await page.locator(".detail-footer .secondary-button").click();
  const w = await page.locator(".confirm-row button").evaluateAll((b) => b.map((x) => Math.round(x.getBoundingClientRect().width))); check(`3.2 equal buttons (${w})`, w[0] === w[1]); check("3.2 focus is on Cancel", (await page.evaluate(() => document.activeElement?.textContent)) === "Cancel");
  await page.locator(".confirm-row .danger-button").click(); await page.waitForTimeout(800); check("3.2 Delete deletes", !(await vis(page, ".detail-card")));
});
await browser.close(); console.log(bad ? `${bad} FAILED` : "all fine");
