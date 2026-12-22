// Every icon of a worktree at five moments of its change, at real shapes.
//   node icon-frames.mjs <worktree> <out.png> [--reduced] [--light]
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { loadIcons, markup } from "./lib/render-icons.mjs";

const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [wt, out] = process.argv.slice(2);
const reduced = process.argv.includes("--reduced");
import { VARIANTS } from "./lib/icon-names.mjs";
const icons = await loadIcons(wt);
const list = Object.keys(icons).filter((k) => /Icon$/.test(k)).flatMap((k) => (VARIANTS[k] ?? [{}]).map((props) => [k, props]));
const css = readFileSync(join(wt, "app/morph.css"), "utf8");
const browser = await chromium.launch();
const page = await (await browser.newContext({ deviceScaleFactor: 2, reducedMotion: reduced ? "reduce" : "no-preference", viewport: { width: 1180, height: 900 } })).newPage();
const times = [0, 0.25, 0.5, 0.75, 1];
const cell = (n) => list.map(([k, props], i) => `<div class=c><div class=s>${times.map((t) => `<button data-t=${t}>${markup(icons[k], props, `${n}i${i}t${String(t).replace(".", "")}`)}</button>`).join("")}<button class=small>${markup(icons[k], props, `${n}s${i}`)}</button><button class="small on">${markup(icons[k], props, `${n}f${i}`)}</button></div>${k.replace("Icon", "")} ${Object.values(props).join("")}</div>`).join("");
await page.setContent(`<style>${css}
 body{margin:12px;background:#fff;color:#16202a;font:12px Arial}.g{display:grid;grid-template-columns:repeat(4,1fr);gap:10px 14px}.s{display:flex;align-items:center}
 button{all:unset;margin-right:5px}button svg{width:36px;height:36px;display:block}.small svg{width:20px;height:20px} .status-edge{stroke:#6b5200}</style><div class=g>${cell("a")}</div>`);
await page.evaluate(() => document.querySelectorAll("button:not(.small), .on").forEach((b) => b.setAttribute("aria-pressed", "true")));
await page.evaluate((reduced) => {
  for (const a of document.getAnimations()) {
    a.pause();
    const t = a.effect.target.closest("button")?.dataset.t;
    a.currentTime = (t === undefined ? 1 : Number(t)) * (reduced ? 400 : 321);
  }
}, reduced);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log(`${list.length} icons in ${out}`);
