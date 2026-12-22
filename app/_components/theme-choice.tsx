"use client";

import { useId } from "react";
import { rememberThemeChoice, useThemeChoice } from "@/lib/device-storage";
import type { MessageKey } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import type { ThemeChoice as Choice } from "@/lib/theme";

const CHOICES: Choice[] = ["device", "light", "dark"];

export const THEME_LABEL: Record<Choice, MessageKey> = {
  device: "theme.device",
  light: "theme.light",
  dark: "theme.dark",
};

// Same as this device, light or dark: the setup's first step and Settings,
// General. The app and the map behind it change as soon as one is tapped.
export function ThemeChoice({ labelledBy, describedBy }: { labelledBy: string; describedBy?: string }) {
  const { t } = useT();
  const choice = useThemeChoice();
  const name = useId();
  const hint = useId();
  return (
    <div className="theme-choice" role="radiogroup" aria-labelledby={labelledBy} aria-describedby={describedBy}>
      {CHOICES.map((option) => (
        <label key={option} className="choice setup-choice theme-option" data-theme-option={option}>
          <input
            type="radio"
            name={name}
            value={option}
            checked={choice === option}
            onChange={() => rememberThemeChoice(option)}
            aria-describedby={option === "device" ? hint : undefined}
          />
          <span className="choice-label">{t(THEME_LABEL[option])}</span>
          {option === "device" ? (
            <span id={hint} className="choice-hint">
              {t("theme.deviceHint")}
            </span>
          ) : null}
        </label>
      ))}
    </div>
  );
}
