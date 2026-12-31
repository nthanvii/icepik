import type { Metadata } from "next";
import { after } from "next/server";
import { readMarker, renewLiftedDates } from "@/lib/block-marker";
import { pageLanguage } from "@/lib/i18n/server";
import { photosAvailable } from "@/lib/photo-server";
import { googleSetup } from "@/lib/translate";
import { IcepikApp } from "./_components/icepik-app";
import { StartFailed } from "./_components/start-failed";

// The title is in the page, not in its metadata. React writes the title once
// more while it takes over what the server sent, and the metadata's comes
// after everything else: on a slow phone it replaced the name of a dialog
// that was open by then (map-app.tsx).
export const metadata: Metadata = { title: null };

// Long enough for what the server does after an answer has gone out
// (reportMarker in lib/block-marker.ts).
export const maxDuration = 60;

export default async function Home() {
  after(renewLiftedDates);
  const marker = await readMarker();
  return (
    <>
      <title>ICEPik</title>
      <IcepikApp photos={photosAvailable()} translation={googleSetup() !== null} language={await pageLanguage()} blockedUntil={marker.until} staleMarker={marker.stale} />
      <StartFailed />
    </>
  );
}
