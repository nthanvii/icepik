// Everything the moderation site needs, on this machine, for
// scripts/moderation-flows.mjs:
//
//   - a throwaway Postgres with database/icepik_schema.sql, reached through a
//     socket in a temporary folder, deleted afterwards (as sql-check.mjs does);
//   - a stand-in for Supabase's API that passes the site's calls on to it, runs
//     the real photo and translation functions (supabase/functions/moderation-photo
//     and moderation-translate) and keeps made-up photo files;
//   - a stand-in for Google's translation: whatever else would leave this
//     machine is refused;
//   - the site itself: the files of moderation/public and moderation/api/call.js,
//     with the headers of moderation/vercel.json;
//   - a passkey in software, for calls that don't go through a browser.
//
// Nothing here leaves the machine. Needs a Node that reads TypeScript as it is
// (22.18 or later) and Postgres 15 or newer.
import { execFileSync, spawn } from "node:child_process";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const PUBLIC_KEY = "sb_publishable_made_up";
const SECRET_KEY = "sb_secret_made_up";
export const GOOGLE_KEY = "made_up_google_key";
const root = new URL("../../", import.meta.url);

// What Supabase adds to Postgres, as far as the schema needs it.
const SUPABASE = `
create role anon; create role authenticated; create role service_role; create role supabase_auth_admin;
create schema auth; create schema extensions; create schema storage; create schema cron;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, phone text,
  created_at timestamptz default now(), email_confirmed_at timestamptz, is_anonymous boolean default false);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid, created_at timestamptz default now());
create table auth.mfa_amr_claims (id uuid primary key default gen_random_uuid(), session_id uuid,
  authentication_method text, created_at timestamptz default now(), updated_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('icepik.who', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
grant usage on schema auth to anon, authenticated, service_role;
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.unschedule(a text) returns boolean language sql as 'delete from cron.job where jobname = a returning true';
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$
  insert into cron.job values (a, b, c) on conflict (jobname) do update set schedule = b, command = c;
  select 1::bigint $$;
create table cron.job_run_details (jobid bigint, runid bigserial, command text, status text, start_time timestamptz, end_time timestamptz);
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
create publication supabase_realtime;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`;
// Supabase's Vault and pg_net.
const VAULT = `
create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, description text, secret text);
create view vault.decrypted_secrets as select id, name, description, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid language sql as
  'insert into vault.secrets (secret, name, description) values (new_secret, new_name, new_description) returning id';
create schema net;
create table net.sent (id bigserial primary key, url text, body jsonb);
create table net._http_response (id bigint, status_code integer, content text, timed_out boolean, error_msg text, created timestamptz default now());
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000) returns bigint language sql as
  'insert into net.sent (url, body) values (url, body) returning id';
`;

export const literal = (value) =>
  value === null || value === undefined
    ? "null"
    : typeof value === "boolean" || typeof value === "number"
      ? String(value)
      : `'${(typeof value === "object" ? JSON.stringify(value) : String(value)).replaceAll("'", "''")}'`;

