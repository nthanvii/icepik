"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps, type RefObject } from "react";
import { errorKey, type ErrorCode } from "@/lib/errors";
import { t as translateNow } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import { isPhone } from "@/lib/layout";
import { loadPinCheck, ROAD_RANGE_M } from "@/lib/pin-check";
import type { SnapResult } from "@/lib/pinnable";
import { useUnits } from "@/lib/units";
import { msg, type Notices } from "@/lib/use-notices";
import { KeepApart } from "./broken-part";
import { ReportForm } from "./dialogs";
import { DETAIL_ZOOM, mapPadding } from "./free-map";
import { CloseIcon } from "./icons";
import { loadServiceArea } from "./map-files";
import { shortPlaceName } from "./map-pins";
import type { OpenCard } from "./open-card";
import type { Picking, PlaceChoice } from "./place-choice";
import type { Search, SearchSnapshot } from "./search-box";
import type { SearchedPlace } from "./searched-place";
import type { MapApi, MapView, Point } from "./sightings-map";

const SNAP_FAILED: Record<Extract<SnapResult, { ok: false }>["reason"], ErrorCode> = {
  "none-nearby": "spotNone",
  unavailable: "spotCheckFailed",
  outside: "outsideServiceArea",
};

// What the screen looked like when "Submit a report" was tapped. Cancel puts
// it back. Kept in memory only.
type Before = {
  view: MapView | null;
  card: OpenCard;
  panelOpen: boolean | null;
  search: SearchSnapshot;
};

export type Reporting = ReturnType<typeof useReport>;

