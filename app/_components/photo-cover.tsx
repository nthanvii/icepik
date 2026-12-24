"use client";

import { useEffect, useId, useRef, useState } from "react";
import { pressedSoonAfter } from "@/lib/double-press";
import { formatNumber } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";
import type { Cover, PreparedPhoto } from "@/lib/photos";
import { useBackStep } from "@/lib/use-back-layers";
import { PlusIcon, TrashIcon, UndoIcon } from "./icons";
import { PhotoNav, PhotoViewer } from "./photo-viewer";

// A chosen photo shown large in the report form, where faces, license
// plates and anything else can be covered before it's sent, as in a photo
// editor. A tap on the photo puts a black cover there. A tap on a cover
// picks it: drag it to move it, and drag one of its corners to change its
// width and height. Nothing needs dragging (WCAG 2.5.7): a corner can be
// tapped, then the spot where it should go. Undo takes back the last
// change. With a keyboard: "Add cover" puts one in the middle; on a cover,
// the arrow keys move it (Shift: further), Alt and the arrow keys change its
// width and height, + and − its size, and Delete removes it.
//
// The covers are kept as fractions of the photo. Whatever closes the photo
// (Done or Next photo, Close, Escape, a tap outside, Back) keeps them, and
// goes on to the next newly chosen photo, if any: photo-picker.tsx
// then makes the copy that is sent, with the covers painted into it
// (coverPhoto in lib/photos.ts). The uncovered copy is shown here, from a
// blob: address (shown) that photo-picker.tsx releases when the photo closes.

// A new cover is a square, this part of the photo's shorter side.
const START = 0.18;
// Smallest a cover is drawn on screen, in CSS px: its corner handles (44 px
// to touch, on phones) then don't overlap.
const SMALLEST_PX = 44;
const STEP = 1.25;

type Corner = "nw" | "ne" | "sw" | "se";
const CORNERS: Corner[] = ["nw", "ne", "sw", "se"];

type Props = {
  photo: PreparedPhoto;
  // The uncovered copy's blob: address, and the covers to start from.
  shown: string;
  start: Cover[];
  number: number;
  count: number;
  // Newly chosen photos are shown one after another, however each one is
  // closed: "Next photo" in place of "Done" says another is coming.
  hasNext: boolean;
  // Whether there is a photo before or after this one in the report
  // (Previous and Next).
  hasPrevious: boolean;
  hasAfter: boolean;
  // The photo closed (not removed): its covers, and where to go from here:
  // -1 the previous photo, 1 the next one, 0 on as it would have.
  onDone: (covers: Cover[], step: -1 | 0 | 1) => void;
  // The covers after each change, for a photo that goes away without closing.
  onCovers: (covers: Cover[]) => void;
  onRemove: () => void;
};

