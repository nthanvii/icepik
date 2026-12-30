// Runs the database's SQL files on a throwaway Postgres on this machine and
// checks what comes out:
//
//   - icepik_schema.sql runs on an empty project, and the photo migration
//     after it, twice;
//   - two confirmations make a sighting Verified, two disputes Disputed;
//   - anyone can read the photos of a sighting on the map, and nobody those of
//     a Disputed or an expired one;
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
//   - a sighting that has left the map is counted once, by month and result,
//     and deleted with everything that belongs to it, and the time at which
//     Supabase's webhook noted it;
//   - accounts and sightings deleted during the clean-up, slow requests and votes
//     of the last moment don't disturb it, and what was deleted is in no
//     statistics and no table's file afterwards;
//   - migrations/20261229_database_fixes.sql, 20261230_database_upkeep.sql and
//     20261231_old_sightings.sql make the same as the schema on an older
//     project, with and without alerts, twice, and stop where something is
//     missing;
//   - migrations/20270102_moderation.sql: the same, that undo_moderation.sql
//     takes it back, a passkey's signature (right, wrong, damaged, broken keys),
//     and everything in lib/moderation-checks.mjs: who may do what, what two
//     people have to decide, the limits, the jobs, the photo function, and that
//     a copy of the database ties no account to a place.
//
//   node scripts/sql-check.mjs
//   Options: --bin /usr/lib/postgresql/16/bin   (where initdb and psql are)
//            --moderation <pattern>   only the moderation checks whose name fits
//                                     (. is all of them, '' everything else)
//            --migration <file>       another moderation migration, for those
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
import { moderationChecks } from "./lib/moderation-checks.mjs";

const args = cli({
  name: "scripts/sql-check.mjs",
  about: "runs the schema and its migrations on a throwaway local Postgres.",
  flags: {
    bin: "dir:Postgres's programs (default: the newest in /usr/lib/postgresql, or the PATH)",
    moderation: "pattern:only the checks of the moderation site whose name fits this pattern ('.': all of them, '': everything else)",
    migration: "file:with --moderation: run this version of the moderation migration first, to see which checks notice a change",
  },
  example: "node scripts/sql-check.mjs",
});

const DEBIAN = "/usr/lib/postgresql";
const newest = existsSync(DEBIAN) ? readdirSync(DEBIAN).sort((a, b) => b - a)[0] : null;
const bin = args.bin ?? (newest ? join(DEBIAN, newest, "bin") : null);
const program = (name) => (bin ? join(bin, name) : name);

