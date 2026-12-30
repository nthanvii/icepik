"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  alertSupport,
  useAlertSupport,
  disableAlerts,
  keepsLastSpot,
  enableAlerts,
  prepareAlerts,
  releaseAlerts,
  showTestAlert,
  updateAlertSettings,
  useAlertSettings,
  type AlertResult,
} from "@/lib/alerts/client";
import { alertText, METERS_PER_MILE } from "@/lib/alerts/strings";
import type { MessageKey } from "@/lib/i18n/core";
import { formatList } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";
import { ALERT_DISTANCES_MI, MAX_ALERT_PLACES } from "@/lib/push-cells";
import { useUnits } from "@/lib/units";
import { useLocationAnswer, type CustomPlace, type SavedPlaces } from "@/lib/device-storage";
import { Captcha, captchaEnabled } from "./captcha";
import { SwitchRow } from "./switch-row";

// Why alerts went off by themselves.
const REASON_TEXT = { blocked: "reasonBlocked", expired: "reasonExpired", "no-places": "reasonNoPlaces" } as const;

// The release of the worker waits one tick, so React's double mount in
// development (mount, unmount, mount) doesn't unregister a worker that the
// second mount just registered.
let releaseTimer: ReturnType<typeof setTimeout> | undefined;

// In the setup, one page at a time (setup-screen.tsx). Without a page, as in
// Settings, everything shows.
export type AlertsPage = "ask" | "places" | "distance" | "warn" | "on" | "options";

type Row = { id: string; label: string; set: boolean };

