"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/react";
import { PauseIcon, PlayIcon } from "./icons";

// How long the pause button stays at full strength, once on screen, before it
// fades.
const HIDE_AFTER_MS = 10_000;

// The moving blue background of the consent screen and of Log in and Save
// account (styles: "Lava lamp" in app/base.css). Decoration only, so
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
// "Pause button" in base.css).
export function LavaToggle({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  const { t } = useT();
  const [idle, setIdle] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let timer = 0;
    // Settings and the setup have it in the page before it shows.
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      timer = window.setTimeout(() => setIdle(true), HIDE_AFTER_MS);
    });
    if (button.current) seen.observe(button.current);
    return () => {
      seen.disconnect();
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <button
      ref={button}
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
