// Checks the styles that no other script sees, because they show only while
// something is pressed or selected, or with a setting of the device: high
// contrast, less motion, less transparency, a touch screen. Also that a double
// click on something to press marks no words, and that all words can still be
// selected on purpose (lib/double-click.ts).
//
//   node scripts/style-flows.mjs     against the stand-in (scripts/mock-supabase.mjs)
//   Options: --url http://127.0.0.1:3000
import { createRequire } from "node:module";
import { cli, summary } from "./lib/cli.mjs";
import { STEPS, guard, installInitScripts, openApp, passConsent, settle, url } from "./lib/app-states.mjs";

cli({
  name: "scripts/style-flows.mjs",
  about: "checks the styles of pressed, selected and switched-off things, and of the device's settings.",
  flags: { url: "url:the app (default http://127.0.0.1:3000)" },
  example: "node scripts/style-flows.mjs",
});

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const results = [];
const failed = [];
function check(name, ok, detail = "") {
  results.push(ok);
  if (!ok) failed.push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `\n      ${detail}` : ""}`);
}

async function open({ size = "1280x800", scheme = "light", ...more } = {}) {
  const [width, height] = size.split("x").map(Number);
  const touch = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, locale: "en-US", hasTouch: touch, isMobile: touch, ...more });
  await installInitScripts(context);
  const page = await context.newPage();
  await guard(page);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".consent-card");
  await passConsent(page);
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
  await settle(page);
  return page;
}

// A colour as [r, g, b, alpha], read back from a canvas: any notation.
const COLOR = `(value) => {
  const context = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
}`;
const colors = (page, values) => page.evaluate(`(${JSON.stringify(values)}).map(${COLOR})`);
const light = ([r, g, b]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (one, two) => {
  const [low, high] = [light(one), light(two)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
};
const style = (page, selector, names, pseudo) =>
  page.$eval(selector, (el, [names, pseudo]) => names.map((name) => getComputedStyle(el, pseudo)[name]), [names, pseudo]);

// Selected words (WCAG 1.4.3).
for (const scheme of ["light", "dark"]) {
  const page = await open({ scheme });
  const [text, behind] = await colors(page, await style(page, "h1, h2, p", ["color", "backgroundColor"], "::selection"));
  check(`Selected words can be read, ${scheme}`, contrast(text, behind) >= 4.5, `${contrast(text, behind).toFixed(2)}:1`);
  await page.context().close();
}

// High contrast: the search box shows that it has focus.
{
  const page = await open({ forcedColors: "active" });
  const look = () => style(page, ".search-field", ["outlineStyle", "outlineWidth", "outlineColor"]).then((all) => all.join(" "));
  const before = await look();
  await page.focus(".search input");
  await page.waitForTimeout(300);
  const after = await look();
  check("High contrast: the search box shows that it has focus", after !== before && /solid/.test(after), `${before} -> ${after}`);
  await page.context().close();
}

// The photo's screen: "Remove this photo" while it is pressed, and a corner
// of a cover with less motion.
for (const scheme of ["light", "dark"]) {
  const page = await open({ size: "390x844", scheme, reducedMotion: "reduce" });
  // Photos need a saved account.
  await STEPS.key(page);
  await openApp(page);
  if ((await STEPS["report-photo-cover"](page, { layout: "phone" })) === false) {
    console.log("SKIP  photos are switched off in this build");
    await page.context().close();
    continue;
  }
  const button = page.locator(".cover-actions .cover-quiet");
  const box = await button.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(400);
  const [text, behind] = await colors(page, await style(page, ".cover-actions .cover-quiet", ["color", "backgroundColor"]));
  const mat = (await colors(page, await style(page, ".photo-viewer[open]", ["backgroundColor"])))[0];
  const seen = behind.map((v, i) => v * behind[3] + mat[i] * (1 - behind[3]));
  check(`Phone, ${scheme}: "Remove this photo" can be read while it's pressed`, contrast(text, seen) >= 4.5, `${contrast(text, seen).toFixed(2)}:1`);
  await page.mouse.move(2, 2);
  await page.mouse.up();
  if (scheme === "light") {
    const moves = await page.$eval(".cover-handle", (el) => {
      const { transitionProperty, transitionDuration } = getComputedStyle(el, "::after");
      const times = transitionDuration.split(", ");
      return transitionProperty.split(", ").filter((name, i) => /scale|all/.test(name) && parseFloat(times[i % times.length]) > 0);
    });
    check("Less motion: a cover's corners don't spring", !moves.length, moves.join());
  }
  await page.context().close();
}

// Phones: nothing a person reads is smaller than 16px, also the line that
// shows only while the map has the keyboard's focus.
{
  const page = await open({ size: "390x844" });
  await STEPS.pick(page);
  // The map has the focus already, but from a tap: away and back by key.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  const hint = page.locator(".pick-key-hint");
  const shown = await hint.waitFor({ timeout: 5000 }).then(() => true, () => false);
  check("Phone: the keyboard's hint while choosing a spot is 16px", shown && (await hint.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))) >= 16, shown ? "smaller" : "not shown");
  await page.context().close();
}

