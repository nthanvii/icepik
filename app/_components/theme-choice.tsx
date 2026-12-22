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

// A small map with the app's bar on it, light, dark or half and half. Only a
// picture: the words beside it say the same.
function MiniMap({ option }: { option: Choice }) {
  const half = useId();
  const scene = (mode: "light" | "dark", clip?: string) => (
    <g data-mini={mode} clipPath={clip}>
      <path d="M0 0h60v44H0Z" fill="var(--ground)" />
      <path d="M-2 15 62 6M14-2l9 48M43-2l-6 48M-2 32l64-7" fill="none" stroke="var(--road)" strokeWidth="2.5" />
      <rect x="7" y="29" width="46" height="10" rx="5" fill="var(--bar-fill)" stroke="var(--road)" />
      <circle cx="30" cy="18.5" r="3.5" fill="var(--my-dot)" stroke="#fff" strokeWidth="1.5" />
    </g>
  );
  return (
    <svg className="theme-mini" viewBox="0 0 60 44" aria-hidden="true">
      <clipPath id={half}>
        <path d="M36 0h24v44H24Z" />
      </clipPath>
      {scene(option === "dark" ? "dark" : "light")}
      {option === "device" ? scene("dark", `url(#${half})`) : null}
    </svg>
  );
}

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
          <MiniMap option={option} />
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
