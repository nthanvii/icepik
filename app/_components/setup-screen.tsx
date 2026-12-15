"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usernameOf } from "@/lib/accounts";
import { useAlertSettings } from "@/lib/alerts/client";
import {
  CUSTOM_PLACES_MAX,
  removeCustomPlace,
  savePlace,
  type LocationAnswer,
  type PlaceName,
} from "@/lib/device-storage";
import type { LocationStatus } from "@/lib/use-my-position";
import { AlertsSettings } from "./alerts-settings";
import { useDemo } from "./demo-context";
import { BellIcon, CheckIcon, LocateIcon, PersonIcon, PinOutlineIcon, PlaceIcon } from "./icons";
import { useLayout } from "@/lib/layout";
import { useBackStep } from "@/lib/use-back-layers";
import { keepFocusInList } from "@/lib/focus";
import { PLACE_LABEL, SettingsDialog, type SettingsProps } from "./settings-dialog";

// The setup: account, location, saved places and alerts, one step at a time.
// It opens by itself once, after the terms are agreed, and again from
// Settings ("Open setup"). It sits over the live map, which it steps away
// from to show the person where they are and to let them place their home,
// work and other places. Nothing here is sent anywhere that the same choice
// in Settings or on the map wouldn't send: each step uses the same code.

type Step = "account" | "location" | "places" | "alerts" | "done";

const STEP_NAME: Record<Step, string> = {
  account: "Account",
  location: "Location",
  places: "Places",
  alerts: "Alerts",
  done: "Done",
};

