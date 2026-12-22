"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usernameOf } from "@/lib/accounts";
import { useAlertSettings } from "@/lib/alerts/client";
import {
  CUSTOM_PLACES_MAX,
  removeCustomPlace,
  savePlace,
  useThemeChoice,
  type LocationAnswer,
  type PlaceName,
} from "@/lib/device-storage";
import type { LocationStatus } from "@/lib/use-my-position";
import { AlertsSettings } from "./alerts-settings";
import { useDemo } from "./demo-context";
import { BellIcon, CheckIcon, LocateIcon, PersonIcon, PinOutlineIcon, PlaceIcon, ThemeIcon } from "./icons";
import { useLayout } from "@/lib/layout";
import { useBackStep } from "@/lib/use-back-layers";
import { keepFocusInList } from "@/lib/focus";
import type { MessageKey, Values } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import { SettingsDialog, type SettingsProps } from "./settings-dialog";
import { THEME_LABEL, ThemeChoice } from "./theme-choice";

// The setup: light or dark, account, location, saved places and alerts, one
// step at a time. Light or dark comes first, so the rest already shows in it.
// It opens by itself once, after the terms are agreed, and again from
// Settings ("Open setup"). It sits over the live map, which it steps away
// from to show the person where they are and to let them place their home,
// work and other places. Nothing here is sent anywhere that the same choice
// in Settings or on the map wouldn't send: each step uses the same code.

type Step = "theme" | "account" | "location" | "places" | "alerts" | "done";

const STEP_NAME: Record<Exclude<Step, "done">, MessageKey> = {
  theme: "setup.stepTheme",
  account: "setup.stepAccount",
  location: "setup.stepLocation",
  places: "setup.stepPlaces",
  alerts: "setup.stepAlerts",
};

// A line of text a step shows later: its key and values, never the finished
// words, so it changes with the language.
type Line = { key: MessageKey; values?: Values } | null;

// The steps' icons in the sidebar (tablets and desktop), as in Settings.
const STEP_ICON: Record<Exclude<Step, "done">, ReactNode> = {
  theme: <ThemeIcon />,
  account: <PersonIcon />,
  location: <LocateIcon />,
  places: <PinOutlineIcon />,
  alerts: <BellIcon />,
};

// "keep": a saved account carries on as it is.
type AccountChoice = "anonymous" | "login" | "create" | "keep";

// Where location stands, for the Location step. problem: why the last "Show
// where I am" here couldn't show the dot on the map.
export type SetupLocation = {
  status: LocationStatus;
  answer: LocationAnswer | null | undefined;
  problem: "outside" | "demo" | null;
};

type Props = {
  // For Log in and Save account, which are Settings' own views. null when
  // ICEPik isn't connected to its database.
  settings: SettingsProps | null;
  location: SetupLocation;
  // Ask for location if needed, then show the dot on the map (map-app.tsx).
  onShowLocation: () => void;
  // "Not now": remembered, so the map doesn't ask by itself.
  onDeclineLocation: () => void;
  // Choose a place on the map; the setup comes back when it's saved.
  onPickPlace: (name: PlaceName | "custom") => void;
  onFinish: () => void;
};

