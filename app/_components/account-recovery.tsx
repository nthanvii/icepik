"use client";

import type { User } from "@supabase/supabase-js";
import { Fragment, useEffect, useId, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { resetPasswordWithRecoveryKey } from "@/app/actions/recovery";
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_PROBLEMS,
  RECOVERY_KEY_GROUPS,
  RECOVERY_KEY_GROUP_SIZE,
  authErrorCode,
  checkPassword,
  checkRecoveryKey,
  checkUsername,
  loginIdFor,
  normalizeRecoveryKey,
  normalizeUsername,
  recoveryKeyGroups,
  usernameOf,
} from "@/lib/accounts";
import { callErrorCode, errorKey, type ErrorCode } from "@/lib/errors";
import { enterToNextEmpty, focusInvalid } from "@/lib/focus";
import type { MessageKey, Values } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import { runAction } from "@/lib/run-action";
import type { Client } from "@/lib/supabase/client";
import { BrandLogo } from "./brand-logo";
import { Captcha, captchaEnabled } from "./captcha";
import { CheckIcon } from "./icons";

// The recovery-key screens in Settings: the key shown once, "Forgot
// password?", "Make a new recovery key", and the offer to make one after
// logging in to an account that has none. They use the Log in and Save account
// layout (form account-form), so phones show them as full pages over the lava
// lamp, and tablets and desktop as the glass dialog with the logo above it.
//
// A recovery key is kept in React state only, never in localStorage, cookies
// or a URL, and is gone once its screen closes.


// A form's message, kept as its key and values and turned into text when it is
// shown, so a message already on screen follows a change of language.
export type Msg = { key: MessageKey; values?: Values };

// The message for an error code (lib/errors.ts).
export const errorMsg = (code: ErrorCode): Msg => ({ key: errorKey(code) });

// The Turnstile check for one form. A token works once: call used() after
// sending it, and the widget makes a new one.
export function useCaptcha(action: string, setMessage: Dispatch<SetStateAction<Msg | null>>) {
  const [token, setToken] = useState<string | null>(null);
  const captchaMessage = useCaptchaMessage(setMessage);
  const [resetKey, setResetKey] = useState(0);
  const widget = captchaEnabled ? (
    <Captcha
      action={action}
      onToken={(next) => {
        setToken(next);
        // The widget retries on its own after some errors.
        if (next) captchaMessage.clear();
      }}
      onError={captchaMessage.show}
      resetKey={resetKey}
    />
  ) : null;
  return {
    widget,
    ready: !captchaEnabled || token !== null,
    options: token ? { captchaToken: token } : undefined,
    used: () => {
      if (captchaEnabled) setResetKey((count) => count + 1);
    },
  };
}

// The CAPTCHA widget's "couldn't load" message, cleared once a token arrives
// after all, unless another message has replaced it since. This remembers
// which message it showed rather than reading what is on screen.
export function useCaptchaMessage(setMessage: Dispatch<SetStateAction<Msg | null>>) {
  const shown = useRef<Msg | null>(null);
  return {
    show: () => {
      const message = errorMsg("captchaLoadFailed");
      shown.current = message;
      setMessage(message);
    },
    clear: () => {
      const message = shown.current;
      shown.current = null;
      if (message !== null) setMessage((current) => (current === message ? null : current));
    },
  };
}

// This device's session. One that has run out is renewed first, which can
// take long: no longer than this.
const SESSION_WAIT_MS = 3000;
export const sessionNow = (supabase: Client) =>
  Promise.race([
    supabase.auth.getSession().then(({ data }) => data.session),
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), SESSION_WAIT_MS)),
  ]).catch(() => null);

// Signs in with a password, then ends the session the sign-in replaced, so
// its IP address and browser don't stay on the server. That needs only the
// old session's own token, not a secret key, and nobody waits for it. For the
// same account it's also how the database will make a recovery key: it does
// only within 10 minutes of a password sign-in, from a session that still
// exists.
export async function signInWithPasswordAgain(
  supabase: Client,
  loginId: string,
  password: string,
  options: { captchaToken: string } | undefined,
) {
  const before = await sessionNow(supabase);
  const { error } = await supabase.auth.signInWithPassword({ email: loginId, password, options });
  if (error) return error;
  if (before) void supabase.auth.admin.signOut(before.access_token, "local").catch(() => undefined);
  return null;
}

