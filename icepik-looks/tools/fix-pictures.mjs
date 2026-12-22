// Before and after pictures of the two text fixes every look has.
//   ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node fix-pictures.mjs <out folder> <name> --lang en-XA
// <name> is "before" (on the origin/main worktree) or "after". Also prints
// whether the search hint fits and how wide the page is in en-XA.
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { app, chromium, openContext, openMap } from "./lib/open.mjs";

const [out, name] = process.argv.slice(2);
mkdirSync(resolve(out), { recursive: true });
const browser = await chromium.launch();
for (const width of [390, 360]) {
  const context = await openContext(browser, { size: [width, width === 390 ? 844 : 667], theme: "light", scale: 2 });
  const page = await openMap(context);
  const room = await page.evaluate(() => {
    const input = document.querySelector(".search-field input");
    const s = getComputedStyle(input);
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;white-space:nowrap;font:${getComputedStyle(input, "::placeholder").font || s.font};letter-spacing:${s.letterSpacing}`;
    probe.textContent = input.placeholder;
    document.body.append(probe);
    const needs = probe.getBoundingClientRect().width;
    probe.remove();
    return { needs: Math.ceil(needs), has: Math.floor(input.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)), size: s.fontSize };
  });
  console.log(`${width}px, English: the hint needs ${room.needs}px at ${room.size}, the box has ${room.has}px${room.needs > room.has ? ": CUT OFF" : ""}`);
  const box = await page.locator(".search-field").boundingBox();
  await page.screenshot({ path: join(resolve(out), `search-${width}-${name}.png`), clip: { x: 0, y: Math.max(0, box.y - 14), width, height: box.height + 28 } });
  await context.close();
}
const context = await openContext(browser, { size: "phone", theme: "light", scale: 2 });
await app.showLanguage(context);
const page = await openMap(context);
await app.waitForLanguage(page);
const wide = await page.evaluate(() => document.scrollingElement.scrollWidth);
console.log(`390px, en-XA: the page is ${wide}px wide${wide > 390 ? ": SCROLLS SIDEWAYS" : ""}`);
const rail = await page.locator(".rail").boundingBox();
await page.screenshot({ path: join(resolve(out), `tabs-xa-${name}.png`), clip: { x: 0, y: Math.max(0, rail.y - 14), width: 390, height: Math.min(844 - Math.max(0, rail.y - 14), rail.height + 28) } });
await browser.close();
