// Measures whether a language's texts fit ICEPik's screens. Every screen
// state of scripts/lib/app-states.mjs is opened in the language, at the sizes
// of scripts/capture-layout.mjs plus 320x568, in light mode, and every
// element that shows text, and every input's placeholder, is measured:
//
//   cut off         overflow hidden or clipped and the text needs more room
//                   (scrollWidth/Height > clientWidth/Height + 1), or an
//                   ellipsis or line clamp hides text that English shows whole
//   spills out      the text goes past its nearest clipping box or the viewport
//   overlaps        the text runs into a sibling element
//   sideways scroll the page is wider than the viewport
//   wraps more      more lines than the same element in English, for buttons,
//                   tabs, labels, nav links, table headings,
//                   [data-i18n-single-line] and texts whose note says one line
//
// Each problem is named by its message key (its text matched against
// messages/<code>.json, placeholders as wildcards), else by its selector.
//
//   node scripts/i18n/fit.mjs --lang es
//   Options: --states home,alert  --sizes 390x844,320x568  --url http://127.0.0.1:3000
//            --try <file.json>  { "key": ["candidate", "another"] }: tests each
//              candidate through the override, without a rebuild, on the states
//              that show that key (from the last full report), and writes which fit
//            --fresh-en  measure English again instead of using its cache
//            --full  print every problem, listed text and state as it goes
//              (by default: totals, the 10 keys with the most problems, and
//              where the report is)
//
// Writes i18n-out/fit.<code>.json: problems (key, state, size, kind, selector,
// text, available and needed pixels, lines here and in English, and a
// screenshot crop in i18n-out/fit-crops/<code>/), listed (cut short on
// purpose, or the same in English: not failures), shown (the states each key
// was seen in), unmeasured (keys never seen on a screen: they keep to the max
// in their notes) and notReached. A run with --states or --sizes replaces only
// those states and sizes in the report. With --try: i18n-out/fit-try.<code>.json.
// Exit 1 when there are problems (or a candidate doesn't fit), 2 when it can't run
// (an error{code,message,fix} block on stderr).
//
// English is the reference: what English already cuts, spills or overlaps at
// the same element is listed, not failed. Its measurements are kept in
// i18n-out/fit-baseline.en.json until messages/en.json or the build changes.
// With --lang en, English is measured on its own terms.
//
// Needs a development build (NEXT_PUBLIC_I18N_DEV=1) against the stand-ins,
// as scripts/i18n/leftovers.mjs: scripts/mock-supabase.mjs on 54321 (and the
// demo's on 54322), a throwaway NEXT_PUBLIC_VAPID_PUBLIC_KEY for the alerts
// states, and for en-XA, `npm run i18n:pseudo` before the build. The language
// is shown through the development override (icepik.dev.i18n-override), so a
// language that is switched off works once it has a load() line and a file.
// Every screen is checked to be in that language (<html lang>) before it is
// measured. Map tiles are blocked and the place search and reverse lookup are
// stubbed: nothing reaches CARTO, Nominatim, Google or OpenAI. Output holds
// texts of the app and the stand-in's data only: never a key, a URL or a
// coordinate.

import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { matcher } from "./match.mjs";
import { cli, fail, list, next, record, top } from "../lib/cli.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = cli({
  name: "scripts/i18n/fit.mjs",
  about: "measures whether a language's texts fit every screen state at 8 sizes (needs the development build).",
  flags: {
    lang: "code:es, id, en-XA or en",
    states: "a,b:only these states (the report keeps the rest)",
    sizes: "WxH,WxH:only these sizes",
    url: "url:the app (default http://127.0.0.1:3000)",
    try: "file.json:test candidate wordings { key: [text, …] }",
  },
  switches: { "fresh-en": "measure English again, not from its cache", full: "print every problem, and each state as it goes" },
  example: "node scripts/i18n/fit.mjs --lang es --try i18n-out/try.es.json",
});
const full = Boolean(args.full);
const option = (name) => args[name];
const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
if (!args.lang) fail("no-lang", "No language to measure", "Add --lang es (or en-XA, or en)");
if (args.lang === "en-XA" && !fs.existsSync(path.join(root, "messages/en-XA.json"))) {
  fail("no-file", "No messages/en-XA.json", "Run npm run i18n:pseudo, then build with NEXT_PUBLIC_I18N_DEV=1");
}
if (args.lang !== "en" && !fs.existsSync(path.join(root, `messages/${args.lang}.json`))) {
  fail("no-file", `No messages/${args.lang}.json`, "Translate it first (docs/translation.md), or pick another language");
}
// Loaded once the arguments are known: app-states.mjs reads --lang and --url.
const { visitStates } = await import("./visit.mjs");
const { STATES, LanguageError, lang, languageMessages, url } = await import("../lib/app-states.mjs");

