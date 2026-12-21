"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useId, useRef, useState } from "react";
import { usernameOf } from "@/lib/accounts";
import { featureOn } from "@/lib/features";
import { errorKey, type ErrorCode } from "@/lib/errors";
import { formatNumber } from "@/lib/i18n/format";
import { clockTime } from "@/lib/sightings";
import { useT } from "@/lib/i18n/react";
import { PHOTO_ACCEPT, PHOTO_LIMITS, coverPhoto, preparePhoto, type Cover, type PreparedPhoto, type PrepareResult } from "@/lib/photos";
import { CameraIcon, PlusIcon } from "./icons";
import { PhotoCover } from "./photo-cover";

// Who can add photos to a report, as far as this device can tell. The
// database decides (reserve_sighting_photo); this only picks what the form
// shows: the button, or one line saying when photos can be added.
export type PhotoAccess =
  | { kind: "unknown" }
  | { kind: "allowed" }
  | { kind: "anonymous" }
  | { kind: "wait"; until: number }
  | { kind: "unavailable" };

const HOUR = 60 * 60 * 1000;

// available: whether this server can store photos (photosAvailable), null
// until known. The hour counts from when the account was saved, as in the
// database: the later of its creation and its email_confirmed_at.
// Photos switched off (lib/features.ts): "unknown", so the form shows nothing.
export function photoAccessFor(user: User | null | undefined, available: boolean | null, now: number): PhotoAccess {
  if (!featureOn("photos") || available === null || !user) return { kind: "unknown" };
  if (!available) return { kind: "unavailable" };
  if (usernameOf(user) === null) return { kind: "anonymous" };
  const savedAt = Math.max(
    Date.parse(user.created_at),
    user.email_confirmed_at ? Date.parse(user.email_confirmed_at) : 0,
  );
  if (!Number.isFinite(savedAt)) return { kind: "unknown" };
  return now >= savedAt + HOUR ? { kind: "allowed" } : { kind: "wait", until: savedAt + HOUR };
}

type Props = {
  access: PhotoAccess;
  photos: PreparedPhoto[];
  onChange: React.Dispatch<React.SetStateAction<PreparedPhoto[]>>;
  busy: boolean;
  // Whether a photo is being made ready (chosen, or covered): the report
  // waits for it before it's posted.
  onWorking?: (working: boolean) => void;
  // Something here needs the person's eyes first (a photo opened large, or
  // a message about a photo): a report waiting to be posted isn't posted.
  onAttention?: () => void;
};

// The photo shown large (photo-cover.tsx): which one, the newly chosen ones
// still to show after it (both by their uncovered copy, which stays the same
// while places in the list change), that copy's blob: address and the
// covers to start from. seq makes each opening a new viewer.
type Viewer = { original: Blob; queue: Blob[]; shown: string; start: Cover[]; seq: number };

const sameCovers = (a: Cover[], b: Cover[]) => JSON.stringify(a) === JSON.stringify(b);

