import type { Metadata } from "next";
import { after } from "next/server";
import { NO_DATE } from "@/lib/block-answer";
import { readMarker, renewLiftedDates } from "@/lib/block-marker";
import { featureOn } from "@/lib/features";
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

export default async function Home() {
  after(renewLiftedDates);
  const { until, stale } = await readMarker();
  // Equally long for everybody, like the answers of app/api/block.
  const forMarker = { blockedUntil: until ?? NO_DATE, staleMarker: stale && !featureOn("moderation") };
  return (
    <>
      <title>ICEPik</title>
      <IcepikApp photos={photosAvailable()} translation={googleSetup() !== null} language={await pageLanguage()} {...forMarker} />
      <StartFailed />
    </>
  );
}