const SUPABASE = `
create role anon; create role authenticated; create role service_role; create role supabase_auth_admin;
-- Supabase's own time limits.
alter role anon set statement_timeout = '3s'; alter role authenticated set statement_timeout = '8s';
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
create function cron.unschedule(a text) returns boolean language sql as 'delete from cron.job where jobname = a returning true';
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
select conrelid::regclass::text, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2;
select pg_get_triggerdef(oid) from pg_trigger where not tgisinternal order by 1;
select tablename, policyname, roles, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2;
select a.attrelid::regclass::text, a.attname, a.attstattarget from pg_attribute a join pg_class c on c.oid = a.attrelid
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped order by 1, 2;
select * from cron.job order by 1;
-- The same of the private schema of the moderation site.
select pg_get_functiondef(p.oid), (select string_agg(a::text, ' ' order by a::text) from unnest(p.proacl) a) from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'moderation' order by p.oid::regprocedure::text;
select c.relname, c.relrowsecurity, (select string_agg(a::text, ' ' order by a::text) from unnest(c.relacl) a), n.nspacl from pg_class c
  join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'moderation' and c.relkind = 'r' order by 1;
select table_name, column_name, data_type, column_default, is_nullable from information_schema.columns where table_schema = 'moderation' order by 1, 2;
select conrelid::regclass::text, pg_get_constraintdef(c.oid) from pg_constraint c join pg_namespace n on n.oid = c.connamespace where n.nspname = 'moderation' order by 1, 2;
select tablename, indexdef from pg_indexes where schemaname = 'moderation' order by 1, 2;
select a.attrelid::regclass::text, a.attname, a.attstattarget from pg_attribute a join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'moderation' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped order by 1, 2;
select tablename from pg_publication_tables where schemaname = 'public' order by 1;
`;
// The check of a passkey's signature. The first two are the examples of
// RFC 6979, A.2.5, and the numbers are cases of Wycheproof
// (github.com/C2SP/wycheproof, ecdsa_secp256r1_sha256_test.json). Each case is
// there because the check goes wrong on it if one of its lines is missing.
// Key without its first byte 04, message and signature, all in hex.
const SAMPLE = {
  key: "60fed4ba255a9d31c961eb74c6356d68c049b8923b61fa6ce669622e60f29fb67903fe1008b8bc99a41ae9e95628bc64f2f1b20c2d7e9f5177a3c294d4462299",
  message: Buffer.from("sample").toString("hex"),
  r: "efd48b2aacb6a8fd1140dd9cd45e81d69d2c877b56aaf991c34d0ea84eaf3716",
  s: "f7cb1c942d657c41d436c7a1b6e29f65f3e900dbb9aff4064dc4ab2f843acda8",
};
const TEST = {
  message: Buffer.from("test").toString("hex"),
  r: "f1abb023518351cd71d881567b1ea663ed3efcf6c5132b354f28d3b0b7d38367",
  s: "019f4113742a2b14bd25926b49c649155f267e60d3814b4c0cc84250e46f0083",
};
const N = "ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551";
const P = "ffffffff00000001000000000000000000000000ffffffffffffffffffffffff";
const ZERO = "00".repeat(32);
// One part of a signature: its tag, its length and what is in it.
const der = (tag, content) => tag + (content.length / 2).toString(16).padStart(2, "0") + content;
const signature = (r, s, more = "") => der("30", der("02", r) + der("02", s) + more);
const hexSum = (a, b) => (BigInt(`0x${a}`) + BigInt(`0x${b}`)).toString(16).padStart(64, "0");
const GOOD = signature(`00${SAMPLE.r}`, `00${SAMPLE.s}`);
const [KEY_X, KEY_Y] = [SAMPLE.key.slice(0, 64), SAMPLE.key.slice(64)];
const SMALL_Y = ["04bcbb2914c79f045eaa6ecbbc612816b3be5d2d6796707d8125e9f851c18af015000000001352bb4a0fa2ea4cceb9ab63dd684ade5a1127bcf300a698a7193bc2", "4d657373616765", "3046022100caa797da65b320ab0d5c470cda0b36b294359c7db9841d679174db34c4855743022100cf543a62f23e212745391aaf7505f345123d2685ee3b941d3de6d9b36242e5a0"];
const RIGHT = {
  "the first example": [`04${SAMPLE.key}`, SAMPLE.message, GOOD],
  "the second example": [`04${SAMPLE.key}`, TEST.message, signature(`00${TEST.r}`, TEST.s)],
  "433, a point is added to itself": ["04c6a771527024227792170a6f8eee735bf32b7f98af669ead299802e32d7c3107bc3b4b5e65ab887bbd343572b3e5619261fe3a073e2ffd78412f726867db589e", "313233343030", "304502207cf27b188d034f7e8a52380304b51ac3c08969e277f21b35a60b48fc47669978022100b6db6db6249249254924924924924924625bd7a09bec4ca81bcdd9f8fd6b63cc"],
  "295, a point and its opposite": ["042927b10512bae3eddcfe467828128bad2903269919f7086069c8c4df6c732838c7787964eaac00e5921fb1498a60f4606766b3d9685001558d1a974e7341513e", "3639383139", "3044022064a1aab5000d0e804f3e2fc02bdee9be8ff312334e2ba16d11547c97711c898e02206af015971cc30be6d1a206d4e013e0997772a2f91d73286ffd683b9bb2cf4f1b"],
  "350, r stands for r + n": ["040ad99500288d466940031d72a9f5445a4d43784640855bf0a69874d2de5fe103c5011e6ef2c42dcd50d5d3d29f99ae6eba2c80c9244f4c5422f0979ff0c3ba5e", "313233343030", "303502104319055358e8617b0c46353d039cdaab022100ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc63254e"],
  "467, a key with a small y": SMALL_Y,
};
const WRONG = {
  "another message": [`04${SAMPLE.key}`, TEST.message, GOOD],
  "another key": [SMALL_Y[0], SAMPLE.message, GOOD],
  "481, r + n would be too large": ["040ec505bc19b14a43e05678cccf07a443d3e871a2e19b68a4da91859a0650f32477300e4f64e9982d94dff5d294428bb37cc9be66117cae9c389d2d495f68b987", "68656c6c6f2c20776f726c64", "303502104319055358e8617b0c46353d039cdab3022100ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc63254e"],
  "r and s swapped": [`04${SAMPLE.key}`, SAMPLE.message, signature(`00${SAMPLE.s}`, `00${SAMPLE.r}`)],
  // The signature is damaged.
  "s + n": [`04${SAMPLE.key}`, TEST.message, signature(`00${TEST.r}`, `01${hexSum(TEST.s, N).slice(-64)}`)],
  "r = 0": [`04${SAMPLE.key}`, SAMPLE.message, signature("00", `00${SAMPLE.s}`)],
  "s = 0": [`04${SAMPLE.key}`, SAMPLE.message, signature(`00${SAMPLE.r}`, "00")],
  "r = s = 0": [`04${SAMPLE.key}`, SAMPLE.message, signature("00", "00")],
  "r and s empty": [`04${SAMPLE.key}`, SAMPLE.message, signature("", "", "0500")],
  "r negative": [`04${SAMPLE.key}`, SAMPLE.message, signature(SAMPLE.r, `00${SAMPLE.s}`)],
  "a zero too many": [`04${SAMPLE.key}`, TEST.message, signature(`00${TEST.r}`, `00${TEST.s}`)],
  "a byte too many at the end": [`04${SAMPLE.key}`, TEST.message, signature(`00${TEST.r}`, TEST.s, "00")],
  "s longer than what is there": [`04${SAMPLE.key}`, TEST.message, signature(`00${TEST.r}`, TEST.s).replace(`0220${TEST.s}`, `0221${TEST.s}`)],
  "the whole length wrong": [`04${SAMPLE.key}`, SAMPLE.message, GOOD.replace(/^3046/, "3045")],
  "another first tag": [`04${SAMPLE.key}`, SAMPLE.message, GOOD.replace(/^30/, "31")],
  "another tag for r": [`04${SAMPLE.key}`, SAMPLE.message, GOOD.replace(/^304602/, "304603")],
  "s missing": [`04${SAMPLE.key}`, SAMPLE.message, der("30", der("02", `00${SAMPLE.r}`))],
  "cut short": [`04${SAMPLE.key}`, SAMPLE.message, GOOD.slice(0, -2)],
  "r and s without DER": [`04${SAMPLE.key}`, SAMPLE.message, SAMPLE.r + SAMPLE.s],
  "far too long": [`04${SAMPLE.key}`, SAMPLE.message, GOOD + "00".repeat(5000)],
  "no signature": [`04${SAMPLE.key}`, SAMPLE.message, ""],
  // The key is broken.
  "a key that isn't on the curve": [`04${KEY_X}${hexSum(KEY_Y, "01")}`, SAMPLE.message, GOOD],
  // Signed without knowing any secret: it is right for a check that forgets the curve.
  "a key of zeros, and a signature made up for it": [`04${ZERO}${ZERO}`, Buffer.from("forged 0").toString("hex"), signature("6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296", "2ef50ec79c1152cb6200bbcdd41ffbf99a366d5ec955beb5b9a7fc42281dcac5")],
  "a key of zeros only": ["00".repeat(65), SAMPLE.message, GOOD],
  "467, the same key with y + p": [SMALL_Y[0].slice(0, 66) + hexSum(SMALL_Y[0].slice(66), P), SMALL_Y[1], SMALL_Y[2]],
  "x too large": [`04${"ff".repeat(32)}${KEY_Y}`, SAMPLE.message, GOOD],
  "a key without its first byte": [SAMPLE.key, SAMPLE.message, GOOD],
  "a key with another first byte": [`02${SAMPLE.key}`, SAMPLE.message, GOOD],
  "a key with a byte too many": [`04${SAMPLE.key}00`, SAMPLE.message, GOOD],
  "a key in its short form": [`03${KEY_X}`, SAMPLE.message, GOOD],
  "an empty key": ["", SAMPLE.message, GOOD],
};
// The cases it answers wrongly. An error or no answer is wrong too.
const SIGNATURES = `
create function pg_temp.answer(k bytea, m bytea, s bytea) returns text language plpgsql as $$
begin return coalesce(moderation.signature_is_right(k, m, s)::text, 'null'); exception when others then return sqlerrm; end $$;
select coalesce(string_agg(name || ': ' || said, ' | '), '') from (
  select name, wanted, pg_temp.answer(decode(k, 'hex'), decode(m, 'hex'), decode(s, 'hex')) as said
  from (values ${[[RIGHT, true], [WRONG, false]].flatMap(([cases, wanted]) => Object.entries(cases).map(([name, hex]) => `('${name.replaceAll("'", "''")}', '${wanted}', '${hex.join("', '")}')`)).join(",\n    ")},
    ('no key', 'false', null, '00', '${GOOD}'), ('no message', 'false', '04${SAMPLE.key}', null, '${GOOD}'), ('nothing signed', 'false', '04${SAMPLE.key}', '00', null)) c (name, wanted, k, m, s)) answers
