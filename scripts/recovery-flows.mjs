// Drives every account-recovery flow in Chromium, on the real map (/) and on
// the demo (/demo), and checks what the person sees and what the browser
// keeps:
//
//   - Save account shows the recovery key once, in full, with Copy;
//   - "Make a new recovery key" asks for the password and replaces the key;
//   - "Forgot password?" takes the key with or without dashes and spaces,
//     shows a new key and logs in; a used key, a wrong key and an unknown
//     username all get the same answer;
//   - a saved account without a key is asked once, after logging in;
//   - closing Settings while a key shows asks first;
//   - while a key is being made, Close, Escape, Back and a press outside don't
//     close Settings or the setup, for 30 seconds at most, and the key shows;
//   - a log-in or a deletion that ends after the person has gone on to
//     something else says so, and neither closes nor moves what is open then;
//   - on /demo any letters and numbers work as the key, and the screen says
//     so; the real map never says so and needs the real key;
//   - the demo's reset reaches only the demo project (stand-in only);
//   - while Supabase's sign-in service is down or silent, the page still comes
//     within seconds, and the account is there afterwards (stand-in only);
//   - Clear this device: no cookie of an account, the map's or the demo's, is
//     left at the moment the terms show, whatever the sign-in service does,
//     and none comes back (stand-in only);
//   - no key is ever in localStorage, sessionStorage, IndexedDB, cookies, a
//     request URL or the server's output.
//
//   node scripts/recovery-flows.mjs     against the stand-ins (see below)
//   Options: --url http://127.0.0.1:3000  --server-log <file with the app's
//            output>  --only save,forgot,...  --shots <dir> (screenshots for
//            a person, at device scale factor 1)
//
// Stand-ins: build the app as in scripts/mock-supabase.mjs, with the demo on
// a second stand-in (MOCK_DEMO=1 MOCK_PORT=54322), and start it with
// SUPABASE_SECRET_KEY=test-secret-key DEMO_SUPABASE_SECRET_KEY=test-secret-key.
//
// Against real Supabase projects (the demo project as a test project), set
// ICEPIK_SCRATCH_PROJECT=yes and --live; the CAPTCHA must accept Cloudflare's
// test token (see scripts/supabase-live-checks.mjs). --live skips the checks
// that need a stand-in (the request lists) and the interrupted save, which
// is then done by blocking the sign-in in the browser as well.
//
// It prints only what passed and failed: never a password, a recovery key or
// a request's headers or body. Test usernames start with rktest_.
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { either, holdToTheEnd, setupTo } from "./lib/app-states.mjs";
import { cli, summary } from "./lib/cli.mjs";
import { liveFeed } from "./lib/live-feed.mjs";
import { opened } from "./lib/opened.mjs";

cli({
  name: "scripts/recovery-flows.mjs",
  about: "drives every account-recovery flow in Chromium, on the map and the demo, against the stand-ins.",
  flags: { url: "url:the app (default http://127.0.0.1:3000)", "server-log": "file:the app's output, checked for leaks", only: "a,b:only these flows (save, forgot, …)", shots: "dir:screenshots for a person" },
  switches: { live: "against real projects (ICEPIK_SCRATCH_PROJECT=yes; see the top of this file)" },
  example: "node scripts/recovery-flows.mjs --server-log /tmp/app.log",
});

const { chromium } = createRequire(import.meta.url)("playwright");

function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}
const url = option("url", "http://127.0.0.1:3000");
const serverLog = option("server-log");
const shots = option("shots");
const only = option("only")?.split(",");
const liveRun = process.argv.includes("--live");
if (liveRun && process.env.ICEPIK_SCRATCH_PROJECT !== "yes") {
  console.error("Refusing --live: set ICEPIK_SCRATCH_PROJECT=yes to confirm the app points at a test project.");
  process.exit(2);
}
const MOCKS = { real: "http://127.0.0.1:54321", demo: "http://127.0.0.1:54322" };
const KEY_FORMAT = /^([0-9a-f]{4}-){7}[0-9a-f]{4}$/;
const NO_MATCH = "That username and recovery key don't match.";

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
// Errors print their first line only: Playwright's call logs can hold
// request headers.
for (const event of ["unhandledRejection", "uncaughtException"]) {
  process.on(event, (error) => {
    console.error(`Stopped: ${firstLine(error)}`);
    process.exit(2);
  });
}

// --- Results ---------------------------------------------------------------

const results = [];
const failed = [];
function check(name, ok, detail = "") {
  results.push(ok);
  if (!ok) failed.push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `\n      ${detail}` : ""}`);
  return ok;
}

// Everything secret this run made: scanned for at the end, never printed.
const secrets = new Set();
const remember = (value) => {
  if (!value) return value;
  secrets.add(value);
  if (KEY_FORMAT.test(value)) secrets.add(value.replace(/-/g, ""));
  return value;
};
const newPassword = () => remember(`${randomBytes(9).toString("base64url")} rk test words`);
const newUsername = () => `rktest_${randomBytes(5).toString("hex")}`;

// --- Driving the app -------------------------------------------------------

const browser = await chromium.launch();
const requestUrls = [];

// No map tiles, and neither the place search nor the reverse lookup.
async function blockServices(page) {
  await page.route("**/*cartocdn.com/**", (route) => route.abort());
  await page.route("**/api/search**", (route) => route.fulfill({ contentType: "application/json", body: "[]" }));
  await page.route("**/api/reverse**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ street: "Market Street", block: null }) }),
  );
}

async function newPage(path = "/", size = "1280x800", { setup = false } = {}) {
  const [width, height] = size.split("x").map(Number);
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: width < 1280,
    timezoneId: "UTC",
    locale: "en-US",
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: url });
  // No location prompt, and the setup (scripts/setup-flows.mjs) done, or not.
  await context.addInitScript((setup) => {
    localStorage.setItem("icepik.location", "denied");
    if (setup) return;
    localStorage.setItem("icepik.setup", "done");
    localStorage.setItem("icepik.demo.setup", "done");
  }, setup);
  const page = await context.newPage();
  await blockServices(page);
  page.on("request", (request) => requestUrls.push(request.url()));
  page.on("pageerror", (error) => console.error(`      page error: ${firstLine(error)}`));
  await page.goto(`${url}${path}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".consent-text");
  await page.waitForFunction(
    () => {
      const box = document.querySelector(".consent-text");
      box.scrollTop = 0;
      box.scrollTop = box.scrollHeight;
      return document.querySelector(".consent-agree")?.getAttribute("aria-disabled") === "false";
    },
    null,
    { polling: 250 },
  );
  await page.click(".consent-agree");
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 60000 });
  await page.waitForFunction(() => !document.querySelector(".starter"), null, { timeout: 60000 });
  return page;
}

async function openSettings(page) {
  const rail = await page.locator(".rail-settings").isVisible();
  await page.click(rail ? ".rail-settings" : ".panel-settings");
  // The button opens the profile menu; its Account entry opens Settings there.
  await page.click('#profile-menu [data-tab="account"]');
  await opened(page, ".modal .settings");
}

// The app's notice, as screen readers hear it (the last status line on the page).
const notice = (page) =>
  page.evaluate(() => [...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1)?.textContent ?? "");