// Less transparency: what is behind a dialog's own layer is hidden.
{
  const page = await open();
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  for (const name of ["photo-viewer", "post-check"]) {
    const layer = await page.evaluate((className) => {
      const dialog = document.body.appendChild(Object.assign(document.createElement("dialog"), { className }));
      dialog.showModal();
      const color = getComputedStyle(dialog, "::backdrop").backgroundColor;
      dialog.remove();
      return color;
    }, name);
    const [found] = await colors(page, [layer]);
    check(`Less transparency: the layer behind .${name} hides the map`, found[3] >= 0.9, layer);
  }
  await page.context().close();
}

// Hover belongs to a mouse. On a touch screen it would stay after a tap.
{
  const page = await open({ size: "390x844" });
  const bare = await page.evaluate(() => {
    const found = [];
    const walk = (rules, conditions) => {
      for (const rule of rules) {
        const all = rule.media ? [...conditions, rule.media.mediaText] : conditions;
        if (rule.selectorText && /(?<!:not\([^)]*):hover/.test(rule.selectorText) && !all.some((one) => /hover:\s*hover/.test(one))) found.push(rule.selectorText);
        if (rule.cssRules?.length) walk(rule.cssRules, all);
      }
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules, []);
    // One rule only takes the hover colour off again, and the map's packages
    // bring some of their own, for parts ICEPik doesn't show or has restyled.
    return found.filter((one) => !/aria-expanded/.test(one) && !/^\.(leaflet|maplibregl)-/.test(one));
  });
  check("Every hover style asks for a pointer that can hover", !bare.length, `${bare.length}: ${bare.join(" | ")}`);
  const locate = page.locator(".map-control").first();
  const color = () => locate.evaluate((el) => getComputedStyle(el).backgroundColor);
  const before = await color();
  // A tap leaves the finger's place behind as if a mouse stood there. The
  // tap() of this browser doesn't, so put the mouse there.
  const box = await locate.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(400);
  const over = await locate.evaluate((el) => el.matches(":hover"));
  check("Touch: a button of the map gets no hover colour from a tap", over && (await color()) === before, `${over}, ${before} -> ${await color()}`);
  await page.context().close();
}

// Buttons, with a mouse and less motion: pressed, they change colour;
// switched off, they stay as they are.
{
  const page = await open({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    const box = document.body.appendChild(document.createElement("div"));
    box.id = "style-check";
    box.style.cssText = "position:fixed;inset:0;z-index:99999;background:Canvas;display:grid;place-content:center;gap:1rem";
    for (const kind of ["primary", "secondary", "danger"]) {
      for (const off of [false, true]) {
        const button = Object.assign(document.createElement("button"), { className: `${kind}-button`, textContent: kind, disabled: off });
        button.dataset.kind = `${kind}${off ? "-off" : ""}`;
        box.append(button);
      }
    }
  });
  const color = (kind) => page.$eval(`[data-kind="${kind}"]`, (el) => getComputedStyle(el).backgroundColor);
  for (const kind of ["primary", "secondary", "danger"]) {
    await page.mouse.move(2, 2);
    const [rest, off] = [await color(kind), await color(`${kind}-off`)];
    const middle = async (name) => {
      const { x, y, width, height } = await page.locator(`[data-kind="${name}"]`).boundingBox();
      await page.mouse.move(x + width / 2, y + height / 2);
    };
    await middle(`${kind}-off`);
    await page.waitForTimeout(300);
    check(`A switched-off ${kind} button keeps its colour under the mouse`, (await color(`${kind}-off`)) === off);
    await middle(kind);
    await page.mouse.down();
    await page.waitForTimeout(300);
    check(`A pressed ${kind} button changes colour`, (await color(kind)) !== rest);
    await page.mouse.up();
  }
  await page.context().close();
}
{
  // The same with a finger, which hovers over nothing.
  const page = await open({ size: "390x844", reducedMotion: "reduce" });
  const pressed = await page.evaluate(() => {
    const active = [];
    const walk = (rules) => {
      for (const rule of rules) {
        if (rule.selectorText && /:active/.test(rule.selectorText)) active.push(rule.selectorText);
        if (rule.cssRules?.length) walk(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules);
    return active.join(" ");
  });
  const without = [".primary-button", ".secondary-button", ".danger-button", ".report-button", ".icon-button", ".map-control"].filter((name) => !pressed.includes(`${name}:active`));
  check("Touch: every kind of button has a colour while it's pressed", !without.length, without.join());
  await page.context().close();
}

// The lamp behind Log in: its top, where the map shows through, is blurred on
// its own. On screens where that part ends inside a pixel, no line may show.
for (const scheme of ["light", "dark"]) {
  const page = await open({ size: "412x915", scheme, deviceScaleFactor: 2.625, reducedMotion: "reduce" });
  await STEPS.login(page, { layout: "phone", compact: true });
  await page.waitForSelector(".account-form");
  await page.addStyleTag({
    content: `.map { background: repeating-linear-gradient(45deg, #d00 0 24px, #fff 24px 48px, #06c 48px 72px, #111 72px 96px) !important; }
      .map > *, .lava__blob, .modal-layer > :not(.lava) { visibility: hidden !important; }`,
  });
  await page.waitForTimeout(400);
  const png = (await page.screenshot({ scale: "device" })).toString("base64");
  // Where that part ends it has faded into the lamp's own colour. How far the
  // rows around its end are from that colour, on average, in steps of 255.
  const most = await page.evaluate(async (png) => {
    const [ABOVE, BELOW] = [6, 60];
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))]));
    const canvas = new OffscreenCanvas(image.width, ABOVE + BELOW + 1);
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, ABOVE - Math.round(image.height * 0.3));
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const at = (x, y, color) => data[(y * canvas.width + x) * 4 + color];
    const rows = Array.from({ length: ABOVE + BELOW - 5 }, (_, y) => {
      let sum = 0;
      for (let x = 0; x < canvas.width; x++) sum += Math.max(...[0, 1, 2].map((color) => Math.abs(at(x, y, color) - at(x, ABOVE + BELOW, color))));
      return sum / canvas.width;
    });
    return Math.max(...rows);
  }, png);
  check(`The lamp behind Log in has no line across it, ${scheme}`, most < 2.5, `${most.toFixed(2)} steps of 255`);
  await page.context().close();
}

