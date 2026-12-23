// Uses every control changed in part 2 and takes its picture.
//   ICEPIK_REPO=<worktree> iso.sh <worktree> <name> -- node try-part2.mjs <folder> <phone|desktop|WxH> <light|dark> <folder with tall.jpg, mid.jpg, wide.jpg> [only,these]
import { mkdirSync } from "node:fs";
import { app, chromium, layoutOf, openContext, openMap } from "./lib/open.mjs";
const S = app.STEPS, [out, sizeArg, theme, photos, onlyArg] = process.argv.slice(2), only = onlyArg?.split(",");
const size = /x/.test(sizeArg) ? sizeArg.split("x").map(Number) : sizeArg; const phone = size === "phone" || size[0] < 768;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(); let bad = 0;
const check = (what, ok, more = "") => { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : ` ${more}`}`); };
async function go(name, fn, options = {}) {
  if (only && !only.includes(name)) return;
  const c = await openContext(browser, { size, theme, scale: phone ? 2 : 1, locate: false, ...options });
  try { await app.installInitScripts(c).catch(() => {}); const page = await openMap(c); page.setDefaultTimeout(15000); page.on("pageerror", (e) => check(`${name}: script error`, false, e.message)); await fn(page, await layoutOf(page)); }
  catch (e) { check(`${name} ran`, false, String(e.message).split("\n").slice(0, 3).join(" ")); } await c.close();
}
const shot = async (page, name) => { await app.settle(page); await page.waitForTimeout(450); await page.screenshot({ path: `${out}/${name}-${theme}.png` }); };
const active = (page, s) => page.evaluate((q) => Boolean(document.activeElement?.matches(q)), s);
const text = (page, s) => page.locator(s).first().textContent();
const gone = (page, s) => page.locator(s).count().then((n) => n === 0);

await go("p-name", async (page, l) => {
  await S.name(page, l); await shot(page, "p-name");
  const box = page.locator(".place-form-field input");
  check("1.1 the example is the placeholder", (await box.getAttribute("placeholder")) === "For example: Mom's house");
  check("1.1 the example fits", await box.evaluate((e) => { const c = document.createElement("canvas").getContext("2d"), s = getComputedStyle(e); c.font = s.font; return c.measureText(e.placeholder).width <= e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); }));
});
await go("p-card", async (page) => {
  const card = page.locator(".rights-card");
  if (!(await card.isVisible())) return check("2.3 the card isn't on this size, as before", page.viewportSize().width < 1280);
  await card.scrollIntoViewIfNeeded(); await shot(page, "p-card");
  await page.locator(".rights-card-close").focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  check("2.3 X closes it, focus goes to the link in the bar", (await gone(page, ".rights-card")) && (await active(page, ".rail-rights")));
  await page.reload(); await page.waitForSelector(".pin-icon", { state: "attached" }); check("2.3 it stays closed", await gone(page, ".rights-card")); await shot(page, "p-card-closed");
});
for (const [kind, set] of [["tall", ["tall", "mid", "wide"]], ["wide", ["wide", "tall", "mid"]]]) await go(`p-photo-${kind}`, async (page, l) => {
  const real = page.setInputFiles.bind(page); page.setInputFiles = (s) => real(s, set.map((n) => `${photos}/${n}.jpg`));
  await S.key(page, l); await page.goto(app.url); await page.waitForSelector(".pin-icon", { state: "attached" }); await S["report-photo-viewer"](page, l);
  const v = page.locator("dialog.photo-viewer[open]"), at = (n) => page.waitForFunction((n) => document.querySelector("dialog.photo-viewer[open] h2")?.textContent === `Photo ${n} of 3`, n);
  const row = async () => (await v.locator(".photo-nav-words > :first-child").allTextContents()).join("+");
  check("4.1 first new photo: no small button", (await row()) === ""); await shot(page, `p-photo-${kind}-1`);
  await v.locator(".primary-button").click(); await at(2); check("4.1 second new photo: Previous only", (await row()) === "Previous", await row()); await shot(page, `p-photo-${kind}-2`);
  const w = await v.evaluate((d) => [d.querySelector(".photo-nav-button").getBoundingClientRect().width, d.getBoundingClientRect().width]); check("4.1 the small button doesn't fill the row", w[0] < w[1] / 2, String(w));
  await v.locator(".primary-button").click(); await at(3); await v.locator(".primary-button").click(); await v.waitFor({ state: "detached" });
  await page.locator(".modal .photo-tile").nth(1).click(); await at(2); check("4.1 looking again, middle: both", (await row()) === "Previous+Next", await row()); await shot(page, `p-photo-${kind}-both`);
  const widths = () => v.locator(".photo-nav-button").evaluateAll((b) => b.map((x) => x.getBoundingClientRect().width)); const both = await widths(); check(`4.1 both equally wide (${both})`, Math.abs(both[0] - both[1]) < 0.1);
  check("4.1 their names are one word each", (await v.getByRole("button", { name: "Previous", exact: true }).count()) === 1 && (await v.getByRole("button", { name: "Next", exact: true }).count()) === 1);
  await v.locator(".photo-nav-next").click(); await at(3); check("4.1 last: Previous only", (await row()) === "Previous", await row()); await page.waitForTimeout(500); const alone = await widths(); check(`4.1 alone it keeps its width (${alone})`, Math.abs(alone[0] - both[0]) < 0.1);
  await v.locator(".photo-nav-button").click(); await at(2); await v.locator(".photo-nav-button").first().click(); await at(1); check("4.1 first: Next only", (await row()) === "Next", await row());
  await v.locator(".cover-stage img").click({ position: { x: 60, y: (await v.locator(".cover-stage img").boundingBox()).height - 20 } }); check("4.1 a cover can be put at the photo's foot", (await v.locator(".photo-cover").count()) === 1); await shot(page, `p-photo-${kind}-cover`);
});
await go("p-counter", async (page, l) => {
  await S["report-form"](page, l); await page.click(".add-details", { timeout: 1500 }).catch(() => {});
  const box = page.locator(".report-form textarea"), long = "Two cars without markings are parked at the corner. People in vests are talking to drivers. ".repeat(4);
  await box.fill(long.slice(0, 239)); check("4.4 no counter at 239", await gone(page, ".counter"));
  await box.fill(long.slice(0, 280)); check("4.4 280/280 at the limit", (await text(page, ".counter")) === "280/280"); await box.scrollIntoViewIfNeeded(); await shot(page, "p-counter");
  const inside = await page.evaluate(() => { const c = document.querySelector(".counter").getBoundingClientRect(), t = document.querySelector(".report-form textarea").getBoundingClientRect(); return c.left > t.left && c.right < t.right && c.bottom < t.bottom && c.top > t.top; }); check("4.4 it's inside the box", inside);
});
const press = async (page) => { const b = await page.locator(".hold-button").boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); };
const next = (page) => page.locator(".hold-button").waitFor({ state: "detached", timeout: 14000 }).then(() => true, () => false);
await go("p-clear", async (page, l) => {
  await S.clear(page, l); await shot(page, "p-clear"); check("5.4 clear says 5 seconds", (await text(page, ".hold-hint")) === "Hold the button for 5 seconds.");
  const width = (await page.locator(".hold-button").boundingBox()).width;
  await press(page); await page.waitForTimeout(2300); await page.screenshot({ path: `${out}/p-clear-holding-${theme}.png` }); check("5.4 it counts", /Keep holding: 3/.test(await page.locator(".hold-button").innerText()), await page.locator(".hold-button").innerText());
  check("5.4 the button keeps its size", Math.abs((await page.locator(".hold-button").evaluate((e) => e.offsetWidth)) - width) < 1.5); await page.mouse.up();
  await page.waitForTimeout(200); check("5.4 letting go early stops it and says so", /too soon/.test(await text(page, ".hold-hint"))); await shot(page, "p-clear-early");
  const t = Date.now(); await press(page); check("5.4 5 seconds, then the question", await next(page)); const took = Date.now() - t; check(`5.4 it took ${took} ms`, took > 4800 && took < 6500); await page.mouse.up(); await page.waitForTimeout(400);
  check("5.4 nothing is cleared yet, and focus is on the question", (await page.evaluate(() => localStorage.getItem("icepik.policy-version"))) !== null && (await active(page, ".last-question"))); await shot(page, "p-clear-question");
  await page.locator(".modal .danger-button").click(); await page.waitForSelector(".consent-text", { timeout: 30000 }); check("5.4 Delete my data clears the device", (await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("icepik.")).length)) === 0);
});
await go("p-delete", async (page, l) => {
  await S.delete(page, l); await shot(page, "p-delete"); check("5.4 delete says 10 seconds", (await text(page, ".hold-hint")) === "Hold the button for 10 seconds.");
  await page.locator(".hold-button").focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(1200); check("5.4 a key starts the count without holding", /Stop: \d/.test(await page.locator(".hold-button").innerText())); await page.screenshot({ path: `${out}/p-delete-count-${theme}.png` });
  await page.keyboard.press("Space"); await page.waitForTimeout(300); check("5.4 a second press stops it", (await page.locator(".hold-button").getAttribute("data-running")) === null);
  await page.locator(".hold-button").evaluate((b) => b.click()); check("5.4 a screen reader's press starts it", (await page.locator(".hold-button").getAttribute("data-running")) === "count"); await page.locator(".hold-button").click(); check("5.4 a tap stops it", (await page.locator(".hold-button").getAttribute("data-running")) === null);
  await press(page); await page.waitForTimeout(300); await page.mouse.up(); await page.locator(".hold-other").click(); check("5.4 I can't hold the button counts by itself", await next(page)); await page.waitForTimeout(300);
  check("5.4 an anonymous account gets a last question", await active(page, ".last-question")); await shot(page, "p-delete-question");
});
await go("p-delete-saved", async (page, l) => {
  await S.key(page, l); await page.goto(app.url); await page.waitForSelector(".pin-icon", { state: "attached" }); await S.delete(page, l);
  check("5.4 no password box before the hold", await gone(page, '.modal [autocomplete="current-password"]')); await press(page); check("5.4 10 seconds, then the password", await next(page)); await page.mouse.up(); await page.waitForTimeout(300);
  check("5.4 focus is in the password box", await active(page, '[autocomplete="current-password"]')); await shot(page, "p-delete-password"); await page.keyboard.press("Enter"); await page.waitForTimeout(300); check("5.4 no password: it says so", (await page.locator(".form-error").count()) === 1);
});
await go("p-setup", async (page, l) => {
  await S["setup-theme"](page, l); const s = page.locator('.modal-layer[data-kind="setup"] .modal'); const described = await s.evaluate((e) => document.getElementById(e.getAttribute("aria-describedby"))?.textContent); check("7.1 the dialog is described by the step", described === "Step 1 of 5: Light or dark", described);
  await page.locator(".setup-actions .primary-button").click(); await page.waitForTimeout(400); check("7.1 focus is on the heading, with the step in it", (await active(page, "[data-setup-heading]")) && /^Step 2 of 5: Account/.test(await text(page, "[data-setup-heading]")));
  const name = await page.locator("[data-setup-heading]").ariaSnapshot(); check("7.1 a screen reader gets both", /Step 2 of 5: Account How do you want/.test(name), name); await shot(page, "p-setup-account");
  check("7.2 no text under the choices", await gone(page, ".setup-choice .choice-hint"));
});
for (const [n, state] of [["p-places", "settings-places"], ["p-setup-places", "setup-places"], ["p-rights", "rights"], ["p-rights-details", "rights-details"]]) await go(n, async (page, l) => { await S[state](page, l); await shot(page, n); });
await browser.close(); console.log(bad ? `${bad} FAILED` : "all fine"); process.exit(bad ? 1 : 0);