// The Alerts section of Settings, on / only. Opening it registers the service worker (so the
// tap that turns alerts on can subscribe at once); leaving it with alerts
// off removes the worker again.
//
// Settings (settings-dialog.tsx) puts the section's name and what alerts do
// above it. The setup's Alerts step (setup-screen.tsx) puts each page's
// heading above it; once alerts are on it offers a test alert.
export function AlertsSettings({
  places,
  customPlaces,
  page,
  roomy = false,
}: {
  places: SavedPlaces;
  customPlaces: CustomPlace[];
  page?: AlertsPage;
  // The setup on tablets and desktop: the distance beside the places, and what alerts
  // show under "Alerts are on".
  roomy?: boolean;
}) {
  const inSetup = page !== undefined;
  const here: (AlertsPage | undefined)[] = [page];
  if (roomy && (page === "ask" || page === "places")) here.push("distance");
  if (roomy && page === "on") here.push("options");
  const shows = (...pages: AlertsPage[]) => !page || pages.some((name) => here.includes(name));
  const settings = useAlertSettings();
  const location = useLocationAnswer();
  // The hint of the last-opened option says so when there is no spot.
  const [keepsSpot, setKeepsSpot] = useState(false);
  const findsSpot = location === "granted" || location === "unavailable" || (settings.lastLocation && keepsSpot);
  useEffect(() => {
    let cancelled = false;
    void keepsLastSpot().then((keeps) => {
      if (!cancelled) setKeepsSpot(keeps);
    });
    return () => {
      cancelled = true;
    };
  }, [location, settings.lastLocation]);
  const support = useAlertSupport();
  const [ready, setReady] = useState(false);
  // The warning's box: unticked each time the screen opens.
  const [understood, setUnderstood] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [captchaBroken, setCaptchaBroken] = useState(false);
  const [captchaTry, setCaptchaTry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmLast, setConfirmLast] = useState(false);
  // What the last action did, read from a polite live region: a message key,
  // shown in the current language. In the setup, only on the page where it was
  // done, or on the ones that may come next because of it.
  const [said, setSaid] = useState<{ key: MessageKey | null; pages: (AlertsPage | undefined)[] }>({ key: null, pages: [] });
  const setStatus = (key: MessageKey | null, ...next: AlertsPage[]) => setSaid({ key, pages: [page, ...next] });
  // The security check has finished: the wait for it is over.
  const waited = said.key === "alerts.captchaWait" && token !== null;
  const status = said.pages.includes(page) && !waited ? said.key : null;
  const { t, tr } = useT();
  const units = useUnits();
  const needsId = useId();
  // The heading of alerts off or on, or what says that they are blocked.
  const stateHeading = useRef<HTMLHeadingElement & HTMLParagraphElement>(null);
  const lastHeading = useRef<HTMLHeadingElement>(null);
  const lastSwitch = useRef<HTMLInputElement>(null);

  // The worker has to be there before the tap. It goes when alerts are turned
  // off, or when Alerts is left in another tab, and it can't come without a
  // connection: so again after each of these, and after a tap without it.
  const [tries, setTries] = useState(0);
  const { on } = settings;
  useEffect(() => {
    clearTimeout(releaseTimer);
    const stop = new AbortController();
    const { signal } = stop;
    const prepare = () => {
      if (support !== "ok" || document.visibilityState === "hidden") return;
      void prepareAlerts().then((ok) => {
        if (!signal.aborted) setReady(ok);
      });
    };
    prepare();
    document.addEventListener("visibilitychange", prepare, { signal });
    window.addEventListener("online", prepare, { signal });
    return () => {
      stop.abort();
      setReady(false);
      releaseTimer = setTimeout(() => void releaseAlerts(), 0);
    };
  }, [support, on, tries]);

  // After alerts turn on or off, or are blocked, the button that was used is
  // gone: focus moves to the heading of the new state, once it has rendered.
  const focusState = () => setTimeout(() => stateHeading.current?.focus({ preventScroll: true }), 50);

  useEffect(() => {
    if (confirmLast) lastHeading.current?.focus({ preventScroll: true });
  }, [confirmLast]);
  // The switch takes the place of its warning, and the focus.
  const closeConfirm = () => {
    setConfirmLast(false);
    requestAnimationFrame(() => lastSwitch.current?.focus());
  };

  const rows: Row[] = [
    { id: "home", label: t("place.home"), set: Boolean(places.home) },
    { id: "work", label: t("place.work"), set: Boolean(places.work) },
    ...customPlaces.map((place) => ({ id: place.id, label: place.name || t("place.custom"), set: true })),
  ];
  const existing = new Set(rows.filter((row) => row.set).map((row) => row.id));
  const watched = settings.placeIds.filter((id) => existing.has(id));
  const full = watched.length >= MAX_ALERT_PLACES;
  const anySaved = rows.some((row) => row.set);

  async function change(patch: Parameters<typeof updateAlertSettings>[0]) {
    const result = await updateAlertSettings(patch);
    setStatus(result.status);
    return result;
  }

  function togglePlace(id: string, on: boolean) {
    void change({ placeIds: on ? [...watched, id] : watched.filter((other) => other !== id) });
  }

  // Called straight from the click: on iPhones enableAlerts() has to run
  // before anything that waits, so nothing here awaits first.
  function turnOn() {
    if (busy) return;
    setStatus(null);
    const refusedFirst = !understood || watched.length === 0;
    if (!refusedFirst && captchaEnabled && !token) {
      // A check that couldn't load is loaded again.
      if (captchaBroken) {
        setCaptchaBroken(false);
        setCaptchaTry((count) => count + 1);
      }
      return setStatus("alerts.captchaWait");
    }
    setBusy(true);
    let pending: Promise<AlertResult>;
    try {
      pending = enableAlerts(captchaEnabled ? token : "", understood);
    } catch {
      setBusy(false);
      return;
    }
    void pending.then((result) => {
      setBusy(false);
      setStatus(result.status);
      // "Block" in the browser's question.
      if (result.ok || alertSupport() !== "ok") focusState();
      if (result.status === "alerts.notReady" || result.status === "alerts.subscribeFailed") setTries((count) => count + 1);
      if (!result.ok && captchaEnabled) {
        // A token works once.
        setToken(null);
        setCaptchaReset((count) => count + 1);
      }
    });
  }

  function turnOff() {
    if (busy) return;
    setBusy(true);
    void disableAlerts().then(() => {
      setBusy(false);
      focusState();
      setUnderstood(false);
      // Off, the setup shows the first page, or the one that just turned them on.
      setStatus("alerts.turnedOff", "ask", "warn");
    });
  }

  function test() {
    if (testing) return;
    setTesting(true);
    setStatus(null);
    void showTestAlert().then((result) => {
      setTesting(false);
      setStatus(result.status);
    });
  }

  const needs = [
    watched.length === 0 ? alertText("needPlaceItem") : null,
    !understood ? alertText("needBoxItem") : null,
    captchaEnabled && understood && !token ? alertText("needCheckItem") : null,
    !ready ? alertText("needReadyItem") : null,
  ].filter((item): item is string => item !== null);
  // Not `disabled`: a tap with something missing says what, in the live region.
  const blocked = needs.length > 0 || busy;

  // Side by side in the setup on tablets and desktop, each with its own heading. Alone,
  // the setup's heading says what it is, and the section has no name: the step's
  // own section has that one.
  const beside = roomy && shows("distance") && support === "ok" && anySaved;
  const titled = !inSetup || beside;

  const placesToWatch =
    shows("ask", "places") && support === "ok" && (!inSetup || anySaved) ? (
      <section className="settings-section" aria-labelledby={titled ? "alerts-places-title" : undefined}>
        {titled ? <h3 id="alerts-places-title">{alertText("placesHeading")}</h3> : null}
        {rows.map((row) => {
          const on = watched.includes(row.id);
          const tooMany = !on && full && row.set;
          const reason = !row.set ? alertText("placeNotSet") : tooMany ? alertText("tooManyPlaces") : null;
          return (
            <SwitchRow
              key={row.id}
              id={`alert-place-${row.id}`}
              label={row.label}
              hint={reason}
              checked={on}
              disabled={!row.set || tooMany}
              onChange={(next) => togglePlace(row.id, next)}
            />
          );
        })}
        {!anySaved ? <p className="detail-hint">{alertText("noSavedPlaces")}</p> : null}
      </section>
    ) : null;

  const nearMe = (
    <SwitchRow
      id="near-me"
      label={alertText("nearMeLabel")}
      hint={alertText("nearMeHint")}
      checked={settings.nearMeInApp}
      onChange={(on) => void change({ nearMeInApp: on })}
    />
  );

  const distance = shows("distance") ? (
    <section
      className="settings-section"
      aria-labelledby={beside ? "alert-distance-title" : inSetup ? undefined : "settings-pane-title"}
    >
      {beside ? <h3 id="alert-distance-title">{t("setup.alertsDistanceHeading")}</h3> : null}
      {/* A slider with three stops: its position is the index in
        ALERT_DISTANCES_MI (1, 2, 5), so the steps are equal. */}
      <div className="choice-group">
        <label htmlFor="alert-distance">
          {tr(
            "alerts.distanceLegendValue",
            { distance: units.short(settings.distanceMiles * METERS_PER_MILE) },
            { value: (c) => <strong>{c}</strong> },
          )}
        </label>
        <input
          id="alert-distance"
          type="range"
          min={0}
          max={ALERT_DISTANCES_MI.length - 1}
          step={1}
          value={Math.max(0, ALERT_DISTANCES_MI.indexOf(settings.distanceMiles))}
          aria-valuetext={units.within(settings.distanceMiles * METERS_PER_MILE)}
          aria-describedby="alert-distance-note"
          onChange={(event) => void change({ distanceMiles: ALERT_DISTANCES_MI[Number(event.target.value)] })}
          style={{ width: "100%", minHeight: "2.75rem", accentColor: "var(--blue-strong)" }}
        />
        <div className="switch-row" style={{ minHeight: 0 }} aria-hidden="true">
          {ALERT_DISTANCES_MI.map((miles) => (
            <span key={miles}>{units.short(miles * METERS_PER_MILE)}</span>
          ))}
        </div>
      </div>
      <p id="alert-distance-note" className="detail-hint">
        {alertText("distanceNote")}
      </p>

      {beside ? null : nearMe}
    </section>
  ) : null;

  const wentOff = settings.on ? null : settings.turnedOffReason;
  const intro = [
    wentOff ? (
      <p key="reason" className="detail-hint">
        {alertText(REASON_TEXT[wentOff])}
      </p>
    ) : null,
    page === "ask" && !settings.on ? <p key="what">{alertText("whatAlertsDo")}</p> : null,
    inSetup && !anySaved ? <p key="places">{alertText("noSavedPlacesSetup")}</p> : null,
  ].filter((part) => part && support === "ok");

  return (
    <>
      {shows("ask", "places") && intro.length ? <section className="settings-section">{intro}</section> : null}
      {beside ? (
        <div className="setup-columns">
          {placesToWatch}
          {distance}
          {nearMe}
        </div>
      ) : (
        <>
          {inSetup ? placesToWatch : null}
          {distance}
        </>
      )}

      {shows("ask", "warn") && support === "not-configured" ? (
        <section className="settings-section">
          <p>{alertText("notConfigured")}</p>
        </section>
      ) : null}
      {shows("ask", "warn") && support === "install-ios" ? (
        <section className="settings-section">
          <p>{alertText("installIntro")}</p>
          <ol className="steps">
            <li>{alertText("installStep1")}</li>
            <li>{alertText("installStep2")}</li>
            <li>{alertText("installStep3")}</li>
          </ol>
        </section>
      ) : null}
      {shows("ask", "warn") && support === "ios-too-old" ? (
        <section className="settings-section">
          <p>{alertText("iosTooOld")}</p>
        </section>
      ) : null}
      {shows("ask", "warn") && support === "unsupported" ? (
        <section className="settings-section">
          <p>{alertText("unsupported")}</p>
        </section>
      ) : null}
      {shows("ask", "warn") && support === "blocked" ? (
        <section className="settings-section">
          <p ref={stateHeading} tabIndex={-1}>
            {alertText("blockedHelp")}
          </p>
        </section>
      ) : null}

      {inSetup ? null : placesToWatch}

      {shows("warn") && support === "ok" && !settings.on ? (
        <section className="settings-section" aria-labelledby={inSetup ? undefined : "alerts-warning-title"}>
          {inSetup ? null : (
            <h3 id="alerts-warning-title" ref={stateHeading} tabIndex={-1}>
              {alertText("warningHeading")}
            </h3>
          )}
          {inSetup ? (
            // The same words, in the same order, grouped by what they are about.
            <>
              <div className="setup-warning">
                <h4>{t("setup.alertsWarnServer")}</h4>
                <p>{alertText("warning1")}</p>
                <p>{alertText("warning2")}</p>
              </div>
              <div className="setup-warning">
                <h4>{t("setup.alertsWarnOthers")}</h4>
                <p>{alertText("warning3")}</p>
                <p>{alertText("warning4")}</p>
              </div>
              <div className="setup-warning">
                <h4>{t("setup.alertsWarnOff")}</h4>
                <p>{alertText("warning5")}</p>
                <p>{alertText("warning6")}</p>
              </div>
            </>
          ) : (
            <>
              <p>{alertText("warning1")}</p>
              <p>{alertText("warning2")}</p>
              <p>{alertText("warning3")}</p>
              <p>{alertText("warning4")}</p>
              <p>{alertText("warning5")}</p>
              <p>{alertText("warning6")}</p>
            </>
          )}
          <label className="switch-row">
            <span className="switch-label">{alertText("understoodLabel")}</span>
            <input
              type="checkbox"
              checked={understood}
              onChange={(event) => {
                setUnderstood(event.target.checked);
                if (!event.target.checked) setToken(null);
              }}
            />
          </label>
          {/* Only now, so looking at this screen doesn't contact the check. */}
          {captchaEnabled && understood ? (
            <Captcha
              key={captchaTry}
              action="alerts"
              onToken={(next) => {
                setToken(next);
                if (next) setCaptchaBroken(false);
              }}
              onError={() => setCaptchaBroken(true)}
              resetKey={captchaReset}
            />
          ) : null}
          {captchaBroken ? <p className="form-error">{alertText("captchaFailed")}</p> : null}
          <div className="button-row">
            <button
              type="button"
              className="primary-button"
              aria-disabled={blocked || undefined}
              aria-describedby={needsId}
              onClick={turnOn}
            >
              {busy ? alertText("turningOn") : alertText("turnOn")}
            </button>
          </div>
          <p id={needsId} className="detail-hint">
            {needs.length ? t("alerts.needsList", { items: formatList(needs, "unit") }) : alertText("readyToTurnOn")}
          </p>
        </section>
      ) : null}

      {shows("on", "options") && support === "ok" && settings.on ? (
        <section className="settings-section" aria-labelledby={inSetup ? undefined : "alerts-on-title"}>
          {inSetup ? null : (
            <h3 id="alerts-on-title" ref={stateHeading} tabIndex={-1}>
              {alertText("alertsAreOn")}
            </h3>
          )}
          {shows("on") ? (
            <>
              <p>{alertText("thirtyDays")}</p>
              <div className="button-row">
                {/* Not `disabled` while it works, here and for the test: focus stays on it. */}
                <button type="button" className="secondary-button" onClick={turnOff} aria-disabled={busy || undefined}>
                  {busy ? alertText("turningOff") : alertText("turnOff")}
                </button>
              </div>
            </>
          ) : null}
          {shows("options") && !(inSetup && confirmLast) ? (
            <SwitchRow
              id="details"
              label={alertText("detailsLabel")}
              hint={alertText("detailsHint")}
              checked={settings.showDetails}
              onChange={(on) => void change({ showDetails: on })}
            />
          ) : null}
          {!shows("options") ? null : confirmLast ? (
            <div role="group" aria-labelledby="last-title">
              <h3 id="last-title" ref={lastHeading} tabIndex={-1}>
                {alertText("lastHeading")}
              </h3>
              <p>{alertText("lastWarning")}</p>
              <div className="button-row">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    closeConfirm();
                    void change({ lastLocation: true });
                  }}
                >
                  {alertText("lastConfirm")}
                </button>
                <button type="button" className="secondary-button" onClick={closeConfirm}>
                  {alertText("lastCancel")}
                </button>
              </div>
            </div>
          ) : (
            <SwitchRow
              ref={lastSwitch}
              id="last"
              label={alertText("lastLabel")}
              hint={alertText(findsSpot ? "lastHint" : "lastHintNoLocation")}
              checked={settings.lastLocation}
              onChange={(on) => {
                if (on) setConfirmLast(true);
                else void change({ lastLocation: false });
              }}
            />
          )}
        </section>
      ) : null}

      {page === "on" && support === "ok" && settings.on ? (
        <section className="settings-section" aria-labelledby="alerts-test-title">
          <h3 id="alerts-test-title">{alertText("testHeading")}</h3>
          <p className="detail-hint">{alertText("testIntro")}</p>
          <div className="button-row">
            <button type="button" className="secondary-button" onClick={test} aria-disabled={testing || undefined}>
              {alertText("testButton")}
            </button>
          </div>
        </section>
      ) : null}

      {/* What the last action did, also for screen readers. */}
      <p className="detail-hint" role="status" aria-live="polite">
        {status ? t(status) : ""}
      </p>
    </>
  );
}
