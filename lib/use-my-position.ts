import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { rememberLocationAnswer, useLocationAnswer } from "./device-storage";

export type MyPosition = { lat: number; lng: number; accuracy: number };

// "asking": the browser is asking for permission. "finding": it's allowed,
// and the first position hasn't come yet.
export type LocationStatus = "idle" | "asking" | "finding" | "on" | "denied" | "unavailable";

// Wait this long on the first visit, so the line explaining why is on screen
// before the browser asks.
const ASK_DELAY_MS = 700;

async function locationPermission(): Promise<PermissionStatus | null> {
  try {
    return (await navigator.permissions?.query({ name: "geolocation" })) ?? null;
  } catch {
    return null;
  }
}

// Whether the browser would ask again. It says "no" as well when its question
// was closed without an answer, although nothing is blocked then.
export async function canAskForLocation() {
  return (await locationPermission())?.state === "prompt";
}

// The device's position, for the blue dot and for centering the map. It is
// kept in memory only: never stored, sent to a server or logged. Only the
// answer (allowed, refused, unavailable, or "Not now" in the setup) is
// remembered, so people aren't asked again on every visit.
//
// holdFirstAsk: the setup is open and asks for location in its own step, so
// a first visit doesn't ask by itself yet. If the setup closes without an
// answer, the first-visit ask happens then.
// onFailed: called each time there turns out to be no position, with why.
export function useMyPosition(holdFirstAsk: boolean, onFailed: (why: "denied" | "unavailable") => void) {
  const answer = useLocationAnswer();
  const [position, setPosition] = useState<MyPosition | null>(null);
  const [status, setStatus] = useState<LocationStatus>("idle");
  const watch = useRef<number | null>(null);
  // Whether the browser already allows it, so it won't ask.
  const allowed = useRef(false);

  const failed = useRef(onFailed);
  useEffect(() => {
    failed.current = onFailed;
  });
  const noPosition = useCallback((why: "denied" | "unavailable") => {
    setStatus(why);
    failed.current(why);
  }, []);

  const stop = useCallback(() => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  }, []);

  const refused = useCallback(() => {
    stop();
    setPosition(null);
    noPosition("denied");
    rememberLocationAnswer("denied");
  }, [stop, noPosition]);

  // Follow the position. The browser asks first if it hasn't been allowed.
  const locate = useCallback(() => {
    if (watch.current !== null) return;
    if (!("geolocation" in navigator)) {
      noPosition("unavailable");
      rememberLocationAnswer("unavailable");
      return;
    }
    setStatus((current) => (current === "on" ? current : allowed.current ? "finding" : "asking"));
    let found = false;
    watch.current = navigator.geolocation.watchPosition(
      (fix) => {
        found = true;
        allowed.current = true;
        setPosition({
          lat: fix.coords.latitude,
          lng: fix.coords.longitude,
          accuracy: fix.coords.accuracy,
        });
        setStatus("on");
        rememberLocationAnswer("granted");
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          refused();
        } else if (!found) {
          stop();
          noPosition("unavailable");
          rememberLocationAnswer("unavailable");
        }
        // After a first position, a lost signal keeps the last one.
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 },
    );
  }, [stop, refused, noPosition]);

  // First visit: say why, then let the browser ask.
  const askFirst = useCallback(
    (isCancelled: () => boolean) => {
      setStatus("asking");
      window.setTimeout(() => {
        if (!isCancelled()) locate();
        // Not asked after all (the setup opened again): not waiting.
        else setStatus((current) => (current === "asking" ? "idle" : current));
      }, ASK_DELAY_MS);
    },
    [locate],
  );
  // A first-visit ask that waited for the setup to close.
  const firstAskHeld = useRef(false);

  // Once per page load, when storage can be read.
  const begin = useEffectEvent((permission: PermissionStatus | null, isCancelled: () => boolean) => {
    const state = permission?.state ?? null;
    allowed.current = state === "granted";

    if (state === "granted") {
      // Allowed already: no prompt, so nothing to explain.
      locate();
    } else if (state === "denied") {
      refused();
    } else if (answer === null) {
      // First visit. While the setup is open, its location step asks.
      if (holdFirstAsk) firstAskHeld.current = true;
      else askFirst(isCancelled);
    } else if (state === null) {
      // No way to check without asking: go by the answer remembered. "Not
      // now" leaves it to the "Show where I am" button.
      if (answer === "granted") locate();
      else if (answer && answer !== "declined") noPosition(answer);
    }
    // Otherwise the browser would ask again, and it was asked before: wait
    // for the re-center button.

    // Allowed or blocked later in the browser's settings.
    if (permission) {
      permission.onchange = () => {
        allowed.current = permission.state === "granted";
        if (permission.state === "granted") {
          // Often the answer to the question that locate() already asked.
          setStatus((current) => (current === "asking" ? "finding" : current));
          locate();
        } else if (permission.state === "denied") refused();
        // Reset to "ask": the re-center button may ask again.
        else setStatus((current) => (current === "denied" ? "idle" : current));
      };
    }
  });

  const ready = answer !== undefined;
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    let permission: PermissionStatus | null = null;
    void locationPermission().then((found) => {
      if (cancelled) return;
      permission = found;
      begin(found, () => cancelled);
    });
    return () => {
      cancelled = true;
      stop();
      if (permission) permission.onchange = null;
    };
  }, [ready, stop]);

  // The setup closed. If nobody answered in it, ask as a first visit does.
  const askHeld = useEffectEvent((isCancelled: () => boolean) => {
    if (holdFirstAsk || !firstAskHeld.current) return;
    firstAskHeld.current = false;
    if (answer !== null || watch.current !== null) return;
    askFirst(isCancelled);
  });
  useEffect(() => {
    let cancelled = false;
    askHeld(() => cancelled);
    // The setup opened again before the browser asked: it asks instead.
    return () => {
      cancelled = true;
    };
  }, [holdFirstAsk]);

  // "Not now" in the setup: remembered, so the map doesn't ask by itself.
  const decline = useCallback(() => {
    rememberLocationAnswer("declined");
  }, []);

  return { position, status, locate, decline };
}
