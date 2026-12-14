"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { usernameOf } from "@/lib/accounts";
import type { ProfileAvatar as ProfileAvatarState } from "@/lib/avatar";
import { alertText } from "@/lib/alerts/strings";
import { useDemo } from "./demo-context";
import { ProfileAvatar } from "./profile-avatar";

// The sections of Settings the menu goes straight to, by their headings' ids
// (settings-dialog.tsx). null opens Settings at the top.
export type SettingsSection =
  | "account"
  | "recovery"
  | "places"
  | "alerts"
  | "display"
  | "privacy"
  | "setup-entry";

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
  onOpenSettings: (section: SettingsSection | null) => void;
  // refocus: whether focus goes back to the button that opened it.
  onClose: (refocus: boolean) => void;
}) {
  const demo = useDemo();
  const menu = useRef<HTMLDivElement>(null);
  // Placed from the first paint, so focus can move into it at once.
  const [place, setPlace] = useState<CSSProperties>(() => placeBeside(anchor));
  const [status, setStatus] = useState("");
  const username = usernameOf(user ?? null);
  const emoji = profile.avatar.kind === "emoji";

  useEffect(() => {
    const measure = () => setPlace(placeBeside(anchor));
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [anchor]);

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

  const sections: { id: SettingsSection; label: string }[] = [
    { id: "account", label: "Account" },
    ...(username ? [{ id: "recovery" as const, label: "Recovery key" }] : []),
    { id: "places", label: "Saved places" },
    ...(demo ? [] : [{ id: "alerts" as const, label: alertText("screenTitle") }]),
    { id: "display", label: "Display" },
    { id: "privacy", label: "Privacy" },
    { id: "setup-entry", label: "Setup" },
  ];

  return (
    <div
      ref={menu}
      id={PROFILE_MENU_ID}
      className="profile-menu"
      role="dialog"
      aria-labelledby="profile-menu-title"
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
        <div className="profile-menu-who">
          <h2 id="profile-menu-title">{username ?? "Anonymous account"}</h2>
          <p>{username ? "Saved account" : user ? "Not saved" : "Still being set up"}</p>
        </div>
      </div>

      {profile.saved ? (
        <div className="profile-menu-picture">
          <div className="button-row">
            <button
              type="button"
              className="secondary-button"
              onClick={() =>
                setStatus(
                  profile.chooseRandomEmoji()
                    ? "Your profile picture is a new emoji."
                    : "Couldn't change it. Your browser's storage is blocked.",
                )
              }
            >
              {emoji ? "Another emoji" : "Random emoji"}
            </button>
            {emoji ? (
              <button
                type="button"
                className="secondary-button"
                onClick={() =>
                  setStatus(
                    profile.choosePattern()
                      ? "Your profile picture is your pattern again."
                      : "Couldn't change it. Your browser's storage is blocked.",
                  )
                }
              >
                Use my pattern
              </button>
            ) : null}
          </div>
          <p className="detail-hint">
            Your pattern is made on this device from a scrambled code, never your username. An emoji
            stays on this device.
          </p>
          <p className="visually-hidden" role="status">
            {status}
          </p>
        </div>
      ) : user ? (
        <p className="detail-hint profile-menu-picture">
          Save your account to get a profile picture of your own.
        </p>
      ) : null}

      <nav aria-label="Settings">
        <ul className="profile-menu-list">
          {sections.map((section) => (
            <li key={section.id}>
              <button type="button" onClick={() => onOpenSettings(section.id)}>
                {section.label}
              </button>
            </li>
          ))}
          <li className="profile-menu-all">
            <button type="button" onClick={() => onOpenSettings(null)}>
              All settings
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}