// A recovery key is only in the answer to the request that makes it. While a
// form waits for that answer, Close, Escape and Back don't close it (onBusy,
// map-app.tsx), and the browser asks before the page is left. No request here
// has a time limit of its own, so after a while closing works again: a
// connection that hangs must not hold anybody.
const KEEP_OPEN_MS = 30_000;
export function useKeepOpen(busy: boolean, onBusy: (busy: boolean) => void) {
  useEffect(() => {
    if (!busy) return;
    onBusy(true);
    const timer = window.setTimeout(() => onBusy(false), KEEP_OPEN_MS);
    const stay = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeunload", stay);
      onBusy(false);
    };
  }, [busy, onBusy]);
}

// How long the new key waits for the log-in that follows a reset.
const SIGN_IN_WAIT_MS = 10_000;
// After these the reset may have worked all the same, and only its answer got
// lost (lib/run-action.ts), or only the new key is missing.
const MAYBE_RESET: ReadonlySet<ErrorCode> = new Set<ErrorCode>(["offline", "rateLimited", "generic", "recoveryKeyNotReplaced"]);

// Why the key is on screen: just saved, after a reset, a replacement, or an
// account's first key made later.
type KeyReason = "saved" | "reset" | "new" | "first";
export type ShownKey = { key: string; reason: KeyReason; username: string; signedIn: boolean };

export function RecoveryKeyShown({ shown, onDone }: { shown: ShownKey; onDone: () => void }) {
  const { t } = useT();
  const [stored, setStored] = useState(false);
  const [nudge, setNudge] = useState(false);
  // The key of the status text, or "" for none.
  const [copyStatus, setCopyStatus] = useState<MessageKey | "">("");
  // Copy shows "Copied" for 2 seconds. The status says it each time: it's
  // emptied first, so a second press is heard too.
  const [copied, setCopied] = useState(false);
  const copyTimers = useRef<number[]>([]);
  useEffect(() => () => copyTimers.current.forEach((timer) => window.clearTimeout(timer)), []);
  const checkbox = useRef<HTMLInputElement>(null);
  const errorId = `${useId()}-error`;
  const groups = recoveryKeyGroups(shown.key);
  const text = groups.join("-");

  // ICEPik's own ways out ask first (closeGuard); so do the browser's while
  // the key is on screen: reloading, closing the tab or going back.
  useEffect(() => {
    const stay = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      copyTimers.current.forEach((timer) => window.clearTimeout(timer));
      setCopyStatus("");
      setCopied(true);
      copyTimers.current = [
        window.setTimeout(
          () =>
            setCopyStatus("recovery.copiedStatus"),
          100,
        ),
        window.setTimeout(() => setCopied(false), 2000),
      ];
    } catch {
      setCopied(false);
      setCopyStatus("error.copyFailed");
    }
  }

  const intro: MessageKey = {
    saved: "recovery.shownSaved",
    reset: shown.signedIn ? "recovery.shownResetSignedIn" : "recovery.shownReset",
    new: "recovery.shownNew",
    first: "recovery.shownFirst",
  }[shown.reason] as MessageKey;

  return (
    <div className="form account-form">
      <BrandLogo className="auth-logo" />
      <div className="account-card">
        <h3>{t("recovery.shownTitle")}</h3>
        <p>{t(intro, { username: shown.username })}</p>
        {/* Every character in view: it wraps only between groups of 4.
            translate="no": a translated page would turn groups such as
            "cafe" into "café", and the key written down wouldn't work. */}
        <p className="recovery-key" translate="no">
          {groups.map((group, index) => (
            <Fragment key={index}>
              <span>{index < groups.length - 1 ? `${group}-` : group}</span>
              {index < groups.length - 1 ? <wbr /> : null}
            </Fragment>
          ))}
        </p>
        {/* What Copy did, under it. Empty, it takes no room. */}
        <div className="copy-block">
          <div className="button-row">
            {/* Its name stays "Copy" while it shows "Copied": the status
                below says what happened, once. */}
            <button type="button" className="secondary-button copy-button" aria-label={t("recovery.copyAria")} onClick={copy}>
              {copied ? (
                <>
                  <CheckIcon />
                  {t("recovery.copiedButton")}
                </>
              ) : (
                t("recovery.copyButton")
              )}
            </button>
          </div>
          <p className="detail-hint" role="status">
            {copyStatus ? t(copyStatus) : ""}
          </p>
        </div>
        <ul className="warning-list">
          <li>{t("recovery.warnPaper")}</li>
          <li>{t("recovery.warnAnyone")}</li>
          <li>{t("recovery.warnNoKey")}</li>
        </ul>
        <label className="check-row">
          <input
            ref={checkbox}
            type="checkbox"
            checked={stored}
            onChange={(event) => setStored(event.target.checked)}
            {...(nudge && !stored ? { "aria-invalid": true, "aria-describedby": errorId } : {})}
          />
          <span>{t("recovery.storedLabel")}</span>
        </label>
        {nudge && !stored ? (
          <p id={errorId} className="form-error" role="alert">
            {t("error.keyNotStored")}
          </p>
        ) : null}
        <div className="form-actions">
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              if (stored) return onDone();
              setNudge(true);
              checkbox.current?.focus();
            }}
          >
            {t("recovery.shownDone")}
          </button>
        </div>
      </div>
    </div>
  );
}