where said <> wanted;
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

checks: try {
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

  check("icepik_schema.sql runs on an empty project", runs(read("icepik_schema.sql")));

  // The moderation site: lib/moderation-checks.mjs.
  const moderation = (only) =>
    moderationChecks({ sql, copy, read, check, together, person, seed, program, dir, data, options, asPerson, run: args.migration && readFileSync(args.migration, "utf8") }, only);
  if (args.moderation) {
    copy("fresh");
    await moderation(new RegExp(args.moderation));
    break checks;
  }

  const newest = () => read("migrations/20270102_moderation.sql");
  const translates = (database) => () => {
    const said = sql(TRANSLATE, database).split("\n");
    return said.join() === TRANSLATED.join() || said.join(", ");
  };
  copy("older");
  for (const name of ["fresh", "rules", "links", "meets", "gone", "ended", "before", "bare"]) copy(name);
  check("Translations: who may ask, one at a time, the limit, and when they go", translates());
  check("The translation migration, on a project without it and run twice, makes the same", () => {
    sql(`drop table public.sighting_translations, public.translation_usage;
         drop function public.forget_translations, public.start_translation, public.finish_translation, public.purge_translations cascade;
         delete from cron.job where jobname = 'purge-translations';`, "older");
    for (let time = 0; time < 2; time++) sql(read("migrations/20261221_description_translation.sql"), "older");
    sql(newest(), "older"); // it changes start_translation()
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

  check("Visitors and signed-in people have only the rights on tables that the app needs", () => {
    const has = ["closed", "rules"].map((database) => sql(`select string_agg(r || ' ' || c.relname || ' ' || p, ', ' order by r, c.relname, p)
      from pg_class c, unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (has_table_privilege(r, c.oid, p) or (p in ('select', 'insert', 'update') and has_any_column_privilege(r, c.oid, p)))`, database));
    const needed = "anon map_removals select, anon sighting_photos select, anon sightings select, authenticated map_removals select, authenticated profiles select, authenticated sighting_photos select, authenticated sighting_reporters select, authenticated sighting_votes select, authenticated sightings insert, authenticated sightings select";
    return has.every((rights) => rights === needed) || has.join(" | ");
  });
  check("Visitors and signed-in people can call only the functions meant for them", () => {
    const may = ["anon", "authenticated"].map((role) => sql(`select string_agg(proname, ' ' order by proname) from pg_proc
      where pronamespace = 'public'::regnamespace and prorettype <> 'trigger'::regtype and has_function_privilege('${role}', oid, 'execute')`, "fresh"));
    return may.join(" | ") === "distance_m mod_act mod_alive mod_challenge mod_end mod_login mod_read sighting_photo | blocked_until create_recovery_key delete_my_account delete_my_sighting distance_m has_recovery_key reserve_sighting_photo sighting_photo vote_on_sighting" || may.join(" | ");
  });

  // --- The rules for a sighting -------------------------------------------
  check("A house number goes, and the number of a numbered street stays", () => {
    const labels = [
      ["1234 N Broad St", "N Broad St"], ["1234 South Broad St", "South Broad St"], ["12-34 Main St", "Main St"], ["1234b Main St", "Main St"],
      ["1234 Mile Rd", "Mile Rd"], ["1234 Sand St", "Sand St"], ["1234 North Street", "North Street"], ["1234  W  Girard Ave", "W  Girard Ave"], ["1234 Eandale Rd", "Eandale Rd"],
      ["1234b S & Broad St", "S & Broad St"], ["12-34 S, Philadelphia", "S, Philadelphia"], ["1234 W Y St", "W Y St"], ["1234 E Dan Beard Dr", "E Dan Beard Dr"],
      ["1234 East, 200 South", "East, 200 South"], ["1234 East 200 South", "East 200 South"],
      ["  1234 N Broad St", "N Broad St"], ["12 Miles Ave", "Miles Ave"], ["1200 Blocker St", "Blocker St"], ["1234 E Anderson St", "E Anderson St"],
      ["200 North"], ["200 West"], ["200 N"], ["200 E"], ["200 W"], ["1050 West"], ["50 South"],
      ["614 South", "South"], ["1420 South", "South"], ["820 North", "North"], ["2005 S & Broad St", "S & Broad St"], ["12-50 South", "South"],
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
  // Every job of an hour, those of the full hour and those a minute later, each
  // sent as pg_cron sends it: all its statements at once. The 10 seconds that
  // the first one waits are left out.
  const cleanUp = (database) => {
    for (const job of sql("select command from cron.job where schedule in ('0 * * * *', '0,20,40 * * * *', '1,21,41 * * * *') order by schedule, jobname", database).split("\n"))
      execFileSync(program("psql"), ["-h", dir, "-U", "postgres", "-d", database, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", job.replace("pg_sleep(10)", "pg_sleep(0)")], options);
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
    // With many accounts a row can also land in a gap that others left.
    sql("insert into auth.users (is_anonymous) select true from generate_series(1, 400)", "links");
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
  check("...and the map squares with alerts keep no trace of when they were renewed", () => {
    const [marks, order] = [
      () => sql("select count(distinct xmin::text) from public.push_subscriptions", "links"),
      () => sql("select string_agg(id::text, ' ' order by ctid) = string_agg(id::text, ' ' order by id) from public.push_subscriptions", "links"),
    ];
    for (let n = 0; n < 300; n += 30)
      sql(`select public.push_create('https://web.push.apple.com/' || n, repeat('a', 87), repeat('b', 22), array[public.push_cell(39.95, -75.16)], repeat('c', 43)) from generate_series(${n}, ${n + 29}) n`, "links");
    const renew = () => sql("select public.push_update(id, repeat('c', 43)) from public.push_subscriptions order by random() limit 5", "links");
    renew();
    const before = marks();
    cleanUp("links");
    const said = [marks(), order()];
    renew();
    cleanUp("links");
    said.push(marks(), order());
    return (before !== "1" && said.join() === "1,t,1,t") || `${before}, then ${said}`;
  });
  check("AUDIT.md 9.6, and the next votes add up", () => {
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
    vote(stays, pins[0], "confirm", "links");
    const switched = sql(`select confirm_count, dispute_count from public.sightings where id = '${pins[0]}'`, "links");
    return (same && after === "1|1|1" && kept === "2|t" && switched === "2|0") || `${same ? "unchanged" : "changed"}, then ${after}, then ${kept}, then ${switched}`;
  });

  // --- What was deleted is gone ---------------------------------------------
  {
    // Two people who voted on a sighting that is over delete their accounts
    // while the clean-up is between its steps, and the other way round.
    sql("create function public.test_wait() returns trigger language plpgsql as 'begin perform pg_sleep(1); return null; end'", "meets");
    const slow = (table, act) => {
      sql(`create trigger a_wait after delete on public.${table} for each statement execute function public.test_wait()`, "meets");
      return act().finally(() => sql(`drop trigger a_wait on public.${table}`, "meets"));
    };
    const over = () => sql("update public.sightings set expires_at = now()", "meets");
    const after = (ms, text) => new Promise((go) => setTimeout(go, ms)).then(() => together(text, "meets"));
    const cleaning = "select public.purge_expired_links()";
    const leaving = (who) => asPerson(who, "select public.delete_my_account()");
    const left = () => sql("select (select count(*) from public.sighting_votes) + (select count(*) from public.sighting_reporters) + (select count(*) from public.sighting_photos)", "meets");
    const said = [];
    for (const [cleaningAt, leavingAt] of [[0, 300], [300, 0]]) {
      const [voters, poster] = [[person("meets"), person("meets"), person("meets")], person("meets", true)];
      const pin = post(poster, "meets");
      reserve(poster, pin, "meets");
      for (const who of voters) vote(who, pin, "confirm", "meets");
      over();
      const errors = await slow("sighting_votes", () => Promise.all([after(cleaningAt, cleaning), ...[...voters.slice(0, 2), poster].map((who) => after(leavingAt, leaving(who)))]));
      said.push([errors.map((error) => error ?? "ok").join(), left(), sql(`select count(*) from public.profiles where id in ('${[...voters, poster].join("','")}')`, "meets")].join(" "));
    }
    check("Accounts deleted during the clean-up don't stop it, nor it them", () => said.every((one) => one === "ok,ok,ok,ok 0 1") || said.join(" | "));

    // A sighting that runs out while its deletion is under way. The clean-up
    // waits for the deletion, and half a second later the deletion for the
    // clean-up. Postgres ends the clean-up's first try, which waited longer.
    sql(`create function public.test_hold() returns trigger language plpgsql as 'begin if current_setting(''icepik.who'', true) <> '''' then perform pg_sleep(1.5); end if; return old; end';
         create function public.test_hold_new() returns trigger language plpgsql as 'begin perform pg_sleep(1.5); return new; end';
         create trigger a_hold before delete on public.sighting_votes for each row execute function public.test_hold()`, "meets");
    const poster = person("meets", true);
    const pin = post(poster, "meets");
    reserve(poster, pin, "meets");
    vote(person("meets"), pin, "confirm", "meets");
    sql(`update public.sightings set expires_at = clock_timestamp() + interval '800 milliseconds' where id = '${pin}'`, "meets");
    const errors = await Promise.all([after(0, asPerson(poster, `select public.delete_my_sighting('${pin}')`)), after(1000, cleaning)]);
    check("...nor does a sighting that is deleted as it runs out", () => {
      const now = [errors.map((error) => error ?? "ok").join(), left(), sql("select count(*) from public.sightings where id = '" + pin + "'", "meets")].join(" ");
      return now === "ok,ok 0 0" || now;
    });

    // A vote sent just before its sighting ends, and still on its way when the
    // clean-up starts. The job waits for it: 2 seconds here, not 10.
    const author = person("meets", true);
    const last = post(author, "meets");
    vote(person("meets"), last, "confirm", "meets");
    const voter = person("meets");
    sql(`drop trigger a_hold on public.sighting_votes; create trigger a_hold before insert on public.sighting_votes for each row execute function public.test_hold_new();
         update public.sightings set expires_at = clock_timestamp() + interval '800 milliseconds' where id = '${last}'`, "meets");
    const job = sql("select command from cron.job where jobname = 'purge-expired-links'", "meets").replace("pg_sleep(10)", "pg_sleep(2)");
    const late = await Promise.all([after(0, asPerson(voter, voting(last, "confirm"))), after(1000, job)]);
    check("A vote of the last moment brings its sighting back with its links, not without them", () => {
      const now = sql(`select expires_at > now(), confirm_count, (select count(*) from public.sighting_votes v where v.sighting_id = s.id), (select count(*) from public.sighting_reporters r where r.sighting_id = s.id) from public.sightings s where id = '${last}'`, "meets");
      return (late.every((error) => !error) && now === "t|2|2|1") || `${late.join()} ${now}`;
    });

    // A request that holds the accounts for 5 seconds as the clean-up starts,
    // and a vote right after it.
    sql("drop trigger a_hold on public.sighting_votes", "meets");
    const [slowOne, quickOne, pinned] = [person("meets"), person("meets"), seed("meets")];
    sql("update public.sightings set expires_at = now() where id <> '" + pinned + "'", "meets");
    const began = Date.now();
    const took = [];
    const timed = (promise) => promise.then((error) => (took.push(Date.now() - began), error));
    const said2 = await Promise.all([
      after(0, `update public.profiles set votes_cast = votes_cast where id = '${slowOne}'; select pg_sleep(5)`),
      timed(after(700, asPerson(quickOne, voting(pinned, "confirm")))),
      after(300, cleaning),
    ]);
    check("A slow request at the full hour doesn't keep the clean-up away, and the votes of others don't wait for it", () => {
      const all = `${said2.map((error) => error ?? "ok")} ${left()} ${took[0] < 3500 ? "soon" : took[0]}`;
      return all === "ok,ok,ok 1 soon" || all;
    });

    // The photos of a Disputed sighting that is deleted at that moment. The
    // deletion holds the sighting, the clean-up its photos.
    const reporter = person("meets", true);
    const doubted = post(reporter, "meets");
    sql(`select public.photo_uploaded('${reserve(reporter, doubted, "meets")}')`, "meets");
    for (let n = 0; n < 2; n++) vote(person("meets"), doubted, "dispute", "meets");
    sql(`create trigger a_hold before delete on public.sighting_votes for each row execute function public.test_hold()`, "meets");
    const both = await Promise.all([after(0, asPerson(reporter, `select public.delete_my_sighting('${doubted}')`)), after(1000, "select public.purge_disputed_photos()")]);
    check("The photos of a Disputed sighting go, even if it is deleted at that moment", () => {
      const now = [...both.map((error) => error ?? "ok"), sql(`select count(*) from public.sighting_photos where sighting_id = '${doubted}'`, "meets")].join();
      return now === "ok,ok,0" || now;
    });
  }
  check("After the clean-up, no statistics and no file still hold a sighting that has left the map, who posted, who voted or a list of map squares that is gone", () => {
    const people = Array.from({ length: 40 }, (_, n) => person("gone", n < 10));
    const pins = people.slice(0, 10).map((who) => post(who, "gone"));
    for (const [n, who] of people.entries()) if (n >= 10) vote(who, pins[n % 10], n % 3 ? "confirm" : "dispute", "gone");
    sql("select public.push_create('https://web.push.apple.com/private' || n, repeat('a', 87), repeat('b', 22), array[public.push_cell(39 + n * 0.1, -75.16)], repeat('c', 43)) from generate_series(1, 40) n", "gone");
    // Two bytes of each square are the same everywhere, so look for all eight.
    const squares = sql("select encode(int8send(cells[1]), 'hex') from public.push_subscriptions", "gone").split("\n").map((hex) => Buffer.from(hex, "hex").reverse());
    sql(`update public.sightings set description = 'made up ' || id, location_label = 'made up ' || id`, "gone");
    sql("analyze", "gone");
    const TABLES = ["sightings", "sighting_votes", "sighting_reporters", "push_subscriptions"];
    const look = () => {
      sql("analyze", "gone");
      execFileSync(program("psql"), ["-h", dir, "-U", "postgres", "-d", "gone", "-X", "-q", "-c", "checkpoint"], options);
      const samples = sql(`select count(*) from pg_stats where schemaname = 'public' and tablename in ('${TABLES.join("','")}') and attname not in ('id', 'created_on', 'expires_on')`, "gone");
      const files = sql(`select pg_relation_filepath(c.oid) from pg_class c where c.relnamespace = 'public'::regnamespace and (c.relname in ('${TABLES.join("','")}')
        or c.oid in (select indexrelid from pg_index where indrelid::regclass::text in ('${TABLES.join("','")}')))`, "gone").split("\n");
      const bytes = files.map((file) => readFileSync(join(data, file)));
      const holds = (what) => what.filter((part) => bytes.some((file) => file.includes(part))).length;
      return [samples, holds(people.map((id) => Buffer.from(id.replaceAll("-", ""), "hex"))), holds(squares), holds([Buffer.from("apple.com/private")]), holds(pins.map((id) => Buffer.from(`made up ${id}`)))].join();
    };
    const before = look();
    sql("update public.sightings set expires_at = now(); select public.push_delete(id, repeat('c', 43)) from public.push_subscriptions", "gone");
    cleanUp("gone");
    const now = look();
    return (before === "0,40,40,1,10" && now === "0,0,0,0,0") || `${before}, then ${now}`;
  });

  // What Supabase makes for a webhook on new sightings: its trigger notes each
  // call, with the time.
  const HOOKS = "create schema supabase_functions; create table supabase_functions.hooks (id bigserial primary key, hook_name text, created_at timestamptz not null default now());";
  // 70 older calls, and the samples Postgres takes of such a table by itself.
  const CALLS = "insert into supabase_functions.hooks (hook_name, created_at) select 'push-sightings', now() - n * interval '7 minutes' from generate_series(1, 70) n; analyze supabase_functions.hooks;";
  const noted = (database) => sql(`select (select count(*) from supabase_functions.hooks),
    (select count(*) from pg_stats where schemaname = 'supabase_functions' and tablename = 'hooks' and attname = 'created_at')`, database);
  sql(`${HOOKS}
       create function supabase_functions.http_request() returns trigger language plpgsql security definer as $do$ begin insert into supabase_functions.hooks (hook_name) values (tg_name); return new; end $do$;
       create trigger "push-sightings" after insert on public.sightings for each row execute function supabase_functions.http_request();`, "ended");
  check("A sighting that has left the map is counted once, by month and result, and deleted with all that belongs to it", () => {
    const me = person("ended", true);
    const [verified, disputed, undecided, live] = Array.from({ length: 4 }, () => post(me, "ended"));
    for (let n = 0; n < 2; n++) {
      vote(person("ended"), verified, "confirm", "ended");
      vote(person("ended"), disputed, "dispute", "ended");
    }
    const photo = reserve(me, verified, "ended");
    sql(`select public.photo_uploaded('${photo}'); insert into storage.objects (bucket_id, name) values ('sighting-photos', '${photo}.jpg');
         insert into public.sighting_translations (sighting_id, language, translated) values ('${undecided}', 'es', 'made up')`, "ended");
    // Posted a minute before and after the new month begins in UTC.
    sql(`update public.sightings set expires_at = now(), created_at = case when id = '${verified}' then timestamptz '2026-11-30 23:59:00+00' else timestamptz '2026-12-01 00:01:00+00' end where id <> '${live}'`, "ended");
    const look = () => sql(`select (select string_agg(concat_ws(' ', month, r.verified, r.disputed, undecided), ', ' order by month) from public.sighting_results r),
      (select string_agg(id::text, ' ') from public.sightings), (select count(*) from public.sighting_votes) + (select count(*) from public.sighting_photos) + (select count(*) from public.sighting_translations),
      (select count(*) from public.sighting_reporters), (select string_agg(n, ' ') from public.photos_to_delete() n),
      (select sightings_posted from public.profiles where id = '${me}'), (select sum(votes_cast) from public.profiles)`, "ended");
    sql(CALLS, "ended");
    const calls = [noted("ended")];
    cleanUp("ended");
    calls.push(noted("ended"));
    sql(CALLS, "ended");
    calls.push(noted("ended"));
    cleanUp("ended");
    if (calls.join() !== "74|1,0|0,70|0" || noted("ended") !== "0|0") return `the webhook's notes of when somebody posted, and samples of them: ${calls.join()}, then ${noted("ended")}`;
    const once = look();
    cleanUp("ended");
    if (look() !== once) return `the second time ${look()}`;
    if (once !== `2026-11-01 1 0 0, 2026-12-01 0 1 1|${live}|0|1|${photo}.jpg|4|4`) return once;
    // And added to what is there already.
    sql(`update public.sightings set expires_at = now(), created_at = '2026-12-31 23:59:00+00' where id = '${live}'`, "ended");
    cleanUp("ended");
    const last = look();
    return last === `2026-11-01 1 0 0, 2026-12-01 0 1 2||0|0|${photo}.jpg|4|4` || last;
  });
  check("...within an hour, also when a run starts late, and so are the photos of a Disputed one", () => {
    const jobs = sql("select string_agg(jobname, ' ' order by jobname) from cron.job where schedule = '0,20,40 * * * *'", "ended");
    return jobs === "purge-disputed-photos purge-expired-links" || `three times an hour: ${jobs || "none"}`;
  });
  check("...and nobody but the SQL editor can read the counts", () => {
    const open = ["anon", "authenticated", "service_role"].filter((role) => !refused(() => sql(`set local role ${role}; select 1 from public.sighting_results`, "ended")));
    return !open.length || open.join();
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
    revoke select on public.sightings, public.sighting_photos from anon, authenticated;
    drop table if exists public.sighting_results;
    delete from cron.job where jobname = 'rewrite-sightings';
    do $do$ declare c text; begin
      for c in select attname from pg_attribute where attrelid = 'public.sightings'::regclass and attnum > 0 and not attisdropped loop
        execute format('alter table public.sightings alter column %I set statistics -1', c);
      end loop;
    end $do$;
    insert into public.sightings (lat, lng, category, description, created_at, expires_at, confirm_count, dispute_count)
    select 39.9 + n * 0.001, -75.1, 'patrol', 'long ago ' || n, now() - n * interval '1 day', now() - n * interval '1 day' + interval '4 hours', n % 3, n % 4 from generate_series(1, 90) n;`;
  const NO_ALERTS = `
    drop table public.push_subscriptions, public.push_vapid_tokens, public.sighting_translations, public.translation_usage;
    drop function public.forget_translations, public.start_translation, public.finish_translation, public.purge_translations cascade;
    delete from cron.job where jobname in ('purge-translations', 'purge-push-subscriptions');`;
  const migration = () => read("migrations/20261229_database_fixes.sql");
  const upkeep = () => read("migrations/20261230_database_upkeep.sql");
  const old = () => read("migrations/20261231_old_sightings.sql");
  // Its last lines, which should all say true.
  const says = (text, database) => sql(text, database).split("\n").at(-1);
  // What the query in docs/database-handoff.md says about a project: 20261116, 20261125, 20261217, 20261221, 20261229, 20261230, 20261231, 20270102.
  const query = readFileSync(new URL("../docs/database-handoff.md", import.meta.url), "utf8").match(/```sql\n(select '20261116[^`]+)```/)[1];
  const files = (database) => sql(query, database).split("\n").map((line) => line.at(-1)).join("");
  const seen = [];
  // The 90 made-up old sightings of OLDER, by the rules of verification_status.
  const COUNTED = Array.from({ length: 90 }, (_, n) => [(n + 1) % 3, (n + 1) % 4]).reduce((sum, [yes, no]) => {
    sum[yes >= 2 && yes >= 2 * no ? 0 : no >= 2 && no > yes ? 1 : 2]++;
    return sum;
  }, [0, 0, 0]).join("|");
  check("The last three migrations, on an older project and run twice, make the same as icepik_schema.sql", () => {
    // icepik_schema.sql has the moderation site, and an older project doesn't.
    sql(read("undo_moderation.sql"), "before");
    sql(OLDER + "analyze public.sightings;", "before");
    sql(read("migrations/20261217_sighting_photos.sql"), "before");
    if (sql(EVERYTHING, "before") === sql(EVERYTHING, "fresh")) return "the older project was no older";
    seen.push(files("before"));
    const said = [migration, migration].map((file) => says(file(), "before"));
    seen.push(files("before"));
    said.push(...[upkeep, upkeep].map((file) => says(file(), "before")));
    if (!said.every((text) => /^(t\|)+t$/.test(text))) return `their last lines say ${said.join(" and ")}`;
    // The last line but one says so when a request may take longer than the
    // clean-up waits.
    sql("alter role authenticated set statement_timeout = '15s'", "before");
    const slower = says(upkeep(), "before");
    sql("alter role authenticated set statement_timeout = '8s'", "before");
    if (slower !== "t|t|t|t|f|t") return `with a longer time limit its last lines say ${slower}`;
    seen.push(files("before"));
    const results = () => sql("select sum(verified), sum(disputed), sum(undecided), (select count(*) from public.sightings), (select count(*) from pg_stats where schemaname = 'public' and tablename = 'sightings' and most_common_vals::text || histogram_bounds::text like '%long ago%') from public.sighting_results", "before");
    // With a webhook that has been noting its calls for a while.
    sql(HOOKS + CALLS, "before");
    const [first, again] = [old, old].map((file) => `${says(file(), "before")} ${results()}`);
    if (first !== `t|t|t|t|t|t|t ${COUNTED}|0|0` || again !== first) return `the old sightings: ${first} and ${again}`;
    if (noted("before") !== "0|0") return `the webhook's notes, and samples of them: ${noted("before")}`;
    // The moderation site came after them.
    copy("today", "before");
    for (let time = 0; time < 2; time++) if (says(newest(), "before") !== "t|t") return `the last lines of the moderation migration say ${says(newest(), "before")}`;
    return differs("before", "fresh");
  });
  check("undo_moderation.sql, run twice, brings back what was there before the moderation migration", () => {
    copy("undone", "before");
    for (let time = 0; time < 2; time++) if (says(read("undo_moderation.sql"), "undone") !== "t") return "its last line doesn't say true";
    return differs("undone", "today");
  });
  check("...and again when the two migrations before them ran again, as the steps say", () => {
    seen.push(files("before"));
    for (const file of ["20261116_recovery_keys.sql", "20261217_sighting_photos.sql"]) {
      sql(read(`migrations/${file}`), "before");
      seen.push(files("before"));
    }
    if (differs("before", "fresh") === true) return "nothing was brought back";
    sql(migration(), "before");
    seen.push(files("before"));
    sql(upkeep(), "before");
    sql(old(), "before");
    sql(newest(), "before");
    return differs("before", "fresh");
  });
  check("Without alerts and translations, which they don't need, they run too, twice", () => {
    sql(OLDER + NO_ALERTS, "bare");
    sql(read("migrations/20261217_sighting_photos.sql"), "bare");
    for (const file of [migration, migration, upkeep, upkeep, old, old]) sql(file(), "bare");
    seen.push(files("bare"));
    return true;
  });
  check("The query in docs/database-handoff.md says which files a project has", () => seen.join() === "ttttffff,tttttfff,ttttttff,tttttttt,ttfttttt,ttttffff,tttttfff,tftftttf" || seen.join());
  check("Where a migration before them is missing, they stop before they change anything", () => {
    const wrong = [];
    for (const [missing, file, runs = migration] of [
      ["drop table public.sighting_photos cascade", "20261217"],
      ["drop table public.recovery_keys cascade", "20261116"],
      ["create or replace function public.delete_my_account() returns void language sql as 'select null::void'", "20261217"],
      ["drop function public.request_photo_purge", "20261217"],
      ["drop function public.signed_in_with_password_recently", "20261116"],
      ["drop table public.sightings cascade", "icepik_schema.sql"],
      ["select 1", "20261229", upkeep],
      ["create or replace function public.purge_expired_links() returns void language sql as 'select null::void'", "20261230", old],
      ["create or replace function public.purge_expired_links() returns void language sql as 'select null::void'", "20261231", newest],
      ["select 1", "20261221", newest],
    ]) {
      copy("missing", "bare");
      sql(OLDER + missing, "missing");
      const before = sql(EVERYTHING, "missing");
      try {
        sql(runs(), "missing");
        wrong.push(`${file}: it ran`);
      } catch (error) {
        if (!error.message.includes("Stopped before changing anything") || !error.message.includes(file)) wrong.push(error.message);
      }
      if (sql(EVERYTHING, "missing") !== before) wrong.push(`${file}: it changed something`);
      execFileSync(program("dropdb"), ["-h", dir, "-U", "postgres", "missing"], options);
    }
    return !wrong.length || wrong.join(" | ");
  });

  check("The moderation migration runs after the schema, and again, and only the owner can use what it makes", () => {
    copy("moderation");
    const wrong = [];
    for (let time = 0; time < 2; time++) {
      const said = sql(read("migrations/20270102_moderation.sql"), "moderation");
      if (said !== "t|t") wrong.push(`its last lines say ${said}`);
    }
    for (const role of ["anon", "authenticated", "service_role"])
      for (const what of ["bytes_to_number('')", "signature_is_right('', '', '')"])
        try {
          sql(`set local role ${role}; select moderation.${what};`, "moderation");
          wrong.push(`${role} can call ${what}`);
        } catch (error) {
          if (!error.message.includes("permission denied")) wrong.push(error.message);
        }
    return !wrong.length || wrong.join(" | ");
  });
  check("A passkey's signature counts only if it is right, and a damaged one or a broken key is a no, not an error", () => {
    const wrong = sql(SIGNATURES, "moderation");
    return !wrong || wrong;
  });

  if (args.moderation !== "") await moderation();

  check("The photo migration runs after the schema, and again", () => {
    for (let time = 0; time < 2; time++) sql(read("migrations/20261217_sighting_photos.sql"));
    return true;
  });

  check("Two confirmations make a sighting Verified, two disputes Disputed", () => {
    sql(`set session_replication_role = replica;
         insert into public.sightings (lat, lng, category, description, confirm_count, dispute_count, expires_at)
         select 39.95, -75.16, 'patrol', 'votes', c, d, now() + interval '1 hour'
         from (values (0, 0), (1, 0), (2, 0), (0, 1), (0, 2)) votes (c, d);`);
    const counts = sql("select string_agg(verification_status, ' ' order by confirm_count, dispute_count) from public.sightings where description = 'votes'");
    return counts === "unverified unverified disputed unverified verified" || counts;
  });
  check("Anyone can read the photos of a sighting on the map, but not of a Disputed or an expired one", () => {
    sql(`insert into public.sighting_photos (sighting_id, position, width, height, ready)
         select id, 1, 100, 100, true from public.sightings where description = 'votes';
         update public.sightings set expires_at = now() - interval '1 minute' where verification_status = 'verified';`);
    const seen = ["anon", "authenticated"].map((role) =>
      sql(`set local role ${role}; select string_agg(s.verification_status, ' ' order by s.verification_status) from public.sighting_photos p join public.sightings s on s.id = p.sighting_id;`),
    );
    return seen.every((s) => s === "unverified unverified unverified") || seen.join(" | ");
  });
} finally {
  try {
    execFileSync(program("pg_ctl"), ["-D", data, "-m", "immediate", "-w", "stop"], { ...options, stdio: "ignore" });
  } catch {}
  rmSync(dir, { recursive: true, force: true });
}
summary(["checks", "passed", "failed"], [passed + failures.length, passed, failures.length], failures);
process.exit(failures.length ? 1 : 0);
