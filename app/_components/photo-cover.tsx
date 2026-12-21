"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatNumber } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";
import type { Cover, PreparedPhoto } from "@/lib/photos";
import { useBackStep } from "@/lib/use-back-layers";
import { MinusIcon, PlusIcon } from "./icons";
import { PhotoViewer } from "./photo-viewer";

// A chosen photo shown large in the report form, where faces, license
// plates and anything else can be covered before it's sent. A tap on the
// photo puts a black square there; a tap on a square picks it, for Bigger,
// Smaller and Remove cover; Undo takes back the last change. Squares can be
// dragged, but nothing needs dragging. With a keyboard: "Add cover" puts one
// in the middle, the arrow keys move the picked one (Shift: further), + and
// − change its size and Delete removes it.
//
// The squares are kept as fractions of the photo. Whatever closes the photo
// (Done, Close, Escape, a tap outside, Back) keeps them: photo-picker.tsx
// then makes the copy that is sent, with the squares painted into it
// (coverPhoto in lib/photos.ts). The uncovered copy is shown here, from a
// blob: address (shown) that photo-picker.tsx releases when the photo closes.

// A new square's side, and the smallest and largest, as parts of the
// photo's shorter side. The smallest is still about 24 px on a phone.
const START = 0.18;
const SMALLEST = 0.08;
const STEP = 1.25;

