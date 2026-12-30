// Checks ICEPik against the measurable lines of its WCAG 2.2 AA checklist
// (docs/accessibility-checklist.md), on every screen state, at the seven
// sizes of scripts/capture-layout.mjs, in light and dark mode:
//
//   1. Contrast (1.4.3, 1.4.11): text 4.5:1 (3:1 when large), icons 3:1, and
//      the edges of text boxes and choice cards 3:1. What is behind each is
//      read from pictures of the page (scripts/lib/seen-behind.mjs), so glass
//      and gradients count, over a white and over a black map and over every
//      colour of the lava lamp, with the blur left out.
//      scripts/glass-contrast.mjs proves the glass and lamp colours by
//      calculation, hovered and pressed rows too, and this script runs it
//      first.
//   2. Target size (2.5.8): every pointer target is at least 24x24 CSS px,
//      or a 24px circle on its centre touches no other target and no other
//      small target's circle. Exceptions, as in the W3C Understanding page:
//      map pins (essential: their place is the information) and the map
//      credits' links (inline, in a line of text).
//   3. Reflow (1.4.10): no sideways scroll at 320 CSS px wide, at 320x568 and
//      at 320x200 (1280x800 at 400% zoom).
//   4. Text spacing (1.4.12): with line height 1.5, paragraph spacing 2,
//      letter spacing 0.12 and word spacing 0.16 (times the font size), no
//      text is cut off that wasn't already. Text cut short on purpose at rest
//      (an ellipsis) is listed, not failed; so is the alert card's heading
//      when its button to show the rest is there.
//
//   node scripts/a11y-audit.mjs                  everything; exit 1 on a failure
//   Options: --sizes 1280x800,390x844  --schemes light,dark  --states home,alert
//            --url http://127.0.0.1:3000  --skip-glass  --verbose
//            --lang es  in that language (messages/es.json), through the
//              development override: needs a build with NEXT_PUBLIC_I18N_DEV=1.
//              Every screen is checked to be in it (<html lang>) first.
//
// The alerts states need the app built with a throwaway
// NEXT_PUBLIC_VAPID_PUBLIC_KEY (any 65-byte P-256 point in base64url, never a
// real key); without one they fail with "state could not be reached".
//
// Needs the app on --url, built and started against the stand-in database
// (scripts/mock-supabase.mjs on port 54321), like scripts/capture-layout.mjs.
// The account-recovery states save accounts on the stand-in, so they run last.
// Map tiles are blocked (the pin-spot check gets a local stand-in tile, see
// scripts/stand-in-tile.mjs), and the place search and reverse lookup are
// stubbed, so nothing here reaches CARTO or Nominatim. Nothing about the network is
// recorded: the output names elements by their classes, never by HTML or URL.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import {
  STATES,
  STEPS,
  LanguageError,
  PHOTO_STATES,
  PHOTOS_SKIPPED,
  guard,
  installInitScripts,
  lang,
  openApp,
  passConsent,
  settle,
  showLanguage,
  url,
  waitForLanguage,
} from "./lib/app-states.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cli, summary } from "./lib/cli.mjs";
import { seenBehind } from "./lib/seen-behind.mjs";

cli({
  name: "scripts/a11y-audit.mjs",
  about: "checks contrast, target size, reflow and text spacing (WCAG 2.2 AA) on every screen state.",
  flags: {
    sizes: "WxH,WxH:only these sizes",
    schemes: "light,dark:only these schemes",
    states: "a,b:only these states",
    url: "url:the app (default http://127.0.0.1:3000)",
    lang: "code:in that language (needs NEXT_PUBLIC_I18N_DEV=1)",
  },
  switches: { "skip-glass": "don't run glass-contrast.mjs first", verbose: "list the notes too" },
  example: "node scripts/a11y-audit.mjs --states home,alert",
});

const { chromium } = createRequire(import.meta.url)("playwright");
// Set when a photo state was skipped: this build has photos switched off.
let photosSkipped = false;
const here = dirname(fileURLToPath(import.meta.url));

const SIZES = ["1280x800", "1024x768", "820x1180", "768x1024", "390x844", "360x667", "844x390"];
// Reflow sizes: checked in light mode only (the scheme changes no layout).
const NARROW = ["320x568", "320x200"];
const SCHEMES = ["light", "dark"];

function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}
const list = (value, all) => (value ? value.split(",").filter((v) => all.includes(v)) : all);