// "Forgot password?" on Log in.
export function ForgotPassword({
  supabase,
  user,
  activePosts,
  onBusy,
  onBack,
  onKey,
}: {
  supabase: Client;
  user: User | null;
  activePosts: number;
  onBusy: (busy: boolean) => void;
  onBack: () => void;
  onKey: (shown: ShownKey) => void;
}) {
  const { t, tp } = useT();
  const [username, setUsername] = useState("");
  const [key, setKey] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  useKeepOpen(busy, onBusy);
  const [message, setMessage] = useState<Msg | null>(null);
  // The fields the message is about ("match": the username and the key).
  const [field, setField] = useState<"username" | "key" | "match" | "password" | "repeat" | null>(null);
  const captcha = useCaptcha("reset-password", setMessage);
  // An earlier try may have used the key up.
  const unsure = useRef(false);
  const errorId = `${useId()}-error`;
  const invalid = (name: "username" | "key" | "password" | "repeat") =>
    field === name || (field === "match" && (name === "username" || name === "key"))
      ? { "aria-invalid": true, "aria-describedby": errorId }
      : {};
  const unsaved = user?.is_anonymous ?? false;

  async function reset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = (problem: ErrorCode | null) => (problem ? errorMsg(problem) : null);
    const problems: [typeof field, Msg | null][] = [
      ["username", code(checkUsername(username))],
      ["key", code(checkRecoveryKey(key))],
      ["password", code(checkPassword(password))],
      ["repeat", password === repeat ? null : errorMsg("passwordsDontMatch")],
    ];
    const problem = problems.find(([, text]) => text);
    if (problem) {
      setField(problem[0]);
      focusInvalid(form);
      return setMessage(problem[1]);
    }

    setBusy(true);
    setMessage(null);
    setField(null);
    const name = normalizeUsername(username);
    const online = navigator.onLine;
    const result = await runAction(() =>
      resetPasswordWithRecoveryKey({
        username: name,
        recoveryKey: normalizeRecoveryKey(key),
        newPassword: password,
      }),
    );
    // Signs in with the new password and this form's CAPTCHA token, which the
    // reset doesn't use.
    const logIn = () =>
      Promise.race([
        signInWithPasswordAgain(supabase, loginIdFor(name), password, captcha.options),
        new Promise<{ code?: string }>((resolve) => window.setTimeout(() => resolve({}), SIGN_IN_WAIT_MS)),
      ]);
    if (!result.ok) {
      // Whether the new password works says whether the reset did.
      if (online && (MAYBE_RESET.has(result.code) || (unsure.current && result.code === "recoveryNoMatch"))) {
        const error = await logIn();
        captcha.used();
        if (!error) {
          const { data: key } = await supabase.rpc("create_recovery_key");
          setBusy(false);
          if (key) return onKey({ key, reason: "reset", username: name, signedIn: true });
          return setMessage(errorMsg("recoveryKeyNotReplaced"));
        }
        unsure.current = error.code !== "invalid_credentials";
        if (unsure.current && result.code !== "recoveryKeyNotReplaced") {
          setBusy(false);
          return setMessage(errorMsg("resetUnsure"));
        }
      }
      setBusy(false);
      // The server's answers about the new password (lib/accounts.ts and
      // app/actions/recovery.ts) point at that field.
      const aboutPassword = PASSWORD_PROBLEMS.has(result.code);
      setField(result.code === "recoveryNoMatch" ? "match" : aboutPassword ? "password" : null);
      focusInvalid(form);
      return setMessage(errorMsg(result.code));
    }
    // The used key no longer works. If the log-in fails or takes too long, the
    // new key still shows, and Done goes to Log in.
    const signedIn = !(await logIn());
    captcha.used();
    setBusy(false);
    onKey({ key: result.data.newRecoveryKey, reason: "reset", username: name, signedIn });
  }

  return (
    <form className="form account-form" onSubmit={reset} onKeyDown={enterToNextEmpty} noValidate>
      <BrandLogo className="auth-logo" />
      <div className="account-card">
        <h3>{t("recovery.resetTitle")}</h3>
        <p>{t("recovery.resetIntro")}</p>
        {unsaved ? (
          <ul className="warning-list">
            <li>{activePosts ? tp("recovery.unsavedWarningPosts", activePosts) : t("recovery.unsavedWarning")}</li>
          </ul>
        ) : null}
        <label>
          {t("recovery.resetUsernameLabel")}
          <input
            required
            autoComplete="username"
            enterKeyHint="next"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={20}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            {...invalid("username")}
          />
        </label>
        <label>
          {t("recovery.resetKeyLabel")}
          <input
            required
            autoComplete="off"
            enterKeyHint="next"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={64}
            value={key}
            onChange={(event) => setKey(event.target.value)}
            {...invalid("key")}
          />
          <small>
            {t("account.recoveryKeyRules", { groups: RECOVERY_KEY_GROUPS, size: RECOVERY_KEY_GROUP_SIZE })}
          </small>
        </label>
        <label>
          {t("recovery.resetNewPasswordLabel")}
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
          {t("recovery.resetRepeatLabel")}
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
            {t("recovery.resetBack")}
          </button>
          <button type="submit" className="primary-button" disabled={busy || !captcha.ready}>
            {busy ? t("recovery.resetting") : t("recovery.resetButton")}
          </button>
        </div>
      </div>
    </form>
  );
}

