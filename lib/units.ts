// Miles or kilometers. ICEPik follows its own language (lib/i18n/languages.ts:
// Indonesian readers get kilometers) until the person picks one in Settings,
// General. The choice stays on this device (lib/device-storage.ts): it is
// never sent anywhere, and every distance is still worked out in meters.

import { useMemo } from "react";
import { readUnitsChoice, useUnitsChoice, type UnitsChoice } from "./device-storage";
import { activeLanguage, type ActiveLanguage } from "./i18n/core";
import { formatAlertDistance, formatDistance, formatSetDistance, METERS_PER_MILE, type Units } from "./i18n/format";
import { languageInfo } from "./i18n/languages";
import { useActiveLanguage } from "./i18n/react";
import { VOTE_RADIUS_M } from "./geo";

export type { Units, UnitsChoice };

export function languageUnits(language: ActiveLanguage = activeLanguage()): Units {
  return languageInfo(language.lang).units;
}

function unitsFor(choice: UnitsChoice, language: ActiveLanguage): Units {
  return choice === "language" ? languageUnits(language) : choice;
}

// The units now, for code outside components.
export function currentUnits(language: ActiveLanguage = activeLanguage()): Units {
  return unitsFor(readUnitsChoice(), language);
}

// The distance to a sighting that is too far away to vote on. Rounded up, so
// it never reads the same as the limit ("within 1 km … 1.0 km away").
function formatTooFar(meters: number, units: Units, language: ActiveLanguage) {
  const step = units === "mi" ? METERS_PER_MILE / 10 : 100;
  return formatDistance(Math.ceil(meters / step) * step, units, language);
}

// The distances a component shows; it re-renders when the choice or the
// language changes.
export function useUnits() {
  const choice = useUnitsChoice();
  const language = useActiveLanguage();
  return useMemo(() => {
    const units = unitsFor(choice, language);
    return {
      choice,
      units,
      // "400 ft", "0.4 mi", "120 m", "1.4 km": how far a sighting is.
      distance: (meters: number) => formatDistance(meters, units, language),
      tooFar: (meters: number) => formatTooFar(meters, units, language),
      // "0.4 mi", "300 m": as in the alerts, where places are rounded more.
      alertDistance: (meters: number) => formatAlertDistance(meters, units, language),
      // A distance ICEPik sets itself: "1 mile" or "1.6 km" in a sentence,
      // "1 mi" or "1.6 km" where there is little room.
      within: (meters: number) => formatSetDistance(meters, units, "words", language),
      short: (meters: number) => formatSetDistance(meters, units, "short", language),
      // How near someone must be to confirm or dispute: "0.6 miles", "1 km".
      // Worked out only when asked for: a phone's first number format takes
      // long, and the map's first pins don't need one.
      get voteLimit() {
        return formatSetDistance(VOTE_RADIUS_M, units, "words", language);
      },
    };
  }, [choice, language]);
}
