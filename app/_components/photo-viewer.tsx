"use client";

import { useEffect, useId, useImperativeHandle, useRef } from "react";
import { ChevronIcon, CloseIcon } from "./icons";

// A photo shown large: the browser's own modal dialog over a dark backdrop,
// "Photo 1 of 2" and Close at the top. The card (sighting-photos.tsx) shows
// just the photo; the report form (photo-cover.tsx) adds its cover tools.
// It is on screen while mounted; whatever closes it (Close, Escape, a tap
// on the backdrop, or the dialog's close() through ref) calls onClose, and
// the browser puts focus back where it was when the photo opened.

type Props = {
  title: string;
  closeLabel: string;
  closeTitle: string;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
  ref?: React.Ref<HTMLDialogElement>;
};

export function PhotoViewer({ title, closeLabel, closeTitle, onClose, className, children, ref }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useImperativeHandle(ref, () => dialog.current as HTMLDialogElement, []);
  const titleId = useId();
  const close = () => dialog.current?.close();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={className ? `photo-viewer ${className}` : "photo-viewer"}
      aria-labelledby={titleId}
      onClose={onClose}
      // Escape closes only the photo, not the card or the form under it.
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onClick={(event) => {
        // A tap on the dark backdrop closes the photo. Not a tap on the
        // dialog's own edge, which is the dialog too.
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        const inside =
          event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
        if (!inside) close();
      }}
    >
      <div className="photo-viewer-head">
        {/* Polite: the card changes photos in place, and this says which. */}
        <h2 id={titleId} aria-live="polite">
          {title}
        </h2>
        <button
          type="button"
          className="icon-button"
          aria-label={closeLabel}
          title={closeTitle}
          aria-keyshortcuts="Escape"
          onClick={close}
        >
          <CloseIcon />
        </button>
      </div>
      {children}
    </dialog>
  );
}

// Previous and Next, under the photo, when there is more than one. At the
// first or last photo the button stays, greyed out and still focusable
// (aria-disabled), so focus isn't lost when the one just pressed has nowhere
// further to go.
export function PhotoNav({
  previousLabel,
  nextLabel,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
}: {
  previousLabel: string;
  nextLabel: string;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <div className="photo-viewer-nav">
      <button
        type="button"
        className="photo-nav-button"
        aria-disabled={!hasPrevious || undefined}
        onClick={() => hasPrevious && onPrevious()}
      >
        <ChevronIcon direction="left" />
        <span>{previousLabel}</span>
      </button>
      <button
        type="button"
        className="photo-nav-button"
        aria-disabled={!hasNext || undefined}
        onClick={() => hasNext && onNext()}
      >
        <span>{nextLabel}</span>
        <ChevronIcon direction="right" />
      </button>
    </div>
  );
}
