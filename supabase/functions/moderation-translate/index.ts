// Translates the text of one report into English for the moderation site. Runs
// as a Supabase Edge Function (Deno), called by that site's own server with
//   POST { "site_key": "...", "session": "...", "text": "<handle>" }
// The database decides (mod_translate in database/icepik_schema.sql): the site
// key is right, the site isn't locked, the session is open, the handle belongs
// to it, and the limits aren't reached. Only then does this function get the
// text. Google gets the text and the language, nothing else. Afterwards the
// database is asked again (mod_translated), so that nothing is handed out once
// the site is locked or the session has ended.
//
// So the site needs neither Google's key nor a secret key of Supabase.
//
// Rules for this file:
// - Log only the fixed lines in log(). Never log a text, language, length, id,
//   handle, session, key, error object or error message.
// - Every answer, and every request that holds a translation, has the same
//   length: Supabase's logs keep how long they were.
// - JWT verification is off for this function (see docs/database-handoff.md);
//   the site key and the session are its check.
// - No package is imported.

const NAME = "moderation-translate";
const GOOGLE = "https://translation.googleapis.com/language/translate/v2";
const DATABASE_TIMEOUT_MS = 4_000;
const GOOGLE_TIMEOUT_MS = 8_000;
// How long to wait for a reader's request for the same translation, and how
// often to look.
const WAIT_MS = 8_000;
const LOOK_AGAIN_MS = 500;
const MAX_ASKED = 2_000; // characters in a request
const MAX_TRANSLATION = 4_000; // characters, as the database keeps
// In bytes: JSON writes a character with 6 at most.
const ANSWER_BYTES = 24_100;
const SAVING_BYTES = 26_500;
// Why there is no translation.
const CODES = ["closed", "session", "gone", "limit", "day", "failed"] as const;

type Code = (typeof CODES)[number];
type Config = { url: string; key: string; google: string };
type Asked = { site_key: string; session: string; text: string };
// text null: it is in English already.
type Answer = { ok: true; text: string | null } | { ok: false; code: Code };

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    if (req.method !== "POST") return reply({ ok: false, code: "failed" }, 405);
    const config = readConfig();
    if (!config) return failed("not_configured");
    const asked = readAsked(await req.text());
    if (!asked) return reply({ ok: false, code: "failed" }, 400);
    return await translate(config, asked);
  } catch {
    return failed("unexpected");
  }
});

async function translate(config: Config, asked: Asked): Promise<Response> {
  const about = { p_site_key: asked.site_key, p_session: asked.session, p_text: asked.text };
  const giveUpAt = Date.now() + WAIT_MS;
  for (let again = false; ; again = true) {
    const said = await database(config, "mod_translate", { ...about, p_again: again });
    if (!said) return failed("lookup_failed");
    if (said.ok !== true) return reply({ ok: false, code: known(said.code) });
    if (said.state === "saved") return reply({ ok: true, text: typeof said.translated === "string" ? said.translated : null });
    if (said.state === "ask" && typeof said.original === "string") {
      const answer = await askGoogle(config, said.original);
      const saving = { p_ticket: said.ticket ?? null, p_answered: answer.ok, p_translated: answer.ok ? answer.text : null };
      const after = await database(config, "mod_translated", { ...about, ...saving });
      // Without this word nothing is handed out.
      if (!after) return failed("second_look_failed");
      return reply(after.ok === true ? answer : { ok: false, code: known(after.code) });
    }
    if (said.state !== "wait") return failed("lookup_failed");
    if (Date.now() >= giveUpAt) return reply({ ok: false, code: "failed" });
    await new Promise((done) => setTimeout(done, LOOK_AGAIN_MS));
  }
}

const known = (code: unknown): Code => CODES.find((one) => one === code) ?? "failed";

// JSON may end in spaces.
function filled(value: unknown, length: number): string {
  const text = JSON.stringify(value);
  return text + " ".repeat(Math.max(0, length - new TextEncoder().encode(text).length));
}

function reply(answer: Answer, status = 200): Response {
  return new Response(filled(answer, ANSWER_BYTES), {
    status,
    // no-transform: compressed, it would have another length again.
    headers: { "cache-control": "no-store, no-transform", "content-type": "application/json", "x-content-type-options": "nosniff" },
  });
}

function log(error: string): void {
  console.log(JSON.stringify({ event: NAME, error }));
}

function failed(error: string): Response {
  log(error);
  return reply({ ok: false, code: "failed" }, 500);
}

function readConfig(): Config | null {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS"); // JSON: { default: "sb_secret_…" }
    const google = Deno.env.get("MODERATION_GOOGLE_TRANSLATE_KEY")?.trim();
    if (!url || !secretKeys || !google) return null;
    const keys = JSON.parse(secretKeys);
    const key =
      typeof keys === "object" && keys !== null
        ? (typeof keys.default === "string" ? keys.default : Object.values(keys).find((v) => typeof v === "string"))
        : undefined;
    if (typeof key !== "string" || !key) return null;
    return { url: new URL(url).origin, key, google };
  } catch {
    return null;
  }
}

function readAsked(body: string): Asked | null {
  try {
    if (body.length > MAX_ASKED) return null;
    const { site_key, session, text } = JSON.parse(body);
    if (![site_key, session, text].every((part) => typeof part === "string")) return null;
    return { site_key, session, text };
  } catch {
    return null;
  }
}

// One of our database's functions. Null when the call failed.
async function database(config: Config, name: string, given: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: config.key,
        authorization: `Bearer ${config.key}`,
        "content-type": "application/json",
        // Not compressed: see above, about the length.
        "accept-encoding": "identity",
      },
      body: filled(given, SAVING_BYTES),
      signal: AbortSignal.timeout(DATABASE_TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const data = await res.json();
    return typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

async function askGoogle(config: Config, original: string): Promise<Answer> {
  const signal = AbortSignal.timeout(GOOGLE_TIMEOUT_MS);
  try {
    const res = await fetch(GOOGLE, {
      method: "POST",
      // The key goes in a header, never in the address, and to no other address.
      headers: { "content-type": "application/json", "X-goog-api-key": config.google },
      body: JSON.stringify({ q: original, target: "en", format: "text" }),
      redirect: "manual",
      signal,
    });
    if (!res.ok) {
      // The number alone, so that a refused key or a used-up quota shows.
      log(`google_answered_${res.status}`);
      await res.body?.cancel().catch(() => {});
      return { ok: false, code: "failed" };
    }
    const result = (await res.json())?.data?.translations?.[0];
    const { translatedText: text, detectedSourceLanguage: from } = result ?? {};
    if (typeof from !== "string" || !from || typeof text !== "string" || !text.trim() || text.length > MAX_TRANSLATION || text.includes("\0")) {
      log("no_usable_answer_from_google");
      return { ok: false, code: "failed" };
    }
    return { ok: true, text: from === "en" ? null : text };
  } catch {
    log(signal.aborted ? "google_took_too_long" : "no_usable_answer_from_google");
    return { ok: false, code: "failed" };
  }
}
