// Is there something dark behind the iPhone's white clock when ICEPik is
// installed? Gives the page a 47px safe area on top, as a phone with a notch
// has, and reads the colours of that strip in light mode. (Dark mode is as it
// always was: the dark map or a dark page is behind the clock.) Chromium can't
// pretend to be installed, so the page's CSS is read as if it were.
//   ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node status-strip.mjs <out folder>
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { chromium, goTo, openContext, openMap } from "./lib/open.mjs";
const out = resolve(process.argv[2]);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
let failed = 0;
const lum = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
for (const theme of ["light"])
  for (const screen of ["home", "reports", "alert", "report", "settings", "login", "theme"]) {
    const context = await openContext(browser, { size: "phone", theme, scale: 1 });
    await context.route(/\/_next\/static\/.*\.css/, async (route) => {
      const response = await route.fetch();
      const css = await response.text();
      return route.fulfill({ response, body: css.replace(/\(display-mode:\s*standalone\)/g, "all") });
    });
    const page = await openMap(context);
    const client = await context.newCDPSession(page);
    await client.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 47, topMax: 47, bottom: 34, bottomMax: 34 } });
    await client.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] });
    await goTo(page, screen);
    await page.waitForTimeout(500);
    const file = join(out, `strip-${screen}-${theme}.png`);
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 390, height: 120 } });
    const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "crop=390:44:0:0", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e8 });
    // The clock and the battery sit left and right of the notch.
    let worst = 99;
    for (let y = 14; y < 34; y++) for (let x = 0; x < 390; x++) if ((x > 24 && x < 100) || (x > 290 && x < 366)) {
      const i = (y * 390 + x) * 3;
      worst = Math.min(worst, 1.05 / (lum([raw[i], raw[i + 1], raw[i + 2]]) + 0.05));
    }
    const high = await page.evaluate(() => getComputedStyle(document.body, "::before").height);
    if (worst < 4.5) failed++;
    console.log(`${worst >= 4.5 ? "PASS" : "FAIL"}  ${theme} ${screen}: white on the strip has at least ${worst.toFixed(1)}:1  (strip ${high} high)`);
    await context.close();
  }
await browser.close();
process.exit(failed ? 1 : 0);
