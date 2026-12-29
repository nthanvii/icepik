"use client";

import { useState } from "react";
import { closeRightsCard, useRightsCard, type CustomPlace, type SavedPlaces } from "@/lib/device-storage";
import { ONE_MILE_M, distanceMeters } from "@/lib/geo";
import { formatTime } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";
import { statusLabel, statusOf, type Sighting, type Status } from "@/lib/sightings";
import { useUnits } from "@/lib/units";
import { ArrowIcon, ChevronIcon, CloseIcon, PlaceIcon, ShieldIcon } from "./icons";
import { SightingRows } from "./sighting-rows";
import type { Point } from "./sightings-map";

// The cards beside the map; on phones, the Reports sheet.

// "ready" only once there's something to count: "0 sightings" while loading
// would read like an all-clear.
export type ListState = "not-connected" | "loading" | "error" | "ready";

// The sightings on the part of the map in view.
export function NearbyCard({
  state,
  sightings,
  now,
  posts,
  selectedId,
  notLiveSince,
  onOpen,
  onRetry,
  all,
  onShowAll,
}: {
  state: ListState;
  sightings: Sighting[];
  now: number;
  posts: ReadonlySet<string>;
  selectedId: string | null;
  // While the list isn't live: when it last was.
  notLiveSince: number | null;
  onOpen: (id: string) => void;
  onRetry: () => Promise<unknown>;
  // How many there are on the whole map, once that can be shown.
  all: number;
  onShowAll: () => void;
}) {
  const { t, tp } = useT();
  // "Try again" after the list couldn't load. The button goes once the list
  // shows, so focus moves to the list's heading instead of the page.
  const [retrying, setRetrying] = useState(false);
  async function retry() {
    if (retrying) return;
    setRetrying(true);
    await onRetry();
    setRetrying(false);
    window.requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.getElementById("nearby-title")?.focus();
    });
  }

  let message: { title: string; text?: string } | null = null;
  if (state === "not-connected") message = { title: t("error.listNotConnectedTitle"), text: t("error.notConnected") };
  else if (state === "loading") message = { title: t("map.list.loading") };
  else if (state === "error") message = { title: t("error.listLoadFailedTitle"), text: t("error.listLoadFailed") };
  else if (!sightings.length) message = { title: t("map.list.emptyTitle"), text: t("map.list.emptyText") };

  return (
    <section className="card nearby-card" aria-labelledby="nearby-title">
      <header className="card-head">
        <h2 id="nearby-title" tabIndex={-1}>
          {t("map.nearby.title")}
        </h2>
        <span>
          {notLiveSince
            ? t("time.notLiveUpdated", { time: formatTime(notLiveSince) })
            : state === "ready"
              ? tp("map.sightingCount", sightings.length)
              : ""}
        </span>
      </header>
      <div className="report-list">
        {message ? (
          <div className="list-empty">
            <p className="list-empty-title">{message.title}</p>
            {message.text ? <p>{message.text}</p> : null}
            {state === "error" ? (
              <button
                type="button"
                className="link-button"
                aria-disabled={retrying || undefined}
                onClick={() => void retry()}
              >
                {retrying ? t("map.list.retrying") : t("map.list.retry")}
              </button>
            ) : null}
            {all && !sightings.length ? (
              <button type="button" className="link-button" onClick={onShowAll}>
                {tp("map.list.showAll", all)}
                <ArrowIcon />
              </button>
            ) : null}
          </div>
        ) : (
          <SightingRows sightings={sightings} now={now} posts={posts} selectedId={selectedId} onOpen={onOpen} />
        )}
      </div>
    </section>
  );
}

// The sightings within a mile of a saved place.
export const nearPlace = (place: Point, sightings: Sighting[]) =>
  sightings.filter((s) => distanceMeters(place.lat, place.lng, s.lat, s.lng) <= ONE_MILE_M);

// A few named places here; the rest are in Settings, so the sightings list
// keeps its room.
const NAMED_PLACES = 3;

