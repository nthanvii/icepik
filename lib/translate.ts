import "server-only";

import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { json } from "node:stream/consumers";
import type { ActionResult } from "@/app/actions/sightings";
import type { LangCode } from "@/lib/i18n/languages";

const GOOGLE = "https://translation.googleapis.com";
const TIMEOUT_MS = 8000;

// Next's fetch traces include the full URL. Keep the API key out of those
// traces, never follow redirects, and time out the body as well as the headers.
function post(url: URL, body: string, signal: AbortSignal) {
  const request = url.protocol === "http:" ? httpRequest : httpsRequest;
  return new Promise<IncomingMessage>((resolve, reject) => {
    const headers = { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) };
    const req = request(url, { method: "POST", headers, signal }, resolve);
    req.on("error", reject);
    req.end(body);
  });
}

type TranslationResponse = {
  data?: { translations?: { translatedText?: unknown; detectedSourceLanguage?: unknown }[] };
};

// A null result means the source was already in the reader's language.
// Only call this after reserving the cost, even for language detection.
export async function translateDescription(
  description: string,
  target: LangCode,
  key: string,
): Promise<ActionResult<string | null>> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const base = process.env.VERCEL_ENV === "production" ? GOOGLE : process.env.GOOGLE_TRANSLATE_URL || GOOGLE;
    const url = new URL("/language/translate/v2", base);
    url.searchParams.set("key", key);
    const body = JSON.stringify({ q: description, target, format: "text" });
    const response = await post(url, body, timeout);
    if (response.statusCode !== 200) {
      response.destroy();
      return { ok: false, code: "translationFailed" };
    }
    const answer = (await json(response)) as TranslationResponse;
    const result = answer?.data?.translations?.[0];
    if (
      typeof result?.detectedSourceLanguage !== "string" || !result.detectedSourceLanguage ||
      typeof result.translatedText !== "string" || !result.translatedText.trim()
    ) {
      return { ok: false, code: "translationFailed" };
    }
    return { ok: true, data: result.detectedSourceLanguage === target ? null : result.translatedText };
  } catch {
    // Network errors can contain the URL (including the key). Never pass them on.
    return { ok: false, code: timeout.aborted ? "translationTimeout" : "translationFailed" };
  }
}
