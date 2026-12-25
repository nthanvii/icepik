import type { User } from "@supabase/supabase-js";
import { usernameOf } from "./accounts";
import { featureOn } from "./features";

// Who can add photos to a report, as far as this device can tell. The
// database decides (reserve_sighting_photo); this only picks what the form
// shows: the button, or one line saying when photos can be added.
export type PhotoAccess =
  | { kind: "unknown" }
  | { kind: "allowed" }
  | { kind: "anonymous" }
  | { kind: "wait"; until: number }
  | { kind: "unavailable" };

const HOUR = 60 * 60 * 1000;

// available: whether this server can store photos (photosAvailable), null
// until known. The hour counts from when the account was saved, as in the
// database: the later of its creation and its email_confirmed_at.
// Photos switched off (lib/features.ts): "unknown", so the form shows nothing.
export function photoAccessFor(user: User | null | undefined, available: boolean | null, now: number): PhotoAccess {
  if (!featureOn("photos") || available === null || !user) return { kind: "unknown" };
  if (!available) return { kind: "unavailable" };
  if (usernameOf(user) === null) return { kind: "anonymous" };
  const savedAt = Math.max(
    Date.parse(user.created_at),
    user.email_confirmed_at ? Date.parse(user.email_confirmed_at) : 0,
  );
  if (!Number.isFinite(savedAt)) return { kind: "unknown" };
  return now >= savedAt + HOUR ? { kind: "allowed" } : { kind: "wait", until: savedAt + HOUR };
}