export function SetupScreen({ settings, location, onShowLocation, onDeclineLocation, onPickPlace, onFinish }: Props) {
  const { t } = useT();
  const demo = useDemo();
  const compact = useLayout() === "phone";
  // The demo has no alerts.
  const steps: Step[] = demo
    ? ["theme", "account", "location", "places", "done"]
    : ["theme", "account", "location", "places", "alerts", "done"];
  const [step, setStep] = useState<Step>("theme");
  // The account step's choices, or Log in or Save account in its place.
  const [accountView, setAccountView] = useState<"choose" | "save" | "login">("choose");
  const at = steps.indexOf(step);
  // Done isn't counted as a step.
  const total = steps.length - 1;

  // Each step starts at the top, with its heading focused, so keyboard users
  // carry on from the top and screen readers read it. Not when the setup
  // first opens: the dialog takes focus then, and its name is read.
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      return;
    }
    document.querySelector('.modal-layer[data-kind="setup"] .modal')?.scrollTo(0, 0);
    document.querySelector('.modal-layer[data-kind="setup"] .split-pane')?.scrollTo(0, 0);
    document.querySelector('.modal-layer[data-kind="setup"]')?.scrollTo(0, 0);
    if (accountView !== "choose") return;
    document.querySelector<HTMLElement>("[data-setup-heading]")?.focus({ preventScroll: true });
  }, [step, accountView]);

  const go = (next: Step) => {
    setAccountView("choose");
    setStep(next);
  };
  const next = () => go(steps[Math.min(at + 1, steps.length - 1)]);
  const back = () => go(steps[Math.max(at - 1, 0)]);
  // Back (the phone's or the browser's) goes a step back, like the step's
  // own Back button; from the first step it closes the setup.
  useBackStep("setup", at > 0 && accountView === "choose", back);

  // Log in and Save account: Settings' views, with their own buttons.
  if (step === "account" && accountView !== "choose" && settings) {
    return (
      <SettingsDialog
        {...settings}
        start={accountView}
        onExit={(done) => (done ? next() : setAccountView("choose"))}
      />
    );
  }

  const progress =
    step === "done" ? null : (
      <div className="setup-progress">
        <p>
          {t("setup.progress", { n: at + 1, total, name: t(STEP_NAME[step]) })}
        </p>
        <ol className="setup-bar" aria-hidden="true">
          {steps.slice(0, total).map((name, i) => (
            <li key={name} data-state={i < at ? "done" : i === at ? "now" : undefined} />
          ))}
        </ol>
      </div>
    );

  const content = (
    <>
      {step === "theme" ? <ThemeStep onNext={next} /> : null}
      {step === "account" ? (
        <AccountStep settings={settings} onChoose={(view) => setAccountView(view)} onBack={back} onNext={next} />
      ) : null}
      {step === "location" ? (
        <LocationStep
          location={location}
          onShowLocation={onShowLocation}
          onDecline={() => {
            onDeclineLocation();
            next();
          }}
          onBack={back}
          onNext={next}
        />
      ) : null}
      {step === "places" && settings ? (
        <PlacesStep settings={settings} onPickPlace={onPickPlace} onBack={back} onNext={next} />
      ) : null}
      {step === "places" && !settings ? (
        <NotConnected title={t("setup.notConnectedPlaces")} onBack={back} onNext={next} />
      ) : null}
      {step === "alerts" && settings ? <AlertsStep settings={settings} onBack={back} onNext={next} /> : null}
      {step === "alerts" && !settings ? <NotConnected title={t("setup.notConnectedAlerts")} onBack={back} onNext={next} /> : null}
      {step === "done" ? (
        <DoneStep settings={settings} location={location} onBack={back} onFinish={onFinish} />
      ) : null}
    </>
  );

  if (compact) {
    return (
      <div className="settings setup split" data-layout="compact">
        {progress}
        {content}
      </div>
    );
  }

  // Tablets and desktop: the steps down a sidebar, as Settings' sections
  // are, with the one you're on lit and a tick on each one done. Only a
  // picture of where you are: Back and Next move between the steps.
  return (
    <div className="settings setup split" data-layout="wide">
      <div className="split-aside">
        <ol className="setup-steps" aria-label={t("setup.stepsAria")}>
          {steps.slice(0, total).map((name, i) => {
            const state = step === "done" || i < at ? "done" : i === at ? "now" : "next";
            return (
              <li key={name} className="setup-step" data-state={state} aria-current={state === "now" ? "step" : undefined}>
                <span className="icon-chip">
                  {state === "done" ? <CheckIcon /> : STEP_ICON[name as Exclude<Step, "done">]}
                </span>
                <span>
                  {t(STEP_NAME[name as Exclude<Step, "done">])}
                  {state === "done" ? <span className="visually-hidden"> {t("setup.stepDone")}</span> : null}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="split-pane">
        {progress}
        {content}
      </div>
    </div>
  );
}

// The step's heading: it takes focus when the step opens.
function StepHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 id="setup-step-title" data-setup-heading tabIndex={-1}>
      {children}
    </h3>
  );
}

// Back and Next, pinned to the bottom of the dialog.
function StepButtons({
  onBack,
  onNext,
  nextLabel,
  nextDescribedBy,
}: {
  onBack?: () => void;
  onNext: () => void;
  nextLabel?: MessageKey;
  nextDescribedBy?: string;
}) {
  const { t } = useT();
  return (
    <div className="form-actions sticky-actions setup-actions">
      {onBack ? (
        <button type="button" className="secondary-button" onClick={onBack}>
          {t("setup.back")}
        </button>
      ) : null}
      <button type="button" className="primary-button" onClick={onNext} aria-describedby={nextDescribedBy}>
        {t(nextLabel ?? "setup.next")}
      </button>
    </div>
  );
}

function NotConnected({ title, onBack, onNext }: { title: string; onBack: () => void; onNext: () => void }) {
  const { t } = useT();
  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{title}</StepHeading>
        <p>{t("error.notConnected")}</p>
      </section>
      <StepButtons onBack={onBack} onNext={onNext} />
    </>
  );
}

