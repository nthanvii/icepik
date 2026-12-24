import { useMemo, useSyncExternalStore } from "react";
import { ALERT_DISTANCES_MI, DEFAULT_ALERT_DISTANCE_MI, MAX_ALERT_PLACES } from "./push-cells";
import { THEME_KEY } from "./theme-script";

// Things ICEPik keeps only in this browser's localStorage. Never cookies:
// cookies travel to the server with every request.
const POLICY_KEY = "icepik.policy-version";
// Saved places are kept apart for the demo at /demo, so a demo shown on a
// shared screen never draws the person's real home, work or named places, and
// places added in the demo don't appear on the real map.
const PLACES_KEYS = { real: "icepik.places", demo: "icepik.demo.places" };
// Only the answer to "may ICEPik use your location?", never a position.
const LOCATION_KEY = "icepik.location";
// Places people add and name themselves. Names can say a lot ("Mom's
// house"), so like home and work they never leave this browser.
const CUSTOM_PLACES_KEYS = { real: "icepik.custom-places", demo: "icepik.demo.custom-places" };
// "on" or "off": the moving background (Settings, "Moving background").
const BACKGROUND_MOTION_KEY = "icepik.background-motion";
// "on": messages (the app's notices) stay until closed, with no time limit.
const KEEP_NOTICES_KEY = "icepik.keep-notices";
// "mi" or "km" (Settings, "Distances"). No key: as the language does.
const UNITS_KEY = "icepik.units";
// "closed": the Know Your Rights card in the desktop panel was closed for good.
const RIGHTS_CARD_KEY = "icepik.rights-card";
// Push alerts' settings (lib/alerts/client.ts). Real map only: /demo has no
// alerts. No place or position in it, only which places are watched (ids).
const ALERTS_KEY = "icepik.alerts";
// "done" once the setup (setup-screen.tsx) was finished or skipped, so it
// opens by itself only once. Kept apart for the demo, like saved places, so a
// presenter can show it without the real map's setup being affected.
const SETUP_KEYS = { real: "icepik.setup", demo: "icepik.demo.setup" };
// A saved account's emoji profile picture, chosen at the person's request
// (lib/avatar.ts): the emoji and a tag from a hash of the account, so it shows
// for that account only. Kept apart for the demo, like saved places.
const AVATAR_EMOJI_KEYS = { real: "icepik.avatar-emoji", demo: "icepik.demo.avatar-emoji" };
// The language chosen in ICEPik: a code from lib/i18n/languages.ts. No key:
// follow the phone's languages. Like everything here it never leaves this
// browser: a language can hint at where someone is from.
const LANGUAGE_KEY = "icepik.language";

export function onDemoPage() {
  if (typeof window === "undefined") return false;
  const path = window.location.pathname;
  return path === "/demo" || path.startsWith("/demo/");
}
const placesKey = () => PLACES_KEYS[onDemoPage() ? "demo" : "real"];
const customPlacesKey = () => CUSTOM_PLACES_KEYS[onDemoPage() ? "demo" : "real"];
const setupKey = () => SETUP_KEYS[onDemoPage() ? "demo" : "real"];
const avatarEmojiKey = () => AVATAR_EMOJI_KEYS[onDemoPage() ? "demo" : "real"];

export const PLACE_NAME_MAX = 40;
export const CUSTOM_PLACES_MAX = 25;

export type PlaceName = "home" | "work";
export type SavedPlace = { lat: number; lng: number };
export type SavedPlaces = Partial<Record<PlaceName, SavedPlace>>;
export type CustomPlace = SavedPlace & { id: string; name: string };

const listeners = new Set<() => void>();

// Calls listener after every change to what's kept here, also in another tab.
export function onDeviceStorage(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // Private windows and blocked storage throw. Treat it as empty.
    return null;
  }
}

// False when the value couldn't be stored: storage is blocked or full.
function write(key: string, value: string | null) {
  let stored = false;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    stored = window.localStorage.getItem(key) === value;
  } catch {
    // The value just won't be remembered.
  }
  listeners.forEach((listener) => listener());
  return stored;
}