// The form's message after the last submit: a new message element (the forms
// clear their message while sending), or a changed text. The app puts focus in
// the field to fix a frame after the message (focusInvalid() in lib/focus.ts),
// so this waits two frames: filling a field in between would type the rest
// into that one.
async function formError(page) {
  await page.waitForFunction(
    () => {
      const error = document.querySelector(".modal .form-error");
      return error && (!error.dataset.read || error.dataset.read !== error.textContent);
    },
    null,
    { timeout: 30000 },
  );
  return page.evaluate(async () => {
    const error = document.querySelector(".modal .form-error");
    error.dataset.read = error.textContent;
    const text = error.textContent;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return text;
  });
}
const heading = (page) => page.locator(".modal .settings h3").first().textContent();

async function shot(page, name) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  // The key on screen is replaced by a placeholder before any picture.
  await page.evaluate(() => {
    for (const box of document.querySelectorAll(".recovery-key")) {
      box.querySelectorAll("span").forEach((span, i, all) => {
        span.textContent = i < all.length - 1 ? "xxxx-" : "xxxx";
      });
    }
  });
  await page.screenshot({ path: join(shots, `${name}.png`) });
}

// Reads the key on screen (kept in memory only) and checks it's all in view.
async function readKey(page) {
  await page.waitForSelector(".recovery-key").catch(async (error) => {
    const message = page.locator(".modal .form-error").first();
    const said = (await message.count()) ? await message.textContent() : "nothing";
    throw new Error(`No recovery key shows, and the form says: ${said}`, { cause: error });
  });
  const { text, visible } = await page.evaluate(() => {
    const box = document.querySelector(".recovery-key");
    const outer = box.getBoundingClientRect();
    const spans = [...box.querySelectorAll("span")];
    const inside = spans.every((span) => {
      const r = span.getBoundingClientRect();
      return r.left >= outer.left - 0.5 && r.right <= outer.right + 0.5 && r.top >= outer.top - 0.5 && r.bottom <= outer.bottom + 0.5;
    });
    const noScroll = box.scrollWidth <= box.clientWidth + 1 && box.scrollHeight <= box.clientHeight + 1;
    // Each group stays on one line.
    const whole = spans.every((span) => span.getClientRects().length === 1);
    const onScreen = outer.left >= 0 && outer.right <= innerWidth;
    return { text: box.textContent, visible: inside && noScroll && whole && onScreen };
  });
  return { key: remember(text), visible };
}

async function finishKey(page) {
  await page.check(".check-row input");
  await page.getByRole("button", { name: either("Done", true) }).click();
}

async function save(page, username, password) {
  await openSettings(page);
  await page.click('[data-opens="save"]');
  await fillSave(page, username, password);
}

async function fillSave(page, username, password) {
  await page.waitForSelector(".account-form");
  await page.getByLabel(either("Username")).fill(username);
  await page.getByLabel(either("Password")).first().fill(password);
  await page.getByLabel(either("Repeat password")).fill(password);
  await page.click('.account-form button[type="submit"]');
}

async function openForgot(page) {
  await openSettings(page);
  await page.click('[data-opens="login"]');
  await page.waitForSelector(".account-form");
  await page.click('[data-opens="forgot"]');
  await page.waitForSelector(".account-form input[maxlength='64']");
}

async function forgot(page, username, key, password) {
  await page.getByLabel(either("Username")).fill(username);
  await page.getByRole("textbox", { name: either("Recovery key") }).fill(key);
  await page.getByLabel(either("New password")).first().fill(password);
  await page.getByLabel(either("Repeat new password")).fill(password);
  await page.click('.account-form button[type="submit"]');
}

async function login(page, username, password) {
  await openSettings(page);
  await page.click('[data-opens="login"]');
  await fillLogin(page, username, password);
}

async function fillLogin(page, username, password) {
  await page.waitForSelector(".account-form");
  await page.getByLabel(either("Username")).fill(username);
  await page.locator('.account-form input[type="password"]').fill(password);
  // Enter once the security check (if any) has given its token: a click can
  // land while the check's widget still moves the form.
  await page.waitForSelector('.account-form button[type="submit"]:not([disabled])', { timeout: 60000 });
  await page.waitForTimeout(500);
  await page.press('.account-form input[type="password"]', "Enter");
}

// The setup's Log in or Save account form.
async function setupForm(page, label) {
  const NEXT = '.modal-layer[data-kind="setup"] [data-setup-next]';
  await opened(page, NEXT);
  await setupTo(page, "account-choose");
  await page.locator(".setup-choice").filter({ hasText: either(label) }).click();
  // Phones show the choice's warnings on a page of their own.
  if (await page.locator(".setup-bar").count()) {
    await page.click(NEXT);
    await page.waitForSelector(".setup-risks");
  }
  await page.click(NEXT);
}

// Holds back the answer to a request the server has already done, until
// letGo(). asked: once that request has been sent.
async function holdAnswer(page, address, method = "POST") {
  let letGo, askedNow;
  const until = new Promise((resolve) => (letGo = resolve));
  const asked = new Promise((resolve) => (askedNow = resolve));
  await page.route(address, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    const response = await route.fetch();
    askedNow();
    await until;
    await route.fulfill({ response }).catch(() => {});
  });
  return { asked, letGo };
}
const appears = (page, selector, timeout = 5000) => page.waitForSelector(selector, { timeout }).then(() => true, () => false);

// Every place the browser keeps things, for one page.
async function storedValues(page) {
  const inPage = await page.evaluate(async () => {
    const out = [document.cookie, location.href, history.length ? location.href : ""];
    for (const store of [localStorage, sessionStorage]) {
      for (let i = 0; i < store.length; i++) out.push(store.key(i), store.getItem(store.key(i)));
    }
    const dbs = indexedDB.databases ? await indexedDB.databases() : [];
    out.push(...dbs.map((db) => db.name));
    return out;
  });
  const cookies = (await page.context().cookies()).flatMap((c) => [c.name, decodeURIComponent(c.value)]);
  return [...inPage, ...cookies].join("\n");
}
const holdsSecret = (text) => [...secrets].some((s) => s.length >= 8 && text.toLowerCase().includes(s.toLowerCase()));

const mockLog = async (which, clear = false) =>
  liveRun ? [] : (await fetch(`${MOCKS[which]}/__mock/requests`, { method: clear ? "POST" : "GET" })).json();

const wants = (name) => !only || only.includes(name);

// --- The flows -------------------------------------------------------------

const real = { username: newUsername(), password: newPassword() };
let currentKey = null;