// --- Light or dark -------------------------------------------------------

function ThemeStep({ onNext }: { onNext: () => void }) {
  const { t } = useT();
  const hint = useId();
  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{t("setup.themeHeading")}</StepHeading>
        <p id={hint}>{t("theme.hint")}</p>
        <ThemeChoice labelledBy="setup-step-title" describedBy={hint} />
      </section>
      <StepButtons onNext={onNext} />
    </>
  );
}

// --- Account -------------------------------------------------------------

const ACCOUNT_OPTIONS: Record<AccountChoice, { label: MessageKey; hint: MessageKey; risks: MessageKey[] }> = {
  anonymous: {
    label: "setup.anonymousLabel",
    hint: "setup.anonymousHint",
    risks: [
      "setup.anonymousRisk1",
      "setup.anonymousRisk2",
    ],
  },
  login: {
    label: "setup.loginLabel",
    hint: "setup.loginHint",
    risks: [
      "setup.loginRisk1",
      "setup.loginRisk2",
      "setup.loginRisk3",
    ],
  },
  create: {
    label: "setup.createLabel",
    hint: "setup.createHint",
    risks: [
      "setup.createRisk1",
      "setup.createRisk2",
      "setup.createRisk3",
      "setup.createRisk4",
    ],
  },
  keep: {
    label: "setup.keepLabel",
    hint: "setup.keepHint",
    risks: [
      "setup.keepRisk1",
      "setup.keepRisk2",
    ],
  },
};

function AccountStep({
  settings,
  onChoose,
  onBack,
  onNext,
}: {
  settings: SettingsProps | null;
  onChoose: (view: "save" | "login") => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t, tr } = useT();
  const user = settings?.user ?? null;
  const username = usernameOf(user);
  const options: AccountChoice[] = username ? ["keep", "login"] : ["anonymous", "login", "create"];
  const [choice, setChoice] = useState<AccountChoice>(options[0]);
  const [message, setMessage] = useState<Line>(null);
  const name = useId();
  const risksId = useId();
  const messageId = useId();
  // Save account needs this device's anonymous account, which is created a
  // moment after the terms are agreed.
  const waiting = choice === "create" && !user;

  // A choice that isn't offered any more (the account was saved meanwhile).
  const chosen = options.includes(choice) ? choice : options[0];

  function carryOn() {
    setMessage(null);
    if (!settings && chosen !== "anonymous" && chosen !== "keep") {
      return setMessage({ key: "error.setupNotConnected" });
    }
    if (waiting) return setMessage({ key: "error.setupAccountNotReady" });
    if (chosen === "create") return onChoose("save");
    if (chosen === "login") return onChoose("login");
    onNext();
  }

  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{t("setup.accountHeading")}</StepHeading>
        {username ? (
          <p>
            {tr(
              "setup.accountLoggedIn",
              { username },
              { user: (chunks) => <strong translate="no">{chunks}</strong> },
            )}
          </p>
        ) : (
          <p>{t("setup.accountNoNeed")}</p>
        )}
        <fieldset className="setup-choices">
          <legend className="visually-hidden">{t("setup.accountLegend")}</legend>
          {options.map((option) => (
            <label key={option} className="choice setup-choice">
              <input
                type="radio"
                name={name}
                value={option}
                checked={chosen === option}
                onChange={() => {
                  setChoice(option);
                  setMessage(null);
                }}
                aria-describedby={chosen === option ? risksId : undefined}
              />
              <span className="choice-label">{t(ACCOUNT_OPTIONS[option].label)}</span>
              <span className="choice-hint">{t(ACCOUNT_OPTIONS[option].hint)}</span>
            </label>
          ))}
        </fieldset>
        <div id={risksId}>
          <h4 className="setup-risk-title">{t("setup.riskTitle", { choice: t(ACCOUNT_OPTIONS[chosen].label) })}</h4>
          <ul className="warning-list">
            {ACCOUNT_OPTIONS[chosen].risks.map((risk) => (
              <li key={risk}>{t(risk)}</li>
            ))}
            {chosen === "login" && user?.is_anonymous ? (
              <li>{t("setup.loginUnsavedRisk")}</li>
            ) : null}
          </ul>
        </div>
        <p id={messageId} className="detail-hint" role="status">
          {message ? t(message.key, message.values) : ""}
        </p>
      </section>
      <StepButtons
        onBack={onBack}
        onNext={carryOn}
        nextLabel={chosen === "login" ? "setup.continueLogin" : chosen === "create" ? "setup.continueSave" : "setup.next"}
        nextDescribedBy={message ? messageId : undefined}
      />
    </>
  );
}