export function startDatabase(givenBin) {
  const debian = "/usr/lib/postgresql";
  const newest = existsSync(debian) ? readdirSync(debian).sort((a, b) => b - a)[0] : null;
  const bin = givenBin ?? (newest ? join(debian, newest, "bin") : null);
  const program = (name) => (bin ? join(bin, name) : name);
  // Postgres refuses to run as root, so root hands it to the "postgres" user.
  const asRoot = process.getuid?.() === 0;
  const idOf = (flag) => Number(execFileSync("id", [flag, "postgres"], { encoding: "utf8" }));
  const run = asRoot ? { uid: idOf("-u"), gid: idOf("-g") } : {};
  const dir = mkdtempSync(join(tmpdir(), "icepik-moderation-"));
  if (asRoot) chownSync(dir, run.uid, run.gid);
  const options = { ...run, cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH, LC_ALL: "C" } };
  const data = join(dir, "data");
  const psqlArgs = (database) => ["-h", dir, "-U", "postgres", "-d", database, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "--single-transaction", "-f", "-"];

  execFileSync(program("initdb"), ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8"], { ...options, stdio: "ignore" });
  execFileSync(program("pg_ctl"), ["-D", data, "-w", "-l", join(dir, "log"), "-o", `-c listen_addresses= -c unix_socket_directories=${dir}`, "start"], { ...options, stdio: "ignore" });
  const stop = () => {
    execFileSync(program("pg_ctl"), ["-D", data, "-m", "immediate", "-w", "stop"], { ...options, stdio: "ignore" });
    rmSync(dir, { recursive: true, force: true });
  };

  // One statement or file, all or nothing, as the database's owner.
  const db = (text, database = "icepik") =>
    execFileSync(program("psql"), psqlArgs(database), { ...options, input: text, stdio: ["pipe", "pipe", "pipe"] }).trim();
  // The same without holding up this process, which also serves the site.
  const later = (text) =>
    new Promise((resolve, reject) => {
      const psql = spawn(program("psql"), psqlArgs("icepik"), { ...options, stdio: ["pipe", "pipe", "pipe"] });
      let out = "";
      let err = "";
      psql.stdout.on("data", (part) => (out += part));
      psql.stderr.on("data", (part) => (err += part));
      psql.on("close", (code) => (code ? reject(new Error(err.split("\n").find((line) => line.includes("ERROR")) ?? "psql failed")) : resolve(out.trim())));
      psql.stdin.end(text);
    });

  try {
    execFileSync(program("createdb"), ["-h", dir, "-U", "postgres", "icepik"], options);
    db(SUPABASE);
    const schema = readFileSync(new URL("database/icepik_schema.sql", root), "utf8");
    db(schema.replace(/create extension pg_cron with schema pg_catalog;/g, "null;").replace(/create extension if not exists pg_net;/g, ""));
    db(VAULT);
  } catch (error) {
    stop();
    throw error;
  }
  const rows = (text) => JSON.parse(db(`select coalesce(json_agg(t), '[]') from (${text}) t`));
  return { db, later, rows, stop };
}

const listen = (handler) =>
  new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      const parts = [];
      for await (const part of req) parts.push(part);
      try {
        await handler(req, res, Buffer.concat(parts));
      } catch {
        res.writeHead(500).end();
      }
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });

// In place of Google. asked: every request that would have reached it. answer:
// what it says, which a check can change; it can also take its time.
export const inEnglish = (text) => `In English: ${text}`;
function startGoogle() {
  const usual = ({ q }) => Response.json({ data: { translations: [{ translatedText: inEnglish(q), detectedSourceLanguage: "es" }] } });
  const google = { asked: [], usual, answer: usual };
  const machine = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const { hostname } = new URL(url instanceof Request ? url.url : url);
    if (["127.0.0.1", "localhost"].includes(hostname)) return machine(url, init);
    if (hostname !== "translation.googleapis.com") throw new TypeError("refused");
    const body = JSON.parse(init.body);
    google.asked.push({ url: String(url), method: init.method, headers: init.headers, body });
    return google.answer(body);
  };
  return google;
}

// The stand-in for Supabase's API. calls: every request that reached it.
export async function startSupabase(database) {
  const calls = [];
  const files = new Map();
  const functions = {};
  const google = startGoogle();

  const { server, port } = await listen(async (req, res, body) => {
    const reply = (status, type, content) => res.writeHead(status, { "content-type": type }).end(content);
    const key = req.headers.apikey;
    const rpc = req.url.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (rpc && req.method === "POST") {
      const given = JSON.parse(body);
      calls.push({ name: rpc[1], given, key });
      const role = key === SECRET_KEY ? "service_role" : key === PUBLIC_KEY ? "anon" : null;
      if (!role) return reply(401, "application/json", "{}");
      const members = Object.entries(given).map(([name, value]) => `${name.replace(/[^a-z_]/g, "")} => ${literal(value)}`);
      try {
        // 3 seconds: Supabase's own limit for a visitor.
        const said = await database.later(`set local statement_timeout = '3s'; set local role ${role}; select public.${rpc[1]}(${members.join(", ")});`);
        return reply(200, "application/json", said || "null");
      } catch {
        return reply(400, "application/json", "{}");
      }
    }
    const called = req.url.match(/^\/functions\/v1\/(moderation-[a-z]+)$/)?.[1];
    if (functions[called]) {
      calls.push({ name: called, given: JSON.parse(body), key });
      const answer = await functions[called](new Request(`http://supabase.invalid${req.url}`, { method: req.method, headers: { "content-type": "application/json" }, body }));
      return reply(answer.status, answer.headers.get("content-type"), Buffer.from(await answer.arrayBuffer()));
    }
    const file = req.url.match(/^\/storage\/v1\/object\/sighting-photos\/([0-9a-f-]+\.jpg)$/);
    if (file && key === SECRET_KEY && files.has(file[1])) return reply(200, "image/jpeg", files.get(file[1]));
    return reply(400, "application/json", "{}");
  });

  const url = `http://127.0.0.1:${port}`;
  const env = { SUPABASE_URL: url, SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET_KEY }), MODERATION_GOOGLE_TRANSLATE_KEY: GOOGLE_KEY };
  for (const name of ["moderation-photo", "moderation-translate"]) {
    globalThis.Deno = { env: { get: (what) => env[what] }, serve: (handler) => (functions[name] = handler) };
    await import(`../../supabase/functions/${name}/index.ts`);
  }
  return { url, calls, files, google, stop: () => server.close() };
}

