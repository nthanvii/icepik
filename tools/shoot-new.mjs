// Pictures for 6.3, 7.5 and 7.6, SIZE=1280x800 for desktop.   node shoot-new.mjs <folder> <key|alerts|location|account>…    (alerts: main's one long page, in a tall window)
import { mkdirSync } from "node:fs";
import { app, chromium, layoutOf, openContext, openMap } from "./lib/open.mjs";
const [out, ...what] = process.argv.slice(2); mkdirSync(out, { recursive: true }); const b = await chromium.launch();
const places = () => { localStorage.setItem("icepik.places", JSON.stringify({ home: { lat: 39.9612, lng: -75.1588 }, work: { lat: 39.9512, lng: -75.1688 } })); };
await Promise.all(what.flatMap((w) => ["light", "dark"].map(async (theme) => {
  const c = await openContext(b, { size: process.env.SIZE ? process.env.SIZE.split("x").map(Number) : w === "key" ? [390, 844] : [390, w === "alerts" ? 2400 : 1200], theme, scale: 2, locate: false, setup: null }); if (w !== "key") await c.addInitScript(places);
  await app.installInitScripts(c).catch(() => {}); const p = await openMap(c);
  if (w === "key") { await app.STEPS.key(p, await layoutOf(p)); const box = p.locator('.check-row input').first(); await box.scrollIntoViewIfNeeded(); await p.waitForTimeout(600); console.log(theme, JSON.stringify(await box.boundingBox())); await p.locator(".check-row").first().evaluate((e) => e.scrollIntoView({ block: "center" })); }
  else { await app.STEPS["setup-theme"](p); for (let i = 0; i < { account: 1, location: 2, alerts: 4 }[w]; i++) { await p.click(".setup-actions .primary-button"); await p.waitForTimeout(400); } }
  await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${w}-${theme}.png` }); await c.close();
}))); await b.close();