if (wants("save")) {
  const page = await newPage("/");
  await save(page, real.username, real.password);
  const { key, visible } = await readKey(page);
  currentKey = key;
  check("Save account shows the recovery key (8 groups of 4)", KEY_FORMAT.test(key));
  check("The key is shown in full, with no scrolling", visible);
  check("The key screen says the account is saved", (await page.locator(".account-card p").first().textContent()).includes(`saved as ${real.username}`));
  await shot(page, "key-after-save");
  await page.getByRole("button", { name: either("Copy", true) }).click();
  await page.waitForFunction(() => document.querySelector(".account-card [role=status]")?.textContent);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  check("Copy puts the key on the clipboard", copied === key);
  await page.getByRole("button", { name: either("Done", true) }).click();
  const nudged = await page.locator(".modal .form-error").isVisible();
  const focused = await page.evaluate(() => document.activeElement?.matches(".check-row input"));
  check("Done before ticking the box says so and moves focus to the box", nudged && focused);

  // Escape while the key shows asks first; saying no keeps the key.
  let asked = 0;
  page.once("dialog", (dialog) => {
    asked++;
    void dialog.dismiss();
  });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check("Closing Settings while the key shows asks first", asked === 1 && (await page.locator(".recovery-key").isVisible()));

  check("The key is in no browser storage, cookie or URL", !holdsSecret(await storedValues(page)));
  await finishKey(page);
  await page.waitForSelector('[data-opens="newkey"]');
  const focusedButton = await page.evaluate(() => document.activeElement?.getAttribute("data-opens"));
  check("Done goes back to Settings, on Make a new recovery key", focusedButton === "newkey");
  check("Settings says the account was saved", (await notice(page)).includes("Account saved"));
  check("The key is gone from the page after Done", !holdsSecret(await page.content()));

  // Make a new recovery key: the password first.
  await page.click('[data-opens="newkey"]');
  await page.waitForSelector(".account-form");
  await shot(page, "make-new-key");
  await page.locator('.account-form input[type="password"]').fill("not the password at all");
  await page.click('.account-form button[type="submit"]');
  check("Make a new recovery key refuses a wrong password", (await formError(page)) === "That password is wrong.");
  await page.locator('.account-form input[type="password"]').fill(real.password);
  await page.click('.account-form button[type="submit"]');
  const next = await readKey(page);
  check("Make a new recovery key shows a new key", KEY_FORMAT.test(next.key) && next.key !== currentKey);
  const oldKey = currentKey;
  currentKey = next.key;
  await finishKey(page);
  await page.waitForSelector('[data-opens="newkey"]');
  check("Settings says the old key no longer works", (await notice(page)).includes("old one no longer works"));
  await page.context().close();

  // Phone B: Forgot password.
  const phone = await newPage("/");
  await openForgot(phone);
  check("The real reset screen has no demo note", !(await phone.content()).includes("Demo only"));
  await shot(phone, "forgot-password");
  await forgot(phone, real.username, oldKey, newPassword());
  const replaced = await formError(phone);
  check("A replaced key is refused", replaced === NO_MATCH, replaced);
  await forgot(phone, newUsername(), currentKey, newPassword());
  const unknown = await formError(phone);
  check("An unknown username gets exactly the same answer", unknown === replaced, unknown);
  await forgot(phone, real.username, randomBytes(16).toString("hex"), newPassword());
  check("A made-up key in the right form is refused on the real map", (await formError(phone)) === NO_MATCH);
  await forgot(phone, real.username, "hello123", newPassword());
  check("A key in the wrong form is caught before sending", (await formError(phone)).startsWith("Check your recovery key"));
  // The right key, in capitals with spaces instead of dashes.
  real.password = newPassword();
  await forgot(phone, real.username, currentKey.replace(/-/g, " ").toUpperCase(), real.password);
  const afterReset = await readKey(phone);
  check("The right key with spaces and capitals resets the password and shows a new key", KEY_FORMAT.test(afterReset.key) && afterReset.key !== currentKey);
  check("The reset logs in at once", (await phone.locator(".account-card p").first().textContent()).includes(`logged in as ${real.username}`));
  const usedKey = currentKey;
  currentKey = afterReset.key;
  await shot(phone, "key-after-reset");
  await finishKey(phone);
  await phone.waitForSelector(".modal", { state: "detached" });
  check("Done closes Settings, logged in", (await notice(phone)).includes(`Logged in as ${real.username}`));
  await openSettings(phone);
  check("Settings shows the saved account", (await phone.locator('section[aria-labelledby="account-title"]').textContent()).includes(real.username));
  await shot(phone, "settings-saved");
  await phone.context().close();

  // Phone C: the used key no longer works; the new one works without dashes.
  const third = await newPage("/");
  await openForgot(third);
  await forgot(third, real.username, usedKey, newPassword());
  check("A used key no longer works", (await formError(third)) === NO_MATCH);
  real.password = newPassword();
  await forgot(third, real.username, currentKey.replace(/-/g, ""), real.password);
  const plain = await readKey(third);
  check("The key without dashes works too", KEY_FORMAT.test(plain.key));
  currentKey = plain.key;
  check("No key is in browser storage after a reset", !holdsSecret(await storedValues(third)));
  await finishKey(third);
  await third.context().close();
}

if (wants("nokey")) {
  // An interrupted save: the sign-in after saving fails.
  const account = { username: newUsername(), password: newPassword() };
  const page = await newPage("/");
  await page.route("**/auth/v1/token?grant_type=password*", (route) => route.abort(), { times: 1 });
  await save(page, account.username, account.password);
  await page.waitForSelector('[data-opens="newkey"]');
  check("An interrupted save says the account is saved and to make the key", (await notice(page)).includes("Make your recovery key in Settings"));
  check("Settings says the account has no key and offers one", (await page.locator('[data-opens="newkey"]').textContent()) === "Make a recovery key");
  await page.context().close();

  // Logging in to it asks once to make one.
  const other = await newPage("/");
  await login(other, account.username, account.password);
  await other.waitForSelector(".account-form .primary-button:text('Make my recovery key')");
  check("Logging in to an account without a key asks to make one", (await heading(other)) === "Make a recovery key");
  await shot(other, "make-a-key-after-login");
  await other.getByRole("button", { name: either("Make my recovery key") }).click();
  const made = await readKey(other);
  check("It makes the key at once, without the password again", KEY_FORMAT.test(made.key));
  await finishKey(other);
  await other.waitForSelector(".modal", { state: "detached" });
  check("Done closes Settings, logged in", (await notice(other)).includes(`Logged in as ${account.username}`));
  await other.context().close();

  // With a key, logging in doesn't ask.
  const again = await newPage("/");
  await login(again, account.username, account.password);
  await again.waitForSelector(".modal", { state: "detached" });
  check("Logging in to an account with a key doesn't ask", (await notice(again)).includes("Logged in as"));
  await again.context().close();
}