// "Make a new recovery key" in Settings: the password first, because the
// database makes a key only within 10 minutes of a password sign-in.
export function MakeRecoveryKey({
  supabase,
  user,
  hasKey,
  onBusy,
  onBack,
  onKey,
}: {
  supabase: Client;
  user: User | null;
  hasKey: boolean | null;
  onBusy: (busy: boolean) => void;
  onBack: () => void;
  onKey: (shown: ShownKey) => void;
}) {
  const { t, tr } = useT();
  const loginId = user?.email ?? null;
  const username = usernameOf(user) ?? loginId ?? "";
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  useKeepOpen(busy, onBusy);
  const [message, setMessage] = useState<Msg | null>(null);
  const [wrongPassword, setWrongPassword] = useState(false);
  const captcha = useCaptcha("recovery-key", setMessage);
  const errorId = `${useId()}-error`;
  const invalid = wrongPassword ? { "aria-invalid": true, "aria-describedby": errorId } : {};

  async function make(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!loginId) return setMessage(errorMsg("recoveryKeyNeedsAccount"));
    if (!password) {
      setWrongPassword(true);
      focusInvalid(form);
      return setMessage(errorMsg("recoveryKeyPasswordMissing"));
    }

    setBusy(true);
    setMessage(null);
    setWrongPassword(false);
    const error = await signInWithPasswordAgain(supabase, loginId, password, captcha.options);
    captcha.used();
    if (error) {
      setBusy(false);
      setWrongPassword(error.code === "invalid_credentials");
      focusInvalid(form);
      return setMessage(errorMsg(error.code === "invalid_credentials" ? "passwordWrong" : authErrorCode(error)));
    }
    // Any older key stops working.
    const { data: key, error: keyError } = await supabase.rpc("create_recovery_key");
    setBusy(false);
    if (keyError || !key) {
      // Without an answer, the older key may be gone, and the new one unseen.
      if (!keyError?.code && hasKey !== false) return setMessage(errorMsg("recoveryKeyUnsure"));
      // P0001: one of ICEPik's own database checks; its code (lib/errors.ts).
      return setMessage(errorMsg(callErrorCode(keyError)));
    }
    onKey({ key, reason: hasKey === false ? "first" : "new", username, signedIn: true });
  }

  return (
    <form className="form account-form" onSubmit={make} noValidate>
      <BrandLogo className="auth-logo" />
      <div className="account-card">
        <h3>{hasKey === false ? t("recovery.makeTitleFirst") : t("recovery.makeTitleNew")}</h3>
        <p>{hasKey === false ? t("recovery.makeIntroFirst") : t("recovery.makeIntroNew")}</p>
        {/* Tells password managers which saved login to fill. */}
        <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
        <label>
          <span>{tr("recovery.makePasswordLabel", { username }, { user: (c) => <span translate="no">{c}</span> })}</span>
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
        {captcha.widget}
        {message ? (
          <p id={errorId} className="form-error" role="alert">
            {t(message.key, message.values)}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onBack} disabled={busy}>
            {t("recovery.makeBack")}
          </button>
          <button type="submit" className="primary-button" disabled={busy || !captcha.ready}>
            {busy ? t("recovery.making") : hasKey === false ? t("recovery.makeButtonFirst") : t("recovery.makeButtonNew")}
          </button>
        </div>
      </div>
    </form>
  );
}

