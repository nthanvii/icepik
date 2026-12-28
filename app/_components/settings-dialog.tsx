"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  MIN_PASSWORD_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  authErrorCode,
  checkPassword,
  checkUsername,
  loginIdFor,
  normalizeUsername,
  usernameOf,
} from "@/lib/accounts";
import { disableAlerts, useAlertSettings } from "@/lib/alerts/client";
import { databaseErrorCode } from "@/lib/errors";
import { type MessageKey } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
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
import { ALERT_SQUARE_M, ONE_MILE_M, distanceMeters } from "@/lib/geo";
import { useUnits } from "@/lib/units";
import type { Sighting } from "@/lib/sightings";
import { projectFor } from "@/lib/supabase/config";
import { forgetSession, type Client } from "@/lib/supabase/client";
import type { ProfileTotals } from "@/lib/use-my-activity";
import { useProfileAvatar } from "@/lib/avatar";
import { enterToNextEmpty, focusInvalid, keepFocusInList } from "@/lib/focus";
import { useLayout } from "@/lib/layout";
import { useBackStep } from "@/lib/use-back-layers";
import {
  AskForRecoveryKey,
  ForgotPassword,
  errorMsg,
  MakeRecoveryKey,
  RecoveryKeyShown,
  signInWithPasswordAgain,
  useCaptchaMessage,
  useCaptcha,
  useKeepOpen,
  type Msg,
  type ShownKey,
} from "./account-recovery";
import { AlertsSettings } from "./alerts-settings";
import { BrandLogo } from "./brand-logo";
import { useDemo } from "./demo-context";
import { Captcha, captchaEnabled } from "./captcha";
import { HoldButton } from "./hold-button";
import { ChevronIcon, PlaceIcon } from "./icons";
import { ProfileAvatar } from "./profile-avatar";
import { SETTINGS_TABS, SettingsTabIcon, settingsTabs, type SettingsTab } from "./settings-tabs";
import { BackLink, SplitList, SplitTabs, type SplitItem } from "./split-view";
import { PolicyText } from "./policy";
import { LanguageChoice } from "./language-choice";
import { ThemeChoice } from "./theme-choice";
import { UnitsChoice } from "./units-choice";

// How long the red buttons are held before the step that deletes.
const DELETE_HOLD_SECONDS = 10;
const CLEAR_HOLD_SECONDS = 5;
// How long Clear this device waits for the session, to end it on the server.
const SESSION_WAIT_MS = 3000;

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
  | "forgot"
  | "key"
  | "newkey"
  | "nokey";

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
  onNotice: (message: Msg) => void;
  onClose: () => void;
  // Sets what closing Settings (Close, Escape, a click outside) must ask
  // first, or null to close at once.
  onCloseGuard: (question: string | null) => void;
  // Whether a recovery key is being made: nothing closes Settings then.
  onBusy: (busy: boolean) => void;
  // Whether a form is open (or a new recovery key), not just a section to read
  // or switch: a tapped alert closes Settings only without one.
  onForm: (open: boolean) => void;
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

