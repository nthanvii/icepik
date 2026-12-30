"use client";

import { useEffect } from "react";

const CONTROL = 'button, a, label, summary, [role="button"]';
const FIELD = "input, textarea, select";

// A double click marks the word under it. On something to press that looks
// like a mistake, also when the first click opened or closed something and the
// second one lands on the words that are there now. So a double click that
// starts on a control marks nothing. Not "user-select: none": people select
// words to have them read aloud or translated, and still can, by dragging, by
// holding a finger on them or with the keyboard.
export function useCleanDoubleClicks() {
  useEffect(() => {
    let onControl = false;
    const press = (event: MouseEvent) => {
      const target = event.target as Element | null;
      // detail: 1 for a first click, 2 for the second one of a double click.
      if (event.detail < 2) onControl = false;
      onControl ||= Boolean(target?.closest?.(CONTROL));
      if (event.detail > 1 && onControl && !target?.closest?.(FIELD)) event.preventDefault();
    };
    document.addEventListener("mousedown", press);
    return () => document.removeEventListener("mousedown", press);
  }, []);
}
