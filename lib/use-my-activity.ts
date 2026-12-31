import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readProfile, tellServer } from "@/lib/block";
import { featureOn } from "@/lib/features";
import type { Client } from "@/lib/supabase/client";
import type { VoteType } from "@/lib/sightings";

// blocked_until: what the database says about the account's own block
// (lib/block-answer.ts), only with the moderation feature.
export type ProfileTotals = { sightings_posted: number; votes_cast: number; blocked_until?: string | null };

// How often ICEPik's server hears what the profile says about a block, while
// the page stays open: with the first answer, and then once an hour. For
// everybody alike (app/api/block/route.ts).
const TELL_AGAIN_MS = 60 * 60_000;

type Activity = {
  userId: string;
  posts: ReadonlySet<string>;
  votes: ReadonlyMap<string, VoteType>;
  profile: ProfileTotals | null;
};

type Change = (current: Activity) => Partial<Activity>;

const EMPTY_POSTS: ReadonlySet<string> = new Set();
const EMPTY_VOTES: ReadonlyMap<string, VoteType> = new Map();

// The rows as far as they are known: none yet for an account that was just
// logged in to.
const rowsOf = (userId: string, activity: Activity | null): Activity =>
  activity?.userId === userId ? activity : { userId, posts: EMPTY_POSTS, votes: EMPTY_VOTES, profile: null };

// The signed-in user's own rows. The database returns only these, so the
// requests carry no user id: it comes from the session.
export function useMyActivity(supabase: Client | null, userId: string | null) {
  const [activity, setActivity] = useState<Activity | null>(null);
  // Changes made while a reload is in flight, replayed on top of its result
  // so a slow reload can't undo them (as in use-live-sightings.ts).
  const inFlight = useRef(new Set<Change[]>());
  // The account now: what still arrives for the one before it doesn't count.
  const account = useRef(userId);
  useEffect(() => {
    account.current = userId;
  }, [userId]);

  const told = useRef<{ userId: string; at: number } | null>(null);
  // The profile that came, or null. tell: the server hears of it in any case.
  const reload = useCallback(async (tell = false) => {
    if (!supabase || !userId) return null;
    const queue: Change[] = [];
    inFlight.current.add(queue);
    const [posts, votes, profile] = await Promise.all([
      supabase.from("sighting_reporters").select("sighting_id"),
      supabase.from("sighting_votes").select("sighting_id, vote"),
      readProfile(supabase),
    ]);
    inFlight.current.delete(queue);
    if (account.current !== userId) return null;
    if (featureOn("moderation") && profile.data) {
      const last = told.current;
      if (tell || last?.userId !== userId || Date.now() - last.at > TELL_AGAIN_MS) {
        told.current = { userId, at: Date.now() };
        void tellServer(profile.data.blocked_until);
      }
    }
    setActivity((activity) => {
      // What couldn't be read stays as it was.
      const before = rowsOf(userId, activity);
      const loaded: Activity = {
        userId,
        posts: posts.data ? new Set(posts.data.map((row) => row.sighting_id)) : before.posts,
        votes: votes.data ? new Map(votes.data.map((row) => [row.sighting_id, row.vote])) : before.votes,
        profile: profile.error ? before.profile : profile.data,
      };
      return queue.reduce((current, change) => ({ ...current, ...change(current) }), loaded);
    });
    return profile.data;
  }, [supabase, userId]);

  useEffect(() => {
    if (!userId) return;
    const load = () => void reload();
    load();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", load);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", load);
    };
  }, [userId, reload]);

  // Update right away after an action instead of waiting for a reload, or for
  // the first load.
  const update = useCallback(
    (change: Change) => {
      if (!userId || account.current !== userId) return;
      inFlight.current.forEach((queue) => queue.push(change));
      setActivity((activity) => {
        const current = rowsOf(userId, activity);
        return { ...current, ...change(current) };
      });
    },
    [userId],
  );

  const addPost = useCallback(
    (id: string) => update((current) => ({ posts: new Set(current.posts).add(id) })),
    [update],
  );

  const removePost = useCallback(
    (id: string) =>
      update((current) => {
        const posts = new Set(current.posts);
        posts.delete(id);
        return { posts };
      }),
    [update],
  );

  const setVote = useCallback(
    (id: string, vote: VoteType) =>
      update((current) => ({ votes: new Map(current.votes).set(id, vote) })),
    [update],
  );

  // Rows loaded for a different account (before logging in or out) don't count.
  const mine = activity && activity.userId === userId ? activity : null;

  return useMemo(
    () => ({
      posts: mine?.posts ?? EMPTY_POSTS,
      votes: mine?.votes ?? EMPTY_VOTES,
      profile: mine?.profile ?? null,
      reload,
      addPost,
      removePost,
      setVote,
    }),
    [mine, reload, addPost, removePost, setVote],
  );
}
