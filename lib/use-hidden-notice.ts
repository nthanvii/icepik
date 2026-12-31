import { useCallback, useEffect, useRef } from "react";
import { featureOn } from "@/lib/features";
import { isActive, type Sighting } from "@/lib/sightings";
import { msg, type Notice } from "@/lib/use-notices";

// Tells the author that a moderator hid their report, or its text and photos.
// At a random moment within half an hour, and only if ICEPik is in front then:
// a moderator who sits next to somebody could otherwise test whether a report
// is theirs. Each of the two at most once per visit. Nothing is stored, and
// nobody is asked: it's worked out from what the app knows anyway.
//
// sure: the database said that this report was hidden. Otherwise it was only
// missing when the list was loaded again.
const WITHIN_MS = 30 * 60_000;
// A phone stops the timers of a page in the background, and then runs those
// that are overdue the moment somebody opens it: a test after all. So one that
// comes later than this says nothing.
const LATE_MS = 5_000;

// "off": hidden. "text": its text and photos were taken off.
type Kind = "off" | "text";

export function useHiddenNotice({
  sightings,
  posts,
  onNotice,
}: {
  sightings: Sighting[];
  // The person's own reports that the database still has.
  posts: ReadonlySet<string>;
  onNotice: (says: Notice) => void;
}) {
  const said = useRef(new Set<Kind>());
  const timers = useRef(new Map<string, number>());
  const latest = useRef({ sightings, posts, onNotice });
  useEffect(() => {
    latest.current = { sightings, posts, onNotice };
  });

  const wait = useCallback((sighting: Sighting, kind: Kind, sure: boolean) => {
    const before = latest.current.posts;
    const key = `${kind} ${sighting.id}`;
    if (!before.has(sighting.id) || said.current.has(kind) || timers.current.has(key)) return;
    const delay = Math.random() * WITHIN_MS;
    const due = Date.now() + delay;
    const say = () => {
      timers.current.delete(key);
      if (Date.now() > due + LATE_MS) return;
      if (said.current.has(kind) || document.visibilityState !== "visible") return;
      const { sightings, posts, onNotice } = latest.current;
      // Deleted by the author, in this tab or somewhere else. One that was
      // only missing may have been: their own reports must have been read since.
      if (!posts.has(sighting.id) || (!sure && posts === before)) return;
      const now = sightings.find(({ id }) => id === sighting.id);
      // Still hidden, and not just expired.
      const still = kind === "off" ? !now && isActive(sighting, Date.now()) : now?.hidden === 1;
      if (!still) return;
      said.current.add(kind);
      onNotice(msg(kind === "off" ? "notice.reportHidden" : "notice.reportTextHidden"));
    };
    timers.current.set(key, window.setTimeout(say, delay));
  }, []);

  useEffect(() => {
    if (!featureOn("moderation")) return;
    for (const sighting of sightings) if (sighting.hidden === 1) wait(sighting, "text", true);
  }, [sightings, posts, wait]);

  useEffect(() => {
    const waiting = timers.current;
    return () => {
      waiting.forEach((timer) => window.clearTimeout(timer));
      waiting.clear();
    };
  }, []);

  // A report that left the map before its time (lib/use-live-sightings.ts).
  return useCallback((sighting: Sighting, sure: boolean) => wait(sighting, "off", sure), [wait]);
}
