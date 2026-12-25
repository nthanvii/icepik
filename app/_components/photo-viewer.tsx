"use client";

import { useEffect, useId, useImperativeHandle, useRef } from "react";
import { useBackStep, type BackLayer } from "@/lib/use-back-layers";
import { ChevronIcon, CloseIcon } from "./icons";

// A photo shown large: the browser's own modal dialog over a dark backdrop,
// "Photo 1 of 2" and Close at the top. The card (sighting-photos.tsx) shows
// just the photo; the report form (photo-cover.tsx) adds its cover tools.
// It is on screen while mounted; whatever closes it (Close, Escape, a tap
// on the backdrop, Back, or the dialog's close() through ref) calls onClose,
// and the browser puts focus back where it was when the photo opened.

type Props = {
  // What it was opened from, which stays when Back closes the photo.
  layer: BackLayer;
  title: string;
  closeLabel: string;
  closeTitle: string;
  onClose: () => void;
  // A press on Close or outside that shouldn't close the photo.
  ignorePress?: (event: React.MouseEvent) => boolean;
  className?: string;
  children: React.ReactNode;
  ref?: React.Ref<HTMLDialogElement>;
};

// On the backdrop, which belongs to the dialog but lies outside its box.
function isOutside(event: React.MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}

export function PhotoViewer({ layer, title, closeLabel, closeTitle, onClose, ignorePress, className, children, ref }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useImperativeHandle(ref, () => dialog.current as HTMLDialogElement, []);
  const titleId = useId();
  const close = () => dialog.current?.close();
  useBackStep(layer, true, close);
  const closeByPress = (event: React.MouseEvent) => {
    if (!ignorePress?.(event)) close();
  };
  const pressedOutside = useRef(false);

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
      // A tap on the dark backdrop closes the photo. Not a tap on the dialog's
      // own edge, which is the dialog too, and not a press that began inside
      // and slid out (drawing a cover past the edge, or selecting text): the
      // browser reports that as a click on the dialog as well.
      onPointerDown={(event) => {
        pressedOutside.current = isOutside(event);
      }}
      onClick={(event) => {
        if (pressedOutside.current && isOutside(event)) closeByPress(event);
        pressedOutside.current = false;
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
          onClick={closeByPress}
        >
          <CloseIcon />
        </button>
      </div>
      {children}
    </dialog>
  );
}

// Previous and Next, under the photo, when there is more than one: each only
// while there is a photo that way. Previous keeps to the start of the row and
// Next to its end, so neither moves when the other goes. When the one just
// pressed goes, focus passes to the other, so it isn't lost.
export function PhotoNav({
  previousLabel,
  nextLabel,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  onNextFocus,
}: {
  previousLabel: string;
  nextLabel: string;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  // Whether Next has keyboard focus, for when it goes without being pressed.
  onNextFocus?: (focused: boolean) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current && !row.current?.contains(document.activeElement)) row.current?.querySelector("button")?.focus();
    pressed.current = false;
  });
  const go = (step: () => void) => () => {
    pressed.current = true;
    step();
  };
  // Each button also keeps room for the other's word, so both are always
  // equally wide, in every language and when only one of them shows.
  const words = (shown: string, other: string) => (
    <span className="photo-nav-words">
      <span>{shown}</span>
      <span aria-hidden="true">{other}</span>
    </span>
  );
  return (
    <div ref={row} className="photo-viewer-nav">
      {hasPrevious ? (
        <button type="button" className="photo-nav-button" onClick={go(onPrevious)}>
          <ChevronIcon direction="left" />
          {words(previousLabel, nextLabel)}
        </button>
      ) : null}
      {hasNext ? (
        <button type="button" className="photo-nav-button photo-nav-next" onClick={go(onNext)} onFocus={() => onNextFocus?.(true)} onBlur={() => onNextFocus?.(false)}>
          {words(nextLabel, previousLabel)}
          <ChevronIcon direction="right" />
        </button>
      ) : null}
    </div>
  );
}
