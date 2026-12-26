"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { CARD, growFromPin, shrinkToPin } from "@/lib/card-motion";
import { focusFirst } from "@/lib/focus";
import { useT } from "@/lib/i18n/react";
import type { Sighting } from "@/lib/sightings";
import { msg, type Notice } from "@/lib/use-notices";
import { mapPadding } from "./free-map";
import { CloseIcon } from "./icons";
import { SightingRows } from "./sighting-rows";
import type { MapApi, Point } from "./sightings-map";

// The card beside or over the map: of one sighting, or of several that are at
// one spot.
export type OpenCard = { id: string } | { ids: string[] } | null;

const MAP = ".map-shell .leaflet-container";

// Which card is open, and what goes with it: its pin in view, the way it opens
// and closes, focus, and the list's place. `docked`: on phones and tablets it
// is beside or under the map.
export function useCard({
  sightings,
  mapApi,
  docked,
  onNotice,
}: {
  sightings: Sighting[];
  mapApi: RefObject<MapApi | null>;
  docked: boolean;
  onNotice: (says: Notice) => void;
}) {
  const [open, setOpen] = useState<OpenCard>(null);
  // Counts the times a sighting was chosen, so even choosing the same one
  // again brings its pin back into view.
  const [revealCount, setRevealCount] = useState(0);
  // The row or pin that opened the card, to go back to when it closes.
  const openedFrom = useRef<HTMLElement | null>(null);
  // How far down the list was when the card opened.
  const listScroll = useRef<number | null>(null);

  const selectedId = open && "id" in open ? open.id : null;
  const selected = selectedId ? (sightings.find((s) => s.id === selectedId) ?? null) : null;
  // A group's card stays while one of its sightings is left.
  const groupIds = open && "ids" in open ? open.ids : null;
  const group = groupIds ? sightings.filter((s) => groupIds.includes(s.id)) : [];

  // The open card's sighting left the map while it was open: it expired, or
  // was taken down, here or somewhere else. Say so, instead of the card just
  // vanishing (unless the person has been told already), and if focus was
  // in it, take it back to the pin or row that opened it.
  const toldGone = useRef<string | null>(null);
  const [goneCard, setGoneCard] = useState<{ id: string } | null>(null);
  // In the same render, so on tablets the list comes back where it was.
  if (open && !selected && !group.length) {
    setOpen(null);
    setGoneCard({ id: "id" in open ? open.id : open.ids[0] });
  }
  useEffect(() => {
    if (!goneCard) return;
    const opener = openedFrom.current;
    openedFrom.current = null;
    const frame = window.requestAnimationFrame(() => {
      if (toldGone.current !== goneCard.id) onNotice(msg("error.selectedSightingGone"));
      if (document.activeElement === document.body) focusFirst([opener, MAP]);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [goneCard, onNotice]);

  // The list is back where it was when the card opened (same commit, before
  // it's painted).
  useLayoutEffect(() => {
    if (open || listScroll.current === null) return;
    const list = document.getElementById("panel-cards");
    if (list?.getClientRects().length) list.scrollTop = listScroll.current;
    listScroll.current = null;
  }, [open]);

  // The card grows out of its pin, or out of the first of a group's, and
  // goes back into it (lib/card-motion.ts, close). Not when a report is
  // picked from a group's card: that one just gives way.
  const pin: Point | null = selected ?? group[0] ?? null;
  const pinInWindow = (at: Point) => () => mapApi.current?.pinInWindow(at) ?? null;
  const shown = selected ? selected.id : group.length ? "group" : null;
  const lastShown = useRef<string | null>(null);
  const onShown = useEffectEvent(() => {
    const before = lastShown.current;
    lastShown.current = shown;
    const card = document.querySelector<HTMLElement>(CARD);
    if (!card || !pin || before === "group") return;
    growFromPin(card, pinInWindow(pin));
  });
  useLayoutEffect(() => {
    onShown();
  }, [shown]);

  // Move a chosen sighting's pin out from under its card. This waits until
  // the card has rendered, because the card's size decides where the pin
  // can show.
  const reveal = useEffectEvent(() => {
    if (selected) mapApi.current?.showPoint(selected, mapPadding());
  });
  useEffect(() => {
    if (revealCount) reveal();
  }, [revealCount]);

  // On phones and tablets the card is docked beside or under the map, and it
  // grows after it opens (the vote buttons arrive once the person's position
  // is known). Keep its pin in view when it does.
  useEffect(() => {
    if (!selectedId || !docked) return;
    const card = document.querySelector(CARD);
    if (!card) return;
    const observer = new ResizeObserver(() => reveal());
    observer.observe(card);
    return () => observer.disconnect();
  }, [selectedId, docked]);

  // Before a card opens: where focus was, and how far down the list was. On
  // tablets the card takes the list's place, and the list forgets it.
  const rememberForClosing = useCallback(() => {
    const list = document.getElementById("panel-cards");
    if (!open && list?.getClientRects().length) listScroll.current = list.scrollTop;
    const active = document.activeElement;
    openedFrom.current =
      active instanceof HTMLElement &&
      active !== document.body &&
      !active.closest(".detail-card, .modal-layer")
        ? active
        : null;
  }, [open]);

  // Open a sighting's card and bring its pin into view.
  const select = useCallback(
    (id: string) => {
      rememberForClosing();
      setOpen({ id });
      setRevealCount((count) => count + 1);
    },
    [rememberForClosing],
  );

  const selectGroup = useCallback(
    (ids: string[]) => {
      rememberForClosing();
      setOpen({ ids });
    },
    [rememberForClosing],
  );

  // Close the card. If focus was in it, go back to the row or pin that opened
  // it, or else to the map.
  function close() {
    const card = document.querySelector<HTMLElement>(CARD);
    if (card && pin) shrinkToPin(card, pinInWindow(pin));
    const wasInCard = Boolean(card?.contains(document.activeElement));
    const opener = openedFrom.current;
    openedFrom.current = null;
    setOpen(null);
    if (wasInCard) {
      window.requestAnimationFrame(() => {
        focusFirst([opener, MAP]);
        if (opener?.closest(".panel-cards")) opener.scrollIntoView({ block: "nearest" });
      });
    }
  }

  return {
    open,
    // Which card is open, as text, for what depends on it.
    key: open ? ("id" in open ? open.id : open.ids.join()) : "",
    // Something else takes its place, or a cancelled report puts it back.
    setOpen,
    selectedId,
    selected,
    group,
    select,
    selectGroup,
    close,
    // The person has been told why this sighting leaves the map.
    told: (id: string) => {
      toldGone.current = id;
    },
    // The list is to open at its top.
    forgetListPlace: () => {
      listScroll.current = null;
    },
  };
}

// The card of several sightings at one spot.
export function GroupCard({
  sightings,
  now,
  posts,
  onOpen,
  onClose,
}: {
  sightings: Sighting[];
  now: number;
  posts: ReadonlySet<string>;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const { t, tp } = useT();
  return (
    <section className="detail-card" aria-labelledby="group-title">
      <header className="detail-head">
        <h2 id="group-title">{tp("map.group.title", sightings.length)}</h2>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label={t("map.group.close")}
          title={t("map.group.closeTitle")}
          aria-keyshortcuts="Escape"
        >
          <CloseIcon />
        </button>
      </header>
      <div className="group-list">
        <SightingRows sightings={sightings} now={now} posts={posts} selectedId={null} onOpen={onOpen} />
      </div>
    </section>
  );
}
