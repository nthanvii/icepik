import { pageLanguage } from "@/lib/i18n/server";
import { photosAvailable } from "@/lib/photo-server";
import { IcepikApp } from "./_components/icepik-app";

export default async function Home() {
  return <IcepikApp photos={photosAvailable(false)} language={await pageLanguage()} />;
}
