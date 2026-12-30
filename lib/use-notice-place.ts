import { useLayoutEffect, type RefObject } from "react";

// More of the window than this gone from view: the phone's keyboard is up.
const KEYBOARD_PX = 120;
// Room between the notice and what is under it, as in base.css (--gutter).
const GAP_PX = 12;

// Phones: over a dialog, which is a whole page there, a notice goes to the
// bottom, clear of the page's title and its way back. --notice-foot is how much
// of the bottom the dialog's own buttons take up: measured, because they can go
// onto a second line, and a line about what is missing can come above them.
// Not while the keyboard is up: the bottom is under it, and the text box being
// typed in just above. Then, and without a dialog, the notice keeps its place
// at the top. app/styles/accessibility.css has both places.
export function useNoticePlace(box: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const notice = box.current;
    const app = notice?.parentElement;
    if (!notice || !app) return;
    let actions: Element | null = null;
    const sizes = new ResizeObserver(() => place());
    function place() {
      const layer = app!.querySelector(".modal-layer:not([hidden])");
      const found = layer?.querySelector(".sticky-actions") ?? null;
      if (found !== actions) {
        if (actions) sizes.unobserve(actions);
        if (found) sizes.observe(found);
        actions = found;
      }
      const view = window.visualViewport;
      const keyboard = view !== null && window.innerHeight - view.height * view.scale > KEYBOARD_PX;
      notice!.toggleAttribute("data-foot", layer !== null && !keyboard);
      const page = layer?.querySelector(".modal");
      if (!page) return;
      // From the page's own edge: both still slide in when a dialog opens.
      const bottom = page.getBoundingClientRect().bottom;
      const buttons = found?.getBoundingClientRect();
      // Buttons right after a short text: there is room for the notice below.
      const below = buttons ? bottom - buttons.bottom >= notice!.offsetHeight + 2 * GAP_PX : true;
      notice!.style.setProperty("--notice-foot", `${buttons && !below ? bottom - buttons.top : 0}px`);
    }
    place();
    sizes.observe(notice);
    // A dialog opens, closes or steps aside, or shows its next page.
    const changes = new MutationObserver(place);
    changes.observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      sizes.disconnect();
      changes.disconnect();
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [box]);
}
