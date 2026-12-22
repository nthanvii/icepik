"use client";

import { useAcceptedPolicyVersion } from "@/lib/device-storage";
import { useIconTaps } from "@/lib/icon-tap";
import { useLanguageSetup } from "@/lib/i18n/react";
import { useThemeSetup } from "@/lib/theme";
import { ConsentScreen } from "./consent-screen";
import { DemoContext } from "./demo-context";
import { MapApp } from "./map-app";
import { POLICY_VERSION } from "./policy";

// demo: the demo at /demo (see demo-context.tsx).
export function IcepikApp({ demo = false }: { demo?: boolean }) {
  const accepted = useAcceptedPolicyVersion();
  // The language: chosen on the phone, its texts loaded while the splash
  // shows (at once for English).
  const languageReady = useLanguageSetup();
  // A quick tap still fills a button's icon completely (morph.css).
  useIconTaps();
  // Light or dark: set before the page showed; kept right from here on.
  useThemeSetup();

  // Unknown until the browser's storage can be read.
  let screen;
  if (accepted === undefined || !languageReady) screen = <div className="splash" aria-busy="true" />;
  else if (accepted !== POLICY_VERSION) screen = <ConsentScreen updated={accepted !== null} />;
  else screen = <MapApp />;
  return <DemoContext value={demo}>{screen}</DemoContext>;
}
