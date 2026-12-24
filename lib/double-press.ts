// A photo opens and closes at once, with its buttons over the form's. So the
// second press of a double press can land on a button the person never meant:
// "Done" of a photo that has just opened, or the form's Cancel under a photo
// that has just closed. Such a press is ignored.
const DOUBLE_PRESS_MS = 500;

// Whether a press came that soon after `since` (from performance.now()).
export function pressedSoonAfter(since: number, event: { timeStamp: number }) {
  const now = performance.now();
  // Counted from when it was pressed: a busy phone gets to it later. Only
  // for a few seconds, in case a browser counts an event's time differently.
  const pressed = now - since < 5000 ? event.timeStamp : now;
  return pressed - since < DOUBLE_PRESS_MS;
}