// Right after logging in to a saved account with no recovery key (an
// interrupted save, or an account from before recovery keys): asked once per
// log-in, and nothing about it is stored. The log-in was a password sign-in,
// so the key can be made at once; ten minutes later it needs the password.
export function AskForRecoveryKey({
  supabase,
  username,
  onBusy,
  onLater,
  onKey,
  onNeedPassword,
}: {
  supabase: Client;
  username: string;
  onBusy: (busy: boolean) => void;
  onLater: () => void;
  onKey: (shown: ShownKey) => void;
  onNeedPassword: () => void;
}) {
  const { t, tr } = useT();
  const [busy, setBusy] = useState(false);
  useKeepOpen(busy, onBusy);
  const [message, setMessage] = useState<Msg | null>(null);

  async function make() {
    setBusy(true);
    setMessage(null);
    const { data: key, error } = await supabase.rpc("create_recovery_key");
    setBusy(false);
    if (!error && key) return onKey({ key, reason: "first", username, signedIn: true });
    const code = callErrorCode(error);
    if (code === "recoveryKeyReauth") return onNeedPassword();
    setMessage(errorMsg(code));
  }

  return (
    <div className="form account-form">
      <BrandLogo className="auth-logo" />
      <div className="account-card">
        <h3>{t("recovery.askTitle")}</h3>
        <p>{tr("recovery.askIntro", { username }, { user: (c) => <span translate="no">{c}</span> })}</p>
        {message ? (
          <p className="form-error" role="alert">
            {t(message.key, message.values)}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onLater} disabled={busy}>
            {t("recovery.askLater")}
          </button>
          <button type="button" className="primary-button" onClick={make} disabled={busy}>
            {busy ? t("recovery.askMaking") : t("recovery.askButton")}
          </button>
        </div>
      </div>
    </div>
  );
}