// --- Location ------------------------------------------------------------

function LocationStep({
  location,
  onShowLocation,
  onDecline,
  onBack,
  onNext,
}: {
  location: SetupLocation;
  onShowLocation: () => void;
  onDecline: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useT();
  const demo = useDemo();
  const { status, answer, problem } = location;
  const busy = status === "asking" || status === "finding";
  const on = status === "on";
  // Nothing answered yet: Next is "Not now", and remembered as that.
  const unanswered = !on && !busy && status !== "denied" && status !== "unavailable" && answer === null;

  let state: string;
  if (status === "asking") state = t("setup.locationAsking");
  else if (status === "finding") state = t("setup.locationFinding");
  else if (on && problem === "outside") state = t("error.setupOutside");
  else if (on && problem === "demo") state = t("setup.locationOnDemo");
  else if (on) state = t("setup.locationOn");
  else if (status === "denied")
    state = t("error.setupLocationBlocked");
  else if (status === "unavailable") state = t("error.locationUnavailable");
  else if (answer === "declined") state = t("setup.locationDeclined");
  else state = "";

  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{t("setup.locationHeading")}</StepHeading>
        <p>{t("setup.locationIntro")}</p>
        <div>
          <h4 className="setup-risk-title">{t("setup.locationRiskTitle")}</h4>
          <ul className="warning-list">
            <li>{t("setup.locationRisk1")}</li>
            <li>{t("setup.locationRisk2")}</li>
            <li>{t("setup.locationRisk3")}</li>
            <li>{t("setup.locationRisk4")}</li>
          </ul>
        </div>
        <p className="detail-hint">
          {demo ? t("setup.locationHintDemo") : t("setup.locationHint")}
        </p>
        <div className="button-row">
          <button
            type="button"
            className="primary-button"
            data-setup-location
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) onShowLocation();
            }}
          >
            {on ? t("setup.showMeAgain") : t("setup.showWhereIAm")}
          </button>
        </div>
        <p className="detail-hint setup-status" role="status">
          {state}
        </p>
      </section>
      <StepButtons onBack={onBack} onNext={unanswered ? onDecline : onNext} nextLabel={unanswered ? "setup.notNow" : "setup.next"} />
    </>
  );
}

// --- Places --------------------------------------------------------------

