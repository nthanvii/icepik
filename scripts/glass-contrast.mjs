// Proves that text and icons on ICEPik's glass surfaces stay readable.
//
//   node scripts/glass-contrast.mjs               check; exit 1 if anything fails
//   node scripts/glass-contrast.mjs --find-tint   also find the lowest --glass-tint
//                                                 percentage that passes with 0.1 to spare
//   node scripts/glass-contrast.mjs --find-lamp   also find the lowest --glass-tint-lamp
//                                                 percentage and the highest phone lamp
//                                                 strength that pass with 0.1 to spare
//
// Both modes are checked, each with its own tokens (the dark ones are the
// first :root block, the light ones in :root[data-theme="light"] replace some
// of them).
//
// The method (per colour channel, sRGB from 0 to 1):
//   1. Start from the backdrop: pure white and pure black. The dark map has
//      white labels and pins, the light map has black ones, and a photo or a
//      pin can be anything.
//   2. Lay the glass tint over it: v = a * T + (1 - a) * v. The blur is not
//      counted, so a missing or late blur can never break contrast.
//   3. Lay the glow (--glass-glow) over that, at each of its stops: text can
//      sit anywhere on the card.
//   4. For a hovered or pressed row, lay --glass-hover or --glass-pressed
//      over the result. For a status icon or an error message, lay its chip.
//   5. Compute the WCAG contrast ratio of the foreground against the result,
//      and keep the lowest of all those cases. An icon or dot drawn with an
//      edge of its own (the dark edge round the yellow in light mode) passes
//      when its fill or its edge does.
//
// The lava lamp (consent, Log in, Save account and the account-recovery
// screens) has its own backdrop:
//   - the lamp bounds: per channel, the highest and the lowest of
//     --lava-base and the four blob colours (on phones each blob is first
//     mixed with --lava-base by --lava-strength-phone);
//   - the top of the account views' fade: white and black (the map) through
//     the brightness() at the end of the filter behind the lamp, under the most
//     see-through stop of --lava-fade.
// --glass-tint-lamp goes over that; the blur is not counted.
//
// Every value comes from those two blocks of app/base.css; the script
// fails if a token it needs is missing, or if a colour is written in a way
// it can't read.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cli, summary } from "./lib/cli.mjs";

cli({
  name: "scripts/glass-contrast.mjs",
  about: "proves that text and icons on the glass surfaces and the lava lamp stay readable (WCAG contrast).",
  switches: {
    "find-tint": "also find the lowest --glass-tint that passes with 0.1 to spare",
    "find-lamp": "also find the lowest --glass-tint-lamp and the highest phone lamp strength",
  },
  example: "node scripts/glass-contrast.mjs",
});

