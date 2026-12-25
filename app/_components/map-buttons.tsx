"use client";

import type { RefObject } from "react";
import { useFlag, type Flag } from "@/lib/flag";
import { useT } from "@/lib/i18n/react";
import { MinusIcon, PlusIcon } from "./icons";
import type { MapApi } from "./sightings-map";

// "Submit a report". On phones only its + while the map moves (`roaming`).
export function ReportButton({
  roaming,
  checking,
  inert,
  onClick,
}: {
  roaming: Flag;
  // Starting at a searched place: the spot near it is being checked (Escape
  // stops it).
  checking: boolean;
  inert: boolean;
  onClick: () => void;
}) {
  const { t, tr } = useT();
  const small = useFlag(roaming) && !checking;
  return (
    <button
      type="button"
      className="report-button"
      data-small={small || undefined}
      onClick={onClick}
      aria-busy={checking || undefined}
      inert={inert}
    >
      <PlusIcon />
      <span className="report-label">
        <span>
          {checking
            ? tr("map.report.checking", {}, { sr: (chunks) => <span className="visually-hidden">{chunks}</span> })
            : t("map.report.start")}
        </span>
      </span>
    </button>
  );
}

// On phones + and − stay out of the way until they're needed: a tap on the map
// shows them for a while (`shown`, globals.css). A pinch does the same, but not
// everyone can make one (WCAG 2.5.1).
export function ZoomButtons({
  shown,
  keepShown,
  onUse,
  mapApi,
}: {
  shown: Flag;
  keepShown: boolean;
  onUse: () => void;
  mapApi: RefObject<MapApi | null>;
}) {
  const { t } = useT();
  const inSight = useFlag(shown) || keepShown;
  return (
    <div className="map-control-group" data-shown={inSight || undefined} onPointerDown={onUse}>
      <button
        type="button"
        className="map-control"
        aria-label={t("map.controls.zoomIn")}
        title={t("map.controls.zoomIn")}
        onClick={() => mapApi.current?.zoomIn()}
      >
        <PlusIcon />
      </button>
      <button
        type="button"
        className="map-control"
        aria-label={t("map.controls.zoomOut")}
        title={t("map.controls.zoomOut")}
        onClick={() => mapApi.current?.zoomOut()}
      >
        <MinusIcon />
      </button>
    </div>
  );
}
