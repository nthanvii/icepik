import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { translate } from "@/lib/i18n/core";
import { serverLang, serverLanguage } from "@/lib/i18n/server";
import { startScript } from "@/lib/start-script";
import { EarlyFont } from "./_components/early-font";
import { POLICY_VERSION } from "./_components/policy-version";
import "./base.css";
import "./morph.css";

// This title is for an address that doesn't exist: the pages have their own
// (page.tsx). None ever includes a street name: titles show in tabs and
// history. The description is in the language picked from the request's
// Accept-Language (lib/i18n/server.ts); nothing about the choice is stored.
export async function generateMetadata(): Promise<Metadata> {
  const language = await serverLanguage();
  return {
    title: "ICEPik",
    description: translate(language, "meta.description"),
    // Opens full-screen from an iPhone's home screen. "black-translucent" lets
    // the page reach under the status bar; globals.css already pads the safe
    // areas.
    appleWebApp: {
      capable: true,
      title: "ICEPik",
      statusBarStyle: "black-translucent",
    },
    // Next emits only the unprefixed mobile-web-app-capable for capable: true.
    // Safari's documented tag is the apple- one (and startup images need it),
    // so send both.
    other: { "apple-mobile-web-app-capable": "yes" },
    // Safari and some Android browsers turn numbers, times and addresses in a
    // page into call and map links. A sighting's counts, times and street names
    // are none of those: a stray tap mustn't start a phone call or open
    // another map app with the street.
    formatDetection: { telephone: false, address: false, email: false, date: false },
  };
}

// "cover" lets the page reach under a phone's notch and home indicator, and
// makes env(safe-area-inset-*) report their sizes: globals.css pads the tab
// bar and the edges with them.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Both modes: the browser draws its own scrollbars, form controls and first
  // paint in the page's (color-scheme in base.css). There is no themeColor
  // here: lib/theme-script.ts adds that tag, because it has to follow the choice
  // made in ICEPik, and Next.js would add this one again after the page has
  // loaded.
  colorScheme: "light dark",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Render every page per request, so Next.js can add proxy.ts's fresh
  // Content-Security-Policy nonce to its scripts.
  await connection();
  // From Accept-Language, among the enabled languages; the phone corrects it
  // when its own choice differs (lib/i18n/react.tsx).
  const lang = await serverLang();
  // proxy.ts's nonce, for the one inline script.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  // Someone with an account agreed before and waits for the pins, which need
  // no font: for them it only comes when the first text asks for it (base.css),
  // so it doesn't hold up the map's files.
  const cameBack = (await cookies()).getAll().some(({ name }) => /^sb-.*-auth-token/.test(name));

  return (
    // The script adds data-theme and data-start before React starts, and
    // browsers hide a script's nonce from the page: neither is a mistake to
    // warn about.
    <html lang={lang} suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: startScript(lang, POLICY_VERSION) }}
        />
      </head>
      <body>
        {!cameBack && <EarlyFont nonce={nonce} />}
        {children}
      </body>
    </html>
  );
}
