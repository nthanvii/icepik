// Delete account and Clear this device. Both are held down first, and then ask
// once more.

import { useEffect, useId, useRef, useState } from "react";
import { authErrorCode, usernameOf } from "@/lib/accounts";
import { deleteRowsAgain, disableAlerts } from "@/lib/alerts/client";
import { forgetEmojiOf } from "@/lib/avatar";
import { markerBefore, ownBlock, untilMsg, useMarker, withUntil } from "@/lib/block";
import { clearDeviceStorage } from "@/lib/device-storage";
import { callErrorCode } from "@/lib/errors";
import { useFocusInvalid } from "@/lib/focus";
import { formatBlockEnd } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";
import { forgetSession } from "@/lib/supabase/client";
import {
  CURRENT_PASSWORD,
  FormActions,
  errorMsg,
  sessionNow,
  signInWithPasswordAgain,
  useCaptcha,
  useOnScreen,
  type Msg,
} from "./account-form-parts";
import { HoldButton } from "./hold-button";
import type { SettingsProps } from "./settings-dialog";

// Only in a browser with the marker of a block (lib/block.ts): it stays. Not
// without an account: the phone may be in other hands then.
function MarkerStays({ user }: Pick<SettingsProps, "user">) {
  const { t } = useT();
  const marker = useMarker();
  return marker && user ? <p>{t("settings.markerStays", { until: formatBlockEnd(marker) })}</p> : null;
}

// How long the red buttons are held before the step that deletes.
const DELETE_HOLD_SECONDS = 10;
const CLEAR_HOLD_SECONDS = 5;
// How long deleting waits to hear whether the account is blocked.
const PROFILE_WAIT_MS = 10_000;

export function DeleteAccount({
  supabase,
  user,
  profile,
  onNotice,
  onClose,
  onBack,
}: Pick<SettingsProps, "supabase" | "user" | "profile" | "onNotice" | "onClose"> & { onBack: () => void }) {
  // A saved account must sign in with its password first: the database
  // deletes one only within 10 minutes of a password sign-in, so someone
  // holding an unlocked phone can't delete it. Anonymous accounts have no
  // password. "Saved" means the same as in the database: the account has a
  // login ID, which is also what the sign-in uses.
  const loginId = user?.email ? user.email : null;
  const username = usernameOf(user) ?? loginId;
  const { t, tr } = useT();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const onScreen = useOnScreen();
  const [message, setMessage] = useState<Msg | null>(null);
  const focusInvalid = useFocusInvalid(message);
  const captcha = useCaptcha("delete-account", setMessage);
  const [wrongPassword, setWrongPassword] = useState(false);
  const errorId = `${useId()}-error`;
  const invalid = wrongPassword ? { "aria-invalid": true, "aria-describedby": errorId } : {};
  // The button was held to the end: now the password, or the last question.
  const [held, setHeld] = useState(false);
  const last = useRef<HTMLFormElement>(null);
  // An earlier try got no answer, so the account may be gone already.
  const unsure = useRef(false);
  const accountGone = async () => {
    const { error } = await supabase.auth.getUser();
    return error?.code === "user_not_found";
  };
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
    // The last moment to get the marker of a block. A blocked account stays
    // until its block ends, and the database refuses it too. So that no log
    // shows such a refusal, nobody asks for it without knowing.
    const { own, read } = await markerBefore(supabase, PROFILE_WAIT_MS);
    if (own || !read) {
      if (unsure.current && (await accountGone())) return finish();
      setBusy(false);
      return setMessage(
        own ? untilMsg("error.deleteAccountBlocked", own) : errorMsg(navigator.onLine ? "generic" : "offline"),
      );
    }
    if (loginId !== null) {
      const error = await signInWithPasswordAgain(supabase, loginId, password, captcha.options);
      captcha.used();
      if (error && unsure.current && (await accountGone())) return finish();
      if (error) {
        setBusy(false);
        setWrongPassword(error.code === "invalid_credentials");
        focusInvalid(form);
        return setMessage(errorMsg(error.code === "invalid_credentials" ? "passwordWrong" : authErrorCode(error)));
      }
    }

    const { error } = await supabase.rpc("delete_my_account");
    if (error) {
      // Without an answer, the server knows whether the account is gone.
      unsure.current ||= !error.code;
      if (unsure.current && (await accountGone())) return finish();
      // P0001: one of ICEPik's own database checks; its code (lib/errors.ts).
      const code = callErrorCode(error);
      // Blocked since a moment ago, perhaps: the database gives no reason.
      const since = code === "deleteAccountReauth" ? (await markerBefore(supabase, PROFILE_WAIT_MS)).own : null;
      setBusy(false);
      return setMessage(since ? untilMsg("error.deleteAccountBlocked", since) : errorMsg(code));
    }
    return finish();
  }

  async function finish() {
    // Push alerts have no account, so they outlive it: turn them off too.
    await disableAlerts();
    if (user) await forgetEmojiOf(user.id).catch(() => undefined);
    // The account is gone, so just clear this device's session.
    await supabase.auth.signOut({ scope: "local" });
    onNotice({ key: "settings.noticeAccountDeleted" });
    if (onScreen.current) onClose();
  }

  const blockedUntil = ownBlock(profile?.blocked_until);
  if (blockedUntil) {
    return (
      <div className="form">
        <h3>{t("settings.deleteTitle")}</h3>
        <p>{t("error.deleteAccountBlocked", { until: formatBlockEnd(blockedUntil) })}</p>
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onBack}>
            {t("settings.policyBack")}
          </button>
        </div>
      </div>
    );
  }

  if (!held) {
    return (
      <div className="form">
        <h3>{t("settings.deleteTitle")}</h3>
        <p>{t("settings.deleteWarning")}</p>
        <MarkerStays user={user} />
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
      <MarkerStays user={user} />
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
          {captcha.widget}
        </>
      ) : (
        <p className="last-question" tabIndex={-1}>
          {t("settings.deleteConfirm")}
        </p>
      )}
      {message ? (
        <p id={errorId} className="form-error" role="alert">
          {t(message.key, withUntil(message.values))}
        </p>
      ) : null}
      <FormActions
        back={t("settings.deleteCancel")}
        onBack={onBack}
        label={busy ? t("settings.deleting") : t("settings.deleteSubmit")}
        busy={busy}
        ready={loginId === null || captcha.ready}
        look="danger-button"
      />
    </form>
  );
}

