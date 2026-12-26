"use client";

import { useCallback, useMemo, useRef, useState, type FormEvent, type MouseEvent } from "react";
import {
  CUSTOM_PLACES_MAX,
  PLACE_NAME_MAX,
  addCustomPlace,
  savePlace,
  shorten,
  type CustomPlace,
  type PlaceName,
  type SavedPlaces,
} from "@/lib/device-storage";
import type { MessageKey } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import { msg, type Notice } from "@/lib/use-notices";
import { shortPlaceName } from "./map-pins";
import type { Search } from "./search-box";
import type { SearchedPlace } from "./searched-place";
import type { MapPlace, Point } from "./sightings-map";

// Choosing a spot on the map: for a new report, or for a saved place (home,
// work, or a new place to name).
export type Picking = "report" | PlaceName | "custom" | null;

// Home or work from a search for a whole city or area: tap it instead.
const largeAreaFor = (name: PlaceName): MessageKey =>
  name === "home" ? "error.largeAreaHome" : "error.largeAreaWork";

const placesFull = () => msg("error.placesFull", { max: CUSTOM_PLACES_MAX });

export type PlaceChoice = ReturnType<typeof usePlaceChoice>;

// Home, work and named places: choosing them on the map or from the search,
// and naming them.
export function usePlaceChoice({
  places,
  customPlaces,
  search,
  picking,
  setPicking,
  onNotice,
  focusAfterBanner,
}: {
  places: SavedPlaces;
  customPlaces: CustomPlace[];
  search: Search;
  // Shared with reports.
  picking: Picking;
  setPicking: (picking: Picking) => void;
  onNotice: (says: Notice) => void;
  focusAfterBanner: () => void;
}) {
  const { t } = useT();
  // A place being named: its form is open.
  const [naming, setNaming] = useState<(Point & { name: string }) | null>(null);
  const namingOpener = useRef<HTMLElement | null>(null);
  // Home or work, started at a searched place: the pin waits there for "Save".
  const [waiting, setWaiting] = useState<(Point & { label: string }) | null>(null);

  // The naming form, at a searched place, with its short name filled in.
  function startNaming(place: SearchedPlace, opener: HTMLElement | null) {
    namingOpener.current = opener;
    setNaming({
      lat: place.lat,
      lng: place.lng,
      name: shorten(shortPlaceName(place.label), PLACE_NAME_MAX),
    });
  }

  // Starts choosing. Gives the searched place when the pin waits there.
  function start(name: PlaceName | "custom") {
    const searched = search.shownPlace;
    // As the search box's star does: name the searched place.
    if (searched && name === "custom") return void startNaming(searched, null);
    setPicking(name);
    if (!searched || name === "custom") return;
    // Home or work: a whole city or area is too vague, so tap it instead.
    if (searched.large) return void onNotice(msg(largeAreaFor(name)));
    // The pin waits at the searched place for "Save"; a tap moves it.
    setWaiting({ lat: searched.lat, lng: searched.lng, label: searched.label });
    return searched;
  }

  // Home and work are kept to about 10 m, on this device only.
  function saveHomeOrWork(name: PlaceName, point: Point) {
    focusAfterBanner();
    const saved = savePlace(name, {
      lat: Math.round(point.lat * 1e4) / 1e4,
      lng: Math.round(point.lng * 1e4) / 1e4,
    });
    onNotice(
      saved ? msg(name === "home" ? "place.savedHome" : "place.savedWork") : msg("error.placeNotSaved"),
    );
    setWaiting(null);
    setPicking(null);
  }

  // A spot chosen on the map.
  function take(point: Point) {
    if (naming) {
      // Naming a place: a tap moves it.
      setNaming({ ...naming, lat: point.lat, lng: point.lng });
    } else if (picking === "custom") {
      namingOpener.current = null;
      setNaming({ ...point, name: "" });
      setPicking(null);
    } else if ((picking === "home" || picking === "work") && waiting) {
      // Started at a searched place: the tap moves the pin, "Save" saves it.
      setWaiting({ ...waiting, lat: point.lat, lng: point.lng });
    } else if (picking === "home" || picking === "work") {
      saveHomeOrWork(picking, point);
    }
  }

  // Name and save a place chosen on the map or from the search results.
  function saveNamed() {
    if (!naming) return;
    const { status, name } = addCustomPlace(naming.name, naming);
    // A place saved without a name has none stored: it is called by its kind.
    if (status === "saved") onNotice(msg("place.savedCustom", { name: name || t("place.custom") }));
    else if (status === "limit") onNotice(placesFull());
    else onNotice(msg("error.placeNotSaved"));
    closeNaming();
  }

  // Back to where the form was opened from, so keyboard users keep their place.
  function closeNaming() {
    setNaming(null);
    const opener = namingOpener.current;
    namingOpener.current = null;
    if (!opener) return focusAfterBanner();
    // The star hides while the form is open: focus the one shown again.
    window.requestAnimationFrame(() =>
      (opener.isConnected
        ? opener
        : (document.querySelector<HTMLElement>(".search-save") ?? search.input.current)
      )?.focus(),
    );
  }

  // The search box's star.
  function nameSearched(event: MouseEvent<HTMLButtonElement>) {
    if (!search.place) return;
    if (customPlaces.length >= CUSTOM_PLACES_MAX) return onNotice(placesFull());
    setPicking(null);
    setWaiting(null);
    startNaming(search.place, event.currentTarget);
  }

  // The banner's Cancel, and Escape.
  function leaveMap() {
    focusAfterBanner();
    setWaiting(null);
    setPicking(null);
  }

  const drop = useCallback(() => {
    setNaming(null);
    setWaiting(null);
  }, []);

  // Home, work and named places as the map draws them, plus one being named.
  // Not drawn again for each letter of the name.
  const { lat: newLat, lng: newLng } = naming ?? {};
  const onMap = useMemo<MapPlace[]>(() => {
    const list: MapPlace[] = [];
    // Home or work waiting at a searched place stands in for the saved one.
    const moving = picking === "home" || picking === "work" ? picking : null;
    for (const name of ["home", "work"] as const) {
      const spot = places[name];
      const label = t(`place.${name}`);
      if (moving === name && waiting) {
        list.push({ lat: waiting.lat, lng: waiting.lng, key: `new-${name}`, kind: name, label, pending: true });
      } else if (spot) list.push({ ...spot, key: name, kind: name, label });
    }
    for (const spot of customPlaces) {
      list.push({ lat: spot.lat, lng: spot.lng, key: spot.id, kind: "custom", label: spot.name || t("place.custom") });
    }
    if (newLat !== undefined && newLng !== undefined) {
      list.push({ lat: newLat, lng: newLng, key: "new", kind: "custom", label: t("place.new"), pending: true });
    }
    return list;
  }, [places, customPlaces, newLat, newLng, picking, waiting, t]);

  return { naming, setNaming, waiting, start, take, saveHomeOrWork, saveNamed, closeNaming, nameSearched, leaveMap, drop, onMap };
}

export function NamingForm({ choice }: { choice: PlaceChoice }) {
  const { naming, setNaming, saveNamed, closeNaming } = choice;
  const { t } = useT();
  if (!naming) return null;
  return (
    <form
      className="pick-banner place-form"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        saveNamed();
      }}
    >
      <label className="place-form-field">
        {t("map.naming.label")}
        <input
          value={naming.name}
          maxLength={PLACE_NAME_MAX}
          aria-describedby="place-form-tip"
          autoComplete="off"
          enterKeyHint="done"
          // An example only: the label above stays when it goes.
          placeholder={t("map.naming.placeholder")}
          // Never sent to a browser's online spellcheck: the hint
          // promises it's saved on this device only.
          spellCheck={false}
          autoFocus
          // A name filled in from the search is selected, so typing
          // replaces it instead of adding to its end.
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setNaming({ ...naming, name: event.target.value })}
        />
      </label>
      <div className="place-form-tips">
        <p id="place-form-tip">{t("map.naming.tip")}</p>
      </div>
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={closeNaming}>
          {t("map.naming.cancel")}
        </button>
        <button type="submit" className="primary-button">
          {t("map.naming.save")}
        </button>
      </div>
    </form>
  );
}
