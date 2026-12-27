"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { useT } from "@/lib/i18n/react";
import { canAskForLocation, useMyPosition } from "@/lib/use-my-position";
import { msg, type Notices } from "@/lib/use-notices";
import { DEMO_AREA } from "./demo-context";
import { mapPadding } from "./free-map";
import { loadServiceArea } from "./map-files";
import type { MapApi, Point } from "./sightings-map";

// Whether the map goes to a point (lib/service-area.ts). Yes when that can't be
// found out.
const isCovered = (point: Point) =>
  loadServiceArea()
    .then((inArea) => inArea(point))
    .catch(() => true);

// How close the map flies in when the person's location first arrives: a city.
const CITY_ZOOM = 13;
// The setup's location step shows the person where they are: the label over
// the blue dot, and how long the map shows it before the setup comes back.
const LOCATION_PREVIEW_MS = 6000;

// Whether the setup's "Show where I am" is still on screen. If not, the person
// went on while the position or the covered places were loading.
const setupAtLocation = () =>
  document.querySelector('.modal-layer[data-kind="setup"]:not([hidden]) [data-setup-location]') !== null;

export type MyLocation = ReturnType<typeof useMyLocation>;

// The person's position on the map: going there the first time it is known,
// with the re-center button, and for the setup's "Show where I am".
export function useMyLocation({
  demo,
  mapApi,
  setupOpen,
  busy,
  onNotice,
  focusAfter,
  focusInside,
}: {
  demo: boolean;
  mapApi: RefObject<MapApi | null>;
  // While the setup is open, its location step asks for location, not the map.
  setupOpen: boolean;
  // The person is looking at something: the map stays there.
  busy: boolean;
  onNotice: Notices["show"];
  // Where focus goes when the dialog closes, and when it shows again.
  focusAfter: (selector: string) => void;
  focusInside: (selector: string) => void;
}) {
  const me = useMyPosition(setupOpen, noPosition);
  // Center on the person's first position once, unless they're already
  // looking at something else; and after the re-center button, once it's known.
  const centered = useRef(false);
  const centerNext = useRef(false);
  // The setup steps aside while the map shows the person where they are.
  const [preview, setPreview] = useState<"moving" | "shown" | null>(null);
  // "Show where I am" in the setup is waiting for the position.
  const previewWanted = useRef(false);
  const previewPoint = useRef<Point | null>(null);
  // The pointer is over the banner, or the keyboard is in it: the setup
  // waits, so there's time to read and act.
  const [held, setHeld] = useState(false);
  // Why "Show where I am" couldn't show the dot on the map.
  const [problem, setProblem] = useState<"outside" | "demo" | null>(null);

  // The setup's "Show where I am": ask for the position if it isn't known yet,
  // then show it on the map (startPreview).
  function showForSetup() {
    setProblem(null);
    if (me.position) return void startPreview(me.position);
    previewWanted.current = true;
    me.locate();
  }

  // The setup steps aside, the map centers on the person, and the blue dot
  // pops out with "This is your location". Then the setup comes back.
  async function startPreview(position: Point) {
    if (!(await isCovered(position))) return setProblem("outside");
    // The demo stays on its sample sightings (DEMO_AREA).
    const [[south, west], [north, east]] = DEMO_AREA;
    const inDemo =
      position.lat >= south && position.lat <= north && position.lng >= west && position.lng <= east;
    if (demo && !inDemo) return setProblem("demo");
    if (!setupAtLocation()) return;
    centered.current = true;
    previewPoint.current = position;
    // The banner's button takes focus while the setup is away.
    focusAfter(".pick-banner .primary-button");
    setHeld(false);
    setPreview("moving");
  }

  // Back to the setup, where "Show where I am" was.
  const endPreview = useCallback(() => {
    focusInside("[data-setup-location]");
    previewPoint.current = null;
    setHeld(false);
    setPreview(null);
  }, [focusInside]);

  // Once the banner is on screen (the map is measured around it), center the
  // map on the person, then show the label.
  useEffect(() => {
    if (preview !== "moving") return;
    let gone = false;
    const frame = window.requestAnimationFrame(() => {
      const point = previewPoint.current;
      if (!point || !mapApi.current) return;
      void mapApi.current.centerOn(point, mapPadding(), 15).then(() => {
        if (!gone) setPreview("shown");
      });
    });
    return () => {
      gone = true;
      window.cancelAnimationFrame(frame);
    };
  }, [preview, mapApi]);

  // The setup comes back by itself a few seconds after the label shows,
  // unless the pointer or the keyboard is in the banner.
  useEffect(() => {
    if (preview !== "shown" || held) return;
    const timer = window.setTimeout(endPreview, LOCATION_PREVIEW_MS);
    return () => window.clearTimeout(timer);
  }, [preview, held, endPreview]);

  // covered: false somewhere the map doesn't go (lib/service-area.ts), where
  // it stays put.
  const onPosition = useEffectEvent((position: Point, covered: boolean) => {
    if (!mapApi.current) return;
    const forSetup = previewWanted.current;
    previewWanted.current = false;
    if (forSetup && setupAtLocation()) {
      // Found for the setup's "Show where I am".
      centered.current = true;
      void startPreview(position);
    } else if (centerNext.current) {
      centerNext.current = false;
      centered.current = true;
      if (covered) mapApi.current.centerOn(position, mapPadding(), 15);
      else onNotice(msg("error.locationOutside"));
    } else if (!centered.current) {
      // The first position: from the whole country, fly to the person's city.
      // Not in the demo, which stays on its sample sightings.
      centered.current = true;
      if (!busy && !mapApi.current.moved() && covered && !demo)
        mapApi.current.centerOn(position, mapPadding(), CITY_ZOOM);
    }
  });
  useEffect(() => {
    const position = me.position;
    // The screen can change while this waits, so it is looked at afterwards.
    if (position) void isCovered(position).then((covered) => onPosition(position, covered));
  }, [me.position]);

  // The person's position can't be known. If the re-center button waits for
  // it: say why. The setup's Location step says it itself.
  function noPosition(why: "denied" | "unavailable") {
    previewWanted.current = false;
    if (!centerNext.current) return;
    centerNext.current = false;
    onNotice(msg(why === "denied" ? "error.locationDenied" : "error.locationUnavailable"), "location");
  }

  // The re-center button.
  async function center() {
    const position = me.position;
    if (position) {
      if (!(await isCovered(position))) return onNotice(msg("error.locationOutside"));
      return mapApi.current?.centerOn(position, mapPadding(), 15);
    }
    if (me.status === "denied" && !(await canAskForLocation())) return onNotice(msg("error.locationDenied"), "location");
    centerNext.current = true;
    // Asks first if the browser hasn't been allowed; the line says why.
    me.locate();
  }

  return {
    position: me.position,
    status: me.status,
    decline: me.decline,
    center,
    problem,
    forgetProblem: () => setProblem(null),
    showForSetup,
    preview,
    endPreview,
    holdPreview: setHeld,
  };
}

// While the setup is away and the map shows the person where they are.
export function LocationBanner({ me }: { me: MyLocation }) {
  const { t } = useT();
  return (
    <div
      className="pick-banner"
      onPointerEnter={() => me.holdPreview(true)}
      onPointerLeave={() => me.holdPreview(false)}
      onFocus={(event) => {
        if ((event.target as HTMLElement).matches(":focus-visible")) me.holdPreview(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) me.holdPreview(false);
      }}
    >
      <p role="status">{me.preview === "moving" ? t("preview.moving") : t("preview.shown")}</p>
      <div className="form-actions">
        <button type="button" className="primary-button" onClick={me.endPreview}>
          {t("preview.back")}
        </button>
      </div>
    </div>
  );
}