const sizes = list(option("sizes"), [...SIZES, ...NARROW]);
const schemes = list(option("schemes"), SCHEMES);
// The map opens with a circle for all sightings of a city. "pins" is only for
// this script: their pins, closer to. Before the states that allow location:
// from then on the map flies to the city by itself.
const states = list(option("states"), STATES.toSpliced(STATES.indexOf("map-only") + 1, 0, "pins"));
async function showPins(page, { compact }) {
  await STEPS["map-only"](page, { compact });
  await settle(page);
  // With the keyboard: on the smallest map a button lies over the circle.
  await page.locator(".cluster-icon").first().focus();
  await page.keyboard.press("Enter");
  // Small maps keep some of the eight together.
  await page.waitForFunction(() => document.querySelectorAll(".pin-icon").length >= 4, null, { timeout: 5000 });
  await settle(page);
}
const verbose = process.argv.includes("--verbose");

// Errors print their first line only: Playwright's call logs can hold
// request headers.
const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
process.on("unhandledRejection", (error) => {
  console.error(firstLine(error));
  process.exit(2);
});

// --- 0. Glass and lamp contrast --------------------------------------------

let glassFailed = false;
if (!process.argv.includes("--skip-glass")) {
  const run = spawnSync(process.execPath, [join(here, "glass-contrast.mjs")], { encoding: "utf8" });
  // Its last line before its closing summary{…} block.
  const lines = run.stdout.trim().split("\n");
  const end = lines.findIndex((line) => line.startsWith("summary{"));
  const summary = (end > -1 ? lines.slice(0, end) : lines).at(-1);
  glassFailed = run.status !== 0;
  console.log(`Glass and lamp contrast (scripts/glass-contrast.mjs): ${summary}`);
  if (glassFailed) console.log("  FAIL: run scripts/glass-contrast.mjs for the details.");
}

// --- The checks, run in the page -------------------------------------------