const { chromium } = createRequire(import.meta.url)("playwright");
const outDir = path.join(root, "i18n-out");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const SIZES = ["1280x800", "1024x768", "820x1180", "768x1024", "390x844", "360x667", "844x390", "320x568"];
const pick = (value, all) => (value ? value.split(",").filter((v) => all.includes(v)) : all);
const sizes = pick(option("sizes"), SIZES);
const tryFile = option("try");
const freshEnglish = process.argv.includes("--fresh-en");
const crop = !tryFile;

const en = readJson(path.join(root, "messages/en.json"));
const notes = readJson(path.join(root, "messages/en.notes.json"));
const messages = lang === "en" ? en : languageMessages(lang);
const reportFile = path.join(outDir, `fit.${lang}.json`);
const previous = fs.existsSync(reportFile) ? readJson(reportFile) : null;

// --- Matching a text to its key ------------------------------------------------

const ONE_LINE_NOTE = /\bone line\b/i;

// --- Measuring a page (runs in the browser) --------------------------------------

function measurePage() {
  const SINGLE = 'button, [role="button"], [role="tab"], nav a, th, label, [data-i18n-single-line]';
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TITLE", "HEAD", "OPTION"]);
  const vw = document.documentElement.clientWidth;
  const round = (n) => Math.round(n * 10) / 10;
  const norm = (text) => text.replace(/\s+/g, " ").trim();
  const short = (element) => {
    const parts = [];
    for (let el = element; el && el !== document.body && parts.length < 3; el = el.parentElement) {
      const cls = [...el.classList].slice(0, 2).join(".");
      parts.unshift(el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + (cls ? `.${cls}` : ""));
    }
    return parts.join(" > ");
  };
  const pathOf = (element) => {
    const parts = [];
    for (let el = element; el && el !== document.documentElement; el = el.parentElement) {
      parts.unshift(`${el.tagName.toLowerCase()}:${el.parentElement ? [...el.parentElement.children].indexOf(el) : 0}`);
    }
    return parts.join(">");
  };
  const shown = (el) => {
    // Behind an open dialog (inert): not on screen in this state.
    if (el.closest("[inert]")) return false;
    try {
      if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    } catch {
      if (!el.getClientRects().length) return false;
    }
    // Visually hidden text for screen readers (1 px, clipped): not shown.
    for (let up = el; up && up !== document.body; up = up.parentElement) {
      const r = up.getBoundingClientRect();
      const cs = getComputedStyle(up);
      if ((r.width <= 1 && r.height <= 1) || cs.clip === "rect(0px, 0px, 0px, 0px)" || cs.clipPath === "inset(50%)") return false;
    }
    return true;
  };
  const scrolls = (value) => value === "auto" || value === "scroll";
  const clips = (value) => value === "hidden" || value === "clip";
  const thirdParty = (el) => Boolean(el.closest(".leaflet-control-attribution, .maplibregl-ctrl-attrib, .leaflet-control-container"));

  // The text of an element, from its text nodes only (icons and text hidden
  // for screen readers or for measuring left out).
  const shownCache = new Map();
  const isShown = (el) => {
    if (!shownCache.has(el)) shownCache.set(el, shown(el));
    return shownCache.get(el);
  };
  const textRects = (el) => {
    const rects = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim() || node.parentElement.closest("svg") || !isShown(node.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) rects.push(r);
    }
    return rects;
  };
  const union = (rects) => {
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const r of rects) {
      box.left = Math.min(box.left, r.left);
      box.top = Math.min(box.top, r.top);
      box.right = Math.max(box.right, r.right);
      box.bottom = Math.max(box.bottom, r.bottom);
    }
    return box;
  };
  const lineHeight = (el) => {
    const cs = getComputedStyle(el);
    const lh = parseFloat(cs.lineHeight);
    return Number.isFinite(lh) ? lh : parseFloat(cs.fontSize) * 1.2;
  };
  // Lines: rects whose tops differ by more than half a line-height.
  const countLines = (rects, lh) => {
    const tops = rects.map((r) => r.top).sort((a, b) => a - b);
    let lines = 0;
    let last = -Infinity;
    for (const top of tops) {
      if (top - last > lh / 2) {
        lines++;
        last = top;
      }
    }
    return lines;
  };
  const inner = (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left + el.clientLeft, top: r.top + el.clientTop, right: r.left + el.clientLeft + el.clientWidth, bottom: r.top + el.clientTop + el.clientHeight };
  };

  // The words of an element that are on screen.
  const shownText = (el) => {
    let text = "";
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.parentElement.closest("svg") && isShown(node.parentElement)) text += node.textContent;
    }
    return text;
  };
  const floats = (el) => ["sticky", "fixed"].includes(getComputedStyle(el).position);

  const items = [];
  const elements = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!node.textContent.trim() || !parent || SKIP.has(parent.tagName) || parent.closest("svg")) continue;
    elements.add(parent);
  }
  for (const el of elements) {
    if (!isShown(el) || el.closest(".recovery-key") || thirdParty(el)) continue;
    const cs = getComputedStyle(el);
    const rects = textRects(el);
    if (!rects.length) continue;
    const box = union(rects);
    const lh = lineHeight(el);
    const control = el.closest(SINGLE);
    const item = {
      path: pathOf(el),
      selector: short(el),
      kind: "text",
      text: norm(shownText(el)).slice(0, 300),
      context: [el.parentElement, el.parentElement?.parentElement].map((p) => (p ? norm(p.textContent).slice(0, 600) : "")),
      rect: { x: round(box.left), y: round(box.top), w: round(box.right - box.left), h: round(box.bottom - box.top) },
      lines: countLines(rects, lh),
      // One line: a button, tab, label… whose whole text this is (not a hint
      // inside a label, for instance).
      oneLine: Boolean(control) && norm(shownText(control)) === norm(shownText(el)),
      width: round(el.getBoundingClientRect().width),
      singleWidth: round(rects.reduce((sum, r) => sum + r.width, 0)),
      cut: null,
      spill: null,
      overlap: null,
    };
    const ownScroll = scrolls(cs.overflowX) || scrolls(cs.overflowY);
    // Cut off by the element itself.
    if (!ownScroll) {
      const clampLines = parseInt(cs.webkitLineClamp, 10);
      if (cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) {
        item.cut = { how: "ellipsis", axis: "x", available: el.clientWidth, needed: el.scrollWidth };
      } else if (clampLines > 0 && el.scrollHeight > el.clientHeight + 1) {
        item.cut = { how: "line clamp", axis: "y", available: el.clientHeight, needed: el.scrollHeight };
      } else if (clips(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) {
        item.cut = { how: "overflow", axis: "x", available: el.clientWidth, needed: el.scrollWidth };
      } else if (clips(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) {
        item.cut = { how: "overflow", axis: "y", available: el.clientHeight, needed: el.scrollHeight };
      }
    }
    // Spilling past the nearest clipping box (the element's own is “cut off”).
    if (!item.cut && !ownScroll && !clips(cs.overflowX) && !clips(cs.overflowY)) {
      let stopX = false;
      let stopY = false;
      for (let up = el.parentElement; up && up !== document.documentElement && !(stopX && stopY); up = up.parentElement) {
        const ucs = getComputedStyle(up);
        const b = inner(up);
        if (!stopX && (scrolls(ucs.overflowX) || clips(ucs.overflowX))) {
          stopX = true;
          if (clips(ucs.overflowX) && (box.right > b.right + 1 || box.left < b.left - 1)) {
            item.spill = { against: short(up), axis: "x", available: round(b.right - b.left), needed: round(box.right - box.left) };
          }
        }
        if (!stopY && !item.spill && (scrolls(ucs.overflowY) || clips(ucs.overflowY))) {
          stopY = true;
          if (clips(ucs.overflowY) && (box.bottom > b.bottom + 1 || box.top < b.top - 1)) {
            item.spill = { against: short(up), axis: "y", available: round(b.bottom - b.top), needed: round(box.bottom - box.top) };
          }
        }
      }
      if (!item.spill && !stopX && (box.right > vw + 1 || box.left < -1)) {
        item.spill = { against: "the viewport", axis: "x", available: vw, needed: round(box.right - Math.min(0, box.left)) };
      }
    }
    // Running into a sibling: of the text's element, and of its control.
    // A box laid over another (a button over the map) is a layer, not a collision.
    const within = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
    const touches = (a, b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1 &&
      !within(a, b) &&
      !within(b, a);
    for (const [own, ownBox] of [[el, box], ...(control && control !== el ? [[control, control.getBoundingClientRect()]] : [])]) {
      if (item.overlap || !own.parentElement) continue;
      for (const sibling of own.parentElement.children) {
        // A sticky or fixed bar floats over the content that scrolls under it.
        if (sibling === own || !isShown(sibling) || floats(sibling) || floats(own)) continue;
        if (!sibling.textContent.trim() && !sibling.matches("img, svg, input, button, textarea, select")) continue;
        const sb = sibling.getBoundingClientRect();
        if (touches(ownBox, sb)) {
          const px = Math.min(Math.min(ownBox.right, sb.right) - Math.max(ownBox.left, sb.left), Math.min(ownBox.bottom, sb.bottom) - Math.max(ownBox.top, sb.top));
          item.overlap = { with: short(sibling), available: 0, needed: round(px) };
          break;
        }
      }
    }
    items.push(item);
  }

  // Placeholders of empty boxes.
  const canvas = document.createElement("canvas").getContext("2d");
  for (const el of document.querySelectorAll("input[placeholder], textarea[placeholder]")) {
    if (!el.placeholder.trim() || el.value || !shown(el)) continue;
    const cs = getComputedStyle(el);
    canvas.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const needed = canvas.measureText(el.placeholder).width;
    const available = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const r = el.getBoundingClientRect();
    const item = {
      path: pathOf(el),
      selector: short(el),
      kind: "placeholder",
      text: norm(el.placeholder),
      context: [],
      rect: { x: round(r.left), y: round(r.top), w: round(r.width), h: round(r.height) },
      lines: 1,
      oneLine: el.tagName === "INPUT",
      width: round(r.width),
      singleWidth: round(needed),
      cut: null,
      spill: null,
      overlap: null,
    };
    if (el.tagName === "INPUT" && needed > available + 1) {
      item.cut = { how: "overflow", axis: "x", available: round(available), needed: round(needed) };
    } else if (el.tagName === "TEXTAREA") {
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
      const lines = Math.ceil(needed / Math.max(1, available));
      const room = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      item.lines = lines;
      if (lines * lh > room + 1) item.cut = { how: "overflow", axis: "y", available: round(room), needed: round(lines * lh) };
    }
    items.push(item);
  }
  const page = document.documentElement;
  return {
    sideways: page.scrollWidth > page.clientWidth + 1 ? { available: page.clientWidth, needed: page.scrollWidth } : null,
    items,
  };
}

// --- Driving the app ----------------------------------------------------------------

// A pool: at most `limit` sizes at once.
async function pool(items, limit, run) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await run(queue.shift());
  });
  await Promise.all(workers);
}