// A report, from "Submit a report" to its end: choosing the spot on the map or
// taking the one searched for, checking it, moving the pin, and Cancel.
export function useReport({
  mapApi,
  picking,
  setPicking,
  search,
  openCard,
  setCard,
  panelOpen,
  setPanelOpen,
  otherOpen,
  onNotice,
  onNoticeOver,
  focusMap,
  focusAfter,
}: {
  mapApi: RefObject<MapApi | null>;
  // Shared with saved places.
  picking: Picking;
  setPicking: (picking: Picking) => void;
  search: Search;
  openCard: OpenCard;
  setCard: (card: OpenCard) => void;
  panelOpen: boolean | null;
  setPanelOpen: (open: boolean | null) => void;
  // A dialog is open, or a place is being named.
  otherOpen: boolean;
  onNotice: Notices["show"];
  // What was wrong with the last spot or place isn't true any more.
  onNoticeOver: Notices["over"];
  focusMap: () => void;
  // Where focus goes when the dialog closes.
  focusAfter: (selector: string) => void;
}) {
  const units = useUnits();
  const [draft, setDraft] = useState<Point | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  // At a searched place: its name, and the pinnable spot nearest it (where
  // the pin goes back to from the form's search icon).
  const [searched, setSearched] = useState<{ label: string; spot: Point } | null>(null);
  // A spot is being checked before the pin goes there.
  const [checking, setChecking] = useState(false);
  // Only the latest check may place the pin.
  const checkSeq = useRef(0);
  const before = useRef<Before | null>(null);
  // Cancel's map view, put back once the rest of the screen is.
  const viewToRestore = useRef<MapView | null>(null);
  const [restoreTick, setRestoreTick] = useState(0);
  // Whether the form has anything entered, and whether its report may be on
  // the map although posting it failed (report-form.tsx).
  const typed = useRef(false);
  const maybePosted = useRef(false);
  const setTyped = useCallback((entered: boolean, maybe = false) => {
    typed.current = entered;
    maybePosted.current = maybe;
  }, []);
  // While the report is being posted, Close, Escape and Back don't close it.
  const [busy, setBusy] = useState(false);

  const dropCheck = useCallback(() => {
    checkSeq.current++;
    setChecking(false);
  }, []);

  // The report is over (posted, or the person went to a sighting near it):
  // leave everything where it is now. Every way out of the form ends here.
  // toOwn: the person went to a report of their own.
  const end = useCallback((toOwn = false) => {
    dropCheck();
    onNoticeOver("spot", "searched-place");
    // Whoever goes to the report itself sees that it is there.
    if (maybePosted.current && !toOwn) onNotice(msg("notice.maybeNotPosted"), "report");
    before.current = null;
    setPicking(null);
    setDraft(null);
    setFormOpen(false);
    setSearched(null);
  }, [dropCheck, setPicking, onNotice, onNoticeOver]);

  // Cancel, in any of its forms (the form's Cancel and close buttons, the
  // banner's Cancel, Escape): nothing is sent, and the map, the search and the
  // pins go back to how they were before "Submit a report" was tapped.
  const { restore: restoreSearch } = search;
  const cancel = useCallback(() => {
    const back = before.current;
    // Focus goes back to "Submit a report", not to a card Cancel brings back.
    if (document.querySelector('.modal-layer[data-kind="report"]:not([hidden])')) {
      focusAfter(".report-button");
    } else if (document.activeElement?.closest(".pick-banner")) {
      // The banner and its focused Cancel button go away.
      window.requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(".report-button:not([inert])")?.focus(),
      );
    }
    end();
    if (!back) return;
    setCard(back.card);
    setPanelOpen(back.panelOpen);
    restoreSearch(back.search);
    // The map moves back after this state has rendered, so nothing that
    // reacts to it (a restored search moves the map) can move it again.
    viewToRestore.current = back.view;
    setRestoreTick((tick) => tick + 1);
  }, [end, focusAfter, setCard, setPanelOpen, restoreSearch]);

  // React runs the map's own effects before this one, so the view is last.
  useEffect(() => {
    const view = viewToRestore.current;
    viewToRestore.current = null;
    if (view) mapApi.current?.restoreView(view);
  }, [restoreTick, mapApi]);

  // The screen as it is now, for a spot check that finishes after it changed.
  const latest = useRef({ place: search.place, picking, otherOpen, formOpen });
  useEffect(() => {
    latest.current = { place: search.place, picking, otherOpen, formOpen };
  });

  function begin() {
    search.stop();
    onNoticeOver("spot", "searched-place");
    // Remember the screen as it is now, for Cancel.
    before.current = {
      view: mapApi.current?.view() ?? null,
      card: openCard,
      panelOpen,
      search: search.snapshot(),
    };
    // A place was searched for, and the search box still shows it (text typed
    // since then, without choosing a result, doesn't count): start there.
    if (search.shownPlace) return void beginAt(search.shownPlace);
    setCard(null);
    setDraft(null);
    setFormOpen(false);
    setPicking("report");
    if (isPhone()) setPanelOpen(false);
    // The button goes away: the map takes focus, ready for Enter.
    focusMap();
  }

  // The pinnable spot nearest a point: on land, near a road or path, on the
  // grid pins are rounded to. The map first shows the point in detail.
  // "refused": there's no such spot (the notice says why). "stale": a newer
  // placement or Cancel overtook this check.
  // isCurrent: whether the screen is still the one the check was for, once it
  // has finished (a check can take a few seconds on a slow connection).
  // about: whether the point is the place searched for, or a spot tapped.
  async function check(
    point: Point,
    isCurrent: () => boolean,
    about: "searched-place" | "spot",
  ): Promise<Point | "refused" | "stale"> {
    const seq = ++checkSeq.current;
    setChecking(true);
    onNoticeOver("spot", "searched-place");
    let result: SnapResult;
    try {
      const [inArea, { anySpotIn, snapToPinnable }] = await Promise.all([loadServiceArea(), loadPinCheck()]);
      if (seq !== checkSeq.current) return "stale";
      // Outside the places ICE works: say so before showing the spot in
      // detail or reading any map data for it.
      if (!anySpotIn(point, inArea)) {
        result = { ok: false, reason: "outside" };
      } else {
        await mapApi.current?.focusSpot(point, mapPadding(), DETAIL_ZOOM);
        if (seq !== checkSeq.current) return "stale";
        result = await snapToPinnable(point, { inArea });
      }
    } catch {
      result = { ok: false, reason: "unavailable" };
    }
    if (seq !== checkSeq.current) return "stale";
    setChecking(false);
    if (!isCurrent()) return "stale";
    if (result.ok) return result.spot;
    onNotice(msg(errorKey(SNAP_FAILED[result.reason]), { distance: units.distance(ROAD_RANGE_M) }), about);
    return "refused";
  }

  // A whole city or area is too vague for a pin. One where ICE doesn't work:
  // say that, not "search inside it".
  async function sayTooLarge(place: SearchedPlace) {
    const outside = await Promise.all([loadServiceArea(), loadPinCheck()])
      .then(([inArea, { anySpotIn }]) => !anySpotIn(place, inArea))
      .catch(() => false);
    onNotice(msg(outside ? "error.outsideServiceArea" : "error.largeArea"), "searched-place");
  }

  // "Submit a report" with a place searched for: the form opens at once, with
  // the pin on the pinnable spot nearest that place, never on the place itself.
  async function beginAt(place: SearchedPlace) {
    if (place.large) {
      before.current = null;
      return sayTooLarge(place);
    }
    // Dropped if, meanwhile, the search changed, a dialog opened or another
    // spot is being chosen.
    const spot = await check(place, () => {
      const now = latest.current;
      return now.place === place && !now.otherOpen && !now.picking && !now.formOpen;
    }, "searched-place");
    if (spot === "stale") {
      before.current = null;
      return;
    }
    if (spot === "refused") {
      // Nothing was placed: the map goes back to how it was too.
      const view = before.current?.view;
      before.current = null;
      if (view) mapApi.current?.restoreView(view);
      return;
    }
    setCard(null);
    if (isPhone()) setPanelOpen(false);
    setSearched({ label: place.label, spot });
    setDraft(spot);
    setPicking(null);
    setFormOpen(true);
  }

  // The pin goes back to where it was: a new object, so the map moves its
  // marker back after a drag.
  const putPinBack = () => setDraft((current) => (current ? { ...current } : current));

  // A tap, a drop or Enter while choosing the spot.
  async function placePin(point: Point) {
    const spot = await check(point, () => latest.current.picking === "report", "spot");
    if (spot === "stale") return;
    if (spot === "refused") return putPinBack();
    setDraft(spot);
  }

  // A search result chosen while the map waits for the spot: the pin goes to
  // the pinnable spot nearest it, as when the search came first. The form
  // still opens only with "Use this spot".
  async function takeSearched(place: SearchedPlace) {
    // Whatever spot was still being checked, this one counts now.
    dropCheck();
    if (place.large) return sayTooLarge(place);
    const spot = await check(
      place,
      () => latest.current.picking === "report" && latest.current.place === place,
      "searched-place",
    );
    if (spot === "stale" || spot === "refused") return;
    setSearched({ label: place.label, spot });
    setDraft(spot);
  }

  // The form's search icon: the pin goes back to the spot found for the
  // searched place.
  function returnToSearched() {
    if (!searched) return;
    dropCheck();
    setDraft(searched.spot);
  }

  function useSpot() {
    setPicking(null);
    setFormOpen(true);
  }

  // The banner's Cancel or "Back to the form", and Escape. Moving the pin of
  // an open report goes back to the form without using a new spot: a check
  // still running for it is dropped.
  function leaveMap() {
    if (!formOpen) return cancel();
    dropCheck();
    putPinBack();
    setPicking(null);
  }

  return {
    draft,
    searched,
    checking,
    formOpen,
    // The form is on screen, not aside while its pin is moved.
    shown: formOpen && draft !== null && picking !== "report",
    // The spot near a searched place is being checked, with nothing of the
    // report on screen yet.
    starting: checking && !picking && !formOpen,
    busy,
    setBusy,
    setTyped,
    begin,
    end,
    cancel,
    placePin,
    takeSearched,
    takeSpot: useSpot,
    leaveMap,
    movePin: () => setPicking("report"),
    returnToSearched,
    // Something entered isn't thrown away without asking.
    mayDiscard: () =>
      !typed.current || window.confirm(translateNow(maybePosted.current ? "report.closeUnsure" : "report.discard")),
  };
}