// Contrast, targets and reflow. Returns { measure, small, reflow, counts, later }:
// `measure` lists the texts, icons and edges with their colours and where they
// are; seenBehind() then reads what is painted behind each.
//
// `later`: how many of them can't be judged where the page is scrolled to now.
// They stand where a list fades out at its end (mask-image), or they are a
// field with a row of a scrolled list right against its edge. After
// scrollToNext(), a call with `rest` returns those of them that can be judged
// there. The first one always is: what no scrolling brings out of the fade,
// people only see faded.
function inPageChecks(rest = false) {
  const later = new Map(rest ? window.__a11yLater : []);
  const wanted = [...later.keys()];
  // Any colour the browser knows, oklch() included: painted on a canvas when
  // it isn't written as rgb().
  let canvas;
  const parse = (text) => {
    if (!text || text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    let m = text.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return { r: p[0] / 255, g: p[1] / 255, b: p[2] / 255, a: p[3] ?? 1 };
    }
    m = text.match(/^color\(srgb ([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 };
    }
    if (!CSS.supports("color", text)) return null;
    canvas ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d");
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = text;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return { r: r / 255, g: g / 255, b: b / 255, a: a / 255 };
  };
  const name = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      const cls = typeof e.className === "string" ? e.className.trim().split(/\s+/)[0] : "";
      parts.unshift(cls ? `${e.tagName.toLowerCase()}.${cls}` : e.tagName.toLowerCase());
    }
    return parts.join(" > ") || el.tagName.toLowerCase();
  };
  const shown = (el) => {
    if (!el.getClientRects().length) return false;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || parseFloat(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (el.closest(".visually-hidden, [aria-hidden='true'] .visually-hidden")) return false;
    if (s.clipPath && s.clipPath.startsWith("inset(50%")) return false;
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  // Is el what you see at its own centre (not under a dialog or a sheet)?
  const onTop = (el, rect = el.getBoundingClientRect()) => {
    const x = Math.min(Math.max(rect.left + rect.width / 2, 0), innerWidth - 1);
    const y = Math.min(Math.max(rect.top + rect.height / 2, 0), innerHeight - 1);
    const top = document.elementFromPoint(x, y);
    return Boolean(top && (top === el || el.contains(top) || top.contains(el) || top.closest("label")?.contains(el)));
  };
  const inactive = (el) =>
    Boolean(el.closest("[inert], [aria-disabled='true'], :disabled, fieldset:disabled"));

  // How solid el is: its own opacity and that of everything it's in.
  const solidity = (el) => {
    let all = 1;
    for (let e = el; e; e = e.parentElement) all *= parseFloat(getComputedStyle(e).opacity);
    return all;
  };
  const faded = (color, el) => ({ ...color, a: color.a * solidity(el) });

  // The widest line round a box that scrolls: the sighting card's, in CSS px.
  const LINE = 2;
  const measure = [];
  const counts = { text: 0, icon: 0, edge: 0, targets: 0 };
  // A line of text, an icon or a box is measured where it shows: cut to the
  // boxes around it that scroll or hide what spills over, and only when no
  // sheet or bar covers one of its corners.
  const showing = (el, rect, ring = 0) => {
    let { left, top, right, bottom } = rect;
    const clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const box = a.getBoundingClientRect();
      [left, top] = [Math.max(left, box.left), Math.max(top, box.top)];
      [right, bottom] = [Math.min(right, box.right), Math.min(bottom, box.bottom)];
      [clip.left, clip.top] = [Math.max(clip.left, box.left), Math.max(clip.top, box.top)];
      [clip.right, clip.bottom] = [Math.min(clip.right, box.right), Math.min(clip.bottom, box.bottom)];
    }
    [left, top] = [Math.max(left, 0), Math.max(top, 0)];
    [right, bottom] = [Math.min(right, innerWidth), Math.min(bottom, innerHeight)];
    if (right - left < 2 || bottom - top < 2) return null;
    const clear = [left + 1, right - 1].every((x) =>
      [top + 1, bottom - 1].every((y) => {
        const hit = document.elementFromPoint(x, y);
        return hit && (hit.contains(el) || el.contains(hit) || hit.closest("label")?.contains(el));
      }),
    );
    // The sides that are cut off (scrolled out of a dialog, say), or that end
    // so close to it that the pixels read beside a field (4 px, more with a
    // focus ring: seen-behind.mjs) lie beyond it: what is there isn't next to it.
    const cut = { left: clip.left > rect.left - 4 - ring, top: clip.top > rect.top - 4 - ring, right: clip.right < rect.right + 4 + ring, bottom: clip.bottom < rect.bottom + 4 + ring };
    if (!clear) return null;
    // Half scrolled out of sight: the last pixels are the line round the box
    // that cuts it, which is gone once it is scrolled into view.
    const x = left + (left > rect.left + 1 ? LINE : 0);
    const y = top + (top > rect.top + 1 ? LINE : 0);
    const x2 = right - (right < rect.right - 1 ? LINE : 0);
    const y2 = bottom - (bottom < rect.bottom - 1 ? LINE : 0);
    return x2 - x < 2 || y2 - y < 2 ? null : { x, y, width: x2 - x, height: y2 - y, cut };
  };
  // Where a box around it fades out what scrolls to its lower edge: the last
  // stop of its mask ("to top, transparent, #000 1rem") is how far that goes.
  // Browsers may give "to top" back as 0deg.
  const inFade = (el, rect) => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const reach = getComputedStyle(a).maskImage.match(/^linear-gradient\((?:to top|0deg),.* ([\d.]+)px\)$/)?.[1];
      if (reach && rect.y + rect.height > a.getBoundingClientRect().bottom - reach) return true;
    }
    return false;
  };
  // A list that is scrolled and passes right under a field's lower edge.
  const scrolledBeside = (el, rect, ring = 0) => {
    const y = rect.y + rect.height + 3 + ring;
    for (let a = document.elementFromPoint(rect.x + rect.width / 2, y); a && !a.contains(el); a = a.parentElement)
      if (a.scrollTop > 0) return a;
    return null;
  };
  const add = (kind, el, colors, need, rects, around, ring) => {
    if (rest && !wanted.includes(el)) return;
    let seen = rects.map((rect) => showing(el, rect, ring)).filter(Boolean);
    if (seen.length && el !== wanted[0]) {
      const list = around ? scrolledBeside(el, seen[0], ring) : null;
      // The lines outside a fade count now, and all of them once it's scrolled.
      const clear = list ? [] : seen.filter((rect) => !inFade(el, rect));
      if (clear.length < seen.length) later.set(el, list);
      else later.delete(el);
      seen = clear;
    }
    if (!seen.length) return;
    counts[kind]++;
    measure.push({ kind, at: name(el), colors, need, around, ring, rects: seen });
  };

  // Text: every element with its own visible text.
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const el = node.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    // An emoji is a picture: its colours are its own, not the text's.
    if (el.closest("script, style, noscript, svg, .visually-hidden, .avatar-emoji-glyph")) continue;
    if (!shown(el) || inactive(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1 || !onTop(el, rect)) continue;
    const s = getComputedStyle(el);
    const fg = parse(s.color);
    if (!fg) continue;
    const size = parseFloat(s.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    add("text", el, [faded(fg, el)], large ? 3 : 4.5, [...range.getClientRects()]);
  }
  // The hints in empty text boxes.
  for (const box of document.querySelectorAll("input[placeholder], textarea[placeholder]")) {
    if (box.value || !box.placeholder.trim() || !shown(box) || inactive(box) || !onTop(box)) continue;
    const fg = parse(getComputedStyle(box, "::placeholder").color);
    const s = getComputedStyle(box);
    const px = (side) => parseFloat(s[`padding${side}`]) + parseFloat(s[`border${side}Width`]) + 1;
    const r = box.getBoundingClientRect();
    const inside = new DOMRect(r.left + px("Left"), r.top + px("Top"), r.width - px("Left") - px("Right"), r.height - px("Top") - px("Bottom"));
    if (fg) add("text", box, [faded(fg, box)], 4.5, [inside]);
  }

  // Icons: SVGs in controls and the status chips and dots.
  for (const svg of document.querySelectorAll("svg")) {
    // Icons that carry meaning: the only content of a control, or a status
    // or place chip. An icon beside a control's words is decoration.
    const chip = svg.closest(".row-icon, .list-empty-icon, .place-icon, .rights-card-icon");
    const control = svg.closest("button, a");
    const words = control
      ? [...control.childNodes].some((n) => (n.nodeType === 3 ? n.textContent.trim() : n.matches?.(":not(svg):not(.visually-hidden)") && n.textContent.trim()))
      : false;
    if (!chip && (!control || words)) continue;
    if (!shown(svg) || inactive(svg) || !onTop(svg)) continue;
    if (svg.closest(".leaflet-marker-icon, .leaflet-container .leaflet-pane")) continue;
    // Every shape that is painted: not those that only cut (a clip path, a
    // mask) and not the half of a morphing icon that is hidden now. The icon
    // passes when one of its colours does: a yellow triangle has a dark edge.
    const colors = [];
    for (const shape of svg.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse, use")) {
      if (shape.closest("defs, clipPath, mask, symbol")) continue;
      const ss = getComputedStyle(shape);
      if (ss.visibility === "hidden" || ss.display === "none") continue;
      const strong = solidity(shape);
      if (strong < 0.05) continue;
      const stroke = ss.stroke !== "none" && parseFloat(ss.strokeWidth) > 0 ? parse(ss.stroke) : null;
      const fill = ss.fill !== "none" ? parse(ss.fill) : null;
      if (stroke?.a) colors.push({ ...stroke, a: stroke.a * strong * parseFloat(ss.strokeOpacity) });
      if (fill?.a) colors.push({ ...fill, a: fill.a * strong * parseFloat(ss.fillOpacity) });
    }
    if (!colors.length) {
      const fg = parse(getComputedStyle(svg).color);
      if (fg) colors.push(faded(fg, svg));
    }
    add("icon", svg, colors, 3, [svg.getBoundingClientRect()]);
  }

  // Edges of text boxes, choice cards, the search box and the switch (not the
  // Alerts distance slider, which has no box: its filled track and thumb
  // measured 3.11:1, its empty track 14.6:1, on the dark dialog): an
  // edge (border or shadow) or the box's own fill must reach 3:1 against
  // what's around it.
  const edgeColors = (s) => {
    const out = [];
    for (const side of ["Top", "Right", "Bottom", "Left"]) {
      if (parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== "none") {
        const c = parse(s[`border${side}Color`]);
        if (c?.a) out.push(c);
      }
    }
    if (s.boxShadow !== "none") {
      for (const part of s.boxShadow.split(/,(?![^(]*\))/)) {
        const color = part.match(/(rgba?\([^)]*\)|color\([^)]*\))/)?.[1];
        const lengths = part.replace(/(rgba?\([^)]*\)|color\([^)]*\))/, "").match(/-?[\d.]+px/g) ?? [];
        const spread = parseFloat(lengths[3] ?? "0");
        if (color && spread > 0) {
          const c = parse(color);
          if (c?.a) out.push(c);
        }
      }
    }
    return out;
  };
  // How far a focused field's ring reaches: a shadow that only spreads.
  const ringOf = (s) =>
    Math.max(0, ...s.boxShadow.split(/,(?![^(]*\))/).map((part) => {
      const [x, y, blur, spread] = (part.replace(/\([^)]*\)/g, "").match(/-?[\d.]+px/g) ?? []).map(parseFloat);
      return x || y || blur || part.includes("inset") ? 0 : Math.ceil(spread ?? 0);
    }));
  const fields = document.querySelectorAll(
    'input:not([type="radio"]):not([type="checkbox"]):not([type="range"]):not([type="hidden"]), textarea, select, .report-form .choice, .search-field, .switch-track',
  );
  for (const field of fields) {
    if (!shown(field) || inactive(field) || !onTop(field)) continue;
    if (field.closest(".search-field") && field !== field.closest(".search-field")) continue;
    const s = getComputedStyle(field);
    const fill = parse(s.backgroundColor);
    const colors = edgeColors(s);
    if (fill?.a) colors.push(fill);
    add("edge", field, colors.length ? colors.map((c) => faded(c, field)) : [{ r: 0, g: 0, b: 0, a: 0 }], 3, [field.getBoundingClientRect()], true, ringOf(s));
  }
  // The status dots, with the dark edge the yellow one has in light mode.
  for (const dot of document.querySelectorAll(".stat-dot")) {
    if (!shown(dot) || !onTop(dot)) continue;
    const s = getComputedStyle(dot);
    const colors = [parse(s.backgroundColor), ...edgeColors(s)].filter((c) => c?.a);
    add("icon", dot, colors.map((c) => faded(c, dot)), 3, [dot.getBoundingClientRect()]);
  }

  // Targets (2.5.8).
  const targets = [];
  const candidates = document.querySelectorAll(
    'a[href], button, input:not([type="hidden"]), textarea, select, [role="button"], [role="switch"], [role="tab"], [tabindex]:not([tabindex="-1"])',
  );
  for (const el of candidates) {
    if (inactive(el)) continue;
    if (el.matches(".leaflet-marker-icon, .leaflet-container, .consent-text, .skip-link:not(:focus)")) continue;
    // Map credits: links inside a line of text (the inline exception).
    if (el.closest(".leaflet-control-attribution")) continue;
    let rect = el.getBoundingClientRect();
    // A field inside its label: the label takes the tap too.
    const label = el.closest("label");
    if (label && el.matches("input, textarea, select")) {
      const l = label.getBoundingClientRect();
      if (getComputedStyle(el).opacity === "0" || el.closest(".switch")) rect = l;
      else
        rect = new DOMRect(
          Math.min(rect.left, l.left),
          Math.min(rect.top, l.top),
          Math.max(rect.right, l.right) - Math.min(rect.left, l.left),
          Math.max(rect.bottom, l.bottom) - Math.min(rect.top, l.top),
        );
    }
    const probe = label && getComputedStyle(el).opacity === "0" ? label : el;
    if (!shown(probe) || !onTop(probe, rect)) continue;
    // Inline: a link or button in a sentence (a <p> with other text).
    const sentence = el.closest("p, li");
    const inline =
      el.matches("a, button") &&
      sentence &&
      sentence.textContent.trim().length > el.textContent.trim().length + 3 &&
      getComputedStyle(el).display.startsWith("inline");
    targets.push({ el, rect, inline });
  }
  counts.targets = targets.length;
  const small = targets.filter((t) => !t.inline && (t.rect.width < 23.95 || t.rect.height < 23.95));
  const centre = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const circleHitsRect = (c, r) => {
    const x = Math.max(r.left, Math.min(c.x, r.right));
    const y = Math.max(r.top, Math.min(c.y, r.bottom));
    return Math.hypot(c.x - x, c.y - y) < 12 - 0.01;
  };
  const targetFails = [];
  for (const t of small) {
    const c = centre(t.rect);
    const clash = targets.find((o) => {
      if (o === t || o.el.contains(t.el) || t.el.contains(o.el)) return false;
      if (circleHitsRect(c, o.rect)) return true;
      const isSmall = small.includes(o);
      return isSmall && Math.hypot(c.x - centre(o.rect).x, c.y - centre(o.rect).y) < 24 - 0.01;
    });
    targetFails.push({
      at: name(t.el),
      size: `${Math.round(t.rect.width * 10) / 10}x${Math.round(t.rect.height * 10) / 10}`,
      spaced: !clash,
      clash: clash ? `${name(clash.el)} [${clash.el.tagName} ${Math.round(clash.rect.width)}x${Math.round(clash.rect.height)}]` : "",
    });
  }

  // Reflow: the page and every scroll box with sideways overflow.
  const reflow = [];
  const doc = document.scrollingElement;
  if (doc.scrollWidth > innerWidth + 1) reflow.push(`page ${doc.scrollWidth}px wide in ${innerWidth}px`);
  for (const el of document.querySelectorAll("body *")) {
    if (el.closest(".leaflet-container")) continue;
    const s = getComputedStyle(el);
    if (!["auto", "scroll"].includes(s.overflowX)) continue;
    if (el.scrollWidth > el.clientWidth + 1 && shown(el))
      reflow.push(`${name(el)} scrolls sideways (${el.scrollWidth}px in ${el.clientWidth}px)`);
  }

  later.delete(wanted[0]);
  window.__a11yLater = [...later];
  return { measure, small: targetFails, reflow, counts, later: later.size };
}