if (wants("closing")) {
  // The ways out of Settings and the setup while their form works.
  const ways = {
    Escape: (page) => page.keyboard.press("Escape"),
    // Off while the form works, so not page.click(), which would wait.
    Close: (page) => page.locator(".modal-layer:not([hidden]) .modal-head .icon-button").click({ force: true }),
    Outside: (page) => page.mouse.click(5, 400),
    Back: (page) => page.goBack(),
  };
  const formShows = (page) => page.locator(".modal-layer:not([hidden]) .account-form").count().then(Boolean);
  // Tries each way out, then lets the answer through. Says which one closed it.
  async function tryToLeave(page, name, names, held) {
    await held.asked;
    let left = null;
    for (const way of names) {
      if (left) break;
      await ways[way](page);
      await page.waitForTimeout(400);
      if (!(await formShows(page))) left = way;
    }
    const asks = await page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
    held.letGo();
    const shown = await appears(page, ".recovery-key");
    check(`${name}: ${names.join(", ")} don't close it while the key is being made, and the key shows`, !left && shown, `${left ?? "nothing"} closed it; the key ${shown ? "shows" : "never shows"}`);
    return { shown, asks };
  }
  const KEY = "**/rest/v1/rpc/create_recovery_key";
  const submit = '.account-form button[type="submit"]';
  // A new page, back in Settings, with an account that was just saved.
  async function savedAccount() {
    const page = await newPage("/");
    const account = { username: newUsername(), password: newPassword() };
    await save(page, account.username, account.password);
    account.key = (await readKey(page)).key;
    await finishKey(page);
    return { page, account };
  }

  const page = await newPage("/");
  const saving = await holdAnswer(page, KEY);
  await save(page, newUsername(), newPassword());
  const saved = await tryToLeave(page, "Save account", ["Escape", "Close", "Outside", "Back"], saving);
  check("The browser asks before the page is left while the key is being made", saved.asks);
  if (saved.shown) {
    await readKey(page);
    let asked = 0;
    page.once("dialog", (dialog) => {
      asked++;
      void dialog.dismiss();
    });
    await page.click(".modal-head .icon-button");
    check("Then Close asks first, as before", asked === 1 && (await page.locator(".recovery-key").isVisible()));
  }
  await page.context().close();

  const { page: again, account: one } = await savedAccount();
  await again.click('[data-opens="newkey"]');
  await again.waitForSelector(".account-form");
  const making = await holdAnswer(again, KEY);
  await again.locator('.account-form input[type="password"]').fill(one.password);
  await again.click(submit);
  if ((await tryToLeave(again, "Make a new recovery key", ["Close", "Escape", "Outside", "Back"], making)).shown) await readKey(again);
  await again.context().close();

  // The question after a log-in to an account without a key.
  const question = await newPage("/");
  await question.route("**/rest/v1/rpc/has_recovery_key", (route) => route.fulfill({ json: false, headers: { "access-control-allow-origin": "*" } }));
  await login(question, one.username, one.password);
  await question.waitForSelector(".account-form .primary-button:text('Make my recovery key')");
  const first = await holdAnswer(question, KEY);
  await question.getByRole("button", { name: either("Make my recovery key") }).click();
  if ((await tryToLeave(question, "Make my recovery key, after a log-in", ["Back", "Escape", "Close", "Outside"], first)).shown) await readKey(question);
  await question.context().close();

  // Forgot password: the server action, a POST to the page itself.
  const { page: other, account: two } = await savedAccount();
  await other.context().close();
  const lost = await newPage("/", "390x844");
  await openForgot(lost);
  const resetting = await holdAnswer(lost, `${url}/`);
  await forgot(lost, two.username, two.key, newPassword());
  if ((await tryToLeave(lost, "Forgot password", ["Escape", "Close", "Back"], resetting)).shown) await readKey(lost);
  await lost.context().close();

  // The setup, on a phone and on desktop.
  for (const [size, names] of [["390x844", ["Back", "Escape", "Close"]], ["1280x800", ["Escape", "Close", "Back"]]]) {
    const setup = await newPage("/", size, { setup: true });
    const held = await holdAnswer(setup, KEY);
    await setupForm(setup, "Create an account");
    await fillSave(setup, newUsername(), newPassword());
    if ((await tryToLeave(setup, `Save account in the setup, ${size}`, names, held)).shown) await readKey(setup);
    await setup.context().close();
  }

  // An answer that never comes holds nobody: 30 seconds, on a clock that the
  // check moves on.
  const stalled = await newPage("/");
  await stalled.clock.install();
  const never = await holdAnswer(stalled, KEY);
  await save(stalled, newUsername(), newPassword());
  await never.asked;
  await stalled.clock.fastForward(25000);
  await stalled.keyboard.press("Escape");
  await stalled.waitForTimeout(400);
  const held = await formShows(stalled);
  await stalled.clock.fastForward(6000);
  await stalled.keyboard.press("Escape");
  await stalled.waitForTimeout(400);
  check("When no answer comes, closing works again after 30 seconds", held && !(await formShows(stalled)), held ? "the form still shows" : "it closed before that");
  never.letGo();
  await stalled.context().close();

  // The new key has arrived, and only the log-in that follows hangs.
  const { page: before, account: three } = await savedAccount();
  await before.context().close();
  const slow = await newPage("/");
  // Before anything opens: its clock starts at 0, and the app compares the
  // time of a press with when something opened.
  await slow.clock.install();
  await openForgot(slow);
  const signIn = await holdAnswer(slow, "**/auth/v1/token?grant_type=password*");
  await forgot(slow, three.username, three.key, newPassword());
  await signIn.asked;
  await slow.clock.fastForward(11000);
  const shown = await appears(slow, ".recovery-key");
  check("After a reset the new key shows, also when logging in doesn't end", shown);
  if (shown) {
    await readKey(slow);
    check("...and the screen doesn't say that this device is logged in", !(await slow.locator(".account-card p").first().textContent()).includes("logged in"));
    await finishKey(slow);
    check("Done goes to Log in then", (await heading(slow)) === "Log in to a saved account", await heading(slow));
  }
  signIn.letGo();
  await slow.context().close();
}

if (wants("late")) {
  const LOG_IN = "**/auth/v1/token?grant_type=password*";
  const says = (page, text) => page.waitForFunction((text) => [...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1)?.textContent.includes(text), text, { timeout: 5000 }).then(() => page.waitForTimeout(400)).then(() => true, () => false);
  const shows = (page, selector) => page.locator(`.modal-layer:not([hidden]) ${selector}`).count().then(Boolean);
  const account = { username: newUsername(), password: newPassword() };
  const first = await newPage("/");
  await save(first, account.username, account.password);
  await readKey(first);
  await first.context().close();

  // The form is left while it works, and Know Your Rights opened.
  async function goOn(page, held) {
    await held.asked;
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal", { state: "detached" });
    await page.click(".rail-rights");
    await opened(page, ".modal .rights");
    held.letGo();
  }
  // hasKey: whether the account has a recovery key; without one, Log in asks to make it.
  for (const hasKey of [true, false]) {
    const page = await newPage("/");
    await page.route("**/rest/v1/rpc/has_recovery_key", (route) => route.fulfill({ json: hasKey, headers: { "access-control-allow-origin": "*" } }));
    const held = await holdAnswer(page, LOG_IN);
    await login(page, account.username, account.password);
    await goOn(page, held);
    const said = await says(page, `Logged in as ${account.username}`);
    const open = await shows(page, ".rights");
    check(`A log-in that ends late ${hasKey ? "" : "(no recovery key) "}says so and leaves Know Your Rights open`, said && open, `${said ? "said so" : "said nothing"}, ${open ? "still open" : "closed"}`);
    await page.context().close();
  }

  // Back in Settings on a phone: the sections, which stay.
  const phone = await newPage("/", "390x844");
  const back = await holdAnswer(phone, LOG_IN);
  await login(phone, account.username, account.password);
  await back.asked;
  await phone.goBack();
  await phone.waitForSelector('.modal [data-opens="login"]');
  back.letGo();
  check("...and after Back, Settings stays open", (await says(phone, `Logged in as ${account.username}`)) && (await shows(phone, ".settings")));
  await phone.context().close();

  // An account that isn't saved: hold the button (the check moves the clock
  // on), then the last question.
  const gone = await newPage("/");
  const deleting = await holdAnswer(gone, "**/rest/v1/rpc/delete_my_account");
  await openSettings(gone);
  await gone.click('#settings-tab-privacy');
  await gone.click('[data-opens="delete"]');
  await gone.clock.install();
  await gone.press(".modal .hold-button", "Enter");
  await gone.clock.fastForward(11000);
  await gone.click('.modal button[type="submit"].danger-button');
  await goOn(gone, deleting);
  const said = await says(gone, "Your account was deleted");
  const open = await shows(gone, ".rights");
  check("A deletion that ends late says so and leaves Know Your Rights open", said && open, `${said ? "said so" : "said nothing"}, ${open ? "still open" : "closed"}`);
  await gone.context().close();

  // The setup: Back while the log-in runs, then on without it.
  const NEXT = '.modal-layer[data-kind="setup"] [data-setup-next]';
  const step = (page) => page.evaluate(() => document.querySelector("#setup-step-place")?.textContent.match(/Step (\d)/)?.[1]);
  for (const size of ["390x844", "1280x800"]) {
    const setup = await newPage("/", size, { setup: true });
    const held = await holdAnswer(setup, LOG_IN);
    await setupForm(setup, "Log in to an existing account");
    await fillLogin(setup, account.username, account.password);
    await held.asked;
    await setup.goBack();
    await setup.waitForSelector(".setup [data-setup-next]");
    // Phones: from the choice's warnings back to the choices.
    if (await setup.locator(".setup-bar").count()) await setup.click("[data-setup-back]");
    await setup.locator(".setup-choice").filter({ hasText: either("Stay anonymous") }).click();
    for (let i = 0; i < 6 && (await step(setup)) !== "5"; i++) await setup.click(NEXT);
    const before = await step(setup);
    held.letGo();
    const heard = await says(setup, `Logged in as ${account.username}`);
    check(`In the setup, ${size}, a log-in that ends late says so and moves nobody to another step`, heard && before === "5" && (await step(setup)) === "5", `${heard ? "said so" : "said nothing"}, step ${before}, then ${await step(setup)}`);
    await setup.context().close();
  }
  const usual = await newPage("/", "390x844", { setup: true });
  await setupForm(usual, "Log in to an existing account");
  await fillLogin(usual, account.username, account.password);
  check("A log-in that nobody left goes on to the next step, as before", (await says(usual, `Logged in as ${account.username}`)) && (await step(usual)) === "4", `step ${await step(usual)}`);
  await usual.context().close();
}

