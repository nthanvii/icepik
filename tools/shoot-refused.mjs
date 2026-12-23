// The Alerts screen with notifications refused, and what is behind its text.   node shoot-refused.mjs <picture> <WxH> <state>
import { app, chromium, layoutOf, openContext, openMap } from "./lib/open.mjs";
const b = await chromium.launch(), c = await openContext(b, { size: process.argv[3].split("x").map(Number), theme: process.argv[5] ?? "dark", scale: 2, locate: false });
await app.installInitScripts(c).catch(() => {}); const p = await openMap(c); await app.STEPS[process.argv[4]](p, await layoutOf(p)); await app.settle(p); await p.waitForTimeout(600);
console.log(JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".split-pane > section.settings-section > p")].map((e) => { const s = getComputedStyle(e), out = []; for (let n = e; n; n = n.parentElement) { const g = getComputedStyle(n).backgroundColor; if (g !== "rgba(0, 0, 0, 0)") out.push(n.className + " " + g); } return [e.className, e.textContent.slice(0, 60), s.color, s.opacity, out]; })), null, 1));
await p.screenshot({ path: process.argv[2] }); await b.close();
