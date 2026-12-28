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
//     those of a Disputed or an expired one;
//   - "Translate with Google" keeps its rules in the database, as the schema
//     makes it and as its migration does: only the server may ask, one reader
//     at a time and within the day's limit, and a translation goes with a
//     change by hand and when its sighting leaves the map.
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
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$
  insert into cron.job values (a, b, c) on conflict (jobname) do update set schedule = b, command = c;
  select 1::bigint $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
create publication supabase_realtime;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

// One made-up description of 7 characters (8 bytes), from the first request to
// the cleanup, beside one that stays on the map. Prints an answer per line.
const TRANSLATE = `
set session_replication_role = replica;
insert into public.sightings (lat, lng, category, description, created_at, expires_at)
values (39.95, -75.16, 'patrol', 'uno dós', now(), now() + interval '1 hour') returning id \\gset
insert into public.sightings (lat, lng, category, description, created_at, expires_at)
values (39.95, -75.16, 'patrol', 'dos', now(), now() + interval '1 hour') returning id as other \\gset
set session_replication_role = origin;
select state from public.start_translation(:'id', 'es', 6);
select state, original, ticket from public.start_translation(:'id', 'es', 10) \\gset
select :'state', :'original';
select 'late' from public.finish_translation(:'id', 'es', timestamptz :'ticket' - interval '1 second', true, 'late');
select state from public.start_translation(:'id', 'es', 10);
select state from public.start_translation(:'id', 'id', 10);
select 'failed' from public.finish_translation(:'id', 'es', :'ticket', false, null);
select state from public.start_translation(:'id', 'es', 14);
update public.sighting_translations set asked_at = now() - interval '14 seconds';
select state from public.start_translation(:'id', 'es', 21);
update public.sighting_translations set asked_at = now() - interval '15 seconds';
select state, ticket from public.start_translation(:'id', 'es', 21) \\gset
select :'state';
select 'in time' from public.finish_translation(:'id', 'es', :'ticket', true, 'one two');
select state, translated from public.start_translation(:'id', 'es', 21);
select state from public.start_translation(:'other', 'es', 24);
update public.sightings set description = 'uno' where id = :'id';
select count(*) from public.sighting_translations;
select state, ticket from public.start_translation(:'id', 'es', 27) \\gset
select :'state' from public.finish_translation(:'id', 'es', :'ticket', true, 'one');
update public.sightings set expires_at = now() where id = :'id';
select state from public.start_translation(:'id', 'es', 100);
select count(*) from public.sighting_translations;
select command from cron.job where jobname = 'purge-translations' and schedule = '0 * * * *' \\gset
:command;
select count(*), (select characters_used from public.translation_usage) from public.sighting_translations;
delete from public.sightings where id = :'other';
select count(*) from public.sighting_translations;
select count(*) from pg_proc p, unnest(array['anon', 'authenticated']) r
where p.proname ~ 'translation' and has_function_privilege(r, p.oid, 'execute');
select count(*) from unnest(array['sighting_translations', 'translation_usage']) t, unnest(array['anon', 'authenticated', 'service_role']) r
where has_table_privilege(r, 'public.' || t, 'select, insert, update, delete');
select has_function_privilege('service_role', 'public.start_translation(uuid, text, integer)', 'execute'),
  has_function_privilege('service_role', 'public.finish_translation(uuid, text, timestamptz, boolean, text)', 'execute');
select bool_and(relrowsecurity) from pg_class where relname in ('sighting_translations', 'translation_usage');
`;
const TRANSLATED = [
  "limit", "ask|uno dós", "late", "wait", "limit", "failed", "ask", "wait", "ask", "in time", "saved|one two", "ask", "1", "ask", "gone", "2", "", "1|27", "0", "0", "0", "t|t", "t",
];
// How the database would write it all down again.
const PARTS = `
select pg_get_functiondef(oid), proacl from pg_proc where proname ~ 'translation' order by proname;
select pg_get_constraintdef(oid) from pg_constraint where conrelid::regclass::text ~ 'translation' order by conname;
select table_name, column_name, data_type, column_default, is_nullable from information_schema.columns where table_name ~ 'translation' order by 1, 2;
select pg_get_triggerdef(oid) from pg_trigger where tgname = 'after_description_change';
select relname, relrowsecurity, relacl from pg_class where relkind = 'r' and relname ~ 'translation' order by 1;
select pg_get_functiondef('public.purge_expired_links'::regproc);
select * from cron.job order by 1;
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

  const translates = (database) => () => {
    const said = sql(TRANSLATE, database).split("\n");
    return said.join() === TRANSLATED.join() || said.join(", ");
  };
  execFileSync(program("createdb"), ["-h", dir, "-U", "postgres", "-T", "icepik", "older"], options);
  check("Translations: who may ask, one at a time, the limit, and when they go", translates());
  check("The translation migration, on a project without it and run twice, makes the same", () => {
    sql(`drop table public.sighting_translations, public.translation_usage;
         drop function public.forget_translations, public.start_translation, public.finish_translation, public.purge_translations cascade;
         delete from cron.job where jobname = 'purge-translations';`, "older");
    for (let time = 0; time < 2; time++) sql(read("migrations/20261221_description_translation.sql"), "older");
    return sql(PARTS, "older") === sql(PARTS) || "not the same as icepik_schema.sql";
  });
  check("...and keeps the same rules", translates("older"));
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
