import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { featureOn } from "@/lib/features";
import { arrivedSightings, firstSightings, readSightings } from "@/lib/first-sightings";
import type { Client } from "@/lib/supabase/client";
import { clientCode } from "@/lib/supabase/client-code";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isActive, type Sighting } from "@/lib/sightings";

export type LoadState = "loading" | "ready" | "error";

type Change = (pins: Map<string, Sighting>) => void;

type Pins = ReadonlyMap<string, Sighting>;

const pinsById = (sightings: Sighting[]) => new Map(sightings.map((sighting) => [sighting.id, sighting]));

// Hidden by a moderator: no longer on the map. (1: only its text and photos.)
const HIDDEN = 2;

// Without the expired and the hidden ones. The same map when none has expired: everything
// that shows sightings is drawn again only when they change.
function withoutExpired(pins: Pins, now: number): Pins {
  const active = [...pins.values()].filter((sighting) => isActive(sighting, now) && sighting.hidden !== HIDDEN);
  return active.length === pins.size ? pins : pinsById(active);
}

// What a reload brought, with the objects from before where nothing changed,
// and the map from before when nothing changed at all.
function keepingSame(before: Pins, pins: Pins): Pins {
  let changed = before.size !== pins.size;
  const kept = [...pins.values()].map((sighting) => {
    const old = before.get(sighting.id);
    if (old && (Object.keys(sighting) as (keyof Sighting)[]).every((key) => old[key] === sighting[key])) return old;
    changed = true;
    return sighting;
  });
  return changed ? pinsById(kept) : before;
}

// The same request as readSightings().
const readWith = async (supabase: Client) =>
  (await supabase.from("sightings").select("*").order("created_at", { ascending: false })).data;

// The first load. If it fails, the client asks: it tries more than once.
async function first() {
  const sightings = await firstSightings();
  if (sightings) return sightings;
  const code = await clientCode.load().catch(() => null);
  return code && readWith(code.createClient());
}

// How long the feed must stay down before it counts as not live, so a
// backgrounded phone or a quick reconnect doesn't make the list flicker.
const LIVE_GRACE_MS = 3000;
// Supabase's usual limit. An answer with so many leaves out the oldest, so one
// that isn't in it wasn't hidden.
const FULL_ANSWER = 1000;
// While nothing says which reports a moderator hides, the list is loaded again
// this often.
const WITHOUT_REMOVALS_MS = 5 * 60_000;

