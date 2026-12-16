"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  PASSWORD_RULES,
  USERNAME_RULES,
  authErrorCode,
  checkPassword,
  checkUsername,
  loginIdFor,
  normalizeUsername,
  usernameOf,
} from "@/lib/accounts";
import { disableAlerts, useAlertSettings } from "@/lib/alerts/client";
import { alertText } from "@/lib/alerts/strings";
import { databaseErrorCode, errorKey } from "@/lib/errors";
import { t } from "@/lib/i18n/core";
import {
  CUSTOM_PLACES_MAX,
  clearDeviceStorage,
  rememberBackgroundMotion,
  rememberKeepNotices,
  removeCustomPlace,
  savePlace,
  useBackgroundMotion,
  useKeepNotices,
  type CustomPlace,
  type PlaceName,
  type SavedPlace,
  type SavedPlaces,
} from "@/lib/device-storage";
import { ONE_MILE_M, distanceMeters } from "@/lib/geo";
import type { Sighting } from "@/lib/sightings";
import { projectFor } from "@/lib/supabase/config";
import { createClient, forgetSession, type Client } from "@/lib/supabase/client";
import type { ProfileTotals } from "@/lib/use-my-activity";
import { useProfileAvatar } from "@/lib/avatar";
import { focusInvalid, keepFocusInList } from "@/lib/focus";
import { useLayout } from "@/lib/layout";
import { useBackStep } from "@/lib/use-back-layers";
import {
  AskForRecoveryKey,
  ForgotPassword,
  MakeRecoveryKey,
  RecoveryKeyShown,
  signInWithPasswordAgain,
  useCaptchaMessage,
  useCaptcha,
  type ShownKey,
} from "./account-recovery";
import { AlertsSettings, alertsJustTurnedOn, forgetAlertsJustTurnedOn } from "./alerts-settings";
import { BrandLogo } from "./brand-logo";
import { DEMO_ABOUT, useDemo } from "./demo-context";
import { Captcha, captchaEnabled } from "./captcha";
import { ChevronIcon, PlaceIcon } from "./icons";
import { ProfileAvatar } from "./profile-avatar";
import { SETTINGS_TABS, SettingsTabIcon, settingsTabs, type SettingsTab } from "./settings-tabs";
import { BackLink, SplitList, SplitTabs, type SplitItem } from "./split-view";
import { PolicyText } from "./policy";

const CURRENT_PASSWORD = '[autocomplete="current-password"]';

// forgot: "Forgot password?" from Log in. key: a recovery key, shown once.
// newkey: "Make a new recovery key". nokey: the offer to make one after
// logging in to an account without one (account-recovery.tsx).
type View =
  | "main"
  | "save"
  | "login"
  | "delete"
  | "clear"
  | "policy"
  | "alerts"
  | "forgot"
  | "key"
  | "newkey"
  | "nokey";

// What the browser's confirm asks when Settings is closed while a recovery
// key is on screen.
const CLOSE_WITH_KEY =
  "Close without storing your recovery key? ICEPik can't show it again.";

export type SettingsProps = {
  supabase: Client;
  user: User | null;
  profile: ProfileTotals | null;
  activePosts: number;
  reloadActivity: () => void;
  sightings: Sighting[];
  places: SavedPlaces;
  customPlaces: CustomPlace[];
  onPickPlace: (name: PlaceName | "custom") => void;
  onShowPlace: (place: SavedPlace) => void;
  onNotice: (message: string) => void;
  onClose: () => void;
  // Sets what closing Settings (Close, Escape, a click outside) must ask
  // first, or null to close at once.
  onCloseGuard: (question: string | null) => void;
  // Opens the setup (setup-screen.tsx) in place of Settings.
  onOpenSetup?: () => void;
  // Inside the setup's Account step: Settings starts at Log in or Save
  // account, and has no main view. Where it would go back to the main view
  // or close, it calls onExit instead: done is false for Back from the first
  // view (back to the setup's choices), true once the account step is over.
  start?: "save" | "login";
  onExit?: (done: boolean) => void;
  // The tab Settings opens on (the profile menu's choice). Account if unset.
  startTab?: SettingsTab;
};
type Props = SettingsProps;

export const PLACE_LABEL: Record<PlaceName, string> = { home: "Home", work: "Work" };

