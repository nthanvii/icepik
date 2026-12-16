import type { User } from "@supabase/supabase-js";
import type { ErrorCode } from "./errors";

// Saved accounts log in with a username. Supabase Auth signs people in by
// email, so the username becomes a login ID on the reserved ".invalid"
// domain, which can never receive mail: nobody can be sent a password reset
// for someone else's account.
const LOGIN_DOMAIN = "@icepik.invalid";

// The numbers the rules texts show (messages/en.json: account.usernameRules,
// account.passwordRules, account.recoveryKeyRules) are these constants, the
// ones the checks below use, so a text and its rule can't drift apart.
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
// NIST's minimum when a password is an account's only protection. Supabase
// enforces the same minimum (Authentication -> Minimum password length) and
// counts it in characters (Unicode code points), as this file does.
export const MIN_PASSWORD_LENGTH = 15;
// Supabase refuses passwords over 72 bytes (bcrypt's limit). Letters with
// accents take 2 bytes and emoji 4, so a password with them fits fewer.
const MAX_PASSWORD_BYTES = 72;

const USERNAME_PATTERN = new RegExp(`^[a-z0-9_]{${USERNAME_MIN_LENGTH},${USERNAME_MAX_LENGTH}}$`);

export function normalizeUsername(input: string) {
  return input.trim().toLowerCase();
}

export function loginIdFor(username: string) {
  return `${normalizeUsername(username)}${LOGIN_DOMAIN}`;
}

// The username of a saved account, or null for an anonymous one.
export function usernameOf(user: User | null) {
  if (!user || user.is_anonymous || !user.email) return null;
  return user.email.endsWith(LOGIN_DOMAIN) ? user.email.slice(0, -LOGIN_DOMAIN.length) : user.email;
}

// The checks below return an error code (lib/errors.ts), or null when fine.
export function checkUsername(username: string): ErrorCode | null {
  return USERNAME_PATTERN.test(normalizeUsername(username)) ? null : "usernameInvalid";
}

export function checkPassword(password: string): ErrorCode | null {
  if (Array.from(password).length < MIN_PASSWORD_LENGTH) return "passwordTooShort";
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) return "passwordTooLong";
  return null;
}

// Codes that are about the password itself, so a form marks its field.
export const PASSWORD_PROBLEMS: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  "passwordTooShort",
  "passwordTooLong",
  "passwordWeak",
  "passwordWeakLength",
  "passwordWeakCharacters",
  "passwordWeakPwned",
  "passwordWeakReset",
]);

// Recovery keys: 128 random bits shown as 8 groups of 4 (0-9 and a-f), for
// example 3f9a-0c21-…. People may type them with or without the dashes, with
// spaces, or in capitals; the database ignores all of that too.
export const RECOVERY_KEY_GROUPS = 8;
export const RECOVERY_KEY_GROUP_SIZE = 4;
const RECOVERY_KEY_LENGTH = RECOVERY_KEY_GROUPS * RECOVERY_KEY_GROUP_SIZE;
const RECOVERY_KEY_PATTERN = new RegExp(`^[0-9a-f]{${RECOVERY_KEY_LENGTH}}$`);

export function normalizeRecoveryKey(input: string) {
  return input.replace(/[\s-]/g, "").toLowerCase();
}

// A problem with the key's form, before it's sent. On the demo any letters
// and numbers work.
export function checkRecoveryKey(input: string, demo: boolean): ErrorCode | null {
  const key = normalizeRecoveryKey(input);
  if (demo) return /^[a-z0-9]{1,64}$/.test(key) ? null : "recoveryKeyDemoFormat";
  return RECOVERY_KEY_PATTERN.test(key) ? null : "recoveryKeyFormat";
}

// The key in its groups of 4, for showing it.
export function recoveryKeyGroups(key: string) {
  return normalizeRecoveryKey(key).match(new RegExp(`.{1,${RECOVERY_KEY_GROUP_SIZE}}`, "g")) ?? [];
}

// Supabase Auth errors carry a stable `code`; never match on the message.
// A weak password (AuthWeakPasswordError) also carries its reasons: our own
// text says which, rather than Supabase's English.
export function authErrorCode(
  error: { code?: string; reasons?: readonly string[] } | null | undefined,
): ErrorCode {
  switch (error?.code) {
    case "email_exists":
    case "user_already_exists":
      return "usernameTaken";
    case "invalid_credentials":
      return "loginWrong";
    // "Require current password when changing password" is on in Supabase.
    case "current_password_required":
    case "current_password_invalid":
      return "currentPasswordWrong";
    case "same_password":
      return "samePassword";
    case "weak_password":
      return weakPasswordCode(error.reasons);
    case "email_address_invalid":
      return "usernameUnusable";
    case "captcha_failed":
      return "captchaFailed";
    case "over_request_rate_limit":
      return "authRateLimited";
    case "anonymous_provider_disabled":
      return "anonymousDisabled";
    // Also what Supabase returns when the database refuses a login ID (the
    // username rule, or renaming a saved username). Check the username first.
    case "unexpected_failure":
    default:
      return "generic";
  }
}

// The most useful reason first: a leaked password can't be fixed by making
// it longer.
function weakPasswordCode(reasons: readonly string[] | undefined): ErrorCode {
  if (reasons?.includes("pwned")) return "passwordWeakPwned";
  if (reasons?.includes("length")) return "passwordWeakLength";
  if (reasons?.includes("characters")) return "passwordWeakCharacters";
  return "passwordWeak";
}
