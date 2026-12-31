// What Settings' sections show, each with the parts of Settings it uses. Alerts
// is a file of its own (alerts-settings.tsx).

import { usernameOf } from "@/lib/accounts";
import { useMarker } from "@/lib/block";
import {
  rememberBackgroundMotion,
  rememberKeepNotices,
  useBackgroundMotion,
  useKeepNotices,
  type SavedPlace,
} from "@/lib/device-storage";
import { ONE_MILE_M, distanceMeters } from "@/lib/geo";
import { formatBlockEnd } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";
import { useUnits } from "@/lib/units";
import { ChevronIcon } from "./icons";
import { LanguageChoice } from "./language-choice";
import { PlacesList, type PlaceSaid } from "./places-list";
import type { SettingsProps, View } from "./settings-dialog";
import { SwitchRow } from "./switch-row";
import { ThemeChoice } from "./theme-choice";
import { UnitsChoice } from "./units-choice";

export function AccountSection({
  user,
  profile,
  activePosts,
  hasKey,
  onOpen,
}: Pick<SettingsProps, "user" | "profile" | "activePosts"> & {
  // Whether the account has a recovery key. null: not known yet.
  hasKey: boolean | null;
  onOpen: (view: View) => void;
}) {
  const { t, tr } = useT();
  const username = usernameOf(user);
  // In a browser with the marker of a block, only the blocked account can be
  // used, and no account is made (lib/block.ts).
  const marker = useMarker();
  return (
    <>
      <section className="pane-group" aria-labelledby="account-title">
        <h4 id="account-title">{username ? t("settings.accountHeadingSaved") : t("settings.accountHeadingDevice")}</h4>
        {username ? (
          <p>{tr("settings.accountSaved", { username }, { name: (c) => <strong translate="no">{c}</strong> })}</p>
        ) : marker ? null : (
          <p>{t("settings.accountAnonymous")}</p>
        )}
        {marker && user ? <p>{t("settings.accountBlocked", { until: formatBlockEnd(marker) })}</p> : null}
        <div className="button-row">
          {username || marker ? null : (
            <button type="button" className="primary-button" data-opens="save" onClick={() => onOpen("save")} disabled={!user}>
              {t("settings.saveAccountButton")}
            </button>
          )}
          <button type="button" className="secondary-button" data-opens="login" onClick={() => onOpen("login")}>
            {username ? t("settings.loginAnotherButton") : t("settings.loginButton")}
          </button>
        </div>
        {user === null && !marker ? <p className="detail-hint">{t("error.accountSettingUp")}</p> : null}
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
          {hasKey === null ? null : <p>{t(hasKey ? "settings.recoveryHave" : "settings.recoveryNone")}</p>}
          <div className="button-row">
            <button
              type="button"
              className={hasKey === false ? "primary-button" : "secondary-button"}
              data-opens="newkey"
              onClick={() => onOpen("newkey")}
            >
              {hasKey ? t("settings.recoveryMakeNew") : t("settings.recoveryMakeFirst")}
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}

export function PlacesSection({
  sightings,
  places,
  customPlaces,
  onPickPlace,
  onShowPlace,
  said,
  onSaid,
}: Pick<SettingsProps, "sightings" | "places" | "customPlaces" | "onPickPlace" | "onShowPlace"> & {
  said: PlaceSaid;
  onSaid: (said: PlaceSaid) => void;
}) {
  const { t, tp } = useT();
  const units = useUnits();
  const nearby = (place: SavedPlace) => {
    const near = sightings.filter((s) => distanceMeters(place.lat, place.lng, s.lat, s.lng) <= ONE_MILE_M).length;
    return tp("settings.placeNearby", near, { distance: units.within(ONE_MILE_M) });
  };
  return (
    <section className="pane-group" aria-labelledby="settings-pane-title">
      <PlacesList
        places={places}
        customPlaces={customPlaces}
        under={nearby}
        onShow={onShowPlace}
        onPick={onPickPlace}
        addLabel={t("settings.placeAdd")}
        said={said}
        onSaid={onSaid}
      >
        <p className="detail-hint">{t("settings.placesSearchHint")}</p>
      </PlacesList>
    </section>
  );
}

export function GeneralSection({ onOpenSetup }: Pick<SettingsProps, "onOpenSetup">) {
  const { t } = useT();
  const motion = useBackgroundMotion();
  const keepNotices = useKeepNotices();
  return (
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
        <SwitchRow
          card
          id="motion"
          label={t("settings.motionLabel")}
          hint={t("settings.motionHint")}
          checked={motion}
          onChange={rememberBackgroundMotion}
        />
        {/* WCAG 2.2.1: the time limit on messages can be turned off
            before meeting it. */}
        <SwitchRow
          card
          id="keep-notices"
          label={t("settings.keepLabel")}
          hint={t("settings.keepHint")}
          checked={keepNotices}
          onChange={rememberKeepNotices}
        />
      </section>
      {onOpenSetup ? (
        <section className="pane-group" aria-labelledby="setup-entry-title">
          <h4 id="setup-entry-title">{t("settings.setupHeading")}</h4>
          <p>{t("settings.setupIntro")}</p>
          <div className="button-row">
            <button type="button" className="secondary-button" onClick={onOpenSetup}>
              {t("settings.setupButton")}
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}

export function PrivacySection({ user, onOpen }: Pick<SettingsProps, "user"> & { onOpen: (view: View) => void }) {
  const { t } = useT();
  const username = usernameOf(user);
  return (
    <div className="pane-group">
      <ul role="list" className="link-rows">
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
  );
}
