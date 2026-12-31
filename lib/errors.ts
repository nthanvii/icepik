// Errors travel as codes, never as sentences: server actions return
// { ok: false, code }, and the screen shows t(errorKey(code)), the text of
// error.<code> in messages/en.json, in the reader's language. Code decides by
// comparing codes, never text shown on screen.
//
// No imports at run time: server actions and phone code both use this file.

import type { MessageKey } from "@/lib/i18n/core";

// Every error.* key of messages/en.json, without its "error.".
export type ErrorCode = MessageKey extends infer K ? (K extends `error.${infer Code}` ? Code : never) : never;

export function errorKey(code: ErrorCode): MessageKey {
  return `error.${code}` as MessageKey;
}

// ICEPik's own database checks (raise exception in database/*.sql) send
// these sentences, with code P0001: from server actions and from Supabase
// calls made on the phone. Matched by their exact text in the SQL files (''
// is one apostrophe there). The push_* messages are codes already
// (app/actions/push.ts), and those that start with "Stopped before changing
// anything" are only for whoever runs that SQL. scripts/i18n/check.mjs checks
// this table against the SQL files.
export const DATABASE_MESSAGES: Readonly<Record<string, ErrorCode>> = {
  "A saved username can't be changed.": "usernameLocked",
  "Usernames are 3 to 20 lowercase letters, numbers or underscores.": "usernameInvalid",
  "ICEPik accounts have no phone number.": "noPhone",
  "You can post up to 5 sightings an hour. Try again later.": "postRateLimit",
  "A new account can post 2 sightings in its first 24 hours. Try again later.": "newAccountLimit",
  "You already posted a report with the same details. Change the text, or wait until that report has left the map.": "sameText",
  "Sign in to confirm or dispute a sighting.": "voteSignIn",
  "Turn on location to confirm or dispute a sighting.": "voteNeedsLocation",
  "This sighting no longer exists.": "sightingMissing",
  "This sighting has expired.": "sightingExpired",
  "You can't confirm or dispute your own sighting.": "voteOwnSighting",
  "You need to be within 1 km of a sighting to confirm or dispute it.": "voteTooFar",
  "Sign in to delete your account.": "deleteAccountSignIn",
  "Enter your password again to delete your account.": "deleteAccountReauth",
  "A blocked account can't be deleted before its block ends.": "deleteAccountBlocked",
  "Sign in to delete a sighting.": "deleteSightingSignIn",
  "You can only delete active sightings you posted.": "deleteSightingNotYours",
  "Save your account with a username and password first.": "recoveryKeyNeedsAccount",
  "Enter your password again to make a recovery key.": "recoveryKeyReauth",
  "Save your account to add photos.": "photoNeedsAccount",
  "You can add photos an hour after saving your account.": "photoAccountTooNew",
  "You can only add photos to a report you just posted.": "photoNotYours",
  "A report can have up to 3 photos.": "photoLimit",
};

// The code for an error from the database (PostgREST or supabase-js): one of
// ICEPik's own messages, else generic. Unknown messages are never shown.
export function databaseErrorCode(error: { code?: string; message?: string } | null | undefined): ErrorCode {
  if (error?.code !== "P0001" || typeof error.message !== "string") return "generic";
  return Object.hasOwn(DATABASE_MESSAGES, error.message) ? DATABASE_MESSAGES[error.message] : "generic";
}

// The same for a call made on the phone, which can also get no answer: its
// code is empty then.
export function callErrorCode(error: Parameters<typeof databaseErrorCode>[0]): ErrorCode {
  return !error?.code && !navigator.onLine ? "offline" : databaseErrorCode(error);
}

// The push functions' messages are codes already (database/icepik_schema.sql):
// which one, or null.
const PUSH_DATABASE_CODES = ["push_invalid", "push_endpoint_taken"] as const;
export type PushDatabaseCode = (typeof PUSH_DATABASE_CODES)[number];

export function pushDatabaseError(error: { message?: string } | null | undefined): PushDatabaseCode | null {
  const message = error?.message;
  return PUSH_DATABASE_CODES.find((code) => code === message) ?? null;
}
