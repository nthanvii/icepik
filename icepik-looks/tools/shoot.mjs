// Pictures of the seven screens, in both modes, on a phone and a desktop.
//
//   ICEPIK_REPO=<worktree> node shoot.mjs --out <folder>
//     [--screens home,alert] [--modes dark,light] [--sizes phone,desktop]
//     [--scale 2] [--engine webkit] [--png]
//
// The app has to run already (run-look.sh with <worktree> -- node shoot.mjs …).
// Writes <folder>/<screen>-<size>-<mode>.webp (or .png).
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, goTo, openContext, openMap, ready, SCREENS, webkit } from "./lib/open.mjs";
const HERE = dirname(fileURLToPath(import.meta.url));

const option = (name, fallback) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : fallback);
const out = resolve(option("out", "shots"));
const screens = option("screens", Object.keys(SCREENS).join(",")).split(",");
const modes = option("modes", "dark,light").split(",");
const sizes = option("sizes", "phone,desktop").split(",").map((s) => (s.includes("x") ? s.split("x").map(Number) : s));
const scale = Number(option("scale", "2"));
mkdirSync(out, { recursive: true });

const engine = option("engine", "chromium") === "webkit" ? webkit : chromium;
const browser = await engine.launch();
const made = [];
let failed = 0;
await Promise.all(
  sizes.flatMap((size) =>
    modes.map(async (theme) => {
      const context = await openContext(browser, { size, theme, scale });
      let page = await openMap(context);
      for (const [i, screen] of screens.entries()) {
        const file = join(out, `${screen}-${Array.isArray(size) ? size.join("x") : size}-${theme}.png`);
        try {
          if (i) {
            await page.goto("about:blank");
            await page.goto((await import("./lib/open.mjs")).app.url, { waitUntil: "domcontentloaded" });
            await ready(page);
          }
          await goTo(page, screen);
          await page.screenshot({ path: file });
          made.push(file);
        } catch (error) {
          failed++;
          await page.screenshot({ path: file.replace(".png", ".failed.png") }).catch(() => {});
          console.error(`${screen} ${size} ${theme}: ${String(error.message).split("\n")[0]}`);
        }
      }
      await context.close();
    }),
  ),
);
await browser.close();
if (!process.argv.includes("--png"))
  execFileSync("python3", ["-I", join(HERE, "lib/to-webp.py"), ...made]);
console.log(`${made.length} pictures in ${out}${failed ? `, ${failed} FAILED` : ""}`);
process.exit(failed ? 1 : 0);
