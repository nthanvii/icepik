import { translate, type MessageKey } from "@/lib/i18n/core";
import { serverLanguage } from "@/lib/i18n/server";

// In the page from the start, out of sight: for when the app's code doesn't
// arrive, so that nothing of it can say so. The inline script shows it
// (lib/start-script.ts), in the language the page came in.
export async function StartFailed() {
  const language = await serverLanguage();
  const t = (key: MessageKey) => translate(language, key);
  return (
    <div className="start-failed">
      <div className="list-empty" role="alert">
        <p className="list-empty-title">{t("error.listLoadFailedTitle")}</p>
        <p>{t("error.listLoadFailed")}</p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- loads the page anew, without the app's code */}
        <a className="link-button" href="/">
          {t("map.list.retry")}
        </a>
      </div>
    </div>
  );
}
