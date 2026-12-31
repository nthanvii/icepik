import type { PostgrestError } from "@supabase/supabase-js";
import { databaseErrorCode, type ErrorCode } from "@/lib/errors";

// What every server action gives back: errors as codes, which the app says in
// the reader's language. (A "use server" file can export only its actions, so
// what they share is here.)
// until: only with "blocked", the date on which the block ends (lib/block-marker.ts).
export type ActionResult<T> = { ok: true; data: T } | { ok: false; code: ErrorCode; until?: string };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function failure(error: PostgrestError): ActionResult<never> {
  // P0001 = a message from ICEPik's own database checks: its code.
  if (error.code === "P0001") return { ok: false, code: databaseErrorCode(error) };
  // 42501 = no session: the function's permission check or row-level
  // security refused it, usually because the session cookie expired.
  if (error.code === "42501") return { ok: false, code: "sessionExpired" };
  return { ok: false, code: "generic" };
}
