// Keeps push alerts in step while ICEPik is open (MapApp, after consent):
//   - each open, and on coming back after an hour: refreshAlerts() registers
//     the worker again, checks permission and the subscription, and sends
//     the current squares (which renews the server's 30 days). The same at
//     once when notifications were blocked meanwhile: alerts turn off;
//   - each open with alerts off: releaseLeftover() ends what an ICEPik that was
//     closed while turning them on left behind;
//   - back online: sends a change the server hasn't confirmed;
//   - saved places added, moved, renamed or removed: sends the new squares;
//   - the last-opened option: the first position within 30 s of opening, of
//     coming back after an hour, or of turning the option on becomes the
//     last-opened spot. It never asks for location: it uses a position the map
//     already has. The spot is forgotten when location is blocked;
//   - a tapped notification: hands its sighting to the map once;
//   - alerts that went off by themselves: a notice says why;
//   - the language, or miles or kilometers, changed: the worker's texts
//     follow it.

import { useEffect, useEffectEvent, useRef } from "react";
import { useLocationAnswer, type CustomPlace, type SavedPlaces } from "@/lib/device-storage";
import { useActiveLanguage } from "@/lib/i18n/react";
import { useUnits } from "@/lib/units";
import {
  forgetLastSpot,
  msSinceRefresh,
  onSupportChange,
  recordLastSpot,
  refreshAlerts,
  releaseLeftover,
  retryPending,
  writeAlertTexts,
  syncPlaces,
  takePendingOpen,
  type TurnedOffReason,
} from "./client";
import { alertText, type AlertStringKey } from "./strings";

const HOUR_MS = 60 * 60 * 1000;
const FIX_WAIT_MS = 30 * 1000;
// The phone can find its position just before the page is told that it is back
// in view.
const JUST_BEFORE_MS = 5 * 1000;

export type OpenRequest = { id: string; lat: number; lng: number };

const STOPPED: Record<Exclude<TurnedOffReason, null>, AlertStringKey> = {
  expired: "stoppedExpired",
  "no-places": "stoppedNoPlaces",
  blocked: "stoppedBlocked",
};

export function useAlertsUpkeep({
  on,
  lastLocation,
  turnedOffReason,
  position,
  places,
  customPlaces,
  onNotice,
  onOpen,
}: {
  on: boolean;
  lastLocation: boolean;
  turnedOffReason: TurnedOffReason;
  position: { lat: number; lng: number } | null;
  places: SavedPlaces;
  customPlaces: CustomPlace[];
  onNotice: (message: string) => void;
  onOpen: (request: OpenRequest) => void;
}) {
  const notice = useEffectEvent((message: string) => onNotice(message));
  const open = useEffectEvent((request: OpenRequest) => onOpen(request));

  // The last-opened spot: once per open, per coming back after an hour, or per
  // turning the option on. spotUntil: until when a position counts, 0 once one
  // has been taken.
  const spotUntil = useRef(0);
  const foundAt = useRef(0);
  const takeSpot = useEffectEvent(() => {
    if (!on || !lastLocation || !position || Date.now() > spotUntil.current) return;
    spotUntil.current = 0;
    void recordLastSpot(position);
  });
  useEffect(() => {
    foundAt.current = Date.now();
    takeSpot();
  }, [position]);
  useEffect(() => {
    if (!on || !lastLocation) return;
    spotUntil.current = Date.now() + FIX_WAIT_MS;
    takeSpot();
  }, [on, lastLocation]);
  const cameBack = useEffectEvent(() => {
    spotUntil.current = Date.now() + FIX_WAIT_MS;
    // An older position is from before.
    if (Date.now() - foundAt.current < JUST_BEFORE_MS) takeSpot();
  });

  // Location is blocked: no spot is watched any longer. The answer is "denied"
  // too when the browser's question was only closed, so its setting decides.
  const location = useLocationAnswer();
  useEffect(() => {
    if (!on || !lastLocation || location !== "denied") return;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((permission) => (permission.state === "denied" ? forgetLastSpot() : null))
      .catch(() => undefined);
  }, [on, lastLocation, location]);

  // Each open, and on coming back after an hour or more, or with notifications
  // blocked.
  useEffect(() => {
    if (!on) return void releaseLeftover();
    if (msSinceRefresh() >= HOUR_MS) void refreshAlerts();
    let blocked = false;
    const look = () => {
      if (document.visibilityState !== "visible" || blocked) return;
      blocked = "Notification" in window && Notification.permission !== "granted";
      if (blocked) return void refreshAlerts();
      if (msSinceRefresh() < HOUR_MS) return;
      void refreshAlerts();
      cameBack();
    };
    const stopLooking = onSupportChange(look);
    const onOnline = () => void retryPending();
    window.addEventListener("online", onOnline);
    return () => {
      stopLooking();
      window.removeEventListener("online", onOnline);
    };
  }, [on]);

  // The language or the units changed (not on the first render: the refresh
  // covers it).
  const { lang } = useActiveLanguage();
  const { units } = useUnits();
  const wording = `${lang} ${units}`;
  const seenWording = useRef(wording);
  useEffect(() => {
    if (wording === seenWording.current) return;
    seenWording.current = wording;
    if (on) void writeAlertTexts();
  }, [on, wording]);

  // Saved places changed (not on the first render: the refresh covers it).
  // Both stay the same object until what is stored changes (device-storage.ts).
  const seen = useRef<{ places: SavedPlaces; customPlaces: CustomPlace[] } | null>(null);
  useEffect(() => {
    const previous = seen.current;
    seen.current = { places, customPlaces };
    if (!previous || (previous.places === places && previous.customPlaces === customPlaces)) return;
    if (on) void syncPlaces();
  }, [on, places, customPlaces]);

  // Alerts that went off by themselves say why.
  const shownReason = useRef(turnedOffReason);
  useEffect(() => {
    if (turnedOffReason === shownReason.current) return;
    shownReason.current = turnedOffReason;
    if (turnedOffReason) notice(alertText(STOPPED[turnedOffReason]));
  }, [turnedOffReason]);

  // A tapped notification: on load, and when the worker says so.
  useEffect(() => {
    if (!on || !("serviceWorker" in navigator)) return;
    // Read once and cleared, so it's handed on even if this effect was
    // cleaned up meanwhile (the map keeps the request in its state).
    const take = () =>
      void takePendingOpen().then((request) => {
        if (request) open(request);
      });
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: unknown } | null)?.type === "open-sighting") take();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    navigator.serviceWorker.startMessages();
    take();
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [on]);
}
