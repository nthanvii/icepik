"use client";

import { useEffect, useState } from "react";
import { readAcceptedPolicyVersion, useAcceptedPolicyVersion } from "@/lib/device-storage";
import { useIconTaps } from "@/lib/icon-tap";
import { useLanguageSetup, useT } from "@/lib/i18n/react";
import { useThemeSetup } from "@/lib/theme";
import { ConsentScreen } from "./consent-screen";
import { DemoContext } from "./demo-context";
import { loadMapApp, useMapScreen } from "./map-code";
import { POLICY_VERSION } from "./policy-version";

// Someone who agreed before goes straight to the map: ask for its code as
// soon as this file runs, not once the page is ready.
if (typeof window !== "undefined" && readAcceptedPolicyVersion() === POLICY_VERSION) void loadMapApp();

// demo: the demo at /demo (see demo-context.tsx).
export function IcepikApp({ demo = false }: { demo?: boolean }) {
  const accepted = useAcceptedPolicyVersion();
  const agreed = accepted === POLICY_VERSION;
  const mapScreen = useMapScreen();
  useEffect(() => {
    if (agreed) void loadMapApp();
  }, [agreed]);
  // The language: chosen on the phone, its texts loaded while the splash
  // shows (at once for English).
  const languageReady = useLanguageSetup();
  // A quick tap still fills a button's icon completely (morph.css).
  useIconTaps();
  // Light or dark: set before the page showed; kept right from here on.
  useThemeSetup();

  // Unknown until the browser's storage can be read.
  let screen = <div className="splash" aria-busy="true" />;
  if (accepted !== undefined && languageReady) {
    if (!agreed) screen = <ConsentScreen updated={accepted !== null} />;
    else if (mapScreen === "failed") screen = <MapFailed />;
    else if (mapScreen) screen = mapScreen;
  }
  return <DemoContext value={demo}>{screen}</DemoContext>;
}

// The map's code couldn't be downloaded: a lost connection, or a newer version
// of the site that no longer has this page's files. Loading the page again
// helps with both, and loses nothing: the agreement is stored already.
function MapFailed() {
  const { t } = useT();
  const [retrying, setRetrying] = useState(false);
  return (
    <main className="splash map-failed">
      <div className="list-empty" role="alert">
        <p className="list-empty-title">{t("error.listLoadFailedTitle")}</p>
        <p>{t("error.listLoadFailed")}</p>
        <button
          type="button"
          className="link-button"
          aria-disabled={retrying || undefined}
          onClick={() => {
            setRetrying(true);
            window.location.reload();
          }}
        >
          {retrying ? t("map.list.retrying") : t("map.list.retry")}
        </button>
      </div>
    </main>
  );
}