// "Your places": home, work, then named places. Not there without any.
export function PlacesCard({
  places,
  customPlaces,
  sightings,
  onShow,
  onMore,
}: {
  places: SavedPlaces;
  customPlaces: CustomPlace[];
  sightings: Sighting[];
  onShow: (place: Point) => void;
  onMore: (button: HTMLElement) => void;
}) {
  const { t, tp } = useT();
  const units = useUnits();
  const rows: { key: string; kind: "home" | "work" | "custom"; label: string; spot: Point }[] = [];
  for (const name of ["home", "work"] as const) {
    const spot = places[name];
    if (spot) rows.push({ key: name, kind: name, label: t(`place.${name}`), spot });
  }
  for (const spot of customPlaces.slice(0, NAMED_PLACES)) {
    rows.push({ key: spot.id, kind: "custom", label: spot.name || t("place.custom"), spot });
  }
  const more = customPlaces.length - NAMED_PLACES;
  if (!rows.length) return null;
  return (
    <section className="card" aria-labelledby="places-card-title">
      <header className="card-head">
        <h2 id="places-card-title">{t("map.places.title")}</h2>
        <span>{t("map.places.within", { distance: units.within(ONE_MILE_M) })}</span>
      </header>
      {rows.map((row) => {
        const near = nearPlace(row.spot, sightings).length;
        return (
          <button key={row.key} type="button" className="place-link" onClick={() => onShow(row.spot)}>
            <span className="row-icon place-icon">
              <PlaceIcon name={row.kind} />
            </span>
            <span className="row-text">
              <span className="row-address">{row.label}</span>
              <span className="row-meta">{near ? tp("map.places.nearby", near) : t("map.places.none")}</span>
            </span>
            <ChevronIcon direction="right" />
          </button>
        );
      })}
      {more > 0 ? (
        <button type="button" className="link-button places-more" onClick={(event) => onMore(event.currentTarget)}>
          {tp("map.places.more", more)}
          <ArrowIcon />
        </button>
      ) : null}
    </section>
  );
}

// Closed for good with its X. The navigation keeps the link.
export function RightsCard({ onOpen }: { onOpen: () => void }) {
  const { t } = useT();
  if (!useRightsCard()) return null;
  return (
    <section className="card rights-card" aria-labelledby="rights-card-title">
      <span className="rights-card-icon">
        <ShieldIcon />
      </span>
      <div>
        <h2 id="rights-card-title">{t("map.rights.title")}</h2>
        <p>{t("map.rights.text")}</p>
        <button type="button" className="link-button" onClick={onOpen}>
          {t("map.rights.view")}
          <ArrowIcon />
        </button>
      </div>
      <button
        type="button"
        className="icon-button rights-card-close"
        aria-label={t("map.rights.close")}
        title={t("map.rights.close")}
        onClick={() => {
          closeRightsCard();
          // The card is gone: focus goes to the link that stays.
          document.querySelector<HTMLElement>(".rail-rights")?.focus();
        }}
      >
        <CloseIcon />
      </button>
    </section>
  );
}

const STATUSES: Status[] = ["verified", "unverified", "disputed"];

// How many of each kind there are on the part of the map in view.
export function AreaCard({ ready, sightings }: { ready: boolean; sightings: Sighting[] }) {
  const { t, tp, tr } = useT();
  const counts: Record<Status, number> = { verified: 0, unverified: 0, disputed: 0 };
  sightings.forEach((s) => counts[statusOf(s)]++);
  return (
    <section className="card" aria-labelledby="area-title">
      <header className="card-head">
        <h2 id="area-title">{t("map.area.title")}</h2>
        <span>{ready ? tp("map.sightingCount", sightings.length) : ""}</span>
      </header>
      <ul role="list" className="area-stats">
        {STATUSES.map((status) => (
          <li key={status}>
            <span className={`stat-dot status-text-${status}`} />
            {ready ? (
              tr("map.area.stat", { count: counts[status], status: statusLabel(status) }, { b: (chunks) => <strong>{chunks}</strong> })
            ) : (
              <>
                <strong>
                  <span aria-hidden="true">–</span>
                  <span className="visually-hidden">{t("map.area.notLoaded")}</span>
                </strong>{" "}
                {statusLabel(status)}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
