"use client";

import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { errorKey, type ErrorCode } from "@/lib/errors";
import type { MessageKey, Values } from "@/lib/i18n/core";
import type { Client } from "@/lib/supabase/client";
import { BrandLogo } from "./brand-logo";
import { Captcha, captchaEnabled } from "./captcha";

// What the account's forms share: Save account, Log in, Delete my account
// (settings-dialog.tsx) and the recovery key's (account-recovery.tsx).

// A form's message, kept as its key and values and turned into text when it is
// shown, so a message already on screen follows a change of language.
export const CURRENT_PASSWORD = '[autocomplete="current-password"]';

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
function useCaptchaMessage(setMessage: Dispatch<SetStateAction<Msg | null>>) {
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

// Whether a form is still on screen when its work ends: the person may have
// closed it, or gone Back, and be somewhere else by then.
export function useOnScreen() {
  const onScreen = useRef(false);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);
  return onScreen;
}

// A form's logo and card. Phones only: there Log in, Save account and the
// recovery screens are pages of their own. Tablets and desktop show the logo
// above the dialog instead (with :has()), and the card's box doesn't exist.
export const AccountCard = ({ children }: { children: ReactNode }) => (
  <>
    <BrandLogo className="auth-logo" />
    <div className="account-card">{children}</div>
  </>
);

// Back, and the button that does what the form is for. While they can't be
// pressed they are aria-disabled, not disabled, so that the one that was
// pressed keeps focus. A press then does nothing, and nor does Enter in a
// field, which presses the second one.
// ready: the security check has passed. onPress: outside a form.
export function FormActions({
  back,
  onBack,
  label,
  onPress,
  busy,
  ready = true,
  look = "primary-button",
}: {
  back: string;
  onBack: () => void;
  label: string;
  onPress?: () => void;
  busy: boolean;
  ready?: boolean;
  look?: "primary-button" | "danger-button";
}) {
  const off = busy || !ready;
  return (
    <div className="form-actions">
      <button
        type="button"
        className="secondary-button"
        aria-disabled={busy || undefined}
        onClick={() => {
          if (!busy) onBack();
        }}
      >
        {back}
      </button>
      <button
        type={onPress ? "button" : "submit"}
        className={look}
        aria-disabled={off || undefined}
        onClick={(event) => {
          if (off) event.preventDefault();
          else onPress?.();
        }}
      >
        {label}
      </button>
    </div>
  );
}
