"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { authErrorCode } from "@/lib/accounts";
import { tellServer } from "@/lib/block";
import { errorKey, type ErrorCode } from "@/lib/errors";
import { featureOn } from "@/lib/features";
import { useT } from "@/lib/i18n/react";
import type { Client } from "@/lib/supabase/client";
import { Captcha, captchaEnabled } from "./captcha";

// What getSession() found for one attempt.
type Found = { attempt: number; result: "no-session" | "error" };

// Creates an anonymous account when this device has none: on the first visit
// after agreeing to the terms, and after the account is deleted. There's no
// sign-up screen. When it works, the auth listener in MapApp picks up the new
// session and this disappears.
//
// The listener reporting "no session" isn't proof there is none: when a token
// refresh fails (no signal, a brief auth outage), auth-js reports no session
// but keeps the stored one, and retries in the background. Creating an account
// then would replace it, and an unsaved anonymous account can't be recovered.
// So every attempt asks getSession() first, and creates an account only when
// it finds no session and no error.
//
// Nor in a browser with the marker of a block (lib/block.ts): there the server
// is asked once more, because another tab may have got it. MapApp then takes
// this away.
export function AccountStarter({
  supabase,
  onSession,
  onDismiss,
}: {
  supabase: Client;
  onSession: (user: User) => void;
  onDismiss: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<Found | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [captchaFailed, setCaptchaFailed] = useState(false);
  const [captchaTry, setCaptchaTry] = useState(0);
  const [error, setError] = useState<ErrorCode | null>(null);
  const { t } = useT();
  // One check and one sign-up per attempt, even when effects run twice in
  // development.
  const checked = useRef(-1);
  const created = useRef(-1);

  useEffect(() => {
    if (checked.current === attempt) return;
    checked.current = attempt;

    const marker = featureOn("moderation") ? tellServer() : null;
    void supabase.auth.getSession().then(async ({ data, error }) => {
      if (!error && !data.session && (await marker)) return;
      if (error) setFound({ attempt, result: "error" });
      else if (data.session) onSession(data.session.user);
      else setFound({ attempt, result: "no-session" });
    });
  }, [supabase, attempt, onSession]);

  const noSession = found?.attempt === attempt && found.result === "no-session";
  const cantRestore = found?.attempt === attempt && found.result === "error";

  useEffect(() => {
    if (!noSession || (captchaEnabled && !token)) return;
    if (created.current === attempt) return;
    created.current = attempt;

    void supabase.auth
      .signInAnonymously(token ? { options: { captchaToken: token } } : undefined)
      .then(({ error }) => {
        if (!error) return;
        setError(authErrorCode(error));
        // A CAPTCHA token works once.
        if (captchaEnabled) setCaptchaReset((count) => count + 1);
      });
  }, [supabase, noSession, token, attempt]);

  // auth-js keeps a failed refresh for 60 seconds before trying again, so
  // "Try again" can't help right away. Its own retry restores the account.
  const message = cantRestore
    ? t("error.restoreFailed")
    : captchaFailed
      ? t("error.captchaLoadFailedStarter")
      : error
        ? t(errorKey(error))
        : null;

  return (
    <div className="starter" role="status">
      {message ? (
        <>
          <p className="form-error">{message}</p>
          <div className="form-actions">
            <button type="button" className="secondary-button" onClick={onDismiss}>
              {t("starter.viewMap")}
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={noSession && captchaEnabled && !token && !captchaFailed}
              onClick={() => {
                // A check that couldn't load is loaded again.
                if (captchaFailed) setCaptchaTry((count) => count + 1);
                setError(null);
                setCaptchaFailed(false);
                setAttempt((count) => count + 1);
              }}
            >
              {t("starter.tryAgain")}
            </button>
          </div>
        </>
      ) : (
        <p>{t("starter.settingUp")}</p>
      )}
      {noSession && captchaEnabled ? (
        <Captcha
          key={captchaTry}
          action="anonymous-signin"
          onToken={(next) => {
            setToken(next);
            // The widget retries on its own after some errors.
            if (next) setCaptchaFailed(false);
          }}
          onError={() => setCaptchaFailed(true)}
          resetKey={captchaReset}
        />
      ) : null}
    </div>
  );
}
