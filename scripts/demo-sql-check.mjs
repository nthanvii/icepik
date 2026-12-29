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
//     change by hand and when its sighting leaves the map;
//   - the rights the app needs are written down, for a project that doesn't
//     give them by itself, and visitors can't ask for the private tables;
//   - a house number goes, the number of a numbered street stays;
//   - two votes at the same moment both count, and a vote or a photo that
//     changes nothing about a sighting doesn't write it;
//   - the photos of a Disputed sighting go at the next clean-up;
//   - items 9.6 and 9.12 of AUDIT.md;
//   - migrations/20261229_database_fixes.sql makes the same as the schema on an
//     older project of either kind, twice, and stops where something is missing.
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
import { execFileSync, spawn } from "node:child_process";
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
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('icepik.who', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$
  select jsonb_build_object('session_id', s.id, 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now()))))
  from auth.sessions s where s.user_id = auth.uid() $$;
grant usage on schema auth to anon, authenticated, service_role;
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$
  insert into cron.job values (a, b, c) on conflict (jobname) do update set schedule = b, command = c;
  select 1::bigint $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
create publication supabase_realtime;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;
// What Supabase gives every new table by itself. Newer projects may come
// without it.
const TABLES_OPEN = `alter default privileges in schema public grant all on tables to anon, authenticated, service_role;`;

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
// ...and all of ICEPik's own: functions, columns, rules, rights and jobs.
const EVERYTHING = `
select pg_get_functiondef(p.oid), (select string_agg(a::text, ' ' order by a::text) from unnest(p.proacl) a) from pg_proc p
  where p.pronamespace = 'public'::regnamespace order by p.oid::regprocedure::text;
select c.relname, c.relrowsecurity, (select string_agg(a::text, ' ' order by a::text) from unnest(c.relacl) a) from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1;
select table_name, column_name, data_type, column_default, is_nullable, generation_expression from information_schema.columns where table_schema = 'public' order by 1, 2;
select conrelid::regclass, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2;
select pg_get_triggerdef(oid) from pg_trigger where not tgisinternal order by 1;
select tablename, policyname, roles, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2;
select * from cron.job order by 1;
`;
// The two extensions only Supabase has.
const withoutExtensions = (sql) =>
  sql.replace(/create extension pg_cron with schema pg_catalog;/g, "null;").replace(/create extension if not exists pg_net;/g, "");
const read = (file) => withoutExtensions(readFileSync(new URL(`../database/${file}`, import.meta.url), "utf8"));

// Postgres refuses to run as root, so root hands it to the "postgres" user.
const root = process.getuid?.() === 0;
const id = (flag) => Number(execFileSync("id", [flag, "postgres"], { encoding: "utf8" }));
const run = root ? { uid: id("-u"), gid: id("-g") } : {};
const dir = mkdtempSync(join(tmpdir(), "icepik-sql-"));
if (root) chownSync(dir, run.uid, run.gid);
const options = { ...run, cwd: dir, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], env: { PATH: process.env.PATH, LC_ALL: "C" } };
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

// Made-up people and what they do, each in a transaction of its own.
const NEAR = "39.95, -75.16";
const asPerson = (who, text) => `set local icepik.who = '${who}'; set local role authenticated; ${text};`;
const as = (who, text, database) => sql(asPerson(who, text), database);
const visitor = (text, database) => sql(`set local role anon; ${text};`, database);
let people = 0;
// saved: with a username, for two hours, and signed in with the password.
const person = (database, saved = false) => {
  const id = sql(
    saved
      ? `insert into auth.users (email, created_at, email_confirmed_at) values ('test_${++people}@icepik.invalid', now() - interval '3 hours', now() - interval '2 hours') returning id`
      : "insert into auth.users (is_anonymous) values (true) returning id",
    database,
  );
  if (saved) sql(`insert into auth.sessions (user_id) values ('${id}')`, database);
  return id;
};
const OWNER = "reset role";
// owner: what the database's owner changes in the same transaction.
const post = (who, database, owner) => {
  const id = as(who, `insert into public.sightings (lat, lng, category) values (${NEAR}, 'patrol') returning id${owner ? `; ${OWNER}; ${owner} where id = (select sighting_id from public.sighting_reporters where reporter_id = '${who}')` : ""}`, database);
  return id;
};
// A sighting nobody posted.
const seed = (database) => sql(`insert into public.sightings (lat, lng, category) values (${NEAR}, 'patrol') returning id`, database);
const voting = (pin, what) => `select 1 from public.vote_on_sighting('${pin}', '${what}', ${NEAR})`;
const vote = (who, pin, what, database, owner) => as(who, `${voting(pin, what)}${owner ? `; ${OWNER}; ${owner} where id = '${pin}'` : ""}`, database);
const reserve = (who, pin, database) => as(who, `select public.reserve_sighting_photo('${pin}', 100, 100)`, database);
// The same as sql(), beside others. Resolves with Postgres's error, or null.
const together = (text, database) =>
  new Promise((resolve) => {
    const psql = spawn(program("psql"), ["-h", dir, "-U", "postgres", "-d", database, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "--single-transaction", "-c", text], { ...options, stdio: ["ignore", "ignore", "pipe"] });
    let said = "";
    psql.stderr.on("data", (part) => (said += part));
    psql.on("close", (code) => resolve(code ? (said.split("\n").find((line) => line.includes("ERROR")) ?? "psql failed") : null));
  });
