"use client";

import { Activity, useEffect, useLayoutEffect, useState } from "react";
import { useAcceptedPolicyVersion } from "@/lib/device-storage";
import { askAgainForSightings } from "@/lib/first-sightings";
import { useIconTaps } from "@/lib/icon-tap";
import { PageLanguageContext, useLanguageSetup, useT } from "@/lib/i18n/react";
import type { PageLanguage } from "@/lib/i18n/server";
import { useLater } from "@/lib/later";
import { POLICY_KEY } from "@/lib/start-script";
import { useThemeSetup } from "@/lib/theme";
import { ConsentScreen } from "./consent-screen";
import { DemoContext, PhotoServerContext, useDemo } from "./demo-context";
import { leaflet, LeafletContext, loadMap, mapCode } from "./map-code";
import { POLICY_VERSION } from "./policy-version";

// demo: the demo at /demo (see demo-context.tsx). language: what the server
// picked, with the terms' texts. photos: whether it can store photos.
export function IcepikApp({ demo = false, language, photos }: { demo?: boolean; language: PageLanguage; photos: boolean }) {
  const accepted = useAcceptedPolicyVersion();
  const agreed = accepted === POLICY_VERSION;
  // Someone who agreed before has them on their way already
  // (instrumentation-client.ts).
  const map = useLater(mapCode);
  const leafletCode = useLater(leaflet);
  const [mapFailed, setMapFailed] = useState(false);
  useEffect(() => {
    if (agreed) loadMap().catch(() => setMapFailed(true));
  }, [agreed]);
  // The language: the phone's choice, when it isn't what the server picked.
  const { language: pageLanguage, ready: languageReady } = useLanguageSetup(language);
  // "Clear this device" in another tab: an answer that is still on its way
  // here would put the account back (settings-dialog.tsx, clearDevice).
  useEffect(() => {
    const onStorage = ({ key, newValue }: StorageEvent) => {
      if (key === POLICY_KEY && newValue === null) window.stop();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  // A quick tap still fills a button's icon completely (morph.css).
  useIconTaps();
  // Light or dark: set before the page showed; kept right from here on.
  useThemeSetup();

  // Unknown until the browser's storage can be read. Until then, as on the
  // server, the terms are in the page; the inline script keeps them out of
  // sight where they aren't wanted (lib/start-script.ts).
  const decided = accepted !== undefined && languageReady;
  useStartMarks(decided);

  let screen;
  if (!decided) screen = <ConsentScreen />;
  else if (!agreed) screen = <ConsentScreen updated={accepted !== null} />;
  else {
    const ready = map !== null && leafletCode !== null;
    screen = (
      <>
        {!ready && (mapFailed ? <MapFailed /> : <div className="splash" aria-busy="true" />)}
        {/* While Leaflet is on its way, React prepares the map screen out of
            sight: its pins show sooner. None of its effects run before it is
            shown, so it never has to do without its map. */}
        {map && (ready || !mapFailed) && (
          <LeafletContext value={leafletCode}>
            <Activity mode={ready ? "visible" : "hidden"}>{map.screen}</Activity>
          </LeafletContext>
        )}
      </>
    );
  }
  return (
    <PageLanguageContext value={pageLanguage}>
      <DemoContext value={demo}>
        <PhotoServerContext value={photos}>{screen}</PhotoServerContext>
      </DemoContext>
    </PageLanguageContext>
  );
}

// Takes the inline script's marks away in the same frame as the right screen
// comes. Left there, they would hide the terms from someone who clears this
// device in Settings.
function useStartMarks(decided: boolean) {
  useLayoutEffect(() => {
    if (decided) document.documentElement.removeAttribute("data-start");
  }, [decided]);
}

// The map's code couldn't be downloaded: a lost connection, or a newer version
// of the site that no longer has this page's files. "Try again" asks for the
// code again. If that fails too, or stalls, although the site answers, the page
// is loaded again, for the newer version; without a connection that would end
// on the browser's own error page. It loses nothing: the agreement is stored
// already.
const RETRY_LIMIT_MS = 15000;

function MapFailed() {
  const { t } = useT();
  const demo = useDemo();
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    askAgainForSightings(demo);
    try {
      await Promise.race([
        loadMap(),
        new Promise((_, reject) => window.setTimeout(() => reject(new Error("stalled")), RETRY_LIMIT_MS)),
      ]);
      // The button goes once the map shows, so focus moves to the list's
      // heading, as after the list's own "Try again" (map-app.tsx), or to the
      // main content where the list is closed (phones).
      window.requestAnimationFrame(() => {
        for (const id of ["nearby-title", "main"]) {
          if (document.activeElement === document.body) document.getElementById(id)?.focus();
        }
      });
    } catch {
      if (await siteAnswers()) window.location.reload();
      else setRetrying(false);
    }
  };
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
            if (!retrying) void retry();
          }}
        >
          {retrying ? t("map.list.retrying") : t("map.list.retry")}
        </button>
      </div>
    </main>
  );
}

// Whether ICEPik's own site can be reached, asked without downloading anything
// (navigator.onLine only knows whether there is a network at all).
function siteAnswers() {
  return fetch("/icons/badge-96.png", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(5000) }).then(
    () => true,
    () => false,
  );
}
