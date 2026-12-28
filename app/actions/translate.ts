"use server";

import { featureOn } from "@/lib/features";
import { isLangCode } from "@/lib/i18n/languages";
import { createAdminClient, createDemoAdminClient } from "@/lib/supabase/admin";
import { pickDemo } from "@/lib/supabase/config";
import { translateDescription } from "@/lib/translate";
import type { ActionResult } from "./sightings";

const DAILY_LIMIT = 15_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function translateSighting(
  sightingId: string,
  target: string,
  demo: boolean,
): Promise<ActionResult<string | null>> {
  if (!featureOn("descriptionTranslation")) return { ok: false, code: "translationOff" };
  if (!isLangCode(target)) return { ok: false, code: "translationLanguage" };
  if (typeof sightingId !== "string" || !UUID.test(sightingId) || typeof demo !== "boolean") {
    return { ok: false, code: "translationGone" };
  }
  const useDemo = pickDemo(demo);
  if (useDemo === null) return { ok: false, code: "noDemo" };
  const key = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
  if (!key) return { ok: false, code: "translationNotConfigured" };

  try {
    const primary = createAdminClient();
    const project = useDemo ? createDemoAdminClient() : primary;
    if (!primary || !project) return { ok: false, code: "translationNotConfigured" };

    // POST keeps the id out of request URLs. The lookup returns only the
    // description of a sighting still on the map, without a reader session.
    const { data: description, error } = await project.rpc("translation_description", {
      p_sighting_id: sightingId,
    });
    if (error) return { ok: false, code: "translationFailed" };
    if (!description?.trim()) return { ok: false, code: "translationGone" };

    // Both maps share one bill. Count Unicode code points, including spaces.
    // Even a timed-out request may have been billed, so never refund a call.
    const reservation = await primary.rpc("reserve_translation_characters", {
      p_characters: Array.from(description).length,
      p_limit: DAILY_LIMIT,
    });
    if (reservation.error || typeof reservation.data !== "boolean") {
      return { ok: false, code: "translationFailed" };
    }
    if (!reservation.data) return { ok: false, code: "translationLimit" };
    return await translateDescription(description, target, key);
  } catch {
    return { ok: false, code: "translationFailed" };
  }
}