// Scrolls to the first of those left for later: a list beside a field to its
// top, anything else to the middle of what scrolls it.
function scrollToNext() {
  const [[el, list]] = window.__a11yLater;
  if (list) list.scrollTo({ top: 0, behavior: "instant" });
  else el.scrollIntoView({ block: "center", behavior: "instant" });
}

// Where every box is scrolled to, and back there again.
function keepScroll() {
  window.__a11yScroll = [...document.querySelectorAll("*")]
    .filter((el) => el.scrollHeight > el.clientHeight)
    .map((el) => [el, el.scrollTop]);
}
function putScrollBack() {
  for (const [el, top] of window.__a11yScroll) if (el.scrollTop !== top) el.scrollTo({ top, behavior: "instant" });
}

// Text that is cut off by its own box or by a box around it that doesn't
// scroll. Returns { key: description } for every cut-off text element.
function clippedText() {
  const out = {};
  const name = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      const cls = typeof e.className === "string" ? e.className.trim().split(/\s+/)[0] : "";
      parts.unshift(cls ? `${e.tagName.toLowerCase()}.${cls}` : e.tagName.toLowerCase());
    }
    return parts.join(" > ");
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const done = new Set();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const el = node.parentElement;
    if (!el || done.has(el) || el.closest("script, style, svg, .visually-hidden, .skip-link:not(:focus), .leaflet-container")) continue;
    done.add(el);
    if (!el.getClientRects().length || getComputedStyle(el).visibility === "hidden") continue;
    if (el.closest("[inert]")) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    if (text.width < 1) continue;
    // Cut short with a button that shows the rest (the alert card's
    // heading): nothing is lost.
    if (el.closest(".detail-head")?.querySelector('.detail-title-toggle[aria-expanded="false"]')) continue;
    // Its own box: an ellipsis or a line clamp.
    const own = getComputedStyle(el);
    if (["hidden", "clip"].includes(own.overflowX) || ["hidden", "clip"].includes(own.overflowY)) {
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
        out[`${name(el)}|${node.textContent.trim().slice(0, 24)}`] = "cut off by its own box";
        continue;
      }
    }
    // A box around it that hides what spills over and doesn't scroll. Text
    // in a box that scrolls can be scrolled into that box's view, so past a
    // scrolling box only the part inside it counts (Settings' section scrolls
    // inside a dialog that hides what spills over its rounded corners).
    const at = { left: text.left, right: text.right, top: text.top, bottom: text.bottom };
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      const hides = (v) => v === "hidden" || v === "clip";
      const scrolls = (v) => v === "auto" || v === "scroll";
      if (scrolls(s.overflowX) || scrolls(s.overflowY)) {
        const box = a.getBoundingClientRect();
        if (scrolls(s.overflowX)) {
          at.left = Math.max(at.left, box.left);
          at.right = Math.min(at.right, box.right);
        }
        if (scrolls(s.overflowY)) {
          at.top = Math.max(at.top, box.top);
          at.bottom = Math.min(at.bottom, box.bottom);
        }
        continue;
      }
      if (!hides(s.overflowX) && !hides(s.overflowY)) continue;
      const box = a.getBoundingClientRect();
      const cut =
        (hides(s.overflowX) && (at.left < box.left - 1 || at.right > box.right + 1)) ||
        (hides(s.overflowY) && (at.top < box.top - 1 || at.bottom > box.bottom + 1));
      if (cut) out[`${name(el)}|${node.textContent.trim().slice(0, 24)}`] = `cut off by ${name(a)}`;
      break;
    }
  }
  return out;
}

