// Save account and Log in: in Settings and in the setup's Account step.

import { useId, useState } from "react";
import {
  MIN_PASSWORD_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  authErrorCode,
  checkPassword,
  checkUsername,
  loginIdFor,
  normalizeUsername,
} from "@/lib/accounts";
import { markerBefore, markerNow, untilMsg, useMarker, withUntil } from "@/lib/block";
import { enterToNextEmpty, useFocusInvalid } from "@/lib/focus";
import { useT } from "@/lib/i18n/react";
import { formatBlockEnd } from "@/lib/i18n/format";
import { logIn as logInHere } from "@/lib/log-in";
import {
  AccountCard,
  CURRENT_PASSWORD,
  FormActions,
  errorMsg,
  signInWithPasswordAgain,
  useCaptcha,
  useKeepOpen,
  useOnScreen,
  type Msg,
} from "./account-form-parts";
import type { SettingsProps } from "./settings-dialog";

export function SaveAccount({
  supabase,
  onBusy,
  onBack,
  onSaved,
}: Pick<SettingsProps, "supabase" | "onBusy"> & {
  onBack: () => void;
  // Saved. recoveryKey: null when it could not be made.
  onSaved: (username: string, recoveryKey: string | null) => void;
}) {
  const { t } = useT();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  useKeepOpen(busy, onBusy);
  const [message, setMessage] = useState<Msg | null>(null);
  const focusInvalid = useFocusInvalid(message);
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
    // Not in a browser with the marker of a block. This is also the last moment
    // to get it: saving signs in once more.
    const { marker: blockedUntil } = await markerBefore(supabase);
    if (blockedUntil) {
      setBusy(false);
      return setMessage(untilMsg("settings.accountBlocked", blockedUntil));
    }
    // Same user id: posts and votes stay with the account.
    const { error } = await supabase.auth.updateUser({ email: loginIdFor(username), password });
    const signIn = async () => {
      const problem = await signInWithPasswordAgain(supabase, loginIdFor(username), password, captcha.options);
      captcha.used();
      return !problem;
    };
    // Without an answer, or when an earlier one got lost, the account may be
    // saved all the same: then the new password works.
    const maybeSaved = !error?.code || error.code === "current_password_required";
    const alreadySaved = error !== null && maybeSaved && (await signIn());
    if (error && !alreadySaved) {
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
    const signedIn = alreadySaved || (await signIn());
    const { data: key } = signedIn ? await supabase.rpc("create_recovery_key") : { data: null };
    setBusy(false);
    onSaved(name, typeof key === "string" && key ? key : null);
  }

  return (
    <form className="form account-form" onSubmit={save} onKeyDown={enterToNextEmpty} noValidate>
      <AccountCard>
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
            {t(message.key, withUntil(message.values))}
          </p>
        ) : null}
        <FormActions
          back={t("settings.saveBack")}
          onBack={onBack}
          label={busy ? t("settings.saving") : t("settings.saveSubmit")}
          busy={busy}
          ready={captcha.ready}
        />
      </AccountCard>
    </form>
  );
}

export function LogIn({
  supabase,
  user,
  activePosts,
  onNotice,
  onClose,
  onBack,
  onForgot,
  onNoKey,
}: Pick<SettingsProps, "supabase" | "user" | "activePosts" | "onNotice" | "onClose"> & {
  onBack: () => void;
  onForgot: () => void;
  // Logged in to an account that has no recovery key.
  onNoKey: () => void;
}) {
  const { t, tp } = useT();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const onScreen = useOnScreen();
  const [message, setMessage] = useState<Msg | null>(null);
  const focusInvalid = useFocusInvalid(message);
  const captcha = useCaptcha("login", setMessage);
  // "Username or password is wrong" is about both fields.
  const [wrong, setWrong] = useState(false);
  const errorId = `${useId()}-error`;
  const invalid = wrong ? { "aria-invalid": true, "aria-describedby": errorId } : {};
  const unsaved = user?.is_anonymous ?? false;
  const marker = useMarker();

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
    const error = await logInHere(supabase, loginIdFor(username), password, captcha.options);
    captcha.used();
    if (error) {
      setBusy(false);
      if (error.blockedUntil) return setMessage(untilMsg("error.accountBlockedHere", error.blockedUntil));
      setWrong(error.code === "invalid_credentials");
      focusInvalid(form, CURRENT_PASSWORD);
      return setMessage(errorMsg(authErrorCode(error)));
    }
    // A saved account without a recovery key (an interrupted save, or one
    // from before recovery keys) is asked once to make one.
    const { data: hasKey } = await supabase.rpc("has_recovery_key");
    setBusy(false);
    if (hasKey === false && onScreen.current) return onNoKey();
    // A blocked account's own message is there instead (map-app.tsx).
    if (!markerNow()) onNotice({ key: "settings.noticeLoggedIn", values: { username: normalizeUsername(username) } });
    if (onScreen.current) onClose();
  }

  return (
    <form className="form account-form" onSubmit={logIn} onKeyDown={enterToNextEmpty} noValidate>
      <AccountCard>
        <h3>{t("settings.loginTitle")}</h3>
        {marker && !user ? <p>{t("settings.accountBlocked", { until: formatBlockEnd(marker) })}</p> : null}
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
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) onForgot();
            }}
          >
            {t("settings.loginForgot")}
          </button>
        </div>
        {captcha.widget}
        {message ? (
          <p id={errorId} className="form-error" role="alert">
            {t(message.key, withUntil(message.values))}
          </p>
        ) : null}
        <FormActions
          back={t("settings.loginBack")}
          onBack={onBack}
          label={busy ? t("settings.loggingIn") : t("settings.loginSubmit")}
          busy={busy}
          ready={captcha.ready}
        />
      </AccountCard>
    </form>
  );
}
