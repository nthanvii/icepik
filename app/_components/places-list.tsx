// The places kept on this device, with what can be done with each: in Settings
// and in the setup.

import type { ReactNode } from "react";
import {
  CUSTOM_PLACES_MAX,
  removeCustomPlace,
  savePlace,
  type CustomPlace,
  type PlaceName,
  type SavedPlace,
  type SavedPlaces,
} from "@/lib/device-storage";
import { keepFocusInList } from "@/lib/focus";
import type { MessageKey } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import { PlaceIcon } from "./icons";

// What Remove and Delete did: the message's key, and the place it names. Home
// and Work by code, and the others by the name the person typed ("" for none),
// so the sentence follows the language.
export type PlaceSaid = { key: MessageKey; place: PlaceName | { name: string } } | null;

export function PlacesList({
  places,
  customPlaces,
  under,
  onShow,
  onPick,
  addLabel,
  said,
  onSaid,
  children,
}: {
  places: SavedPlaces;
  customPlaces: CustomPlace[];
  // The line under a saved place's name.
  under: (place: SavedPlace, custom: boolean) => string;
  // Shows a place on the map. Without it (the setup), Home and Work have Move
  // in its place.
  onShow?: (place: SavedPlace) => void;
  onPick: (name: PlaceName | "custom") => void;
  addLabel: string;
  said: PlaceSaid;
  onSaid: (said: PlaceSaid) => void;
  // Between the list and the line that says what was done.
  children?: ReactNode;
}) {
  const { t } = useT();
  const inSetup = !onShow;
  const nameOf = (place: PlaceName | { name: string }) =>
    typeof place === "string" ? t(`place.${place}`) : place.name || t("place.custom");
  // "Home removed" isn't true any more once it's set again.
  const pick = (name: PlaceName | "custom") => {
    onSaid(null);
    onPick(name);
  };

  const row = (id: string, which: PlaceName | CustomPlace) => {
    const custom = typeof which !== "string";
    const place = custom ? which : places[which];
    const name = nameOf(which);
    const remove = () => {
      if (custom) return removeCustomPlace(which.id) ? "settings.placeDeleted" : "error.placeDeleteBlocked";
      return savePlace(which, null) ? "settings.placeRemoved" : "error.placeRemoveBlocked";
    };
    return (
      <li key={id} className="place-row">
        <span className="place-icon">
          <PlaceIcon name={custom ? "custom" : which} />
        </span>
        <span className="row-text">
          <span className="row-address">{name}</span>
          <span className="row-meta">{place ? under(place, custom) : t("settings.placeNotSet")}</span>
        </span>
        <span className="place-actions">
          {!custom && (inSetup || !place) ? (
            <button
              type="button"
              className="text-button"
              data-setup-pick={inSetup ? which : undefined}
              aria-label={t(place ? "setup.placeMoveAria" : "settings.placeSetOnMapAria", { place: name })}
              onClick={() => pick(which)}
            >
              {t(place ? "setup.placeMove" : "settings.placeSetOnMap")}
            </button>
          ) : null}
          {place && onShow ? (
            <button
              type="button"
              className="text-button"
              aria-label={t("settings.placeShowAria", { place: name })}
              onClick={() => onShow(place)}
            >
              {t("settings.placeShow")}
            </button>
          ) : null}
          {place ? (
            <button
              type="button"
              className="text-button"
              aria-label={t(custom ? "settings.placeDeleteAria" : "settings.placeRemoveAria", { place: name })}
              onClick={(event) => {
                keepFocusInList(event.currentTarget);
                onSaid({ key: remove(), place: custom ? { name: which.name } : which });
              }}
            >
              {t(custom ? "settings.placeDelete" : "settings.placeRemove")}
            </button>
          ) : null}
        </span>
      </li>
    );
  };

  return (
    <>
      <ul role="list" className="place-list">
        {row("home", "home")}
        {row("work", "work")}
        {customPlaces.map((place) => row(place.id, place))}
      </ul>
      {customPlaces.length < CUSTOM_PLACES_MAX ? (
        <div className="button-row">
          <button
            type="button"
            className="secondary-button"
            data-setup-pick={inSetup ? "custom" : undefined}
            onClick={() => pick("custom")}
          >
            {addLabel}
          </button>
        </div>
      ) : (
        <p className="detail-hint">{t("error.placesFullHint", { max: CUSTOM_PLACES_MAX })}</p>
      )}
      {children}
      {/* Says what Remove and Delete did, also to screen readers. */}
      <p className="detail-hint" role="status">
        {said ? t(said.key, { place: nameOf(said.place) }) : ""}
      </p>
    </>
  );
}
