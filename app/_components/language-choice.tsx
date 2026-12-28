"use client";

import { useId, useRef, useState } from "react";
import { enabledLanguages, languageInfo, type LangCode } from "@/lib/i18n/languages";
import { chooseLanguage, useLanguageChoice, useT } from "@/lib/i18n/react";

type Option = LangCode | "device";

// The device's own language, or one of ICEPik's: the setup's first step and
// Settings, General. Each language is named in itself, so people find theirs
// whatever language ICEPik is in. The app changes, with everything open in
// it, as soon as the language's texts are here.
export function LanguageChoice({ labelledBy }: { labelledBy: string }) {
  const { t } = useT();
  const { choice, device } = useLanguageChoice();
  // The one just tapped, while its texts are on their way.
  const [coming, setComing] = useState<Option | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const name = useId();

  const pick = async (option: Option) => {
    const turn = ++latest.current;
    setFailed(false);
    setComing(option);
    const here = await chooseLanguage(option === "device" ? null : option);
    // Another one was tapped meanwhile.
    if (turn !== latest.current) return;
    setComing(null);
    setFailed(!here);
  };

  return (
    <div>
      <div className="units-choice" role="radiogroup" aria-labelledby={labelledBy}>
        {(["device", ...enabledLanguages()] as Option[]).map((option) => (
          <label key={option} className="choice setup-choice units-option" data-language-option={option}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={(coming ?? choice ?? "device") === option}
              // Not onChange: the one already picked can be tapped again, when
              // its texts failed to load and ICEPik is in English. The arrow
              // keys and the label click it too.
              onClick={() => void pick(option)}
              onChange={() => {}}
            />
            {option === "device" ? (
              <span>
                <span className="choice-label">{t("language.device")}</span>{" "}
                <span className="choice-hint" lang={device}>
                  {languageInfo(device).name}
                </span>
              </span>
            ) : (
              <span className="choice-label" lang={option}>
                {languageInfo(option).name}
              </span>
            )}
          </label>
        ))}
      </div>
      {failed ? (
        <p className="form-error" role="alert">
          {t("error.languageLoadFailed")}
        </p>
      ) : null}
    </div>
  );
}
