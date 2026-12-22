// How smooth the animations are on a slow phone, and how much is downloaded.
//   ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node perf.mjs <name>
// The processor is slowed down 4 times. Each action is done 5 times, and the
// time between drawn frames is read while it runs. Then the size of what the
// first page loads from the app itself, compressed.
import { gzipSync, brotliCompressSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, openContext, openMap } from "./lib/open.mjs";
const name = process.argv[2] ?? "app";
const browser = await chromium.launch();
{
  const context = await openContext(browser, { size: "phone", theme: "dark", scale: 1 });
  const loaded = new Set();
  context.on("response", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/_next/static/") && r.ok()) loaded.add(u.pathname); });
  await openMap(context);
  const sum = { js: [0, 0], css: [0, 0], font: [0, 0], other: [0, 0] };
  for (const path of loaded) {
    const file = readFileSync(join(process.env.ICEPIK_REPO, path.replace("/_next/", ".next/")));
    const kind = /\.js$/.test(path) ? "js" : /\.css$/.test(path) ? "css" : /woff2$/.test(path) ? "font" : "other";
    const text = kind === "js" || kind === "css" || /svg$/.test(path);
    sum[kind][0] += text ? gzipSync(file, { level: 9 }).length : file.length;
    sum[kind][1] += text ? brotliCompressSync(file).length : file.length;
  }
  const html = await (await fetch(process.env.URL_ ?? "http://127.0.0.1:3000/")).text();
  console.log(`${name} download, kB gzip / brotli: ${Object.entries(sum).map(([k, [g, b]]) => `${k} ${(g / 1000).toFixed(1)}/${(b / 1000).toFixed(1)}`).join(", ")}, html ${(gzipSync(html).length / 1000).toFixed(1)}; total ${(Object.values(sum).reduce((n, x) => n + x[0], 0) / 1000).toFixed(1)}/${(Object.values(sum).reduce((n, x) => n + x[1], 0) / 1000).toFixed(1)}`);
  await context.close();
}
const context = await openContext(browser, { size: "phone", theme: "dark", scale: 2 });
const page = await openMap(context);
const cdp = await context.newCDPSession(page);
await page.waitForTimeout(1500);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
const watch = async (act, ms) => {
  await page.evaluate((ms) => { window.__f = []; let last = performance.now(); const end = last + ms; const step = (t) => { window.__f.push(t - last); last = t; if (t < end) requestAnimationFrame(step); }; requestAnimationFrame((t) => { last = t; requestAnimationFrame(step); }); }, ms);
  await act(); await page.waitForTimeout(ms + 250);
  return page.evaluate(() => window.__f);
};
const click = (s) => page.evaluate((s) => document.querySelector(s).click(), s);
const PIN = '.leaflet-marker-icon[role="button"]:not(.cluster-icon)';
const pin = () => page.evaluate((s) => [...document.querySelectorAll(s)].find((e) => e.title.includes("South 9th")).click(), PIN);
// From an empty spot and back to it, so the map ends where it began.
const drag = async () => {
  const at = (i) => [{ x: 60 + 70 * Math.sin((i / 30) * Math.PI), y: 180 + 50 * Math.sin((i / 30) * Math.PI) }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let i = 1; i <= 30; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(i) }); await page.waitForTimeout(12); }
  await page.waitForTimeout(80);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
const actions = {
  "open Reports": [() => click(".rail-reports"), 500, () => {}],
  "back to Home": [() => click(".rail-home"), 500, () => {}],
  "open Know Your Rights": [() => click(".rail-rights"), 500, () => click(".rail-home")],
  "open a card": [async () => { await pin(); }, 600, () => {}],
  "close the card": [async () => { await page.waitForSelector(".detail-card", { timeout: 4000 }); await click('.map-shell > .detail-card [aria-keyshortcuts="Escape"]'); }, 500, () => {}],
  // Then a tap on the empty map: after a drag Leaflet ignores a click without one.
  "drag the map": [drag, 900, async () => { await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 60, y: 180 }] }); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }],
};
const all = Object.fromEntries(Object.keys(actions).map((k) => [k, []]));
for (let round = 0; round < 6; round++)
  for (const [k, [act, ms, after]] of Object.entries(actions)) { const f = await watch(act, ms); if (round) all[k].push(...f); await after(); await page.waitForTimeout(350); }
for (const [k, f] of Object.entries(all)) {
  const s = [...f].sort((a, b) => a - b), at = (q) => s[Math.min(s.length - 1, Math.floor(q * s.length))];
  console.log(`${name} ${k}: ${s.length} frames, median ${at(0.5).toFixed(1)} ms, 95% under ${at(0.95).toFixed(1)}, slowest ${s.at(-1).toFixed(0)}, over 34 ms: ${((100 * s.filter((x) => x > 34).length) / s.length).toFixed(1)}%`);
}
await browser.close();