// undefined while rendering on the server, where there's no localStorage.
function useStored(key: string) {
  return useSyncExternalStore(
    onDeviceStorage,
    () => read(key),
    () => undefined,
  );
}

export function readAcceptedPolicyVersion() {
  return read(POLICY_KEY);
}

export function useAcceptedPolicyVersion() {
  return useStored(POLICY_KEY);
}

export function readStoredLanguage() {
  return read(LANGUAGE_KEY);
}

export function useStoredLanguage() {
  return useStored(LANGUAGE_KEY);
}

// code null: follow the phone again. False when it couldn't be stored. The
// language picker calls this; the consent screen only when "I agree" is
// tapped.
export function rememberLanguage(code: string | null) {
  return write(LANGUAGE_KEY, code);
}

// False when the browser blocks site data. ICEPik can't work then, even from
// memory: the account's session cookies are blocked too.
export function acceptPolicy(version: string) {
  write(POLICY_KEY, version);
  return read(POLICY_KEY) === version;
}

export function useSavedPlaces(): SavedPlaces {
  const raw = useStored(placesKey());
  return useMemo(() => parsePlaces(raw), [raw]);
}

// False when it couldn't be saved: storage is blocked or full.
export function savePlace(name: PlaceName, place: SavedPlace | null) {
  const places = parsePlaces(read(placesKey()));
  if (place) places[name] = place;
  else delete places[name];
  return write(placesKey(), Object.keys(places).length ? JSON.stringify(places) : null);
}

// "declined": the person chose "Not now" in the setup, so the browser was
// never asked. The "Show where I am" button still asks.
export type LocationAnswer = "granted" | "denied" | "unavailable" | "declined";

// null until location has been asked for once on this device.
export function useLocationAnswer(): LocationAnswer | null | undefined {
  const raw = useStored(LOCATION_KEY);
  if (raw === undefined) return undefined;
  return raw === "granted" || raw === "denied" || raw === "unavailable" || raw === "declined" ? raw : null;
}

export function rememberLocationAnswer(answer: LocationAnswer) {
  if (read(LOCATION_KEY) !== answer) write(LOCATION_KEY, answer);
}

// On unless it was turned off on this device. Only read before the terms
// are accepted; written only from Settings.
export function useBackgroundMotion(): boolean {
  return useStored(BACKGROUND_MOTION_KEY) !== "off";
}

export function rememberBackgroundMotion(on: boolean) {
  return write(BACKGROUND_MOTION_KEY, on ? "on" : "off");
}

// null: the same as the device.
export function readThemeChoice(): "light" | "dark" | null {
  const raw = read(THEME_KEY);
  return raw === "light" || raw === "dark" ? raw : null;
}

export function useThemeChoice(): "device" | "light" | "dark" {
  const raw = useStored(THEME_KEY);
  return raw === "light" || raw === "dark" ? raw : "device";
}

// False when it couldn't be stored: storage is blocked or full.
export function rememberThemeChoice(choice: "device" | "light" | "dark") {
  return write(THEME_KEY, choice === "device" ? null : choice);
}

// Off unless turned on in Settings: notices then have no time limit.
export function useKeepNotices(): boolean {
  return useStored(KEEP_NOTICES_KEY) === "on";
}

export function rememberKeepNotices(on: boolean) {
  return write(KEEP_NOTICES_KEY, on ? "on" : null);
}

export type UnitsChoice = "language" | "mi" | "km";

function parseUnits(raw: string | null | undefined): UnitsChoice {
  return raw === "mi" || raw === "km" ? raw : "language";
}

export function readUnitsChoice(): UnitsChoice {
  return parseUnits(read(UNITS_KEY));
}

export function useUnitsChoice(): UnitsChoice {
  return parseUnits(useStored(UNITS_KEY));
}

