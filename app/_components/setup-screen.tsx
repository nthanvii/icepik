"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usernameOf } from "@/lib/accounts";
import { useAlertSettings, useAlertSupport } from "@/lib/alerts/client";
import {
  CUSTOM_PLACES_MAX,
  removeCustomPlace,
  savePlace,
  useThemeChoice,
  type LocationAnswer,
  type PlaceName,
} from "@/lib/device-storage";
import type { LocationStatus } from "@/lib/use-my-position";
import { AlertsSettings, type AlertsPage } from "./alerts-settings";
import { useDemo } from "./demo-context";
import { ArrowIcon, BellIcon, CheckIcon, GlobeIcon, LocateIcon, PersonIcon, PinOutlineIcon, PlaceIcon, PlusIcon, ThemeIcon } from "./icons";
import { useLayout } from "@/lib/layout";
import { useBackStep } from "@/lib/use-back-layers";
import { keepFocusInList } from "@/lib/focus";
import type { MessageKey, Values } from "@/lib/i18n/core";
import { languageInfo } from "@/lib/i18n/languages";
import { useT } from "@/lib/i18n/react";
import { SettingsDialog, type SettingsProps } from "./settings-dialog";
import { ALERT_SQUARE_M, ONE_MILE_M } from "@/lib/geo";
import { useUnits } from "@/lib/units";
import { LanguageChoice } from "./language-choice";
import { THEME_LABEL, ThemeChoice } from "./theme-choice";

// The setup: language, light or dark, account, location, saved places and
// alerts, one step at a time. A long step has short pages, so a phone shows
// each whole: nobody has to scroll to find what to do or what a choice can
// reveal. The language comes first, then light or dark, so the rest already shows in them.
// It opens by itself once, after the terms are agreed, and again from
// Settings ("Open setup"). It sits over the live map, which it steps away
// from to show the person where they are and to let them place their home,
// work and other places. Nothing here is sent anywhere that the same choice
// in Settings or on the map wouldn't send: each step uses the same code.

type Step = "language" | "theme" | "account" | "location" | "places" | "alerts" | "done";

const STEP_NAME: Record<Exclude<Step, "done">, MessageKey> = {
  language: "setup.stepLanguage",
  theme: "setup.stepTheme",
  account: "setup.stepAccount",
  location: "setup.stepLocation",
  places: "setup.stepPlaces",
  alerts: "setup.stepAlerts",
};

// The pages of the longer steps, each about one thing. A step opens on its
// first one.
//   account: choose, then what can go wrong with that choice (risks).
//   places: what is kept where (note), then the places (list).
//   alerts: what they do and the places to watch (ask), the distance, then
//     every warning and turning them on (warn). Once on: a test (on), and
//     what alerts show (options).
// Tablets and desktop have room to show two of these as one page (ROOMY).
type Page = "choose" | "risks" | "note" | "list" | AlertsPage;
type Screen = { step: Step; page?: Page };

const FIRST_PAGE: Partial<Record<Step, Page>> = { account: "choose", places: "note" };

// There, the page that shows this one too.
const ROOMY: Partial<Record<Page, Page>> = { risks: "choose", list: "note", options: "on" };

// The page to show: turning alerts on or off changes which of theirs there
// are, and so does the layout.
function pageOf({ step, page = FIRST_PAGE[step] }: Screen, on: boolean, roomy: boolean): Page | undefined {
  if (step !== "alerts") return (roomy && page && ROOMY[page]) || page;
  if (page === "distance" && roomy) return on ? "places" : "ask";
  if (page === "distance") return page;
  if (!on) return page === "warn" ? page : "ask";
  if (page === "ask" || page === "places") return "places";
  return page === "options" && !roomy ? page : "on";
}

// The pages of the alerts step, in order. Without a saved place, or on a
// phone that can't show alerts, only the distance for notices inside ICEPik
// is left to choose. Once on, a first visit skips what was just chosen.
function alertsPages(on: boolean, canTurnOn: boolean, justTurnedOn: boolean, roomy: boolean): AlertsPage[] {
  if (on && justTurnedOn) return roomy ? ["on"] : ["on", "options"];
  if (on) return roomy ? ["on", "places"] : ["on", "places", "distance", "options"];
  const choices: AlertsPage[] = roomy ? ["ask"] : ["ask", "distance"];
  return canTurnOn ? [...choices, "warn"] : choices;
}

// A line of text a step shows later: its key and values, never the finished
// words, so it changes with the language.
type Line = { key: MessageKey; values?: Values } | null;