export function PhotoPicker({ access, photos, onChange, busy, onWorking, onAttention }: Props) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const tiles = useRef<(HTMLButtonElement | null)[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [covering, setCovering] = useState(0);
  const [message, setMessage] = useState<ErrorCode | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const seq = useRef(0);
  // Covers chosen but not yet painted into the photo sent, by photo.
  const pending = useRef(new Map<Blob, Cover[]>());
  const latest = useRef(photos);
  const mounted = useRef(true);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  // The uncovered copy shown large is let go if the form closes under it.
  const shownUrl = useRef<string | null>(null);
  useEffect(() => {
    shownUrl.current = viewer?.shown ?? null;
  }, [viewer]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (shownUrl.current) URL.revokeObjectURL(shownUrl.current);
    };
  }, []);
  const id = useId();
  const headingId = `${id}-heading`;
  const warningId = `${id}-warning`;
  // When a photo closes, focus goes to its tile, or to "Add" when the tile
  // is gone (after Remove, or the first photos, when the add button changed).
  const focusAfter = useRef<number | "add" | null>(null);
  useEffect(() => {
    const target = focusAfter.current;
    if (target === null || viewer) return;
    focusAfter.current = null;
    const tile = typeof target === "number" ? tiles.current[target] : null;
    (tile ?? addButton.current)?.focus();
  }, [photos, viewer]);

  const working = preparing || covering > 0;
  useEffect(() => {
    onWorking?.(working);
  }, [working, onWorking]);
  useEffect(() => () => onWorking?.(false), [onWorking]);

  if (access.kind === "unknown") return null;

  if (access.kind !== "allowed") {
    return (
      <section className="photo-section" aria-labelledby={headingId}>
        <h3 id={headingId} className="visually-hidden">
          {t("report.photos")}
        </h3>
        <small className="photo-locked">
          <CameraIcon />
          {access.kind === "anonymous"
            ? t("report.photosLockedAnonymous")
            : access.kind === "wait"
              ? t("report.photosLockedUntil", { time: clockTime(new Date(access.until).toISOString()) })
              : t("report.photosUnavailable")}
        </small>
      </section>
    );
  }

  // Shows the first of these photos still in the list, or none.
  function show(queue: Blob[], list = photos) {
    const [original, ...rest] = queue;
    if (!original) return setViewer(null);
    const photo = list.find((other) => other.original === original);
    if (!photo) return show(rest, list);
    onAttention?.();
    setViewer({
      original,
      queue: rest,
      shown: URL.createObjectURL(photo.original),
      start: pending.current.get(photo.original) ?? photo.covers,
      seq: ++seq.current,
    });
  }

  // Each chosen file becomes the JPEG copy that will be sent. Files past the
  // third, too large or of another kind are left out with a message; what
  // was already chosen, and the rest of the form, stay. The first new photo
  // then opens large, to cover what shouldn't be seen, then the next.
  async function choose(files: File[]) {
    setMessage(null);
    const room = PHOTO_LIMITS.count - photos.length;
    let problem: ErrorCode | null = files.length > room ? "photoTooMany" : null;
    const added: PreparedPhoto[] = [];
    setPreparing(true);
    for (const file of files.slice(0, Math.max(0, room))) {
      // A file that can't even be read (one still in the cloud, say)
      // rejects: it's left out like one that isn't a picture.
      const result = await preparePhoto(file).catch((): PrepareResult => ({ ok: false, code: "photoUnreadable" }));
      if (result.ok) added.push(result.photo);
      else problem ??= result.code;
    }
    if (!mounted.current) {
      added.forEach((photo) => URL.revokeObjectURL(photo.url));
      return;
    }
    setPreparing(false);
    setMessage(problem);
    if (problem) onAttention?.();
    if (!added.length) return;
    const list = [...latest.current, ...added];
    onChange(list);
    show(
      added.map((photo) => photo.original),
      list,
    );
  }

  // The covers chosen for a photo are painted into a new copy of it, from
  // its uncovered copy. Only the newest covers count, if it was covered
  // again meanwhile; a photo removed meanwhile is let go.
  async function cover(photo: PreparedPhoto, covers: Cover[]) {
    const original = photo.original;
    if (sameCovers(pending.current.get(original) ?? photo.covers, covers)) return;
    pending.current.set(original, covers);
    setCovering((count) => count + 1);
    const result = await coverPhoto(photo, covers).catch((): PrepareResult => ({ ok: false, code: "photoUnreadable" }));
    if (!mounted.current) {
      if (result.ok) URL.revokeObjectURL(result.photo.url);
      return;
    }
    setCovering((count) => count - 1);
    const now = latest.current.find((other) => other.original === original);
    if (!result.ok || !now || pending.current.get(original) !== covers) {
      if (result.ok) URL.revokeObjectURL(result.photo.url);
      // It couldn't be covered: it isn't sent as it was.
      if (!result.ok && now && pending.current.get(original) === covers) {
        pending.current.delete(original);
        URL.revokeObjectURL(now.url);
        onChange((list) => list.filter((other) => other.original !== original));
        // Shown large again meanwhile: it closes, as it isn't there any more.
        setViewer((open) => {
          if (open?.original !== original) return open;
          URL.revokeObjectURL(open.shown);
          return null;
        });
        setMessage("photoCoverFailed");
        onAttention?.();
        focusAfter.current = "add";
      }
      return;
    }
    pending.current.delete(original);
    URL.revokeObjectURL(now.url);
    onChange((list) => list.map((other) => (other.original === original ? result.photo : other)));
  }

  // The photo shown large closed, however it was (Done or Next photo,
  // Close, Escape, a tap outside, Back): keep its covers, then show the
  // next of the photos chosen with it, so none is sent without being seen.
  // Previous and Next (step -1 or 1) go to that photo of the report; the
  // newly chosen ones not yet shown still follow when it closes.
  function closed(covers: Cover[], step: -1 | 0 | 1) {
    if (!viewer) return;
    URL.revokeObjectURL(viewer.shown);
    const index = photos.findIndex((other) => other.original === viewer.original);
    if (index >= 0) void cover(photos[index], covers);
    const target = step && index >= 0 ? photos[index + step] : null;
    if (target) return show([target.original, ...viewer.queue.filter((original) => original !== target.original)]);
    if (viewer.queue.length) return show(viewer.queue);
    focusAfter.current = index >= 0 ? index : "add";
    setViewer(null);
  }

  function remove() {
    if (!viewer) return;
    URL.revokeObjectURL(viewer.shown);
    const photo = photos.find((other) => other.original === viewer.original);
    const list = photos.filter((other) => other !== photo);
    if (photo) {
      URL.revokeObjectURL(photo.url);
      pending.current.delete(photo.original);
    }
    onChange(list);
    setMessage(null);
    if (viewer.queue.length) return show(viewer.queue, list);
    // Its tile is gone: focus goes to "Add".
    focusAfter.current = "add";
    setViewer(null);
  }

  const full = photos.length >= PHOTO_LIMITS.count;
  const label = preparing ? t("report.photoPreparing") : photos.length ? t("report.addAnotherPhoto") : t("report.addPhotos");
  const add = () => {
    if (!busy && !preparing) input.current?.click();
  };
  const openIndex = viewer ? photos.findIndex((other) => other.original === viewer.original) : -1;
  const open = openIndex >= 0 ? photos[openIndex] : null;

  // No photos yet: one full-width row, like "Add details (optional)". With
  // photos: a visible heading over a row of square tiles, each opening its
  // photo large, the last one adding another photo while there's room.
  return (
    <section className="photo-section" aria-labelledby={headingId} aria-busy={working || undefined}>
      <h3 id={headingId} className={photos.length ? "photo-label" : "visually-hidden"}>
        {t("report.photos")}
      </h3>
      {photos.length ? (
        <div className="photo-tiles">
          <ul className="photo-previews">
            {/* By place, not by photo.url: painting covers in gives a photo a
                new url, and its tile (maybe focused) must stay. */}
            {photos.map((photo, index) => (
              <li key={index}>
                <button
                  ref={(element) => {
                    tiles.current[index] = element;
                  }}
                  type="button"
                  className="photo-tile"
                  aria-label={t("report.photoOpen", { number: formatNumber(index + 1) })}
                  title={t("report.photoOpen", { number: formatNumber(index + 1) })}
                  aria-haspopup="dialog"
                  aria-disabled={busy || undefined}
                  onClick={() => {
                    if (!busy) show([photo.original]);
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a blob: address made on this device, which next/image can't load */}
                  <img
                    src={photo.url}
                    width={photo.width}
                    height={photo.height}
                    alt={t("report.photoPreviewAlt", { number: formatNumber(index + 1) })}
                  />
                </button>
              </li>
            ))}
          </ul>
          {full ? null : (
            <button
              ref={addButton}
              type="button"
              className="photo-add add-photos"
              aria-label={label}
              title={label}
              aria-describedby={warningId}
              aria-disabled={busy || preparing || undefined}
              onClick={add}
            >
              <PlusIcon />
            </button>
          )}
        </div>
      ) : (
        <button
          ref={addButton}
          type="button"
          className="add-details add-photos"
          aria-describedby={warningId}
          aria-disabled={busy || preparing || undefined}
          onClick={add}
        >
          <PlusIcon />
          {label}
        </button>
      )}
      {/* Opened by the button above; never focused itself. */}
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        multiple
        hidden
        tabIndex={-1}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // The same file can be chosen again after it's removed.
          event.target.value = "";
          if (files.length) void choose(files);
        }}
      />
      <small id={warningId} className="photo-warning">
        {t("report.photosWarning")}
      </small>
      {/* Seen too while a tile is the only button (it has no words). */}
      <p className={working && photos.length ? "photo-status" : "visually-hidden"} role="status">
        {working ? t("report.photoPreparing") : ""}
      </p>
      {message ? (
        <p className="form-error" role="alert">
          {t(errorKey(message))}
        </p>
      ) : null}
      {viewer && open ? (
        <PhotoCover
          key={viewer.seq}
          photo={open}
          shown={viewer.shown}
          start={viewer.start}
          number={openIndex + 1}
          count={photos.length}
          hasNext={viewer.queue.length > 0}
          hasPrevious={openIndex > 0}
          hasAfter={openIndex < photos.length - 1}
          onDone={closed}
          onRemove={remove}
        />
      ) : null}
    </section>
  );
}