// False when it couldn't be stored: storage is blocked or full.
export function rememberUnitsChoice(choice: UnitsChoice) {
  return write(UNITS_KEY, choice === "language" ? null : choice);
}

// Shown until it's closed on this device. Not shown before storage can be
// read, so a closed card never flashes up.
export function useRightsCard(): boolean {
  return useStored(RIGHTS_CARD_KEY) === null;
}

// False when it couldn't be stored: storage is blocked or full.
export function closeRightsCard() {
  return write(RIGHTS_CARD_KEY, "closed");
}

// undefined until storage can be read.
export function useSetupDone(): boolean | undefined {
  const raw = useStored(setupKey());
  return raw === undefined ? undefined : raw === "done";
}

// False when it couldn't be stored: storage is blocked or full. The setup
// then opens again on the next visit, which does no harm.
export function rememberSetupDone() {
  return write(setupKey(), "done");
}

export type AvatarEmoji = { for: string; emoji: string };

function parseAvatarEmoji(raw: string | null | undefined): AvatarEmoji | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<AvatarEmoji> | null;
    return typeof value?.for === "string" && typeof value?.emoji === "string"
      ? { for: value.for, emoji: value.emoji }
      : null;
  } catch {
    return null;
  }
}

export function useAvatarEmoji(): AvatarEmoji | null {
  const raw = useStored(avatarEmojiKey());
  return useMemo(() => parseAvatarEmoji(raw), [raw]);
}

export function readAvatarEmoji() {
  return parseAvatarEmoji(read(avatarEmojiKey()));
}

// null goes back to the pattern. False when it couldn't be stored.
export function saveAvatarEmoji(value: AvatarEmoji | null) {
  return write(avatarEmojiKey(), value ? JSON.stringify(value) : null);
}

export function useCustomPlaces(): CustomPlace[] {
  const raw = useStored(customPlacesKey());
  return useMemo(() => parseCustomPlaces(raw), [raw]);
}

export type AddPlaceResult = { status: "saved" | "limit" | "failed"; name: string };

// The name it was saved under comes back: a name already in use gets a
// number ("Clinic 2"), so places can be told apart.
export function addCustomPlace(name: string, place: SavedPlace): AddPlaceResult {
  const places = parseCustomPlaces(read(customPlacesKey()));
  let unique = cleanName(name);
  if (places.length >= CUSTOM_PLACES_MAX) return { status: "limit", name: unique };
  const taken = new Set(places.map((p) => p.name.toLowerCase()));
  for (let n = 2; unique && taken.has(unique.toLowerCase()); n++) {
    const suffix = ` ${n}`;
    unique = shorten(cleanName(name), PLACE_NAME_MAX - suffix.length) + suffix;
  }
  const added: CustomPlace = {
    id: newId(),
    name: unique,
    lat: Math.round(place.lat * 1e4) / 1e4,
    lng: Math.round(place.lng * 1e4) / 1e4,
  };
  const saved = write(customPlacesKey(), JSON.stringify([...places, added]));
  return { status: saved ? "saved" : "failed", name: unique };
}

// False when it couldn't be removed: storage is blocked.
export function removeCustomPlace(id: string) {
  const places = parseCustomPlaces(read(customPlacesKey())).filter((place) => place.id !== id);
  return write(customPlacesKey(), places.length ? JSON.stringify(places) : null);
}

// Cut by characters, not UTF-16 units, so an emoji is never split in half.
export function shorten(text: string, max: number) {
  return Array.from(text).slice(0, max).join("");
}

// A name left empty stays empty: no English is saved on the phone. A place
// without a name is called by its kind where it is shown (place.custom).
export function cleanName(name: string) {
  return shorten(name.replace(/\s+/g, " ").trim(), PLACE_NAME_MAX).trim();
}