type Props = {
  photo: PreparedPhoto;
  // The uncovered copy's blob: address, and the covers to start from.
  shown: string;
  start: Cover[];
  number: number;
  count: number;
  // Newly chosen photos are shown one after another: "Next photo" in
  // place of "Done".
  hasNext: boolean;
  // The photo closed: its covers, and whether "Next photo" was pressed.
  onDone: (covers: Cover[], next: boolean) => void;
  onRemove: () => void;
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function PhotoCover({ photo, shown, start, number, count, hasNext, onDone, onRemove }: Props) {
  const { t, tp } = useT();
  const [covers, setCovers] = useState<Cover[]>(start);
  const [history, setHistory] = useState<Cover[][]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [said, setSaid] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const coverButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const focusAfter = useRef<number | "add" | null>(null);
  // Arrow presses on one square, or one drag, are one change for Undo.
  const moving = useRef<number | null>(null);
  const drag = useRef<{ index: number; pointer: number; x: number; y: number; start: Cover; moved: boolean } | null>(
    null,
  );
  const ending = useRef<"done" | "next" | "remove">("done");
  const viewer = useRef<HTMLDialogElement>(null);
  const close = () => viewer.current?.close();
  const coversRef = useRef(covers);
  useEffect(() => {
    coversRef.current = covers;
  }, [covers]);
  const id = useId();
  const keysId = `${id}-keys`;
  const helpId = `${id}-help`;

  // Back closes the photo, keeping its covers, before it closes the form.
  useBackStep("report", true, close);

  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === "add") addButton.current?.focus();
    else if (typeof target === "number") coverButtons.current[target]?.focus();
  }, [covers]);

  // A square of the photo's pixels: its width and height as fractions.
  const shorter = Math.min(photo.width, photo.height);
  const sized = (side: number) => ({ w: (side * shorter) / photo.width, h: (side * shorter) / photo.height });
  const sideOf = (cover: Cover) => (cover.w * photo.width) / shorter;
  const placed = (cover: Cover): Cover => ({
    ...cover,
    x: clamp(cover.x, 0, 1 - cover.w),
    y: clamp(cover.y, 0, 1 - cover.h),
  });

  function change(next: Cover[], pick: number | null, say: string, keepHistory = false) {
    if (!keepHistory) setHistory((past) => [...past, covers]);
    setCovers(next);
    setSelected(pick);
    setSaid(say);
  }

  // A new square centred at (x, y), fractions of the photo.
  function add(x: number, y: number, focus: boolean) {
    const { w, h } = sized(START);
    const cover = placed({ x: x - w / 2, y: y - h / 2, w, h });
    moving.current = null;
    if (focus) focusAfter.current = covers.length;
    change([...covers, cover], covers.length, t("report.coverAdded", { number: formatNumber(covers.length + 1) }));
  }

  function resize(index: number, factor: number) {
    const cover = covers[index];
    const side = clamp(sideOf(cover) * factor, SMALLEST, 1);
    const { w, h } = sized(side);
    const next = placed({ x: cover.x + cover.w / 2 - w / 2, y: cover.y + cover.h / 2 - h / 2, w, h });
    moving.current = null;
    change(
      covers.map((other, i) => (i === index ? next : other)),
      index,
      t(factor > 1 ? "report.coverBiggerDone" : "report.coverSmallerDone", { number: formatNumber(index + 1) }),
    );
  }

  function remove(index: number) {
    const next = covers.filter((_, i) => i !== index);
    moving.current = null;
    focusAfter.current = "add";
    change(next, null, tp("report.coverCount", next.length, { count: formatNumber(next.length) }));
  }

  function move(index: number, dx: number, dy: number) {
    const cover = covers[index];
    const next = placed({ ...cover, x: cover.x + dx, y: cover.y + dy });
    const same = moving.current === index;
    moving.current = index;
    change(
      covers.map((other, i) => (i === index ? next : other)),
      index,
      "",
      same,
    );
  }

  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory(history.slice(0, -1));
    setCovers(previous);
    setSelected(null);
    moving.current = null;
    setSaid(tp("report.coverCount", previous.length, { count: formatNumber(previous.length) }));
  }

  // A tap on the photo itself (not on a square): a square there.
  function onStageClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLImageElement)) return;
    const box = event.target.getBoundingClientRect();
    if (!box.width || !box.height) return;
    add((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height, false);
  }

  function onCoverKey(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.shiftKey ? 0.1 : 0.02;
    const keys: Record<string, () => void> = {
      ArrowLeft: () => move(index, -step, 0),
      ArrowRight: () => move(index, step, 0),
      ArrowUp: () => move(index, 0, -step),
      ArrowDown: () => move(index, 0, step),
      "+": () => resize(index, STEP),
      "=": () => resize(index, STEP),
      "-": () => resize(index, 1 / STEP),
      "_": () => resize(index, 1 / STEP),
      Delete: () => remove(index),
      Backspace: () => remove(index),
    };
    const run = keys[event.key];
    if (!run || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    run();
  }

  // Dragging a square moves it; a press that doesn't move only picks it.
  function onPointerDown(event: React.PointerEvent<HTMLButtonElement>, index: number) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { index, pointer: event.pointerId, x: event.clientX, y: event.clientY, start: covers[index], moved: false };
  }
  function onPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const now = drag.current;
    const box = stage.current?.getBoundingClientRect();
    if (!now || now.pointer !== event.pointerId || !box?.width || !box.height) return;
    const dx = event.clientX - now.x;
    const dy = event.clientY - now.y;
    if (!now.moved && Math.hypot(dx, dy) < 6) return;
    const first = !now.moved;
    now.moved = true;
    const next = placed({ ...now.start, x: now.start.x + dx / box.width, y: now.start.y + dy / box.height });
    if (first) setHistory((past) => [...past, coversRef.current]);
    setCovers((current) => current.map((other, i) => (i === now.index ? next : other)));
    setSelected(now.index);
    moving.current = null;
  }
  function onPointerEnd(event: React.PointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  }

  return (
    <PhotoViewer
      ref={viewer}
      className="photo-viewer-report"
      title={t("report.photoViewerTitle", { number: formatNumber(number), count: formatNumber(count) })}
      closeLabel={t("report.photoClose")}
      closeTitle={t("report.photoCloseTitle")}
      onClose={() => (ending.current === "remove" ? onRemove() : onDone(coversRef.current, ending.current === "next"))}
    >
          <>
            <p id={helpId} className="cover-help">
              {t("report.coverHelp")}
            </p>
            <p className="visually-hidden">{t("report.coverScreenReader")}</p>
            <div ref={stage} className="cover-stage" onClick={onStageClick}>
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
                  onFocus={() => setSelected(index)}
                  onClick={() => setSelected(index)}
                  onKeyDown={(event) => onCoverKey(event, index)}
                  onPointerDown={(event) => onPointerDown(event, index)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerEnd}
                  onPointerCancel={onPointerEnd}
                />
              ))}
            </div>
            <p id={keysId} className="visually-hidden">
              {t("report.coverKeys")}
            </p>
            <div className="cover-tools" role="group" aria-label={t("report.coverTools")}>
              <button
                ref={addButton}
                type="button"
                className="secondary-button"
                onClick={() => add(0.5, 0.5, true)}
              >
                <PlusIcon />
                {t("report.coverAdd")}
              </button>
              <button type="button" className="secondary-button" disabled={!history.length} onClick={undo}>
                {t("report.coverUndo")}
              </button>
              {selected !== null ? (
                <>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => resize(selected, STEP)}
                  >
                    <PlusIcon />
                    {t("report.coverBigger")}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => resize(selected, 1 / STEP)}
                  >
                    <MinusIcon />
                    {t("report.coverSmaller")}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => remove(selected)}
                  >
                    {t("report.coverRemove")}
                  </button>
                </>
              ) : null}
            </div>
            <p className="visually-hidden" role="status">
              {said}
            </p>
            <div className="cover-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  ending.current = "remove";
                  close();
                }}
              >
                {t("report.removeThisPhoto")}
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  ending.current = hasNext ? "next" : "done";
                  close();
                }}
              >
                {hasNext ? t("report.coverNext") : t("report.coverDone")}
              </button>
            </div>
          </>
    </PhotoViewer>
  );
}
