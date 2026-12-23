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
    await page.mouse.move(2, 2); await page.waitForTimeout(700);
    const r = await page.evaluate((q) => { const l = document.querySelector(q); let most = 0; for (const e of [l, ...l.querySelectorAll("*")]) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) most = Math.max(most, e.scrollHeight - e.clientHeight); return { most, title: l.querySelector("[data-setup-heading]")?.textContent }; }, layer);
    if (r.most > 1) bad++; console.log(`${r.most > 1 ? "SCROLLS" : "fits   "} ${size} ${withPlaces ? "3 places" : "        "} ${name.padEnd(18)} ${String(r.most).padStart(5)} px  ${r.title}`);
    if (out) await page.screenshot({ path: `${out}/${size}-${withPlaces ? "p-" : ""}${name}-${theme}.png` });
  };
  // Next, page by page (data-page); on the way, what each page can turn into.
  const at = () => page.evaluate(() => document.querySelector(".setup").dataset.page);
  const next = page.locator(`${layer} [data-setup-next]`), rows = page.locator(`${layer} .switch-row`);
  for (let now = await at(); ; now = await at()) {
    if (now === "account-choose") for (const n of [1, 2, 0]) {
      await page.locator(`${layer} .setup-choice`).nth(n).click(); await look(`${now}-${n}`);
      if (w < 768) { await next.click(); await look(`account-risks-${n}`); await page.click(`${layer} [data-setup-back]`); await page.waitForTimeout(100); }
    } else if (now === "alerts-ask" && withPlaces) { await next.click(); await look(`${now}-none`); await rows.first().click(); await look(now); }
    else if (now === "alerts-warn") {
      await look(now); await rows.click();
      // Cloudflare's box, which this build doesn't have: 65 px high.
      await page.evaluate((q) => { const d = document.createElement("div"); d.id = "fake"; d.style.cssText = "height:65px;border:1px dashed gray"; document.querySelector(`${q} .switch-row`).after(d); document.querySelector(`${q} .button-row`).scrollIntoView({ block: "end" }); }, layer);
      await look(`${now}-end`); await page.evaluate(() => document.querySelector("#fake").remove());
      await page.click(`${layer} .button-row .primary-button`); await page.waitForFunction(() => document.querySelector(".setup").dataset.page === "alerts-on"); continue;
    } else await look(now);
    if (now === "alerts-options" || (now === "alerts-on" && w >= 768)) { await rows.nth(1).click(); await look(`${now}-last`); }
    if (now === "done") break;
    await next.click(); await page.waitForFunction((was) => document.querySelector(".setup").dataset.page !== was, now, { timeout: 8000 });
  }
  await c.close();
}
const all = sizes.split(","); await Promise.all(all.flatMap((s) => [walk(s, false), walk(s, true)]).map((p) => p.catch((e) => { bad++; console.log("FAILED", String(e.message).split("\n")[0]); })));
await browser.close(); console.log(`${bad} scroll or fail`);