// The steps' icons in the sidebar (tablets and desktop), as in Settings.
const STEP_ICON: Record<Exclude<Step, "done">, ReactNode> = {
  language: <GlobeIcon />,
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
  // Ask for location if needed, then show the dot on the map (my-location.tsx).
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
  const roomy = !compact;
  // The demo has no alerts.
  const steps: Step[] = demo
    ? ["language", "theme", "account", "location", "places", "done"]
    : ["language", "theme", "account", "location", "places", "alerts", "done"];
  // Every screen on the way here, the one you're on last: Back returns to it.
  const [trail, setTrail] = useState<Screen[]>([{ step: "language" }]);
  const alertsOn = useAlertSettings().on;
  const support = useAlertSupport();
  const shown = (screen: Screen) => pageOf(screen, alertsOn, roomy);
  const { step } = trail[trail.length - 1];
  const page = shown(trail[trail.length - 1]);
  // The account step's choices, or Log in or Save account in its place.
  const [accountView, setAccountView] = useState<"choose" | "save" | "login">("choose");
  // Kept here: Back from Log in or Save account returns to the same choice.
  const [accountChoice, setAccountChoice] = useState<AccountChoice | null>(null);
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
  }, [step, page, accountView]);

  const open = (screen: Screen) => {
    setAccountView("choose");
    setTrail((now) => [...now, screen]);
  };
  const next = () => {
    const to = steps[Math.min(at + 1, steps.length - 1)];
    open({ step: to, page: to === "alerts" ? (alertsOn ? "on" : "ask") : undefined });
  };
  const back = () => {
    // Past any screen that would show the same again (alerts were just turned
    // on: the pages that led there are now "Alerts are on").
    let to = trail.length - 2;
    while (to > 0 && trail[to].step === step && shown(trail[to]) === page) to--;
    setTrail(trail.slice(0, Math.max(to, 0) + 1));
  };
  // Back (the phone's or the browser's) goes a screen back, like the step's
  // own Back button; from the first step it closes the setup.
  useBackStep("setup", at > 0 && accountView === "choose", back);

  // Log in and Save account: Settings' views, with their own buttons.
  if (step === "account" && accountView !== "choose" && settings) {
    return (
      <SettingsDialog
        {...settings}
        start={accountView}
        onExit={(done) => {
          if (!done) return setAccountView("choose");
          // An account is saved or logged in now: its choices are new ones.
          setAccountChoice(null);
          next();
        }}
      />
    );
  }

  const canTurnOn = support === "ok" && savedPlaceIds(settings).length > 0;
  const justTurnedOn = trail.some((screen) => screen.page === "warn");
  let pages: Page[] = [];
  if (step === "account" && !roomy) pages = ["choose", "risks"];
  if (step === "places" && settings && !roomy) pages = ["note", "list"];
  if (step === "alerts" && settings) pages = alertsPages(alertsOn, canTurnOn, justTurnedOn, roomy);
  // Where the person is, in words: read with each step's heading.
  const parts = Math.max(pages.length, 1);
  const part = Math.max(pages.indexOf(page as Page), 0) + 1;
  const where = step === "done" ? null : { n: at + 1, total, name: t(STEP_NAME[step]) };
  const place = !where ? null : parts > 1 ? t("setup.progressPart", { ...where, part, parts }) : t("setup.progress", where);

  const content = (
    <StepPlace value={place}>
      {step === "language" ? <LanguageStep onNext={next} /> : null}
      {step === "theme" ? <ThemeStep onBack={back} onNext={next} /> : null}
      {step === "account" ? (
        <AccountStep
          settings={settings}
          choice={accountChoice}
          onPick={setAccountChoice}
          page={roomy ? "both" : page === "risks" ? "risks" : "choose"}
          onRisks={() => open({ step, page: "risks" })}
          onChoose={(view) => setAccountView(view)}
          onBack={back}
          onNext={next}
        />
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
        <PlacesStep
          settings={settings}
          page={roomy ? "both" : page === "list" ? "list" : "note"}
          onPickPlace={onPickPlace}
          onBack={back}
          onNext={roomy || page === "list" ? next : () => open({ step, page: "list" })}
        />
      ) : null}
      {step === "places" && !settings ? (
        <NotConnected title={t("setup.notConnectedPlaces")} onBack={back} onNext={next} />
      ) : null}
      {step === "alerts" && settings ? (
        <AlertsStep
          settings={settings}
          page={page as AlertsPage}
          roomy={roomy}
          canTurnOn={canTurnOn}
          onBack={back}
          onSkip={next}
          onNext={() => (part < parts ? open({ step, page: pages[part] }) : next())}
        />
      ) : null}
      {step === "alerts" && !settings ? <NotConnected title={t("setup.notConnectedAlerts")} onBack={back} onNext={next} /> : null}
      {step === "done" ? (
        <DoneStep settings={settings} location={location} onBack={back} onFinish={onFinish} />
      ) : null}
    </StepPlace>
  );

  if (compact) {
    return (
      <div className="settings setup split" data-layout="compact" data-page={page ? `${step}-${page}` : step}>
        {/* The bar is for the eye only: the heading says the step in words. */}
        {step === "done" ? null : (
          <ol className="setup-bar" aria-hidden="true">
            {steps.slice(0, total).map((name, i) => (
              <li
                key={name}
                data-state={i < at ? "done" : i === at ? "now" : undefined}
                style={i === at ? ({ "--part": part / parts } as React.CSSProperties) : undefined}
              />
            ))}
          </ol>
        )}
        {content}
      </div>
    );
  }

  // Tablets and desktop: the steps down a sidebar, as Settings' sections
  // are, with the one you're on lit and a tick on each one done. Only a
  // picture of where you are: Back and Next move between the steps.
  return (
    <div className="settings setup split" data-layout="wide" data-page={page ? `${step}-${page}` : step}>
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
        {content}
      </div>
    </div>
  );
}

