"use client";

import { useEffect, useRef, useState } from "react";
import { loadSightingPhoto } from "@/app/actions/photos";
import { photosOn } from "@/lib/features";
import { formatNumber } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";
import { runAction } from "@/lib/run-action";
import { statusOf, type Sighting } from "@/lib/sightings";
import { useDemo } from "./demo-context";
import { PhotoNav, PhotoViewer } from "./photo-viewer";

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
  const urls = useRef<string[]>([]);

  // Load each photo once, the next when the one before has arrived (the count
  // rises while a new report's photos arrive). Next.js sends server actions
  // one at a time: a vote or a report would wait behind all that were already
  // asked for, also those of a card that is closed by then. A photo that
  // hasn't arrived shows "Loading photo…".
  const next = slots.length < count ? slots.length + 1 : null;
  useEffect(() => {
    if (next === null) return;
    let gone = false;
    void runAction(() => loadSightingPhoto({ sightingId: sighting.id, position: next }, demo)).then((result) => {
      if (gone) return;
      let slot: Slot = { state: "failed" };
      if (result.ok) {
        const url = URL.createObjectURL(new Blob([result.data.bytes as BlobPart], { type: "image/jpeg" }));
        urls.current.push(url);
        slot = { state: "ready", url, width: result.data.width, height: result.data.height };
      }
      setSlots((current) => [...current, slot]);
    });
    return () => {
      gone = true;
    };
  }, [sighting.id, next, demo]);

  // The card's photos go with it.
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  if (!count) return null;
  const shown = slots.slice(0, count);
  const values = (index: number) => ({ number: formatNumber(index + 1), count: formatNumber(count) });
  const opened = open !== null ? shown[open] : null;
  // Previous and Next go to the nearest photo that has loaded.
  const ready = (index: number) => shown[index]?.state === "ready";
  const before = open !== null ? [...Array(open).keys()].reverse().find(ready) : undefined;
  const after = open !== null ? [...Array(Math.max(0, count - open - 1)).keys()].map((i) => open + 1 + i).find(ready) : undefined;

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
        <PhotoViewer
          layer="card"
          title={t("card.photoViewerTitle", values(open))}
          closeLabel={t("card.photoClose")}
          closeTitle={t("card.photoCloseTitle")}
          onClose={() => setOpen(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a blob: address made on this device, which next/image can't load */}
          <img src={opened.url} width={opened.width} height={opened.height} alt={t("card.photoAlt", values(open))} />
          {before !== undefined || after !== undefined ? (
            <PhotoNav
              previousLabel={t("card.photoPrevious")}
              nextLabel={t("card.photoNext")}
              hasPrevious={before !== undefined}
              hasNext={after !== undefined}
              onPrevious={() => before !== undefined && setOpen(before)}
              onNext={() => after !== undefined && setOpen(after)}
            />
          ) : null}
        </PhotoViewer>
      ) : null}
    </>
  );
}
