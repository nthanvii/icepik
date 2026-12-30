// Hands one photo of a report to the moderation site. Runs as a Supabase Edge
// Function (Deno), called by that site's own server with
//   POST { "site_key": "...", "session": "...", "photo": "<handle>" }
// The database decides (mod_photo in database/icepik_schema.sql): the site key
// is right, the site isn't locked, the session is open, and the handle belongs
// to it and to a photo that would be on the map. Only then is the file read.
// So the photo bucket stays closed, and the site needs no secret key.
//
// Rules for this file:
// - Log only the fixed lines in log(). Never log a file name, id, handle,
//   session, key, error object or error message.
// - Every response body is a photo or one of: closed, session, gone, error.
// - JWT verification is off for this function (see docs/database-handoff.md);
//   the site key and the session are its check.
// - No package is imported.

const NAME = "moderation-photo";
const BUCKET = "sighting-photos";
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ASKED = 2_000; // characters in a request
const MAX_PHOTO = 1_048_576; // bytes, as the bucket allows
const WORDS = { closed: 403, session: 401, gone: 404, error: 500 } as const;

type Word = keyof typeof WORDS;
type Config = { url: string; key: string };
type Asked = { site_key: string; session: string; photo: string };

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    if (req.method !== "POST") return reply("error", 405);
    const config = readConfig();
    if (!config) return failed("not_configured");
    const asked = readAsked(await req.text());
    if (!asked) return reply("error", 400);

    const answer = await whichFile(config, asked);
    if (!answer) return failed("lookup_failed");
    if ("code" in answer) return reply(answer.code);
    const photo = await file(config, answer.name);
    if (photo === "gone") return reply("gone");
    if (!photo) return failed("file_failed");
    return new Response(photo, { headers: { ...HEADERS, "content-type": "image/jpeg" } });
  } catch {
    return failed("unexpected");
  }
});

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

function reply(word: Word, status: number = WORDS[word]): Response {
  return new Response(word, { status, headers: { ...HEADERS, "content-type": "text/plain; charset=utf-8" } });
}

function failed(error: string): Response {
  console.log(JSON.stringify({ event: NAME, error }));
  return reply("error");
}

function readConfig(): Config | null {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS"); // JSON: { default: "sb_secret_…" }
    if (!url || !secretKeys) return null;
    const keys = JSON.parse(secretKeys);
    const key =
      typeof keys === "object" && keys !== null
        ? (typeof keys.default === "string" ? keys.default : Object.values(keys).find((v) => typeof v === "string"))
        : undefined;
    if (typeof key !== "string" || !key) return null;
    return { url: new URL(url).origin, key };
  } catch {
    return null;
  }
}

function readAsked(text: string): Asked | null {
  try {
    if (text.length > MAX_ASKED) return null;
    const { site_key, session, photo } = JSON.parse(text);
    if (![site_key, session, photo].every((part) => typeof part === "string")) return null;
    return { site_key, session, photo };
  } catch {
    return null;
  }
}

// What the database says: the file's name, or why not. Null when the call failed.
async function whichFile(config: Config, asked: Asked): Promise<{ name: string } | { code: Word } | null> {
  const res = await fetch(`${config.url}/rest/v1/rpc/mod_photo`, {
    method: "POST",
    headers: { apikey: config.key, authorization: `Bearer ${config.key}`, "content-type": "application/json" },
    body: JSON.stringify({ p_site_key: asked.site_key, p_session: asked.session, p_photo: asked.photo }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  const data = await res.json();
  if (data?.ok === true && /^[0-9a-f-]{36}\.jpg$/.test(data.name)) return { name: data.name };
  return data?.code === "closed" || data?.code === "session" || data?.code === "gone" ? { code: data.code } : null;
}

// The file from the private bucket.
async function file(config: Config, name: string): Promise<ArrayBuffer | "gone" | null> {
  const res = await fetch(`${config.url}/storage/v1/object/${BUCKET}/${name}`, {
    headers: { apikey: config.key, authorization: `Bearer ${config.key}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    // Storage says 400 for a file that isn't there.
    return res.status === 404 || res.status === 400 ? "gone" : null;
  }
  const bytes = await res.arrayBuffer();
  return bytes.byteLength > 0 && bytes.byteLength <= MAX_PHOTO ? bytes : null;
}