// While a spot is chosen on the map, for a report, home, work or a new place.
export function PickBanner({
  picking,
  report,
  places,
  keyHint,
  onLeave,
}: {
  picking: Exclude<Picking, null>;
  report: Reporting;
  places: PlaceChoice;
  // The map has keyboard focus: say to press Enter.
  keyHint: boolean;
  onLeave: () => void;
}) {
  const { t } = useT();
  const forReport = picking === "report";
  const homeOrWork = picking === "home" || picking === "work" ? picking : null;
  const { waiting } = places;
  return (
    <div className="pick-banner">
      {/* Also the description of the map while it waits for a spot. */}
      <p id="pick-help" role="status">
        {forReport
          ? report.checking
            ? t("pick.hint.reportChecking")
            : report.draft
              ? t("pick.hint.reportDrag")
              : t("pick.hint.reportTap")
          : picking === "custom"
            ? t("pick.hint.custom")
            : waiting
              ? t(picking === "home" ? "pick.hint.goesAtHome" : "pick.hint.goesAtWork", {
                  name: shortPlaceName(waiting.label),
                })
              : t(picking === "home" ? "pick.hint.home" : "pick.hint.work")}
        <span className="visually-hidden"> {t("pick.keyboardHelp")}</span>
      </p>
      {keyHint ? (
        <p className="pick-key-hint" aria-hidden="true">
          {forReport ? t("pick.keyHintReport") : t("pick.keyHintPlace")}
        </p>
      ) : null}
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onLeave}>
          {forReport && report.formOpen ? t("pick.backToForm") : t("pick.cancel")}
        </button>
        {forReport && report.draft ? (
          <button type="button" className="primary-button" disabled={report.checking} onClick={report.takeSpot}>
            {t("pick.useSpot")}
          </button>
        ) : null}
        {homeOrWork && waiting ? (
          <button
            type="button"
            className="primary-button"
            onClick={() => places.saveHomeOrWork(homeOrWork, waiting)}
          >
            {t(homeOrWork === "home" ? "pick.save.home" : "pick.save.work")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

type FormProps = ComponentProps<typeof ReportForm>;

// The form, over the map. Hidden, its state kept, while its pin is moved.
export function ReportDialog({
  report,
  aside,
  isStrayPress,
  ...form
}: {
  report: Reporting;
  aside: boolean;
  isStrayPress: FormProps["isStrayPress"];
} & Pick<
  FormProps,
  "sightings" | "myPosts" | "now" | "onSent" | "onPosted" | "onMaybeNotPosted" | "onRefused" | "lastSentRef" | "findReport" | "photoAccess" | "onPhotoOpen" | "onShowSighting"
>) {
  const { t } = useT();
  const { draft, searched } = report;
  if (!report.formOpen || !draft) return null;
  return (
    <div className="modal-layer" data-kind="report" role="presentation" hidden={aside}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="report-title" tabIndex={-1}>
        <header className="modal-head">
          <h2 id="report-title">{t("report.modalTitle")}</h2>
          <button
            type="button"
            className="icon-button"
            onClick={(event) => {
              if (!isStrayPress(event)) report.cancel();
            }}
            disabled={report.busy}
            aria-label={t("report.close")}
            title={t("report.closeTitle")}
            aria-keyshortcuts="Escape"
          >
            <CloseIcon />
          </button>
        </header>
        <KeepApart
          onBroken={() => {
            // What was typed is gone, and nothing is being sent any more.
            report.setTyped(false);
            report.setBusy(false);
          }}
        >
          <ReportForm
            {...form}
            point={draft}
            searched={
              searched
                ? {
                    label: searched.label,
                    spot: searched.spot,
                    moved: draft.lat !== searched.spot.lat || draft.lng !== searched.spot.lng,
                    onReturn: report.returnToSearched,
                  }
                : null
            }
            onMoveSpot={report.movePin}
            onCancel={report.cancel}
            onTyped={report.setTyped}
            onBusy={report.setBusy}
            hidden={aside}
            isStrayPress={isStrayPress}
          />
        </KeepApart>
      </section>
    </div>
  );
}
