"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { usernameOf } from "@/lib/accounts";
import { useMarker } from "@/lib/block";
import type { ProfileAvatar as ProfileAvatarState } from "@/lib/avatar";
import { focusFirst } from "@/lib/focus";
import type { MessageKey } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import { ProfileAvatar } from "./profile-avatar";
import { SETTINGS_TABS, SettingsTabIcon, type SettingsTab } from "./settings-tabs";

export const PROFILE_MENU_ID = "profile-menu";
// The buttons that open it: the rail's Settings, and the phone's beside the search.
const OPENERS = `[aria-controls="${PROFILE_MENU_ID}"]`;
const GAP = 8;
const EDGE = 8;

// Where the menu goes: beside the rail down the left (desktop, tablets and
// phones on their side), above the bar along the bottom (upright tablets),
// or under the button beside the search (upright phones).
function placeBeside(anchor: HTMLElement): CSSProperties {
  const box = anchor.getBoundingClientRect();
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (box.top > height / 2) {
    if (box.right < width / 4) {
      return {
        left: box.right + GAP,
        bottom: Math.max(EDGE, height - box.bottom),
        maxHeight: height - 2 * EDGE,
      };
    }
    return {
      right: Math.max(EDGE, width - box.right),
      bottom: height - box.top + GAP,
      maxHeight: box.top - GAP - EDGE,
    };
  }
  const side: CSSProperties =
    box.left < width / 2 ? { left: Math.max(EDGE, box.left) } : { right: Math.max(EDGE, width - box.right) };
  return { ...side, top: box.bottom + GAP, maxHeight: height - box.bottom - GAP - EDGE };
}

export function ProfileMenu({
  anchor,
  user,
  profile,
  onOpenSettings,
  onClose,
}: {
  anchor: HTMLElement;
  user: User | null | undefined;
  profile: ProfileAvatarState;
  onOpenSettings: (tab: SettingsTab) => void;
  // refocus: whether focus goes back to the button that opened it.
  onClose: (refocus: boolean) => void;
}) {
  const { t } = useT();
  const menu = useRef<HTMLDivElement>(null);
  // Placed from the first paint, so focus can move into it at once.
  const [place, setPlace] = useState<CSSProperties>(() => placeBeside(anchor));
  // The key of what was said, read aloud; "" for nothing yet.
  const [status, setStatus] = useState<MessageKey | "">("");
  const username = usernameOf(user ?? null);
  // Without an account, none is being made (lib/block.ts).
  const marker = useMarker();
  // Whose account it is isn't known yet, for a moment on a slow connection:
  // the menu says nothing about it, in as much space.
  const unread = user === undefined;
  const emoji = profile.avatar.kind === "emoji";

  useEffect(() => {
    const measure = () => {
      if (anchor.getClientRects().length) return setPlace(placeBeside(anchor));
      // The phone was turned: another of the buttons is on screen now.
      focusFirst([...document.querySelectorAll<HTMLElement>(OPENERS)]);
      onClose(false);
    };
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [anchor, onClose]);

  // Focus starts on the first button, so keyboard users are in the menu.
  useEffect(() => {
    menu.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, []);

  // A click or tap anywhere else closes it. The capture phase, so the map
  // can't swallow the event first. Its own buttons toggle it themselves.
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Element | null;
      if (menu.current?.contains(target) || target?.closest(OPENERS)) return;
      onClose(false);
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [onClose]);

  return (
    <div
      ref={menu}
      id={PROFILE_MENU_ID}
      className="profile-menu"
      role="dialog"
      aria-label={unread ? t("profile.navLabel") : undefined}
      aria-labelledby={unread ? undefined : "profile-menu-title"}
      style={place}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          // One thing at a time: the map's own Escape mustn't close a card too.
          event.stopPropagation();
          onClose(true);
          return;
        }
        // It sits at the end of the page, away from its button: Tab past
        // either end goes back to the button, and the menu closes.
        if (event.key !== "Tab") return;
        const buttons = event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)");
        const edge = event.shiftKey ? buttons[0] : buttons[buttons.length - 1];
        if (document.activeElement !== edge) return;
        event.preventDefault();
        onClose(true);
      }}
      onBlur={(event) => {
        // Tabbing out of it closes it, leaving focus where it went.
        const next = event.relatedTarget as Element | null;
        if (next && !event.currentTarget.contains(next) && !next.closest(OPENERS)) onClose(false);
      }}
    >
      <div className="profile-menu-head">
        <ProfileAvatar avatar={profile.avatar} className="avatar-large" />
        <div className="profile-menu-who" aria-hidden={unread || undefined}>
          <h2 id="profile-menu-title" translate={username ? "no" : undefined}>
            {unread ? "\u00a0" : (username ?? t("profile.anonymous"))}
          </h2>
          <p>
            {unread
              ? "\u00a0"
              : username
                ? t("profile.statusSaved")
                : user || marker
                  ? t("profile.statusNotSaved")
                  : t("profile.statusSettingUp")}
          </p>
        </div>
      </div>

      {profile.saved ? (
        <div className="profile-menu-picture">
          <div className="button-row">
            <button
              type="button"
              className="secondary-button"
              onClick={() =>
                setStatus(profile.chooseRandomEmoji() ? "profile.emojiNew" : "error.avatarChangeBlocked")
              }
            >
              {emoji ? t("profile.emojiAnother") : t("profile.emojiRandom")}
            </button>
            {emoji ? (
              <button
                type="button"
                className="secondary-button"
                onClick={() =>
                  setStatus(profile.choosePattern() ? "profile.patternAgain" : "error.avatarChangeBlocked")
                }
              >
                {t("profile.patternUse")}
              </button>
            ) : null}
          </div>
          <p className="detail-hint">{t("profile.pictureHint")}</p>
          <p className="visually-hidden" role="status">
            {status ? t(status) : ""}
          </p>
        </div>
      ) : null}

      {/* Settings' tabs, in the same order and words. */}
      <nav aria-label={t("profile.navLabel")}>
        <ul className="profile-menu-list">
          {SETTINGS_TABS.map((tab) => (
            <li key={tab.id}>
              <button type="button" data-tab={tab.id} onClick={() => onOpenSettings(tab.id)}>
                <span className="icon-chip">
                  <SettingsTabIcon tab={tab.id} />
                </span>
                {t(tab.label)}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