export function SettingsDialog(outerProps: Props) {
  const { start, onExit } = outerProps;
  // In the setup, "close Settings" means the account step is over.
  const props: Props = onExit ? { ...outerProps, onClose: () => onExit(true) } : outerProps;
  const { supabase, user, reloadActivity, onNotice, onClose, onCloseGuard } = props;
  const [view, setView] = useState<View>(start ?? "main");
  const demo = useDemo();
  // Phones show the sections as a list that opens each one (null: the list);
  // tablets and desktop show them as tabs beside the content, one always open.
  const compact = useLayout() === "phone";
  // Kept here, not in a view, so Back from Log in, Terms or Clear this
  // device returns to the same section.
  const [tab, setTab] = useState<SettingsTab | null>(
    props.startTab && settingsTabs(demo).some((t) => t.id === props.startTab) ? props.startTab : null,
  );
  const shownTab = tab ?? (compact ? null : "account");
  // Phones: whether the list of sections has been on screen since Settings
  // opened. Settings opens at a section, so until then Back closes it.
  const [usedList, setUsedList] = useState(false);
  // Where focus goes once a section (or, on phones, the list) shows.
  const focusAfterTab = useRef<string | null>(null);
  function chooseTab(next: SettingsTab | null) {
    if (compact) focusAfterTab.current = next ? "#settings-pane-title" : `[data-tab-row="${shownTab}"]`;
    if (next === null) setUsedList(true);
    setTab(next);
  }
  useEffect(() => {
    document.querySelector(".split-pane")?.scrollTo(0, 0);
    document.querySelector(".modal")?.scrollTo(0, 0);
    const target = focusAfterTab.current ? document.querySelector<HTMLElement>(focusAfterTab.current) : null;
    focusAfterTab.current = null;
    target?.focus({ preventScroll: true });
  }, [shownTab]);
  // The recovery key on screen, if any. React state only: it's gone when
  // its screen or Settings closes.
  const [shownKey, setShownKey] = useState<ShownKey | null>(null);
  // Whether the saved account has a recovery key (null: not known).
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const username = usernameOf(user);

  // Fresh totals each time Settings opens.
  useEffect(() => {
    reloadActivity();
  }, [reloadActivity]);

  // A saved account without a recovery key is told so in Settings.
  useEffect(() => {
    if (!username) return;
    let cancelled = false;
    void supabase.rpc("has_recovery_key").then(({ data, error }) => {
      if (!cancelled) setHasKey(error || typeof data !== "boolean" ? null : data);
    });
    return () => {
      cancelled = true;
    };
  }, [supabase, username]);

  // Closing Settings while a key shows asks first.
  useEffect(() => {
    onCloseGuard(view === "key" ? CLOSE_WITH_KEY : null);
  }, [view, onCloseGuard]);
  useEffect(() => () => onCloseGuard(null), [onCloseGuard]);

  // Each view starts at the top. Its heading takes focus, so keyboard users
  // carry on from the top and screen readers read it; Back returns focus to
  // the button that opened the view, so keyboard users keep their place.
  const opener = useRef<View>(start ?? "main");
  const focusNext = useRef<string | null>(null);
  const go = (next: View, focus: string | null = null) => {
    // The setup has no main view: going there ends the account step.
    if (next === "main" && onExit) return onExit(true);
    focusNext.current = focus;
    setView(next);
  };
  const open = (next: View) => {
    opener.current = next;
    go(next);
  };
  const back = () => {
    // In the setup, Back from the first view returns to its choices.
    if (onExit) return onExit(view !== start);
    go("main", `[data-opens="${opener.current}"]`);
  };
  const showKey = (shown: ShownKey) => {
    setShownKey(shown);
    go("key");
  };
  // Back (the phone's or the browser's) goes where the on-screen Back goes:
  // from a view to the section it came from, and on phones from a section to
  // the list. Not from a recovery key: closing asks first there.
  useBackStep(
    onExit ? "setup" : "settings",
    !["main", "key", "nokey"].includes(view),
    view === "forgot" ? () => go("login", '[data-opens="forgot"]') : back,
  );
  useBackStep("settings", compact && usedList && tab !== null && view === "main", () => chooseTab(null));
  useEffect(() => {
    // The dialog scrolls on tablets and desktop; on phones Log in, Save
    // account and the recovery screens are pages, and the layer scrolls.
    document.querySelector(".modal")?.scrollTo(0, 0);
    document.querySelector(".modal-layer")?.scrollTo(0, 0);
    document.querySelector(".split-pane")?.scrollTo(0, 0);
    const target = focusNext.current ? document.querySelector<HTMLElement>(focusNext.current) : null;
    focusNext.current = null;
    if (target) return target.focus();
    if (view === "main") return;
    const heading = document.querySelector<HTMLElement>(".modal .settings h3");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [view]);

  // The key has been stored: where each way of getting one goes next.
  function keyDone(shown: ShownKey) {
    setShownKey(null);
    // Every way to a key starts on the Account tab, and comes back to it.
    setTab("account");
    onCloseGuard(null);
    if (shown.reason === "saved") {
      setHasKey(true);
      onNotice(`Account saved. Your username is ${shown.username}.`);
      return go("main", '[data-opens="newkey"]');
    }
    if (shown.reason === "reset" && !shown.signedIn) {
      onNotice("Your password is changed. Log in with your new password.");
      return go("login");
    }
    if (shown.reason === "reset" || opener.current !== "newkey") {
      // After a reset or a log-in, Settings closes as after any log-in.
      onNotice(`Logged in as ${shown.username}.`);
      return onClose();
    }
    setHasKey(true);
    onNotice(
      shown.reason === "first"
        ? "Your recovery key is ready."
        : "Your new recovery key is ready. The old one no longer works.",
    );
    go("main", '[data-opens="newkey"]');
  }

  // Main and the screens that stay inside a section (Terms, Clear, Delete,
  // Alerts) show in the section's pane. Log in, Save account and the recovery
  // screens have their own layout, over the lamp.
  const inShell = !onExit && ["main", "alerts", "delete", "clear", "policy"].includes(view);

  return (
    <div className="settings">
      {inShell ? (
        <SettingsShell {...props} tab={shownTab} compact={compact} onTab={chooseTab}>
          {view === "main" && shownTab ? (
            <TabPane
              {...props}
              tab={shownTab}
              compact={compact}
              hasKey={hasKey}
              onOpen={open}
              onList={() => chooseTab(null)}
            />
          ) : null}
        {view === "alerts" ? (
          <AlertsSettings places={props.places} customPlaces={props.customPlaces} onBack={back} />
        ) : null}
        {view === "delete" ? <DeleteAccount {...props} onBack={back} /> : null}
        {view === "clear" ? <ClearDevice {...props} onBack={back} /> : null}
        {view === "policy" ? (
          <>
            <PolicyText />
            {/* Stays in view while the terms scroll, so you can go back from anywhere. */}
            <div className="form-actions sticky-actions">
              <button type="button" className="secondary-button" onClick={back}>
                Back
              </button>
            </div>
          </>
        ) : null}
        </SettingsShell>
      ) : null}
      {view === "save" ? (
        <SaveAccount
          {...props}
          onBack={back}
          onSaved={(name, key) => {
            if (key) return showKey({ key, reason: "saved", username: name, signedIn: true });
            // Saved, but the sign-in or the key didn't work. Settings says
            // the account has no key and offers to make one.
            setHasKey(false);
            setTab("account");
            onNotice("Your account is saved. Make your recovery key in Settings.");
            go("main", '[data-opens="newkey"]');
          }}
        />
      ) : null}
      {view === "login" ? (
        <LogIn
          {...props}
          onBack={back}
          onForgot={() => go("forgot")}
          onNoKey={() => {
            setHasKey(false);
            go("nokey");
          }}
        />
      ) : null}
      {view === "forgot" ? (
        <ForgotPassword
          supabase={supabase}
          user={user}
          activePosts={props.activePosts}
          onBack={() => go("login", '[data-opens="forgot"]')}
          onKey={showKey}
        />
      ) : null}
      {view === "newkey" ? (
        <MakeRecoveryKey supabase={supabase} user={user} hasKey={hasKey} onBack={back} onKey={showKey} />
      ) : null}
      {view === "nokey" ? (
        <AskForRecoveryKey
          supabase={supabase}
          username={username ?? ""}
          onLater={() => {
            onNotice(`Logged in as ${username}.`);
            onClose();
          }}
          onKey={showKey}
          onNeedPassword={() => go("newkey")}
        />
      ) : null}
      {view === "key" && shownKey ? (
        <RecoveryKeyShown shown={shownKey} onDone={() => keyDone(shownKey)} />
      ) : null}
    </div>
  );
}

// The sections: a sidebar of tabs beside the open one on tablets and
// desktop; on phones, a list that opens each one as its own page.
function SettingsShell({
  user,
  places,
  customPlaces,
  tab,
  compact,
  onTab,
  children,
}: Props & {
  tab: SettingsTab | null;
  compact: boolean;
  onTab: (tab: SettingsTab | null) => void;
  children: ReactNode;
}) {
  const demo = useDemo();
  const tabs = settingsTabs(demo);
  const motion = useBackgroundMotion();
  const { on: alertsOn } = useAlertSettings();
  const username = usernameOf(user);
  const placeCount = (places.home ? 1 : 0) + (places.work ? 1 : 0) + customPlaces.length;
  // Phones: a line under each section's name, so the list says where things stand.
  const summary: Record<SettingsTab, string> = {
    account: username ? `Saved as ${username}` : "Not saved",
    places: placeCount ? `${placeCount} saved` : "None saved yet",
    alerts: alertsOn ? "Alerts are on" : "Alerts are off",
    general: `Moving background ${motion ? "on" : "off"}`,
    privacy: "Terms, clear this device, delete",
  };

  const items: SplitItem<SettingsTab>[] = tabs.map((t) => ({
    id: t.id,
    label: t.label,
    icon: <SettingsTabIcon tab={t.id} />,
    summary: summary[t.id],
  }));

  if (compact) {
    return (
      <div className="split" data-layout="compact">
        {tab === null ? (
          <>
            <ProfileCard user={user} />
            <SplitList items={items} label="Settings sections" rowAttr="data-tab-row" onChoose={onTab} />
          </>
        ) : (
          <div className="split-pane" id="settings-pane">
            {children}
          </div>
        )}
      </div>
    );
  }

  const current = tab ?? "account";
  return (
    <div className="split" data-layout="wide">
      <div className="split-aside">
        <ProfileCard user={user} />
        <SplitTabs
          items={items}
          current={current}
          label="Settings sections"
          idFor={(id) => `settings-tab-${id}`}
          paneId="settings-pane"
          onChoose={onTab}
        />
      </div>
      <div
        className="split-pane"
        id="settings-pane"
        role="tabpanel"
        aria-labelledby={`settings-tab-${current}`}
      >
        {children}
      </div>
    </div>
  );
}

// Whose Settings these are: the picture, the name, and whether it's saved.
function ProfileCard({ user }: { user: User | null }) {
  const demo = useDemo();
  const { avatar } = useProfileAvatar(user);
  const username = usernameOf(user);
  return (
    <div className="settings-profile">
      <ProfileAvatar avatar={avatar} className="avatar-large" />
      <span className="settings-profile-text">
        <span className="settings-profile-name">{username ?? (user ? "Anonymous account" : "Setting up…")}</span>
        <span className="settings-profile-status">
          {demo ? "Demo account" : username ? "Saved account" : "Lives on this device only"}
        </span>
      </span>
    </div>
  );
}

// One section: its name and what it's for, then its groups.
function TabPane({
  user,
  profile,
  activePosts,
  sightings,
  places,
  customPlaces,
  onPickPlace,
  onShowPlace,
  onOpenSetup,
  tab,
  compact,
  hasKey,
  onOpen,
  onList,
}: Props & {
  tab: SettingsTab;
  compact: boolean;
  hasKey: boolean | null;
  onOpen: (view: View) => void;
  onList: () => void;
}) {
  const username = usernameOf(user);
  const motion = useBackgroundMotion();
  const keepNotices = useKeepNotices();
  const demo = useDemo();
  const [placeStatus, setPlaceStatus] = useState("");
  const meta = SETTINGS_TABS.find((t) => t.id === tab)!;
  const lead = tab === "alerts" ? alertText("entryIntro") : meta.lead;
  const nearby = (place: SavedPlace) => {
    const near = sightings.filter(
      (s) => distanceMeters(place.lat, place.lng, s.lat, s.lng) <= ONE_MILE_M,
    ).length;
    return `${near} ${near === 1 ? "sighting" : "sightings"} within 1 mile`;
  };

  return (
    <>
      {compact ? (
        <BackLink onClick={onList}>All settings</BackLink>
      ) : null}
      <header className="page-head">
        <h3 id="settings-pane-title" tabIndex={-1}>
          {meta.label}
        </h3>
        {lead ? <p>{lead}</p> : null}
      </header>

      {tab === "account" ? (
        <>
          {demo ? (
            <div className="setup-note">
              <p>{DEMO_ABOUT} Your account here is a demo account, separate from the real map.</p>
            </div>
          ) : null}
          <section className="pane-group" aria-labelledby="account-title">
            <h4 id="account-title">{username ? "Saved account" : "This device's account"}</h4>
            {username ? (
              <p>
                Saved as <strong translate="no">{username}</strong>. Log in with this username to use your account on
                another phone.
              </p>
            ) : (
              <p>
                You&apos;re using an anonymous account that lives on this device. Save it with a username
                and password to keep it if you switch phones.
              </p>
            )}
            <div className="button-row">
              {username ? null : (
                <button type="button" className="primary-button" data-opens="save" onClick={() => onOpen("save")} disabled={!user}>
                  Save account
                </button>
              )}
              <button type="button" className="secondary-button" data-opens="login" onClick={() => onOpen("login")}>
                {username ? "Log in to another account" : "Log in"}
              </button>
            </div>
            {user === null ? <p className="detail-hint">{t("error.accountSettingUp")}</p> : null}
          </section>

          <section className="pane-group" aria-labelledby="activity-title">
            <h4 id="activity-title">Your activity</h4>
            <dl className="totals">
              <div>
                <dt>Sightings posted</dt>
                <dd>{profile?.sightings_posted ?? "–"}</dd>
              </div>
              <div>
                <dt>Votes cast</dt>
                <dd>{profile?.votes_cast ?? "–"}</dd>
              </div>
              <div>
                <dt>On the map now</dt>
                <dd>{activePosts}</dd>
              </div>
            </dl>
          </section>

          {username ? (
            <section className="pane-group" aria-labelledby="recovery-title">
              <h4 id="recovery-title">Recovery key</h4>
              {hasKey === false ? (
                <p>
                  This account has no recovery key yet. Without one, a forgotten password means starting a
                  new account.
                </p>
              ) : (
                <p>
                  Your recovery key lets you set a new password if you forget yours. If you think someone saw
                  it, make a new one: the old one then stops working.
                </p>
              )}
              <div className="button-row">
                <button
                  type="button"
                  className={hasKey === false ? "primary-button" : "secondary-button"}
                  data-opens="newkey"
                  onClick={() => onOpen("newkey")}
                >
                  {hasKey === false ? "Make a recovery key" : "Make a new recovery key"}
                </button>
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      {tab === "places" ? (
        <section className="pane-group" aria-labelledby="settings-pane-title">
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
                <span className="row-meta">{place ? nearby(place) : "Not set"}</span>
              </span>
              <span className="place-actions">
                {place ? (
                  <>
                    <button
                      type="button"
                      className="text-button"
                      aria-label={`Show ${PLACE_LABEL[name]}`}
                      onClick={() => onShowPlace(place)}
                    >
                      Show
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      aria-label={`Remove ${PLACE_LABEL[name]}`}
                      onClick={(event) => {
                        keepFocusInList(event.currentTarget);
                        setPlaceStatus(
                          savePlace(name, null)
                            ? `${PLACE_LABEL[name]} removed from this device.`
                            : t("error.placeRemoveBlocked", { place: PLACE_LABEL[name] }),
                        );
                      }}
                    >
                      Remove
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="text-button"
                    aria-label={`Set on map: ${PLACE_LABEL[name]}`}
                    onClick={() => onPickPlace(name)}
                  >
                    Set on map
                  </button>
                )}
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
                <span className="row-meta">{nearby(place)}</span>
              </span>
              <span className="place-actions">
                <button
                  type="button"
                  className="text-button"
                  aria-label={`Show ${name}`}
                  onClick={() => onShowPlace(place)}
                >
                  Show
                </button>
                <button
                  type="button"
                  className="text-button"
                  aria-label={`Delete ${name}`}
                  onClick={(event) => {
                    keepFocusInList(event.currentTarget);
                    setPlaceStatus(
                      removeCustomPlace(place.id)
                        ? `${name} deleted from this device.`
                        : t("error.placeDeleteBlocked", { place: name }),
                    );
                  }}
                >
                  Delete
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {customPlaces.length < CUSTOM_PLACES_MAX ? (
        <div className="button-row">
          <button type="button" className="secondary-button" onClick={() => onPickPlace("custom")}>
            Add a place
          </button>
        </div>
      ) : (
        <p className="detail-hint">
          {t("error.placesFullHint", { max: CUSTOM_PLACES_MAX })}
        </p>
      )}
      <p className="detail-hint">
        You can also save a place you searched for: tap the star in the search box.
      </p>
      {/* Says what Remove and Delete did, also to screen readers. */}
      <p className="detail-hint" role="status">
        {placeStatus}
      </p>
        </section>
      ) : null}

      {tab === "alerts" ? (
        <section className="pane-group" aria-labelledby="settings-pane-title">
          <AlertsInfo />
          <div className="button-row">
            <button type="button" className="secondary-button" data-opens="alerts" onClick={() => onOpen("alerts")}>
              {alertText("entryButton")}
            </button>
          </div>
        </section>
      ) : null}

      {tab === "general" ? (
        <>
          <section className="pane-group" aria-labelledby="display-title">
            <h4 id="display-title">Display</h4>
            <label className="switch-row info-card">
              <span className="switch-text">
                <span id="motion-label" className="switch-label">
                  Moving background
                </span>
                <span id="motion-hint" className="detail-hint">
                  The slow blue background of the terms, Log in and Save account. Your choice stays on this
                  device.
                </span>
              </span>
              <span className="switch">
                <input
                  type="checkbox"
                  role="switch"
                  // Safari on iPhone: a haptic tick when it flips (the system setting).
                  {...{ switch: "" }}
                  checked={motion}
                  onChange={(event) => rememberBackgroundMotion(event.target.checked)}
                  aria-labelledby="motion-label"
                  aria-describedby="motion-hint"
                />
                <span className="switch-track" aria-hidden="true" />
              </span>
            </label>
            {/* WCAG 2.2.1: the time limit on messages can be turned off
                before meeting it. */}
            <label className="switch-row info-card">
              <span className="switch-text">
                <span id="keep-notices-label" className="switch-label">
                  Keep messages until I close them
                </span>
                <span id="keep-notices-hint" className="detail-hint">
                  Messages like &ldquo;Sighting posted&rdquo; close by themselves after 20 seconds.
                  Tapping or clicking one also keeps it. Your choice stays on this device.
                </span>
              </span>
              <span className="switch">
                <input
                  type="checkbox"
                  role="switch"
                  // Safari on iPhone: a haptic tick when it flips (the system setting).
                  {...{ switch: "" }}
                  checked={keepNotices}
                  onChange={(event) => rememberKeepNotices(event.target.checked)}
                  aria-labelledby="keep-notices-label"
                  aria-describedby="keep-notices-hint"
                />
                <span className="switch-track" aria-hidden="true" />
              </span>
            </label>
          </section>
          {onOpenSetup ? (
            <section className="pane-group" aria-labelledby="setup-entry-title">
              <h4 id="setup-entry-title">Setup</h4>
              <p>
                Go through your account, location, saved places{demo ? "" : " and alerts"} again, one step at a
                time.
              </p>
              <div className="button-row">
                <button type="button" className="secondary-button" onClick={onOpenSetup}>
                  Open setup
                </button>
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      {tab === "privacy" ? (
        <>
          <div className="pane-group">
            <ul className="link-rows">
              <li>
                <button type="button" className="link-row" data-opens="policy" onClick={() => onOpen("policy")}>
                  <span className="list-row-text">
                    <span className="list-row-label">Terms and privacy</span>
                    <span className="list-row-summary">What ICEPik keeps, who sees what, and for how long.</span>
                  </span>
                  <ChevronIcon direction="right" />
                </button>
              </li>
              <li>
                <button type="button" className="link-row" data-opens="clear" onClick={() => onOpen("clear")}>
                  <span className="list-row-text">
                    <span className="list-row-label">Clear this device</span>
                    <span className="list-row-summary">
                      Removes saved places from this browser and signs it out.
                    </span>
                  </span>
                  <ChevronIcon direction="right" />
                </button>
              </li>
            </ul>
          </div>
          <section className="pane-group settings-danger" aria-labelledby="delete-entry-title">
            <h4 id="delete-entry-title">Delete my account</h4>
            <p>
              {username ? "It asks for your password first. " : ""}Your sightings stay on the map until they
              expire, with no link to you.
            </p>
            <div className="button-row">
              <button
                type="button"
                className="danger-button"
                data-opens="delete"
                onClick={() => onOpen("delete")}
                disabled={!user}
              >
                Delete my account
              </button>
            </div>
          </section>
        </>
      ) : null}
    </>
  );
}

function AlertsInfo() {
  const { on } = useAlertSettings();
  // Just back from turning alerts on: the bell rings once (globals.css).
  const [ring] = useState(alertsJustTurnedOn);
  useEffect(() => forgetAlertsJustTurnedOn(), []);
  return (
    <div className="info-card">
      <span className="icon-chip" data-ring={(ring && on) || undefined}>
        <SettingsTabIcon tab="alerts" />
      </span>
      <p className="detail-hint">{alertText(on ? "entryOn" : "entryOff")}</p>
    </div>
  );
}

function SaveAccount({
  supabase,
  onBack,
  onSaved,
}: Props & { onBack: () => void; onSaved: (username: string, recoveryKey: string | null) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // For the sign-in with the new password that comes after saving.
  const captcha = useCaptcha("save-account", setMessage);
  // The field the message is about: it says it's invalid and points at it.
  const [field, setField] = useState<"username" | "password" | "repeat" | null>(null);
  const errorId = `${useId()}-error`;
  const invalid = (name: typeof field) =>
    field === name ? { "aria-invalid": true, "aria-describedby": errorId } : {};

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const usernameProblem = checkUsername(username);
    const passwordProblem = checkPassword(password);
    const repeatProblem = password === repeat ? null : t("error.passwordsDontMatch");
    if (usernameProblem || passwordProblem || repeatProblem) {
      setField(usernameProblem ? "username" : passwordProblem ? "password" : "repeat");
      focusInvalid(form);
      const code = usernameProblem ?? passwordProblem;
      return setMessage(code ? t(errorKey(code)) : repeatProblem);
    }

    setBusy(true);
    setMessage(null);
    setField(null);
    // Same user id: posts and votes stay with the account.
    const { error } = await supabase.auth.updateUser({ email: loginIdFor(username), password });
    if (error) {
      setBusy(false);
      const code = error.code ?? "";
      setField(
        ["email_exists", "user_already_exists", "email_address_invalid"].includes(code)
          ? "username"
          : code === "weak_password"
            ? "password"
            : null,
      );
      focusInvalid(form);
      return setMessage(t(errorKey(authErrorCode(error))));
    }
    // Saved. The database makes a recovery key only within 10 minutes of a
    // password sign-in, so sign in with the new password (this form's CAPTCHA
    // token), then make the key and show it once. If a step fails, the
    // account is still saved, and Settings offers to make the key.
    const name = normalizeUsername(username);
    const signInError = await signInWithPasswordAgain(supabase, loginIdFor(name), password, captcha.options);
    captcha.used();
    const { data: key } = signInError ? { data: null } : await supabase.rpc("create_recovery_key");
    setBusy(false);
    onSaved(name, typeof key === "string" && key ? key : null);
  }

  return (
    <form className="form account-form" onSubmit={save} noValidate>
      {/* Phones only (with :has(), tablets and desktop show the logo above the
          dialog instead): these read as sign-in pages there. */}
      <BrandLogo className="auth-logo" />
      {/* The card on phones; elsewhere this box doesn't exist (CSS). */}
      <div className="account-card">
        <h3>Save your account</h3>
        <ul className="warning-list">
          <li>Don&apos;t use your real name or a name people know you by.</li>
          <li>
            Next you get a recovery key. If you lose it and your password, this account can&apos;t
            be recovered.
          </li>
        </ul>
        <label>
          Username
          <input
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={20}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            {...invalid("username")}
          />
          <small>{USERNAME_RULES}</small>
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            {...invalid("password")}
          />
          <small>{PASSWORD_RULES}</small>
        </label>
        <label>
          Repeat password
          <input
            type="password"
            autoComplete="new-password"
            value={repeat}
            onChange={(event) => setRepeat(event.target.value)}
            {...invalid("repeat")}
          />
        </label>
        {captcha.widget}
        {message ? (
          <p id={errorId} className="form-error" role="alert">
            {message}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onBack} disabled={busy}>
            Back
          </button>
          <button type="submit" className="primary-button" disabled={busy || !captcha.ready}>
            {busy ? "Saving…" : "Save account"}
          </button>
        </div>
      </div>
    </form>
  );
}

function LogIn({
  supabase,
  user,
  activePosts,
  onNotice,
  onClose,
  onBack,
  onForgot,
  onNoKey,
}: Props & { onBack: () => void; onForgot: () => void; onNoKey: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const captchaMessage = useCaptchaMessage(setMessage);
  // "Username or password is wrong" is about both fields.
  const [wrong, setWrong] = useState(false);
  const errorId = `${useId()}-error`;
  const invalid = wrong ? { "aria-invalid": true, "aria-describedby": errorId } : {};
  const unsaved = user?.is_anonymous ?? false;

  async function logIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (checkUsername(username) || !password) {
      setWrong(true);
      focusInvalid(form, checkUsername(username) ? undefined : CURRENT_PASSWORD);
      return setMessage(t("error.loginWrong"));
    }

    setBusy(true);
    setMessage(null);
    setWrong(false);
    const { error } = await supabase.auth.signInWithPassword({
      email: loginIdFor(username),
      password,
      options: token ? { captchaToken: token } : undefined,
    });
    // A CAPTCHA token works once.
    if (captchaEnabled) setCaptchaReset((count) => count + 1);
    if (error) {
      setBusy(false);
      setWrong(error.code === "invalid_credentials");
      focusInvalid(form, CURRENT_PASSWORD);
      return setMessage(t(errorKey(authErrorCode(error))));
    }
    // A saved account without a recovery key (an interrupted save, or one
    // from before recovery keys) is asked once to make one.
    const { data: hasKey } = await supabase.rpc("has_recovery_key");
    setBusy(false);
    if (hasKey === false) return onNoKey();
    onNotice(`Logged in as ${username.trim().toLowerCase()}.`);
    onClose();
  }

  return (
    <form className="form account-form" onSubmit={logIn} noValidate>
      {/* Phones only (with :has(), tablets and desktop show the logo above the
          dialog instead): these read as sign-in pages there. */}
      <BrandLogo className="auth-logo" />
      {/* The card on phones; elsewhere this box doesn't exist (CSS). */}
      <div className="account-card">
        <h3>Log in to a saved account</h3>
        {unsaved ? (
          <ul className="warning-list">
            <li>
              This device&apos;s account isn&apos;t saved
              {activePosts ? `, and it has ${activePosts} sighting${activePosts === 1 ? "" : "s"} on the map` : ""}.
              If you log in to another account, you can&apos;t get back to this one.
            </li>
          </ul>
        ) : null}
        <label>
          Username
          <input
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={20}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            {...invalid}
          />
        </label>
        {/* "Forgot password?" sits on the label's line, so nothing moves. */}
        <div className="field-with-link">
          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              {...invalid}
            />
          </label>
          <button
            type="button"
            className="text-button field-link"
            data-opens="forgot"
            onClick={onForgot}
            disabled={busy}
          >
            Forgot password?
          </button>
        </div>
        {captchaEnabled ? (
          <Captcha
            action="login"
            onToken={(next) => {
              setToken(next);
              // The widget retries on its own after some errors.
              if (next) captchaMessage.clear();
            }}
            onError={captchaMessage.show}
            resetKey={captchaReset}
          />
        ) : null}
        {message ? (
          <p id={errorId} className="form-error" role="alert">
            {message}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onBack} disabled={busy}>
            Back
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={busy || (captchaEnabled && !token)}
          >
            {busy ? "Logging in…" : "Log in"}
          </button>
        </div>
      </div>
    </form>
  );
}

function DeleteAccount({ supabase, user, onNotice, onClose, onBack }: Props & { onBack: () => void }) {
  // A saved account must sign in with its password first: the database
  // deletes one only within 10 minutes of a password sign-in, so someone
  // holding an unlocked phone can't delete it. Anonymous accounts have no
  // password. "Saved" means the same as in the database: the account has a
  // login ID, which is also what the sign-in uses.
  const loginId = user?.email ? user.email : null;
  const username = usernameOf(user) ?? loginId;
  const demo = useDemo();
  const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const captchaMessage = useCaptchaMessage(setMessage);
  const [wrongPassword, setWrongPassword] = useState(false);
  const errorId = `${useId()}-error`;
  const invalid = wrongPassword ? { "aria-invalid": true, "aria-describedby": errorId } : {};

  async function deleteAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (loginId !== null && !password) {
      setWrongPassword(true);
      focusInvalid(form);
      return setMessage(t("error.deleteAccountPasswordMissing"));
    }

    setBusy(true);
    setMessage(null);
    setWrongPassword(false);
    if (loginId !== null) {
      const {
        data: { session: before },
      } = await supabase.auth.getSession();
      const { error } = await supabase.auth.signInWithPassword({
        email: loginId,
        password,
        options: token ? { captchaToken: token } : undefined,
      });
      // A CAPTCHA token works once.
      if (captchaEnabled) setCaptchaReset((count) => count + 1);
      if (error) {
        setBusy(false);
        setWrongPassword(error.code === "invalid_credentials");
        focusInvalid(form);
        return setMessage(
          t(errorKey(error.code === "invalid_credentials" ? "passwordWrong" : authErrorCode(error))),
        );
      }
      // Signing in started a new session. End the one it replaced, so its
      // IP address and browser don't stay on the server if deleting fails.
      // This only needs that session's own token, not a secret key.
      if (before) await supabase.auth.admin.signOut(before.access_token, "local").catch(() => undefined);
    }

    const { error } = await supabase.rpc("delete_my_account");
    if (error) {
      setBusy(false);
      // P0001: one of ICEPik's own database checks; its code (lib/errors.ts).
      return setMessage(t(errorKey(databaseErrorCode(error))));
    }
    // Push alerts have no account, so they outlive it: turn them off too.
    // Not on /demo, where the account is the demo's.
    if (!demo) await disableAlerts();
    // The account is gone, so just clear this device's session.
    await supabase.auth.signOut({ scope: "local" });
    onNotice("Your account was deleted. Its sightings stay on the map until they expire.");
    onClose();
  }

  return (
    <form className="form" onSubmit={deleteAccount} noValidate>
      <h3>Delete my account</h3>
      <p>
        This permanently deletes your account, your username if you saved one, and the private
        record of what you posted and voted on. Your sightings stay on the map until they expire,
        with no link to you. This can&apos;t be undone.
      </p>
      {loginId !== null ? (
        <>
          {/* Tells password managers which saved login to fill. */}
          <input type="text" name="username" autoComplete="username" value={username ?? ""} readOnly hidden />
          <label>
            <span>
              Password for <span translate="no">{username}</span>
            </span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              {...invalid}
            />
            <small>Needed to delete a saved account.</small>
          </label>
          {captchaEnabled ? (
            <Captcha
              action="delete-account"
              onToken={(next) => {
                setToken(next);
                // The widget retries on its own after some errors.
                if (next) captchaMessage.clear();
              }}
              onError={captchaMessage.show}
              resetKey={captchaReset}
            />
          ) : null}
        </>
      ) : null}
      {message ? (
        <p id={errorId} className="form-error" role="alert">
          {message}
        </p>
      ) : null}
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onBack} disabled={busy}>
          Cancel
        </button>
        <button
          type="submit"
          className="danger-button"
          disabled={busy || (loginId !== null && captchaEnabled && !token)}
        >
          {busy ? "Deleting…" : "Delete my account"}
        </button>
      </div>
    </form>
  );
}

function ClearDevice({ supabase, user, onBack }: Props & { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const demo = useDemo();

  async function clearDevice() {
    setBusy(true);
    // Push alerts belong to this browser, so they go on /demo too. First, so
    // the server's copy is deleted with the stored id and secret before
    // anything is cleared ("Keep the server in step").
    await disableAlerts();
    // Then storage. Forgetting the accepted policy returns to the first
    // screen, which unmounts the map and its auth listener. Signing out first
    // would let AccountStarter create a new account before the terms show.
    clearDeviceStorage();
    // Sign out of the other project as well (the real map's account on /demo,
    // the demo's on the real map): both sessions live in this browser, and the
    // next person to open the other page would otherwise get that account.
    const other = projectFor(!demo).configured ? createClient(!demo, false) : null;
    const [own, others] = await Promise.all([
      supabase.auth.signOut({ scope: "local" }),
      other?.auth.signOut({ scope: "local" }),
    ]);
    // When signOut() can't remove a session (offline with an expired token),
    // delete it here, so the next person who agrees doesn't get that account.
    if (own.error) forgetSession(demo);
    if (other && others?.error) forgetSession(!demo);
  }

  return (
    <div className="form">
      <h3>Clear this device</h3>
      <p>
        This deletes your saved places from this browser and signs this device out of ICEPik and its demo. You&apos;ll see
        the terms again next time.
        {user?.is_anonymous
          ? " Your account isn't saved, so you won't be able to get back to it or its posts."
          : " You can log back in with your username and password."}
      </p>
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onBack} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="danger-button" onClick={clearDevice} disabled={busy}>
          {busy ? "Clearing…" : "Clear this device"}
        </button>
      </div>
    </div>
  );
}