// "Step 4 of 6: Location", for the step's heading. null on the summary.
const StepPlace = createContext<string | null>(null);

// The step's heading: it takes focus when the step opens. Screen readers read
// "Step 4 of 6: Location" with it, every time. On the first step, where the
// dialog itself takes focus, it's the dialog's description (map-app.tsx). The
// id is on the visible words alone, which name the step's section.
function StepHeading({ children }: { children: React.ReactNode }) {
  const place = useContext(StepPlace);
  return (
    <h3 data-setup-heading tabIndex={-1}>
      {place ? (
        <span id="setup-step-place" className="visually-hidden">
          {place}
        </span>
      ) : null}
      <span id="setup-step-title">{children}</span>
    </h3>
  );
}

// The ids of the places that are set, as the alerts know them.
function savedPlaceIds(settings: SettingsProps | null) {
  if (!settings) return [];
  const { places, customPlaces } = settings;
  return [...(places.home ? ["home"] : []), ...(places.work ? ["work"] : []), ...customPlaces.map((place) => place.id)];
}

// Back and Next, pinned to the bottom of the dialog, with at most one more:
// "Not now" beside Next, or the page's own main button after a quiet Next.
function StepButtons({
  onBack,
  onNext,
  nextLabel,
  nextDescribedBy,
  quiet = false,
  onSkip,
  children,
}: {
  onBack?: () => void;
  onNext: () => void;
  nextLabel?: MessageKey;
  nextDescribedBy?: string;
  // The page has a main button of its own.
  quiet?: boolean;
  // "Not now": past the rest of the step.
  onSkip?: () => void;
  // The page's own main button, after Next.
  children?: ReactNode;
}) {
  const { t } = useT();
  return (
    <div className="form-actions sticky-actions setup-actions">
      {onBack ? (
        <button type="button" className="secondary-button" data-setup-back onClick={onBack}>
          {t("setup.back")}
        </button>
      ) : null}
      {onSkip ? (
        <button type="button" className="secondary-button" data-setup-skip onClick={onSkip}>
          {t("setup.notNow")}
        </button>
      ) : null}
      <button
        type="button"
        className={quiet ? "secondary-button" : "primary-button"}
        data-setup-next
        onClick={onNext}
        aria-describedby={nextDescribedBy}
      >
        {t(nextLabel ?? "setup.next")}
      </button>
      {children}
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

// --- Language ------------------------------------------------------------

function LanguageStep({ onNext }: { onNext: () => void }) {
  const { t } = useT();
  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{t("setup.languageHeading")}</StepHeading>
        <LanguageChoice labelledBy="setup-step-title" />
      </section>
      <StepButtons onNext={onNext} />
    </>
  );
}

// --- Light or dark -------------------------------------------------------

function ThemeStep({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const { t } = useT();
  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{t("setup.themeHeading")}</StepHeading>
        <ThemeChoice labelledBy="setup-step-title" />
      </section>
      <StepButtons onBack={onBack} onNext={onNext} />
    </>
  );
}

// --- Account -------------------------------------------------------------

const ACCOUNT_OPTIONS: Record<AccountChoice, { label: MessageKey; icon: ReactNode; risks: MessageKey[] }> = {
  anonymous: {
    label: "setup.anonymousLabel",
    icon: <PersonIcon />,
    risks: [
      "setup.anonymousRisk1",
      "setup.anonymousRisk2",
    ],
  },
  login: {
    label: "setup.loginLabel",
    icon: <ArrowIcon />,
    risks: [
      "setup.loginRisk1",
      "setup.loginRisk2",
      "setup.loginRisk3",
    ],
  },
  create: {
    label: "setup.createLabel",
    icon: <PlusIcon />,
    risks: [
      "setup.createRisk1",
      "setup.createRisk2",
      "setup.createRisk3",
      "setup.createRisk4",
    ],
  },
  keep: {
    label: "setup.keepLabel",
    icon: <PersonIcon />,
    risks: [
      "setup.keepRisk1",
      "setup.keepRisk2",
    ],
  },
};

function AccountStep({
  settings,
  choice,
  onPick,
  page,
  onRisks,
  onChoose,
  onBack,
  onNext,
}: {
  settings: SettingsProps | null;
  // null: nothing picked yet, so the first one is.
  choice: AccountChoice | null;
  onPick: (choice: AccountChoice) => void;
  // The choices, what can go wrong with the one picked, or both (tablets and desktop).
  page: "choose" | "risks" | "both";
  onRisks: () => void;
  onChoose: (view: "save" | "login") => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t, tr } = useT();
  const user = settings?.user ?? null;
  const username = usernameOf(user);
  const options: AccountChoice[] = username ? ["keep", "login"] : ["anonymous", "login", "create"];
  const [message, setMessage] = useState<Line>(null);
  const name = useId();
  const messageId = useId();
  // Save account needs this device's anonymous account, which is created a
  // moment after the terms are agreed.
  const waiting = choice === "create" && !user;
  // Ready now: that it wasn't goes.
  const said = message?.key === "error.setupAccountNotReady" && !waiting ? null : message;

  // A choice that isn't offered any more (the account was saved meanwhile).
  const chosen = choice && options.includes(choice) ? choice : options[0];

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

  const riskTitle = t("setup.riskTitle", { choice: t(ACCOUNT_OPTIONS[chosen].label) });
  const risks = (
    <>
      <ul className="setup-risks">
        {ACCOUNT_OPTIONS[chosen].risks.map((risk) => (
          <li key={risk}>{t(risk)}</li>
        ))}
        {chosen === "login" && user?.is_anonymous ? <li>{t("setup.loginUnsavedRisk")}</li> : null}
      </ul>
      <p id={messageId} className="detail-hint" role="status">
        {said ? t(said.key, said.values) : ""}
      </p>
    </>
  );
  const buttons = (
    <StepButtons
      onBack={onBack}
      onNext={page === "choose" ? onRisks : carryOn}
      nextLabel={
        page === "choose" ? "setup.next" : chosen === "login" ? "setup.continueLogin" : chosen === "create" ? "setup.continueSave" : "setup.next"
      }
      nextDescribedBy={said ? messageId : undefined}
    />
  );

  if (page === "risks") {
    return (
      <>
        <section className="settings-section" aria-labelledby="setup-step-title">
          <StepHeading>{riskTitle}</StepHeading>
          {risks}
        </section>
        {buttons}
      </>
    );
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
          <>
            <p>{t("setup.accountNoNeed")}</p>
            <p>{t("setup.accountKinds")}</p>
          </>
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
                  onPick(option);
                  setMessage(null);
                }}
              />
              <span className="place-icon">{ACCOUNT_OPTIONS[option].icon}</span>
              <span className="choice-label">{t(ACCOUNT_OPTIONS[option].label)}</span>
            </label>
          ))}
        </fieldset>
        {page === "both" ? (
          <div>
            <h4 className="setup-risk-title">{riskTitle}</h4>
            {risks}
          </div>
        ) : null}
      </section>
      {buttons}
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
  const units = useUnits();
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
        {/* Above the warnings, so the answer to "Show where I am" is in view. */}
        <p className="detail-hint setup-status" role="status">
          {state}
        </p>
        <div>
          <h4 className="setup-risk-title">{t("setup.locationRiskTitle")}</h4>
          <ul className="warning-list">
            <li>{t("setup.locationRisk1")}</li>
            <li>{t("setup.locationRisk2", { limit: units.voteLimit })}</li>
            <li>{t("setup.locationRisk3")}</li>
            <li>{t("setup.locationRisk4")}</li>
          </ul>
        </div>
      </section>
      <StepButtons onBack={onBack} onNext={unanswered ? onDecline : onNext} nextLabel={unanswered ? "setup.notNow" : "setup.next"} quiet>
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
      </StepButtons>
    </>
  );
}