// Active sightings, kept live: Realtime pushes new pins, new counts, later
// expiries and deletions. Pins expire without an event, so the clock is
// checked every 15 seconds, and missed events are covered by reloading when
// the page comes back to the foreground, goes back online or reconnects.
// onInsert hears each new pin that Realtime announces (never the pins a
// load brings), for the in-app notice of new sightings nearby.
// live turns false once the feed has been down for a few seconds (the
// channel dropped, the browser is offline or the last reload failed), and
// lastSync is when the last reload worked, so the list can say how old it is.
// The first load doesn't wait for the Supabase client (supabase is null until
// its code is here); the reload once Realtime listens closes the gap.
// onMissing hears each one that left the map before it expired: sure when the
// database said that a moderator hid it, not when it was only missing from a
// reload.
export function useLiveSightings(
  supabase: Client | null,
  onInsert?: (sighting: Sighting) => void,
  onMissing?: (sighting: Sighting, sure: boolean) => void,
) {
  // Often here before the screen is: then it is drawn with them at once.
  const [arrived] = useState(() => arrivedSightings());
  // Never holds an expired one.
  const [byId, setById] = useState<Pins>(() => withoutExpired(pinsById(arrived?.sightings ?? []), Date.now()));
  const [loadState, setLoadState] = useState<LoadState>(arrived ? "ready" : "loading");
  const [now, setNow] = useState(() => Date.now());
  // Changes that arrive while a reload is in flight, replayed on top of its
  // result so a slow reload can't undo them.
  const inFlight = useRef(new Set<Change[]>());
  const [live, setLive] = useState(true);
  const [lastSync, setLastSync] = useState(arrived?.at ?? null);
  // What live is made of. The channel counts as up until it says otherwise.
  const health = useRef({ channel: true, online: true, reload: true });
  const downTimer = useRef<number | undefined>(undefined);
  // False after cleanup, so a late reload can't start a timer nothing clears.
  const watching = useRef(false);
  // Only the latest reload's outcome counts: an older one failing late
  // mustn't mark fresh data stale.
  const reloads = useRef(0);
  // The latest reload whose answer is on the map.
  const shown = useRef(0);
  const insertListener = useRef(onInsert);
  const missingListener = useRef(onMissing);
  useEffect(() => {
    insertListener.current = onInsert;
    missingListener.current = onMissing;
  });
  // Why one was taken away, as far as it was said.
  const left = useRef(new Map<string, "deleted" | "hidden">());
  // Whether the latest answer was a full one.
  const full = useRef(false);
  // What is on the map now, for those that go missing.
  const onMap = useRef(byId);
  useEffect(() => {
    if (featureOn("moderation") && onMap.current !== byId) {
      const before = onMap.current;
      const at = Date.now();
      for (const sighting of before.values()) {
        const reason = left.current.get(sighting.id);
        left.current.delete(sighting.id);
        const missing = !byId.has(sighting.id) && isActive(sighting, at);
        if (missing && (reason === "hidden" || (!reason && !full.current))) {
          missingListener.current?.(sighting, reason === "hidden");
        }
      }
    }
    onMap.current = byId;
  }, [byId]);

  const apply = useCallback((change: Change) => {
    inFlight.current.forEach((queue) => queue.push(change));
    const at = Date.now();
    setById((current) => {
      const next = new Map(current);
      change(next);
      return withoutExpired(next, at);
    });
  }, []);

  const upsert = useCallback(
    (sighting: Sighting) => apply((pins) => void pins.set(sighting.id, sighting)),
    [apply],
  );

  const remove = useCallback(
    (id: string, why: "deleted" | "hidden" = "deleted") => {
      if (featureOn("moderation") && onMap.current.has(id)) left.current.set(id, why);
      apply((pins) => void pins.delete(id));
    },
    [apply],
  );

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

  // Puts the answer to a request for the sightings on the map (null: it
  // failed). Only active pins come back: the database hides expired ones.
  // Says whether the list now holds that answer or a newer one.
  const load = useCallback(async (answer: Promise<Sighting[] | null>) => {
    const queue: Change[] = [];
    const attempt = ++reloads.current;
    inFlight.current.add(queue);
    const data = await answer;
    inFlight.current.delete(queue);
    if (attempt === reloads.current) {
      health.current.reload = data !== null;
      // A reload that worked reached the server, whatever onLine says.
      if (data) health.current.online = true;
      checkHealth();
    }
    if (!data) {
      setLoadState((state) => (state === "ready" ? state : "error"));
      return false;
    }
    // A newer reload answered first: this answer is from before it.
    if (attempt < shown.current) return true;
    shown.current = attempt;
    full.current = data.length >= FULL_ANSWER;
    const pins = pinsById(data);
    queue.forEach((change) => change(pins));
    const synced = Date.now();
    setById((before) => keepingSame(before, withoutExpired(pins, synced)));
    setLoadState("ready");
    setNow(synced);
    setLastSync(synced);
    return true;
  }, [checkHealth]);

  const client = useRef(supabase);
  // The newest reload, while it is under way.
  const underWay = useRef<Promise<boolean> | null>(null);
  const reload = useCallback(() => {
    const done = load(client.current ? readWith(client.current) : readSightings());
    underWay.current = done;
    void done.finally(() => {
      if (underWay.current === done) underWay.current = null;
    });
    return done;
  }, [load]);

  // Whether the list can be trusted not to miss a sighting. A page that slept
  // in the background missed events: this waits until it shows again and the
  // reload that starts then has ended.
  const caughtUp = useCallback(async () => {
    if (document.visibilityState !== "visible") {
      await new Promise((shown) => document.addEventListener("visibilitychange", shown, { once: true }));
    }
    const { channel, online, reload } = health.current;
    let current = channel && online && reload;
    while (underWay.current) current = await underWay.current;
    return current;
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    watching.current = true;
    // Sightings that came reached the server, whatever onLine says.
    health.current.online = navigator.onLine || arrived !== null;
    const start = async () => {
      // The screen may have waited out of sight for the map's own code.
      setById((pins) => withoutExpired(pins, Date.now()));
      const answer = first();
      if (!arrived) await load(answer);
    };
    void start();
    // Without the client's code nothing is live, until it comes (useClient
    // goes on asking).
    const onClientCode = (here: boolean) => {
      health.current.channel = here;
      checkHealth();
    };
    clientCode.load().catch(() => onClientCode(false));
    const stopListening = clientCode.subscribe(() => onClientCode(true));
    // Already offline when the map opens: counts down like any other drop.
    if (!health.current.online) startDownTimer();
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    const onOffline = () => {
      health.current.online = false;
      checkHealth();
    };
    // Back online isn't live yet: that waits for the reload or the channel.
    const onOnline = () => {
      health.current.online = true;
      void reload();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(() => {
      const tick = Date.now();
      setNow(tick);
      setById((pins) => withoutExpired(pins, tick));
    }, 15_000);

    return () => {
      watching.current = false;
      stopListening();
      window.clearTimeout(downTimer.current);
      downTimer.current = undefined;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      window.clearInterval(timer);
    };
  }, [arrived, load, reload, checkHealth, startDownTimer]);

  useEffect(() => {
    client.current = supabase;
    if (!supabase) return;
    // Removing the channel in cleanup (and StrictMode's second run in
    // development) reports CLOSED, which isn't a lost connection.
    let active = true;
    // A channel that has never connected (a network that blocks it) doesn't
    // count: the list then works as it always has, reloading on focus and
    // when back online, and nothing says "lost".
    let connected = false;
    health.current.channel = true;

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
          void reload();
        } else {
          // CHANNEL_ERROR, TIMED_OUT or CLOSED. Nothing is logged.
          if (!connected) return;
          health.current.channel = false;
          checkHealth();
        }
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
      // The connection keeps the account's token in memory. "Clear this
      // device" takes the map away, in every tab: it looks again who is
      // signed in, so that the next person's doesn't start with the old one's.
      void supabase.realtime.setAuth().catch(() => undefined);
    };
  }, [supabase, reload, upsert, remove, checkHealth]);

  // Which reports a moderator hides comes on a channel of its own, so that a
  // mistake there can't stop the map. The database sends nothing about a row
  // that people may no longer read, so it puts the report's id into a table
  // that is always empty, and takes it out again.
  useEffect(() => {
    if (!supabase || !featureOn("moderation")) return;
    let active = true;
    let timer: number | undefined;
    const down = () => {
      timer ??= window.setInterval(() => void reload(), WITHOUT_REMOVALS_MS);
    };
    // Until it is up for the first time.
    down();
    const channel = supabase
      .channel("map-removals")
      .on<{ sighting_id: string }>(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "map_removals" },
        ({ old }) => {
          if (old.sighting_id) remove(old.sighting_id, "hidden");
        },
      )
      .subscribe((status) => {
        if (!active) return;
        if (status !== "SUBSCRIBED") return down();
        window.clearInterval(timer);
        timer = undefined;
        // What was missed isn't sent again.
        void reload();
      });
    return () => {
      active = false;
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [supabase, reload, remove]);

  const sightings = useMemo(
    () => [...byId.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    [byId],
  );

  return { sightings, loadState, now, upsert, remove, reload, caughtUp, live, lastSync };
}
