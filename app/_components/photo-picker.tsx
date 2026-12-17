"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useId, useRef, useState } from "react";
import { usernameOf } from "@/lib/accounts";
import { featureOn } from "@/lib/features";
import { errorKey, type ErrorCode } from "@/lib/errors";
import { formatNumber } from "@/lib/i18n/format";
import { clockTime } from "@/lib/sightings";
import { useT } from "@/lib/i18n/react";
import { PHOTO_ACCEPT, PHOTO_LIMITS, preparePhoto, type PreparedPhoto } from "@/lib/photos";
import { CameraIcon, CloseIcon, PlusIcon } from "./icons";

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
  onChange: (photos: PreparedPhoto[]) => void;
  busy: boolean;
};

export function PhotoPicker({ access, photos, onChange, busy }: Props) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [message, setMessage] = useState<ErrorCode | null>(null);
  const id = useId();
  const headingId = `${id}-heading`;
  const warningId = `${id}-warning`;
  // After Remove, focus goes to "Add" once it is back on screen (with 3
  // photos it wasn't there when Remove was pressed).
  const focusAdd = useRef(false);
  useEffect(() => {
    if (!focusAdd.current) return;
    focusAdd.current = false;
    addButton.current?.focus();
  }, [photos]);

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

  // Each chosen file becomes the JPEG copy that will be sent. Files past the
  // third, too large or of another kind are left out with a message; what
  // was already chosen, and the rest of the form, stay.
  async function choose(files: File[]) {
    setMessage(null);
    const room = PHOTO_LIMITS.count - photos.length;
    let problem: ErrorCode | null = files.length > room ? "photoTooMany" : null;
    const added: PreparedPhoto[] = [];
    setPreparing(true);
    for (const file of files.slice(0, Math.max(0, room))) {
      const result = await preparePhoto(file);
      if (result.ok) added.push(result.photo);
      else problem ??= result.code;
    }
    setPreparing(false);
    if (added.length) onChange([...photos, ...added]);
    setMessage(problem);
  }

  function remove(index: number) {
    const photo = photos[index];
    URL.revokeObjectURL(photo.url);
    onChange(photos.filter((_, i) => i !== index));
    setMessage(null);
    // The button that was pressed goes away: focus goes to "Add".
    focusAdd.current = true;
  }

  const full = photos.length >= PHOTO_LIMITS.count;
  const label = preparing ? t("report.photoPreparing") : photos.length ? t("report.addAnotherPhoto") : t("report.addPhotos");
  const add = () => {
    if (!busy && !preparing) input.current?.click();
  };

  // No photos yet: one full-width row, like "Add details (optional)". With
  // photos: a visible heading over a row of square tiles, the last one
  // adding another photo while there's room.
  return (
    <section className="photo-section" aria-labelledby={headingId} aria-busy={preparing || undefined}>
      <h3 id={headingId} className={photos.length ? "photo-label" : "visually-hidden"}>
        {t("report.photos")}
      </h3>
      {photos.length ? (
        <div className="photo-tiles">
          <ul className="photo-previews">
            {photos.map((photo, index) => (
              <li key={photo.url}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a blob: address made on this device, which next/image can't load */}
                <img
                  src={photo.url}
                  width={photo.width}
                  height={photo.height}
                  alt={t("report.photoPreviewAlt", { number: formatNumber(index + 1) })}
                />
                <button
                  type="button"
                  className="photo-remove"
                  aria-label={t("report.removePhoto", { number: formatNumber(index + 1) })}
                  title={t("report.removePhoto", { number: formatNumber(index + 1) })}
                  disabled={busy}
                  onClick={() => remove(index)}
                >
                  <CloseIcon />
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
      <p className={preparing && photos.length ? "photo-status" : "visually-hidden"} role="status">
        {preparing ? t("report.photoPreparing") : ""}
      </p>
      {message ? (
        <p className="form-error" role="alert">
          {t(errorKey(message))}
        </p>
      ) : null}
    </section>
  );
}
