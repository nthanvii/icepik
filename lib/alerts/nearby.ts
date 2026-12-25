import { useEffect, useRef } from "react";
import { useAlertSettings } from "@/lib/alerts/client";
import { alertCategory, METERS_PER_MILE } from "@/lib/alerts/strings";
import { distanceMeters } from "@/lib/geo";
import { formatAlertDistance } from "@/lib/i18n/format";
import type { Sighting } from "@/lib/sightings";
import { currentUnits } from "@/lib/units";
import { msg, type Notice } from "@/lib/use-notices";

// For a new pin from Realtime: within the alert distance of the live position
// it shows a notice once, while ICEPik is open. Nothing is sent anywhere. Not
// on /demo (`enabled`).
export function useNearbyNotice({
  enabled,
  position,
  posts,
  onNotice,
}: {
  enabled: boolean;
  position: { lat: number; lng: number } | null;
  // The person's own.
  posts: ReadonlySet<string>;
  onNotice: (says: Notice) => void;
}) {
  const { nearMeInApp, distanceMiles } = useAlertSettings();
  // As they are a moment after the pin has come.
  const latest = useRef({ position, nearMeInApp, distanceMiles, posts });
  useEffect(() => {
    latest.current = { position, nearMeInApp, distanceMiles, posts };
  });
  const seen = useRef(new Set<string>());
  return (sighting: Sighting) => {
    if (!enabled || seen.current.has(sighting.id)) return;
    seen.current.add(sighting.id);
    // A moment later, so a pin this person just posted counts as theirs (the
    // report form's onSent).
    window.setTimeout(() => {
      const { position, nearMeInApp, distanceMiles, posts } = latest.current;
      if (!nearMeInApp || !position || posts.has(sighting.id)) return;
      const meters = distanceMeters(position.lat, position.lng, sighting.lat, sighting.lng);
      if (meters > distanceMiles * METERS_PER_MILE) return;
      onNotice(
        msg("alerts.inAppNotice", { category: alertCategory(sighting.category), distance: formatAlertDistance(meters, currentUnits()) }),
      );
    }, 1500);
  };
}
