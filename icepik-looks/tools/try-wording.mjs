// Shows suggested wordings in Settings, General, without putting them in the
// app (the development override), and measures that they fit at 390 and 360px.
//   ICEPIK_REPO=<worktree> run-look.sh with <worktree> -- node try-wording.mjs <out folder>
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { app, chromium, goTo, openContext, openMap } from "./lib/open.mjs";
const out = resolve(process.argv[2]);
mkdirSync(out, { recursive: true });
const WORDS = {
  "settings.setupIntro": "Go through light or dark, your account, location, saved places and alerts again, one step at a time.",
  "settings.setupIntroDemo": "Go through light or dark, your account, location and saved places again, one step at a time.",
};
const browser = await chromium.launch();
for (const [key, demo] of [["settings.setupIntro", false], ["settings.setupIntroDemo", true]])
  for (const width of [390, 360])
    for (const name of ["before", "after"]) {
      const context = await openContext(browser, { size: [width, 844], theme: "light", scale: 2, extra: {} });
      if (demo) await context.addInitScript(() => localStorage.setItem("icepik.demo.setup", "done"));
      if (name === "after") await app.showLanguage(context, "en", WORDS);
      const page = await openMap(context, demo ? "/demo" : "/");
      await goTo(page, "settings-general");
      const card = page.locator(".pane-group").filter({ hasText: "one step at a time" }).last();
      await card.scrollIntoViewIfNeeded();
      const seen = await card.evaluate((el) => {
        const p = [...el.querySelectorAll("p, small, span")].find((x) => x.textContent.includes("one step at a time")) ?? el;
        const range = document.createRange(); range.selectNodeContents(p);
        return { text: p.textContent, lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size, cut: p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1, sideways: document.scrollingElement.scrollWidth > innerWidth };
      });
      console.log(`${key} ${width}px ${name}: ${seen.lines} lines, ${seen.cut || seen.sideways ? "DOESN'T FIT" : "fits"}: ${seen.text}`);
      if (width === 390) await card.screenshot({ path: join(out, `${demo ? "0.2" : "0.1"}-${name}.png`) });
      await context.close();
    }
await browser.close();