type Drag = {
  // What is dragged: the cover itself, or one of its corners.
  part: "cover" | Corner;
  index: number;
  pointer: number;
  x: number;
  y: number;
  start: Cover;
  moved: boolean;
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

// One side of a cover whose other edge stays at `fixed`, reaching to `to`
// (both fractions), at least `min` long and inside the photo.
// Near the photo's edge, a side kept at `min` moves inward instead of
// shrinking.
function span(fixed: number, to: number, min: number, low: boolean): [number, number] {
  const towardLow = to < fixed || (to === fixed && low);
  const size = Math.min(1, Math.max(min, Math.abs(to - fixed)));
  return [clamp(towardLow ? fixed - size : fixed, 0, 1 - size), size];
}

// The cover with one corner moved to (x, y); the opposite corner stays.
function withCorner(cover: Cover, corner: Corner, x: number, y: number, min: { w: number; h: number }): Cover {
  const west = corner[1] === "w";
  const north = corner[0] === "n";
  const [left, w] = span(west ? cover.x + cover.w : cover.x, clamp(x, 0, 1), min.w, west);
  const [top, h] = span(north ? cover.y + cover.h : cover.y, clamp(y, 0, 1), min.h, north);
  return { x: left, y: top, w, h };
}

const cornerAt = (cover: Cover, corner: Corner) => ({
  x: corner[1] === "w" ? cover.x : cover.x + cover.w,
  y: corner[0] === "n" ? cover.y : cover.y + cover.h,
});

export function PhotoCover({ photo, shown, start, number, count, hasNext, hasPrevious, hasAfter, onDone, onCovers, onRemove }: Props) {
  const { t, tp } = useT();
  const [covers, setCoversState] = useState<Cover[]>(start);
  // The covers as they are now; `covers` is what was last drawn. A busy phone
  // can hand over the end of a drag, Done and the photo's closing before it
  // draws again, so every change, and what is handed over, start from these.
  const coversRef = useRef(covers);
  function setCovers(next: Cover[]) {
    coversRef.current = next;
    setCoversState(next);
    onCovers(next);
  }
  const [history, setHistory] = useState<Cover[][]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  // A corner tapped (not dragged): the next tap on the photo puts it there.
  const [armed, setArmed] = useState<Corner | null>(null);
  const [said, setSaid] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const coverButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const focusAfter = useRef<number | "add" | null>(null);
  // Arrow presses on one cover, or one drag, are one change for Undo.
  const moving = useRef<number | null>(null);
  const drag = useRef<Drag | null>(null);
  const ending = useRef<"done" | "remove" | "previous" | "after">("done");
  const viewer = useRef<HTMLDialogElement>(null);
  const close = () => viewer.current?.close();
  // The next photo opens with the same buttons in the same place, so the
  // second press of a double press on "Next photo" would close it before it
  // was seen, and the second of a double tap on its tile would cover something.
  // Right after it opened, the buttons that close it, the photo itself and
  // "Add cover" ignore a press. Not Previous and Next: two quick presses there
  // go two photos on.
  const openedAt = useRef(-Infinity);
  useEffect(() => {
    openedAt.current = performance.now();
  }, []);
  const tooSoon = (event: React.MouseEvent) => pressedSoonAfter(openedAt.current, event);
  const id = useId();
  const keysId = `${id}-keys`;

  // Back closes the photo, keeping its covers, before it closes the form.
  useBackStep("report", true, close);

  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === "add") addButton.current?.focus();
    else if (typeof target === "number") coverButtons.current[target]?.focus();
  }, [covers]);

  // Another photo got ready: "Next photo" takes the place of Next, so focus on
  // Next goes there.
  const onward = useRef<HTMLButtonElement>(null);
  const nextFocused = useRef(false);
  useEffect(() => {
    if (hasNext && nextFocused.current) onward.current?.focus();
    nextFocused.current = false;
  }, [hasNext]);

  // The smallest width and height, as fractions of the photo as it is on
  // screen now.
  function smallest() {
    const box = stage.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return { w: 0.05, h: 0.05 };
    return { w: Math.min(1, SMALLEST_PX / box.width), h: Math.min(1, SMALLEST_PX / box.height) };
  }
  // A cover at least the smallest size, inside the photo.
  function fit(cover: Cover): Cover {
    const min = smallest();
    const w = clamp(cover.w, min.w, 1);
    const h = clamp(cover.h, min.h, 1);
    return { x: clamp(cover.x, 0, 1 - w), y: clamp(cover.y, 0, 1 - h), w, h };
  }
  // The point of the photo under a pointer, as fractions.
  function pointOf(event: { clientX: number; clientY: number }) {
    const box = stage.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return null;
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
  }

  function change(next: Cover[], pick: number | null, say: string, keepHistory = false) {
    const before = coversRef.current;
    if (!keepHistory) setHistory((past) => [...past, before]);
    setCovers(next);
    setSelected(pick);
    setArmed(null);
    setSaid(say);
  }
  const replace = (index: number, cover: Cover) => coversRef.current.map((other, i) => (i === index ? cover : other));

  // A new square centred at (x, y), fractions of the photo.
  function add(x: number, y: number, focus: boolean) {
    const shorter = Math.min(photo.width, photo.height);
    // At its real size first, or a small one would grow away from the point.
    const min = smallest();
    const w = Math.max(min.w, (START * shorter) / photo.width);
    const h = Math.max(min.h, (START * shorter) / photo.height);
    const now = coversRef.current;
    moving.current = null;
    if (focus) focusAfter.current = now.length;
    change(
      [...now, fit({ x: x - w / 2, y: y - h / 2, w, h })],
      now.length,
      t("report.coverAdded", { number: formatNumber(now.length + 1) }),
    );
  }

  // + and −: the same shape, bigger or smaller, round its middle.
  function resize(index: number, factor: number) {
    const cover = coversRef.current[index];
    const min = smallest();
    const scale = clamp(factor, Math.max(min.w / cover.w, min.h / cover.h), Math.min(1 / cover.w, 1 / cover.h));
    const w = cover.w * scale;
    const h = cover.h * scale;
    moving.current = null;
    change(
      replace(index, fit({ x: cover.x + cover.w / 2 - w / 2, y: cover.y + cover.h / 2 - h / 2, w, h })),
      index,
      t(factor > 1 ? "report.coverBiggerDone" : "report.coverSmallerDone", { number: formatNumber(index + 1) }),
    );
  }

  function remove(index: number) {
    const next = coversRef.current.filter((_, i) => i !== index);
    moving.current = null;
    focusAfter.current = "add";
    change(next, null, tp("report.coverCount", next.length, { count: formatNumber(next.length) }));
  }

  // The arrow keys: moved, or (with Alt) wider, narrower, taller or shorter
  // from its top left corner.
  function nudge(index: number, dx: number, dy: number, stretch: boolean) {
    const cover = coversRef.current[index];
    const next = stretch ? fit({ ...cover, w: cover.w + dx, h: cover.h + dy }) : fit({ ...cover, x: cover.x + dx, y: cover.y + dy });
    const same = moving.current === index;
    moving.current = index;
    change(replace(index, next), index, "", same);
  }

  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    // Undo is disabled once nothing is left to take back: focus goes on.
    if (history.length === 1) focusAfter.current = "add";
    setHistory(history.slice(0, -1));
    setCovers(previous);
    setSelected(null);
    setArmed(null);
    moving.current = null;
    setSaid(tp("report.coverCount", previous.length, { count: formatNumber(previous.length) }));
  }

  function pick(index: number) {
    if (index !== selected) setArmed(null);
    setSelected(index);
  }

  // The tapped corner of the picked cover goes to (x, y).
  function placeCorner(x: number, y: number) {
    if (!armed || selected === null) return;
    moving.current = null;
    change(replace(selected, withCorner(coversRef.current[selected], armed, x, y, smallest())), selected, "");
  }

  // A tap on the photo itself (not on a cover): the tapped corner goes
  // there, or else a new cover.
  function onStageClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLImageElement) || tooSoon(event)) return;
    const point = pointOf(event);
    if (!point) return;
    if (armed && selected !== null) return placeCorner(point.x, point.y);
    add(point.x, point.y, false);
  }

  // A tap on a cover picks it; on the picked cover, after a corner was
  // tapped, it puts that corner there (so a cover can be made smaller
  // without dragging). Enter and Space (no pointer: detail 0) only pick.
  function onCoverClick(event: React.MouseEvent<HTMLButtonElement>, index: number) {
    const point = event.detail ? pointOf(event) : null;
    if (point && armed && index === selected) return placeCorner(point.x, point.y);
    pick(index);
  }

  function onCoverKey(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.ctrlKey || event.metaKey) return;
    const step = event.shiftKey ? 0.1 : 0.02;
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const arrow = arrows[event.key];
    const keys: Record<string, () => void> = {
      "+": () => resize(index, STEP),
      "=": () => resize(index, STEP),
      "-": () => resize(index, 1 / STEP),
      "_": () => resize(index, 1 / STEP),
      Delete: () => remove(index),
      Backspace: () => remove(index),
    };
    const run = arrow ? () => nudge(index, arrow[0], arrow[1], event.altKey) : event.altKey ? undefined : keys[event.key];
    if (!run) return;
    event.preventDefault();
    run();
  }

  // Dragging a cover moves it, and dragging a corner moves that corner. A
  // press that doesn't move picks the cover, or readies the corner for a tap.
  function onPointerDown(event: React.PointerEvent<HTMLElement>, index: number, part: Drag["part"]) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { part, index, pointer: event.pointerId, x: event.clientX, y: event.clientY, start: coversRef.current[index], moved: false };
  }
  function onPointerMove(event: React.PointerEvent<HTMLElement>) {
    const now = drag.current;
    const box = stage.current?.getBoundingClientRect();
    if (!now || now.pointer !== event.pointerId || !box?.width || !box.height) return;
    const dx = event.clientX - now.x;
    const dy = event.clientY - now.y;
    if (!now.moved && Math.hypot(dx, dy) < 6) return;
    const before = coversRef.current;
    if (!now.moved) setHistory((past) => [...past, before]);
    now.moved = true;
    let next: Cover;
    if (now.part === "cover") {
      next = fit({ ...now.start, x: now.start.x + dx / box.width, y: now.start.y + dy / box.height });
    } else {
      const from = cornerAt(now.start, now.part);
      next = withCorner(now.start, now.part, from.x + dx / box.width, from.y + dy / box.height, smallest());
    }
    setCovers(replace(now.index, next));
    setSelected(now.index);
    setArmed(null);
    moving.current = null;
  }
  function onPointerEnd(event: React.PointerEvent<HTMLElement>) {
    const now = drag.current;
    if (now?.pointer !== event.pointerId) return;
    drag.current = null;
    if (!now.moved && now.part !== "cover" && event.type === "pointerup") {
      setArmed(armed === now.part ? null : now.part);
    }
  }

  const picked = selected !== null ? covers[selected] : null;
  const help = armed ? "report.coverCornerTap" : picked ? "report.coverHelpPicked" : "report.coverHelp";

  return (
    <PhotoViewer
      ref={viewer}
      className="photo-viewer-report"
      title={t("report.photoViewerTitle", { number: formatNumber(number), count: formatNumber(count) })}
      closeLabel={t("report.photoClose")}
      closeTitle={t("report.photoCloseTitle")}
      ignorePress={tooSoon}
      onClose={() => (ending.current === "remove" ? onRemove() : onDone(coversRef.current, ending.current === "previous" ? -1 : ending.current === "after" ? 1 : 0))}
    >
      {/* Brighter while a tapped corner waits for the next tap. */}
      <p className={armed ? "cover-help cover-help-now" : "cover-help"}>{t(help)}</p>
      <p className="visually-hidden">{t("report.coverScreenReader")}</p>
      {/* A dark mat round the photo, with room for the corners at its edge. */}
      <div className="cover-frame">
        <div
          ref={stage}
          className="cover-stage"
          style={{ "--tall": photo.height / photo.width } as React.CSSProperties}
          onClick={onStageClick}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a blob: address made on this device, which next/image can't load */}
          <img
            src={shown}
            width={photo.width}
            height={photo.height}
            alt={t("report.photoPreviewAlt", { number: formatNumber(number) })}
            draggable={false}
          />
          {covers.map((cover, index) => (
            <button
              key={index}
              ref={(element) => {
                coverButtons.current[index] = element;
              }}
              type="button"
              className="photo-cover"
              style={{
                left: `${cover.x * 100}%`,
                top: `${cover.y * 100}%`,
                width: `${cover.w * 100}%`,
                height: `${cover.h * 100}%`,
              }}
              aria-label={t("report.coverName", { number: formatNumber(index + 1) })}
              aria-pressed={selected === index}
              aria-describedby={keysId}
              onFocus={() => pick(index)}
              onClick={(event) => onCoverClick(event, index)}
              onKeyDown={(event) => onCoverKey(event, index)}
              onPointerDown={(event) => onPointerDown(event, index, "cover")}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerEnd}
              onPointerCancel={onPointerEnd}
            />
          ))}
          {/* The picked cover's corners: for a pointer only; the keyboard has
              Alt and the arrow keys. */}
          {picked && selected !== null
            ? CORNERS.map((corner) => {
                const at = cornerAt(picked, corner);
                return (
                  <span
                    key={corner}
                    className="cover-handle"
                    data-corner={corner}
                    data-armed={armed === corner || undefined}
                    style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
                    aria-hidden="true"
                    onPointerDown={(event) => onPointerDown(event, selected, corner)}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerEnd}
                    onPointerCancel={onPointerEnd}
                  />
                );
              })
            : null}
        </div>
      </div>
      <p id={keysId} className="visually-hidden">
        {t("report.coverKeys")}
      </p>
      {/* While newly chosen photos are still to come, "Next photo" below is
          the way on, so here is only the way back. */}
      {hasPrevious || (hasAfter && !hasNext) ? (
        <PhotoNav
          previousLabel={t("report.photoPrevious")}
          nextLabel={t("report.photoNext")}
          hasPrevious={hasPrevious}
          hasNext={hasAfter && !hasNext}
          onPrevious={() => {
            ending.current = "previous";
            close();
          }}
          onNext={() => {
            ending.current = "after";
            close();
          }}
          onNextFocus={(focused) => {
            nextFocused.current = focused;
          }}
        />
      ) : null}
      {/* Always the same three tools, so nothing moves: Remove cover is
          disabled until a cover is picked. */}
      <div className="cover-tools" role="group" aria-label={t("report.coverTools")}>
        <button
          ref={addButton}
          type="button"
          className="cover-tool"
          onClick={(event) => {
            if (!tooSoon(event)) add(0.5, 0.5, true);
          }}
        >
          <PlusIcon />
          <span>{t("report.coverAdd")}</span>
        </button>
        <button type="button" className="cover-tool" disabled={!history.length} onClick={undo}>
          <UndoIcon />
          <span>{t("report.coverUndo")}</span>
        </button>
        <button
          type="button"
          className="cover-tool"
          disabled={selected === null}
          onClick={() => {
            if (selected !== null) remove(selected);
          }}
        >
          <TrashIcon />
          <span>{t("report.coverRemove")}</span>
        </button>
      </div>
      <p className="visually-hidden" role="status">
        {said}
      </p>
      <div className="cover-actions">
        <button
          type="button"
          className="secondary-button cover-quiet"
          onClick={(event) => {
            if (tooSoon(event)) return;
            ending.current = "remove";
            close();
          }}
        >
          {t("report.removeThisPhoto")}
        </button>
        <button
          ref={onward}
          type="button"
          className="primary-button"
          onClick={(event) => {
            if (tooSoon(event)) return;
            // After a step back, the photo that follows this one, even if it
            // was already shown; any not shown yet still come after it.
            ending.current = hasNext && hasAfter ? "after" : "done";
            close();
          }}
        >
          {hasNext ? t("report.coverNext") : t("report.coverDone")}
        </button>
      </div>
    </PhotoViewer>
  );
}
