"use client";

import { useLanguageChoice } from "@/lib/i18n/react";
import { useThemeSetup } from "@/lib/theme";
import "./base.css";

// The words, in every language (next.config.ts): here none may have arrived.
const TEXTS: Record<string, { sentence: string; retry: string }> = JSON.parse(process.env.NEXT_PUBLIC_CRASH_TEXTS!);

// When what is around the app breaks: layout.tsx, or error.tsx itself. It
// stands for the whole page, so it brings its own language, colours and
// styles. (A server that can't answer at all sends Next.js's own page.)
export default function GlobalError() {
  const { choice, device } = useLanguageChoice();
  const lang = choice ?? device;
  const { sentence, retry } = TEXTS[lang] ?? TEXTS.en;
  useThemeSetup();
  return (
    <html lang={lang} suppressHydrationWarning>
      <body>
        <title>ICEPik</title>
        <main className="splash map-failed">
          <div className="list-empty" role="alert">
            <p>{sentence}</p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- loads the page anew */}
            <a className="link-button" href="/">
              {retry}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