// The steps' icons in the sidebar (tablets and desktop), as in Settings.
const STEP_ICON: Record<Exclude<Step, "done">, ReactNode> = {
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

export const LOCATION_OUTSIDE_SETUP =
  "You're outside the places ICEPik covers, so the map can't show you. It covers the 50 states, DC, Puerto Rico, the U.S. Virgin Islands, Guam and the Northern Mariana Islands.";

export function SetupScreen({ settings, location, onShowLocation, onDeclineLocation, onPickPlace, onFinish }: Props) {
  const demo = useDemo();
  const compact = useLayout() === "phone";
  // The demo has no alerts.
  const steps: Step[] = demo
    ? ["account", "location", "places", "done"]
    : ["account", "location", "places", "alerts", "done"];
  const [step, setStep] = useState<Step>("account");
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
          Step {at + 1} of {total}: {STEP_NAME[step]}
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
      {step === "account" ? (
        <AccountStep settings={settings} onChoose={(view) => setAccountView(view)} onNext={next} />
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
        <NotConnected title="Your places" onBack={back} onNext={next} />
      ) : null}
      {step === "alerts" && settings ? <AlertsStep settings={settings} onBack={back} onNext={next} /> : null}
      {step === "alerts" && !settings ? <NotConnected title="Alerts" onBack={back} onNext={next} /> : null}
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
        <ol className="setup-steps" aria-label="Setup steps">
          {steps.slice(0, total).map((name, i) => {
            const state = step === "done" || i < at ? "done" : i === at ? "now" : "next";
            return (
              <li key={name} className="setup-step" data-state={state} aria-current={state === "now" ? "step" : undefined}>
                <span className="icon-chip">
                  {state === "done" ? <CheckIcon /> : STEP_ICON[name as Exclude<Step, "done">]}
                </span>
                <span>
                  {STEP_NAME[name]}
                  {state === "done" ? <span className="visually-hidden"> (done)</span> : null}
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
  nextLabel = "Next",
  nextDescribedBy,
}: {
  onBack?: () => void;
  onNext: () => void;
  nextLabel?: string;
  nextDescribedBy?: string;
}) {
  return (
    <div className="form-actions sticky-actions setup-actions">
      {onBack ? (
        <button type="button" className="secondary-button" onClick={onBack}>
          Back
        </button>
      ) : null}
      <button type="button" className="primary-button" onClick={onNext} aria-describedby={nextDescribedBy}>
        {nextLabel}
      </button>
    </div>
  );
}

function NotConnected({ title, onBack, onNext }: { title: string; onBack: () => void; onNext: () => void }) {
  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>{title}</StepHeading>
        <p>ICEPik isn&apos;t connected to its database yet.</p>
      </section>
      <StepButtons onBack={onBack} onNext={onNext} />
    </>
  );
}

// --- Account -------------------------------------------------------------

const ACCOUNT_OPTIONS: Record<AccountChoice, { label: string; hint: string; risks: string[] }> = {
  anonymous: {
    label: "Stay anonymous",
    hint: "No username, password, email or phone number. Your account lives on this device.",
    risks: [
      "If you clear this browser, use “Clear this device” or lose this phone, the account and its posts can't be recovered.",
      "Anyone who uses this phone or browser uses this account, and can see which sightings it posted.",
    ],
  },
  login: {
    label: "Log in to an existing account",
    hint: "Use the username and password you saved before, on this or another phone.",
    risks: [
      "Only log in on a phone you trust. Anyone who uses it after you can use your account, until “Clear this device” in Settings signs it out.",
      "Logging in on more than one phone links those phones to one account. ICEPik's database keeps the IP address and browser each signed-in phone last used.",
      "Cloudflare's security check sees your IP address and browser when you open Log in.",
    ],
  },
  create: {
    label: "Create an account",
    hint: "Save this account with a username and password, so you can use it on another phone.",
    risks: [
      "Don't use your real name, or a name people know you by, as your username.",
      "Anyone who has your username and password, or your username and recovery key, can use your account and see which sightings it posted and voted on.",
      "If you lose both your password and your recovery key, the account can't be recovered.",
      "Cloudflare's security check sees your IP address and browser when you save the account.",
    ],
  },
  keep: {
    label: "Keep using this account",
    hint: "Carry on with the saved account this device is logged in to.",
    risks: [
      "Anyone who has your username and password, or your username and recovery key, can use this account.",
      "Anyone who uses this phone can use the account, until “Clear this device” in Settings signs it out.",
    ],
  },
};

function AccountStep({
  settings,
  onChoose,
  onNext,
}: {
  settings: SettingsProps | null;
  onChoose: (view: "save" | "login") => void;
  onNext: () => void;
}) {
  const user = settings?.user ?? null;
  const username = usernameOf(user);
  const options: AccountChoice[] = username ? ["keep", "login"] : ["anonymous", "login", "create"];
  const [choice, setChoice] = useState<AccountChoice>(options[0]);
  const [message, setMessage] = useState("");
  const name = useId();
  const risksId = useId();
  const messageId = useId();
  // Save account needs this device's anonymous account, which is created a
  // moment after the terms are agreed.
  const waiting = choice === "create" && !user;

  // A choice that isn't offered any more (the account was saved meanwhile).
  const chosen = options.includes(choice) ? choice : options[0];

  function carryOn() {
    setMessage("");
    if (!settings && chosen !== "anonymous" && chosen !== "keep") {
      return setMessage("ICEPik isn't connected to its database yet. You can carry on without an account for now.");
    }
    if (waiting) return setMessage("Your anonymous account is still being set up. Try again in a moment.");
    if (chosen === "create") return onChoose("save");
    if (chosen === "login") return onChoose("login");
    onNext();
  }

  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>How do you want to use ICEPik?</StepHeading>
        {username ? (
          <p>
            This device is logged in as <strong translate="no">{username}</strong>.
          </p>
        ) : (
          <p>
            You don&apos;t need an account to view the map or report a sighting. You can skip any step
            and open this setup again in Settings.
          </p>
        )}
        <fieldset className="setup-choices">
          <legend className="visually-hidden">Account</legend>
          {options.map((option) => (
            <label key={option} className="choice setup-choice">
              <input
                type="radio"
                name={name}
                value={option}
                checked={chosen === option}
                onChange={() => {
                  setChoice(option);
                  setMessage("");
                }}
                aria-describedby={chosen === option ? risksId : undefined}
              />
              <span className="choice-label">{ACCOUNT_OPTIONS[option].label}</span>
              <span className="choice-hint">{ACCOUNT_OPTIONS[option].hint}</span>
            </label>
          ))}
        </fieldset>
        <div id={risksId}>
          <h4 className="setup-risk-title">Before you choose “{ACCOUNT_OPTIONS[chosen].label}”</h4>
          <ul className="warning-list">
            {ACCOUNT_OPTIONS[chosen].risks.map((risk) => (
              <li key={risk}>{risk}</li>
            ))}
            {chosen === "login" && user?.is_anonymous ? (
              <li>
                This device&apos;s account isn&apos;t saved. If you log in to another account, you
                can&apos;t get back to this one.
              </li>
            ) : null}
          </ul>
        </div>
        <p id={messageId} className="detail-hint" role="status">
          {message}
        </p>
      </section>
      <StepButtons
        onNext={carryOn}
        nextLabel={chosen === "login" ? "Continue to Log in" : chosen === "create" ? "Continue to Save account" : "Next"}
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
  const demo = useDemo();
  const { status, answer, problem } = location;
  const busy = status === "asking" || status === "finding";
  const on = status === "on";
  // Nothing answered yet: Next is "Not now", and remembered as that.
  const unanswered = !on && !busy && status !== "denied" && status !== "unavailable" && answer === null;

  let state: string;
  if (status === "asking") state = "Waiting for your answer in the browser's question…";
  else if (status === "finding") state = "Finding where you are…";
  else if (on && problem === "outside") state = LOCATION_OUTSIDE_SETUP;
  else if (on && problem === "demo")
    state = "Location is on. The demo stays on its sample sightings, so the map doesn't move to where you are.";
  else if (on) state = "Location is on. The blue dot shows where you are.";
  else if (status === "denied")
    state =
      "Location is blocked for ICEPik. To allow it, open your browser's settings for this site. You can carry on without it.";
  else if (status === "unavailable") state = "Your device couldn't find your location. Try again in a moment.";
  else if (answer === "declined") state = "Location is off. You chose “Not now”.";
  else state = "";

  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>Show where you are on the map?</StepHeading>
        <p>
          ICEPik can put a blue dot where you are and center the map there, so you see the sightings
          around you. It&apos;s optional: the map works without it.
        </p>
        <div>
          <h4 className="setup-risk-title">Before you turn it on</h4>
          <ul className="warning-list">
            <li>Anyone who can see your screen, or a screenshot of the map, can see where you are.</li>
            <li>
              Your location stays on this device. ICEPik sends it only when you confirm or dispute a
              sighting, once, to check you&apos;re within 1 km, and doesn&apos;t store it.
            </li>
            <li>
              Centering the map loads the map images for your area, so CARTO, which provides them,
              sees roughly where you are.
            </li>
            <li>Your phone or browser may use its own location service, such as Apple&apos;s or Google&apos;s, to find you.</li>
          </ul>
        </div>
        <p className="detail-hint">
          {demo
            ? "When your location is found, the setup steps aside for a moment."
            : "When your location is found, the setup steps aside for a moment to show you on the map."}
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
            {on ? "Show me on the map again" : "Show where I am"}
          </button>
        </div>
        <p className="detail-hint setup-status" role="status">
          {state}
        </p>
      </section>
      <StepButtons onBack={onBack} onNext={unanswered ? onDecline : onNext} nextLabel={unanswered ? "Not now" : "Next"} />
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
  const { places, customPlaces } = settings;
  const demo = useDemo();
  const [status, setStatus] = useState("");

  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>Save your important places</StepHeading>
        <p>
          Home, work, a school or a clinic: ICEPik shows how many sightings are within 1 mile of each
          one{demo ? "" : ", and can alert you about them in the next step"}.
        </p>
        <div className="setup-note">
          <h4>Everything stays on this device</h4>
          <p>
            Your places are saved in this browser only. ICEPik never sends them to its server or to
            anyone else, and nobody but people who use this phone can see them. Give them names only
            you understand.
            {demo
              ? ""
              : " If you turn on alerts, the server gets the map squares around the places you choose for alerts, about 2.2 km across, never the places themselves."}
          </p>
        </div>
        <ul className="place-list">
          {(["home", "work"] as const).map((name) => {
            const place = places[name];
            return (
              <li key={name} className="place-row">
                <span className="place-icon">
                  <PlaceIcon name={name} />
                </span>
                <span className="row-text">
                  <span className="row-address">{PLACE_LABEL[name]}</span>
                  <span className="row-meta">{place ? "Saved on this device" : "Not set"}</span>
                </span>
                <span className="place-actions">
                  <button
                    type="button"
                    className="text-button"
                    data-setup-pick={name}
                    aria-label={`${place ? "Move" : "Set on map"}: ${PLACE_LABEL[name]}`}
                    onClick={() => onPickPlace(name)}
                  >
                    {place ? "Move" : "Set on map"}
                  </button>
                  {place ? (
                    <button
                      type="button"
                      className="text-button"
                      aria-label={`Remove ${PLACE_LABEL[name]}`}
                      onClick={(event) => {
                        keepFocusInList(event.currentTarget);
                        setStatus(
                          savePlace(name, null)
                            ? `${PLACE_LABEL[name]} removed from this device.`
                            : `Couldn't remove ${PLACE_LABEL[name]}. Your browser's storage is blocked.`,
                        );
                      }}
                    >
                      Remove
                    </button>
                  ) : null}
                </span>
              </li>
            );
          })}
          {customPlaces.map((place) => (
            <li key={place.id} className="place-row">
              <span className="place-icon">
                <PlaceIcon name="custom" />
              </span>
              <span className="row-text">
                <span className="row-address">{place.name}</span>
                <span className="row-meta">Saved on this device</span>
              </span>
              <span className="place-actions">
                <button
                  type="button"
                  className="text-button"
                  aria-label={`Delete ${place.name}`}
                  onClick={(event) => {
                    keepFocusInList(event.currentTarget);
                    setStatus(
                      removeCustomPlace(place.id)
                        ? `${place.name} deleted from this device.`
                        : `Couldn't delete ${place.name}. Your browser's storage is blocked.`,
                    );
                  }}
                >
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
        {customPlaces.length < CUSTOM_PLACES_MAX ? (
          <div className="button-row">
            <button
              type="button"
              className="secondary-button"
              data-setup-pick="custom"
              onClick={() => onPickPlace("custom")}
            >
              Add another place
            </button>
          </div>
        ) : (
          <p className="detail-hint">
            You&apos;ve saved {CUSTOM_PLACES_MAX} places, as many as ICEPik keeps. Delete one to add
            another.
          </p>
        )}
        <p className="detail-hint">
          The setup steps aside while you tap the place on the map, and comes back once it&apos;s saved.
        </p>
        {/* Says what Remove and Delete did, also to screen readers. */}
        <p className="detail-hint" role="status">
          {status}
        </p>
      </section>
      <StepButtons onBack={onBack} onNext={onNext} />
    </>
  );
}

// --- Alerts --------------------------------------------------------------

function AlertsStep({ settings, onBack, onNext }: { settings: SettingsProps; onBack: () => void; onNext: () => void }) {
  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>Get alerts near your places?</StepHeading>
        <p>
          ICEPik can send a notification when a sighting is reported near the places you saved. It&apos;s
          optional, and stays off until you turn it on.
        </p>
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
  const demo = useDemo();
  const alerts = useAlertSettings();
  const username = usernameOf(settings?.user ?? null);
  const placeCount =
    (settings?.places.home ? 1 : 0) + (settings?.places.work ? 1 : 0) + (settings?.customPlaces.length ?? 0);

  return (
    <>
      <section className="settings-section" aria-labelledby="setup-step-title">
        <StepHeading>You&apos;re all set</StepHeading>
        <dl className="setup-summary">
          <div>
            <dt>Account</dt>
            <dd>{username ? `Saved as ${username}` : "Anonymous, on this device"}</dd>
          </div>
          <div>
            <dt>Location</dt>
            <dd>{location.status === "on" ? "On" : "Off"}</dd>
          </div>
          <div>
            <dt>Saved places</dt>
            <dd>
              {placeCount === 0 ? "None" : `${placeCount} on this device only`}
            </dd>
          </div>
          {demo ? null : (
            <div>
              <dt>Alerts</dt>
              <dd>{alerts.on ? "On" : "Off"}</dd>
            </div>
          )}
        </dl>
        <p>You can change any of these in Settings, and open this setup again there.</p>
      </section>
      <StepButtons onBack={onBack} onNext={onFinish} nextLabel="Go to the map" />
    </>
  );
}