// Measures the given states and sizes in a language: { "size state": result }.
async function measureAll(browser, code, texts, wanted, label) {
  const results = {};
  const notReached = [];
  const total = sizes.length * wanted.length;
  let done = 0;
  const onDone = (size, state, why) => {
    done++;
    // A state this size doesn't have (a tablet has no reports-selected).
    if (why === "skipped") results[`${size} ${state}`] = { size, state, items: [], sideways: null, skipped: true, count: 0 };
    if (why && why !== "skipped") notReached.push({ size, state, why });
    const pair = results[`${size} ${state}`];
    const count = pair?.count ?? 0;
    if (full) console.error(`[${done}/${total}] ${label} ${size} ${state}: ${why ?? `${count} problem(s)`}`);
  };
  const visit = async (page, size, state) => {
    const measured = await page.evaluate(measurePage);
    results[`${size} ${state}`] = { size, state, ...measured, count: 0, page };
    await onMeasured(results[`${size} ${state}`], code);
    delete results[`${size} ${state}`].page;
  };
  await pool(sizes, 4, (size) => visitStates(browser, { size, code, texts, states: wanted, visit, onDone }));
  return { results, notReached };
}

// --- Judging -------------------------------------------------------------------------

const oneLineKeys = new Set(Object.keys(notes).filter((key) => ONE_LINE_NOTE.test(notes[key].note)));
let currentMatch = matcher(messages);
let english = null; // the English baseline: { "size state": { path: summary } }
let judged = null; // { problems, listed, shown }
let cropCount = 0;

