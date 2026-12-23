// Every control of the main screens, in both modes: does something visible
// change when the keyboard is on it, and when it is pressed?
//   ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node focus-press.mjs <phone|desktop>
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { app, chromium, layoutOf, openContext, openMap } from "./lib/open.mjs";
const size = process.argv[2] ?? "phone";
const SCREENS = process.argv[3]?.split(",") ?? ["home", "reports-nearby", "alert", "report-form", "settings-general", "settings-places", "settings-privacy", "login", "setup-theme", "setup-account", "rights", "profile", "pick"];
const FIND = 'button, a[href], input, textarea, select, summary, [role="button"], [tabindex="0"]';
const browser = await chromium.launch(); let seen = 0; const bad = [];
const raw = (png) => execFileSync("ffmpeg", ["-v", "error", "-i", "-", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { input: png, maxBuffer: 1e9 });
const changed = (a, b) => { const x = raw(a), y = raw(b); let n = 0; for (let i = 0; i < x.length; i += 3) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 24) n++; return n; };
async function run(screen, theme) {
  const context = await openContext(browser, { size, theme, scale: 1, reducedMotion: "reduce" }); const page = await openMap(context);
  if (screen !== "home") { const ok = await app.STEPS[screen](page, await layoutOf(page)); if (ok === false) return context.close(); }
  await app.settle(page); await page.waitForTimeout(500); await page.keyboard.press("Shift");
  const count = await page.evaluate((s) => { window.__c = [...document.querySelectorAll(s)].filter((e) => { const r = e.getBoundingClientRect(); if (r.width < 4 || e.closest("[inert]") || e.disabled || e.tabIndex < 0 || e.matches(".leaflet-container, .leaflet-control-attribution a")) return false; e.scrollIntoView({ block: "center" }); const q = e.getBoundingClientRect(); const t = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return t && (e.contains(t) || t.contains(e)); }); return window.__c.length; }, FIND);
  const names = new Set();
  for (let i = 0; i < count; i++) {
    const c = await page.evaluate((i) => { const e = window.__c[i]; if (!e.isConnected) return null; document.activeElement?.blur(); e.scrollIntoView({ block: "center" }); const label = e.closest("label")?.getBoundingClientRect(); const box = label?.width ? label : e.getBoundingClientRect(); return { key: `${e.tagName} ${String(e.className?.baseVal ?? e.className).split(" ")[0]} ${e.type ?? ""}`, x: box.x, y: box.y, w: box.width, h: box.height, name: (e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 26) }; }, i);
    if (!c || names.has(c.key)) continue; names.add(c.key); seen++;
    const view = page.viewportSize(); const x = Math.max(0, c.x - 6), y = Math.max(0, c.y - 6); const clip = { x, y, width: Math.min(view.width - x, c.w + 12), height: Math.min(view.height - y, c.h + 12) };
    const shot = async () => { await page.waitForTimeout(450); return page.screenshot({ clip, animations: "allow", caret: "hide" }); };
    const rest = await shot(); await page.evaluate((i) => window.__c[i].focus({ focusVisible: true }), i); const focus = changed(rest, await shot()); if (focus < 40) bad.push(`${screen} ${theme}: no focus ring on ${c.key} "${c.name}" (${focus} px)`);
    await page.evaluate(() => document.activeElement?.blur()); await page.mouse.move(c.x + c.w / 2, c.y + c.h / 2);
    if (/^(BUTTON|A|SUMMARY|DIV)/.test(c.key)) { await page.mouse.down(); const press = changed(rest, await shot()); if (press < 15) bad.push(`${screen} ${theme}: nothing changes when pressing ${c.key} "${c.name}" (${press} px)`); await page.mouse.move(1, 1); await page.mouse.up(); await page.waitForTimeout(80); }
    await page.mouse.move(1, 1);
  }
  await context.close();
}
const jobs = SCREENS.flatMap((s) => ["light", "dark"].map((t) => [s, t]));
await Promise.all([0, 1, 2, 3].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await run(...j).catch((e) => bad.push(`${j.join(" ")}: ${String(e.message).split("\n")[0]}`)); }));
await browser.close(); console.log(`${size}: ${seen} controls tried; ${bad.length} to look at`); for (const b of bad.sort()) console.log("  " + b);
