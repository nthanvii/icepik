"use client";

import { useCallback, useRef, type PointerEvent } from "react";
import { useT } from "@/lib/i18n/react";
import { useNoticePlace } from "@/lib/use-notice-place";
import type { Notices } from "@/lib/use-notices";
import { CloseIcon } from "./icons";

// The message at the top of the screen, on top of everything (desktop: top
// right; tablets and phones: top center; over a phone's dialog: above its
// buttons). Screen readers hear a copy of it at
// the end of the page. `text` can also be a line that isn't a notice and has
// nothing to close. action: what the person can do about it.
export function NoticeBox({
  text,
  notices,
  action,
}: {
  text: string;
  notices: Notices;
  action?: { label: string; run: () => void };
}) {
  const { notice, dismiss, used, keep, setBox } = notices;
  const { t } = useT();
  const element = useRef<HTMLDivElement | null>(null);
  const setElement = useCallback(
    (box: HTMLDivElement | null) => {
      element.current = box;
      setBox(box);
    },
    [setBox],
  );
  useNoticePlace(element);
  // A finger or pen on the notice: a tap keeps it; a swipe sideways of more
  // than 4rem closes it (the close button does the same in one tap, WCAG
  // 2.5.1). The notice follows the finger and fades; let go short of that
  // and it goes back.
  const swipe = useRef<{ id: number; x: number; dx: number } | null>(null);
  function endSwipe(box: HTMLElement) {
    swipe.current = null;
    // Without the mark, the notice glides back (motion.css).
    box.removeAttribute("data-swiping");
    box.style.removeProperty("translate");
    box.style.removeProperty("opacity");
  }
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!notice || (event.target as Element).closest("button")) return;
    swipe.current = { id: event.pointerId, x: event.clientX, dx: 0 };
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const now = swipe.current;
    if (!now || now.id !== event.pointerId || event.pointerType === "mouse") return;
    now.dx = event.clientX - now.x;
    const box = event.currentTarget;
    box.setAttribute("data-swiping", "");
    box.style.translate = `${now.dx}px 0`;
    box.style.opacity = String(Math.max(0.25, 1 - Math.abs(now.dx) / 240));
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const now = swipe.current;
    if (!now || now.id !== event.pointerId) return;
    endSwipe(event.currentTarget);
    if (Math.abs(now.dx) > 64) dismiss();
    else if (Math.abs(now.dx) < 8) keep();
  }

  return (
    <div
      ref={setElement}
      className="notice"
      onPointerEnter={() => used("pointer", true)}
      onPointerLeave={() => used("pointer", false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(event) => endSwipe(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.repeat || !notice) return;
        // Only the notice closes, not the dialog or form under it.
        event.stopPropagation();
        dismiss();
      }}
      onFocus={(event) => {
        const from = event.relatedTarget;
        const outside = from instanceof HTMLElement && !event.currentTarget.contains(from);
        used("focus", true, outside ? from : undefined);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) used("focus", false);
      }}
    >
      <p>{text}</p>
      {action || notice ? (
        <div className="notice-buttons">
          {action ? (
            <button type="button" className="text-button notice-action" onClick={action.run}>
              {action.label}
            </button>
          ) : null}
          {notice ? (
            <button
              type="button"
              className="icon-button notice-close"
              aria-label={t("notice.close")}
              title={t("notice.close")}
              onClick={dismiss}
            >
              <CloseIcon />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
