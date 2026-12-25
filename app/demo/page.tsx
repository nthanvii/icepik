import type { Metadata } from "next";
import { translate } from "@/lib/i18n/core";
import { pageLanguage, serverLanguage } from "@/lib/i18n/server";
import { photosAvailable } from "@/lib/photo-server";
import { IcepikApp } from "../_components/icepik-app";

// The demo: the same app on a separate database with looser rules for
// verifying sightings. Kept out of search results. The title is in the
// language picked from the request's Accept-Language (lib/i18n/server.ts), as
// the description is in app/layout.tsx; the app replaces it once it is open.
export async function generateMetadata(): Promise<Metadata> {
  const language = await serverLanguage();
  return {
    title: translate(language, "page.titleDemo"),
    robots: { index: false, follow: false },
  };
}

export default async function Demo() {
  return <IcepikApp demo photos={photosAvailable(true)} language={await pageLanguage()} />;
}
