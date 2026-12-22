// While an icon fills, a spot that is coloured must stay coloured, and at the
// end the whole body must be. Finds holes that open again in the middle, which
// a very wide stroke leaves on round shapes. Inner details are left out here.
//   node icon-holes.mjs <worktree> [webkit's pw_run.sh] [--sheet out.png]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { loadIcons, markup } from "./lib/render-icons.mjs";
import { TITLES, VARIANTS } from "./lib/icon-names.mjs";
const { chromium, webkit } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [wt, run] = process.argv.slice(2); const sheet = process.argv.includes("--sheet") ? process.argv.at(-1) : null;
const icons = await loadIcons(wt); const css = readFileSync(join(wt, "app/morph.css"), "utf8");
const list = Object.keys(TITLES).filter((k) => icons[k]).flatMap((k) => (VARIANTS[k] ?? [{}]).map((props) => [TITLES[k](props), icons[k], props])).filter(([, I, props]) => markup(I, props, "x").includes("morph-grow"));
const SIZE = 96, COLS = 8, STEPS = 24;
for (const [name, type] of [["Chromium", chromium], ...(run && !run.startsWith("--") ? [["WebKit", webkit]] : [])]) {
  const browser = await type.launch(name === "WebKit" ? { executablePath: run } : {}); const rows = Math.ceil(list.length / COLS);
  const page = await (await browser.newContext({ viewport: { width: COLS * SIZE, height: rows * SIZE } })).newPage();
  await page.setContent(`<style>${css} body{margin:0;background:#fff;color:#000} .g{display:grid;grid-template-columns:repeat(${COLS},${SIZE}px)} button{all:unset;width:${SIZE}px;height:${SIZE}px;display:grid;place-items:center} svg{width:84px;height:84px} svg [mask]{mask:none!important} .morph-lines{display:none}</style><div class=g>${list.map(([, I, props], i) => `<button>${markup(I, props, `h${i}`)}</button>`).join("")}</div>`);
  const shot = async (p) => { await page.evaluate((p) => { for (const b of document.querySelectorAll("button")) b.style.setProperty("--icon-on", p); }, p); await page.evaluate(() => { for (const a of document.getAnimations()) a.finish(); }); return execFileSync("ffmpeg", ["-v", "error", "-i", "-", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { input: await page.screenshot(), maxBuffer: 1e8 }); };
  // The fill as it is before the solid one comes: that one is kept off.
  await page.addStyleTag({ content: ".morph-solid{opacity:0!important}" });
  const frames = []; for (let k = 0; k <= STEPS; k++) frames.push(await shot(k / STEPS));
  await page.addStyleTag({ content: ".morph-solid{opacity:1!important}" }); const full = await shot(1); const W = COLS * SIZE; const bad = [];
  list.forEach(([title], i) => { const ox = (i % COLS) * SIZE, oy = Math.floor(i / COLS) * SIZE; let worst = 0, at = 0, left = 0; const dark = new Uint8Array(SIZE * SIZE);
    frames.forEach((f, k) => { let n = 0; for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const v = f[(oy + y) * W + ox + x]; if (dark[y * SIZE + x] && v > 90) n++; if (v < 40) dark[y * SIZE + x] = 1; } if (n > worst) { worst = n; at = k / STEPS; } });
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (full[(oy + y) * W + ox + x] < 40 && frames.at(-1)[(oy + y) * W + ox + x] > 90) left++;
    if (worst > 2 || left > 2) bad.push(`${title}: ${worst} px turn white again (at ${Math.round(at * 100)}%), ${left} px still white at the end`); });
  console.log(`${name}: ${list.length} icons, ${bad.length} with a hole`); bad.forEach((b) => console.log("  " + b)); await browser.close();
}
