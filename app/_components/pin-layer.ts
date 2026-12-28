import * as L from "leaflet";
import type { Sighting } from "@/lib/sightings";
import { clusterMarkup, clusterSightings, clusterTitle, pinMarkup, pinTitle } from "./map-pins";

// The sightings on the map: pins, and numbered circles for those that would
// lie on top of each other. A marker stays the same element for as long as its
// sightings are on the map, and only what is different about it is drawn
// again, so keyboard focus stays on it, and other sightings that come or go
// don't end a press on it.

type Drawn = {
  marker: L.Marker;
  members: Sighting[];
  // What it was last drawn as.
  selected: boolean;
  language: unknown;
  html: string;
};

// A tap, Enter or Space on a pin or a circle.
type Actions = {
  onPin: (sighting: Sighting) => void;
  // zoom: the one they lie too close together at.
  onCluster: (members: Sighting[], zoom: number) => void;
  // The marker drawn in this element has got focus.
  onFocus: (element: HTMLElement) => void;
};

export function createPinLayer(map: L.Map, { onPin, onCluster, onFocus }: Actions) {
  const layer = L.layerGroup().addTo(map);
  let groupedAt = map.getZoom();
  let drawn = new Map<string, Drawn>();
  // Whether the markers have their names yet (nameAll).
  let named = false;

  // What the mouse shows and screen readers say.
  function name({ marker, members }: Drawn) {
    if (named) marker.getElement()?.setAttribute("title", titleOf(members));
  }

  function create(members: Sighting[], language: unknown): Drawn {
    const marker = L.marker([members[0].lat, members[0].lng], {
      icon: iconOf(members, false),
      // Leaflet doesn't know how large a pin is drawn (iconOf), nor what lies
      // over the map: onFocus brings it into view.
      autoPanOnFocus: false,
    });
    const entry: Drawn = { marker, members, selected: false, language, html: htmlOf(members, false) };
    const open = () => (entry.members.length > 1 ? onCluster(entry.members, groupedAt) : onPin(entry.members[0]));
    marker.on("click", open);
    // Not by way of a click: once the map was dragged, Leaflet drops a click
    // that didn't start with a press.
    marker.on("keydown", ({ originalEvent }) => {
      if (originalEvent.key !== "Enter" && originalEvent.key !== " ") return;
      originalEvent.preventDefault();
      open();
    });
    marker.addTo(layer);
    const element = marker.getElement()!;
    element.addEventListener("focus", () => onFocus(element));
    // Like the report list, a pin tells screen readers whether it is selected.
    if (members.length === 1) element.setAttribute("aria-pressed", "false");
    name(entry);
    return entry;
  }

  function update(entry: Drawn, members: Sighting[], selected: boolean, language: unknown) {
    const same = entry.members.every((sighting, i) => sighting === members[i]);
    if (same && entry.selected === selected && entry.language === language) return;
    const { marker } = entry;
    marker.setLatLng([members[0].lat, members[0].lng]);
    const html = htmlOf(members, selected);
    if (html !== entry.html) marker.setIcon(iconOf(members, selected));
    if (selected !== entry.selected) {
      marker.getElement()?.setAttribute("aria-pressed", String(selected));
      marker.setZIndexOffset(selected ? 1000 : 0);
    }
    Object.assign(entry, { members, selected, language, html });
    name(entry);
  }

  // zoom: where the map last came to rest, null while it is where it opened.
  // Not where it is now: in the middle of a flight or with two fingers on it,
  // that would group them for a zoom it is about to leave.
  // language: titles are texts, so they are made again when it changes.
  function draw(sightings: Sighting[], selectedId: string | null, zoom: number | null, language: unknown) {
    if (zoom !== null) groupedAt = zoom;
    // The selected pin is always drawn on its own, on top.
    const selected = sightings.find((s) => s.id === selectedId);
    const groups = clusterSightings(
      sightings.filter((s) => s !== selected),
      (lat, lng) => map.project([lat, lng], groupedAt),
    ).map(({ members }) => members);
    if (selected) groups.push([selected]);

    const before = drawn;
    drawn = new Map();
    for (const members of groups) {
      const key = members.map((s) => s.id).join();
      const entry = before.get(key) ?? create(members, language);
      update(entry, members, members[0] === selected, language);
      drawn.set(key, entry);
      before.delete(key);
    }

    // These sightings are gone from the map, or are in another group now.
    for (const { marker, members } of before.values()) {
      const focused = marker.getElement() === document.activeElement;
      layer.removeLayer(marker);
      if (!focused) continue;
      // Focus goes along into a group that has them all, or else to the map.
      const next = [...drawn.values()].find((other) => members.every(({ id }) => other.members.some((s) => s.id === id)));
      (next?.marker.getElement() ?? map.getContainer()).focus({ preventScroll: true });
    }
  }

  // The first names come right after the first picture of the pins: making the
  // browser's first number, plural or list format takes a slow phone about
  // 90 ms, and the pins would wait for it.
  function nameAll() {
    named = true;
    drawn.forEach(name);
  }

  return { draw, nameAll };
}

const titleOf = (members: Sighting[]) => (members.length > 1 ? clusterTitle(members) : pinTitle(members[0]));
const htmlOf = (members: Sighting[], selected: boolean) =>
  members.length > 1 ? clusterMarkup(members) : pinMarkup(members[0], selected);

function iconOf(members: Sighting[], selected: boolean) {
  const className = members.length > 1 ? "cluster-icon" : selected ? "pin-icon pin-active" : "pin-icon";
  // The pin is drawn and sized in CSS (.pin), so it scales with the UI.
  return L.divIcon({ className, html: htmlOf(members, selected), iconSize: [0, 0] });
}