export function SettingsDialog(outerProps: Props) {
  const { t } = useT();
  const { start, onExit } = outerProps;
  // In the setup, "close Settings" means the account step is over.
  const props: Props = onExit ? { ...outerProps, onClose: () => onExit(true) } : outerProps;
  const { supabase, user, reloadActivity, onNotice, onClose, onCloseGuard, onForm } = props;
  const [view, setView] = useState<View>(start ?? "main");
  const demo = useDemo();
  // Phones show the sections as a list that opens each one (null: the list);
  // tablets and desktop show them as tabs beside the content, one always open.
  const compact = useLayout() === "phone";
  // Kept here, not in a view, so Back from Log in, Terms or Clear this
  // device returns to the same section.
  const [tab, setTab] = useState<SettingsTab | null>(
    props.startTab && settingsTabs(demo).some((item) => item.id === props.startTab) ? props.startTab : null,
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
    // The question is finished text, so it is set again if the language changes.
    onCloseGuard(view === "key" ? t("settings.closeWithKey") : null);
  }, [view, onCloseGuard, t]);
  useEffect(() => () => onCloseGuard(null), [onCloseGuard]);

  const formOpen = view !== "main" && view !== "policy";
  useEffect(() => {
    onForm(formOpen);
    return () => onForm(false);
  }, [formOpen, onForm]);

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
      onNotice({ key: "settings.noticeAccountSaved", values: { username: shown.username } });
      return go("main", '[data-opens="newkey"]');
    }
    if (shown.reason === "reset" && !shown.signedIn) {
      onNotice({ key: "settings.noticePasswordChanged" });
      return go("login");
    }
    if (shown.reason === "reset" || opener.current !== "newkey") {
      // After a reset or a log-in, Settings closes as after any log-in.
      onNotice({ key: "settings.noticeLoggedIn", values: { username: shown.username } });
      return onClose();
    }
    setHasKey(true);
    onNotice({ key: shown.reason === "first" ? "settings.noticeKeyReadyFirst" : "settings.noticeKeyReadyNew" });
    go("main", '[data-opens="newkey"]');
  }

  // Main and the screens that stay inside a section (Terms, Clear, Delete)
  // show in the section's pane. Log in, Save account and the recovery
  // screens have their own layout, over the lamp.
  const inShell = !onExit && ["main", "delete", "clear", "policy"].includes(view);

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
        {view === "delete" ? <DeleteAccount {...props} onBack={back} /> : null}
        {view === "clear" ? <ClearDevice {...props} onBack={back} /> : null}
        {view === "policy" ? (
          <>
            <PolicyText />
            {/* Stays in view while the terms scroll, so you can go back from anywhere. */}
            <div className="form-actions sticky-actions">
              <button type="button" className="secondary-button" onClick={back}>
                {t("settings.policyBack")}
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
            onNotice({ key: "settings.noticeSavedNoKey" });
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
          onBusy={props.onBusy}
          onBack={() => go("login", '[data-opens="forgot"]')}
          onKey={showKey}
        />
      ) : null}
      {view === "newkey" ? (
        <MakeRecoveryKey
          supabase={supabase}
          user={user}
          hasKey={hasKey}
          onBusy={props.onBusy}
          onBack={back}
          onKey={showKey}
        />
      ) : null}
      {view === "nokey" ? (
        <AskForRecoveryKey
          supabase={supabase}
          username={username ?? ""}
          onBusy={props.onBusy}
          onLater={() => {
            onNotice({ key: "settings.noticeLoggedIn", values: { username: username ?? "" } });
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
  const { t, tp } = useT();
  const demo = useDemo();
  const tabs = settingsTabs(demo);
  const motion = useBackgroundMotion();
  const { on: alertsOn } = useAlertSettings();
  const username = usernameOf(user);
  const placeCount = (places.home ? 1 : 0) + (places.work ? 1 : 0) + customPlaces.length;
  // Phones: a line under each section's name, so the list says where things stand.
  const summary: Record<SettingsTab, string> = {
    account: username ? t("settings.summaryAccountSaved", { username }) : t("settings.summaryAccountNotSaved"),
    places: placeCount ? tp("settings.summaryPlaces", placeCount) : t("settings.summaryPlacesNone"),
    alerts: alertsOn ? t("settings.summaryAlertsOn") : t("settings.summaryAlertsOff"),
    general: motion ? t("settings.summaryMotionOn") : t("settings.summaryMotionOff"),
    privacy: t("settings.summaryPrivacy"),
  };

  const items: SplitItem<SettingsTab>[] = tabs.map((tab) => ({
    id: tab.id,
    label: t(tab.label),
    icon: <SettingsTabIcon tab={tab.id} />,
    summary: summary[tab.id],
  }));

  if (compact) {
    return (
      <div className="split" data-layout="compact">
        {tab === null ? (
          <>
            <ProfileCard user={user} />
            <SplitList items={items} label={t("settings.sectionsLabel")} rowAttr="data-tab-row" onChoose={onTab} />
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
          label={t("settings.sectionsLabel")}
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
  const { t } = useT();
  const demo = useDemo();
  const { avatar } = useProfileAvatar(user);
  const username = usernameOf(user);
  return (
    <div className="settings-profile">
      <ProfileAvatar avatar={avatar} className="avatar-large" />
      <span className="settings-profile-text">
        <span className="settings-profile-name">
          {username ?? (user ? t("settings.profileAnonymous") : t("settings.profileSettingUp"))}
        </span>
        <span className="settings-profile-status">
          {demo
            ? t("settings.profileDemo")
            : username
              ? t("settings.profileSaved")
              : t("settings.profileDeviceOnly")}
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
  const { t, tp, tr } = useT();
  const units = useUnits();
  const username = usernameOf(user);
  const motion = useBackgroundMotion();
  const keepNotices = useKeepNotices();
  const demo = useDemo();
  // What Remove and Delete did: the message's key and the place it names (Home
  // or Work by code, so its name follows the language, or a name the person
  // typed), turned into text when shown.
  const [placeStatus, setPlaceStatus] = useState<{ key: MessageKey; place: PlaceName | { text: string } } | null>(
    null,
  );
  const placeName = (place: PlaceName | { text: string }) => (typeof place === "string" ? t(`place.${place}`) : place.text);
  const meta = SETTINGS_TABS.find((item) => item.id === tab)!;
  const { on: alertsOn } = useAlertSettings();
  const leadKey: MessageKey | null =
    tab === "alerts" ? (alertsOn ? "alerts.entryOn" : "alerts.whatAlertsDo") : meta.lead;
  const lead = leadKey ? t(leadKey, { size: units.within(ALERT_SQUARE_M) }) : "";
  const nearby = (place: SavedPlace) => {
    const near = sightings.filter(
      (s) => distanceMeters(place.lat, place.lng, s.lat, s.lng) <= ONE_MILE_M,
    ).length;
    return tp("settings.placeNearby", near, { distance: units.within(ONE_MILE_M) });
  };

  return (
    <>
      {compact ? (
        <BackLink onClick={onList}>{t("settings.allSettings")}</BackLink>
      ) : null}
      <header className="page-head">
        <h3 id="settings-pane-title" tabIndex={-1}>
          {t(meta.label)}
        </h3>
        {lead ? <p>{lead}</p> : null}
      </header>

      {tab === "account" ? (
        <>
          {demo ? (
            <div className="setup-note">
              <p>{t("settings.demoAccountNote")}</p>
            </div>
          ) : null}
          <section className="pane-group" aria-labelledby="account-title">
            <h4 id="account-title">{username ? t("settings.accountHeadingSaved") : t("settings.accountHeadingDevice")}</h4>
            {username ? (
              <p>{tr("settings.accountSaved", { username }, { name: (c) => <strong translate="no">{c}</strong> })}</p>
            ) : (
              <p>{t("settings.accountAnonymous")}</p>
            )}
            <div className="button-row">
              {username ? null : (
                <button type="button" className="primary-button" data-opens="save" onClick={() => onOpen("save")} disabled={!user}>
                  {t("settings.saveAccountButton")}
                </button>
              )}
              <button type="button" className="secondary-button" data-opens="login" onClick={() => onOpen("login")}>
                {username ? t("settings.loginAnotherButton") : t("settings.loginButton")}
              </button>
            </div>
            {user === null ? <p className="detail-hint">{t("error.accountSettingUp")}</p> : null}
          </section>

          <section className="pane-group" aria-labelledby="activity-title">
            <h4 id="activity-title">{t("settings.activityHeading")}</h4>
            <dl className="totals">
              <div>
                <dt>{t("settings.activityPosted")}</dt>
                <dd>{profile?.sightings_posted ?? "–"}</dd>
              </div>
              <div>
                <dt>{t("settings.activityVotes")}</dt>
                <dd>{profile?.votes_cast ?? "–"}</dd>
              </div>
              <div>
                <dt>{t("settings.activityOnMap")}</dt>
                <dd>{activePosts}</dd>
              </div>
            </dl>
          </section>

          {username ? (
            <section className="pane-group" aria-labelledby="recovery-title">
              <h4 id="recovery-title">{t("settings.recoveryHeading")}</h4>
              {hasKey === false ? <p>{t("settings.recoveryNone")}</p> : <p>{t("settings.recoveryHave")}</p>}
              <div className="button-row">
                <button
                  type="button"
                  className={hasKey === false ? "primary-button" : "secondary-button"}
                  data-opens="newkey"
                  onClick={() => onOpen("newkey")}
                >
                  {hasKey === false ? t("settings.recoveryMakeFirst") : t("settings.recoveryMakeNew")}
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
                <span className="row-address">{t(`place.${name}`)}</span>
                <span className="row-meta">{place ? nearby(place) : t("settings.placeNotSet")}</span>
              </span>
              <span className="place-actions">
                {place ? (
                  <>
                    <button
                      type="button"
                      className="text-button"
                      aria-label={t("settings.placeShowAria", { place: t(`place.${name}`) })}
                      onClick={() => onShowPlace(place)}
                    >
                      {t("settings.placeShow")}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      aria-label={t("settings.placeRemoveAria", { place: t(`place.${name}`) })}
                      onClick={(event) => {
                        keepFocusInList(event.currentTarget);
                        setPlaceStatus({
                          key: savePlace(name, null) ? "settings.placeRemoved" : "error.placeRemoveBlocked",
                          place: name,
                        });
                      }}
                    >
                      {t("settings.placeRemove")}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="text-button"
                    aria-label={t("settings.placeSetOnMapAria", { place: t(`place.${name}`) })}
                    onClick={() => onPickPlace(name)}
                  >
                    {t("settings.placeSetOnMap")}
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
                  aria-label={t("settings.placeShowAria", { place: name })}
                  onClick={() => onShowPlace(place)}
                >
                  {t("settings.placeShow")}
                </button>
                <button
                  type="button"
                  className="text-button"
                  aria-label={t("settings.placeDeleteAria", { place: name })}
                  onClick={(event) => {
                    keepFocusInList(event.currentTarget);
                    setPlaceStatus({
                      key: removeCustomPlace(place.id) ? "settings.placeDeleted" : "error.placeDeleteBlocked",
                      place: { text: name },
                    });
                  }}
                >
                  {t("settings.placeDelete")}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {customPlaces.length < CUSTOM_PLACES_MAX ? (
        <div className="button-row">
          <button type="button" className="secondary-button" onClick={() => onPickPlace("custom")}>
            {t("settings.placeAdd")}
          </button>
        </div>
      ) : (
        <p className="detail-hint">
          {t("error.placesFullHint", { max: CUSTOM_PLACES_MAX })}
        </p>
      )}
      <p className="detail-hint">{t("settings.placesSearchHint")}</p>
      {/* Says what Remove and Delete did, also to screen readers. */}
      <p className="detail-hint" role="status">
        {placeStatus ? t(placeStatus.key, { place: placeName(placeStatus.place) }) : ""}
      </p>
        </section>
      ) : null}

      {tab === "alerts" ? (
        <AlertsSettings places={places} customPlaces={customPlaces} />
      ) : null}

      {tab === "general" ? (
        <>
          <section className="pane-group" aria-labelledby="display-title">
            <h4 id="display-title">{t("settings.displayHeading")}</h4>
            <div className="info-card theme-card">
              <p id="language-label" className="switch-label">
                {t("language.label")}
              </p>
              <LanguageChoice labelledBy="language-label" />
            </div>
            <div className="info-card theme-card">
              <p id="theme-label" className="switch-label">
                {t("theme.label")}
              </p>
              <ThemeChoice labelledBy="theme-label" />
            </div>
            <div className="info-card theme-card">
              <p id="units-label" className="switch-label">
                {t("units.label")}
              </p>
              <UnitsChoice labelledBy="units-label" />
            </div>
            <label className="switch-row info-card">
              <span className="switch-text">
                <span id="motion-label" className="switch-label">
                  {t("settings.motionLabel")}
                </span>
                <span id="motion-hint" className="detail-hint">
                  {t("settings.motionHint")}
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
                  {t("settings.keepLabel")}
                </span>
                <span id="keep-notices-hint" className="detail-hint">
                  {t("settings.keepHint")}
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
              <h4 id="setup-entry-title">{t("settings.setupHeading")}</h4>
              <p>{demo ? t("settings.setupIntroDemo") : t("settings.setupIntro")}</p>
              <div className="button-row">
                <button type="button" className="secondary-button" onClick={onOpenSetup}>
                  {t("settings.setupButton")}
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
                    <span className="list-row-label">{t("settings.termsRow")}</span>
                  </span>
                  <ChevronIcon direction="right" />
                </button>
              </li>
              <li>
                <button type="button" className="link-row" data-opens="clear" onClick={() => onOpen("clear")}>
                  <span className="list-row-text">
                    <span className="list-row-label">{t("settings.clearRow")}</span>
                    <span className="list-row-summary">{t("settings.clearRowSummary")}</span>
                  </span>
                  <ChevronIcon direction="right" />
                </button>
              </li>
              <li>
                <button type="button" className="link-row" data-opens="delete" onClick={() => onOpen("delete")} disabled={!user}>
                  <span className="list-row-text">
                    <span className="list-row-label">{t("settings.deleteHeading")}</span>
                    <span className="list-row-summary">
                      {username ? t("settings.deleteIntroSaved") : t("settings.deleteIntro")}
                    </span>
                  </span>
                  <ChevronIcon direction="right" />
                </button>
              </li>
            </ul>
          </div>
        </>
      ) : null}
    </>
  );
}

// Whether a form is still on screen when its work ends: the person may have
// closed it, or gone Back, and be somewhere else by then.
function useOnScreen() {
  const onScreen = useRef(false);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);
  return onScreen;
}

function SaveAccount({
  supabase,
  onBusy,
  onBack,
  onSaved,
}: Props & { onBack: () => void; onSaved: (username: string, recoveryKey: string | null) => void }) {
  const { t } = useT();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  useKeepOpen(busy, onBusy);
  const [message, setMessage] = useState<Msg | null>(null);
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
    const repeatProblem = password === repeat ? null : errorMsg("passwordsDontMatch");
    if (usernameProblem || passwordProblem || repeatProblem) {
      setField(usernameProblem ? "username" : passwordProblem ? "password" : "repeat");
      focusInvalid(form);
      const code = usernameProblem ?? passwordProblem;
      return setMessage(code ? errorMsg(code) : repeatProblem);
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
      return setMessage(errorMsg(authErrorCode(error)));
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
    <form className="form account-form" onSubmit={save} onKeyDown={enterToNextEmpty} noValidate>
      {/* Phones only (with :has(), tablets and desktop show the logo above the
          dialog instead): these read as sign-in pages there. */}
      <BrandLogo className="auth-logo" />
      {/* The card on phones; elsewhere this box doesn't exist (CSS). */}
      <div className="account-card">
        <h3>{t("settings.saveTitle")}</h3>
        <ul className="warning-list">
          <li>{t("settings.saveWarnName")}</li>
          <li>{t("settings.saveWarnKey")}</li>
        </ul>
        <label>
          {t("settings.saveUsernameLabel")}
          <input
            required
            autoComplete="username"
            enterKeyHint="next"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={USERNAME_MAX_LENGTH}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            {...invalid("username")}
          />
          <small>{t("account.usernameRules", { min: USERNAME_MIN_LENGTH, max: USERNAME_MAX_LENGTH })}</small>
        </label>
        <label>
          {t("settings.savePasswordLabel")}
          <input
            type="password"
            required
            autoComplete="new-password"
            enterKeyHint="next"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            {...invalid("password")}
          />
          <small>{t("account.passwordRules", { min: MIN_PASSWORD_LENGTH })}</small>
        </label>
        <label>
          {t("settings.saveRepeatLabel")}
          <input
            type="password"
            required
            autoComplete="new-password"
            enterKeyHint="go"
            value={repeat}
            onChange={(event) => setRepeat(event.target.value)}
            {...invalid("repeat")}
          />
        </label>
        {captcha.widget}
        {message ? (
          <p id={errorId} className="form-error" role="alert">
            {t(message.key, message.values)}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onBack} disabled={busy}>
            {t("settings.saveBack")}
          </button>
          <button type="submit" className="primary-button" disabled={busy || !captcha.ready}>
            {busy ? t("settings.saving") : t("settings.saveSubmit")}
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
  const { t, tp } = useT();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const onScreen = useOnScreen();
  const [message, setMessage] = useState<Msg | null>(null);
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
      return setMessage(errorMsg("loginWrong"));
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
      return setMessage(errorMsg(authErrorCode(error)));
    }
    // A saved account without a recovery key (an interrupted save, or one
    // from before recovery keys) is asked once to make one.
    const { data: hasKey } = await supabase.rpc("has_recovery_key");
    setBusy(false);
    if (hasKey === false && onScreen.current) return onNoKey();
    onNotice({ key: "settings.noticeLoggedIn", values: { username: username.trim().toLowerCase() } });
    if (onScreen.current) onClose();
  }

  return (
    <form className="form account-form" onSubmit={logIn} onKeyDown={enterToNextEmpty} noValidate>
      {/* Phones only (with :has(), tablets and desktop show the logo above the
          dialog instead): these read as sign-in pages there. */}
      <BrandLogo className="auth-logo" />
      {/* The card on phones; elsewhere this box doesn't exist (CSS). */}
      <div className="account-card">
        <h3>{t("settings.loginTitle")}</h3>
        {unsaved ? (
          <ul className="warning-list">
            <li>
              {activePosts ? tp("settings.loginUnsavedWarningPosts", activePosts) : t("settings.loginUnsavedWarning")}
            </li>
          </ul>
        ) : null}
        <label>
          {t("settings.loginUsernameLabel")}
          <input
            required
            autoComplete="username"
            enterKeyHint="next"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={USERNAME_MAX_LENGTH}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            {...invalid}
          />
        </label>
        {/* "Forgot password?" sits on the label's line, so nothing moves. */}
        <div className="field-with-link">
          <label>
            {t("settings.loginPasswordLabel")}
            <input
              type="password"
              required
              autoComplete="current-password"
              enterKeyHint="go"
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
            {t("settings.loginForgot")}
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
            {t(message.key, message.values)}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onBack} disabled={busy}>
            {t("settings.loginBack")}
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={busy || (captchaEnabled && !token)}
          >
            {busy ? t("settings.loggingIn") : t("settings.loginSubmit")}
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
  const { t, tr } = useT();
  const demo = useDemo();
  const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const onScreen = useOnScreen();
  const [message, setMessage] = useState<Msg | null>(null);
  const captchaMessage = useCaptchaMessage(setMessage);
  const [wrongPassword, setWrongPassword] = useState(false);
  const errorId = `${useId()}-error`;
  const invalid = wrongPassword ? { "aria-invalid": true, "aria-describedby": errorId } : {};
  // The button was held to the end: now the password, or the last question.
  const [held, setHeld] = useState(false);
  const last = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (held) last.current?.querySelector<HTMLElement>(`${CURRENT_PASSWORD}, .last-question`)?.focus();
  }, [held]);

  async function deleteAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (loginId !== null && !password) {
      setWrongPassword(true);
      focusInvalid(form);
      return setMessage(errorMsg("deleteAccountPasswordMissing"));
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
        return setMessage(errorMsg(error.code === "invalid_credentials" ? "passwordWrong" : authErrorCode(error)));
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
      return setMessage(errorMsg(databaseErrorCode(error)));
    }
    // Push alerts have no account, so they outlive it: turn them off too.
    // Not on /demo, where the account is the demo's.
    if (!demo) await disableAlerts();
    // The account is gone, so just clear this device's session.
    await supabase.auth.signOut({ scope: "local" });
    onNotice({ key: "settings.noticeAccountDeleted" });
    if (onScreen.current) onClose();
  }

  if (!held) {
    return (
      <div className="form">
        <h3>{t("settings.deleteTitle")}</h3>
        <p>{t("settings.deleteWarning")}</p>
        <HoldButton
          seconds={DELETE_HOLD_SECONDS}
          label={t("settings.deleteSubmit")}
          onHeld={() => setHeld(true)}
          onCancel={onBack}
          cancelLabel={t("settings.deleteCancel")}
        />
      </div>
    );
  }

  return (
    <form
      ref={last}
      className="form"
      onSubmit={deleteAccount}
      noValidate
      // An Enter key still down from the count doesn't send the form.
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.repeat) event.preventDefault();
      }}
    >
      <h3>{t("settings.deleteTitle")}</h3>
      <p>{t("settings.deleteWarning")}</p>
      {loginId !== null ? (
        <>
          {/* Tells password managers which saved login to fill. */}
          <input type="text" name="username" autoComplete="username" value={username ?? ""} readOnly hidden />
          <label>
            <span>
              {tr("settings.deletePasswordLabel", { username: username ?? "" }, { user: (c) => <span translate="no">{c}</span> })}
            </span>
            <input
              type="password"
              required
              autoComplete="current-password"
              enterKeyHint="go"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              {...invalid}
            />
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
      ) : (
        <p className="last-question" tabIndex={-1}>
          {t("settings.deleteConfirm")}
        </p>
      )}
      {message ? (
        <p id={errorId} className="form-error" role="alert">
          {t(message.key, message.values)}
        </p>
      ) : null}
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onBack} disabled={busy}>
          {t("settings.deleteCancel")}
        </button>
        <button
          type="submit"
          className="danger-button"
          disabled={busy || (loginId !== null && captchaEnabled && !token)}
        >
          {busy ? t("settings.deleting") : t("settings.deleteSubmit")}
        </button>
      </div>
    </form>
  );
}

function ClearDevice({ supabase, user, onBack }: Props & { onBack: () => void }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const demo = useDemo();
  // The button was held to the end: now the last question.
  const [held, setHeld] = useState(false);
  const question = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (held) question.current?.focus();
  }, [held]);

  async function clearDevice() {
    setBusy(true);
    // Push alerts belong to this browser, so they go on /demo too. First, so
    // the server's copy is deleted with the stored id and secret before
    // anything is cleared ("Keep the server in step").
    await disableAlerts();
    // The token that ends the session on the server. A session that has run
    // out is renewed first, which can take long: no longer than this.
    const token = await Promise.race([
      supabase.auth.getSession().then(({ data }) => data.session?.access_token),
      new Promise<undefined>((resolve) => window.setTimeout(resolve, SESSION_WAIT_MS)),
    ]).catch(() => undefined);
    // Then everything on this device, in one step without waiting: forgetting
    // the accepted policy brings back the terms, and people put the phone away
    // or hand it over when they see them. Both sessions live in this browser,
    // the map's and the demo's, and this page can't reach the other one's
    // server, so that session only ends here. An answer from ICEPik's server
    // that is still on its way can hold the renewed session (lib/supabase/
    // proxy.ts) and would put it back: stop() drops every open request.
    window.stop();
    clearDeviceStorage();
    forgetSession(demo);
    if (projectFor(!demo).configured) forgetSession(!demo);
    if (token) void supabase.auth.admin.signOut(token, "local").catch(() => undefined);
  }

  return (
    <div className="form">
      <h3>{t("settings.clearTitle")}</h3>
      <p>{user?.is_anonymous ? t("settings.clearIntroAnonymous") : t("settings.clearIntroSaved")}</p>
      {held ? (
        <>
          <p ref={question} className="last-question" tabIndex={-1}>
            {t("settings.clearConfirm")}
          </p>
          <div className="form-actions">
            <button type="button" className="secondary-button" onClick={onBack} disabled={busy}>
              {t("settings.clearCancel")}
            </button>
            <button type="button" className="danger-button" onClick={clearDevice} disabled={busy}>
              {busy ? t("settings.clearing") : t("settings.clearConfirmSubmit")}
            </button>
          </div>
        </>
      ) : (
        <HoldButton
          seconds={CLEAR_HOLD_SECONDS}
          label={t("settings.clearSubmit")}
          onHeld={() => setHeld(true)}
          onCancel={onBack}
          cancelLabel={t("settings.clearCancel")}
        />
      )}
    </div>
  );
}