// Phones: text a person reads is at least 16px (the rule in app/base.css and app/styles/phones.css).
// Its exceptions there: the tab labels and the map's credits.
function smallText() {
  const out = [];
  const name = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      const cls = typeof e.className === "string" ? e.className.trim().split(/\s+/)[0] : "";
      parts.unshift(cls ? `${e.tagName.toLowerCase()}.${cls}` : e.tagName.toLowerCase());
    }
    return parts.join(" > ");
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const done = new Set();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const el = node.parentElement;
    if (!el || done.has(el)) continue;
    done.add(el);
    if (el.closest("script, style, svg, .visually-hidden, [inert], .leaflet-control-attribution, .rail, .skip-link:not(:focus)")) continue;
    if (!el.getClientRects().length || getComputedStyle(el).visibility === "hidden") continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 15.95) out.push({ at: name(el), size: Math.round(size * 10) / 10, dialog: Boolean(el.closest(".modal-layer")) });
  }
  return out;
}

const SPACING = `
  *:not(.leaflet-container):not(.leaflet-container *) {
    line-height: 1.5 !important;
    letter-spacing: 0.12em !important;
    word-spacing: 0.16em !important;
  }
  p { margin-bottom: 2em !important; }
`;

// --- Running ---------------------------------------------------------------

