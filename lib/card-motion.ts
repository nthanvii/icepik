import { readLayout } from "./layout";

// The alert card grows out of its pin when it opens, and goes back into it when
// it closes. Only where the card floats over the map (phones and desktop; on
// tablets it is a pane beside it), and only where motion is welcome: anywhere
// else it keeps the plain fade in globals.css.

type Spot = { x: number; y: number };
// Where the pin is in the window now, or null if it isn't on the visible map.
// Asked again for every frame, because the map often moves to make room.
type FindPin = () => Spot | null;

const SMALL = 0.04;
const OPEN_MS = 380;
const CLOSE_MS = 240;
export const CARD = ".map-shell > .detail-card";

function moves() {
  return readLayout() !== "tablet" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Where the card is without its animation: while it grows, its box on screen
// is smaller than the place it takes up.
export function cardBox(card: HTMLElement): DOMRect {
  const parent = card.offsetParent?.getBoundingClientRect();
  if (!parent) return card.getBoundingClientRect();
  return new DOMRect(parent.left + card.offsetLeft, parent.top + card.offsetTop, card.offsetWidth, card.offsetHeight);
}

// Keeps the point the card grows from on the pin until the animation ends.
function follow(card: HTMLElement, box: DOMRect, findPin: FindPin, first: Spot, animation: Animation) {
  let pin = first;
  const step = () => {
    if (animation.playState !== "running" && !animation.pending) return;
    pin = findPin() ?? pin;
    card.style.transformOrigin = `${pin.x - box.left}px ${pin.y - box.top}px`;
    requestAnimationFrame(step);
  };
  step();
}

export function growFromPin(card: HTMLElement, findPin: FindPin) {
  const pin = moves() ? findPin() : null;
  if (!pin) return;
  card.style.animation = "none";
  const animation = card.animate(
    [
      { scale: SMALL, opacity: 0 },
      { opacity: 1, offset: 0.3 },
      { scale: 1, opacity: 1 },
    ],
    { duration: OPEN_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
  );
  follow(card, cardBox(card), findPin, pin, animation);
  animation.finished.then(
    () => (card.style.transformOrigin = ""),
    () => {},
  );
}

// The card itself closes at once, so nothing waits for this: a copy that can't
// be used or read aloud goes back into the pin in its place.
export function shrinkToPin(card: HTMLElement, findPin: FindPin) {
  const pin = moves() ? findPin() : null;
  if (!pin) return;
  const box = cardBox(card);
  const copy = card.cloneNode(true) as HTMLElement;
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.removeAttribute("aria-labelledby");
  for (const named of copy.querySelectorAll("#detail-title, #group-title")) named.removeAttribute("id");
  Object.assign(copy.style, {
    position: "fixed",
    inset: "auto",
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    maxHeight: "none",
    margin: "0",
    animation: "none",
    pointerEvents: "none",
  });
  document.body.append(copy);
  for (const part of [".detail-body", ".group-list"]) {
    const [from, to] = [card.querySelector(part), copy.querySelector(part)];
    if (from && to) to.scrollTop = from.scrollTop;
  }
  copy.scrollTop = card.scrollTop;
  const animation = copy.animate(
    [
      { scale: 1, opacity: 1 },
      { opacity: 1, offset: 0.6 },
      { scale: SMALL, opacity: 0 },
    ],
    { duration: CLOSE_MS, easing: "cubic-bezier(0.5, 0, 0.8, 0.4)", fill: "forwards" },
  );
  follow(copy, box, findPin, pin, animation);
  const remove = () => copy.remove();
  animation.finished.then(remove, remove);
}
