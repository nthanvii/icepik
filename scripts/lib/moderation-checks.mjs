// The checks of the moderation site's database, for scripts/sql-check.mjs:
// what a visitor, an account, a moderator and the owner can do there, and what
// a copy of the database says about people afterwards. Everybody and
// everything in them is made up, and nothing leaves this machine.
//
//   await moderationChecks(tools, pattern)   tools: what sql-check.mjs uses
//                                            itself; pattern: only the checks
//                                            whose name fits
//
// Each check makes the reports and moderators it needs, so that it also works
// alone.
import { createHash, createHmac, generateKeyPairSync, randomBytes, sign } from "node:crypto";

const DB = "mod";
const ADDRESS = "https://site.example";
const hash = (what) => createHash("sha256").update(what).digest();

// Supabase's Vault, pg_net and the parts of pg_cron that only this uses.
// net.sent keeps every message that would leave.
const SUPABASE_TOO = `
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
create table cron.job_run_details (jobid bigint, runid bigserial, command text, status text, start_time timestamptz, end_time timestamptz);
`;

// A phone that makes and uses passkeys. wrong: what it does differently from a
// real one.
function phone(address = ADDRESS) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { x, y } = publicKey.export({ format: "jwk" });
  const answer = (type, question, extra, wrong) => {
    const client = Buffer.from(
      wrong.client ?? JSON.stringify({ type: wrong.type ?? type, challenge: wrong.challenge ?? question, origin: wrong.origin ?? address, crossOrigin: wrong.crossOrigin ?? false }),
    );
    const flags = wrong.flags ?? (type === "webauthn.create" ? 0x45 : 0x05);
    const device = Buffer.concat([hash(wrong.domain ?? new URL(address).hostname), Buffer.from([flags, 0, 0, 0, 0]), extra]);
    return { client: client.toString("base64url"), device: device.toString("base64url"), signed: Buffer.concat([device, hash(client)]) };
  };
  return {
    make(question, wrong = {}) {
      const point = wrong.point ?? Buffer.concat([Buffer.from(x, "base64url"), Buffer.from(y, "base64url")]);
      const key = Buffer.concat([Buffer.from(wrong.algorithm ?? "a5010203262001215820", "hex"), point.subarray(0, 32), Buffer.from("225820", "hex"), point.subarray(32)]);
      const id = randomBytes(20);
      const { client, device } = answer("webauthn.create", question, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, key, wrong.after ?? Buffer.alloc(0)]), wrong);
      return [client, device, null];
    },
    touch(question, wrong = {}) {
      const { client, device, signed } = answer("webauthn.get", question, Buffer.alloc(0), wrong);
      return [client, device, sign("sha256", wrong.signed ?? signed, privateKey).toString("base64url")];
    },
  };
}

