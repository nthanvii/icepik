"use client";

import { use, useLayoutEffect, useRef, useState } from "react";
import type { ActionResult } from "@/lib/action-result";
import { errorKey, type ErrorCode } from "@/lib/errors";
import type { LangCode } from "@/lib/i18n/languages";
import { useT } from "@/lib/i18n/react";
import { useTheme } from "@/lib/theme";
import { TranslationServerContext } from "./translation-server-context";

// Longer than the server waits for Google and for another reader's request.
const TIMEOUT_MS = 20_000;

async function askForTranslation(id: string, language: LangCode): Promise<ActionResult<string | null>> {
  try {
    // In the body, not the URL, so neither lands in request logs.
    const response = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, language }),
      // Leaves out the session cookie: the server needn't know who asks.
      credentials: "omit",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return await response.json();
    return { ok: false, code: response.status === 429 ? "rateLimited" : "translationFailed" };
  } catch (error) {
    if (!navigator.onLine) return { ok: false, code: "offline" };
    const late = error instanceof DOMException && error.name === "TimeoutError";
    return { ok: false, code: late ? "translationTimeout" : "translationFailed" };
  }
}

// A sighting's description with the "Translate with Google" button. The card
// gives it a key of the sighting, its text and the language, so a change of
// any of them starts fresh, even while a request is still under way.
export function SightingDescription({ id, original }: { id: string; original: string }) {
  const { t, lang } = useT();
  const [pending, setPending] = useState(false);
  // Kept while the card is open: looking at it again asks nobody.
  const [translation, setTranslation] = useState<string | null>(null);
  const [showing, setShowing] = useState<"original" | "translation">("original");
  const [notice, setNotice] = useState<ErrorCode | "same" | null>(null);
  const translated = showing === "translation";
  // Where the server can't translate, the button is grey from the start, and
  // the message under it says so.
  const missing = !use(TranslationServerContext) || notice === "translationNotConfigured";
  const said = missing ? "translationNotConfigured" : notice;
  // aria-disabled, not disabled, so keyboard focus stays on the button.
  const inactive = pending || missing || notice === "same";
  const text = useRef<HTMLParagraphElement>(null);
  const message = useRef<HTMLDivElement>(null);

  // On a phone the card's middle part scrolls. What a press changed comes
  // into view, above the fade at the bottom: a message, or the row under the
  // text, as far as the first line of either stays visible if it was.
  useLayoutEffect(() => {
    const body = message.current?.closest(".detail-body");
    if (!body || !message.current || !text.current || (translation === null && !notice)) return;
    const { top, bottom } = body.getBoundingClientRect();
    const fade = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const hidden = message.current.getBoundingClientRect().bottom + fade - bottom;
    const room = (notice ? message.current : text.current).getBoundingClientRect().top - top;
    // The browser scrolls by whole pixels, so a line at the edge can be just over it.
    body.scrollTop += Math.max(0, room < -1 ? hidden : Math.min(hidden, room));
  }, [translated, translation, notice]);

  async function toggle() {
    if (inactive) return;
    if (translation !== null) {
      setShowing(translated ? "original" : "translation");
      return;
    }
    setPending(true);
    setNotice(null);
    const result = await askForTranslation(id, lang);
    setPending(false);
    if (!result.ok) setNotice(result.code);
    else if (result.data === null) setNotice("same");
    else {
      setTranslation(result.data);
      setShowing("translation");
    }
  }

  return (
    <>
      <p ref={text} className="detail-description" lang={translated ? lang : undefined} aria-live="polite">
        {translated ? translation : original}
      </p>
      <div className="translate-row">
        <button
          type="button"
          className="text-button"
          aria-disabled={inactive || undefined}
          aria-describedby={said ? "translation-notice" : undefined}
          onClick={toggle}
        >
          {pending ? t("card.translating") : translated ? t("card.showOriginal") : t("card.translate")}
        </button>
        {translated ? <GoogleBadge /> : null}
      </div>
      <div ref={message} id="translation-notice" className="detail-hint" role="status">
        {said === "same" ? t("card.alreadyInLanguage") : said ? t(errorKey(said)) : null}
      </div>
    </>
  );
}

// The widths of Google's two badges (public/google-translate/README.md).
const REGULAR = 176;
const SHORT = 122;

// Google's rules: beside every translation, unaltered, linking to its site.
function GoogleBadge() {
  const { t } = useT();
  const color = useTheme() === "dark" ? "white" : "color";
  const link = useRef<HTMLAnchorElement>(null);
  // null until it is measured, before the first paint. The picture comes only
  // then: Safari would load the wrong one too. And the link is as wide as the
  // short one so far: a wide one could take a second line for a moment, and
  // the card would scroll for that line.
  const [short, setShort] = useState<boolean | null>(null);

  useLayoutEffect(() => {
    const row = link.current?.parentElement;
    const button = row?.querySelector("button");
    if (!row || !button) return;
    const fit = () => {
      const gap = parseFloat(getComputedStyle(row).columnGap);
      const beside = row.clientWidth - button.offsetWidth - gap;
      // If neither fits beside the button, the badge gets the next line.
      setShort((beside < SHORT ? row.clientWidth : beside) < REGULAR);
    };
    fit();
    // The button's width depends on the language and on the text size.
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    observer.observe(button);
    return () => observer.disconnect();
  }, []);

  // The PNGs, not the SVGs: those write "powered by" in the font Roboto,
  // which iPhones and most computers don't have. Their words are English in
  // every language.
  const file = `/google-translate/${color}-${short ? "short" : "regular"}`;
  return (
    <a ref={link} href="http://translate.google.com" target="_blank" rel="noreferrer" className="translate-badge" style={{ minWidth: SHORT }}>
      {short === null ? null : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`${file}.png`}
          srcSet={`${file}@2x.png 2x, ${file}@3x.png 3x`}
          width={short ? SHORT : REGULAR}
          height={16}
          lang="en"
          alt={t(short ? "card.googleShort" : "card.googleRegular")}
        />
      )}
      <span className="visually-hidden"> {t("rights.opensNewTab")}</span>
    </a>
  );
}