export function ClearDevice({
  supabase,
  user,
  onBack,
}: Pick<SettingsProps, "supabase" | "user"> & { onBack: () => void }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  // The button was held to the end: now the last question.
  const [held, setHeld] = useState(false);
  const question = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (held) question.current?.focus();
  }, [held]);

  async function clearDevice() {
    setBusy(true);
    // The last moment to get the marker of a block.
    await markerBefore(supabase);
    // Push alerts first, so the server's copy is deleted with the stored id and
    // secret before anything is cleared ("Keep the server in step").
    await disableAlerts();
    // The token that ends the session on the server.
    const token = (await sessionNow(supabase))?.access_token;
    // Then everything on this device, in one step without waiting: forgetting
    // the accepted policy brings back the terms, and people put the phone away
    // or hand it over when they see them. An answer from ICEPik's server that
    // is still on its way can hold the renewed session (lib/supabase/proxy.ts)
    // and would put it back: stop() drops every open request.
    window.stop();
    deleteRowsAgain();
    clearDeviceStorage();
    forgetSession();
    if (token) void supabase.auth.admin.signOut(token, "local").catch(() => undefined);
  }

  return (
    <div className="form">
      <h3>{t("settings.clearTitle")}</h3>
      <p>{usernameOf(user) ? t("settings.clearIntroSaved") : t("settings.clearIntroAnonymous")}</p>
      <MarkerStays user={user} />
      {held ? (
        <>
          <p ref={question} className="last-question" tabIndex={-1}>
            {t("settings.clearConfirm")}
          </p>
          <FormActions
            back={t("settings.clearCancel")}
            onBack={onBack}
            label={busy ? t("settings.clearing") : t("settings.clearConfirmSubmit")}
            onPress={clearDevice}
            busy={busy}
            look="danger-button"
          />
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