export async function moderationChecks({ sql, copy, read, check: note, together, person, seed, program, dir, data, options, run, asPerson }, pattern) {
  const q = (value) =>
    value === null || value === undefined ? "null" : typeof value === "object" ? `'${JSON.stringify(value).replaceAll("'", "''")}'` : `'${String(value).replaceAll("'", "''")}'`;
  const db = (text) => sql(text, DB);
  // Every answer the site got, to search them all at the end.
  const answers = [];
  const call = (name, ...args) => `select public.${name}(${args.map(q).join(", ")})`;
  const ask = (name, ...args) => {
    const said = db(`set local role anon; ${call(name, ...args)}`);
    answers.push(said);
    return said ? JSON.parse(said) : null;
  };
  const table = (text) => JSON.parse(db(`select coalesce(json_agg(t), '[]') from (${text}) t`));

  const check = async (name, act) => {
    if (pattern && !pattern.test(name)) return;
    let said;
    try {
      said = await act();
    } catch (error) {
      said = error.message;
    }
    note(name, () => said);
  };
  // true, or what isn't as it should be.
  const all = (facts) => {
    const wrong = Object.entries(facts).filter(([, ok]) => ok !== true).map(([what, ok]) => `${what}: ${typeof ok === "object" ? JSON.stringify(ok) : ok}`);
    return !wrong.length || wrong.join(" | ");
  };
  const says = (answer, code) => answer?.ok === false && answer.code === code ? true : answer;
  const fails = (act, text) => {
    try {
      const said = act();
      return `it worked: ${JSON.stringify(said)}`;
    } catch (error) {
      return error.message.includes(text) || error.message;
    }
  };

  copy(DB, "fresh");
  db(SUPABASE_TOO);
  if (run) db(run);

  // --- The site and its moderators --------------------------------------
  const keys = Object.fromEntries(table(`select * from moderation.set_up('${ADDRESS}')`).map((row) => [row.key_for.split(":")[0], row.secret]));
  const SITE = keys["the moderation site"];
  const MARKER = keys.ICEPik;
  const question = (session, action, handle, choices, site = SITE) => ask("mod_challenge", site, session, action, handle, choices);
  const challenge = (...what) => question(...what).challenge;
  const login = (who, wrong = {}, given = {}) => {
    const asked = given.challenge ?? challenge(null, "login");
    return ask("mod_login", given.site ?? SITE, given.name ?? who.login_name, given.password ?? who.password, asked, ...(given.answer ?? who.phone.touch(asked, wrong)), null);
  };
  const setup = (who, wrong = {}, given = {}) => {
    const asked = given.challenge ?? challenge(null, "setup");
    return ask("mod_login", given.site ?? SITE, given.name ?? who.login_name, given.password ?? who.password, asked, ...(given.answer ?? who.phone.make(asked, wrong)), given.code ?? who.setup_code);
  };
  let names = 0;
  const added = (name = `Mod ${++names}`) => ({ name, phone: phone(), ...table(`select * from moderation.add_moderator('${name}')`)[0] });
  const enter = (who) => {
    const said = login(who);
    if (!said.ok) throw new Error(`${who.name} can't log in: ${JSON.stringify(said)}`);
    return Object.assign(who, { session: said.session, lock: said.lock_key, said });
  };
  const moderator = (name) => {
    const who = added(name);
    const said = setup(who);
    if (!said.ok) throw new Error(`no passkey: ${JSON.stringify(said)}`);
    return enter(who);
  };
  const act = (who, action, handle, choices = {}, wrong = {}) => {
    const asked = wrong.question ?? challenge(who.session, action, handle, choices);
    return ask("mod_act", SITE, who.session, action, handle, choices, asked, ...(wrong.answer ?? who.phone.touch(asked, wrong)));
  };

  // --- 1. Tables, rights and the owner's functions ------------------------
  await check("Moderation: nobody but the owner has any right on the private schema, its tables or its functions", () => {
    const roles = "unnest(array['public', 'anon', 'authenticated', 'service_role']) r";
    return all({
      schema: db("select count(*) from unnest(array['anon', 'authenticated', 'service_role']) r where has_schema_privilege(r, 'moderation', 'usage') or has_schema_privilege(r, 'moderation', 'create')") === "0",
      tables: db(`select coalesce(string_agg(c.relname || ' ' || r, ', '), '') from pg_class c, ${roles} where c.relnamespace = 'moderation'::regnamespace and c.relkind = 'r'
        and (exists (select 1 from aclexplode(c.relacl) a where a.grantee = case when r = 'public' then 0 else (select oid from pg_roles where rolname = r) end))`) === "" || "open",
      closed: db("select bool_and(relrowsecurity) from pg_class where relnamespace = 'moderation'::regnamespace and relkind = 'r'") === "t",
      functions: db(`select coalesce(string_agg(p.proname || ' ' || r, ', '), '') from pg_proc p, ${roles} where p.pronamespace = 'moderation'::regnamespace
        and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee = case when r = 'public' then 0 else (select oid from pg_roles where rolname = r) end))`) || true,
      // Tried out, not only read: also reading and changing the log.
      tried: ["anon", "authenticated", "service_role"].flatMap((role) =>
        ["select * from moderation.log", "delete from moderation.log", "update moderation.log set moderator = 'x'", "select * from moderation.blocks", "select * from moderation.overview()", "select moderation.unlock()", "select moderation.lock()", "select moderation.add_moderator('x')", "select moderation.set_up('https://x.example')"]
          .filter((what) => fails(() => db(`set local role ${role}; ${what}`), "permission denied") !== true)
          .map((what) => `${role} ${what}`)).join() || true,
    });
  });
  await check("Moderation: no table keeps samples, and the live channel tells of removed reports", () =>
    all({
      samples: db("select string_agg(a.attrelid::regclass || '.' || a.attname, ', ') from pg_attribute a join pg_class t on t.oid = a.attrelid where t.relkind = 'r' and a.attnum > 0 and not a.attisdropped and a.attstattarget is distinct from 0 and (t.relnamespace = 'moderation'::regnamespace or t.oid = 'public.map_removals'::regclass or (t.oid = 'public.sightings'::regclass and a.attname = 'hidden'))") || true,
      channel: db("select string_agg(tablename, ' ' order by tablename) from pg_publication_tables where pubname = 'supabase_realtime'") === "map_removals sightings",
      empty: db("set local role anon; select count(*) from public.map_removals") === "0",
      closed: ["anon", "authenticated", "service_role"].every((role) => fails(() => db(`set local role ${role}; insert into public.map_removals values (gen_random_uuid())`), "permission denied") === true),
    }));
  await check("Moderation: a hidden report can't be read, nor its photos or those that were taken off", () => {
    const [off, bare, plain] = [seed(DB), seed(DB), seed(DB)];
    db(`insert into public.sighting_photos (sighting_id, position, width, height, ready) select id, 1, 9, 9, true from public.sightings where id in ('${off}', '${bare}', '${plain}');
        update public.sightings set hidden = 2 where id = '${off}'; update public.sightings set hidden = 1 where id = '${bare}'`);
    const sees = (role) => db(`set local role ${role}; select (select string_agg(id::text, ' ' order by id) from public.sightings where id in ('${off}', '${bare}', '${plain}')) || ';' || (select string_agg(sighting_id::text, ' ') from public.sighting_photos where sighting_id in ('${off}', '${bare}', '${plain}'))`);
    const wanted = `${[bare, plain].sort().join(" ")};${plain}`;
    return all({ visitor: sees("anon") === wanted, account: sees("authenticated") === wanted });
  });
  await check("Moderation: an account can't post a report that is hidden from the start", () => {
    const me = person(DB);
    return db(asPerson(me, "insert into public.sightings (lat, lng, category, hidden) values (39.95, -75.16, 'patrol', 1) returning hidden")) === "0" || "it kept its own";
  });
  await check("Moderation: the owner's functions show each secret once and keep only hashes", () => {
    const who = added();
    const row = table(`select * from moderation.moderators where name = '${who.name}'`)[0];
    const kept = JSON.stringify(row).toLowerCase();
    const plain = (text) => text.replaceAll("-", "").toLowerCase();
    db(`insert into moderation.requests (sighting_id, what, reason, asked_by) values ('${seed(DB)}', 'hide', 'not_true', '${who.name}')`);
    const again = table(`select * from moderation.new_passkey('${who.name}')`)[0];
    const facts = {
      password: /^([0-9a-f]{4}-){7}[0-9a-f]{4}$/.test(who.password) || who.password,
      name: /^[a-z2-9]{4}-[a-z2-9]{4}$/.test(who.login_name) || who.login_name,
      code: /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(who.setup_code) || who.setup_code,
      hashes: !kept.includes(plain(who.password)) && !kept.includes(plain(who.setup_code)),
      hours: Math.abs(new Date(who.setup_code_works_until) - Date.now() - 48 * 3600e3) < 60e3,
      twice: fails(() => db(`select * from moderation.add_moderator('${who.name.toUpperCase()}')`), "with this name already"),
      another: again.setup_code !== who.setup_code,
      unknown: ["new_passkey", "remove_moderator"].every((what) => fails(() => db(`select moderation.${what}('Nobody')`), "no moderator with this name") === true),
      keys: /^[0-9a-f]{64}$/.test(SITE) && /^[0-9a-f]{64}$/.test(MARKER) && SITE !== MARKER && !db("select * from moderation.settings").includes(SITE),
      address: ["http://site.example", "https://site.example/path", "site.example", ""].every((what) => fails(() => db(`select moderation.set_up('${what}')`), "whole address") === true),
    };
    db(`select moderation.remove_moderator('${who.name}')`);
    facts.gone = db(`select (select count(*) from moderation.moderators where name = '${who.name}') + (select count(*) from moderation.requests where asked_by = '${who.name}')`) === "0";
    return all(facts);
  });

  return { answers };
}
