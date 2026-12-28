// Light or dark. The app and the map always show the same mode: the device's,
// even when it changes while ICEPik is open, until the person picks one in
// the setup or in Settings. The choice is kept only on this device
// (lib/device-storage.ts).
//
// The mode is data-theme on <html>, which picks one of the two token blocks
// at the top of app/base.css. An inline script sets it before the page
// first shows (lib/theme-script.ts); useThemeSetup(), called once by the app
// shell, keeps it right from there.
import { useEffect, useSyncExternalStore } from "react";
import { onDeviceStorage, readThemeChoice } from "./device-storage";
import { DARK_QUERY, THEME_COLOR, type Theme } from "./theme-script";

export type { Theme };
export type ThemeChoice = "device" | Theme;

// The mode showing now.
export function currentTheme(): Theme {
  const choice = readThemeChoice();
  if (choice) return choice;
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

// Calls listener when the mode changes: a choice made here or in another tab,
// or the device's setting while it is followed. Returns a function that stops.
export function onThemeChange(listener: (theme: Theme) => void) {
  let shown = currentTheme();
  const check = () => {
    const theme = currentTheme();
    if (theme === shown) return;
    shown = theme;
    listener(theme);
  };
  const device = window.matchMedia(DARK_QUERY);
  device.addEventListener("change", check);
  const stop = onDeviceStorage(check);
  return () => {
    device.removeEventListener("change", check);
    stop();
  };
}

// The mode, for components. "dark" while rendering on the server, which can't
// know it: nothing that the server draws may depend on this (BothLogos in
// brand-logo.tsx).
export function useTheme(): Theme {
  return useSyncExternalStore(onThemeChange, currentTheme, () => "dark");
}

function showTheme(theme: Theme) {
  const root = document.documentElement;
  // Everything changes at once: without this, what fades its colours (buttons,
  // the choices themselves) would lag behind the page in a muddy half-way tone.
  root.setAttribute("data-theme-switch", "");
  root.setAttribute("data-theme", theme);
  void document.body.offsetHeight;
  root.removeAttribute("data-theme-switch");
  // The inline script added this tag. It is gone when something changed the
  // page before React started (a translation tool): React then builds it anew.
  let bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!bar) {
    bar = document.createElement("meta");
    bar.name = "theme-color";
    document.head.append(bar);
  }
  bar.content = THEME_COLOR[theme];
}

// For the app shell (icepik-app.tsx), once.
export function useThemeSetup() {
  useEffect(() => {
    showTheme(currentTheme());
    return onThemeChange(showTheme);
  }, []);
}
