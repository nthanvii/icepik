import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import { connection } from "next/server";
import { translate } from "@/lib/i18n/core";
import { serverLang, serverLanguage } from "@/lib/i18n/server";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import "./morph.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

// The title never includes a street name: it shows in tabs and history. The
// description is in the language picked from the request's Accept-Language
// (lib/i18n/server.ts); nothing about the choice is stored.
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
  // The app's --surface colour: tints the browser bar and the installed app's
  // title bar.
  themeColor: "#1a1e22",
  // The app is dark: the browser draws its own scrollbars, form controls and
  // first paint dark too. The map still follows the device's setting.
  colorScheme: "dark",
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

  return (
    <html lang={lang} className={outfit.variable}>
      <body>{children}</body>
    </html>
  );
}
