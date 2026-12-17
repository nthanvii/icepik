// Builds the fake language en-XA (messages/en-XA.json) from messages/en.json,
// for layout tests. It is used only by builds with NEXT_PUBLIC_I18N_DEV=1
// (lib/i18n/languages.ts); the file is generated, not kept in git.
//
//   node scripts/i18n/pseudo.mjs
//
// Each text is wrapped in [ and ], so a cut-off end shows; its letters become
// accented ones from the Outfit font's Latin subset only (á é í ó ú ñ ç ý and
// capitals), so the font reports no false problems; and it grows by
//   up to 10 characters +100%, 11 to 20 +80%, 21 to 30 +60%, 31 to 50 +40%,
//   over 50 +30%.
// Words themselves get longer, so labels that can't wrap feel it, and long
// texts get extra words, so wrapping is tested. Placeholders, tags, URLs and
// no-break spaces are never changed.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cli, next } from "../lib/cli.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const ACCENT = { a: "á", e: "é", i: "í", o: "ó", u: "ú", n: "ñ", c: "ç", y: "ý" };
const VOWELS = new Set("aeiouyAEIOUY");
const FILLER = ["lóréñ", "ípsúm", "dólór", "sít", "ámét", "çóñséç", "ádípíç", "éláñ", "míñúý", "fáçíl"];
// Kept whole: placeholders, tags, URLs.
const PROTECTED = /(\{\w+\}|<\/?\w+>|https?:\/\/[^\s]+)/g;

function growth(length) {
  if (length <= 10) return 1.0;
  if (length <= 20) return 0.8;
  if (length <= 30) return 0.6;
  if (length <= 50) return 0.4;
  return 0.3;
}

function accent(ch) {
  const lower = ch.toLowerCase();
  const mapped = ACCENT[lower];
  if (!mapped) return ch;
  return ch === lower ? mapped : mapped.toUpperCase();
}

// Lengthens one word by `extra` letters, repeating its vowels (or its last
// letter), then accents it.
function stretch(word, extra) {
  const letters = [...word];
  const spots = letters.map((ch, i) => (VOWELS.has(ch) ? i : -1)).filter((i) => i >= 0);
  if (spots.length === 0) spots.push(letters.length - 1);
  const repeat = new Array(letters.length).fill(0);
  for (let k = 0; k < extra; k++) repeat[spots[k % spots.length]]++;
  return letters.map((ch, i) => accent(ch) + accent(ch.toLowerCase()).repeat(repeat[i])).join("");
}

export function pseudo(text) {
  // The visible length: placeholders and tags left out.
  const visible = text.replace(PROTECTED, "").length;
  const extra = Math.max(1, Math.round(visible * growth(visible)));
  // Short texts grow only inside their words; long ones half inside, half
  // with added words.
  const inWords = visible <= 20 ? extra : Math.ceil(extra / 2);
  let inFiller = extra - inWords;

  const parts = text.split(PROTECTED);
  const words = [];
  parts.forEach((part, p) => {
    if (p % 2 === 1) return;
    for (const match of part.matchAll(/[A-Za-z]+/g)) words.push({ p, index: match.index, word: match[0] });
  });
  const letters = words.reduce((sum, w) => sum + w.word.length, 0) || 1;
  let left = inWords;
  const extras = words.map((w, i) => {
    const share = i === words.length - 1 ? left : Math.min(left, Math.round((inWords * w.word.length) / letters));
    left -= share;
    return share;
  });
  if (words.length === 0) inFiller += inWords;

  const out = parts.map((part, p) => {
    if (p % 2 === 1) return part;
    let result = "";
    let last = 0;
    words.forEach((w, i) => {
      if (w.p !== p) return;
      result += [...part.slice(last, w.index)].map(accent).join("");
      result += stretch(w.word, extras[i]);
      last = w.index + w.word.length;
    });
    return result + [...part.slice(last)].map(accent).join("");
  });

  let filler = "";
  for (let k = 0; inFiller > 0; k++) {
    const word = FILLER[k % FILLER.length].slice(0, Math.max(1, inFiller - 1));
    filler += " " + word;
    inFiller -= word.length + 1;
  }
  return `[${out.join("")}${filler}]`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  cli({
    name: "scripts/i18n/pseudo.mjs",
    about: "builds the fake language en-XA (messages/en-XA.json) from messages/en.json, longer on purpose, for layout tests.",
    example: "npm run i18n:pseudo",
  });
  const en = JSON.parse(fs.readFileSync(path.join(root, "messages/en.json"), "utf8"));
  const xa = Object.fromEntries(Object.entries(en).map(([key, text]) => [key, pseudo(text)]));
  fs.writeFileSync(path.join(root, "messages/en-XA.json"), JSON.stringify(xa, null, 2) + "\n");
  console.log(`messages/en-XA.json: ${Object.keys(xa).length} texts`);
  next(["node scripts/i18n/fit.mjs --lang en-XA   # after a build with NEXT_PUBLIC_I18N_DEV=1 (docs/translation.md, Setting up)"]);
}
