"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usernameOf } from "@/lib/accounts";
import { useMarker } from "@/lib/block";
import { useAlertSettings } from "@/lib/alerts/client";
import { type MessageKey } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import {
  useBackgroundMotion,
  type CustomPlace,
  type PlaceName,
  type SavedPlace,
  type SavedPlaces,
} from "@/lib/device-storage";
import { ALERT_SQUARE_M } from "@/lib/geo";
import { useUnits } from "@/lib/units";
import type { Sighting } from "@/lib/sightings";
import type { Client } from "@/lib/supabase/client";
import type { ProfileTotals } from "@/lib/use-my-activity";
import type { ProfileAvatar as ProfileAvatarState } from "@/lib/avatar";
import { startAtTop } from "@/lib/focus";
import { useLayout } from "@/lib/layout";
import { useBackStep } from "@/lib/use-back-layers";
import type { Msg } from "./account-form-parts";
import { LogIn, SaveAccount } from "./account-forms";
import { AskForRecoveryKey, ForgotPassword, MakeRecoveryKey, RecoveryKeyShown, type ShownKey } from "./account-recovery";
import { AlertsSettings } from "./alerts-settings";
import { ClearDevice, DeleteAccount } from "./delete-forms";
import type { PlaceSaid } from "./places-list";
import { PolicyText } from "./policy";
import { ProfileAvatar } from "./profile-avatar";
import { AccountSection, GeneralSection, PlacesSection, PrivacySection } from "./settings-sections";
import { SETTINGS_TABS, SettingsTabIcon, type SettingsTab } from "./settings-tabs";
import { BackLink, SplitList, SplitTabs, type SplitItem } from "./split-view";

// forgot: "Forgot password?" from Log in. key: a recovery key, shown once.
// newkey: "Make a new recovery key". nokey: the offer to make one after
// logging in to an account without one (account-recovery.tsx).
export type View =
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
  // The picture is worked out once, on the map screen: it takes a moment.
  avatar: ProfileAvatarState["avatar"];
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
  // Settings opens at Log in (the message about being logged out).
  atLogin?: boolean;
  // The Account section is on screen, and there is no account.
  onNeedAccount?: () => void;
};
type Props = SettingsProps;