const problems = [];
const notes = new Map();
const totals = { states: 0, text: 0, icon: 0, edge: 0, targets: 0 };

async function audit(page, where, layout) {
  await settle(page);
  totals.states++;
  const note = (text) => {
    if (!notes.has(text)) notes.set(text, where);
  };
  if (layout === "phone") {
    for (const t of await page.evaluate(smallText)) {
      // In dialogs and pages (Settings, the forms): a failure. Elsewhere
      // listed, so a later pass can look at it.
      if (t.dialog) problems.push(`${where}: phone text ${t.size}px (needs 16px) ${t.at}`);
      else note(`phone text ${t.size}px ${t.at}`);
    }
  }
  // A focus ring or a fade caught halfway is not what people see: jump to its
  // end. What moves forever (the lava lamp) goes on.
  await page.evaluate(() => {
    for (const a of document.getAnimations()) if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish();
  });
  const result = await page.evaluate(inPageChecks);
  totals.targets += result.counts.targets;
  const contrast = async ({ measure, counts }) => {
    for (const key of ["text", "icon", "edge"]) totals[key] += counts[key];
    const behind = await seenBehind(page, measure);
    measure.forEach((item, i) => {
      const { value, on, over } = behind[i];
      if (value < item.need)
        problems.push(`${where}: contrast ${item.kind} ${Math.round(value * 100) / 100}:1 (needs ${item.need}:1) ${item.at}, on ${on} (${over} behind)`);
    });
  };
  await contrast(result);
  if (result.later) {
    await page.evaluate(keepScroll);
    for (let left = result.later; left; ) {
      await page.evaluate(scrollToNext);
      await page.waitForTimeout(100);
      const more = await page.evaluate(inPageChecks, true);
      await contrast(more);
      left = more.later;
    }
    await page.evaluate(putScrollBack);
  }
  for (const t of result.small) {
    if (t.spaced) note(`target ${t.at} ${t.size}, spaced (2.5.8 spacing exception)`);
    else problems.push(`${where}: target ${t.size} ${t.at}, its 24px circle touches ${t.clash}`);
  }
  for (const r of result.reflow) {
    if (where.includes(" 320x")) problems.push(`${where}: reflow: ${r}`);
    else note(`reflow: ${r}`);
  }

  // Text spacing.
  const before = await page.evaluate(clippedText);
  const style = await page.addStyleTag({ content: SPACING });
  // Long enough for the alert card to notice its heading is cut short.
  await page.waitForTimeout(400);
  const after = await page.evaluate(clippedText);
  await style.evaluate((node) => node.remove());
  for (const [key, how] of Object.entries(after)) {
    if (!(key in before))
      problems.push(`${where}: text spacing cuts off "${key.split("|")[1]}" (${key.split("|")[0]}, ${how})`);
  }
  for (const [key, how] of Object.entries(before))
    note(`cut short at rest: "${key.split("|")[1]}…" ${key.split("|")[0]} (${how})`);
}

