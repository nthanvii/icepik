// The icons and icons-calm GIFs of one look, from its real icon components
// and its built CSS, stepped 0.02 seconds at a time.
//   node icon-gifs.mjs <worktree (built)> <main worktree> <out folder> [--accent "var(--blue-ink)"]
// Each icon: its name, today's version, the new one. The change plays at real
// speed, then at a quarter of it, with half a second of rest at each end.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadIcons, markup } from "./lib/render-icons.mjs";
import { lookCss } from "./lib/look-css.mjs";
import { TITLES, VARIANTS } from "./lib/icon-names.mjs";

const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [wt, main, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const icons = await loadIcons(wt);
const old = await loadIcons(main);
// Only what the app shows: an icon nobody uses isn't in the pictures.
const used = readdirSync(join(wt, "app/_components")).filter((f) => f.endsWith(".tsx") && f !== "icons.tsx").map((f) => readFileSync(join(wt, "app/_components", f), "utf8")).join("\n");
const list = Object.keys(TITLES).filter((k) => icons[k] && new RegExp(`<${k}\\b`).test(used)).flatMap((k) => (VARIANTS[k] ?? [{}]).map((props) => ({ k, props, name: TITLES[k](props) })));
const PER = 12;
const pages = Array.from({ length: Math.ceil(list.length / PER) }, (_, i) => list.slice(i * PER, i * PER + PER));
const browser = await chromium.launch();
const jobs = ["icons", "icons-calm"].flatMap((kind) => pages.map((items, i) => ({ kind, items, i })));

async function make({ kind, items, i }) {
  const calm = kind === "icons-calm";
  const context = await browser.newContext({ viewport: { width: 720, height: 800 }, deviceScaleFactor: 1, reducedMotion: calm ? "reduce" : "no-preference" });
  const page = await context.newPage();
  const { route, links } = lookCss(wt);
  await page.route("http://look.test/**", route(`<!doctype html><html data-theme="light"><head>${links}<style>
    html,body{margin:0;height:auto;overflow:hidden;font-size:16px}
    body{background:var(--surface);color:var(--text);padding:18px;font-family:var(--font-sans)}
    .top{display:flex;justify-content:space-between;align-items:center;height:44px;font-size:22px;font-weight:700}
    .speed{background:var(--text);color:var(--surface);padding:6px 14px;border-radius:8px;font-size:20px}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:14px}
    .cell{border:1px solid var(--line);border-radius:10px;padding:12px 6px 10px;text-align:center;font-size:19px;line-height:1.2;font-weight:600}
    .pair{display:flex;justify-content:center;gap:26px;align-items:flex-end;margin-bottom:8px;font-size:15px;font-weight:500;color:var(--muted)}
    .pair svg{display:block;width:76px;height:76px;margin:0 auto 6px}
    .old svg{opacity:.62}.new{all:unset;color:var(--text)}.new i,.old i{font-style:normal;color:var(--muted);font-size:15px;font-weight:500}
    .cell:nth-child(n) .new svg{width:76px;height:76px}
    /* The three statuses in the colours they have in the app. */
    .s-verified svg{color:var(--verified-icon)}.s-unverified svg{color:var(--unverified-icon)}.s-disputed svg{color:var(--disputed-icon)}
  </style></head><body><div class="top"><span>${calm ? "Reduced motion" : "Icons"}, ${i + 1} of ${pages.length}</span><span class="speed">real speed</span></div><div class="grid">${items
    .map(({ k, props, name }, n) => `<div class="cell${k === "StatusIcon" ? ` s-${props.status}` : ""}"><div class="pair"><div class="old">${old[k] ? markup(old[k], props, `o${n}`) : '<svg viewBox="0 0 24 24"></svg>'}<i>today</i></div><button type="button" class="new" tabindex="-1">${markup(icons[k], props, `n${n}`)}<i>new</i></button></div>${name}</div>`)
    .join("")}</div></body></html>`));
  await page.goto("http://look.test/");
  await page.evaluate(() => document.fonts.ready);
  const height = await page.evaluate(() => Math.ceil(document.querySelector(".grid").getBoundingClientRect().bottom + 18));
  await page.setViewportSize({ width: 720, height });
  const dir = mkdtempSync(join(tmpdir(), "gif-"));
  const frames = [];
  let n = 0;
  const shot = async (ms) => {
    const file = join(dir, `${String(n++).padStart(4, "0")}.png`);
    await page.screenshot({ path: file, animations: "allow" });
    frames.push(`file '${file}'\nduration ${ms / 1000}`);
  };
  await shot(500);
  for (const [label, rate] of [["real speed", 1], ["slow", 0.25]]) {
    await page.evaluate((text) => (document.querySelector(".speed").textContent = text), label);
    for (const on of [true, false]) {
      const total = await page.evaluate((on) => {
        for (const b of document.querySelectorAll(".new")) on ? b.setAttribute("aria-pressed", "true") : b.removeAttribute("aria-pressed");
        window.moving = document.getAnimations();
        for (const a of window.moving) a.pause();
        return Math.max(0, ...window.moving.map((a) => a.effect.getComputedTiming().endTime));
      }, on);
      for (let t = 20 * rate; t < total; t += 20 * rate) {
        await page.evaluate((t) => { for (const a of window.moving) a.currentTime = t; }, t);
        await shot(20);
      }
      await page.evaluate(() => { for (const a of window.moving) a.finish(); });
      await shot(500);
    }
  }
  await context.close();
  const listFile = join(dir, "list.txt");
  writeFileSync(listFile, frames.join("\n") + "\n");
  const file = join(out, `${kind}-${i + 1}.gif`);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", listFile, "-vsync", "vfr", "-lavfi", "split[a][b];[a]palettegen=max_colors=96:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0", file]);
  rmSync(dir, { recursive: true });
  return `${file.split("/").at(-1)} ${(statSync(file).size / 1e6).toFixed(2)} MB, ${n} frames`;
}
const queue = [...jobs];
await Promise.all(Array.from({ length: 3 }, async () => { for (let j = queue.shift(); j; j = queue.shift()) console.log(await make(j)); }));
await browser.close();
