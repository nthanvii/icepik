"use client";

import { useEffect, useId, useRef, useState } from "react";
import { loadSightingPhoto } from "@/app/actions/photos";
import { photosOn } from "@/lib/features";
import { formatNumber } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";
import { runAction } from "@/lib/run-action";
import { statusOf, type Sighting } from "@/lib/sightings";
import { useDemo } from "./demo-context";
import { CloseIcon } from "./icons";

// A pin's photos on its card (keyed by the pin, so another pin starts
// afresh): up to 3 thumbnails, each opening the photo
// large. The server returns a photo's bytes only while the pin is on the map
// and not Disputed (app/actions/photos.ts); they are shown from a blob:
// address that lives as long as this card, so there is no link to keep and
// nothing is stored on the device.

type Slot =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "ready"; url: string; width: number; height: number };

export function SightingPhotos({ sighting }: { sighting: Sighting }) {
  const { t } = useT();
  const demo = useDemo();
  // None while photos are switched off here (lib/features.ts; on /demo,
  // "demoPhotos"): no thumbnails and no photo requests.
  const count =
    !photosOn(demo) || statusOf(sighting) === "disputed" ? 0 : Math.min(3, Math.max(0, sighting.photo_count ?? 0));
  const [slots, setSlots] = useState<Slot[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const urls = useRef<string[]>([]);
  const titleId = useId();

  // Load each photo once (the count rises while a new report's photos
  // arrive). A slot not loaded yet shows "Loading photo…".
  const asked = useRef(new Set<number>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    for (let position = 1; position <= count; position++) {
      if (asked.current.has(position)) continue;
      asked.current.add(position);
      void runAction(() => loadSightingPhoto({ sightingId: sighting.id, position }, demo)).then((result) => {
        if (!mounted.current) return;
        let slot: Slot = { state: "failed" };
        if (result.ok) {
          const url = URL.createObjectURL(new Blob([result.data.bytes as BlobPart], { type: "image/jpeg" }));
          urls.current.push(url);
          slot = { state: "ready", url, width: result.data.width, height: result.data.height };
        }
        setSlots((current) => {
          const next = [...current];
          next[position - 1] = slot;
          return next;
        });
      });
    }
  }, [sighting.id, count, demo]);

  // The card's photos go with it.
  useEffect(
    () => () => {
      mounted.current = false;
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );

  useEffect(() => {
    if (open !== null && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  if (!count) return null;
  const shown = slots.slice(0, count);
  const values = (index: number) => ({ number: formatNumber(index + 1), count: formatNumber(count) });
  const opened = open !== null ? shown[open] : null;

  return (
    <>
      <ul className="detail-photos" aria-label={t("card.photos")}>
        {Array.from({ length: count }, (_, index) => {
          const slot = shown[index] ?? { state: "loading" };
          return (
            <li key={index}>
              {slot.state === "ready" ? (
                <button
                  type="button"
                  className="detail-photo"
                  aria-label={t("card.photoOpen", values(index))}
                  title={t("card.photoOpen", values(index))}
                  aria-haspopup="dialog"
                  onClick={() => setOpen(index)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a blob: address made on this device, which next/image can't load */}
                  <img src={slot.url} width={slot.width} height={slot.height} alt={t("card.photoAlt", values(index))} />
                </button>
              ) : (
                <span className="detail-photo detail-photo-empty">
                  {slot.state === "loading" ? t("card.photoLoading") : t("card.photoFailed")}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {open !== null && opened?.state === "ready" ? (
        <dialog
          ref={dialog}
          className="photo-viewer"
          aria-labelledby={titleId}
          onClose={() => setOpen(null)}
          // Escape closes only the photo, not the card under it.
          onKeyDown={(event) => {
            if (event.key === "Escape") event.stopPropagation();
          }}
          onClick={(event) => {
            // A click on the dark backdrop around the photo closes it.
            if (event.target === event.currentTarget) dialog.current?.close();
          }}
        >
          <div className="photo-viewer-head">
            <h2 id={titleId}>{t("card.photoViewerTitle", values(open))}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label={t("card.photoClose")}
              title={t("card.photoCloseTitle")}
              aria-keyshortcuts="Escape"
              onClick={() => dialog.current?.close()}
            >
              <CloseIcon />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- a blob: address made on this device, which next/image can't load */}
          <img src={opened.url} width={opened.width} height={opened.height} alt={t("card.photoAlt", values(open))} />
        </dialog>
      ) : null}
    </>
  );
}