async function auditSize(browser, size, scheme) {
  const [width, height] = size.split("x").map(Number);
  // The app's phone layout (app/styles/phones.css), known before the map loads.
  const sizeLayout = width < 768 || (width < 1280 && height < 500) ? "phone" : "wide";
  const contextOptions = {
    viewport: { width, height },
    deviceScaleFactor: 1,
    colorScheme: scheme,
    hasTouch: width < 1280,
    timezoneId: "UTC",
    locale: "en-US",
  };
  const context = await browser.newContext(contextOptions);
  await installInitScripts(context);
  if (lang) await showLanguage(context);
  const page = await context.newPage();
  await guard(page);
  page.on("pageerror", (error) => console.error(`  ${size} ${scheme}: page error: ${firstLine(error)}`));

  await page.goto(url, { waitUntil: "domcontentloaded" });
  await waitForLanguage(page);
  await page.waitForSelector(".consent-card");
  if (states.includes("consent")) await audit(page, `${size} ${scheme} consent`, sizeLayout);
  await passConsent(page);
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached" });
  const layout = await page.evaluate(
    () => getComputedStyle(document.documentElement).getPropertyValue("--layout").trim() || "desktop",
  );
  const compact = layout !== "desktop";

  for (const state of states) {
    if (state === "consent" || state === "starter") continue;
    await openApp(page);
    try {
      if ((await (state === "pins" ? showPins : STEPS[state])(page, { layout, compact })) === false) {
        if (PHOTO_STATES.includes(state)) photosSkipped = true;
        continue;
      }
      if (lang) await waitForLanguage(page);
      await audit(page, `${size} ${scheme} ${state}`, sizeLayout);
    } catch (error) {
      if (error instanceof LanguageError) throw error;
      problems.push(`${size} ${scheme} ${state}: state could not be reached (${firstLine(error)})`);
      // A picture of where it stopped, for finding out why (outside the repo).
      if (process.env.A11Y_FAILURE_SHOTS) {
        await page
          .screenshot({ path: join(process.env.A11Y_FAILURE_SHOTS, `${size}-${scheme}-${state}.png`) })
          .catch(() => {});
      }
    }
  }
  const storage = await context.storageState();
  await context.close();

  if (states.includes("starter")) {
    const policy = storage.origins
      .flatMap((o) => o.localStorage)
      .find((item) => item.name === "icepik.policy-version");
    const starter = await browser.newContext(contextOptions);
    if (lang) await showLanguage(starter);
    await starter.addInitScript(
      ({ version }) => {
        localStorage.setItem("icepik.policy-version", version);
        localStorage.setItem("icepik.location", "denied");
        localStorage.setItem("icepik.setup", "done");
      },
      { version: policy?.value ?? "" },
    );
    const sp = await starter.newPage();
    await guard(sp);
    await sp.route("**/auth/v1/signup**", () => {});
    await sp.goto(url, { waitUntil: "domcontentloaded" });
    await sp.waitForSelector(".starter");
    if (lang) await waitForLanguage(sp);
    await audit(sp, `${size} ${scheme} starter`, sizeLayout);
    await starter.close();
  }
}

