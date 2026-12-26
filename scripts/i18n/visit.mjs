// Opens ICEPik's screen states (scripts/lib/app-states.mjs) at one size in one
// language, for scripts/i18n/fit.mjs and scripts/i18n/review-export.mjs, and
// calls visit(page, size, state) on each once it is final: the splash gone,
// the page in the language asked for (<html lang>), animations done and the
// fonts loaded. A state that can't be reached is passed to onDone with why;
// a page in the wrong language stops everything (LanguageError).
//
// Each size gets a fresh browser context with device emulation: phones
// (their short side 480 px or less) with isMobile and touch, tablets with
// touch, as the other checks. The language is shown through the development
// override (needs a build with NEXT_PUBLIC_I18N_DEV=1). Tiles blocked, place
// search and reverse lookup stubbed (guard).

import {
  STEPS,
  LanguageError,
  guard,
  installInitScripts,
  openApp,
  passConsent,
  settle,
  showLanguage,
  url,
  waitForLanguage,
} from "../lib/app-states.mjs";

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
export const isPhone = (width, height) => Math.min(width, height) <= 480;

// Runs every state at one size in one language, calling visit(page, state).
async function runSize(browser, size, code, texts, wanted, visit, onDone) {
  const [width, height] = size.split("x").map(Number);
  const phone = isPhone(width, height);
  const contextOptions = {
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile: phone,
    hasTouch: width < 1280,
    colorScheme: "light",
    timezoneId: "UTC",
    locale: "en-US",
  };
  const context = await browser.newContext(contextOptions);
  await installInitScripts(context);
  await showLanguage(context, code, texts);
  const page = await context.newPage();
  await guard(page);

  const reach = async (state, step) => {
    try {
      if ((await step()) === false) return onDone(size, state, "skipped");
      await waitForLanguage(page, code);
      await settle(page);
      await page.evaluate(() => document.fonts.ready);
      await visit(page, size, state);
      onDone(size, state);
    } catch (error) {
      if (error instanceof LanguageError) throw error;
      onDone(size, state, firstLine(error));
    }
  };

  await page.goto(url, { waitUntil: "domcontentloaded" });
  await waitForLanguage(page, code);
  await page.waitForSelector(".consent-card");
  if (wanted.includes("consent")) await reach("consent", async () => {});
  await passConsent(page);
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
  const layout = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--layout").trim() || "desktop");
  const compact = layout !== "desktop";

  for (const state of wanted) {
    if (state === "consent" || state === "starter") continue;
    await reach(state, async () => {
      await openApp(page);
      return STEPS[state](page, { layout, compact });
    });
  }
  const storage = await context.storageState();
  await context.close();
  return storage.origins.flatMap((o) => o.localStorage).find((item) => item.name === "icepik.policy-version")?.value ?? "";
}

// runSize, then the starter (the screen before an account exists) on its own
// page, as scripts/i18n/leftovers.mjs does: consent given, sign-up held.
export async function visitStates(browser, { size, code, texts = {}, states: wanted, visit, onDone }) {
  const version = await runSize(browser, size, code, texts, wanted.filter((s) => s !== "starter"), visit, onDone);
  if (!wanted.includes("starter")) return;
  const [width, height] = size.split("x").map(Number);
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile: isPhone(width, height),
    hasTouch: width < 1280,
    colorScheme: "light",
    timezoneId: "UTC",
    locale: "en-US",
  });
  await context.addInitScript(
    ({ version }) => {
      localStorage.setItem("icepik.policy-version", version);
      localStorage.setItem("icepik.location", "denied");
      localStorage.setItem("icepik.setup", "done");
      localStorage.setItem("icepik.demo.setup", "done");
    },
    { version },
  );
  await showLanguage(context, code, texts);
  const page = await context.newPage();
  await guard(page);
  await page.route("**/auth/v1/signup**", () => {});
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".starter");
    await waitForLanguage(page, code);
    await settle(page);
    await page.evaluate(() => document.fonts.ready);
    await visit(page, size, "starter");
    onDone(size, "starter");
  } catch (error) {
    if (error instanceof LanguageError) throw error;
    onDone(size, "starter", firstLine(error));
  }
  await context.close();
}