// --- Places --------------------------------------------------------------

function PlacesStep({
  settings,
  page,
  onPickPlace,
  onBack,
  onNext,
}: {
  settings: SettingsProps;
  // What is kept where, the places themselves, or both (tablets and desktop).
  page: "note" | "list" | "both";
  onPickPlace: (name: PlaceName | "custom") => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useT();
  const units = useUnits();
  const { places, customPlaces } = settings;
  const demo = useDemo();
  const [status, setStatus] = useState<Line>(null);
  // "Home removed" isn't true any more once it's set again.
  const pick = (name: PlaceName | "custom") => {
    setStatus(null);
    onPickPlace(name);
  };

  const note = (
    <>
      <StepHeading>{t("setup.placesHeading")}</StepHeading>
      <p>{t(demo ? "setup.placesIntroDemo" : "setup.placesIntro", { distance: units.within(ONE_MILE_M) })}</p>
      <div className="setup-note">
        <h4>{t("setup.placesNoteTitle")}</h4>
        <p>{demo ? t("setup.placesNoteDemo") : t("setup.placesNote", { size: units.within(ALERT_SQUARE_M) })}</p>
      </div>
    </>
  );

  if (page === "note") {
    return (
      <>
        <section className="settings-section" aria-labelledby="setup-step-title">
          {note}
        </section>
        <StepButtons onBack={onBack} onNext={onNext} />
      </>
    );
  }

  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        {page === "both" ? note : <StepHeading>{t("setup.placesListHeading")}</StepHeading>}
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
                    onClick={() => pick(name)}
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
              onClick={() => pick("custom")}
            >
              {t("setup.addPlace")}
            </button>
          </div>
        ) : (
          <p className="detail-hint">
            {t("error.placesFullHint", { max: CUSTOM_PLACES_MAX })}
          </p>
        )}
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

