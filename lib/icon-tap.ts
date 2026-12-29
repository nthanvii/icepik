"use client";

import { useEffect } from "react";

const CONTROL = 'button, a, label, summary, [role="button"]';
// Longer than --icon-time (app/morph.css), so the icon is seen full, on a slow
// phone too.
const FULL = 480;

// A quick tap still fills the icon completely before it empties, without
// making the button wait: the control is marked while the fill runs. A touch
// that becomes a scroll isn't a tap: the mark goes at once.
export function useIconTaps() {
  useEffect(() => {
    const timers = new Map<Element, ReturnType<typeof setTimeout>>();
    const mark = (event: Event) => {
      // A click counts only from the keyboard; a pointer's press came first.
      if (event.type === "click" && (event as MouseEvent).detail > 0) return;
      const control = (event.target as Element | null)?.closest?.(CONTROL);
      if (!control?.querySelector(".icon") || control.matches(':disabled, [aria-disabled="true"]')) return;
      clearTimeout(timers.get(control));
      control.setAttribute("data-tapped", "");
      timers.set(
        control,
        setTimeout(() => {
          control.removeAttribute("data-tapped");
          timers.delete(control);
        }, FULL),
      );
    };
    const unmark = () => {
      for (const [control, timer] of timers) {
        clearTimeout(timer);
        control.removeAttribute("data-tapped");
      }
      timers.clear();
    };
    document.addEventListener("pointercancel", unmark, { capture: true, passive: true });
    document.addEventListener("pointerdown", mark, { capture: true, passive: true });
    document.addEventListener("click", mark, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointerdown", mark, { capture: true });
      document.removeEventListener("click", mark, { capture: true });
      document.removeEventListener("pointercancel", unmark, { capture: true });
      unmark();
    };
  }, []);
}
