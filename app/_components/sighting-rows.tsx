"use client";

import { memo } from "react";
import { useT } from "@/lib/i18n/react";
import { sightingSummary, sightingTitle, statusLabel, statusOf, timeAgo, type Sighting } from "@/lib/sightings";
import { StatusIcon } from "./icons";

// The rows of a list of sightings: the ones on the part of the map in view, or
// the ones that share a spot. They are only drawn again when what they show
// changes, not at every key press, drag or position: keep `sightings`, `posts`
// and `onOpen` the same from one drawing to the next.
export const SightingRows = memo(function SightingRows({
  sightings,
  now,
  posts,
  selectedId,
  onOpen,
}: {
  sightings: Sighting[];
  now: number;
  // The person's own.
  posts: ReadonlySet<string>;
  selectedId: string | null;
  onOpen: (id: string) => void;
}) {
  const { t } = useT();
  return sightings.map((sighting) => {
    const status = statusOf(sighting);
    return (
      <button
        key={sighting.id}
        type="button"
        className="report-row"
        aria-pressed={sighting.id === selectedId}
        onClick={() => onOpen(sighting.id)}
      >
        <span className={`row-icon status-${status}`}>
          <StatusIcon status={status} />
        </span>
        <span className="row-text">
          <span className="row-address">{sightingTitle(sighting)}</span>
          <span className="row-title">{sightingSummary(sighting)}</span>
          <span className="row-meta facts">
            <span className={`status-text-${status}`}>{statusLabel(status)}</span>{" "}
            <time dateTime={sighting.created_at}>{timeAgo(sighting.created_at, now)}</time>
            {posts.has(sighting.id) ? <> <span>{t("sighting.yourPost")}</span></> : null}
          </span>
        </span>
      </button>
    );
  });
});