for (const [name, target] of [
  ["app", url],
  ["stand-in database", "http://127.0.0.1:54321/rest/v1/sightings"],
]) {
  try {
    await fetch(target);
  } catch {
    console.error(`The ${name} isn't running on ${target}. See the top of this file.`);
    process.exit(2);
  }
}

const browser = await chromium.launch();
const jobs = sizes.flatMap((size) =>
  (NARROW.includes(size) ? schemes.slice(0, 1) : schemes).map((scheme) => [size, scheme]),
);
const queue = [...jobs];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      await auditSize(browser, ...job);
      console.log(`checked ${job[0]} ${job[1]}`);
    }
  }),
).catch((error) => {
  // The page isn't in the language asked for (--lang): stop, saying why.
  if (!(error instanceof LanguageError)) throw error;
  console.error(error.message);
  process.exit(2);
});
await browser.close();
if (photosSkipped) console.log(PHOTOS_SKIPPED);

console.log(
  `\n${totals.states} screen states${lang ? ` in ${lang}` : ""}: ${totals.text} text elements, ${totals.icon} icons and ` +
    `${totals.edge} field edges measured against what is painted behind them, over a white and a black map; ` +
    `${totals.targets} pointer targets.`,
);
if (notes.size && verbose) {
  console.log(`\nNotes (not failures):`);
  for (const [note, where] of notes) console.log(`  ${note}  [first seen: ${where}]`);
} else if (notes.size) {
  console.log(`${notes.size} notes (not failures); --verbose lists them.`);
}
if (problems.length || glassFailed) {
  console.log(`\n${problems.length + (glassFailed ? 1 : 0)} failure(s):`);
  for (const line of problems) console.log(`  ${line}`);
  summary(
    ["states", "failures", "notes"],
    [totals.states, problems.length + (glassFailed ? 1 : 0), notes.size],
    [...(glassFailed ? ["glass-contrast.mjs"] : []), ...problems],
    10,
  );
  process.exit(1);
}
console.log("\nNo failures.");
summary(["states", "failures", "notes"], [totals.states, 0, notes.size]);
