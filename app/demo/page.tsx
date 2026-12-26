import type { Metadata } from "next";
import { translate } from "@/lib/i18n/core";
import { pageLanguage, serverLanguage } from "@/lib/i18n/server";
import { photosAvailable } from "@/lib/photo-server";
import { IcepikApp } from "../_components/icepik-app";

// The demo: the same app on a separate database with looser rules for
// verifying sightings. Kept out of search results. The title is in the page
// itself, as in app/page.tsx.
export const metadata: Metadata = { title: null, robots: { index: false, follow: false } };

export default async function Demo() {
  // In the language picked from the request's Accept-Language
  // (lib/i18n/server.ts), as the description is in app/layout.tsx; the app
  // replaces it once it is open.
  const title = translate(await serverLanguage(), "page.titleDemo");
  return (
    <>
      <title>{title}</title>
      <IcepikApp demo photos={photosAvailable(true)} language={await pageLanguage()} />
    </>
  );
}
