import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Client } from "@/lib/supabase/client";
import { isActive, type Sighting } from "@/lib/sightings";

export type LoadState = "loading" | "ready" | "error";

type Change = (pins: Map<string, Sighting>) => void;

// How long the feed must stay down before it counts as not live, so a
// backgrounded phone or a quick reconnect doesn't make the list flicker.
const LIVE_GRACE_MS = 3000;

// Active sightings, kept live: Realtime pushes new pins, new counts, later
// expiries and deletions. Pins expire without an event, so the clock is
// checked every 15 seconds, and missed events are covered by reloading when
// the page comes back to the foreground, goes back online or reconnects.
// onInsert hears each new pin that Realtime announces (never the pins a
// load brings), for the in-app notice of new sightings nearby.
// live turns false once the feed has been down for a few seconds (the
// channel dropped, the browser is offline or the last reload failed), and
// lastSync is when the last reload worked, so the list can say how old it is.
export function useLiveSightings(supabase: Client | null, onInsert?: (sighting: Sighting) => void) {
  const [byId, setById] = useState<ReadonlyMap<string, Sighting>>(() => new Map());
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [now, setNow] = useState(() => Date.now());
  // Changes that arrive while a reload is in flight, replayed on top of its
  // result so a slow reload can't undo them.
  const inFlight = useRef(new Set<Change[]>());
  const [live, setLive] = useState(true);
  const [lastSync, setLastSync] = useState<number | null>(null);
  // What live is made of. The channel counts as up until it says otherwise.
  const health = useRef({ channel: true, online: true, reload: true });
  const downTimer = useRef<number | undefined>(undefined);
  // False after cleanup, so a late reload can't start a timer nothing clears.
  const watching = useRef(false);
  // Only the latest reload's outcome counts: an older one failing late
  // mustn't mark fresh data stale.
  const reloads = useRef(0);
  const insertListener = useRef(onInsert);
  useEffect(() => {
    insertListener.current = onInsert;
  });

  const apply = useCallback((change: Change) => {
    inFlight.current.forEach((queue) => queue.push(change));
    setById((current) => {
      const next = new Map(current);
      change(next);
      return next;
    });
  }, []);

  const upsert = useCallback(
    (sighting: Sighting) => apply((pins) => void pins.set(sighting.id, sighting)),
    [apply],
  );

  const remove = useCallback((id: string) => apply((pins) => void pins.delete(id)), [apply]);

  const startDownTimer = useCallback(() => {
    if (downTimer.current !== undefined || !watching.current) return;
    downTimer.current = window.setTimeout(() => {
      downTimer.current = undefined;
      setLive(false);
    }, LIVE_GRACE_MS);
  }, []);

  // Back to live at once when everything is up; down only after the grace.
  const checkHealth = useCallback(() => {
    const { channel, online, reload } = health.current;
    if (channel && online && reload) {
      window.clearTimeout(downTimer.current);
      downTimer.current = undefined;
      setLive(true);
    } else startDownTimer();
  }, [startDownTimer]);

  const reload = useCallback(async () => {
    if (!supabase) return;
    const queue: Change[] = [];
    const attempt = ++reloads.current;
    inFlight.current.add(queue);
    // Only active pins come back: the database hides expired ones.
    const { data, error } = await supabase.from("sightings").select("*");
    inFlight.current.delete(queue);
    if (attempt === reloads.current) {
      health.current.reload = !error;
      // A reload that worked reached the server, whatever onLine says.
      if (!error) health.current.online = true;
      checkHealth();
    }
    if (error) {
      setLoadState((state) => (state === "ready" ? state : "error"));
      return;
    }
    const pins = new Map(data.map((sighting) => [sighting.id, sighting]));
    queue.forEach((change) => change(pins));
    setById(pins);
    setLoadState("ready");
    const synced = Date.now();
    setNow(synced);
    setLastSync(synced);
  }, [supabase, checkHealth]);

  useEffect(() => {
    if (!supabase) return;
    // Removing the channel in cleanup (and StrictMode's second run in
    // development) reports CLOSED, which isn't a lost connection.
    let active = true;
    // A channel that has never connected (a network that blocks it) doesn't
    // count: the list then works as it always has, reloading on focus and
    // when back online, and nothing says "lost".
    let connected = false;
    watching.current = true;
    health.current.channel = true;
    health.current.online = navigator.onLine;
    const load = () => void reload();

    const channel = supabase
      .channel("map")
      .on<Sighting>(
        "postgres_changes",
        { event: "*", schema: "public", table: "sightings" },
        (change) => {
          if (change.eventType === "DELETE") {
            if (change.old.id) remove(change.old.id);
          } else {
            // INSERT or UPDATE: a new pin, new counts or a later expiry.
            upsert(change.new);
            if (change.eventType === "INSERT") insertListener.current?.(change.new);
          }
        },
      )
      .subscribe((status) => {
        if (!active) return;
        if (status === "SUBSCRIBED") {
          connected = true;
          health.current.channel = true;
          health.current.online = true;
          checkHealth();
          // Missed events aren't replayed, so reload after every (re)connect.
          load();
        } else {
          // CHANNEL_ERROR, TIMED_OUT or CLOSED. Nothing is logged.
          if (!connected) return;
          health.current.channel = false;
          checkHealth();
        }
      });

    load();
    // Already offline when the map opens: counts down like any other drop.
    if (!health.current.online) startDownTimer();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    const onOffline = () => {
      health.current.online = false;
      checkHealth();
    };
    // Back online isn't live yet: that waits for the reload or the channel.
    const onOnline = () => {
      health.current.online = true;
      load();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);

    return () => {
      active = false;
      watching.current = false;
      window.clearTimeout(downTimer.current);
      downTimer.current = undefined;
      void supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      window.clearInterval(timer);
    };
  }, [supabase, reload, upsert, remove, checkHealth, startDownTimer]);

  const sightings = useMemo(
    () =>
      [...byId.values()]
        .filter((sighting) => isActive(sighting, now))
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    [byId, now],
  );

  return { sightings, loadState, now, upsert, remove, reload, live, lastSync };
}
