import { pageLanguage } from "@/lib/i18n/server";
import { IcepikApp } from "./_components/icepik-app";

export default async function Home() {
  return <IcepikApp language={await pageLanguage()} />;
}
