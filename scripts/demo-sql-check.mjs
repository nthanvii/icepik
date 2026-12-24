// Runs the database's SQL files on a throwaway Postgres on this machine, the
// way the demo project is set up (the steps at the top of
// database/icepik_demo_changes.sql), and checks what comes out:
//
//   - without its "this is the demo project" line, the demo's file stops
//     before changing anything;
//   - after icepik_schema.sql it runs, runs again, and runs again after the
//     photo migration, as the steps say;
//   - one confirmation makes a sighting Verified, one dispute Disputed;
//   - anyone can still read the photos of a sighting on the map, and nobody
//     those of a Disputed or an expired one.
//
//   node scripts/demo-sql-check.mjs
//   Options: --bin /usr/lib/postgresql/16/bin   (where initdb and psql are)
//
// Needs Postgres 15 or newer installed on this machine. It makes a new, empty
// server in a temporary folder, reached through a socket there and never
// over a network, and deletes it afterwards. What Supabase adds to Postgres
// (its roles, auth.users, storage, pg_cron and pg_net) is stood in for by the
// few lines in SUPABASE below, so this proves the files' own statements, not
// Supabase's.
import { execFileSync } from "node:child_process";
import { chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cli, fail, summary } from "./lib/cli.mjs";

const args = cli({
  name: "scripts/demo-sql-check.mjs",
  about: "runs the schema and the demo's SQL file on a throwaway local Postgres.",
  flags: { bin: "dir:Postgres's programs (default: the newest in /usr/lib/postgresql, or the PATH)" },
  example: "node scripts/demo-sql-check.mjs",
});

const DEBIAN = "/usr/lib/postgresql";
const newest = existsSync(DEBIAN) ? readdirSync(DEBIAN).sort((a, b) => b - a)[0] : null;
const bin = args.bin ?? (newest ? join(DEBIAN, newest, "bin") : null);
const program = (name) => (bin ? join(bin, name) : name);

const SUPABASE = `
create role anon; create role authenticated; create role service_role; create role supabase_auth_admin;
create schema auth; create schema extensions; create schema storage; create schema cron;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, phone text,
  created_at timestamptz default now(), email_confirmed_at timestamptz, is_anonymous boolean default false);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid, created_at timestamptz default now());
create table auth.mfa_amr_claims (id uuid primary key default gen_random_uuid(), session_id uuid,
  authentication_method text, created_at timestamptz default now(), updated_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
create publication supabase_realtime;
alter default privileges in schema public grant select on tables to anon, authenticated;
`;
// The two extensions only Supabase has.
const withoutExtensions = (sql) =>
  sql.replace(/create extension pg_cron with schema pg_catalog;/g, "null;").replace(/create extension if not exists pg_net;/g, "");
const read = (file) => withoutExtensions(readFileSync(new URL(`../database/${file}`, import.meta.url), "utf8"));

// Postgres refuses to run as root, so root hands it to the "postgres" user.
const root = process.getuid?.() === 0;
const id = (flag) => Number(execFileSync("id", [flag, "postgres"], { encoding: "utf8" }));
const as = root ? { uid: id("-u"), gid: id("-g") } : {};
const dir = mkdtempSync(join(tmpdir(), "icepik-sql-"));
if (root) chownSync(dir, as.uid, as.gid);
const options = { ...as, cwd: dir, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], env: { PATH: process.env.PATH, LC_ALL: "C" } };
const data = join(dir, "data");

// One file or statement, all or nothing, as Supabase's SQL Editor sends it.
// Returns what it answered, or throws Postgres's own message.
function sql(text, database = "icepik") {
  try {
    return execFileSync(program("psql"), ["-h", dir, "-U", "postgres", "-d", database, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "--single-transaction", "-f", "-"], { ...options, input: text }).trim();
  } catch (error) {
    throw new Error(String(error.stderr ?? error).split("\n").find((line) => line.includes("ERROR")) ?? "psql failed", { cause: error });
  }
}

let passed = 0;
const failures = [];
function check(name, act) {
  let detail = "";
  let ok = false;
  try {
    const said = act();
    ok = said === true;
    if (!ok) detail = String(said);
  } catch (error) {
    detail = error.message;
  }
  if (ok) passed++;
  else failures.push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      ${detail}`}`);
}
const runs = (text) => () => {
  sql(text);
  return true;
};

try {
  try {
    execFileSync(program("initdb"), ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8"], options);
    execFileSync(program("pg_ctl"), ["-D", data, "-w", "-l", join(dir, "log"), "-o", `-c listen_addresses= -c unix_socket_directories=${dir}`, "start"], { ...options, stdio: "ignore" });
  } catch {
    rmSync(dir, { recursive: true, force: true });
    fail("no-postgres", "A local Postgres could not be started", "Install Postgres 15 or newer, or give its folder with --bin");
  }
  sql("select 1", "postgres");
  execFileSync(program("createdb"), ["-h", dir, "-U", "postgres", "icepik"], options);
  sql(SUPABASE);

  const demo = read("icepik_demo_changes.sql");
  const line = "-- select set_config('icepik.this_is_the_demo_project', 'yes', false);";
  const confirmed = demo.replace(line, line.slice(3));
  const rule = () => sql("select pg_get_expr(adbin, adrelid) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum where attname = 'verification_status'");

  check("icepik_schema.sql runs on an empty project", runs(read("icepik_schema.sql")));
  const real = rule();
  check("The demo's file stops when nobody said it is the demo project", () => {
    try {
      sql(demo);
    } catch (error) {
      return error.message.includes("Stopped before changing anything") && rule() === real ? true : error.message;
    }
    return "it ran";
  });
  check("The demo's file runs after the schema", runs(confirmed));
  check("...and again", runs(confirmed));
  check("...and again after the photo migration", () => {
    sql(read("migrations/20261217_sighting_photos.sql"));
    sql(confirmed);
    return true;
  });

  check("One confirmation makes a sighting Verified, one dispute Disputed", () => {
    const counts = sql("select verification_status || ' ' || count(*) from public.sightings group by verification_status order by 1").replace(/\n/g, ", ");
    return counts === "disputed 1, unverified 2, verified 1" || counts;
  });
  check("Anyone can read the photos of a sighting on the map, but not of a Disputed or an expired one", () => {
    sql(`insert into public.sighting_photos (sighting_id, position, width, height, ready)
         select id, 1, 100, 100, true from public.sightings;
         update public.sightings set expires_at = now() - interval '1 minute' where verification_status = 'verified';`);
    const seen = ["anon", "authenticated"].map((role) =>
      sql(`set local role ${role}; select string_agg(s.verification_status, ' ' order by s.verification_status) from public.sighting_photos p join public.sightings s on s.id = p.sighting_id;`),
    );
    return seen.every((s) => s === "unverified unverified") || seen.join(" | ");
  });
} finally {
  try {
    execFileSync(program("pg_ctl"), ["-D", data, "-m", "immediate", "-w", "stop"], { ...options, stdio: "ignore" });
  } catch {}
  rmSync(dir, { recursive: true, force: true });
}
summary(["checks", "passed", "failed"], [passed + failures.length, passed, failures.length], failures);
process.exit(failures.length ? 1 : 0);