// A double click on something to press marks no words, also when the first
// click opened a card or a dialog and the second one lands on its words.
{
  const page = await open();
  const marked = () => page.evaluate(() => {
    const words = getSelection().toString().trim();
    getSelection().removeAllRanges();
    return words;
  });
  // The middle of an element's first words.
  const words = (locator) => locator.evaluate((el) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node = walk.nextNode();
    while (node && !node.data.trim()) node = walk.nextNode();
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getClientRects()[0];
    return { x: box.x + Math.min(box.width / 2, 40), y: box.y + box.height / 2, start: box.x + 1, end: box.right - 1 };
  });
  const twice = async (locator) => {
    await locator.scrollIntoViewIfNeeded();
    const { x, y } = await words(locator);
    await marked();
    await page.mouse.dblclick(x, y, { delay: 30 });
    await page.waitForTimeout(700); // the app takes no second press for half a second
    return marked();
  };
  const pressed = {};
  const seen = page.locator(".report-list .report-row:visible");
  if (!(await seen.count())) await page.click(".rail-reports");
  pressed["a report in the list"] = await twice(seen.first());
  const description = page.locator(".detail-description").first();
  const read = await twice(description);
  check("A double click on words to read still marks one", read.length > 0 && !/\s/.test(read), JSON.stringify(read));

  await page.reload();
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
  await settle(page);
  await STEPS.rights(page, { layout: "desktop", compact: false });
  for (const topic of await page.locator('.rights-resources [role="tab"], [role="tab"]').all()) {
    if (await page.locator("summary:visible").count()) break;
    await topic.click();
    await page.waitForTimeout(700);
  }
  pressed["a question about your rights"] = await twice(page.locator("summary:visible").first());

  await page.reload();
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
  await settle(page);
  await STEPS["report-form"](page, { layout: "desktop", compact: false });
  pressed["a choice in the report form"] = await twice(page.locator(".choice .choice-label").last());
  const hint = page.locator(".choice .choice-hint").last();
  pressed["the explanation in a choice"] = await twice(hint);
  pressed["a field's name"] = await twice(page.locator("label:has(textarea)").first());

  // The first press closes the list, so the second one lands on what is behind it.
  const other = await open();
  await STEPS["search-results"](other, { layout: "desktop", compact: false });
  const result = await words(other.locator(".search-results button").last());
  await other.mouse.dblclick(result.x, result.y, { delay: 30 });
  await other.waitForTimeout(700);
  pressed["a place found by the search"] = await other.evaluate(() => getSelection().toString().trim());
  await other.context().close();
  const missed = Object.entries(pressed).filter(([, text]) => text).map(([name, text]) => `${name}: ${text}`);
  check("A double click on something to press marks no words", Object.keys(pressed).length === 6 && !missed.length, missed.join(" | "));

  const { start, end, y } = await words(hint);
  await page.mouse.move(start, y);
  await page.mouse.down();
  await page.mouse.move(end, y, { steps: 5 });
  await page.mouse.up();
  const dragged = await marked();
  check("The explanation in a choice can still be selected by dragging", dragged.length > 5, JSON.stringify(dragged));

  const field = page.locator("label textarea").first();
  await field.fill("hello");
  const box = await field.boundingBox();
  await page.mouse.dblclick(box.x + 24, box.y + 20);
  const chosen = await field.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd));
  check("A double click in a field still marks the word typed there", chosen === "hello", JSON.stringify(chosen));
  await page.context().close();
}

await browser.close();
const failures = results.filter((ok) => !ok).length;
summary(["checks", "passed", "failed"], [results.length, results.length - failures, failures], failed);
process.exitCode = failures ? 1 : 0;