if (wants("demo")) {
  const account = { username: newUsername(), password: newPassword() };
  const page = await newPage("/demo");
  await save(page, account.username, account.password);
  const saved = await readKey(page);
  check("Demo: Save account shows a recovery key", KEY_FORMAT.test(saved.key) && saved.visible);
  await finishKey(page);
  await page.context().close();

  const phone = await newPage("/demo");
  await openForgot(phone);
  check("Demo: the reset screen has the demo note", (await phone.locator(".account-form small").allTextContents()).some((t) => t.startsWith("Demo only: any letters and numbers")));
  await shot(phone, "forgot-password-demo");
  await forgot(phone, account.username, "abc!", newPassword());
  check("Demo: a key with other characters is caught", (await formError(phone)) === "On the demo, the key can be any letters and numbers.");
  await forgot(phone, newUsername(), "hello123", newPassword());
  check("Demo: an unknown username is refused", (await formError(phone)) === NO_MATCH);
  await mockLog("real", true);
  await mockLog("demo", true);
  account.password = newPassword();
  await forgot(phone, account.username, "Hello 123 any key", account.password);
  const reset = await readKey(phone);
  check("Demo: any letters and numbers reset the password and show a new key", KEY_FORMAT.test(reset.key));
  check("Demo: the reset logs in at once", (await phone.locator(".account-card p").first().textContent()).includes(`logged in as ${account.username}`));
  if (!liveRun) {
    const realLog = await mockLog("real");
    const demoLog = await mockLog("demo");
    check("Demo: the reset never reached the real project", !realLog.some((r) => r.secretKey || r.path.includes("admin") || r.path.includes("recovery_key")));
    check(
      "Demo: the reset used the demo project's secret key",
      demoLog.some((r) => r.secretKey && r.path.startsWith("/auth/v1/admin/users/")) &&
        demoLog.some((r) => r.secretKey && r.path === "/rest/v1/rpc/replace_recovery_key"),
    );
  }
  await finishKey(phone);
  await phone.waitForSelector(".modal", { state: "detached" });
  await phone.context().close();

  // The real map refuses the same made-up key for a real account.
  if (!only || only.includes("save")) {
    const realPage = await newPage("/");
    await openForgot(realPage);
    await forgot(realPage, real.username, "hello123", newPassword());
    check("The real map doesn't take any letters and numbers", (await formError(realPage)).startsWith("Check your recovery key"));
    await realPage.context().close();
  }
}

if (wants("sizes")) {
  // The key in full at every size, down to 320 px wide.
  const sizes = ["1280x800", "1024x768", "820x1180", "768x1024", "390x844", "360x667", "844x390", "320x568", "320x200"];
  const failed = [];
  for (const size of sizes) {
    const page = await newPage("/", size);
    await save(page, newUsername(), newPassword());
    const { visible } = await readKey(page);
    if (!visible) failed.push(size);
    await page.context().close();
  }
  check(`The key is shown in full at ${sizes.length} sizes, down to 320 px wide`, failed.length === 0, failed.join(", "));
}

if (wants("keyboard")) {
  // The key field: reachable by Tab, named for screen readers, and the
  // form sends with Enter.
  const page = await newPage("/");
  await openForgot(page);
  // With CAPTCHA on, Reset password works (and takes focus) once the check
  // has given a token, as on Log in.
  await page.waitForSelector('.account-form button[type="submit"]:not([disabled])', { timeout: 60000 });
  const order = [];
  await page.focus(".account-form input[autocomplete='username']");
  // Until six named stops (the check's frame has a few stops of its own).
  for (let i = 0; i < 16 && order.filter((name) => name !== "security check").length < 6; i++) {
    order.push(await page.evaluate(() => {
      const el = document.activeElement;
      if (el?.tagName === "IFRAME" || el?.closest(".captcha")) return "security check";
      return el?.closest("label")?.childNodes[0]?.textContent?.trim() || el?.textContent?.trim() || el?.tagName;
    }));
    await page.keyboard.press("Tab");
  }
  // The security check's own frame may take Tab stops between them.
  const seen = order.filter((name) => name !== "security check").join(" > ");
  const stops = [...new Set(order)].join(" > ");
  check("Tab goes Username, Recovery key, New password, Repeat, Back, Reset", seen === "Username > Recovery key > New password > Repeat new password > Back > Reset password", stops);
  const named = await page.getByRole("textbox", { name: /^Recovery key/ }).count();
  check("The key field is named Recovery key for screen readers", named === 1);
  // Enter goes on to the next box while that one is empty, instead of sending
  // a form that can only answer with an error.
  await page.getByLabel(either("Username")).fill(newUsername());
  await page.press(".account-form input[autocomplete='username']", "Enter");
  check("Enter in Username goes on to the empty Recovery key", await page.evaluate(() => document.activeElement?.maxLength === 64 && !document.querySelector(".modal .form-error")));
  const boxes = await page.locator(".account-form input:not([hidden]):not([type='hidden'])").evaluateAll((all) => all.map((box) => `${box.required} ${box.enterKeyHint}`));
  check("Every box is marked required, and the phone's Enter key says Next, then Go", boxes.join(", ") === "true next, true next, true next, true go", boxes.join(", "));
  await page.context().close();
}

