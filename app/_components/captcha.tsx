"use client";

import { useEffect, useRef } from "react";
import { currentTheme, type Theme } from "@/lib/theme";

// Cloudflare Turnstile, one of the two CAPTCHA providers Supabase Auth
// supports. Supabase checks each token on its own server with the widget's
// secret key (Authentication -> Attack Protection), so the secret never
// comes near this app. A site key is public: it is in every page that shows
// the widget. ICEPik's widget is the default; NEXT_PUBLIC_TURNSTILE_SITE_KEY
// replaces it, and setting it to an empty value turns the check off (local
// checks against scripts/mock-supabase.mjs do that, so they stay offline).
// CAPTCHA is required in Supabase, so production builds stop when it's set
// to an empty value (next.config.ts).
const ICEPIK_SITE_KEY = "0x4AAAAAAGD9-RGFXV2Fys3x";
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ICEPIK_SITE_KEY;
export const captchaEnabled = Boolean(SITE_KEY);

type Turnstile = {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      theme?: "dark" | "light" | "auto";
      size?: "normal" | "compact";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

// A request can hang without failing. After this long the check couldn't load.
const LOAD_LIMIT_MS = 20_000;
// The check is 300 px wide. In a narrower box, on the smallest phones, it's
// drawn in Cloudflare's narrower and higher shape.
const FULL_WIDTH = 300;

let loading: Promise<Turnstile> | null = null;
let tries = 0;

// Loaded on demand, and only after the person has agreed to the policy.
function loadTurnstile() {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    // The browser would let a second request for the same address wait for the
    // first one, which hangs.
    if (tries++) script.src += `&try=${tries}`;
    script.async = true;
    // Forget a failed load, so the next attempt fetches the script again.
    const fail = () => {
      window.clearTimeout(limit);
      loading = null;
      script.remove();
      reject();
    };
    const limit = window.setTimeout(fail, LOAD_LIMIT_MS);
    script.onload = () => {
      if (!window.turnstile) return fail();
      window.clearTimeout(limit);
      resolve(window.turnstile);
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}

type Report = {
  action: string;
  onToken: (token: string | null) => void;
  onError: () => void;
};

type Widget = { turnstile: Turnstile; id: string; theme: Theme };

// Draws the check in the mode showing now, and starts it.
function draw(turnstile: Turnstile, box: HTMLElement, latest: { current: Report }): Widget {
  const theme = currentTheme();
  const id = turnstile.render(box, {
    sitekey: SITE_KEY,
    action: latest.current.action,
    theme,
    size: box.dataset.size === "compact" ? "compact" : "normal",
    callback: (token) => latest.current.onToken(token),
    "expired-callback": () => latest.current.onToken(null),
    "error-callback": () => {
      latest.current.onToken(null);
      latest.current.onError();
    },
  });
  return { turnstile, id, theme };
}

// Shows the check and reports each new token, or null when it expires or
// fails. A token works once: change resetKey after using one to get another.
// onError means the check couldn't run: the script is blocked, or the widget
// failed (offline, or this site isn't one of the widget's hostnames).
// Mounting it again tries again. action names the form in Cloudflare's
// analytics (letters, numbers, _ and -, up to 32).
//
// The check can't change its own colours, and drawing it again starts it
// over. So it keeps the mode it was drawn in when the mode changes: the
// setup asks "light or dark?" while the check for the new account runs. It
// takes the new mode when a new check starts anyway.
export function Captcha({ action, onToken, onError, resetKey = 0 }: Report & { resetKey?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<Widget | null>(null);
  const latest = useRef<Report>({ action, onToken, onError });

  useEffect(() => {
    latest.current = { action, onToken, onError };
  });

  useEffect(() => {
    let cancelled = false;
    const room = box.current!;
    // The check's place is kept free until it comes, so nothing moves then.
    if (room.clientWidth < FULL_WIDTH) room.dataset.size = "compact";
    loadTurnstile().then(
      (turnstile) => {
        if (cancelled || !box.current) return;
        widget.current = draw(turnstile, box.current, latest);
      },
      () => {
        if (cancelled) return;
        room.hidden = true;
        latest.current.onError();
      },
    );

    return () => {
      cancelled = true;
      if (widget.current) {
        widget.current.turnstile.remove(widget.current.id);
        // Its token goes with it.
        latest.current.onToken(null);
      }
      widget.current = null;
    };
  }, []);

  useEffect(() => {
    const now = widget.current;
    if (!resetKey || !now || !box.current) return;
    latest.current.onToken(null);
    if (now.theme === currentTheme()) {
      now.turnstile.reset(now.id);
    } else {
      now.turnstile.remove(now.id);
      widget.current = draw(now.turnstile, box.current, latest);
    }
  }, [resetKey]);

  return <div ref={box} className="captcha" />;
}