// true, or the first line, comments aside, that isn't the same in the two databases.
const differs = (one, other) => {
  const [a, b] = [one, other].map((database) => sql(EVERYTHING, database).split("\n").filter((line) => line.trim() && !line.trim().startsWith("--")));
  const at = a.findIndex((line, n) => line !== b[n]);
  return (at < 0 && a.length === b.length) || `${a[at]}\n      instead of ${b[at]}`;
};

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
  execFileSync(program("createdb"), ["-h", dir, "-U", "postgres", "-T", "icepik", "closed"], options);
  sql(TABLES_OPEN);
  const copy = (name, from = "icepik") => void execFileSync(program("createdb"), ["-h", dir, "-U", "postgres", "-T", from, name], options);

  const demo = read("icepik_demo_changes.sql");
  const line = "-- select set_config('icepik.this_is_the_demo_project', 'yes', false);";
  const confirmed = demo.replace(line, line.slice(3));
  const rule = (database) => sql("select pg_get_expr(adbin, adrelid) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum where attname = 'verification_status'", database);

  check("icepik_schema.sql runs on an empty project", runs(read("icepik_schema.sql")));
  const real = rule();

  const translates = (database) => () => {
    const said = sql(TRANSLATE, database).split("\n");
    return said.join() === TRANSLATED.join() || said.join(", ");
  };
  copy("older");
  for (const name of ["fresh", "rules", "links", "before", "bare"]) copy(name);
  check("Translations: who may ask, one at a time, the limit, and when they go", translates());
  check("The translation migration, on a project without it and run twice, makes the same", () => {
    sql(`drop table public.sighting_translations, public.translation_usage;
         drop function public.forget_translations, public.start_translation, public.finish_translation, public.purge_translations cascade;
         delete from cron.job where jobname = 'purge-translations';`, "older");
    for (let time = 0; time < 2; time++) sql(read("migrations/20261221_description_translation.sql"), "older");
    return sql(PARTS, "older") === sql(PARTS) || "not the same as icepik_schema.sql";
  });
  check("...and keeps the same rules", translates("older"));

  // --- Who may do what ----------------------------------------------------
  const refused = (act) => {
    try {
      act();
    } catch (error) {
      return /permission denied/.test(error.message);
    }
    return false;
  };
  const PRIVATE = ["profiles", "sighting_reporters", "sighting_votes"];
  sql(read("icepik_schema.sql"), "closed");
  for (const [database, project] of [["closed", "a project that gives new tables no rights by itself"], ["rules", "a project that does"]]) {
    check(`The app can read the map, post, and read its own rows (${project})`, () => {
      const me = person(database);
      as(me, `insert into public.sightings (lat, lng, category) values (39.95, -75.16, 'patrol')`, database);
      const seen = [
        visitor("select count(*) from public.sightings", database),
        visitor("select count(*) from public.sighting_photos", database),
        as(me, "select count(*) from public.sightings", database),
        ...PRIVATE.map((table) => as(me, `select count(*) from public.${table}`, database)),
      ].join();
      sql("delete from auth.users; delete from public.sightings", database);
      return seen === "1,0,1,1,1,0" || seen;
    });
    check("...and a visitor can't ask for the private tables", () => {
      const open = PRIVATE.filter((table) => !refused(() => visitor(`select 1 from public.${table}`, database)) ||
        sql(`select has_table_privilege('anon', 'public.${table}', 'insert, update, delete, truncate')`, database) !== "f");
      return !open.length || open.join();
    });
  }

  check("Visitors and signed-in people can call only the functions meant for them", () => {
    const may = ["anon", "authenticated"].map((role) => sql(`select string_agg(proname, ' ' order by proname) from pg_proc
      where pronamespace = 'public'::regnamespace and prorettype <> 'trigger'::regtype and has_function_privilege('${role}', oid, 'execute')`, "fresh"));
    return may.join(" | ") === "distance_m sighting_photo | create_recovery_key delete_my_account delete_my_sighting distance_m has_recovery_key reserve_sighting_photo sighting_photo vote_on_sighting" || may.join(" | ");
  });

  // --- The rules for a sighting -------------------------------------------
  check("A house number goes, and the number of a numbered street stays", () => {
    const labels = [
      ["1234 N Broad St", "N Broad St"], ["1234 South Broad St", "South Broad St"], ["12-34 Main St", "Main St"], ["1234b Main St", "Main St"],
      ["1234 Mile Rd", "Mile Rd"], ["1234 Sand St", "Sand St"], ["1234 North Street", "North Street"], ["1234  W  Girard Ave", "W  Girard Ave"], ["1234 Eandale Rd", "Eandale Rd"],
      ["1234b S & Broad St", "S & Broad St"], ["12-34 S, Philadelphia", "S, Philadelphia"], ["1234 W Y St", "W Y St"], ["1234 E Dan Beard Dr", "E Dan Beard Dr"],
      ["1234 East, 200 South", "East, 200 South"], ["1234 East 200 South", "East 200 South"],
      ["  1234 N Broad St", "N Broad St"], ["12 Miles Ave", "Miles Ave"], ["1200 Blocker St", "Blocker St"], ["1234 E Anderson St", "E Anderson St"],
      ["200 North"], ["200 West"], ["200 N"], ["200 E"], ["200 W"],
      ["200 South"], ["200  South"], ["200 S"], ["300 East & 400 South"], ["300 East and 400 South"], ["300 East y 400 South"], ["300 East dan 400 South"],
      ["200 South, blok 1200"], ["200 South, Salt Lake City"], ["200 South and State St"], ["1200-1300 block of N Broad St"], ["8 Mile Road"], ["12  Mile Rd & Main St"], ["5th St & Market St"], ["1200 block of N Broad St"], ["1200  block of N Broad St"], ["Cuadra 1200 de N Broad St"],
    ];
    const wrong = labels.filter(([given, kept = given]) => sql(`insert into public.sightings (lat, lng, location_label) values (39.95, -75.16, '${given}') returning location_label`, "rules") !== kept);
    sql("delete from public.sightings", "rules");
    return !wrong.length || wrong.join(" | ");
  });

  // How often a sighting is written: each time is an update on every open map.
  sql(`create table public.test_writes (id uuid);
       create function public.test_write() returns trigger language plpgsql as 'begin insert into public.test_writes values (new.id); return null; end';
       create trigger test_write after update on public.sightings for each row execute function public.test_write();`, "rules");
  const writes = (act) => {
    sql("truncate public.test_writes", "rules");
    act();
    return Number(sql("select count(*) from public.test_writes", "rules"));
  };
  check("Three photos write their sighting three times, and an upload that fails not at all", () => {
    const me = person("rules", true);
    const pin = post(me, "rules");
    const sent = writes(() => {
      for (let n = 0; n < 3; n++) sql(`select public.photo_uploaded('${reserve(me, pin, "rules")}')`, "rules");
    });
    sql(`delete from public.sighting_photos where position = 3`, "rules");
    const failed = writes(() => sql(`select public.photo_upload_failed('${reserve(me, pin, "rules")}')`, "rules"));
    const count = sql(`select photo_count from public.sightings where id = '${pin}'`, "rules");
    return `${sent} ${failed} ${count}` === "3 0 2" || `${sent} ${failed} ${count}`;
  });
  check("A vote writes its sighting once, and not at all if nothing changes", () => {
    const pin = seed("rules");
    const state = () => sql(`select confirm_count, dispute_count, verification_status, round(extract(epoch from expires_at - now()) / 3600) from public.sightings where id = '${pin}'`, "rules");
    const [a, b] = [person("rules"), person("rules")];
    const said = [writes(() => vote(a, pin, "confirm", "rules")), state()];
    said.push(writes(() => vote(a, pin, "confirm", "rules")));
    sql(`update public.sightings set expires_at = now() + interval '1 hour' where id = '${pin}'`, "rules");
    said.push(writes(() => vote(b, pin, "confirm", "rules")), state());
    sql(`update public.sightings set expires_at = now() + interval '1 hour' where id = '${pin}'`, "rules");
    said.push(writes(() => vote(b, pin, "dispute", "rules")), writes(() => vote(b, pin, "confirm", "rules")), state());
    said.push(sql(`select string_agg(votes_cast::text, '+') from public.profiles where id in ('${a}', '${b}')`, "rules"));
    return said.join() === "1,1|0|unverified|4,0,1,2|0|verified|2,1,1,2|0|verified|1,1+1" || said.join();
  });
  {
    // Both votes past the check that their sighting exists, before either counts.
    sql("create function public.test_wait() returns trigger language plpgsql as 'begin perform pg_sleep(1); return null; end'; create trigger a_wait after insert on public.sighting_votes for each row execute function public.test_wait();", "rules");
    const pin = seed("rules");
    const people = [person("rules"), person("rules")];
    const said = await Promise.all(people.map((who) => together(asPerson(who, voting(pin, "confirm")), "rules")));
    sql("drop trigger a_wait on public.sighting_votes", "rules");
    check("Two votes at the same moment both count", () => {
      const counts = sql(`select confirm_count || ' ' || (select count(*) from public.sighting_votes where sighting_id = '${pin}') from public.sightings where id = '${pin}'`, "rules");
      return (counts === "2 2" && said.every((error) => !error)) || `${counts} ${said.join(" ")}`;
    });
  }

  // --- The hourly clean-up --------------------------------------------------
  // Every hourly job, each in a transaction of its own as pg_cron runs them.
  const cleanUp = (database) => {
    for (const job of sql("select command from cron.job where schedule = '0 * * * *' order by jobname", database).split("\n")) sql(job, database);
  };
  // Supabase's Vault, and pg_net, which only counts what it is asked to send.
  sql(`create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
       insert into vault.decrypted_secrets values ('icepik_purge_photos_url', 'https://stand-in.invalid'), ('icepik_purge_photos_secret', 'made up');
       create schema net; create table net.asked (number serial);
       create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as 'insert into net.asked default values; select 1::bigint';`, "rules");
  check("The photos of a Disputed sighting go at the next clean-up, but not one that is being sent, nor another sighting's", () => {
    const me = person("rules", true);
    const [disputed, other] = [post(me, "rules"), post(me, "rules")];
    const [gone, sending, stays] = [reserve(me, disputed, "rules"), reserve(me, disputed, "rules"), reserve(me, other, "rules")];
    for (const id of [gone, stays]) sql(`select public.photo_uploaded('${id}')`, "rules");
    for (const id of [gone, sending, stays]) sql(`insert into storage.objects (bucket_id, name) values ('sighting-photos', '${id}.jpg')`, "rules");
    for (let n = 0; n < 2; n++) vote(person("rules"), disputed, "dispute", "rules");
    sql("select public.purge_disputed_photos()", "rules");
    const asked = sql("select count(*) from net.asked", "rules");
    cleanUp("rules");
    const left = sql(`select string_agg(id::text, ' ' order by ready) from public.sighting_photos where sighting_id in ('${disputed}', '${other}')`, "rules");
    const files = sql("select string_agg(name, ' ') from public.photos_to_delete() name", "rules");
    const counts = sql(`select photo_count from public.sightings where id = '${disputed}'`, "rules") + sql(`select photo_count from public.sightings where id = '${other}'`, "rules");
    return (left === `${sending} ${stays}` && files === `${gone}.jpg` && counts === "01" && asked === "1") || `${left === `${sending} ${stays}`} ${files === `${gone}.jpg`} ${counts} ${asked}`;
  });

  const linked = () =>
    Number(sql(`select count(*) from public.profiles p, public.sightings s
      where array[p.xmin::text, nullif(p.xmax::text, '0')] && array[s.xmin::text, nullif(s.xmax::text, '0')]`, "links"));
  check("AUDIT.md 9.12", () => {
    const found = [];
    const look = () => {
      cleanUp("links");
      const marks = sql("select count(distinct xmin::text) from public.profiles", "links");
      const order = sql("select string_agg(id::text, ' ' order by ctid) = string_agg(id::text, ' ' order by id) from public.profiles", "links");
      found.push(`${linked()} of ${marks} ${order}`);
    };
    const people = Array.from({ length: 6 }, (_, n) => person("links", n < 3));
    const [ana, ben, eve, cy, dee, fay] = people;
    // Each stays on the map for a few seconds more, set in the same step.
    const SOON = "update public.sightings set expires_at = clock_timestamp() + interval '6 seconds'";
    const pins = [ana, ben, eve].map((who) => post(who, "links", SOON));
    // One upload never finished, one did, and one sighting is Disputed.
    reserve(ana, pins[0], "links");
    for (const n of [1, 2]) sql(`select public.photo_uploaded('${reserve([ana, ben, eve][n], pins[n], "links")}')`, "links");
    sql(`update public.sightings set created_at = now() - interval '21 minutes' where id = '${pins[0]}'`, "links");
    sql("update public.profiles set post_limit_hour = post_limit_hour - interval '1 hour'", "links");
    for (const who of [cy, dee]) vote(who, pins[2], "dispute", "links");
    if (!linked()) return "the test finds nothing even before the clean-up";
    look();
    vote(cy, pins[0], "confirm", "links", SOON);
    vote(fay, pins[1], "dispute", "links", SOON);
    as(dee, "select public.delete_my_account()", "links");
    look();
    sql("select pg_sleep(7)", "links");
    if (sql("select count(*) from public.sightings where expires_at > now()", "links") !== "0") return "not all expired";
    look();
    const rest = sql("select (select count(*) from public.sighting_votes) + (select count(*) from public.sighting_reporters) + (select count(*) from public.sighting_photos)", "links");
    return (found.join(", ") === "0 of 1 t, 0 of 1 t, 0 of 1 t" && rest === "0") || `${found.join(", ")}; ${rest} rows left`;
  });
  check("...and the posts of this hour still count, those of an hour before don't", () => {
    const [now, before] = [person("links"), person("links")];
    for (const who of [now, now, before]) post(who, "links");
    sql(`update public.profiles set post_limit_hour = post_limit_hour - interval '1 hour' where id = '${before}'`, "links");
    cleanUp("links");
    const said = [now, before].map((who) => sql(`select post_limit_count, post_limit_hour is null, sightings_posted from public.profiles where id = '${who}'`, "links")).join();
    return said === "2|f|2,0|t|1" || said;
  });
  check("AUDIT.md 9.6, and the next vote counts right", () => {
    const [leaves, stays] = [person("links"), person("links")];
    const pins = [seed("links"), seed("links")];
    for (const pin of pins) vote(leaves, pin, "confirm", "links");
    const rows = () => sql(`select string_agg(xmin::text || xmax::text || confirm_count, ' ' order by id) from public.sightings where id in ('${pins.join("','")}')`, "links");
    const before = rows();
    as(leaves, "select public.delete_my_account()", "links");
    const same = rows() === before;
    vote(stays, pins[0], "dispute", "links");
    const after = sql(`select confirm_count, dispute_count, (select count(*) from public.sighting_votes) from public.sightings where id = '${pins[0]}'`, "links");
    // A confirmation also keeps its sighting on the map.
    sql(`update public.sightings set expires_at = now() + interval '1 hour' where id = '${pins[1]}'`, "links");
    vote(stays, pins[1], "confirm", "links");
    const kept = sql(`select confirm_count, expires_at > now() + interval '119 minutes' from public.sightings where id = '${pins[1]}'`, "links");
    return (same && after === "0|1|1" && kept === "1|t") || `${same ? "unchanged" : "changed"}, then ${after}, then ${kept}`;
  });

  // --- The migration --------------------------------------------------------
  // An older project: the photo migration run again brings back what it had,
  // and the rest is put back by hand.
  const OLDER = `
    drop function if exists public.set_my_language, public.sightings_near(double precision, double precision, double precision);
    alter table public.profiles add column if not exists preferred_language text not null default 'en';
    alter table public.sighting_votes add column if not exists created_at timestamptz not null default now();
    create or replace function public.set_my_language(new_language text) returns void language sql as 'select null::void';
    create or replace function public.sightings_near(pin_lat double precision, pin_lng double precision, radius_m double precision default 1609) returns setof uuid language sql as 'select null::uuid';
    create or replace function public.refresh_sighting_votes() returns trigger language plpgsql as 'begin return null; end';
    drop function if exists public.purge_disputed_photos();
    delete from cron.job where jobname = 'purge-disputed-photos';
    grant select on public.profiles, public.sighting_reporters, public.sighting_votes to anon;
    revoke select on public.sightings, public.sighting_photos from anon, authenticated;`;
  const NO_ALERTS = `
    drop table public.push_subscriptions, public.push_vapid_tokens, public.sighting_translations, public.translation_usage;
    drop function public.forget_translations, public.start_translation, public.finish_translation, public.purge_translations cascade;
    delete from cron.job where jobname in ('purge-translations', 'purge-push-subscriptions');`;
  const migration = () => read("migrations/20261229_database_fixes.sql");
  // What the query in docs/database-handoff.md says about a project: 20261116, 20261125, 20261217, 20261221, 20261229, the demo.
  const query = readFileSync(new URL("../docs/database-handoff.md", import.meta.url), "utf8").match(/```sql\n(select '20261116[^`]+)```/)[1];
  const files = (database) => sql(query, database).split("\n").map((line) => line.at(-1)).join("");
  const seen = [];
  check("The new migration, on an older project and run twice, makes the same as icepik_schema.sql", () => {
    sql(OLDER, "before");
    sql(read("migrations/20261217_sighting_photos.sql"), "before");
    if (sql(EVERYTHING, "before") === sql(EVERYTHING, "fresh")) return "the older project was no older";
    seen.push(files("before"));
    const said = [1, 2].map(() => sql(migration(), "before"));
    if (!said.every((text) => /^(t\|)+t$/.test(text.split("\n").at(-1)))) return `its last lines say ${said.join(" and ")}`;
    return differs("before", "fresh");
  });
  check("...and again when the two migrations before it ran again, as the steps say", () => {
    seen.push(files("before"));
    for (const file of ["20261116_recovery_keys.sql", "20261217_sighting_photos.sql"]) {
      sql(read(`migrations/${file}`), "before");
      seen.push(files("before"));
    }
    if (differs("before", "fresh") === true) return "nothing was brought back";
    sql(migration(), "before");
    return differs("before", "fresh");
  });
  check("On the demo project, without alerts and translations, it runs twice and keeps the demo's own rules", () => {
    sql(OLDER + NO_ALERTS, "bare");
    sql(read("migrations/20261217_sighting_photos.sql"), "bare");
    sql(confirmed, "bare");
    const own = () => sql("select pg_get_functiondef('public.vote_on_sighting'::regproc)", "bare") + rule("bare");
    const before = own();
    for (let time = 0; time < 2; time++) sql(migration(), "bare");
    if (own() !== before) return "the demo's rules changed";
    sql(confirmed, "bare");
    if (own() !== before) return "the demo's file brought other rules";
    seen.push(files("bare"));
    // The samples' counts have no votes behind them: the first real vote replaces them.
    const [pin, who] = [sql("select id from public.sightings where verification_status = 'verified'", "bare"), person("bare")];
    vote(who, pin, "dispute", "bare");
    const said = sql(`select confirm_count, dispute_count, verification_status from public.sightings where id = '${pin}'`, "bare");
    return said === "0|1|disputed" || said;
  });
  check("The query in docs/database-handoff.md says which files a project has", () => seen.join() === "ttttff,tttttf,ttfttf,ttttff,tftftt" || seen.join());
  check("Where the photo migration or the recovery keys are missing, it stops before it changes anything", () => {
    const wrong = [];
    for (const [missing, file] of [
      ["drop table public.sighting_photos cascade", "20261217"],
      ["drop table public.recovery_keys cascade", "20261116"],
      ["create or replace function public.delete_my_account() returns void language sql as 'select null::void'", "20261217"],
      ["drop function public.request_photo_purge", "20261217"],
      ["drop function public.signed_in_with_password_recently", "20261116"],
      ["drop table public.sightings cascade", "icepik_schema.sql"],
    ]) {
      copy("missing", "bare");
      sql(OLDER + missing, "missing");
      const before = sql(EVERYTHING, "missing");
      try {
        sql(migration(), "missing");
        wrong.push(`${file}: it ran`);
      } catch (error) {
        if (!error.message.includes("Stopped before changing anything") || !error.message.includes(file)) wrong.push(error.message);
      }
      if (sql(EVERYTHING, "missing") !== before) wrong.push(`${file}: it changed something`);
      execFileSync(program("dropdb"), ["-h", dir, "-U", "postgres", "missing"], options);
    }
    return !wrong.length || wrong.join(" | ");
  });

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
