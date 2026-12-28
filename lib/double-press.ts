import { useCallback, useEffect, useRef } from "react";

// A photo opens and closes at once, with its buttons over the form's. So the
// second press of a double press can land on a button the person never meant:
// "Done" of a photo that has just opened, or the form's Cancel under a photo
// that has just closed. Such a press is ignored. (Not told apart by the click
// count: on iPhones every tap counts as the first.)
const DOUBLE_PRESS_MS = 500;

// Whether a press came that soon after `since` (from performance.now()).
export function pressedSoonAfter(since: number, event: { timeStamp: number }) {
  const now = performance.now();
  // Counted from when it was pressed: a busy phone gets to it later. Only
  // for a few seconds, in case a browser counts an event's time differently.
  const pressed = now - since < 5000 ? event.timeStamp : now;
  return pressed - since < DOUBLE_PRESS_MS;
}

// For what lies under the report's photos: whether a press there is the rest
// of a double press on the photo. Also while the photo is still closing.
export function usePressUnderPhoto() {
  const open = useRef(false);
  const closedAt = useRef(-Infinity);
  const onPhotoOpen = useCallback((next: boolean) => {
    if (open.current && !next) closedAt.current = performance.now();
    open.current = next;
  }, []);
  const isStrayPress = useCallback((event: { timeStamp: number }) => open.current || pressedSoonAfter(closedAt.current, event), []);
  return { onPhotoOpen, isStrayPress };
}

// For the whole map screen: the second press of a double press, on whatever
// its first press has opened, does nothing, wherever it lands. Neither does the
// double click that the browser makes of the two, which would zoom the map.
// Enter and Space are never held back: browsers report them as clicks too, but
// with a count of 0.
export function useSecondPress() {
  const since = useRef(-Infinity);
  const lastPress = useRef(-Infinity);
  useEffect(() => {
    const stop = new AbortController();
    const onPress = (event: MouseEvent) => {
      if (event.detail && pressedSoonAfter(since.current, event)) {
        event.preventDefault();
        return event.stopImmediatePropagation();
      }
      const now = performance.now();
      lastPress.current = Math.abs(now - event.timeStamp) < 5000 ? event.timeStamp : now;
    };
    for (const type of ["click", "dblclick"] as const) {
      window.addEventListener(type, onPress, { capture: true, signal: stop.signal });
    }
    return () => stop.abort();
  }, []);
  // Something opens now.
  const opened = useCallback(() => void (since.current = performance.now()), []);
  // The press that is being handled will open something, once its code is here.
  // Counted from when it was made: a busy phone gets to it later.
  const willOpen = useCallback(() => void (since.current = lastPress.current), []);
  return { opened, willOpen };
}