const summary = (item) => ({ lines: item.lines, cut: item.cut?.how ?? null, spill: Boolean(item.spill), overlap: Boolean(item.overlap) });

async function onMeasured(result, code) {
  if (!judged) return; // the English baseline pass
  const { size, state, items, sideways, page } = result;
  const base = english?.[`${size} ${state}`];
  const found = [];
  const listed = [];
  const add = (list, item, kind, detail, available, needed) =>
    list.push({ item, kind, detail, available, needed });
  if (sideways) {
    const target = code !== "en" && base?.__sideways ? listed : found;
    add(target, { text: "", selector: "html", rect: null, lines: null, path: "html" }, "sideways scroll", "the page is wider than the viewport", sideways.available, sideways.needed);
  }
  for (const item of items) {
    const key = item.kind === "placeholder" ? currentMatch([item.text]) : currentMatch([item.text, ...item.context]);
    item.key = key;
    if (key) (judged.shown[key] ??= new Set()).add(state);
    const was = code === "en" ? null : base?.[item.path];
    if (item.cut) {
      const onPurpose = item.cut.how !== "overflow";
      // English is the reference: an ellipsis or clamp is on purpose, and a box
      // that clips its placeholder clips it as an ellipsis would.
      const english = onPurpose || item.kind === "placeholder";
      if (code === "en" ? english : was?.cut) {
        const why = code === "en" ? (onPurpose ? `cut short on purpose (${item.cut.how})` : "English's placeholder is cut too") : `cut in English too (${was.cut})`;
        add(listed, item, "cut off", why, item.cut.available, item.cut.needed);
      } else {
        add(found, item, "cut off", `${item.cut.how}, ${item.cut.axis === "x" ? "width" : "height"}`, item.cut.available, item.cut.needed);
      }
    }
    if (item.spill) {
      add(was?.spill ? listed : found, item, "spills out", `past ${item.spill.against} (${item.spill.axis})`, item.spill.available, item.spill.needed);
    }
    if (item.overlap) {
      add(was?.overlap ? listed : found, item, "overlaps", `runs into ${item.overlap.with}`, item.overlap.available, item.overlap.needed);
    }
    const oneLine = item.oneLine || (key && oneLineKeys.has(key));
    if (code !== "en" && oneLine && item.kind === "text") {
      const before = was?.lines ?? 1;
      if (item.lines > before) add(found, item, "wraps more", `${item.lines} lines; English ${was ? before : "should be"} ${before}`, item.width, item.singleWidth);
    }
  }
  result.count = found.length;
  const shotDir = path.join(outDir, "fit-crops", lang);
  for (const [list, failed] of [[found, true], [listed, false]]) {
    for (const entry of list) {
      const { item } = entry;
      const record = {
        key: item.key ?? null,
        state,
        size,
        kind: entry.kind,
        detail: entry.detail,
        selector: item.selector,
        text: item.text,
        available: entry.available,
        needed: entry.needed,
        lines: item.lines,
        linesEnglish: code === "en" ? item.lines : (base?.[item.path]?.lines ?? null),
        crop: null,
      };
      if (failed && crop && item.rect) {
        const [vw, vh] = size.split("x").map(Number);
        const pad = 12;
        const x = Math.max(0, item.rect.x - pad);
        const y = Math.max(0, item.rect.y - pad);
        const w = Math.min(vw, item.rect.x + item.rect.w + pad) - x;
        const h = Math.min(vh, item.rect.y + item.rect.h + pad) - y;
        if (w >= 4 && h >= 4) {
          fs.mkdirSync(shotDir, { recursive: true });
          const file = path.join(shotDir, `${state}-${size}-${++cropCount}.png`);
          try {
            await page.screenshot({ path: file, clip: { x, y, width: w, height: h } });
            record.crop = path.relative(root, file);
          } catch {
            // Off the page: no crop.
          }
        }
      }
      (failed ? judged.problems : judged.listed).push(record);
    }
  }
}

