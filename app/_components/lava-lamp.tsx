"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/react";
import { PauseIcon, PlayIcon } from "./icons";

// How long the pause button stays at full strength before it fades.
const HIDE_AFTER_MS = 10_000;

// The moving blue background of the consent screen and of Log in and Save
// account (styles: "Lava lamp" in app/globals.css). Decoration only, so
// screen readers skip it. Paused, it is a still picture.
export function LavaLamp({ paused }: { paused: boolean }) {
  return (
    <div className="lava" aria-hidden="true" data-paused={paused || undefined}>
      <div className="lava__blob lava__blob--a" />
      <div className="lava__blob lava__blob--b" />
      <div className="lava__blob lava__blob--c" />
      <div className="lava__blob lava__blob--d" />
    </div>
  );
}

// Stops or restarts the lamp for now (WCAG 2.2.2). The "Moving background"
// switch in Settings stops it on this device; then this button isn't shown.
// After 10 seconds it fades to half strength on devices with a mouse; hovering
// its corner or tabbing to it brings it back to full (it never leaves the tab
// order, and phones keep it at full strength, since they can't hover: see
// "Pause button" in globals.css).
export function LavaToggle({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  const { t } = useT();
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIdle(true), HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <button
      type="button"
      className="icon-button lava-toggle"
      data-idle={idle || undefined}
      aria-label={paused ? t("lava.play") : t("lava.pause")}
      onClick={(event) => {
        // In Settings, a click that reaches the layer closes the dialog.
        event.stopPropagation();
        onToggle();
      }}
    >
      {paused ? <PlayIcon /> : <PauseIcon />}
    </button>
  );
}