function PlacesStep({
  settings,
  onPickPlace,
  onBack,
  onNext,
}: {
  settings: SettingsProps;
  onPickPlace: (name: PlaceName | "custom") => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useT();
  const { places, customPlaces } = settings;
  const demo = useDemo();
  const [status, setStatus] = useState<Line>(null);

  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{t("setup.placesHeading")}</StepHeading>
        <p>{demo ? t("setup.placesIntroDemo") : t("setup.placesIntro")}</p>
        <div className="setup-note">
          <h4>{t("setup.placesNoteTitle")}</h4>
          <p>{demo ? t("setup.placesNoteDemo") : t("setup.placesNote")}</p>
        </div>
        <ul className="place-list">
          {(["home", "work"] as const).map((name) => {
            const place = places[name];
            const label = t(name === "home" ? "place.home" : "place.work");
            return (
              <li key={name} className="place-row">
                <span className="place-icon">
                  <PlaceIcon name={name} />
                </span>
                <span className="row-text">
                  <span className="row-address">{label}</span>
                  <span className="row-meta">{place ? t("setup.placeSaved") : t("setup.placeNotSet")}</span>
                </span>
                <span className="place-actions">
                  <button
                    type="button"
                    className="text-button"
                    data-setup-pick={name}
                    aria-label={place ? t("setup.placeMoveAria", { place: label }) : t("setup.placeSetOnMapAria", { place: label })}
                    onClick={() => onPickPlace(name)}
                  >
                    {place ? t("setup.placeMove") : t("setup.placeSetOnMap")}
                  </button>
                  {place ? (
                    <button
                      type="button"
                      className="text-button"
                      aria-label={t("setup.placeRemoveAria", { place: label })}
                      onClick={(event) => {
                        keepFocusInList(event.currentTarget);
                        setStatus(
                          savePlace(name, null)
                            ? { key: "setup.placeRemoved", values: { place: label } }
                            : { key: "error.placeRemoveBlocked", values: { place: label } },
                        );
                      }}
                    >
                      {t("setup.placeRemove")}
                    </button>
                  ) : null}
                </span>
              </li>
            );
          })}
          {customPlaces.map((place) => {
            const name = place.name || t("place.custom");
            return (
              <li key={place.id} className="place-row">
                <span className="place-icon">
                  <PlaceIcon name="custom" />
                </span>
                <span className="row-text">
                  <span className="row-address">{name}</span>
                  <span className="row-meta">{t("setup.customSaved")}</span>
                </span>
                <span className="place-actions">
                  <button
                    type="button"
                    className="text-button"
                    aria-label={t("setup.customDeleteAria", { place: name })}
                    onClick={(event) => {
                      keepFocusInList(event.currentTarget);
                      setStatus(
                        removeCustomPlace(place.id)
                          ? { key: "setup.customDeleted", values: { place: name } }
                          : { key: "error.placeDeleteBlocked", values: { place: name } },
                      );
                    }}
                  >
                    {t("setup.customDelete")}
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
        {customPlaces.length < CUSTOM_PLACES_MAX ? (
          <div className="button-row">
            <button
              type="button"
              className="secondary-button"
              data-setup-pick="custom"
              onClick={() => onPickPlace("custom")}
            >
              {t("setup.addPlace")}
            </button>
          </div>
        ) : (
          <p className="detail-hint">
            {t("error.placesFullHint", { max: CUSTOM_PLACES_MAX })}
          </p>
        )}
        <p className="detail-hint">{t("setup.placesHint")}</p>
        {/* Says what Remove and Delete did, also to screen readers. */}
        <p className="detail-hint" role="status">
          {status ? t(status.key, status.values) : ""}
        </p>
      </section>
      <StepButtons onBack={onBack} onNext={onNext} />
    </>
  );
}

// --- Alerts --------------------------------------------------------------

function AlertsStep({ settings, onBack, onNext }: { settings: SettingsProps; onBack: () => void; onNext: () => void }) {
  const { t } = useT();
  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{t("setup.alertsHeading")}</StepHeading>
        <p>{t("setup.alertsIntro")}</p>
      </section>
      <AlertsSettings places={settings.places} customPlaces={settings.customPlaces} />
      <StepButtons onBack={onBack} onNext={onNext} />
    </>
  );
}

// --- Done ----------------------------------------------------------------

function DoneStep({
  settings,
  location,
  onBack,
  onFinish,
}: {
  settings: SettingsProps | null;
  location: SetupLocation;
  onBack: () => void;
  onFinish: () => void;
}) {
  const { t, tp } = useT();
  const demo = useDemo();
  const alerts = useAlertSettings();
  const themeChoice = useThemeChoice();
  const username = usernameOf(settings?.user ?? null);
  const placeCount =
    (settings?.places.home ? 1 : 0) + (settings?.places.work ? 1 : 0) + (settings?.customPlaces.length ?? 0);

  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{t("setup.doneHeading")}</StepHeading>
        <dl className="setup-summary">
          <div>
            <dt>{t("setup.doneTheme")}</dt>
            <dd>{t(THEME_LABEL[themeChoice])}</dd>
          </div>
          <div>
            <dt>{t("setup.doneAccount")}</dt>
            <dd>{username ? t("setup.doneAccountSaved", { username }) : t("setup.doneAccountAnonymous")}</dd>
          </div>
          <div>
            <dt>{t("setup.doneLocation")}</dt>
            <dd>{location.status === "on" ? t("setup.doneLocationOn") : t("setup.doneLocationOff")}</dd>
          </div>
          <div>
            <dt>{t("setup.donePlaces")}</dt>
            <dd>{placeCount === 0 ? t("setup.donePlacesNone") : tp("setup.donePlacesCount", placeCount)}</dd>
          </div>
          {demo ? null : (
            <div>
              <dt>{t("setup.doneAlerts")}</dt>
              <dd>{alerts.on ? t("setup.doneAlertsOn") : t("setup.doneAlertsOff")}</dd>
            </div>
          )}
        </dl>
        <p>{t("setup.doneFooter")}</p>
      </section>
      <StepButtons onBack={onBack} onNext={onFinish} nextLabel="setup.doneButton" />
    </>
  );
}
