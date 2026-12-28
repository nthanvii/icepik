"use client";

import { createContext, use, useEffect, useEffectEvent, useRef, useState } from "react";

// The phone's Back button or gesture, the installed app's Back and the
// browser's Back close what's on top (a dialog, the report form, a card),
// one layer at a time, like Escape, and only leave ICEPik once nothing is
// open. Each open layer gets one history entry at the same address.
//
// An entry holds only a depth number: never an id, a place or anything
// typed, because browsers keep history state on disk. It keeps the rest of
// history.state, because Next.js reloads the page when Back lands on an
// entry without its own marker (app-router.js, onPopState).
const KEY = "icepikDepth";

function depthOf(state: unknown) {
  const depth = (state as Record<string, unknown> | null)?.[KEY];
  return typeof depth === "number" ? depth : 0;
}

export function useBackLayers(depth: number, onBack: () => void) {
  // Our entries above the page's own.
  const pushed = useRef(0);
  // Our own history.go() is on its way: its popstate isn't a Back press.
  const leaving = useRef(false);
  const [, setTick] = useState(0);
  const back = useEffectEvent(onBack);

  useEffect(() => {
    // Reloaded on one of our entries: they're still there.
    pushed.current = depthOf(window.history.state);
    function onPop(event: PopStateEvent) {
      const was = pushed.current;
      pushed.current = depthOf(event.state);
      if (leaving.current) leaving.current = false;
      else if (pushed.current < was) back();
      // Sync again: a layer that asked first and was kept gets its entry back.
      setTick((tick) => tick + 1);
    }
    // Browsers skip entries added before the first tap or key press: add
    // them once there's been one (the setup opens by itself on a first visit).
    function onFirstInput() {
      if (navigator.userActivation?.hasBeenActive === false) return;
      window.removeEventListener("pointerup", onFirstInput, true);
      window.removeEventListener("keyup", onFirstInput, true);
      setTick((tick) => tick + 1);
    }
    window.addEventListener("popstate", onPop);
    window.addEventListener("pointerup", onFirstInput, true);
    window.addEventListener("keyup", onFirstInput, true);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pointerup", onFirstInput, true);
      window.removeEventListener("keyup", onFirstInput, true);
    };
  }, []);

  useEffect(() => {
    if (leaving.current) return;
    if (depth > pushed.current) {
      if (navigator.userActivation?.hasBeenActive === false) return;
      for (let d = pushed.current + 1; d <= depth; d++) {
        window.history.pushState({ ...window.history.state, [KEY]: d }, "");
      }
      pushed.current = depth;
    } else if (depth < pushed.current) {
      // Closed some other way (its button, Escape, a tap outside): take its
      // entries away, so Back doesn't land on them.
      leaving.current = true;
      window.history.go(depth - pushed.current);
    }
  });
}

// Inside Settings, Know Your Rights and the setup, Back first goes one view
// back (as their on-screen Back does), then closes the dialog; in the report
// form and on a card it first closes a photo shown large (photo-viewer.tsx).
// Each view that has somewhere to go back to registers a step; the newest step
// of the dialog on screen, or of the card, runs first.
export type BackLayer = "settings" | "rights" | "setup" | "report" | "card";
export type BackStep = { seq: number; layer: BackLayer; run: () => void };
export const BackSteps = createContext<(step: BackStep) => () => void>(() => () => {});

let seq = 0;
export function useBackStep(layer: BackLayer, active: boolean, goBack: () => void) {
  const register = use(BackSteps);
  const latest = useRef(goBack);
  useEffect(() => {
    latest.current = goBack;
  });
  useEffect(() => {
    if (!active) return;
    return register({ seq: ++seq, layer, run: () => latest.current() });
  }, [active, layer, register]);
}