export function SettingsDialog(outerProps: Props) {
  const { t } = useT();
  const { start, onExit } = outerProps;
  // In the setup, "close Settings" means the account step is over.
  const props: Props = onExit ? { ...outerProps, onClose: () => onExit(true) } : outerProps;
  const { supabase, user, reloadActivity, onNotice, onClose, onCloseGuard, onForm, onNeedAccount } = props;
  const inSetup = start !== undefined;
  const firstView = start ?? (props.atLogin ? "login" : "main");
  const [view, setView] = useState<View>(firstView);
  // Phones show the sections as a list that opens each one (null: the list);
  // tablets and desktop show them as tabs beside the content, one always open.
  const compact = useLayout() === "phone";
  // Kept here, not in a view, so Back from Log in, Terms or Clear this
  // device returns to the same section.
  const [tab, setTab] = useState<SettingsTab | null>(
    props.startTab ?? null,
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
    startAtTop("settings", focusAfterTab.current);
    focusAfterTab.current = null;
  }, [shownTab]);
  // The recovery key on screen, if any. React state only: it's gone when
  // its screen or Settings closes.
  const [shownKey, setShownKey] = useState<ShownKey | null>(null);
  const username = usernameOf(user);
  // Whether the saved account has a recovery key (null: not known).
  const [keyOf, setKeyOf] = useState<{ username: string | null; has: boolean } | null>(null);
  const hasKey = keyOf?.username === username ? keyOf.has : null;
  const setHasKey = (has: boolean) => setKeyOf({ username, has });

  // Fresh totals each time Settings opens.
  useEffect(() => {
    reloadActivity();
  }, [reloadActivity]);

  // A saved account without a recovery key is told so in Settings. While
  // nobody knows, Settings says neither, and asks again once the connection is
  // back.
  useEffect(() => {
    if (!username) return;
    let cancelled = false;
    const ask = () =>
      void supabase.rpc("has_recovery_key").then(({ data }) => {
        if (!cancelled && typeof data === "boolean") setKeyOf({ username, has: data });
      });
    ask();
    window.addEventListener("online", ask);
    return () => {
      cancelled = true;
      window.removeEventListener("online", ask);
    };
  }, [supabase, username]);

  // "Just view the map" hides the account's set-up after it has failed. The
  // Account section needs the account, so it's tried again there.
  const needsAccount = !user && view === "main" && shownTab === "account";
  useEffect(() => {
    if (needsAccount) onNeedAccount?.();
  }, [needsAccount, onNeedAccount]);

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
  const opener = useRef<View>(firstView);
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
    const dialog = startAtTop(inSetup ? "setup" : "settings");
    const target = focusNext.current ? dialog?.querySelector<HTMLElement>(focusNext.current) : null;
    focusNext.current = null;
    // Back: to the button that opened the view, which can be further down.
    if (target) return target.focus();
    if (view === "main") return;
    const heading = dialog?.querySelector<HTMLElement>(".settings h3");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [view, inSetup]);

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
            // the account has no key and offers to make one. Under its new
            // name: here, username is still the one from before saving.
            setKeyOf({ username: name, has: false });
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
          onNotice={onNotice}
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
  avatar,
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

  const items: SplitItem<SettingsTab>[] = SETTINGS_TABS.map((tab) => ({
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
            <ProfileCard user={user} avatar={avatar} />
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
        <ProfileCard user={user} avatar={avatar} />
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
function ProfileCard({ user, avatar }: Pick<Props, "user" | "avatar">) {
  const { t } = useT();
  const username = usernameOf(user);
  // No account, and none is being made (lib/block.ts).
  const none = useMarker() !== null && !user;
  return (
    <div className="settings-profile">
      <ProfileAvatar avatar={avatar} className="avatar-large" />
      <span className="settings-profile-text">
        <span className="settings-profile-name">
          {username ?? (user || none ? t("settings.profileAnonymous") : t("settings.profileSettingUp"))}
        </span>
        <span className="settings-profile-status">
          {username ? t("settings.profileSaved") : t(none ? "settings.summaryAccountNotSaved" : "settings.profileDeviceOnly")}
        </span>
      </span>
    </div>
  );
}

// One section: its name and what it's for, then its groups.
function TabPane({
  tab,
  compact,
  hasKey,
  onOpen,
  onList,
  ...props
}: Props & {
  tab: SettingsTab;
  compact: boolean;
  hasKey: boolean | null;
  onOpen: (view: View) => void;
  onList: () => void;
}) {
  const { t } = useT();
  const units = useUnits();
  // Kept here, so what Remove and Delete did still shows after a look at
  // another tab.
  const [placeSaid, setPlaceSaid] = useState<PlaceSaid>(null);
  const meta = SETTINGS_TABS.find((item) => item.id === tab)!;
  const { on: alertsOn } = useAlertSettings();
  const leadKey: MessageKey | null =
    tab === "alerts" ? (alertsOn ? "alerts.entryOn" : "alerts.whatAlertsDo") : meta.lead;
  const lead = leadKey ? t(leadKey, { size: units.within(ALERT_SQUARE_M) }) : "";
  const { user, places, customPlaces } = props;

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
        <AccountSection
          user={user}
          profile={props.profile}
          activePosts={props.activePosts}
          hasKey={hasKey}
          onOpen={onOpen}
        />
      ) : null}
      {tab === "places" ? (
        <PlacesSection
          sightings={props.sightings}
          places={places}
          customPlaces={customPlaces}
          onPickPlace={props.onPickPlace}
          onShowPlace={props.onShowPlace}
          said={placeSaid}
          onSaid={setPlaceSaid}
        />
      ) : null}
      {tab === "alerts" ? <AlertsSettings places={places} customPlaces={customPlaces} /> : null}
      {tab === "general" ? <GeneralSection onOpenSetup={props.onOpenSetup} /> : null}
      {tab === "privacy" ? <PrivacySection user={user} onOpen={onOpen} /> : null}
    </>
  );
}