function newId() {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export type AlertDistance = (typeof ALERT_DISTANCES_MI)[number];
// on: alerts are on for this browser. placeIds: the watched places ("home",
// "work" or a custom place's id). lastLocation: also watch where ICEPik was
// last opened. showDetails: name the place and distance in notifications.
// nearMeInApp: the in-app notice for new sightings near the live position.
export type AlertSettings = {
  on: boolean;
  distanceMiles: AlertDistance;
  placeIds: string[];
  lastLocation: boolean;
  showDetails: boolean;
  nearMeInApp: boolean;
};

export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  on: false,
  distanceMiles: DEFAULT_ALERT_DISTANCE_MI,
  placeIds: [],
  lastLocation: false,
  showDetails: false,
  nearMeInApp: true,
};

export function useStoredAlertSettings(): AlertSettings {
  const raw = useStored(ALERTS_KEY);
  return useMemo(() => parseAlertSettings(raw), [raw]);
}

export function readAlertSettings(): AlertSettings {
  return parseAlertSettings(read(ALERTS_KEY));
}

// False when it couldn't be saved: storage is blocked or full.
export function saveAlertSettings(settings: AlertSettings) {
  const clean = parseAlertSettings(JSON.stringify(settings));
  return write(ALERTS_KEY, JSON.stringify(clean));
}

// The real map's places, outside React (the alerts read them on /).
export function readSavedPlaces(): SavedPlaces {
  return parsePlaces(read(PLACES_KEYS.real));
}

export function readCustomPlaces(): CustomPlace[] {
  return parseCustomPlaces(read(CUSTOM_PLACES_KEYS.real));
}

function parseAlertSettings(raw: string | null | undefined): AlertSettings {
  if (!raw) return DEFAULT_ALERT_SETTINGS;
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof AlertSettings, unknown>>;
    const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
    const distance = ALERT_DISTANCES_MI.find((d) => d === value.distanceMiles) ?? DEFAULT_ALERT_DISTANCE_MI;
    const ids = Array.isArray(value.placeIds) ? value.placeIds.filter((id) => typeof id === "string") : [];
    return {
      on: bool(value.on, false),
      distanceMiles: distance,
      placeIds: [...new Set(ids as string[])].slice(0, MAX_ALERT_PLACES),
      lastLocation: bool(value.lastLocation, false),
      showDetails: bool(value.showDetails, false),
      nearMeInApp: bool(value.nearMeInApp, true),
    };
  } catch {
    return DEFAULT_ALERT_SETTINGS;
  }
}

// "Clear this device": forget everything ICEPik stored in this browser.
export function clearDeviceStorage() {
  // Both the real map's places and the demo's, wherever it's run from.
  for (const key of [...Object.values(PLACES_KEYS), ...Object.values(CUSTOM_PLACES_KEYS)]) write(key, null);
  for (const key of Object.values(SETUP_KEYS)) write(key, null);
  for (const key of Object.values(AVATAR_EMOJI_KEYS)) write(key, null);
  write(LOCATION_KEY, null);
  write(BACKGROUND_MOTION_KEY, null);
  write(KEEP_NOTICES_KEY, null);
  write(UNITS_KEY, null);
  write(RIGHTS_CARD_KEY, null);
  write(ALERTS_KEY, null);
  write(LANGUAGE_KEY, null);
  write(THEME_KEY, null);
  write(POLICY_KEY, null);
}

function parseCustomPlaces(raw: string | null | undefined): CustomPlace[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (place): place is CustomPlace =>
          typeof place?.id === "string" &&
          typeof place?.name === "string" &&
          typeof place?.lat === "number" &&
          typeof place?.lng === "number",
      )
      .map(({ id, name, lat, lng }) => ({ id, name: cleanName(name), lat, lng }));
  } catch {
    return [];
  }
}

function parsePlaces(raw: string | null | undefined): SavedPlaces {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const places: SavedPlaces = {};
    for (const name of ["home", "work"] as const) {
      const place = value[name] as Partial<SavedPlace> | undefined;
      if (typeof place?.lat === "number" && typeof place?.lng === "number") {
        places[name] = { lat: place.lat, lng: place.lng };
      }
    }
    return places;
  } catch {
    return {};
  }
}
