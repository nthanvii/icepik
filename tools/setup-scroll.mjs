// How far each screen of the setup scrolls, walked with its own buttons.  node setup-scroll.mjs [folder for pictures] [light|dark] [WxH,WxH]
import { mkdirSync } from "node:fs";
import { app, chromium, openContext, openMap } from "./lib/open.mjs";
const [out, theme = "light", sizes = "360x640,390x664,390x844,768x1024,1280x720,1280x800"] = process.argv.slice(2); if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch(); let bad = 0;
const places = () => { localStorage.setItem("icepik.places", JSON.stringify({ home: { lat: 39.9612, lng: -75.1588 }, work: { lat: 39.9512, lng: -75.1688 } })); localStorage.setItem("icepik.custom-places", JSON.stringify([{ id: "place-clinic", name: "Clinic", lat: 39.9405, lng: -75.1503 }])); };
async function walk(size, withPlaces) {
  const [w, h] = size.split("x").map(Number);
  const c = await openContext(browser, { size: [w, h], theme, scale: +(process.env.SCALE ?? 1), locate: false, setup: null }); if (withPlaces) await c.addInitScript(places);
  await app.installInitScripts(c).catch(() => {});
  const page = await openMap(c), layer = '.modal-layer[data-kind="setup"]'; await app.STEPS["setup-theme"](page);
  const look = async (name) => {
    await page.waitForTimeout(250);
    const r = await page.evaluate((q) => { const l = document.querySelector(q); let most = 0; for (const e of [l, ...l.querySelectorAll("*")]) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) most = Math.max(most, e.scrollHeight - e.clientHeight); return { most, title: l.querySelector("[data-setup-heading]")?.textContent }; }, layer);
    if (r.most > 1) bad++; console.log(`${r.most > 1 ? "SCROLLS" : "fits   "} ${size} ${withPlaces ? "3 places" : "        "} ${name.padEnd(16)} ${String(r.most).padStart(5)} px  ${r.title}`);
    if (out) await page.screenshot({ path: `${out}/${size}-${withPlaces ? "p-" : ""}${name}-${theme}.png` });
  };
  const primary = page.locator(`${layer} [data-setup-next]`), back = page.locator(`${layer} .setup-actions button:not([data-setup-next])`);
  const title = () => page.locator("#setup-step-title").textContent(), changed = (was) => page.waitForFunction((w) => document.querySelector("#setup-step-title")?.textContent !== w, was, { timeout: 8000 });
  const press = async (b) => { const was = await title(); await b.click(); await changed(was); };
  await look("theme"); await press(primary); await look("account");
  for (const n of [0, 1, 2]) { await page.locator(`${layer} .setup-choice`).nth(n).click(); await press(primary); await look(`account-risks${n + 1}`); await press(back); }
  await page.locator(`${layer} .setup-choice`).first().click(); await press(primary); await press(primary); await look("location");
  await press(page.locator("[data-setup-location]")); await look("location-warn"); await press(back); await press(primary); await look("places"); await press(primary); await look("places-list"); await press(primary); await look("alerts");
  if (withPlaces) {
    await press(page.locator("[data-setup-alerts]")); await primary.click(); await look("alerts-places-none"); await page.locator(`${layer} .switch-row`).first().click(); await look("alerts-places");
    await press(primary); await look("alerts-distance"); await press(primary); await look("alerts-warn1"); await press(primary); await look("alerts-warn2"); await press(primary); await look("alerts-warn3"); await press(primary); await look("alerts-turnon");
    await page.locator(`${layer} .switch-row`).click();
    // Cloudflare's box, which this build doesn't have: 65 px high.
    await page.evaluate((q) => { const d = document.createElement("div"); d.id = "fake"; d.style.cssText = "height:65px;border:1px dashed gray"; document.querySelector(`${q} .switch-row`).after(d); }, layer); await look("alerts-turnon-check"); await page.evaluate(() => document.querySelector("#fake").remove());
    await press(page.locator(`${layer} .button-row .primary-button`)); await look("alerts-on"); await press(primary); await look("alerts-details"); await press(primary); await look("alerts-lastoff");
    await page.locator(`${layer} .switch-row`).click(); await look("alerts-last"); await press(primary);
  } else { await press(primary); await look("alerts-distance"); await press(primary); }
  await look("done"); await press(back);
  await c.close();
}
const all = sizes.split(","); await Promise.all(all.flatMap((s) => [walk(s, false), walk(s, true)]).map((p) => p.catch((e) => { bad++; console.log("FAILED", String(e.message).split("\n")[0]); })));
await browser.close(); console.log(`${bad} scroll or fail`);
