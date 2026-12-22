// The in-app GIFs of a look: the real app in use, at real speed.
//   ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node app-gif.mjs <out folder> [part …]
// Parts: tabs, card, report, theme. The page's animations and its timers run at a
// tenth of their speed while a picture is taken every 0.2 seconds, so each
// frame is 0.02 seconds of the app. A dot shows each tap.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, openContext, openMap, tiles } from "./lib/open.mjs";

const [out, ...only] = process.argv.slice(2);
mkdirSync(resolve(out), { recursive: true });
const SLOW = 10;
const browser = await chromium.launch();

async function film(name, theme, act) {
  const context = await openContext(browser, { size: "phone", theme, scale: 1 });
  await context.addInitScript((slow) => {
    const later = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms = 0, ...args) => later(fn, window.__slow && ms > 0 ? ms * slow : ms, ...args);
    const now = performance.now.bind(performance);
    let base = 0, from = 0;
    window.__setSlow = (on) => { const t = performance.now(); from = now(); base = t; window.__slow = on; };
    performance.now = () => (window.__slow ? base + (now() - from) / slow : from ? base + now() - from : now());
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) => frame(() => fn(performance.now()));
  }, SLOW);
  const page = await openMap(context);
  const client = await context.newCDPSession(page);
  await client.send("Animation.enable");
  await page.addStyleTag({ content: "#tap{position:fixed;z-index:9999;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgb(120 130 145/.45);box-shadow:0 0 0 2px rgb(255 255 255/.8),0 0 0 3px rgb(0 0 0/.35);pointer-events:none;opacity:0}" });
  await page.evaluate(() => { const tap = document.createElement("div"); tap.id = "tap"; document.documentElement.append(tap); });
  const dir = mkdtempSync(join(tmpdir(), "film-"));
  const frames = [];
  let n = 0;
  const take = async (ms = 20) => {
    const file = join(dir, `${String(n++).padStart(5, "0")}.png`);
    await page.screenshot({ path: file, animations: "allow", caret: "initial" });
    frames.push(`file '${file}'\nduration ${ms / 1000}`);
  };
  const run = async (ms) => {
    let due = Date.now();
    for (let t = 0; t < ms; t += 20) {
      due += 20 * SLOW;
      await take();
      const wait = due - Date.now();
      if (wait > 0) await page.waitForTimeout(wait);
      else due = Date.now();
    }
  };
  const slow = async (on) => {
    await client.send("Animation.setPlaybackRate", { playbackRate: on ? 1 / SLOW : 1 });
    await page.evaluate((on) => window.__setSlow(on), on);
  };
  const tools = {
    page,
    slow,
    run,
    rest: (ms) => take(ms),
    // Presses, films what it sets off, then lets the rest settle.
    async tap(target, ms = 600) {
      const el = page.locator(target).first();
      await el.scrollIntoViewIfNeeded().catch(() => {});
      const box = await el.boundingBox();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.evaluate(([x, y]) => Object.assign(document.getElementById("tap").style, { left: `${x}px`, top: `${y}px`, opacity: 1 }), [x, y]);
      await take(260);
      await slow(true);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await run(100);
      await page.mouse.up();
      await page.evaluate(() => (document.getElementById("tap").style.opacity = 0));
      await run(ms);
      await slow(false);
      await page.mouse.move(2, 400);
      await page.waitForTimeout(500);
      await tiles(page);
    },
  };
  await act(tools);
  await context.close();
  const listFile = join(dir, "list.txt");
  writeFileSync(listFile, frames.join("\n") + "\n");
  const file = join(resolve(out), `in-app-${name}.gif`);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", listFile, "-vsync", "vfr", "-lavfi", "split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0", file]);
  rmSync(dir, { recursive: true });
  console.log(`in-app-${name}.gif ${(statSync(file).size / 1e6).toFixed(2)} MB, ${n} frames`);
}

const CLOSE = ".detail-card .detail-head .icon-button, .detail-card button:has(.close-icon)";
const PARTS = {
  tabs: () => film("tabs", "light", async ({ tap, rest }) => {
    await rest(700);
    await tap(".rail-reports", 560);
    await rest(700);
    await tap(".rail-rights, .rail button:nth-of-type(3)", 560);
    await rest(700);
    await tap(".rail-home, .rail button:nth-of-type(1)", 560);
    await rest(700);
  }),
  card: () => film("card", "dark", async ({ page, tap, rest }) => {
    await page.evaluate(() => {
      const pins = [...document.querySelectorAll('.leaflet-marker-icon[role="button"]:not(.cluster-icon)')].map((e) => [e, e.getBoundingClientRect()]);
      pins.sort((a, b) => Math.hypot(a[1].x - 170, a[1].y - 350) - Math.hypot(b[1].x - 170, b[1].y - 350))[0][0].setAttribute("data-film", "");
    });
    await rest(700);
    await tap("[data-film]", 560);
    await rest(1100);
    await tap('.map-shell > .detail-card [aria-keyshortcuts="Escape"]', 420);
    await rest(900);
  }),
  roam: () => film("roam", "light", async ({ page, slow, run, rest, tap }) => {
    const dot = (x, y, on) => page.evaluate(([x, y, on]) => Object.assign(document.getElementById("tap").style, { left: `${x}px`, top: `${y}px`, opacity: on }), [x, y, on]);
    await page.waitForTimeout(4000);
    await rest(700);
    await dot(250, 330, 1); await page.mouse.move(250, 330); await page.mouse.down(); await rest(200);
    await slow(true);
    for (let i = 1; i <= 26; i++) { const e = 1 - (1 - i / 26) ** 2; const [x, y] = [250 - 110 * e, 330 + 60 * e]; await page.mouse.move(x, y); await dot(x, y, 1); await run(20); }
    await rest(500); await page.mouse.up(); await dot(140, 390, 0); await run(1100); await slow(false);
    await rest(1200);
  }),
  report: () => film("report", "light", async ({ page, tap, rest }) => {
    await rest(600);
    await tap(".report-cta, .submit-report, button:has-text('Submit a report')", 600);
    await rest(600);
    const map = await page.evaluate(() => { const r = document.querySelector(".map").getBoundingClientRect(); return [r.left + r.width * 0.72, r.top + r.height * 0.5]; });
    await page.mouse.click(...map);
    await page.waitForSelector(".report-form");
    await rest(900);
    await tap(".report-form .choice:nth-child(2), .report-form .choice", 500);
    await rest(600);
    await tap(".modal-head .icon-button", 560);
    await rest(700);
  }),
  theme: () => film("theme", "dark", async ({ page, tap, rest }) => {
    await page.click(".panel-settings");
    await page.click('#profile-menu [data-tab="general"]');
    await page.waitForSelector(".theme-choice");
    await page.waitForTimeout(600);
    await rest(800);
    await tap('[data-theme-option="light"]', 700);
    await rest(800);
    await tap('[data-theme-option="dark"]', 700);
    await rest(500);
    await tap('[data-theme-option="light"]', 700);
    await rest(500);
    await tap(".modal-head .icon-button", 560);
    await rest(900);
  }),
};
await Promise.all((only.length ? only : Object.keys(PARTS)).map((part) => PARTS[part]().catch((error) => { console.error(`${part}: ${String(error.message).split("\n")[0]}`); process.exitCode = 1; })));
await browser.close();
