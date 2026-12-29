// Deletes the stored photos that no pin on the map points to any more: the
// pin expired, was Disputed or was deleted, or an upload never finished. Runs
// as a Supabase Edge Function (Deno), called by the hourly cleanup
// (purge_expired_links and purge_disputed_photos -> request_photo_purge in
// database/icepik_schema.sql)
// with the secret header x-icepik-purge. The database already stopped anyone
// seeing these photos; this removes the files.
//
// Rules for this file:
// - Log only the fixed lines in log(). Never log a file name, id, error
//   object or error message.
// - Every response body is one of: ok, unauthorized, error.
// - JWT verification is off for this function (see docs/database-handoff.md);
//   the secret header is its only check. A caller with the secret can only
//   make it delete files the database already lists as unused.
// - No package is imported.

const NAME = "purge-photos";
const SECRET_HEADER = "x-icepik-purge";
const BUCKET = "sighting-photos";
const BATCH = 100; // files per delete request
const REQUEST_TIMEOUT_MS = 10_000;

type Config = { url: string; key: string; secret: string };

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    if (req.method !== "POST") return reply(405, "error");
    const config = readConfig();
    if (!config) {
      log({ error: "not_configured" });
      return reply(500, "error");
    }
    if (!(await secretMatches(req.headers.get(SECRET_HEADER), config.secret))) {
      return reply(401, "unauthorized");
    }
    await req.body?.cancel().catch(() => {});

    const names = await photosToDelete(config);
    if (!names) {
      log({ error: "list_failed" });
      return reply(500, "error");
    }
    let deleted = 0;
    let failed = 0;
    for (let i = 0; i < names.length; i += BATCH) {
      const batch = names.slice(i, i + BATCH);
      if (await remove(config, batch)) deleted += batch.length;
      else failed += batch.length;
    }
    log({ deleted, failed });
    return reply(failed ? 500 : 200, failed ? "error" : "ok");
  } catch {
    log({ error: "unexpected" });
    return reply(500, "error");
  }
});

function reply(status: number, word: "ok" | "unauthorized" | "error"): Response {
  return new Response(word, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

function log(fields: { deleted?: number; failed?: number; error?: string }) {
  console.log(JSON.stringify({ event: NAME, ...fields }));
}

function readConfig(): Config | null {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS"); // JSON: { default: "sb_secret_…" }
    const secret = Deno.env.get("PURGE_PHOTOS_SECRET");
    if (!url || !secretKeys || !secret) return null;
    const keys = JSON.parse(secretKeys);
    const key =
      typeof keys === "object" && keys !== null
        ? (typeof keys.default === "string" ? keys.default : Object.values(keys).find((v) => typeof v === "string"))
        : undefined;
    if (typeof key !== "string" || !key) return null;
    return { url: new URL(url).origin, key, secret };
  } catch {
    return null;
  }
}

async function secretMatches(given: string | null, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(given ?? ""), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function digest(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

// The file names from photos_to_delete(), or null when the call failed.
async function photosToDelete(config: Config): Promise<string[] | null> {
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/photos_to_delete`, {
      method: "POST",
      headers: { apikey: config.key, authorization: `Bearer ${config.key}`, "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const data = await res.json();
    return Array.isArray(data) ? data.filter((name): name is string => typeof name === "string" && /^[0-9a-f-]{36}\.jpg$/.test(name)) : null;
  } catch {
    return null;
  }
}

// Storage's bulk delete: DELETE /storage/v1/object/<bucket> { prefixes }.
async function remove(config: Config, names: string[]): Promise<boolean> {
  try {
    const res = await fetch(`${config.url}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: { apikey: config.key, authorization: `Bearer ${config.key}`, "content-type": "application/json" },
      body: JSON.stringify({ prefixes: names }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    await res.body?.cancel().catch(() => {});
    return res.ok;
  } catch {
    return false;
  }
}