const here = dirname(fileURLToPath(import.meta.url));
const read = (file) => readFileSync(join(here, "..", file), "utf8");
// The colours are in the first, the glass and the account views in the files
// that come with the map screen.
const files = ["app/base.css", ...[...read("app/_components/map-app.tsx").matchAll(/^import "@\/(app\/[^"]+\.css)";$/gm)].map((match) => match[1])];
const css = files.map(read).join("\n");

const NEEDED = [
  "--surface",
  "--text",
  "--muted",
  "--subtle",
  "--link",
  "--red",
  "--yellow",
  "--blue",
  "--glass-ink",
  "--glass-tint",
  "--glass-glow",
  "--glass-line",
  "--glass-shine",
  "--glass-shadow",
  "--glass-hover",
  "--glass-pressed",
  "--overlay-tint",
  "--control-line",
  "--card",
  "--blue-strong",
  "--lava-base",
  "--lava-1",
  "--lava-2",
  "--lava-3",
  "--lava-4",
  "--lava-strength-phone",
  "--lava-fade",
  "--lava-backdrop",
  "--glass-tint-lamp",
];

// --- Reading the tokens --------------------------------------------------

function rootTokens(source, selector) {
  const start = source.search(selector);
  if (start < 0) throw new Error(`No ${selector} block in app/base.css`);
  const open = source.indexOf("{", start);
  let depth = 0;
  let end = open;
  for (; end < source.length; end++) {
    if (source[end] === "{") depth++;
    else if (source[end] === "}" && --depth === 0) break;
  }
  const body = source.slice(open + 1, end).replace(/\/\*[\s\S]*?\*\//g, "");
  const tokens = {};
  for (const match of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    tokens[match[1]] = match[2].replace(/\s+/g, " ").trim();
  }
  return tokens;
}

// The filter behind the account views' lamp. It isn't a token: some Safari
// versions draw no blur that comes from one (app/styles/account.css).
function lavaBackdrop(selector) {
  const rule = css.split(`\n  ${selector}.modal-layer:has(.account-form) > .lava::before {`).find((part, i) => i && /^[^}]*[^-]backdrop-filter: blur/.test(part));
  const filter = rule?.match(/[^-]backdrop-filter:\s*([^;]+);/)?.[1];
  if (!filter) throw new Error(`No blur behind the lamp for "${selector}" in app/styles/account.css`);
  return { "--lava-backdrop": filter };
}

const DARK = { ...rootTokens(css, /(^|\n):root\s*\{/), ...lavaBackdrop("") };
const MODES = {
  dark: DARK,
  light: { ...DARK, ...rootTokens(css, /(^|\n):root\[data-theme="light"\]\s*\{/), ...lavaBackdrop(':where(:root[data-theme="light"]) ') },
};
// The mode being checked: check() sets it.
let tokens = DARK;
const missing = NEEDED.filter((name) => !(name in tokens));
if (missing.length) {
  console.error(`Missing from :root in app/base.css: ${missing.join(", ")}`);
  process.exit(2);
}

// Colours are { r, g, b, a } with every channel from 0 to 1.
const NAMED = {
  black: { r: 0, g: 0, b: 0, a: 1 },
  white: { r: 1, g: 1, b: 1, a: 1 },
  transparent: { r: 0, g: 0, b: 0, a: 0 },
};

// Split on commas or spaces that are not inside brackets.
function split(text, separator) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (depth === 0 && (separator === " " ? /\s/.test(ch) : ch === separator)) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function inner(text, name) {
  if (!text.startsWith(`${name}(`) || !text.endsWith(")")) return null;
  return text.slice(name.length + 1, -1);
}

function parseColor(text, overrides = {}) {
  text = text.trim();
  const v = inner(text, "var");
  if (v !== null) {
    const name = v.trim();
    const value = overrides[name] ?? tokens[name];
    if (value === undefined) throw new Error(`Unknown token ${name}`);
    return parseColor(value, overrides);
  }
  if (NAMED[text]) return NAMED[text];
  if (text.startsWith("#")) {
    let hex = text.slice(1);
    if (hex.length <= 4) hex = [...hex].map((c) => c + c).join("");
    const n = (i) => parseInt(hex.slice(i, i + 2), 16) / 255;
    return { r: n(0), g: n(2), b: n(4), a: hex.length === 8 ? n(6) : 1 };
  }
  const rgb = inner(text, "rgb") ?? inner(text, "rgba");
  if (rgb !== null) {
    const [channels, alpha] = rgb.includes("/") ? rgb.split("/") : [rgb, null];
    const nums = split(channels.replace(/,/g, " "), " ").map(Number);
    const a = alpha === null ? (nums[3] ?? 1) : parseFloat(alpha) / (alpha.includes("%") ? 100 : 1);
    return { r: nums[0] / 255, g: nums[1] / 255, b: nums[2] / 255, a };
  }
  const mix = inner(text, "color-mix");
  if (mix !== null) {
    const [space, first, second] = split(mix, ",");
    if (space.trim() !== "in srgb") throw new Error(`Only srgb mixes: ${text}`);
    const part = (p) => {
      const words = split(p, " ");
      const pct = words.find((w) => w.endsWith("%"));
      return { color: parseColor(words.filter((w) => w !== pct).join(" "), overrides), pct };
    };
    const A = part(first);
    const B = part(second);
    let pa = A.pct ? parseFloat(A.pct) / 100 : null;
    let pb = B.pct ? parseFloat(B.pct) / 100 : null;
    if (pa === null && pb === null) pa = pb = 0.5;
    else if (pa === null) pa = 1 - pb;
    else if (pb === null) pb = 1 - pa;
    // CSS mixes with premultiplied alpha.
    const a = A.color.a * pa + B.color.a * pb;
    const ch = (c) => (a ? (A.color[c] * A.color.a * pa + B.color[c] * B.color.a * pb) / a : 0);
    return { r: ch("r"), g: ch("g"), b: ch("b"), a };
  }
  throw new Error(`Can't read the colour "${text}"`);
}

// Every colour stop of the glow gradient.
function glowColors(overrides) {
  const gradient = inner(tokens["--glass-glow"], "linear-gradient");
  if (gradient === null) throw new Error("--glass-glow must be a linear-gradient()");
  return split(gradient, ",")
    .slice(1)
    .map((stop) => parseColor(split(stop, " ")[0], overrides));
}

// --- Colour maths --------------------------------------------------------

function over(top, bottom) {
  const ch = (c) => top.a * top[c] + (1 - top.a) * bottom[c];
  return { r: ch("r"), g: ch("g"), b: ch("b"), a: 1 };
}

function lum({ r, g, b }) {
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(fg, bg) {
  const solid = fg.a < 1 ? over(fg, bg) : fg;
  const [l1, l2] = [lum(solid), lum(bg)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// The lowest contrast of a foreground (or of the better of a fill and its
// edge) over a list of possible backgrounds.
function worstOf(color, fg, grounds) {
  const colors = [fg].flat().map((c) => color(c));
  return grounds
    .map((bg) => ({ value: Math.max(...colors.map((c) => ratio(c, bg))), bg: hex(bg) }))
    .reduce((low, x) => (x.value < low.value ? x : low));
}

const hex = (c) =>
  `#${[c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;

// --- What sits on each surface -------------------------------------------

const TEXT = 4.5;
const GRAPHIC = 3;

// Foregrounds on the floating cards. [label, colour, rule, chip?]
// A colour can be a list: the fill, and the edge drawn round it.
const CHIPS = {
  verified: "var(--verified-wash)",
  unverified: "var(--unverified-wash)",
  disputed: "var(--disputed-wash)",
  place: "var(--blue-wash)",
  error: "var(--error-wash)",
  warning: "var(--warn-wash)",
};

const ROW_TEXT = [
  ["--text: .row-address", "var(--text)", TEXT],
  ["--note: .row-title", "var(--note)", TEXT],
  ["--muted: .row-meta", "var(--muted)", TEXT],
  ["--verified-word: .status-text-verified", "var(--verified-word)", TEXT],
  ["--unverified-word: .status-text-unverified", "var(--unverified-word)", TEXT],
  ["--disputed-word: .status-text-disputed", "var(--disputed-word)", TEXT],
  ["--verified-icon on chip: verified icon", "var(--verified-icon)", GRAPHIC, CHIPS.verified],
  ["--unverified-icon, -edge on chip: unverified icon", ["var(--unverified-icon)", "var(--unverified-edge)"], GRAPHIC, CHIPS.unverified],
  ["--disputed-icon on chip: disputed icon", "var(--disputed-icon)", GRAPHIC, CHIPS.disputed],
  ["--blue: focus ring", "var(--blue)", GRAPHIC],
];

const PLACE_ROW = [
  ["--blue-ink on chip: place icon", "var(--blue-ink)", GRAPHIC, CHIPS.place],
  ["--muted: .place-link .chevron", "var(--muted)", GRAPHIC],
];

const SURFACES = [
  {
    name: "Search block (desktop)",
    states: ["rest"],
    items: [
      ["--control-line: .search-field edge", "var(--control-line)", GRAPHIC],
      ["--blue: .search-field focus edge", "var(--blue)", GRAPHIC],
      ["--blue: focus ring", "var(--blue)", GRAPHIC],
    ],
  },
  {
    name: "Panel cards (desktop)",
    states: ["rest"],
    items: [
      ["--text: headings, .list-empty-title", "var(--text)", TEXT],
      ["--subtle: .card-head span, .list-empty", "var(--subtle)", TEXT],
      ["--note: .rights-card p", "var(--note)", TEXT],
      ["--soft: .area-stats li", "var(--soft)", TEXT],
      ["--link: .link-button", "var(--link)", TEXT],
      ["--verified-dot: .stat-dot verified", "var(--verified-dot)", GRAPHIC],
      ["--unverified-icon, -edge: .stat-dot unverified", ["var(--unverified-icon)", "var(--unverified-edge)"], GRAPHIC],
      ["--disputed-icon: .stat-dot disputed", "var(--disputed-icon)", GRAPHIC],
      ["--soft: .list-empty-icon", "var(--soft)", GRAPHIC],
      ["--blue: focus ring", "var(--blue)", GRAPHIC],
    ],
  },
  {
    name: "Panel card rows (desktop)",
    states: ["rest", "hover", "pressed"],
    items: [...ROW_TEXT, ...PLACE_ROW],
  },
  {
    name: "Alert card (desktop, phone)",
    states: ["rest"],
    items: [
      ["--text: h2, .detail-summary, .vote-question", "var(--text)", TEXT],
      ["--soft: .detail-description, .detail-note", "var(--soft)", TEXT],
      ["--note: .detail-status", "var(--note)", TEXT],
      ["--muted: .detail-meta, .detail-hint", "var(--muted)", TEXT],
      ["--soft: .badge-disputed text", "var(--soft)", TEXT],
      ["--disputed-edge: .badge-disputed dashed edge", "var(--disputed-edge)", GRAPHIC],
      ["--blue-ink: .text-button", "var(--blue-ink)", TEXT],
      ["--error-ink on chip: .form-error", "var(--error-ink)", TEXT, CHIPS.error],
      ["--blue: focus ring", "var(--blue)", GRAPHIC],
    ],
  },
  {
    name: "Alert card group rows (desktop, phone)",
    states: ["rest", "hover", "pressed"],
    items: ROW_TEXT,
  },
  {
    name: "Tab bar (upright phones)",
    states: ["rest"],
    items: [
      ["--soft: .rail-item, its icon and name", "var(--soft)", TEXT],
      ["--text on --tab-on: the current tab's name", "var(--text)", TEXT, "var(--tab-on)"],
      ["--tab-on-ink on --tab-on: the current tab's icon", "var(--tab-on-ink)", GRAPHIC, "var(--tab-on)"],
      ["--text: focus ring", "var(--text)", GRAPHIC],
      ["--text on --tab-on: focus ring", "var(--text)", GRAPHIC, "var(--tab-on)"],
    ],
  },
  {
    name: "Pick banner and place form",
    states: ["rest"],
    items: [
      ["--text: .pick-banner p, label", "var(--text)", TEXT],
      ["--muted: .place-form-tips p", "var(--muted)", TEXT],
      ["--control-line: .place-form-field input edge", "var(--control-line)", GRAPHIC],
      ["--blue: field focus edge", "var(--blue)", GRAPHIC],
      ["--blue: focus ring", "var(--blue)", GRAPHIC],
    ],
  },
  {
    name: "Account starter",
    states: ["rest"],
    items: [
      ["--text: .starter p", "var(--text)", TEXT],
      ["--error-ink on chip: .form-error", "var(--error-ink)", TEXT, CHIPS.error],
      ["--blue: focus ring", "var(--blue)", GRAPHIC],
    ],
  },
];

// Edges of fields on opaque surfaces (dialogs, pages, the phone sheet) and
// of the search field where it floats straight over the map.
const SOLID = [
  {
    name: "Dialogs and pages (--surface)",
    backdrops: { "--surface": "var(--surface)" },
    items: [
      ["--control-line: text box and choice card edge", "var(--control-line)", GRAPHIC],
      ["--blue: text box focus edge", "var(--blue)", GRAPHIC],
      ["--blue: checked choice edge", "var(--blue)", GRAPHIC],
      ["--blue: focus ring", "var(--blue)", GRAPHIC],
    ],
  },
  {
    name: "Search field (phone, tablet)",
    backdrops: {
      "white map": "white",
      "black map": "black",
      "--surface": "var(--surface)",
    },
    items: [
      ["--control-line: .search-field edge", "var(--control-line)", GRAPHIC],
      ["--blue: .search-field focus edge", "var(--blue)", GRAPHIC],
    ],
  },
];

// --- The lava lamp ---------------------------------------------------------

// The fill of the words in public/brand/icepik-logo.svg (id="ice") and in
// icepik-logo-dark-text.svg, which light mode shows (brand-logo.tsx).
const LOGO_WORDS = { dark: "#eff1f5", light: "#1e1e2e" };

// What sits on the glass over the lamp: the consent card, the account
// dialog (tablets, desktop) and the account card (phones).
const LAMP_GLASS_ITEMS = [
  ["--text: headings, labels, .policy strong", "var(--text)", TEXT],
  ["--text: title bar icons (Close)", "var(--text)", GRAPHIC],
  ["--note: .consent-intro, .consent-why", "var(--note)", TEXT],
  ["--muted: .form small", "var(--muted)", TEXT],
  ["--quiet: .modal p", "var(--quiet)", TEXT],
  ["--warn-ink on chip: .warning-list, .setup-risks li, .setup-warning", "var(--warn-ink)", TEXT, CHIPS.warning],
  ["--error-ink on chip: .form-error", "var(--error-ink)", TEXT, CHIPS.error],
  ["--control-line: text box edge", "var(--control-line)", GRAPHIC],
  ["--blue: focus ring", "var(--blue)", GRAPHIC],
  // Account recovery (account-recovery.tsx, the Log in form).
  ["--blue-ink: .text-button (Forgot password?)", "var(--blue-ink)", TEXT],
  ["--muted: .detail-hint (what Copy did)", "var(--muted)", TEXT],
  ["--text on --card: .recovery-key", "var(--text)", TEXT, "var(--card)"],
  ["the browser's grey: .check-row box edge (not ticked)", "#808080", GRAPHIC],
  ["--blue: .check-row box (ticked)", "var(--blue)", GRAPHIC],
];

// Per channel, the highest and the lowest value in a list of opaque colours.
function bounds(list) {
  const each = (pick) => {
    const ch = (c) => pick(...list.map((x) => x[c]));
    return { r: ch("r"), g: ch("g"), b: ch("b"), a: 1 };
  };
  return [each(Math.max), each(Math.min)];
}

function lampBackdrops(color) {
  const base = color("var(--lava-base)");
  const blobs = ["--lava-1", "--lava-2", "--lava-3", "--lava-4"].map((n) => color(`var(${n})`));
  const strength = parseFloat(color.raw("--lava-strength-phone"));
  if (!(strength >= 0 && strength <= 1)) throw new Error("--lava-strength-phone must be 0 to 1");
  const full = bounds([base, ...blobs]);
  const phone = bounds([base, ...blobs.map((b) => over({ ...b, a: b.a * strength }, base))]);

  // brightness() must be the last function: then nothing after it can
  // lighten the map again.
  const filters = split(color.raw("--lava-backdrop"), " ");
  const last = inner(filters.at(-1), "brightness");
  if (last === null) throw new Error("The filter behind the lamp must end with brightness()");
  const k = Math.min(1, last.endsWith("%") ? parseFloat(last) / 100 : parseFloat(last));
  const maps = [{ r: k, g: k, b: k, a: 1 }, NAMED.black];
  const fade = inner(color.raw("--lava-fade"), "linear-gradient");
  if (fade === null) throw new Error("--lava-fade must be a linear-gradient()");
  const stops = split(fade, ",")
    .slice(1)
    .map((stop) => color(split(stop, " ")[0]));
  const clearest = stops.reduce((m, c) => (c.a < m.a ? c : m));
  const fadeTop = maps.map((map) => over(clearest, map));
  return { full, phone, fadeTop };
}

function lampRows(color, mode) {
  const tint = color("var(--glass-tint-lamp)");
  const { full, phone, fadeTop } = lampBackdrops(color);
  const rows = [];
  const surfaces = [
    { name: "Consent card (lamp)", backdrops: { lamp: full } },
    {
      name: "Account dialog (tablet, desktop)",
      backdrops: { "lamp or fade top": bounds([...full, ...fadeTop]) },
    },
    { name: "Account card (phone)", backdrops: { "phone lamp": phone, "fade top": fadeTop } },
  ];
  for (const surface of surfaces) {
    for (const [state, under] of Object.entries(surface.backdrops)) {
      for (const [label, fg, rule, chip] of LAMP_GLASS_ITEMS) {
        const grounds = under.map((ground) => (chip ? over(color(chip), over(tint, ground)) : over(tint, ground)));
        rows.push({ surface: surface.name, state, label, rule, ...worstOf(color, fg, grounds) });
      }
    }
  }
  // The logo sits over the end of the fade (phones) or above the dialog.
  for (const [state, bg] of Object.entries({ "fade top": fadeTop, lamp: full })) {
    rows.push({
      surface: "Logo over the lamp",
      state,
      label: `${LOGO_WORDS[mode]}: the logo's words`,
      rule: GRAPHIC,
      ...worstOf(color, LOGO_WORDS[mode], bg),
    });
  }
  // The pause button: solid --surface, on the lamp.
  const surface = color("var(--surface)");
  for (const [label, fg, rule, bg] of [
    ["--text: pause and play icon", "var(--text)", GRAPHIC, [surface]],
    ["--surface, --lamp-button-edge: pause button and its edge", ["var(--surface)", "var(--lamp-button-edge)"], GRAPHIC, full],
    ["--text: pause button focus ring", "var(--text)", GRAPHIC, full],
  ]) {
    rows.push({ surface: "Pause button", state: "lamp", label, rule, ...worstOf(color, fg, bg) });
  }
  // The switches (Moving background, Alerts): rows on --card, and --surface
  // around them. On, the track is --blue: --blue-strong was too dark on --card.
  const card = color("var(--card)");
  const blue = color("var(--blue)");
  for (const [state, around] of [
    ["--card", card],
    ["--surface", surface],
  ]) {
    for (const [label, fg, bg] of [
      ["--control-line: switch edge (off)", "var(--control-line)", around],
      ["--blue: switch track (on)", "var(--blue)", around],
      ["--knob-off: switch knob (off)", "var(--knob-off)", card],
      ["--knob-on: switch knob (on)", "var(--knob-on)", blue],
      ["--blue: switch focus ring", "var(--blue)", around],
    ]) {
      rows.push({ surface: "Moving background switch", state, label, value: ratio(color(fg), bg), rule: GRAPHIC, bg: hex(bg) });
    }
  }
  return rows;
}

const LAMP_SURFACES = [
  "Consent card (lamp)",
  "Account dialog (tablet, desktop)",
  "Account card (phone)",
  "Logo over the lamp",
  "Pause button",
  "Moving background switch",
];

// --- Running the checks --------------------------------------------------

function check(overrides = {}, print = true, mode = "dark") {
  tokens = MODES[mode];
  const color = (text) => parseColor(text, overrides);
  color.raw = (name) => overrides[name] ?? tokens[name];
  const tint = color("var(--glass-tint)");
  const glows = glowColors(overrides);
  const layers = {
    rest: null,
    hover: color("var(--glass-hover)"),
    pressed: color("var(--glass-pressed)"),
  };
  const rows = [];

  for (const surface of SURFACES) {
    for (const state of surface.states) {
      for (const [label, fg, rule, chip] of surface.items) {
        for (const backdrop of ["white", "black"]) {
          const grounds = glows.map((glow) => {
            let bg = over(glow, over(tint, NAMED[backdrop]));
            if (layers[state]) bg = over(layers[state], bg);
            return chip ? over(color(chip), bg) : bg;
          });
          rows.push({ surface: surface.name, state: `${state}, ${backdrop}`, label, rule, ...worstOf(color, fg, grounds) });
        }
      }
    }
  }
  for (const surface of SOLID) {
    for (const [backdrop, value] of Object.entries(surface.backdrops)) {
      const bg = color(value);
      for (const [label, fg, rule] of surface.items) {
        rows.push({
          surface: surface.name,
          state: backdrop,
          label,
          value: ratio(color(fg), bg),
          rule,
          bg: hex(bg),
        });
      }
    }
  }

  rows.push(...lampRows(color, mode));

  const failures = rows.filter((r) => r.value < r.rule);
  if (print) {
    console.log(`\n=== ${mode} mode ===`);
    console.log(
      `Glass tint ${hex(over(tint, NAMED.white))} over white (${tokens["--glass-tint"]}), ` +
        `glow counted at every stop. The blur is not counted.\n`,
    );
    let last = "";
    for (const r of rows) {
      if (r.surface !== last) console.log(`\n${(last = r.surface)}`);
      const verdict = r.value >= r.rule ? "pass" : "FAIL";
      console.log(
        `  ${verdict}  ${r.value.toFixed(2).padStart(5)}:1  (needs ${r.rule}:1)  ${r.state.padEnd(15)} on ${r.bg}  ${r.label}`,
      );
    }
    const worst = (filter) => {
      const list = rows.filter(filter);
      const min = list.reduce((m, r) => (r.value / r.rule < m.value / m.rule ? r : m), list[0]);
      return `${min.value.toFixed(2)}:1 (${min.label}, ${min.surface}, ${min.state})`;
    };
    console.log("\nWorst cases");
    console.log(`  text on card glass:           ${worst((r) => r.rule === TEXT && !SOLID.some((s) => s.name === r.surface))}`);
    console.log(`  icons and rings on card glass: ${worst((r) => r.rule === GRAPHIC && !SOLID.some((s) => s.name === r.surface))}`);
    console.log(`  on hovered rows:              ${worst((r) => r.state.startsWith("hover"))}`);
    console.log(`  on pressed rows:              ${worst((r) => r.state.startsWith("pressed"))}`);
    console.log(`  --control-line edges:         ${worst((r) => r.label.startsWith("--control-line"))}`);
    console.log(`  focus ring:                   ${worst((r) => r.label.includes("focus"))}`);
    const lamp = (name) => (r) => r.surface === name;
    console.log("\nWorst cases over the lava lamp");
    for (const name of LAMP_SURFACES.slice(0, 3)) {
      console.log(`  ${name}, text: ${worst((r) => lamp(name)(r) && r.rule === TEXT)}`);
      console.log(`  ${name}, edges, icons, ring: ${worst((r) => lamp(name)(r) && r.rule === GRAPHIC)}`);
    }
    for (const name of LAMP_SURFACES.slice(3)) console.log(`  ${name}: ${worst(lamp(name))}`);
    console.log(`\n${rows.length - failures.length} of ${rows.length} pass.`);
  }
  return { rows, failures, margin: Math.min(...rows.map((r) => r.value - r.rule)) };
}

const results = Object.keys(MODES).map((mode) => ({ mode, ...check({}, true, mode) }));
const rows = results.flatMap((r) => r.rows.map((row) => ({ ...row, mode: r.mode })));
const failures = results.flatMap((r) => r.failures.map((row) => ({ ...row, mode: r.mode })));
console.log(`\n${rows.length - failures.length} of ${rows.length} pass, in dark and light mode.`);

if (process.argv.includes("--find-tint")) for (const mode of Object.keys(MODES)) {
  tokens = MODES[mode];
  const mix = tokens["--glass-tint"].match(/^color-mix\(in srgb, (var\(--[\w-]+\)) ([\d.]+)%, transparent\)$/);
  if (!mix) throw new Error("--find-tint expects --glass-tint: color-mix(in srgb, var(...) N%, transparent)");
  let lowest = null;
  for (let pct = 100; pct >= 50; pct--) {
    const overrides = { "--glass-tint": `color-mix(in srgb, ${mix[1]} ${pct}%, transparent)` };
    if (check(overrides, false, mode).margin >= 0.1) lowest = pct;
    else break;
  }
  console.log(`\n${mode} mode: lowest tint that passes everything with 0.1 to spare: ${lowest ?? "none"}%`);
}

if (process.argv.includes("--find-lamp")) for (const mode of Object.keys(MODES)) {
  tokens = MODES[mode];
  const mix = tokens["--glass-tint-lamp"].match(/^color-mix\(in srgb, (var\(--[\w-]+\)) ([\d.]+)%, transparent\)$/);
  if (!mix) throw new Error("--find-lamp expects --glass-tint-lamp: color-mix(in srgb, var(...) N%, transparent)");
  const margin = (overrides) =>
    Math.min(
      ...check(overrides, false, mode)
        .rows.filter((r) => LAMP_SURFACES.includes(r.surface))
        .map((r) => r.value - r.rule),
    );
  let lowest = null;
  for (let pct = 100; pct >= 0; pct--) {
    if (margin({ "--glass-tint-lamp": `color-mix(in srgb, ${mix[1]} ${pct}%, transparent)` }) >= 0.1) lowest = pct;
    else break;
  }
  let strongest = null;
  for (let s = 0; s <= 100; s += 5) {
    if (margin({ "--lava-strength-phone": String(s / 100) }) >= 0.1) strongest = s / 100;
    else break;
  }
  console.log(`\n${mode} mode: lowest --glass-tint-lamp that passes with 0.1 to spare: ${lowest ?? "none"}%`);
  console.log(`${mode} mode: highest --lava-strength-phone that passes with 0.1 to spare: ${strongest ?? "none"}`);
}

summary(
  ["checks", "passed", "failed"],
  [rows.length, rows.length - failures.length, failures.length],
  failures.map((r) => `${r.mode}, ${r.surface}: ${r.label}, ${r.state} on ${r.bg}`),
);
process.exit(failures.length ? 1 : 0);
