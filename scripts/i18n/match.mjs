// Finds the message key behind a text on screen: the text is matched against
// a language's messages (messages/<code>.json), with {placeholders} matching
// any words and <tags> left out. Used by scripts/i18n/fit.mjs and
// scripts/i18n/review-export.mjs.

const normalize = (text) => text.replace(/\s+/g, " ").trim();
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function matcher(texts) {
  const templates = Object.entries(texts).map(([key, text]) => {
    const plain = normalize(text.replace(/<\/?\w+>/g, ""));
    const literal = plain.replace(/\{\w+\}/g, "");
    return {
      key,
      exact: plain,
      regex: new RegExp(`^${plain.split(/\{\w+\}/).map(escapeRegExp).join(".+?")}$`, "s"),
      letters: (literal.match(/\p{L}/gu) ?? []).length,
      pieces: normalize(text)
        .split(/<\/?\w+>|\{\w+\}/)
        .map((p) => p.trim())
        .filter((p) => (p.match(/\p{L}/gu) ?? []).length >= 3),
    };
  });
  const cache = new Map();
  // texts: the element's own text, then its parents' (for a piece of rich text).
  return (candidates) => {
    const id = candidates.join("\u0000");
    if (cache.has(id)) return cache.get(id);
    let found = null;
    for (const text of candidates) {
      if (!text) continue;
      const exact = templates.filter((t) => t.exact === text);
      const loose = exact.length ? exact : templates.filter((t) => t.letters >= 2 && t.regex.test(text));
      if (loose.length) {
        found = loose.sort((a, b) => b.letters - a.letters)[0].key;
        break;
      }
    }
    // A piece of a rich text (the bold lead-in of a policy item).
    if (!found && candidates[0] && (candidates[0].match(/\p{L}/gu) ?? []).length >= 3) {
      const piece = templates.find((t) => t.pieces.includes(candidates[0]));
      found = piece?.key ?? null;
    }
    cache.set(id, found);
    return found;
  };
}

// Runs in the browser: the texts a screen shows, for matching. Each visible
// element with text of its own gives its text and its parents' (a piece of a
// rich text matches through them); each empty box gives its placeholder.
export function collectShownTexts() {
  const norm = (text) => text.replace(/\s+/g, " ").trim();
  const shown = (el) => {
    if (el.closest("[inert]")) return false;
    try {
      return el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    } catch {
      return el.getClientRects().length > 0;
    }
  };
  const out = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!node.textContent.trim() || !el || seen.has(el) || el.closest("svg, script, style, .recovery-key")) continue;
    seen.add(el);
    if (!shown(el)) continue;
    out.push([el, el.parentElement, el.parentElement?.parentElement].map((e) => (e ? norm(e.textContent).slice(0, 600) : "")));
  }
  for (const el of document.querySelectorAll("input[placeholder], textarea[placeholder]")) {
    if (el.placeholder.trim() && shown(el)) out.push([norm(el.placeholder)]);
  }
  return out;
}
