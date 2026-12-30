"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { usernameOf } from "./accounts";
import { readAvatarEmoji, saveAvatarEmoji, useAvatarEmoji } from "./device-storage";

// The profile picture on the Settings button and in its menu.
//
// - No saved account (an anonymous one, or none yet): the generic silhouette.
// - A saved account: a pattern made in this browser from a SHA-256 hash of the
//   account's random id. The id is already in this browser's session; the
//   hash never leaves it, isn't stored and isn't logged, and the pattern
//   can't be turned back into the id. The username plays no part.
// - At the person's request, a random emoji instead, kept on this device only.
export type Avatar =
  | { kind: "generic" }
  | { kind: "pattern"; cells: boolean[]; tone: number }
  | { kind: "emoji"; emoji: string };

export const PATTERN_SIZE = 5;
// Indexes into the avatar tones in globals.css (--avatar-tone-0 to -3).
const PATTERN_TONES = 4;

// Calm and everyday: animals, plants, food and things. No faces, flags,
// hands or symbols, which can say more than someone meant to.
const AVATAR_EMOJI = [
  "🦊", "🐢", "🦉", "🐙", "🦋", "🐝", "🐳", "🦔", "🐧", "🦜",
  "🐌", "🦦", "🐞", "🦩", "🐬", "🦭", "🐿️", "🦚", "🐠", "🦥",
  "🌻", "🌵", "🍄", "🌿", "🌸", "🍀", "🌙", "⭐", "🌈", "🔥",
  "🍋", "🍉", "🍓", "🥑", "🌽", "🍩", "🧁", "🥨", "🍒", "🫐",
  "🎈", "🪁", "🧩", "🎨", "📚", "🎧", "🪴", "🧭", "🛶", "🚲",
];

// Salted so the hash means nothing outside ICEPik's avatars.
const SALT = "icepik-avatar-v1:";

async function hashOf(id: string) {
  const data = new TextEncoder().encode(SALT + id);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// A 5×5 pattern, mirrored left to right like most identicons: 15 cells
// decide it, one bit each, and a byte picks the tone.
function patternFrom(bytes: Uint8Array): Extract<Avatar, { kind: "pattern" }> {
  const half = Math.ceil(PATTERN_SIZE / 2);
  const cells: boolean[] = [];
  let on = 0;
  for (let row = 0; row < PATTERN_SIZE; row++) {
    for (let col = 0; col < PATTERN_SIZE; col++) {
      const source = col < half ? col : PATTERN_SIZE - 1 - col;
      const bit = row * half + source;
      const value = ((bytes[bit >> 3] >> (bit & 7)) & 1) === 1;
      cells.push(value);
      if (value) on++;
    }
  }
  // Nearly empty or nearly full patterns all look alike: flip the middle
  // column's cells so every pattern has a shape.
  if (on < 6 || on > PATTERN_SIZE * PATTERN_SIZE - 6) {
    for (let row = 0; row < PATTERN_SIZE; row += 2) {
      const at = row * PATTERN_SIZE + (half - 1);
      cells[at] = !cells[at];
    }
  }
  return { kind: "pattern", cells, tone: bytes[16] % PATTERN_TONES };
}

// The tag a chosen emoji is kept under: a few bytes of the same hash, so an
// emoji chosen for one account never shows for another on this device.
function ownerTag(bytes: Uint8Array) {
  return hex(bytes.slice(20, 28));
}

// The account is deleted: its emoji goes too. One chosen for another account
// stays.
export async function forgetEmojiOf(id: string) {
  const stored = readAvatarEmoji();
  if (stored && stored.for === ownerTag(await hashOf(id))) saveAvatarEmoji(null);
}

function randomEmoji(not?: string) {
  const choices = AVATAR_EMOJI.filter((emoji) => emoji !== not);
  const pick = new Uint32Array(1);
  crypto.getRandomValues(pick);
  return choices[pick[0] % choices.length];
}

export type ProfileAvatar = {
  avatar: Avatar;
  // A saved account: it can have an emoji instead of its pattern.
  saved: boolean;
  // False when the emoji couldn't be stored: storage is blocked or full.
  chooseRandomEmoji: () => boolean;
  choosePattern: () => boolean;
};

export function useProfileAvatar(user: User | null | undefined): ProfileAvatar {
  const saved = Boolean(user && usernameOf(user));
  const id = saved ? user!.id : null;
  const [hash, setHash] = useState<{ id: string; bytes: Uint8Array } | null>(null);
  const stored = useAvatarEmoji();

  useEffect(() => {
    if (!id || !globalThis.crypto?.subtle) return;
    let cancelled = false;
    hashOf(id).then(
      (bytes) => {
        if (!cancelled) setHash({ id, bytes });
      },
      // No pattern then: the silhouette stays.
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const bytes = hash && hash.id === id ? hash.bytes : null;
  const tag = bytes ? ownerTag(bytes) : null;
  let avatar: Avatar = { kind: "generic" };
  if (bytes) {
    avatar = stored && stored.for === tag ? { kind: "emoji", emoji: stored.emoji } : patternFrom(bytes);
  }

  return {
    avatar,
    saved: Boolean(bytes),
    chooseRandomEmoji: () => {
      if (!tag) return false;
      const current = readAvatarEmoji();
      return saveAvatarEmoji({
        for: tag,
        emoji: randomEmoji(current?.for === tag ? current.emoji : undefined),
      });
    },
    choosePattern: () => saveAvatarEmoji(null),
  };
}