function AlertsStep({
  settings,
  page,
  roomy,
  canTurnOn,
  onBack,
  onSkip,
  onNext,
}: {
  settings: SettingsProps;
  page: AlertsPage;
  // Tablets and desktop: with the distance, or what alerts show, on the same page.
  roomy: boolean;
  // There is a saved place, and this phone can show alerts.
  canTurnOn: boolean;
  onBack: () => void;
  // "Not now": past all of the alerts' pages.
  onSkip: () => void;
  onNext: () => void;
}) {
  const { t } = useT();
  const { placeIds } = useAlertSettings();
  const { places, customPlaces } = settings;
  const saved = savedPlaceIds(settings);
  // Next with every place off: it says what's missing, and stays.
  const [asked, setAsked] = useState(false);
  const noneOn = !placeIds.some((id) => saved.includes(id));
  const choosing = (page === "ask" && canTurnOn) || page === "places";
  const missing = choosing && asked && noneOn;
  const missingId = useId();

  const heading: Record<AlertsPage, string> = {
    ask: t("setup.alertsHeading"),
    places: t("alerts.placesHeading"),
    distance: t("setup.alertsDistanceHeading"),
    warn: t("alerts.warningHeading"),
    on: t("alerts.alertsAreOn"),
    options: t("setup.alertsOptionsHeading"),
  };

  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{heading[page]}</StepHeading>
        {page === "ask" ? <p>{t("setup.alertsIntro")}</p> : null}
        {page === "warn" ? <p>{t("setup.alertsWarnLead", { button: t("alerts.turnOn") })}</p> : null}
      </section>
      <AlertsSettings places={places} customPlaces={customPlaces} page={page} roomy={roomy} />
      {choosing ? (
        <p id={missingId} className="detail-hint" role="status">
          {missing ? t("alerts.needPlace") : ""}
        </p>
      ) : null}
      {page === "warn" ? (
        // The main button is "Turn on alerts", under its tick box.
        <StepButtons onBack={onBack} onNext={onSkip} nextLabel="setup.notNow" quiet />
      ) : (
        <StepButtons
          onBack={onBack}
          onSkip={page === "ask" && canTurnOn ? onSkip : undefined}
          onNext={choosing && noneOn ? () => setAsked(true) : onNext}
          nextDescribedBy={missing ? missingId : undefined}
        />
      )}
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
  const { t, tp, lang } = useT();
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
            <dt>{t("setup.doneLanguage")}</dt>
            <dd>{languageInfo(lang).name}</dd>
          </div>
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
