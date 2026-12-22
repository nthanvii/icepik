// icons.html: the four icon sets, live, in one small file that works alone.
//   node icons-page.mjs <folder with the look worktrees> <out.html>
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadIcons, markup } from "./lib/render-icons.mjs";
import { TITLES, VARIANTS } from "./lib/icon-names.mjs";

const [root, out] = process.argv.slice(2);
const LOOKS = [["1", "Meltwater"], ["2", "Crosswalk"], ["3", "Foldout"], ["4", "Huddle"]];
const KEEP = ["--surface", "--card", "--line", "--text", "--muted", "--blue-ink", "--red", "--yellow", "--unverified-edge", "--disputed-icon", "--verified-icon", "--control-line"];

function tokens(css, start) {
  const from = css.search(start);
  const open = css.indexOf("{", from);
  let depth = 0, end = open;
  for (; end < css.length; end++) if (css[end] === "{") depth++; else if (css[end] === "}" && --depth === 0) break;
  return Object.fromEntries([...css.slice(open + 1, end).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].replace(/\s+/g, " ").trim()]));
}
// The tokens the page needs, and those they are made of.
function needed(all, names) {
  const found = {};
  const add = (name) => {
    if (found[name] || !all[name]) return;
    found[name] = all[name];
    for (const m of all[name].matchAll(/var\((--[\w-]+)/g)) add(m[1]);
  };
  names.forEach(add);
  return found;
}
const write = (map) => Object.entries(map).map(([k, v]) => `${k}:${v};`).join("");

const sections = [];
const styles = [];
for (const [n, name] of LOOKS) {
  const wt = join(root, name.toLowerCase());
  if (!existsSync(wt)) continue;
  const icons = await loadIcons(wt);
  const css = readFileSync(join(wt, "app/globals.css"), "utf8");
  const dark = tokens(css, /(^|\n):root\s*\{/);
  const light = { ...dark, ...tokens(css, /(^|\n):root\[data-theme="light"\]\s*\{/) };
  const morph = readFileSync(join(wt, "app/morph.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/@property[^}]*\}/g, "").replace(/:root/g, "&").replace(/\n\s*\n/g, "\n").trim();
  styles.push(`.look${n}{${write(needed(dark, KEEP))}}\n[data-theme=light] .look${n}{${write(needed(light, KEEP))}}\n.look${n}{${morph}}`);
  const cells = Object.keys(TITLES).filter((k) => icons[k]).flatMap((k) => (VARIANTS[k] ?? [{}]).map((props) => [k, props]));
  sections.push(`<section class="look look${n}"><h2>${n}. ${name}</h2><div class="grid">${cells
    .map(([k, props], i) => `<button type="button"${k === "StatusIcon" ? ` class="s-${props.status}"` : ""}>${markup(icons[k], props, `l${n}i${i}`)}<span>${TITLES[k](props)}</span></button>`)
    .join("")}</div></section>`);
}
writeFileSync(out, `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ICEPik icons, four looks</title>
<style>
@property --icon-on{syntax:"<number>";inherits:true;initial-value:0}
*{box-sizing:border-box}
body{margin:0;font:1rem/1.4 system-ui,sans-serif;background:#e9ebee;color:#16191e}
[data-theme=dark] body{background:#0c0e11;color:#fff}
header{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:center;justify-content:space-between;padding:.75rem 1rem;background:inherit;border-bottom:1px solid #8886}
h1{font-size:1.125rem;margin:0}
p{margin:.75rem 1rem 0;max-width:42rem}
.tools{display:flex;gap:.5rem;flex-wrap:wrap}
.tools button{font:inherit;min-height:2.75rem;padding:0 1rem;border:1px solid #777;border-radius:.5rem;background:none;color:inherit;cursor:pointer}
main{display:grid;gap:1rem;padding:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,34rem),1fr))}
.look{background:var(--surface);color:var(--text);border-radius:.75rem;padding:1rem}
h2{margin:0 0 .75rem;font-size:1.25rem}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(6.25rem,1fr));gap:.5rem}
.grid button{display:grid;justify-items:center;align-content:start;gap:.5rem;padding:.75rem .25rem;border:1px solid var(--line);border-radius:.5rem;background:none;color:inherit;font:inherit;font-size:.875rem;line-height:1.2;cursor:pointer}
.grid button svg{width:2.75rem;height:2.75rem;overflow:visible}
.grid button[aria-pressed=true]{border-color:var(--control-line);background:var(--card)}
.s-verified svg{color:var(--verified-icon)}.s-unverified svg{color:var(--yellow)}.s-disputed svg{color:var(--disputed-icon)}
.status-edge{stroke:var(--unverified-edge)}
button:focus-visible{outline:3px solid #2f7fd0;outline-offset:2px}
${styles.join("\n")}
</style>
</head>
<body>
<header><h1>ICEPik icons, four looks</h1><div class="tools"><button type="button" id="all">Fill all</button><button type="button" id="mode">Dark</button></div></header>
<p>Tap an icon to fill it, and tap again to empty it. With a mouse, point at one. If your device asks for less motion, the icons fade instead.</p>
<main>${sections.join("\n")}</main>
<script>
const root = document.documentElement, mode = document.getElementById("mode"), all = document.getElementById("all");
const icons = [...document.querySelectorAll(".grid button")];
const theme = (dark) => { root.dataset.theme = dark ? "dark" : "light"; mode.textContent = dark ? "Light" : "Dark"; };
theme(matchMedia("(prefers-color-scheme: dark)").matches);
mode.onclick = () => theme(root.dataset.theme !== "dark");
for (const b of icons) { b.setAttribute("aria-pressed", "false"); b.onclick = () => b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); }
all.onclick = () => { const on = all.textContent === "Fill all"; for (const b of icons) b.setAttribute("aria-pressed", on); all.textContent = on ? "Empty all" : "Fill all"; };
</script>
</body>
</html>
`);
console.log(`${sections.length} looks in ${out}`);
