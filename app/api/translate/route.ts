import { NextResponse } from "next/server";
import { setTimeout as sleep } from "node:timers/promises";
import type { ActionResult } from "@/app/actions/sightings";
import { featureOn } from "@/lib/features";
import { enabledLanguages, isLangCode, type LangCode } from "@/lib/i18n/languages";
import { fromThisSite } from "@/lib/same-origin";
import { createAdminClient } from "@/lib/supabase/admin";
import { askGoogle, googleSetup, orTooLate } from "@/lib/translate";

// For everybody together. At most 465,000 a month, under the 500,000 that
// Google translates for free.
const DAILY_LIMIT = 15_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// How long to wait for another reader's request for the same translation,
// and how often to look.
const WAIT_MS = 9000;
const LOOK_AGAIN_MS = 500;
// The database normally answers within a fraction of a second.
const DATABASE_MS = 5000;
// In seconds: longer than waiting, asking the database, asking Google and
// saving together, so that the host never stops a translation halfway,
// counted but not kept.
export const maxDuration = 30;

type Result = ActionResult<string | null>;

// Translates one sighting's description when a reader presses "Translate
// with Google". The answer's data is null if it was already in the reader's
// language. A route and not a server action: a browser sends its server
// actions one at a time, so a vote would wait for a slow translation.
//
// The sighting's id and the reader's language arrive in the request body,
// not the URL, so neither lands in request logs. Never log the request. The
// language is kept only with the translation, never with a person. Who asks
// isn't known here either: the page leaves the reader's session out.
export async function POST(request: Request) {
  // Only the app's own pages: every translation counts against our limit.
  if (!fromThisSite(request)) return new NextResponse(null, { status: 403 });
  if (!featureOn("descriptionTranslation")) return answer({ ok: false, code: "translationOff" });

  const body: unknown = await request.json().catch(() => null);
  const { id, language } = (body ?? {}) as { id?: unknown; language?: unknown };
  if (!isLangCode(language) || !enabledLanguages().includes(language)) {
    return answer({ ok: false, code: "translationLanguage" });
  }
  if (typeof id !== "string" || !UUID.test(id)) return answer({ ok: false, code: "translationGone" });
  return answer(await translate(id, language));
}

const answer = (result: Result) => NextResponse.json(result);

async function translate(id: string, language: LangCode): Promise<Result> {
  const google = googleSetup();
  const database = createAdminClient();
  if (!google || !database) return { ok: false, code: "translationNotConfigured" };

  const sighting = { p_sighting_id: id, p_language: language };
  const giveUpAt = Date.now() + WAIT_MS;
  for (;;) {
    const { data, error, status } = await inTime((signal) =>
      database.rpc("start_translation", { ...sighting, p_limit: DAILY_LIMIT }).abortSignal(signal).single());
    if (error) {
      // The code alone (PGRST202: the migration hasn't been run), or the
      // number if it has none.
      console.error(`Translate: the database answered ${error.code || status || "nothing"}`);
      return { ok: false, code: "translationFailed" };
    }
    if (data.state === "saved") return { ok: true, data: data.translated };
    if (data.state === "limit") return { ok: false, code: "translationLimit" };
    if (data.state === "ask" && data.original && data.ticket) {
      const result = await askGoogle(data.original, language, google);
      const saving = { p_ticket: data.ticket, p_answered: result.ok, p_translated: result.ok ? result.text : null };
      const kept = await inTime((signal) =>
        database.rpc("finish_translation", { ...sighting, ...saving }).abortSignal(signal));
      // This reader still gets the translation.
      if (kept.error) {
        console.error(`Translate: not kept, the database answered ${kept.error.code || kept.status || "nothing"}`);
      }
      return result.ok ? { ok: true, data: result.text } : { ok: false, code: result.code };
    }
    if (data.state !== "wait") return { ok: false, code: "translationGone" };
    if (Date.now() >= giveUpAt) return { ok: false, code: "translationTimeout" };
    await sleep(LOOK_AGAIN_MS);
  }
}

// A database that doesn't answer in time counts as an error without a code.
function inTime<T>(ask: (signal: AbortSignal) => PromiseLike<T>) {
  const signal = AbortSignal.timeout(DATABASE_MS);
  return orTooLate(ask(signal), signal).catch(() => ({ data: null, error: { code: "" }, status: 0 }));
}