// The site, with the headers that moderation/vercel.json gives every answer.
// Each one has a server function of its own, with its own memory.
let instances = 0;
export async function startSite() {
  const config = JSON.parse(readFileSync(new URL("moderation/vercel.json", root), "utf8"));
  const { default: handler } = await import(`../../moderation/api/call.js?instance=${++instances}`);
  const types = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", png: "image/png" };
  let current = handler;
  // Everything the server function said, for the search of what mustn't be there.
  const answers = [];

  const { server, port } = await listen(async (req, res, body) => {
    const path = new URL(req.url, "http://site").pathname;
    const headers = {};
    for (const rule of config.headers) {
      if (new RegExp(`^${rule.source}$`).test(path)) for (const { key, value } of rule.headers) headers[key.toLowerCase()] = value;
    }
    if (path === "/api/call") {
      const given = Object.fromEntries(Object.entries(req.headers).map(([name, value]) => [name, String(value)]));
      const answer = await current.fetch(new Request(`http://${req.headers.host}${path}`, { method: req.method, headers: given, body: ["GET", "HEAD"].includes(req.method) ? undefined : body }));
      const said = Buffer.from(await answer.arrayBuffer());
      answers.push({ asked: body.toString(), type: answer.headers.get("content-type"), said });
      return res.writeHead(answer.status, { ...Object.fromEntries(answer.headers), ...headers }).end(said);
    }
    const name = path === "/" ? "index.html" : path.slice(1);
    const file = new URL(`moderation/public/${name}`, root);
    if (!/^([a-z-]+\.(html|js|css)|google-translate\/[a-z-]+(@[23]x)?\.png)$/.test(name) || !existsSync(file)) return res.writeHead(404, headers).end();
    return res.writeHead(200, { ...headers, "content-type": types[name.split(".")[1]] }).end(readFileSync(file));
  });
  return {
    address: `http://localhost:${port}`,
    port,
    answers,
    // A new server function, as after a restart: its memory is empty.
    restart: async () => (current = (await import(`../../moderation/api/call.js?instance=${++instances}`)).default),
    stop: () => server.close(),
  };
}

// A passkey in software, as a phone makes and uses it.
export function softwarePasskey(address) {
  const hash = (what) => createHash("sha256").update(what).digest();
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { x, y } = publicKey.export({ format: "jwk" });
  const answer = (type, challenge, flags, extra) => {
    const client = Buffer.from(JSON.stringify({ type, challenge, origin: address, crossOrigin: false }));
    const device = Buffer.concat([hash(new URL(address).hostname), Buffer.from([flags, 0, 0, 0, 0]), extra]);
    return { client, device };
  };
  return {
    make(challenge) {
      const point = [Buffer.from(x, "base64url"), Buffer.from(y, "base64url")];
      const id = randomBytes(20);
      const key = Buffer.concat([Buffer.from("a5010203262001215820", "hex"), point[0], Buffer.from("225820", "hex"), point[1]]);
      const { client, device } = answer("webauthn.create", challenge, 0x45, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, key]));
      return { client: client.toString("base64url"), device: device.toString("base64url"), signature: null };
    },
    touch(challenge) {
      const { client, device } = answer("webauthn.get", challenge, 0x05, Buffer.alloc(0));
      const signature = sign("sha256", Buffer.concat([device, hash(client)]), privateKey);
      return { client: client.toString("base64url"), device: device.toString("base64url"), signature: signature.toString("base64url") };
    },
  };
}