// --- The English baseline -------------------------------------------------------------

const BASELINE = path.join(outDir, "fit-baseline.en.json");
function baselineFingerprint() {
  const buildId = path.join(root, ".next/BUILD_ID");
  const parts = [fs.readFileSync(path.join(root, "messages/en.json"), "utf8"), fs.existsSync(buildId) ? fs.readFileSync(buildId, "utf8") : ""];
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}

async function englishBaseline(browser, wanted) {
  const fingerprint = baselineFingerprint();
  const cached = !freshEnglish && fs.existsSync(BASELINE) ? readJson(BASELINE) : null;
  const store = cached?.fingerprint === fingerprint ? cached.measured : {};
  const missing = wanted.filter((state) => sizes.some((size) => !store[`${size} ${state}`]));
  if (missing.length) {
    console.error(`Measuring English first (${missing.length} state(s); kept in ${path.relative(root, BASELINE)}).`);
    const saveJudged = judged;
    judged = null;
    const { results } = await measureAll(browser, "en", {}, missing, "en");
    judged = saveJudged;
    saveBaseline(results, store, fingerprint);
  }
  return store;
}

// Keeps English's measurements, for the languages measured after it.
function saveBaseline(results, store, fingerprint) {
  for (const [pair, result] of Object.entries(results)) {
    const paths = { __sideways: Boolean(result.sideways) };
    for (const item of result.items) paths[item.path] = summary(item);
    store[pair] = paths;
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(BASELINE, JSON.stringify({ fingerprint, measured: store }));
}

// --- Running -----------------------------------------------------------------------------

for (const [name, target] of [
  ["app", url],
  ["stand-in database", "http://127.0.0.1:54321/rest/v1/sightings"],
]) {
  try {
    await fetch(target, { headers: { apikey: "test-anon-key" } });
  } catch {
    fail("not-running", `The ${name} isn't running on ${target}`, "Start it as in docs/translation.md, Setting up");
  }
}

const browser = await chromium.launch();
const quit = async (code, text, fix) => {
  await browser.close().catch(() => {});
  fail(code, text, fix);
};
process.on("unhandledRejection", (error) => quit("failed", firstLine(error), "Run it again with --full to see the state it stopped at"));

try {
  if (tryFile) await tryCandidates();
  else await fullRun();
} catch (error) {
  if (error instanceof LanguageError) {
    await quit("no-dev-build", error.message.split(". ")[0], "Build with NEXT_PUBLIC_I18N_DEV=1 and a load() line for the language (see docs/translation.md)");
  }
  await quit("failed", firstLine(error), "Run it again with --full to see the state it stopped at");
}

async function fullRun() {
  const wanted = pick(option("states"), [...STATES]);
  if (lang !== "en") english = await englishBaseline(browser, wanted);
  judged = { problems: [], listed: [], shown: {} };
  const { results, notReached } = await measureAll(browser, lang, {}, wanted, lang);
  if (lang === "en") {
    const fingerprint = baselineFingerprint();
    const cached = fs.existsSync(BASELINE) ? readJson(BASELINE) : null;
    saveBaseline(results, cached?.fingerprint === fingerprint ? cached.measured : {}, fingerprint);
  }
  await browser.close();

  // Merge with the last report: the states and sizes measured now replace theirs.
  const pairs = new Set(Object.keys(results).concat(notReached.map((n) => `${n.size} ${n.state}`)));
  const ran = (entry) => pairs.has(`${entry.size} ${entry.state}`) || (wanted.includes(entry.state) && sizes.includes(entry.size));
  const keep = previous?.lang === lang ? previous : null;
  const shownNow = Object.fromEntries(Object.entries(judged.shown).map(([key, states]) => [key, [...states]]));
  const shown = {};
  for (const [key, list] of Object.entries(keep?.shown ?? {})) {
    const others = list.filter((s) => !(wanted.includes(s) && sizes.length === SIZES.length));
    if (others.length) shown[key] = others;
  }
  for (const [key, list] of Object.entries(shownNow)) shown[key] = [...new Set([...(shown[key] ?? []), ...list])].sort();
  const problems = [...(keep?.problems ?? []).filter((p) => !ran(p)), ...judged.problems];
  const listed = [...(keep?.listed ?? []).filter((p) => !ran(p)), ...judged.listed];
  const unreached = [...(keep?.notReached ?? []).filter((p) => !ran(p)), ...notReached];
  const unmeasured = Object.keys(en)
    .filter((key) => !(key in shown))
    .map((key) => ({ key, max: notes[key]?.max ?? null, screen: notes[key]?.screen ?? null }));
  const report = { lang, sizes: SIZES, problems, listed, shown, unmeasured, notReached: unreached };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(reportFile, `${JSON.stringify(report, null, 2)}\n`);

  printRun({ report, results, notReached, wanted, unmeasured });
  process.exit(judged.problems.length || notReached.length ? 1 : 0);
}

// What a run prints: what it ran on, the totals, the 10 keys with the most
// problems and where the report is; with --full, every problem and listed text.
// (Declarations, not consts: the run above awaits before this line is reached.)
function kindName(kind) {
  return kind.replace(/ /g, "-");
}
function where(p) {
  return `${p.state}@${p.size}`;
}
function printRun({ results, notReached, wanted, unmeasured }) {
  const measured = Object.values(results).filter((r) => !r.skipped).length;
  const { problems, listed } = judged;
  const nameOf = (p) => p.key ?? `(${p.selector})`;
  record("ran", ["lang", "states", "sizes", "measured", "notReached"], [lang, wanted.length, sizes.length, measured, notReached.length]);
  const byKey = new Map();
  for (const p of problems) {
    const entry = byKey.get(nameOf(p)) ?? { count: 0, kinds: new Set(), first: p };
    entry.count++;
    entry.kinds.add(kindName(p.kind));
    byKey.set(nameOf(p), entry);
  }
  if (!problems.length) {
    console.log(`0 problems in ${measured} states at ${sizes.length} sizes; ${listed.length} listed, not failed.`);
  } else {
    console.log(`${problems.length} problem(s) in ${byKey.size} text(s); ${listed.length} listed, not failed.`);
    const byKind = {};
    for (const p of problems) byKind[kindName(p.kind)] = (byKind[kindName(p.kind)] ?? 0) + 1;
    list("kinds", ["kind", "problems"], Object.entries(byKind).sort((a, b) => b[1] - a[1]));
  }
  console.log(`${unmeasured.length} key(s) not seen on any screen measured so far: they keep to their notes' max.`);
  if (full) {
    list("problems", ["key", "kind", "where", "detail", "available", "needed", "lines", "linesEnglish", "crop"], problems.map((p) => [nameOf(p), kindName(p.kind), where(p), p.detail, p.available, p.needed, p.lines, p.linesEnglish, p.crop]), { full });
    list("listed", ["key", "kind", "where", "detail"], listed.map((p) => [nameOf(p), kindName(p.kind), where(p), p.detail]), { full });
  } else if (problems.length) {
    const ranked = [...byKey].sort((a, b) => b[1].count - a[1].count);
    list(
      "top",
      ["key", "problems", "kinds", "where"],
      top(ranked).map(([key, e]) => [key, e.count, [...e.kinds].join(" "), `${where(e.first)}${e.count > 1 ? ` +${e.count - 1}` : ""}`]),
      { total: ranked.length },
    );
  }
  if (notReached.length) list("notReached", ["state", "size", "why"], top(notReached, full).map((n) => [n.state, n.size, n.why]), { full, total: notReached.length });
  console.log(`report: ${path.relative(root, reportFile)}${problems.length && crop ? ` (crops in i18n-out/fit-crops/${lang}/)` : ""}`);
  const steps = [];
  if (problems.length && !full) steps.push(`node scripts/i18n/fit.mjs --lang ${lang} --full   # every problem`);
  if (problems.length && lang !== "en") steps.push(`node scripts/i18n/fit.mjs --lang ${lang} --try i18n-out/try.${lang}.json   # candidates { "key": ["…"] }`);
  if (notReached.length) steps.push(`node scripts/i18n/fit.mjs --lang ${lang} --states ${[...new Set(notReached.map((n) => n.state))].slice(0, 5).join(",")}`);
  if (!steps.length) {
    if (lang === "en") steps.push("node scripts/i18n/fit.mjs --lang en-XA");
    else if (lang === "en-XA") steps.push("node scripts/i18n/leftovers.mjs");
    else steps.push(`npm run i18n:stamp -- --lang ${lang}`, `node scripts/i18n/review-export.mjs --lang ${lang}`);
  }
  next(steps.slice(0, 3));
}

async function tryCandidates() {
  const candidates = Object.fromEntries(
    Object.entries(readJson(path.resolve(tryFile))).map(([key, value]) => [key, Array.isArray(value) ? value : [value]]),
  );
  for (const key of Object.keys(candidates)) if (!(key in en)) await quit("unknown-key", `${key} is not a key of messages/en.json`, `Fix the key in ${tryFile}`);
  const rounds = Math.max(...Object.values(candidates).map((list) => list.length));
  const results = [];
  const shownBefore = previous?.lang === lang ? previous.shown : null;
  if (!shownBefore) console.error(`No full report (${path.relative(root, reportFile)}) yet: measuring every state given.`);
  for (let round = 0; round < rounds; round++) {
    const texts = Object.fromEntries(Object.entries(candidates).filter(([, list]) => list[round] !== undefined).map(([key, list]) => [key, list[round]]));
    const keys = Object.keys(texts);
    const onScreen = shownBefore ? keys.filter((key) => shownBefore[key]) : keys;
    const wanted = shownBefore
      ? STATES.filter((state) => onScreen.some((key) => shownBefore[key].includes(state)))
      : pick(option("states"), [...STATES]);
    // Keys no screen shows: their notes' max decides.
    for (const key of keys.filter((k) => !onScreen.includes(k))) {
      const max = notes[key]?.max ?? null;
      const fits = max === null || texts[key].length <= max;
      results.push({ key, candidate: texts[key], fits, problems: [], note: `not on any screen: ${max === null ? "no max" : `max ${max}`}, ${texts[key].length} characters` });
    }
    if (!onScreen.length) continue;
    if (lang !== "en") english = await englishBaseline(browser, wanted);
    currentMatch = matcher({ ...messages, ...texts });
    judged = { problems: [], listed: [], shown: {} };
    await measureAll(browser, lang, texts, wanted, `${lang} try ${round + 1}/${rounds}`);
    for (const key of onScreen) {
      const own = judged.problems.filter((p) => p.key === key);
      const max = notes[key]?.max ?? null;
      const overMax = max !== null && texts[key].length > max;
      results.push({
        key,
        candidate: texts[key],
        fits: !own.length && !overMax && Boolean(judged.shown[key]),
        problems: own.map(({ state, size, kind, detail, available, needed, lines, linesEnglish }) => ({ state, size, kind, detail, available, needed, lines, linesEnglish })),
        note: judged.shown[key] ? (overMax ? `over its note's max ${max}` : "") : "not seen on the states measured",
      });
    }
  }
  await browser.close();
  const file = path.join(outDir, `fit-try.${lang}.json`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(results, null, 2)}\n`);
  const fitting = results.filter((r) => r.fits).length;
  console.log(`${fitting} of ${results.length} candidate(s) fit.`);
  const ordered = [...results.filter((r) => !r.fits), ...results.filter((r) => r.fits)];
  list(
    "candidates",
    ["key", "fits", "candidate", "problems", "first", "note"],
    top(ordered, full).map((r) => [r.key, r.fits ? "yes" : "no", r.candidate, r.problems.length, r.problems[0] ? `${kindName(r.problems[0].kind)} at ${r.problems[0].state}@${r.problems[0].size}` : "", r.note]),
    { full, total: ordered.length },
  );
  console.log(`report: ${path.relative(root, file)}`);
  const keys = [...new Set(results.filter((r) => r.fits).map((r) => r.key))];
  next(
    fitting === results.length
      ? [`node scripts/i18n/fit.mjs --lang ${lang}   # once the fitting wordings are in messages/${lang}.json`]
      : [`node scripts/i18n/fit.mjs --lang ${lang} --try ${tryFile}   # with other wordings for the keys that don't fit`].concat(
          keys.length ? [`node scripts/i18n/fit.mjs --lang ${lang}   # once the fitting wordings are in messages/${lang}.json`] : [],
        ),
  );
  process.exit(results.every((r) => r.fits) ? 0 : 1);
}
