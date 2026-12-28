import "server-only";
import type { LangCode } from "@/lib/i18n/languages";

const GOOGLE = "https://translation.googleapis.com";
const TIMEOUT_MS = 8000;

export type Google = { address: string; key: string };

/**
 * Google's address and our key, or null if translation isn't set up here.
 * Only the live site uses Google's real address by itself. Anywhere else
 * GOOGLE_TRANSLATE_URL has to name one, so that a check, a preview or a
 * laptop that has a key can't send it a description by accident.
 */
export function googleSetup(): Google | null {
  const address = process.env.VERCEL_ENV === "production" ? GOOGLE : process.env.GOOGLE_TRANSLATE_URL?.trim();
  const key = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
  return address && key ? { address, key } : null;
}

// text null: the description was already in the reader's language.
export type GoogleAnswer =
  | { ok: true; text: string | null }
  | { ok: false; code: "translationFailed" | "translationTimeout" };

type TranslationResponse = {
  data?: { translations?: { translatedText?: unknown; detectedSourceLanguage?: unknown }[] };
};

/**
 * Waits for a request until its signal says stop. fetch() has the signal too,
 * but while it reads an answer that stopped halfway, Node's can miss it and
 * wait for minutes.
 */
export function orTooLate<T>(request: PromiseLike<T>, signal: AbortSignal): Promise<T> {
  const tooLate = new Promise<never>((_, reject) => signal.addEventListener("abort", reject));
  return Promise.race([request, tooLate]);
}

/**
 * Asks Google for one description in one language. Only call this after
 * start_translation() has counted its characters.
 */
export async function askGoogle(description: string, target: LangCode, google: Google): Promise<GoogleAnswer> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    return await orTooLate(exchange(description, target, google, signal), signal);
  } catch {
    console.error(signal.aborted ? "Translate: Google took too long" : "Translate: no usable answer from Google");
    return { ok: false, code: signal.aborted ? "translationTimeout" : "translationFailed" };
  }
}

async function exchange(q: string, target: LangCode, google: Google, signal: AbortSignal): Promise<GoogleAnswer> {
  const response = await fetch(new URL("/language/translate/v2", google.address), {
    method: "POST",
    // The key goes in a header, never in the address: addresses end up in
    // the host's logs and traces.
    headers: { "Content-Type": "application/json", "X-goog-api-key": google.key },
    body: JSON.stringify({ q, target, format: "text" }),
    // Next must not keep a copy: translations go when their sighting does.
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    // The number alone, so that a refused key or a used-up quota shows in
    // the logs. Never the request or the answer.
    console.error(`Translate: Google answered ${response.status}`);
    await response.body?.cancel();
    return { ok: false, code: "translationFailed" };
  }
  const answer = (await response.json()) as TranslationResponse;
  const result = answer?.data?.translations?.[0];
  if (
    typeof result?.detectedSourceLanguage !== "string" || !result.detectedSourceLanguage ||
    typeof result.translatedText !== "string" || !result.translatedText.trim() ||
    // Nor one the table can't keep: every reader would have it paid for again.
    result.translatedText.length > 4000 || result.translatedText.includes("\0")
  ) {
    throw new Error("no translation");
  }
  return { ok: true, text: result.detectedSourceLanguage === target ? null : result.translatedText };
}
