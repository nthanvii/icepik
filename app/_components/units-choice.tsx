"use client";

import { useId } from "react";
import { rememberUnitsChoice, useUnitsChoice } from "@/lib/device-storage";
import type { MessageKey } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import { languageUnits, type Units, type UnitsChoice as Choice } from "@/lib/units";

const CHOICES: Choice[] = ["language", "mi", "km"];

const UNITS_LABEL: Record<Units, MessageKey> = { mi: "units.miles", km: "units.kilometers" };

// The language's own units, miles or kilometers: Settings, General. Every
// distance changes as soon as one is tapped, in the alerts too.
export function UnitsChoice({ labelledBy }: { labelledBy: string }) {
  const { t, language } = useT();
  const choice = useUnitsChoice();
  const name = useId();
  return (
    <div className="units-choice" role="radiogroup" aria-labelledby={labelledBy}>
      {CHOICES.map((option) => (
        <label key={option} className="choice setup-choice units-option" data-units-option={option}>
          <input
            type="radio"
            name={name}
            value={option}
            checked={choice === option}
            onChange={() => rememberUnitsChoice(option)}
          />
          {option === "language" ? (
            <span>
              <span className="choice-label">{t("units.language")}</span>{" "}
              <span className="choice-hint">{t(UNITS_LABEL[languageUnits(language)])}</span>
            </span>
          ) : (
            <span className="choice-label">{t(UNITS_LABEL[option])}</span>
          )}
        </label>
      ))}
    </div>
  );
}
