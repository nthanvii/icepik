// Every screen the checks know, opened in WebKit on a phone, in both modes: it
// opens, throws no error and doesn't scroll sideways.
//   WEBKIT=<pw_run.sh> ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node webkit-all.mjs
import { app, layoutOf, openContext, openMap, webkit } from "./lib/open.mjs";
const browser = await webkit.launch({ executablePath: process.env.WEBKIT }); let good = 0; const bad = [], skipped = new Set();
// These need what only the repo's own flow scripts set up (a photo, a password, notifications).
const FLOWS = /^(newkey|key-error|report-photo|alerts-(on|refused|last|ios|unsupported)|profile-|settings-saved|forgot-demo)/;
const jobs = Object.keys(app.STEPS).filter((n) => !FLOWS.test(n) || (skipped.add(n), false)).flatMap((n) => ["light", "dark"].map((t) => [n, t]));
await Promise.all([0, 1, 2, 3].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) { const [n, theme] = j; const context = await openContext(browser, { size: "phone", theme, scale: 1, extra: { hasTouch: true } }); const errors = [];
  // This Linux build of WebKit reloads the page when the worker for alerts starts.
  await context.addInitScript(() => { if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error("off in this check")); });
  try { context.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0]))); const page = await openMap(context); const ok = await app.STEPS[n](page, await layoutOf(page)); if (ok === false) { skipped.add(n); continue; } await page.waitForTimeout(300); const wide = await page.evaluate(() => document.scrollingElement.scrollWidth > innerWidth || !document.querySelector(".app")); if (wide) errors.push("scrolls sideways"); if (errors.length) bad.push(`${n} ${theme}: ${errors[0]}`); else good++; }
  catch (e) { bad.push(`${n} ${theme}: ${String(e.message).split("\n")[0]}`); } finally { await context.close(); } } }));
console.log(`WebKit ${browser.version()}: ${good} screens fine, ${bad.length} not; left to the flow scripts: ${[...skipped].join(", ")}`); bad.forEach((b) => console.log("  " + b)); await browser.close();