if (wants("clear") && !liveRun) {
  const SESSION = { real: "sb-127-auth-token", demo: "sb-icepik-demo-auth-token" };
  const renewals = (which, how) => fetch(`${MOCKS[which]}/__mock/renewals`, { method: "POST", body: JSON.stringify(how) });
  const cookies = async (page) => (await page.context().cookies(url)).filter((c) => c.name.startsWith("sb-"));
  // The session of an account kept in this browser, or undefined.
  const sessionOf = async (page, which) => {
    const value = (await cookies(page)).find((c) => c.name === SESSION[which])?.value;
    return value && JSON.parse(Buffer.from(decodeURIComponent(value).replace(/^base64-/, ""), "base64url").toString("utf8"));
  };
  // As an hour after it was last renewed.
  const runOut = async (page, which) => {
    const session = { ...(await sessionOf(page, which)), expires_at: Math.floor(Date.now() / 1000) - 60 };
    await page.context().addCookies([{ name: SESSION[which], value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`, url }]);
  };
  // Clears the device. left: the accounts' cookies at the moment the terms
  // show; seconds: how long after the last press that was.
  async function clear(page) {
    await page.click((await page.locator(".rail-settings").isVisible()) ? ".rail-settings" : ".panel-settings");
    await page.click('#profile-menu [data-tab="privacy"]');
    await opened(page);
    await page.click('[data-opens="clear"]');
    await holdToTheEnd(page);
    await page.evaluate(() => {
      new MutationObserver((_, observer) => {
        if (!document.querySelector(".consent-text")) return;
        observer.disconnect();
        window.__left = document.cookie.split("; ").map((c) => c.split("=")[0]).filter((name) => name.startsWith("sb-"));
      }).observe(document.body, { childList: true, subtree: true });
    });
    const start = performance.now();
    await page.click(".modal .form .danger-button");
    await page.waitForSelector(".consent-text", { timeout: 60000 });
    return { left: await page.evaluate(() => window.__left), seconds: (performance.now() - start) / 1000 };
  }
  const told = ({ left, seconds }) => `${left.join(", ") || "nothing"} left after ${seconds.toFixed(1)} s`;
  // Both accounts in one browser: the map's first, then the demo's, or the reverse.
  async function both(first, size) {
    const page = await newPage(first === "real" ? "/demo" : "/", size);
    for (let i = 0; i < 50 && !(await cookies(page)).length; i++) await page.waitForTimeout(100);
    await page.goto(first === "real" ? url : `${url}/demo`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 60000 });
    for (let i = 0; i < 50 && (await cookies(page)).length < 2; i++) await page.waitForTimeout(100);
    return page;
  }

  const secondTab = async (page, path = "/") => {
    const other = await page.context().newPage();
    await blockServices(other);
    await other.goto(`${url}${path}`, { waitUntil: "domcontentloaded" });
    await other.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
    return other;
  };

  // Saving an account leaves cookies beside the session's own (auth-js, for a
  // confirmation link ICEPik never sends).
  {
    const page = await newPage("/");
    await save(page, newUsername(), newPassword());
    await readKey(page);
    await finishKey(page);
    await page.waitForSelector('[data-opens="newkey"]');
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal", { state: "detached" });
    const before = (await cookies(page)).length;
    await renewals("real", { answer: "403" });
    await runOut(page, "real");
    await clear(page);
    for (let i = 0; i < 40 && (await sessionOf(page, "real")); i++) await page.waitForTimeout(1000);
    const left = (await cookies(page)).map((c) => c.name.replace(/-flow-.*-code/, "-flow-…-code"));
    check("A saved account's cookies all go with Clear this device, also when it can't be signed out", before > 1 && left.length === 0, `${before} before, left: ${left.join(", ")}`);
    await renewals("real", {});
    await page.context().close();
  }

  // Signing out is only asked for: the terms don't wait for the answer.
  {
    const page = await both("real");
    const had = (await cookies(page)).length;
    const { access_token: token } = await sessionOf(page, "real");
    const { asked, letGo } = await holdAnswer(page, "**/auth/v1/logout**");
    const cleared = await clear(page);
    check("Clear this device: both accounts are gone from the browser when the terms show", had === 2 && cleared.left.length === 0, `${had} before, ${told(cleared)}`);
    const signedOut = await Promise.race([asked.then(() => true), page.waitForTimeout(5000).then(() => false)]);
    letGo();
    const over = await fetch(`${MOCKS.real}/auth/v1/user`, { headers: { authorization: `Bearer ${token}` } });
    check("...and the server has ended the session", signedOut && !over.ok, `asked: ${signedOut}, then ${over.status}`);
    await page.context().close();
  }

  // Each page can reach its own project only. The other one's account, not
  // used for an hour, can't be renewed there.
  for (const [here, other, size] of [["demo", "real", "390x844"], ["real", "demo", "1280x800"]]) {
    const page = await both(here, size);
    const had = (await cookies(page)).length;
    await runOut(page, other);
    const cleared = await clear(page);
    check(`${size}, ${here === "demo" ? "on /demo, also the map's account" : "on the map, also the demo's account"}, last used an hour ago`, had === 2 && cleared.left.length === 0, `${had} before, ${told(cleared)}`);
    await page.context().close();
  }

  // The page's own account has to be renewed first, and the sign-in service
  // doesn't answer, or when the terms are already there.
  async function runOutPage(how) {
    const page = await newPage("/");
    for (let i = 0; i < 50 && !(await sessionOf(page, "real")); i++) await page.waitForTimeout(100);
    const before = await sessionOf(page, "real");
    await renewals("real", how);
    await runOut(page, "real");
    return { page, before };
  }
  const inTime = ({ left, seconds }) => left.length === 0 && seconds < 5;
  for (const [how, name] of [[{ answer: "none" }, "doesn't answer"], [{ wait: 6000 }, "is slow"]]) {
    const { page, before } = await runOutPage(how);
    const cleared = await clear(page);
    check(`While the sign-in service ${name}, the terms come within 5 seconds, with no account left`, inTime(cleared), told(cleared));
    if (how.wait) {
      await page.waitForTimeout(6000);
      check("...and a late answer doesn't bring it back", (await cookies(page)).length === 0);
      await renewals("real", {});
      await page.evaluate(() => (document.querySelector(".consent-text").scrollTop = 1e6));
      await page.click('.consent-agree[aria-disabled="false"]');
      for (let i = 0; i < 100 && !(await sessionOf(page, "real")); i++) await page.waitForTimeout(100);
      const next = await sessionOf(page, "real");
      check("...and whoever agrees next gets an account of their own", Boolean(next) && next.user.id !== before.user.id);
    }
    await renewals("real", {});
    await page.context().close();
  }

  // ICEPik was opened while the service is down, and is cleared before it
  // recovers. A request to ICEPik's own server waits for the renewal too, and
  // its answer would hold the renewed session.
  {
    const { page } = await runOutPage({ answer: "503" });
    const waiting = new Set();
    page.on("request", (request) => request.method() === "POST" && request.url() === `${url}/` && waiting.add(request));
    for (const event of ["requestfinished", "requestfailed"]) page.on(event, (request) => waiting.delete(request));
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
    const cleared = await clear(page);
    const had = waiting.size;
    check("While the sign-in service is down, the terms come within 5 seconds, with no account left", inTime(cleared), told(cleared));
    await renewals("real", {});
    for (let i = 0; i < 30 && waiting.size; i++) await page.waitForTimeout(1000);
    await page.waitForTimeout(1000);
    const left = (await cookies(page)).length;
    check("...and none comes back once it has recovered", left === 0, `${left} cookies, ${had} requests were waiting`);
    await page.context().close();
  }

  // The live updates of whoever agrees next, without loading the page again.
  // Their connection must not show the server the account that was cleared.
  for (const tabs of [1, 2]) {
    const page = await newPage("/");
    const feed = await liveFeed(page.context());
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
    for (let i = 0; i < 50 && !(await sessionOf(page, "real")); i++) await page.waitForTimeout(100);
    const other = tabs === 2 ? await secondTab(page) : page;
    const old = (await sessionOf(page, "real")).access_token;
    for (let i = 0; i < 50 && !feed.listening(); i++) await page.waitForTimeout(100);
    await page.bringToFront();
    await clear(page);
    await page.waitForTimeout(1000);
    const before = feed.tokens().length;
    await other.bringToFront();
    await other.evaluate(() => (document.querySelector(".consent-text").scrollTop = 1e6));
    await other.click('.consent-agree[aria-disabled="false"]');
    let next;
    for (let i = 0; i < 100 && !(next && feed.tokens().includes(next)); i++) {
      await other.waitForTimeout(100);
      next = (await sessionOf(page, "real"))?.access_token;
    }
    const after = feed.tokens().slice(before);
    check(
      `Live updates after Clear this device${tabs === 2 ? ", in the other tab" : ""}: the next account's, never the old one's`,
      after.includes(next) && !after.includes(old),
      `the old one ${after.filter((token) => token === old).length} times, the next one ${after.includes(next) ? "" : "not "}sent`,
    );
    await page.context().close();
  }

  // Cleared in one tab, while another one is about to get an account.
  {
    const username = newUsername();
    const password = newPassword();
    const elsewhere = await newPage("/");
    await save(elsewhere, username, password);
    await readKey(elsewhere);
    await elsewhere.context().close();
    const page = await newPage("/");
    const other = await secondTab(page);
    const { asked, letGo } = await holdAnswer(other, "**/auth/v1/token?grant_type=password**");
    await login(other, username, password);
    await asked;
    await page.bringToFront();
    const cleared = await clear(page);
    letGo();
    await page.waitForTimeout(2000);
    const left = (await cookies(page)).length;
    check("Cleared while another tab was logging in: that account doesn't come back", cleared.left.length === 0 && left === 0, `${told(cleared)}, ${left} later`);
    await page.context().close();
  }
  for (const tab of ["this", "another"]) {
    // On the demo, where a vote needs no location.
    const page = await newPage("/demo");
    for (let i = 0; i < 50 && !(await sessionOf(page, "demo")); i++) await page.waitForTimeout(100);
    const voter = tab === "this" ? page : await secondTab(page, "/demo");
    await renewals("demo", { wait: 14000 });
    await runOut(page, "demo");
    let sent = 0;
    voter.on("request", (request) => request.method() === "POST" && request.url() === `${url}/demo` && sent++);
    await voter.locator(".report-row").first().click();
    await opened(voter, ".detail-card");
    await voter.click(".detail-card .vote-up");
    await voter.waitForTimeout(300);
    if (tab === "this") await page.click(".detail-card .icon-button");
    await page.bringToFront();
    const cleared = await clear(page);
    await page.waitForTimeout(14000);
    const left = (await cookies(page)).length;
    check(`Cleared while a vote from ${tab} tab was on its way: the account doesn't come back`, sent > 0 && cleared.left.length === 0 && left === 0, `${sent} sent, ${told(cleared)}, ${left} later`);
    await renewals("demo", {});
    await page.context().close();
  }

}

if (wants("outage") && !liveRun) {
  // An account whose session has to be renewed, as on most return visits. The
  // page is asked for as the browser does it, with the session's cookie; the
  // server renews it before it answers (lib/supabase/proxy.ts).
  const mock = async (path, body) => (await fetch(`http://127.0.0.1:54321${path}`, body && { method: "POST", body: JSON.stringify(body) })).json();
  const requests = async (path) => (await mock("/__mock/requests")).filter((r) => r.path === path).length;
  const COOKIE = "sb-127-auth-token";
  // A server action's own client renews too, once lib/supabase/proxy.ts has
  // given up after about 26 seconds. On the demo, whose stand-in nothing else
  // here uses, while the other checks run.
  const vote = (async () => {
    const demo = (answer) => fetch(`${MOCKS.demo}/__mock/renewals`, { method: "POST", body: JSON.stringify({ answer }) });
    const page = await newPage("/demo");
    const context = page.context();
    const stored = async () => (await context.cookies(url)).find((c) => /^sb-.*-auth-token$/.test(c.name) && c.name !== COOKIE);
    let cookie;
    for (let i = 0; i < 150 && !cookie; i++) {
      await page.waitForTimeout(200);
      cookie = await stored();
    }
    const old = sessionIn(cookie?.value);
    if (!old) return "no account on the demo";
    await page.locator(".pin-icon").first().dispatchEvent("click");
    await page.waitForSelector(".vote-up");
    const value = `base64-${Buffer.from(JSON.stringify({ ...old, expires_at: Math.floor(Date.now() / 1000) - 60 })).toString("base64url")}`;
    await context.addCookies([{ name: cookie.name, value, url }]);
    await demo("403");
    const start = performance.now();
    const answered = page.waitForResponse((r) => r.request().method() === "POST" && r.url() === `${url}/demo`, { timeout: 70000 }).then((r) => r.ok(), () => false);
    await page.click(".vote-up");
    await page.waitForTimeout(28000);
    await demo();
    const ok = await answered;
    const seconds = (performance.now() - start) / 1000;
    const now = sessionIn((await stored())?.value);
    await context.close();
    return { kept: ok && seconds > 26 && now?.user.id === old.user.id && now.expires_at * 1000 > Date.now(), told: `${seconds.toFixed(1)} s, ${ok ? "answered" : "no answer"}, ${now ? "a session" : "no session"}` };
  })().catch((error) => `${error}`);
  async function account() {
    const session = { ...(await mock("/auth/v1/signup", {})), expires_at: Math.floor(Date.now() / 1000) - 60 };
    return { id: session.user.id, token: session.access_token, cookie: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}` };
  }
  // As that account, but not from this device.
  const elsewhere = (path, token) => fetch(`http://127.0.0.1:54321${path}`, { method: "POST", body: "{}", headers: { authorization: `Bearer ${token}` } });
  // The session in a cookie, or null: a deleted one is empty.
  const sessionIn = (value) => {
    try {
      return JSON.parse(Buffer.from(decodeURIComponent(value).replace(/^base64-/, ""), "base64url").toString("utf8"));
    } catch {
      return null;
    }
  };
  async function visit(renewals, before) {
    const { id, token, cookie } = await account();
    await before?.(token);
    await mock("/__mock/renewals", renewals);
    await mock("/__mock/requests", {});
    const start = performance.now();
    const page = await fetch(url, { headers: { cookie: `${COOKIE}=${cookie}` }, signal: AbortSignal.timeout(15000) })
      .then(async (response) => ({ ok: response.ok && (await response.text()).includes("</html>"), set: response.headers.getSetCookie().filter((line) => line.startsWith(COOKIE)) }))
      .catch(() => ({ ok: false, set: [] }));
    const seconds = (performance.now() - start) / 1000;
    const tries = await requests("/auth/v1/token");
    const renewed = page.set.length === 1 && sessionIn(page.set[0].split(";")[0].slice(COOKIE.length + 1));
    return { ...page, seconds, tries, renewed: renewed && renewed.user.id === id && renewed.expires_at * 1000 > Date.now() };
  }
  const told = (v) => `${v.seconds.toFixed(1)} s, ${v.tries} tries, ${v.set.length} cookies`;
  const usual = await visit({});
  check("The server renews the session before it answers the page", usual.ok && usual.renewed && usual.tries === 1, told(usual));
  const slow = await visit({ wait: 1500 });
  check("...also when that takes a moment", slow.ok && slow.renewed, told(slow));
  for (const [answer, name, limit] of [["503", "is down", 2], ["429", "is busy", 2], ["409", "is busy with the same session", 2], ["403", "can't be reached", 2], ["none", "doesn't answer", 6]]) {
    const out = await visit({ answer });
    check(`While the sign-in service ${name}, the page comes within ${limit} seconds`, out.ok && out.seconds < limit, told(out));
    check("...with the session's cookie left as it was", out.ok && out.set.length === 0, told(out));
    // The browser renews it later; a renewal that nobody hears of would be lost.
    await new Promise((resolve) => setTimeout(resolve, 3000));
    check("...and the server doesn't try again behind it", (await requests("/auth/v1/token")) === 1, `${await requests("/auth/v1/token")} tries`);
  }
  // A session that is over does end: the page takes its cookie away.
  for (const [name, renewals, before] of [
    ["whose account was deleted", {}, (token) => elsewhere("/rest/v1/rpc/delete_my_account", token)],
    ["that was logged out on another device", {}, (token) => elsewhere("/auth/v1/logout", token)],
    ...["refresh_token_not_found", "refresh_token_already_used", "session_not_found", "session_expired", "user_not_found", "user_banned", "validation_failed"].map((answer) => [`that Supabase refuses with ${answer}`, { answer }]),
  ]) {
    const out = await visit(renewals, before);
    check(`A session ${name} ends`, out.ok && out.tries === 1 && out.set.length === 1 && !sessionIn(out.set[0].split(";")[0].slice(COOKIE.length + 1)), told(out));
  }
  // The page doesn't wait for a renewal that takes too long, so its answer is
  // lost. The next request brings the old token again.
  {
    const { id, cookie } = await account();
    const ask = async () => {
      const response = await fetch(url, { headers: { cookie: `${COOKIE}=${cookie}` }, signal: AbortSignal.timeout(15000) });
      return response.headers.getSetCookie().filter((line) => line.startsWith(COOKIE)).map((line) => sessionIn(line.split(";")[0].slice(COOKIE.length + 1))?.user.id === id);
    };
    await mock("/__mock/renewals", { wait: 5000 });
    const without = await ask();
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await mock("/__mock/renewals", {});
    const after = await ask();
    check("A renewal whose answer came too late loses no account", without.length === 0 && after.length === 1 && after[0], JSON.stringify([without, after]));
  }
  {
    const { id, cookie } = await account();
    const both = await Promise.all([1, 2].map(async () => (await fetch(url, { headers: { cookie: `${COOKIE}=${cookie}` } })).headers.getSetCookie().filter((line) => line.startsWith(COOKIE))));
    const sessions = both.flat().map((line) => sessionIn(line.split(";")[0].slice(COOKIE.length + 1)));
    check("...nor do two renewals at once", sessions.length === 2 && sessions.every((session) => session?.user.id === id), `${sessions.length} cookies`);
    // The stand-in must refuse what Supabase refuses, or a real loss would go unseen.
    const headers = { "content-type": "application/json", authorization: `Bearer ${sessionIn(cookie).access_token}` };
    await fetch("http://127.0.0.1:54321/auth/v1/logout", { method: "POST", headers });
    const refused = await fetch("http://127.0.0.1:54321/auth/v1/token?grant_type=refresh_token", { method: "POST", body: JSON.stringify({ refresh_token: sessionIn(cookie).refresh_token }), headers });
    check("...and after logging out no token of that login works", refused.status === 400, `${refused.status}`);
  }
  // A server action waits for its session. The account outlives that too: the
  // answer comes after the service has recovered, with the session renewed.
  for (const [busy, name] of [["429", "is busy"], ["409", "is busy with the same session"], ["403", "can't be reached"]]) {
    await mock("/__mock/renewals", {});
    const { id, cookie } = await account();
    await mock("/__mock/renewals", { answer: busy });
    const answer = fetch(url, { method: "POST", body: "", headers: { cookie: `${COOKIE}=${cookie}` }, signal: AbortSignal.timeout(30000) });
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await mock("/__mock/renewals", {});
    const set = await answer.then((response) => response.headers.getSetCookie().filter((line) => line.startsWith(COOKIE)), () => []);
    const value = set.length === 1 && set[0].split(";")[0].slice(COOKIE.length + 1);
    check(`A server action that comes while the service ${name} keeps the account`, sessionIn(value)?.user.id === id, `${set.length} cookies`);
  }
  {
    const out = await vote;
    check("...also when the action itself has to renew the session", out.kept === true, out.told ?? out);
  }
  // The same in the browser: the map works during it, and the account is the same after it.
  for (const [answer, name] of [["503", "is down"], ["429", "is busy"], ["403", "can't be reached"]]) {
    await mock("/__mock/renewals", {});
    const page = await newPage("/");
    const context = page.context();
    const { id, cookie } = await account();
    await page.close();
    await context.clearCookies();
    await context.addCookies([{ name: COOKIE, value: cookie, url }]);
    await mock("/__mock/renewals", { answer });
    await mock("/__mock/requests", {});
    const again = await context.newPage();
    const start = performance.now();
    await again.goto(url, { waitUntil: "domcontentloaded" });
    const pins = await again.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 15000 }).then(() => true, () => false);
    const seconds = (performance.now() - start) / 1000;
    check(`While the service ${name}, a browser shows the pins within 8 seconds`, pins && seconds < 8, `${seconds.toFixed(1)} s`);
    await mock("/__mock/renewals", {});
    const same = await (async () => {
      for (let i = 0; i < 90; i++) {
        const value = (await context.cookies(url)).find((c) => c.name === COOKIE)?.value;
        const session = value && sessionIn(value);
        if (session && session.expires_at * 1000 > Date.now()) return session.user.id === id;
        await again.waitForTimeout(1000);
      }
      return false;
    })();
    check("...and after it, the person still has their account", same && (await requests("/auth/v1/signup")) === 0, `${await requests("/auth/v1/signup")} new accounts`);
    await context.close();
  }
  // Where the session is over, it ends in the browser too, and this device
  // gets an account of its own, as on a first visit.
  {
    await mock("/__mock/renewals", {});
    const page = await newPage("/");
    const context = page.context();
    const { id, token, cookie } = await account();
    await page.close();
    await context.clearCookies();
    await context.addCookies([{ name: COOKIE, value: cookie, url }]);
    await elsewhere("/rest/v1/rpc/delete_my_account", token);
    await mock("/__mock/requests", {});
    const again = await context.newPage();
    await again.goto(url, { waitUntil: "domcontentloaded" });
    let session = null;
    for (let i = 0; i < 100 && (!session || session.user.id === id); i++) {
      await again.waitForTimeout(100);
      const value = (await context.cookies(url)).find((c) => c.name === COOKIE)?.value;
      session = value ? sessionIn(value) : null;
    }
    check("After an account was deleted elsewhere, the browser starts a new one", session !== null && session.user.id !== id && (await requests("/auth/v1/signup")) === 1, `${await requests("/auth/v1/signup")} new accounts`);
    await context.close();
  }
}

await browser.close();

// The secrets never left the page as a URL, and the server never printed one.
check("No password or key in any request URL", !holdsSecret(requestUrls.join("\n")));
if (serverLog && existsSync(serverLog)) {
  check("No password or key in the server's output", !holdsSecret(readFileSync(serverLog, "utf8")));
}

const failures = results.filter((ok) => !ok).length;
console.log(`\n${failures ? `${failures} check(s) FAILED` : "All checks passed"} (${results.length} checks).`);
summary(["checks", "passed", "failed"], [results.length, results.length - failures, failures], failed);
process.exit(failures ? 1 : 0);
