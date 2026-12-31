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
import { execFile, execFileSync } from "node:child_process";
import { createHash, createHmac, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadSender } from "./sender.mjs";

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
    return ask("mod_login", "site" in given ? given.site : SITE, given.name ?? who.login_name, given.password ?? who.password, asked, ...(given.answer ?? who.phone.touch(asked, wrong)), null);
  };
  const setup = (who, wrong = {}, given = {}) => {
    const asked = given.challenge ?? challenge(null, "setup");
    return ask("mod_login", given.site ?? SITE, given.name ?? who.login_name, given.password ?? who.password, asked, ...(given.answer ?? who.phone.make(asked, wrong)), given.code ?? who.setup_code);
  };
  // As if nobody had logged in wrongly lately.
  const calm = () => db("update moderation.settings set wrong_logins = '{}'");
  let names = 0;
  const added = (name = `Mod ${++names}`) => ({ name, phone: phone(), ...table(`select * from moderation.add_moderator('${name}')`)[0] });
  const enter = (who) => {
    const said = login(who);
    if (!said.ok) throw new Error(`${who.name} can't log in: ${JSON.stringify(said)}`);
    return Object.assign(who, { session: said.session, lock: said.lock_key, said });
  };
  const moderator = (name) => {
    calm();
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

  // --- 2. Login, sessions and the lock ------------------------------------
  // A question as the database made it some time ago.
  const older = (seconds, session, action, handle, choices) =>
    db(`select moderation.question(now() - interval '${seconds} seconds', ${[session, action, handle, choices].map(q).join(", ")})`);
  const ago = (who, column, span) => db(`update moderation.sessions set ${column} = now() - interval '${span}' where moderator = '${who.name}' and token_hash is not null`);
  const sent = () => table("select body::text as body, url from net.sent order by id").map((row) => row.body);
  db("select vault.create_secret('https://hooks.slack.com/services/made/up', 'icepik_moderation_messages_url')");
  const random = () => randomBytes(32).toString("base64url");

  await check("Moderation: only the site may call its functions, and only with its key", () => {
    const names = ["mod_challenge", "mod_login", "mod_alive", "mod_read", "mod_act", "mod_end"];
    const who = moderator();
    const key = random();
    const closed = (site) => [
      ask("mod_challenge", site, null, "login", null, null),
      login(who, {}, { site, challenge: older(1, null, "login", null, null) }),
      ask("mod_alive", site, who.session),
      ask("mod_end", site, who.session, who.lock, true),
      ...(db("select to_regproc('public.mod_act') is not null") === "t"
        ? [ask("mod_read", site, who.session, "reports"), ask("mod_act", site, who.session, "open", "x", {}, "x", "x", "x", "x")]
        : []),
    ];
    return all({
      roles: db(`select coalesce(string_agg(p.proname || ' ' || r, ', '), '') from pg_proc p, unnest(array['public', 'authenticated', 'service_role']) r
        where p.pronamespace = 'public'::regnamespace and p.proname in ('${names.join("', '")}') and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee = case when r = 'public' then 0 else (select oid from pg_roles where rolname = r) end))`) || true,
      without: [null, "", key, SITE.slice(1)].every((site) => closed(site).every((said) => says(said, "closed") === true)),
      stillThere: ask("mod_alive", SITE, who.session).ok,
      unlocked: db("select locked from moderation.settings") === "f",
    });
  });
  await check("Moderation: a new passkey has to come from this site, for this question, from a checked person, on the right curve", () => {
    calm();
    const who = added();
    const point = Buffer.concat([randomBytes(32), randomBytes(32)]);
    const wrong = {
      type: { type: "webauthn.get" }, challenge: { challenge: random() }, address: { origin: "https://site.example.org" }, port: { origin: `${ADDRESS}:8443` }, frame: { crossOrigin: true },
      domain: { domain: "example" }, nobody: { flags: 0x44 }, unchecked: { flags: 0x41 }, noKey: { flags: 0x05 }, more: { after: Buffer.from([0]) }, curve: { point }, zeros: { point: Buffer.alloc(64) },
      algorithm: { algorithm: "a5010203272001215820" }, noJson: { client: "{" }, noObject: { client: "[]" },
    };
    const facts = {};
    for (const [name, how] of Object.entries(wrong)) {
      calm();
      facts[name] = says(setup(who, how), "login");
    }
    calm();
    facts.code = says(setup(who, {}, { code: "aaaa-aaaa" }), "login");
    facts.password = says(setup(who, {}, { password: added().password }), "login");
    facts.stale = says(setup(who, {}, { challenge: older(121, null, "setup", null, null) }), "stale");
    facts.other = says(setup(who, {}, { challenge: older(1, null, "login", null, null) }), "stale");
    calm();
    facts.none = db(`select passkey is null from moderation.moderators where name = '${who.name}'`) === "t";
    const said = setup(who);
    facts.right = JSON.stringify(said) === '{"ok": true, "setup": true}'.replaceAll(" ", "") || said;
    facts.once = says(setup(who), "login");
    facts.message = sent().at(-1)?.includes(`${who.name} has set up a passkey`) || sent().at(-1);
    const late = added();
    db(`update moderation.moderators set setup_until = now() where name = '${late.name}'`);
    facts.late = says(setup(late), "login");
    // As long names and extensions make it: still right.
    const long = added();
    facts.extension = setup(long, { flags: 0xc5, after: Buffer.from("a16b6372656450726f7465637402", "hex") }).ok;
    return all(facts);
  });
  await check("Moderation: a new passkey opens nothing until somebody has logged in with it, and else ends with the setup code", () => {
    calm();
    const [ana, ben] = [added(), added()];
    for (const who of [ana, ben]) setup(who);
    const facts = { none: db(`select count(*) from moderation.sessions where moderator in ('${ana.name}', '${ben.name}')`) === "0", open: db(`select bool_or(passkey_confirmed) from moderation.moderators where name in ('${ana.name}', '${ben.name}')`) === "f" };
    facts.first = login(ana).ok;
    db(`update moderation.moderators set setup_until = now() - interval '1 second' where name in ('${ana.name}', '${ben.name}') and setup_until is not null`);
    facts.confirmed = login(ana).ok;
    facts.expired = says(login(ben), "login");
    return all(facts);
  });
  await check("Moderation: a login needs the name, the password and the passkey, and says the same whatever is wrong", () => {
    calm();
    const who = moderator();
    const other = moderator();
    const wrong = {
      name: login(who, {}, { name: "aaaa-aaaa" }), password: login(who, {}, { password: other.password }), noPassword: login(who, {}, { password: "" }),
      phone: login({ ...who, phone: other.phone }), signature: login(who, { signed: Buffer.from("something else") }),
      type: login(who, { type: "webauthn.create" }), challenge: login(who, { challenge: random() }), address: login(who, { origin: "https://evil.example" }), domain: login(who, { domain: "evil.example" }),
      nobody: login(who, { flags: 4 }), unchecked: login(who, { flags: 1 }), frame: login(who, { crossOrigin: true }), empty: login(who, {}, { answer: ["", "", ""] }), nothing: login(who, {}, { answer: [null, null, null] }),
    };
    const facts = Object.fromEntries(Object.entries(wrong).map(([name, said]) => [name, JSON.stringify(said) === '{"ok":false,"code":"slow","wait":10}' ? true : JSON.stringify(said) === '{"ok":false,"code":"login"}' || said]));
    // Again without the waiting, so that each is really looked at.
    for (const how of [{ signed: Buffer.from("something else") }, { type: "webauthn.create" }, { challenge: random() }, { origin: "https://evil.example" }, { domain: "evil.example" }, { flags: 4 }, { flags: 1 }, { crossOrigin: true }]) {
      calm();
      facts[JSON.stringify(how)] = says(login(who, how), "login");
    }
    calm();
    facts.otherPhone = says(login({ ...who, phone: other.phone }), "login");
    facts.otherPassword = says(login(who, {}, { password: other.password }), "login");
    calm();
    facts.typed = login(who, {}, { name: who.login_name.toUpperCase().replace("-", " "), password: who.password.toUpperCase() }).ok;
    return all(facts);
  });
  await check("Moderation: a question for the passkey works for 2 minutes, once, and only for what it was made for", () => {
    calm();
    const who = moderator();
    const [first, second] = [older(20, null, "login"), older(10, null, "login")];
    const facts = {
      stale: says(login(who, {}, { challenge: older(121, null, "login") }), "stale"),
      madeUp: says(login(who, {}, { challenge: random() }), "stale"),
      changed: says(login(who, {}, { challenge: first.slice(0, -2) + (first.endsWith("AA") ? "BB" : "AA") }), "stale"),
      setup: says(login(who, {}, { challenge: older(1, null, "setup") }), "stale"),
    };
    db(`update moderation.moderators set last_touch = null where name = '${who.name}'`);
    facts.right = login(who, {}, { challenge: second }).ok;
    facts.twice = says(login(who, {}, { challenge: second }), "login");
    facts.olderThanThat = says(login(who, {}, { challenge: first }), "login");
    return all(facts);
  });
  await check("Moderation: after 5 wrong logins in 10 minutes every login waits 10 seconds, whatever the name, and nobody is locked out", async () => {
    calm();
    const who = moderator();
    const facts = { before: question(null, "login").wait === 0 };
    for (let n = 0; n < 5; n++) login(who, {}, { name: "aaaa-aaaa" });
    facts.wait = question(null, "login").wait === 10;
    facts.young = says(login(who), "slow");
    facts.youngToo = says(login(who, {}, { challenge: older(9, null, "login") }), "slow");
    db(`update moderation.moderators set last_touch = null where name = '${who.name}'`);
    facts.old = login(who, {}, { challenge: older(11, null, "login") }).ok;
    db("update moderation.settings set wrong_logins[1] = now() - interval '601 seconds'");
    facts.over = question(null, "login").wait === 0;
    // 20 at the same moment: 5 are looked at.
    calm();
    const asked = Array.from({ length: 20 }, () => challenge(null, "login"));
    await Promise.all(asked.map((one) => together(`set local role anon; ${call("mod_login", SITE, who.login_name, "wrong", one, null, null, null, null)}`, DB)));
    facts.together = db(`select wrong_in_a_row from moderation.moderators where name = '${who.name}'`) === "5" || db(`select wrong_in_a_row from moderation.moderators where name = '${who.name}'`);
    return all(facts);
  });
  await check("Moderation: the owner gets one message after 5 wrong logins in a row for one moderator", () => {
    const who = moderator();
    const about = () => sent().filter((text) => text.includes(who.name) && text.includes("5 times in a row")).length;
    const seen = [];
    for (let n = 0; n < 7; n++) {
      calm();
      if (n === 4) seen.push(about());
      login(who, {}, { password: "wrong" });
    }
    seen.push(about());
    calm();
    enter(who);
    return all({ once: seen.join() === "0,1" || seen.join(), again: db(`select wrong_in_a_row from moderation.moderators where name = '${who.name}'`) === "0" });
  });
  await check("Moderation: a new login ends the old session, and a session ends after 2 minutes of silence, 10 without use and 4 hours", () => {
    calm();
    const who = moderator();
    const old = who.session;
    const alive = (session = who.session) => ask("mod_alive", SITE, session);
    const facts = { open: alive().ok, idle: alive().idle > 590 && alive().ends > 14390 };
    enter(who);
    facts.old = says(alive(old), "session");
    facts.new = alive().ok;
    facts.last = Math.abs(new Date(who.said.last_login) - Date.now()) < 60e3 || who.said;
    ago(who, "seen_at", "119 seconds");
    facts.quiet = alive().ok;
    ago(who, "seen_at", "121 seconds");
    facts.silent = says(alive(), "session");
    enter(who);
    ago(who, "used_at", "9 minutes 55 seconds");
    alive();
    facts.signIsNoUse = alive().idle < 10;
    ago(who, "used_at", "601 seconds");
    facts.unused = says(alive(), "session");
    enter(who);
    ago(who, "started_at", "4 hours 1 second");
    facts.long = says(alive(), "session");
    enter(who);
    facts.random = says(alive(random()), "session");
    facts.nothing = [null, "", "x".repeat(5000)].every((session) => says(alive(session), "session") === true);
    facts.hashes = !db("select * from moderation.sessions").includes(Buffer.from(who.session, "base64url").toString("hex")) && !db("select * from moderation.sessions").includes(who.session);
    facts.out = ask("mod_end", SITE, who.session, null, false).ok;
    facts.ended = says(alive(), "session");
    enter(who);
    db(`select moderation.new_passkey('${who.name}')`);
    facts.newPasskey = says(alive(), "session");
    const gone = moderator();
    db(`select moderation.remove_moderator('${gone.name}')`);
    calm();
    facts.removed = says(alive(gone.session), "session");
    facts.removedLogin = says(login(gone), "login");
    facts.removedLock = says(ask("mod_end", SITE, gone.session, gone.lock, true), "session");
    return all(facts);
  });
  await check("Moderation: the lock ends every session, refuses every login, and works after the session has ended, until the owner unlocks", () => {
    calm();
    const [ana, ben] = [moderator(), moderator()];
    const locked = () => db("select locked from moderation.settings");
    const facts = { out: ask("mod_end", SITE, ana.session, null, false).ok && locked() === "f" };
    facts.wrongKey = says(ask("mod_end", SITE, null, random(), true), "session");
    facts.onlyLocks = says(ask("mod_alive", SITE, ana.lock), "session");
    facts.lockKey = ask("mod_end", SITE, ana.session, ana.lock, true).ok && locked() === "t";
    facts.message = sent().at(-1)?.includes(`${ana.name} has locked the moderation site`) || sent().at(-1);
    facts.log = db(`select count(*) from moderation.log where moderator = '${ana.name}' and action = 'lock'`) === "1";
    facts.sessions = db("select count(*) from moderation.sessions where token_hash is not null or secret is not null") === "0";
    facts.alive = says(ask("mod_alive", SITE, ben.session), "closed");
    facts.challenge = says(question(null, "login"), "closed");
    facts.login = says(login(ben, {}, { challenge: older(1, null, "login") }), "closed");
    facts.again = ask("mod_end", SITE, null, ben.lock, true).ok && sent().filter((text) => text.includes("has locked")).length === 1;
    db("select moderation.unlock()");
    facts.unlocked = locked() === "f";
    facts.oldSession = says(ask("mod_alive", SITE, ben.session), "session");
    facts.oldKey = says(ask("mod_end", SITE, null, ben.lock, true), "session");
    enter(ben);
    facts.bySession = ask("mod_end", SITE, ben.session, null, true).ok && locked() === "t";
    db("select moderation.unlock()");
    enter(ben);
    // A thief logs in: the key of the session that this ended still locks.
    const mine = ben.lock;
    enter(ben);
    db(`update moderation.sessions set started_at = now() - interval '4 hours 1 second' where lock_hash = '\\x${hash(mine).toString("hex")}'`);
    facts.tooOld = says(ask("mod_end", SITE, null, mine, true), "session");
    db(`update moderation.sessions set started_at = now() - interval '3 hours' where lock_hash = '\\x${hash(mine).toString("hex")}'`);
    facts.thief = ask("mod_end", SITE, null, mine, true).ok && locked() === "t";
    db("select moderation.unlock()");
    db("select moderation.lock()");
    facts.owner = says(question(null, "login"), "closed");
    db("select moderation.unlock()");
    return all(facts);
  });
  // Everything that the site keeps about moderators, and what was sent.
  const kept = () =>
    db(`select (select json_agg(m order by m.name) from moderation.moderators m) || '|' || coalesce((select json_agg(s order by s.id) from moderation.sessions s)::text, '')
      || '|' || (select count(*) from moderation.log) || '|' || (select count(*) from net.sent) || '|' || (select row(s.locked, s.site_key_hash, s.address) from moderation.settings s)`);
  const counted = () => db("select cardinality(wrong_logins) || ' ' || coalesce(wrong_logins[cardinality(wrong_logins)]::text, '') from moderation.settings");
  const CLOSED = '{"ok":false,"code":"closed"}';
  const whileLocked = async (act) => {
    db("select moderation.lock()");
    try {
      return await act();
    } finally {
      db("select moderation.unlock()");
    }
  };
  // The same as ask(), beside others.
  const askBeside = (...what) =>
    new Promise((go, stop) =>
      execFile(program("psql"), ["-h", dir, "-U", "postgres", "-d", DB, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "--single-transaction", "-c", `set local role anon; ${call(...what)}`], { ...options, stdio: undefined, encoding: "utf8" },
        (error, said) => (error ? stop(error) : go(JSON.parse(said)))));
  // Waits until the database has such a lock.
  const locks = async (which) => {
    for (let n = 0; n < 200; n++) {
      if (db(`select count(*) from pg_locks where ${which}`) !== "0") return;
      await new Promise((go) => setTimeout(go, 10));
    }
    throw new Error(`no lock: ${which}`);
  };
  await check("Moderation: a locked site counts wrong logins and makes them wait like an open one, and says the same to made-up, too old and too young questions", async () => {
    const [who, other] = [moderator(), moderator()];
    const fresh = added();
    // Each step with its answer and how many wrong logins are counted then.
    const story = () => {
      calm();
      db(`update moderation.moderators set last_touch = null where name = '${who.name}'`);
      const said = [];
      const step = (name, answer) => said.push(`${name}: ${JSON.stringify(answer)} ${counted().split(" ")[0]}`);
      const asks = (action) => {
        const { challenge: made, ...rest } = question(null, action);
        step(`question for ${action}`, { ...rest, length: made?.length, now: Boolean(made) && Math.abs(Number(Buffer.from(made, "base64url").readBigInt64BE()) / 1000 - Date.now()) < 5e3 });
      };
      for (const action of ["login", "setup"]) asks(action);
      for (let n = 0; n < 6; n++) step("made up", login(who, {}, { challenge: random() }));
      step("made up, 56 bytes", login(who, {}, { challenge: randomBytes(56).toString("base64url") }));
      step("changed", login(who, {}, { challenge: older(1, null, "login").slice(0, -4) + "AAAA" }));
      step("too old", login(who, {}, { challenge: older(121, null, "login") }));
      step("for a setup", login(who, {}, { challenge: older(1, null, "setup") }));
      step("setup, made up", setup(fresh, {}, { challenge: random() }));
      step("setup, for a login", setup(fresh, {}, { challenge: older(1, null, "login") }));
      // With real questions, as the site gives them.
      step("name", login(who, {}, { name: "aaaa-aaaa" }));
      step("password", login(who, {}, { password: other.password }));
      step("passkey", login({ ...who, phone: other.phone }));
      step("setup code", setup(fresh, {}, { code: "aaaa-aaaa" }));
      asks("login");
      step("new passkey", setup(fresh, { origin: "https://evil.example" }));
      for (const action of ["login", "setup"]) asks(action);
      const before = counted();
      step("too young", login(who, {}, { name: "aaaa-aaaa" }));
      step("too young, all right", login(who));
      step("9 seconds", login(who, {}, { challenge: older(9, null, "login") }));
      step("setup, too young", setup(fresh));
      step("the too young aren't counted", counted() === before);
      step("11 seconds", login(who, {}, { password: "wrong", challenge: older(11, null, "login") }));
      step("the newest is counted", counted() !== before);
      step("still made up", login(who, {}, { challenge: random() }));
      db("update moderation.settings set wrong_logins[1] = now() - interval '601 seconds'");
      asks("login");
      calm();
      return said;
    };
    const open = story();
    const locked = await whileLocked(story);
    // The refusals of a locked site have their own code, and nothing else of their own.
    const asOpen = open.map((line) => line.replace(/^(question.*)\{"ok":true/, '$1{"ok":false,"code":"closed"').replace('"code":"login"', '"code":"closed"'));
    const codes = (lines) => lines.map((line) => line.match(/"code":"(\w+)"/)?.[1] ?? "-").join(" ");
    return all({
      open: codes(open) === "- - stale stale stale stale stale stale stale stale stale stale stale stale login login login login - login - - slow slow slow slow - login - stale -" || codes(open),
      counts: open.map((line) => line.split(" ").at(-1)).join("") === "0000000000000012344555555555555" || open.map((line) => line.split(" ").at(-1)).join(""),
      waits: open.filter((line) => line.includes('"wait":10')).length === 6 && open.filter((line) => line.includes('"wait":0')).length === 4,
      questions: open.filter((line) => line.includes('"length":75,"now":true')).length === 6,
      same: asOpen.join("\n") === locked.join("\n") || locked.filter((line, n) => line !== asOpen[n]),
    });
  });
  await check("Moderation: of 20 wrong logins at the same moment 5 are looked at, on a locked site as on an open one", async () => {
    const many = async () => {
      calm();
      const asked = Array.from({ length: 20 }, () => challenge(null, "login"));
      // The count can't be changed until all of them are there.
      const holding = together("select from moderation.settings for update; select pg_sleep(1.5)", DB);
      await locks("relation = 'moderation.settings'::regclass and mode = 'RowShareLock'");
      const said = await Promise.all(asked.map((one) => askBeside("mod_login", SITE, "aaaa-aaaa", "wrong", one, null, null, null, null)));
      await holding;
      const codes = said.map((one) => one.code).sort();
      return `${codes.join(" ")} ${counted().split(" ")[0]} ${question(null, "login").wait}`;
    };
    const open = await many();
    const locked = await whileLocked(many);
    calm();
    const wanted = (code) => `${[...Array(5).fill(code), ...Array(15).fill("slow")].join(" ")} 5 10`;
    return all({ open: open === wanted("login") || open, locked: locked === wanted("closed") || locked });
  });
  await check("Moderation: a locked site refuses a right login and a right setup too, and that changes nothing: they work once it is open", async () => {
    const [ana, ben] = [moderator(), added()];
    const cat = added();
    setup(cat);
    const facts = {};
    const again = {};
    await whileLocked(() => {
      // With a session as if the lock had forgotten it.
      db(`insert into moderation.sessions (moderator, token_hash, secret, seen_at, used_at) values ('${ana.name}', '\\x${hash(random()).toString("hex")}', '\\x00', now(), now())`);
      calm();
      const before = kept();
      const refused = (name, act, who, action) => {
        again[name] = () => act(who, {}, { challenge: asked });
        const asked = challenge(null, action);
        const said = JSON.stringify(again[name]());
        facts[name] = said === CLOSED || said;
        facts[`${name}, changes`] = kept() === before || "something changed";
      };
      refused("login", login, ana, "login");
      refused("first login", login, cat, "login");
      refused("setup", setup, ben, "setup");
      facts.counted = counted() === "0" || counted();
    });
    for (const [name, act] of Object.entries(again)) facts[`${name}, open again`] = act().ok;
    return all(facts);
  });
  await check("Moderation: wrong logins on a locked site send no message and leave the count for it alone, so that it comes later", async () => {
    const who = moderator();
    const about = () => sent().filter((text) => text.includes(who.name) && text.includes("5 times in a row")).length;
    const wrong = () => {
      calm();
      return login(who, {}, { password: "wrong" });
    };
    for (let n = 0; n < 4; n++) wrong();
    const facts = {};
    await whileLocked(() => {
      const before = kept();
      facts.refused = [1, 2, 3].every(() => JSON.stringify(wrong()) === CLOSED);
      facts.counted = counted().startsWith("1 ");
      facts.nothingElse = kept() === before || "something changed";
    });
    facts.none = about() === 0;
    wrong();
    facts.later = about() === 1;
    calm();
    return all(facts);
  });
  await check("Moderation: a login that waits its turn while the site gets locked is refused", async () => {
    calm();
    const who = moderator();
    const asked = challenge(null, "login");
    const holding = together("select pg_advisory_xact_lock(hashtext('icepik moderation login')); select pg_sleep(2)", DB);
    await locks("locktype = 'advisory' and granted");
    const waiting = askBeside("mod_login", SITE, who.login_name, who.password, asked, ...who.phone.touch(asked), null);
    await locks("locktype = 'advisory' and not granted");
    return whileLocked(async () => {
      const said = JSON.stringify(await waiting);
      await holding;
      return all({ refused: said === CLOSED || said, session: db("select count(*) from moderation.sessions where token_hash is not null") === "0" });
    });
  });
  await check("Moderation: with a wrong key, and for anything but a login, a locked site says only that it is closed, and nothing is counted", async () => {
    const who = moderator();
    const story = (keys) =>
      keys.flatMap((site) => [
        ...["login", "setup", "block", null].map((action) => question(null, action, null, null, site)),
        login(who, {}, { site, password: "wrong", challenge: older(1, null, "login") }),
        login(who, {}, { site, challenge: older(1, null, "login") }),
        login(who, {}, { site, challenge: random() }),
        ask("mod_login", site, who.login_name, who.password, older(1, null, "setup"), "x", "x", null, "aaaa-aaaa"),
      ]);
    const only = (said) => said.every((one) => JSON.stringify(one) === CLOSED) || said;
    const wrongKeys = [null, "", random(), SITE.slice(1)];
    calm();
    const facts = { open: only(story(wrongKeys)), openCounted: counted() === "0" };
    await whileLocked(() => {
      const before = kept();
      facts.locked = only(story(wrongKeys));
      // As many wrong logins as it takes: the wait isn't told either.
      db("update moderation.settings set wrong_logins = array_fill(now(), array[5])");
      facts.lockedWaiting = only(story(wrongKeys));
      calm();
      facts.others = only(["block", "open", "", "Login", null].map((action) => question(who.session, action, "x", {})));
      facts.lockedCounted = counted() === "0";
      facts.nothingElse = kept() === before || "something changed";
      // Without the key in the Vault: as on an open site.
      db("alter view vault.decrypted_secrets rename to away");
      try {
        const said = ["login", "setup"].map((action) => JSON.stringify(question(null, action))).join();
        facts.vault = said === '{"ok":false,"code":"unavailable"},{"ok":false,"code":"unavailable"}' || said;
        facts.vaultWrongKey = only([question(null, "login", null, null, random())]);
      } finally {
        db("alter view vault.away rename to decrypted_secrets");
      }
    });
    return all(facts);
  });
  await check("Moderation: messages work for Slack and for Discord, and without an address nothing is sent", () => {
    const last = () => sent().at(-1);
    const address = (to) => db(`update vault.secrets set secret = ${q(to)} where name = 'icepik_moderation_messages_url'`);
    const tell = () => db("select moderation.tell('Hello')");
    tell();
    const facts = { slack: last() === '{"text": "Hello"}' || last() };
    address("https://discord.com/api/webhooks/1/made-up");
    tell();
    facts.discord = JSON.parse(last()).content === "Hello" || last();
    const count = sent().length;
    address("http://hooks.slack.com/insecure");
    tell();
    address(null);
    tell();
    facts.none = sent().length === count;
    address("https://hooks.slack.com/services/made/up");
    return all(facts);
  });

  // --- 3. The lists, and the account behind a report ----------------------
  // A report of somebody, or of nobody. more: what the owner changes in it.
  const report = (who, text = null, more = "") => {
    const values = `(39.95 + random() * 0.01, -75.16, 'raid', ${q(text)}, '1234 Market St & 52nd St')`;
    const insert = `insert into public.sightings (lat, lng, category, description, location_label) values ${values} returning id`;
    const id = who ? db(asPerson(who, insert)) : db(insert);
    // Not over the hour's limit of posts, and picked only by a check that says so.
    if (who) db(`update public.profiles set post_limit_count = 0 where id = '${who}'`);
    db(`delete from moderation.picks where sighting_id = '${id}'; ${more && `update public.sightings set ${more} where id = '${id}'`}`);
    return id;
  };
  const photo = (id, position = 1) => db(`insert into public.sighting_photos (sighting_id, position, width, height, ready) values ('${id}', ${position}, 9, 9, true) returning id`);
  const aged = (who, days, posted) => db(`update public.profiles set created_at = now() - interval '${days} days', sightings_posted = ${posted} where id = '${who}'`);
  const clear = () => db("delete from public.sightings; delete from moderation.log; delete from moderation.blocks; update moderation.settings set wrong_logins = '{}'");
  const list = (who, name) => {
    const said = ask("mod_read", SITE, who.session, name);
    if (!said.ok) throw new Error(`${name}: ${JSON.stringify(said)}`);
    return said;
  };
  // A report in the lists, found by its text.
  const shown = (who, text) => {
    const said = list(who, "reports");
    return [...said.first, ...said.others].find((one) => one.text === text);
  };
  // From the list, or from the list of blocks if a block has hidden it.
  const opened = (who, text, reason = "not_true") =>
    act(who, "open", (shown(who, text) ?? list(who, "blocks").blocks.map((one) => one.report).find((one) => one?.text === text)).handle, { reason });

  await check("Moderation: the list has every report on the map, with what the map shows, and no id or exact place", () => {
    clear();
    const ana = moderator();
    const me = person(DB, true);
    const live = report(me, "At the corner, two cars", "agent_count = 2, vehicle_count = 1, confirm_count = 1, created_at = now() - interval '12 minutes 30 seconds'");
    photo(live);
    report(null, "Not live any more", "expires_at = now()");
    report(null, "Hidden before", "hidden = 2");
    const twice = report(null, "Two said yes to it", "confirm_count = 2");
    const said = list(ana, "reports");
    const one = said.others.find((r) => r.text === "At the corner, two cars");
    const { photos, ...rest } = one;
    delete rest.handle;
    return all({
      two: said.first.length + said.others.length === 2,
      seen: JSON.stringify(Object.entries(rest).sort()) === JSON.stringify(Object.entries({ kind: "raid", place: "Market St & 52nd St", minutes: 12, text: "At the corner, two cars", agents: 2, vehicles: 1, yes: 1, no: 0, status: "unverified", taken_off: false, needs_second: false, can_open: true, asked: false, disputed: false, same_text: false }).sort()) || rest,
      photo: photos.length === 1,
      second: said.others.find((r) => r.text === "Two said yes to it").needs_second,
      noId: ![me, live, twice].some((id) => JSON.stringify(said).includes(id)) && !/"(id|lat|lng|created_at|expires_at)"/.test(JSON.stringify(said)),
      new: said.new === false,
      unknown: says(ask("mod_read", SITE, ana.session, "log"), "input"),
    });
  });
  await check("Moderation: a report has another handle in every view, and a handle works only in its session and for its use", () => {
    clear();
    const [ana, ben] = [moderator(), moderator()];
    const id = report(person(DB), "The one report here");
    photo(id);
    const [a, b] = [shown(ana, "The one report here"), shown(ana, "The one report here")];
    const other = shown(ben, "The one report here");
    const open = (who, handle) => act(who, "open", handle, { reason: "not_true" });
    const facts = {
      different: a.handle !== b.handle && a.photos[0] !== b.photos[0] && !a.handle.startsWith(b.handle.slice(0, 8)),
      sameSession: open(ana, a.handle).ok && open(ana, b.handle).ok,
      otherSession: says(open(ana, other.handle), "gone"),
      otherUse: says(open(ana, a.photos[0]), "gone"),
      changed: says(open(ana, `${a.handle.slice(0, -4)}AAAA`), "gone"),
      madeUp: ["", "x", id, null].every((handle) => says(open(ana, handle), "gone") === true),
    };
    enter(ana);
    facts.newSession = says(open(ana, a.handle), "gone");
    return all(facts);
  });
  await check("Moderation: disputed reports and later copies of a text come first and say why, picked ones come without a label", () => {
    clear();
    const ana = moderator();
    report(null, "Nothing special about this", "created_at = now() - interval '1 minute'");
    report(null, "They are at every door", "created_at = now() - interval '30 minutes'");
    report(null, "  they ARE at every\n door ", "created_at = now() - interval '20 minutes'");
    report(null, "Too short", "created_at = now() - interval '9 minutes'");
    report(null, "Too short", "created_at = now() - interval '8 minutes'");
    report(null, "Doubted by many people", "dispute_count = 2");
    const pick = report(null, "Picked for no reason");
    db(`insert into moderation.picks values ('${pick}')`);
    const said = list(ana, "reports");
    const text = (one) => `${one.text.trim().slice(0, 9)}${one.disputed ? " D" : ""}${one.same_text ? " S" : ""}`;
    return all({
      first: said.first.map(text).join() === "Doubted b D,they ARE  S,Picked fo" || said.first.map(text).join(),
      others: said.others.map(text).sort().join() === "Nothing s,They are ,Too short,Too short" || said.others.map(text).join(),
    });
  });
  await check("Moderation: whether a report is picked is decided once, at random or for one of a busy account, and a mistake there stops no post", () => {
    clear();
    const insert = "insert into public.sightings (lat, lng, category) select 39.95, -75.16, 'patrol' from generate_series(1, 800)";
    db(insert);
    const count = Number(db("select count(*) from moderation.picks"));
    const facts = { eighth: (count > 60 && count < 145) || count };
    // Busy accounts: with one that was picked at random they get no second one.
    const busy = [];
    for (let n = 0; n < 12; n++) {
      const who = person(DB);
      for (let post = 0; post < 4; post++) db(asPerson(who, "insert into public.sightings (lat, lng, category) values (39.95, -75.16, 'patrol')"));
      busy.push(db(`select string_agg(case when p.sighting_id is null then '-' else 'x' end, '' order by s.created_at) from public.sighting_reporters r join public.sightings s on s.id = r.sighting_id left join moderation.picks p on p.sighting_id = s.id where r.reporter_id = '${who}'`));
    }
    facts.busy = (busy.every((marks) => marks.includes("x")) && busy.filter((marks) => marks === "--x-").length >= 4) || busy.join(" ");
    const slow = person(DB);
    db("alter table moderation.picks rename to away");
    facts.broken = Boolean(db(asPerson(slow, "insert into public.sightings (lat, lng, category) values (39.95, -75.16, 'patrol') returning id")));
    db("alter table moderation.away rename to picks");
    return all(facts);
  });
  await check("Moderation: the account behind a report shows ranges, and up to 5 others without time or place, the same ones for everybody", () => {
    clear();
    const [ana, ben] = [moderator(), moderator()];
    const who = person(DB);
    const about = (said) => (({ live, posted, age, block_needs_second }) => [live, posted, age, block_needs_second].join())(said.account);
    report(who, "The first of eight reports");
    aged(who, 0, 1);
    const facts = { new: about(opened(ana, "The first of eight reports")) === "1,<5,<day,false" || "new" };
    for (let n = 2; n <= 5; n++) report(who, `Number ${n} of eight reports`);
    db(`update public.sightings set dispute_count = 2 where description like 'Number 2%'`);
    aged(who, 3, 5);
    facts.five = about(opened(ana, "The first of eight reports")) === "2-5,5-20,<week,false" || about(opened(ana, "The first of eight reports"));
    for (let n = 6; n <= 8; n++) report(who, `Number ${n} of eight reports`);
    const other = report(person(DB), "From somebody else here");
    photo(other);
    db(`update public.sightings set dispute_count = 2 where description like 'Number%'`);
    aged(who, 8, 21);
    db("delete from moderation.log");
    const [a, b] = [opened(ana, "The first of eight reports"), opened(ben, "The first of eight reports")];
    facts.many = about(a) === ">5,>20,older,true" || about(a);
    aged(who, 8, 20);
    facts.twenty = about(opened(ana, "The first of eight reports")) === ">5,5-20,older,false";
    aged(who, 6, 21);
    facts.week = about(opened(ana, "The first of eight reports")) === ">5,>20,<week,false";
    const texts = (said) => said.account.others.map((one) => one.text);
    // Five of the account's eight. Four, if the one that was opened is among them.
    const five = db(`select string_agg(description, ',') from (select s.description from public.sightings s join public.sighting_reporters r on r.sighting_id = s.id where r.reporter_id = '${who}' order by moderation.code('other', s.id::text), s.id limit 5) t`).split(",");
    facts.others = five.length === 5 && [...texts(a)].sort().join() === five.filter((text) => text !== "The first of eight reports").sort().join() && texts(a).every((text) => /^Number \d of eight reports$/.test(text));
    facts.same = [...texts(a)].sort().join() === [...texts(b)].sort().join() || `${texts(a)} and ${texts(b)}`;
    facts.keys = a.account.others.every((one) => Object.keys(one).sort().join() === "handle,kind,photos,text");
    // In random order: 8 times the same one happens once in 120^7.
    db("delete from moderation.log");
    db("update moderation.limits set an_hour = 100, a_day = 100 where what = 'open'");
    const seen = Array.from({ length: 8 }, () => opened(ana, "The first of eight reports"));
    db("update moderation.limits set an_hour = 5, a_day = 15 where what = 'open'");
    facts.order = new Set(seen.map((said) => texts(said).join())).size > 1;
    facts.cases = new Set(seen.map((said) => said.account.case_number)).size > 1 && seen.every((said) => said.account.case_number >= 1000 && said.account.case_number <= 9999);
    facts.nothingElse = Object.keys(a.account).sort().join() === "age,block_needs_second,case,case_number,gone,live,others,posted" || Object.keys(a.account).sort().join();
    facts.log = db(`select string_agg(distinct concat_ws(' ', moderator, action, reason, hour = date_trunc('hour', now())), ', ') from moderation.log where action = 'open'`) === `${ana.name} open not_true t`;
    db(`delete from auth.users where id = '${who}'; delete from moderation.log`);
    const gone = opened(ana, "The first of eight reports");
    facts.gone = JSON.stringify(gone.account) === '{"gone":true}' || gone;
    return all(facts);
  });
  await check("Moderation: nothing about disputed reports is in an account: its answer is the same with none and with all of them", () => {
    clear();
    const ana = moderator();
    const who = person(DB);
    report(who, "The one that is opened");
    report(who, "The other one of these two");
    const facts = () => {
      const { case: handle, case_number: number, ...rest } = opened(ana, "The one that is opened").account;
      // Handles are other ones every time.
      return handle && number && JSON.stringify(rest, (name, value) => (name === "handle" ? Boolean(value) : value));
    };
    const before = facts();
    db("update public.sightings set dispute_count = 2");
    const after = facts();
    if (before !== after || /disput/.test(after)) return `${before} and ${after}`;
    // And the notice doesn't say that moderators see it.
    return all(
      Object.fromEntries(
        ["en", "es", "id"].map((lang) => {
          const said = JSON.parse(readFileSync(new URL(`../../messages/${lang}.json`, import.meta.url), "utf8"))["policy.privacy.moderators"];
          return [lang, !/disput|dudas|diragukan/i.test(said) || said];
        }),
      ),
    );
  });
  await check("Moderation: an account is shown up to 4 hours after the report was posted, an older one is refused and doesn't count", () => {
    clear();
    const ana = moderator();
    const id = report(person(DB), "A report that gets older");
    const aged = (time) => db(`update public.sightings set created_at = now() - interval '${time}', expires_at = now() + interval '2 hours' where id = '${id}'`);
    const left = () => list(ana, "reports").left.open;
    const noted = () => Number(db("select count(*) from moderation.log where action = 'open'"));
    const facts = { new: shown(ana, "A report that gets older").can_open === true };
    aged("3 hours 59 minutes");
    facts.within = shown(ana, "A report that gets older").can_open === true && opened(ana, "A report that gets older").ok === true && left() === 4;
    const early = shown(ana, "A report that gets older").handle;
    aged("4 hours 1 second");
    facts.offered = shown(ana, "A report that gets older").can_open === false;
    // Also with a handle from a list that was loaded before.
    for (const handle of [early, shown(ana, "A report that gets older").handle]) facts[`refused ${handle === early}`] = says(act(ana, "open", handle, { reason: "not_true" }), "too_old");
    facts.free = (left() === 4 && noted() === 1) || `${left()} left, ${noted()} noted`;
    // Confirming keeps the report on the map, but doesn't make it younger.
    db(`insert into public.sighting_votes (sighting_id, voter_id, vote) values ('${id}', '${person(DB)}', 'confirm')`);
    facts.confirmed = says(act(ana, "open", early, { reason: "not_true" }), "too_old");
    facts.hide = act(ana, "hide", early, { reason: "not_true" }).ok;
    return all(facts);
  });
  await check("Moderation: the other reports of an account are only those posted within 4 hours of the one that is opened", () => {
    clear();
    const ana = moderator();
    const who = person(DB);
    const ages = { "Opened, two hours old now": "2 hours", "Almost four hours before it": "5 hours 59 minutes", "More than four hours before": "6 hours 1 minute", "Posted after it, just now": "0 hours" };
    const ids = Object.entries(ages).map(([text, age]) => report(who, text, `created_at = now() - interval '${age}', expires_at = now() + interval '2 hours'`));
    const others = (said) => said.account.others.map((one) => one.text).sort().join();
    const said = opened(ana, "Opened, two hours old now");
    const facts = { near: others(said) === "Almost four hours before it,Posted after it, just now" || others(said), all: said.account.live === "2-5" };
    const newest = opened(ana, "Posted after it, just now");
    facts.newest = others(newest) === "Opened, two hours old now" || others(newest);
    // Never more than from the same five, whichever report is opened.
    db(`delete from public.sightings where id <> '${ids[0]}'`);
    for (let n = 1; n <= 9; n++) report(who, `Report ${n} of nine more`, `created_at = now() - interval '${n % 2 ? "1 hour" : "9 hours"}', expires_at = now() + interval '2 hours'`);
    const five = db(`select string_agg(description, ';') from (select s.description from public.sightings s order by moderation.code('other', s.id::text), s.id limit 5) t`).split(";");
    const seen = opened(ana, "Opened, two hours old now").account.others.map((one) => one.text);
    const near = five.filter((text) => /Report [13579] /.test(text));
    facts.five = seen.sort().join() === near.sort().join() || `${seen} and ${near}`;
    return all(facts);
  });
  await check("Moderation: a case that is open and a request that waits go on working after the 4 hours", () => {
    clear();
    const [ana, ben] = [moderator(), moderator()];
    const older = () => db("update public.sightings set created_at = now() - interval '5 hours', expires_at = now() + interval '2 hours'");
    const why = { reason: "threat" };
    const [short, long] = [person(DB), person(DB)];
    report(short, "Blocked from an open case");
    report(long, "Asked for by one, agreed late");
    aged(long, 20, 30);
    const cases = ["Blocked from an open case", "Asked for by one, agreed late"].map((text) => opened(ana, text).account.case);
    older();
    const facts = {
      block: act(ana, "block", cases[0], { ...why, days: 7 }).ok,
      ask: act(ana, "delete", cases[1], why).asked === true,
    };
    const { request } = list(ben, "waiting");
    facts.waits = (request?.what === "delete" && request.report.can_open === false) || request;
    facts.notSeen = says(act(ben, "open", request.report.handle, why), "too_old");
    facts.yes = act(ben, "yes", request.handle).ok;
    facts.both = db("select string_agg((until - moderation.today())::text || waits, ',' order by until) from moderation.blocks where code is not null") === "8false,31true" || db("select string_agg((until - moderation.today())::text || waits, ',' order by until) from moderation.blocks where code is not null");
    return all(facts);
  });
  await check("Moderation: opening an account needs a reason and a touch of the passkey for exactly that, and works once", () => {
    clear();
    const ana = moderator();
    const other = moderator();
    report(person(DB), "The report to be opened");
    report(person(DB), "Another report for this");
    const handle = shown(ana, "The report to be opened").handle;
    const another = shown(ana, "Another report for this").handle;
    const why = { reason: "threat" };
    const asked = (...what) => challenge(ana.session, ...what);
    const facts = {
      noReason: says(act(ana, "open", handle, {}), "input"),
      badReason: says(act(ana, "open", handle, { reason: "because" }), "input"),
      more: says(act(ana, "open", handle, { ...why, days: 30 }), "input"),
      unknown: says(act(ana, "read", handle, {}), "input"),
    };
    for (const [name, question] of Object.entries({
      otherReport: asked("open", another, why), otherReason: asked("open", handle, { reason: "not_true" }), otherAction: asked("hide", handle, why),
      otherSession: challenge(other.session, "open", handle, why), noSession: challenge(null, "open", handle, why), login: challenge(null, "login"), old: older(121, ana.session, "open", handle, why), madeUp: random(),
    }))
      facts[name] = says(act(ana, "open", handle, why, { question }), "passkey");
    facts.none = says(act(ana, "open", handle, why, { answer: [null, null, null] }), "passkey");
    for (const [name, how] of Object.entries({ signed: { signed: Buffer.from("x") }, type: { type: "webauthn.create" }, challenge: { challenge: random() }, address: { origin: "https://evil.example" }, domain: { domain: "evil.example" }, unchecked: { flags: 1 }, nobody: { flags: 4 } }))
      facts[`wrong ${name}`] = says(act(ana, "open", handle, why, how), "passkey");
    facts.otherPhone = says(act({ ...ana, phone: other.phone }, "open", handle, why), "passkey");
    facts.nothingYet = db("select count(*) from moderation.log where action = 'open'") === "0";
    const [first, second] = [older(20, ana.session, "open", handle, why), older(10, ana.session, "open", handle, why)];
    db("update moderation.moderators set last_touch = null");
    facts.right = act(ana, "open", handle, why, { question: second }).ok;
    facts.twice = says(act(ana, "open", handle, why, { question: second }), "passkey");
    facts.olderOne = says(act(ana, "open", handle, why, { question: first }), "passkey");
    ago(ana, "used_at", "601 seconds");
    facts.ended = says(act(ana, "open", handle, why), "session") === true && says(ask("mod_read", SITE, ana.session, "reports"), "session") === true;
    enter(ana);
    ago(ana, "used_at", "500 seconds");
    list(ana, "reports");
    facts.use = ask("mod_alive", SITE, ana.session).idle > 590;
    return all(facts);
  });
  await check("Moderation: only the photo function gets a photo's file, for a live session and a photo that a moderator may see", () => {
    clear();
    const [ana, ben] = [moderator(), moderator()];
    const id = report(person(DB), "A report with a photo");
    const file = photo(id);
    const file2 = photo(id, 2);
    const get = (who, handle, site = SITE, role = "service_role") => JSON.parse(db(`set local role ${role}; ${call("mod_photo", site, who.session, handle)}`));
    const handle = shown(ana, "A report with a photo").photos[0];
    const facts = {
      right: get(ana, handle).name === `${file}.jpg`,
      visitor: ["anon", "authenticated"].every((role) => fails(() => get(ana, handle, SITE, role), "permission denied") === true),
      siteKey: says(get(ana, handle, "x"), "closed"),
      other: says(get(ben, handle), "gone"),
      report: says(get(ana, shown(ana, "A report with a photo").handle), "gone"),
    };
    db(`update public.sightings set dispute_count = 2 where id = '${id}'`);
    facts.disputed = says(get(ana, handle), "gone") === true && shown(ana, "A report with a photo").photos.length === 0;
    db(`update public.sightings set dispute_count = 0 where id = '${id}'; update public.sighting_photos set ready = false where id = '${file}'`);
    facts.sending = says(get(ana, handle), "gone") === true && shown(ana, "A report with a photo").photos.length === 1;
    db(`update public.sighting_photos set ready = true where id = '${file}'; update public.sightings set expires_at = now() where id = '${id}'`);
    facts.expired = says(get(ana, handle), "gone");
    ago(ana, "used_at", "601 seconds");
    facts.ended = says(get(ana, handle), "session");
    return all({ ...facts, two: file !== file2 });
  });
  await check("Moderation: moderators see who else is logged in", () => {
    clear();
    db("delete from moderation.sessions");
    const [ana, ben, cy] = [moderator(), moderator(), moderator()];
    ago(cy, "seen_at", "3 minutes");
    return JSON.stringify(list(ana, "reports").here) === JSON.stringify([ben.name]) || list(ana, "reports").here;
  });

  // --- 4. Hiding, requests, limits, the log and messages --------------------
  const listed = (who, text) => list(who, "hidden").hidden.find((one) => one.text === text);
  // The one request that waits for somebody.
  const waiting = (who) => list(who, "waiting").request;
  const hide = (who, text, more = {}, reason = "not_true") => act(who, "hide", shown(who, text).handle, { reason, ...more });
  const row = (id) => table(`select hidden, description, photo_count, confirm_count from public.sightings where id = '${id}'`)[0];
  const onMap = (id, role = "anon") => db(`set local role ${role}; select count(*) from public.sightings where id = '${id}'`) === "1";
  // In the order of writing, as each call is a transaction of its own. Not by the
  // place on disk: after a vacuum a new row can take the place of an old one.
  const log = () => db("select coalesce(string_agg(concat_ws(' ', moderator, action, reason), ', ' order by age(xmin) desc), '') from moderation.log where action not in ('passkey', 'wrong_logins', 'lock')");
  const confirmed = (text, more = "") => report(person(DB), text, `confirm_count = 2${more}`);
  const done = (said, what) => (said?.ok === true && said.done === what) || said;

  await check("Moderation: one moderator hides a report, everybody's map loses it, and one restores it whole without new alerts", () => {
    clear();
    const [ana, ben] = [moderator(), moderator()];
    const me = person(DB);
    const id = report(me, "Nobody is there at all", "confirm_count = 1, dispute_count = 1");
    photo(id);
    db(`insert into public.sighting_translations values ('${id}', 'es', 'made up', null)`);
    // What leaves the empty table: a trigger sees both, as the live channel does.
    db(`create table if not exists public.told (what text, id uuid);
        create or replace function public.tell_removal() returns trigger language plpgsql security definer as $$ begin insert into public.told values (tg_op, coalesce(new.sighting_id, old.sighting_id)); return null; end $$;
        create or replace trigger tell after insert or delete on public.map_removals for each row execute function public.tell_removal()`);
    const facts = { done: done(hide(ana, "Nobody is there at all"), "hidden"), level: row(id).hidden === 2 };
    facts.map = !onMap(id) && !onMap(id, "authenticated") && !shown(ana, "Nobody is there at all");
    facts.photo = db(`set local role anon; select count(*) from public.sighting_photos where sighting_id = '${id}'`) === "0";
    facts.told = db(`select string_agg(what, ' ') from public.told where id = '${id}'`) === "INSERT DELETE" && db("select count(*) from public.map_removals") === "0";
    facts.translations = db(`select count(*) from public.sighting_translations where sighting_id = '${id}'`) === "0";
    const one = listed(ben, "Nobody is there at all");
    facts.listed = (JSON.stringify([one.moderators, one.reason, one.taken_off, one.restore_needs_second, one.photos.length]) === JSON.stringify([[ana.name], "not_true", false, false, 1]) && /:00:00/.test(one.hour)) || one;
    facts.twice = says(act(ana, "hide", listed(ana, "Nobody is there at all").handle, { reason: "threat" }), "gone");
    facts.back = done(act(ben, "restore", one.handle), "restored");
    const after = row(id);
    facts.whole = (after.hidden === 0 && after.description === "Nobody is there at all" && after.photo_count === 1 && onMap(id)) || after;
    facts.empty = list(ana, "hidden").hidden.length === 0;
    facts.again = says(act(ben, "restore", shown(ben, "Nobody is there at all").handle), "gone");
    facts.log = log() === `${ana.name} hide not_true, ${ben.name} restore not_true` || log();
    facts.nothing = !/sighting|report_id/.test(db("select string_agg(column_name, ' ') from information_schema.columns where table_schema = 'moderation' and table_name = 'log'"));
    db("drop trigger tell on public.map_removals");
    return all(facts);
  });
  await check("Moderation: nobody can vote on a hidden report, add a photo to it or have it translated", () => {
    clear();
    const ana = moderator();
    const me = person(DB, true);
    const id = report(me, "To be hidden in a moment", "lat = 39.95, lng = -75.16");
    const other = report(me, "Without its text, on the map", "lat = 39.95, lng = -75.16, confirm_count = 2");
    const vote = (target) => db(asPerson(person(DB), `select id from public.vote_on_sighting('${target}', 'confirm', 39.95, -75.16)`));
    const add = (target) => db(asPerson(me, `select public.reserve_sighting_photo('${target}', 9, 9)`));
    const translate = (target) => db(`select state from public.start_translation('${target}', 'es', 1000)`);
    // One photo is on its way while the text and photos go.
    const late = add(other);
    const facts = { before: Boolean(vote(id)) && Boolean(add(id)) && translate(id) === "ask" };
    done(hide(ana, "To be hidden in a moment"), "hidden");
    facts.vote = fails(() => vote(id), "This sighting no longer exists.");
    facts.sameAsDeleted = fails(() => vote("00000000-0000-4000-8000-000000000000"), "This sighting no longer exists.");
    facts.photo = fails(() => add(id), "You can only add photos to a report you just posted.");
    facts.translation = translate(id) === "gone";
    done(hide(ana, "Without its text, on the map", { take_off: true }), "asked");
    facts.level1 = row(other).hidden === 1 || row(other);
    facts.level1photo = fails(() => add(other), "You can only add photos to a report you just posted.");
    db(`select public.photo_uploaded('${late}')`);
    facts.lateOne = row(other).photo_count === 0 || row(other);
    facts.level1translation = translate(other) === "gone";
    facts.level1vote = Boolean(vote(other)) && row(other).confirm_count === 3;
    return all(facts);
  });
  await check("Moderation: a confirmed report goes only when two agree, and one can take off its text and photos at once", () => {
    clear();
    const [ana, ben, cy] = [moderator(), moderator(), moderator()];
    const id = confirmed("The man in number 14 called");
    photo(id);
    db(`update public.sightings set photo_count = 1 where id = '${id}'; insert into public.sighting_translations values ('${id}', 'es', 'made up', null)`);
    const facts = { asked: done(hide(ana, "The man in number 14 called", {}, "shows_who"), "asked") };
    facts.still = JSON.stringify(row(id)) === JSON.stringify({ hidden: 0, description: "The man in number 14 called", photo_count: 1, confirm_count: 2 }) || row(id);
    facts.mine = shown(ana, "The man in number 14 called").asked && !shown(ben, "The man in number 14 called").asked;
    facts.twice = says(hide(ana, "The man in number 14 called"), "own");
    facts.takeOff = done(hide(ana, "The man in number 14 called", { take_off: true }, "shows_who"), "asked");
    facts.off = JSON.stringify(row(id)) === JSON.stringify({ hidden: 1, description: null, photo_count: 0, confirm_count: 2 }) || row(id);
    facts.map = onMap(id) && db(`set local role anon; select count(*) from public.sighting_photos where sighting_id = '${id}'`) === "0" && !db(`select description from moderation.hidden where sighting_id = '${id}'`) === false;
    facts.translations = db(`select count(*) from public.sighting_translations where sighting_id = '${id}'`) === "0";
    const kept = listed(ben, "The man in number 14 called");
    facts.listed = (kept.taken_off && !kept.restore_needs_second && kept.photos.length === 1) || kept;
    facts.new = list(ben, "reports").new && !list(ana, "reports").new && !waiting(ana);
    const asked = waiting(ben);
    facts.request = (asked.what === "hide" && asked.reason === "shows_who" && asked.report.text === "The man in number 14 called" && asked.report.photos.length === 1) || asked;
    facts.silent = !JSON.stringify(asked).includes(ana.name) && Object.keys(asked).sort().join() === "days,handle,reason,report,what";
    // Ana can't agree to it herself, also not with a handle of her own.
    const secret = db(`select secret from moderation.sessions where moderator = '${ana.name}' and token_hash is not null`);
    const own = db(`select moderation.handle('${secret}', 'request', (select id from moderation.requests))`);
    facts.own = says(act(ana, "yes", own), "own") === true && says(act(ana, "no", own), "own") === true;
    facts.no = done(act(cy, "no", waiting(cy).handle), "refused");
    facts.onlyForCy = !waiting(cy) && Boolean(waiting(ben)) && row(id).hidden === 1;
    facts.yes = done(act(ben, "yes", waiting(ben).handle), "hidden");
    facts.gone = row(id).hidden === 2 && !onMap(id) && db("select count(*) from moderation.requests") === "0";
    // And back only by two.
    const both = listed(ana, "The man in number 14 called");
    facts.both = (both.moderators.join() === `${ana.name},${ben.name}` && both.restore_needs_second && both.reason === "shows_who") || both;
    facts.askBack = done(act(ana, "restore", both.handle), "asked");
    facts.notYet = row(id).hidden === 2 && listed(ana, "The man in number 14 called").asked;
    facts.askTwice = says(act(ana, "restore", listed(ana, "The man in number 14 called").handle), "own");
    facts.what = waiting(cy).what === "restore" && waiting(cy).reason === "shows_who";
    facts.back = done(act(cy, "yes", waiting(cy).handle), "restored");
    facts.whole = JSON.stringify(row(id)) === JSON.stringify({ hidden: 0, description: "The man in number 14 called", photo_count: 1, confirm_count: 2 }) || row(id);
    facts.log = log() === `${ana.name} ask_hide shows_who, ${ana.name} ask_hide shows_who, ${cy.name} no hide shows_who, ${ben.name} yes hide shows_who, ${ana.name} restore asked shows_who, ${cy.name} yes restore shows_who` || log();
    return all(facts);
  });
  await check("Moderation: two who ask for the same without knowing of each other have agreed, and the numbers count when it happens", () => {
    clear();
    const [ana, ben, cy] = [moderator(), moderator(), moderator()];
    const id = confirmed("Both of us think it is wrong");
    hide(ana, "Both of us think it is wrong");
    act(cy, "no", waiting(cy).handle);
    const facts = { agreed: done(hide(ben, "Both of us think it is wrong", {}, "threat"), "hidden"), off: row(id).hidden === 2 };
    act(ana, "restore", listed(ana, "Both of us think it is wrong").handle);
    facts.back = done(act(ben, "restore", listed(ben, "Both of us think it is wrong").handle), "restored") === true && row(id).hidden === 0;
    facts.log = log() === `${ana.name} ask_hide not_true, ${cy.name} no hide not_true, ${ben.name} ask_hide agreed threat, ${ana.name} restore asked not_true, ${ben.name} restore agreed not_true` || log();
    // The second yes arrives while the page still says that one is enough.
    const second = report(person(DB), "One yes when it was opened", "confirm_count = 1");
    const handle = shown(ana, "One yes when it was opened").handle;
    db(`update public.sightings set confirm_count = 2 where id = '${second}'`);
    facts.late = done(act(ana, "hide", handle, { reason: "not_true" }), "asked") === true && row(second).hidden === 0;
    // Disputed afterwards: it still takes two.
    db(`update public.sightings set dispute_count = 9 where id = '${second}'`);
    facts.disputed = says(hide(ana, "One yes when it was opened"), "own") === true && shown(ana, "One yes when it was opened").needs_second;
    db(`update public.sightings set expires_at = now() where id = '${second}'`);
    facts.expired = says(act(ana, "hide", handle, { reason: "not_true" }), "gone") === true && !waiting(ben);
    // A request of somebody who is no moderator any more goes too.
    confirmed("Asked by somebody who left");
    const leaves = moderator();
    hide(leaves, "Asked by somebody who left");
    facts.waits = Boolean(waiting(ben));
    db(`select moderation.remove_moderator('${leaves.name}')`);
    facts.left = !waiting(ben);
    return all(facts);
  });
  await check("Moderation: each limit counts this hour and the one before, and a day, and the owner hears of it once", () => {
    clear();
    const ana = moderator();
    const before = sent().length;
    const facts = { left: JSON.stringify(list(ana, "reports").left) === JSON.stringify(JSON.parse('{"no":10,"yes":5,"hide":5,"lift":3,"open":5,"block":3,"delete":1,"restore":10,"ask_hide":3,"hide_ownerless":20}')) || list(ana, "reports").left };
    for (let n = 1; n <= 7; n++) report(person(DB), `Report number ${n} of many`);
    for (let n = 1; n <= 5; n++) facts[`hide ${n}`] = done(hide(ana, `Report number ${n} of many`), "hidden");
    facts.sixth = says(hide(ana, "Report number 6 of many"), "limit");
    facts.shown = hide(ana, "Report number 6 of many").left.hide === 0;
    facts.other = opened(ana, "Report number 6 of many").ok;
    const told = sent().slice(before);
    facts.message = (told.length === 1 && told[0].includes(`${ana.name} has reached the limit for: hiding reports.`)) || told;
    // In the hour before it counts, two hours before only for the day.
    db("update moderation.log set hour = hour - interval '1 hour' where action = 'hide'");
    facts.hourBefore = says(hide(ana, "Report number 6 of many"), "limit");
    db("update moderation.log set hour = hour - interval '1 hour' where action = 'hide'");
    facts.later = done(hide(ana, "Report number 6 of many"), "hidden");
    db(`insert into moderation.log (moderator, action, hour) select '${ana.name}', 'hide', date_trunc('hour', now()) - interval '24 hours' from generate_series(1, 14)`);
    facts.day = says(hide(ana, "Report number 7 of many"), "limit");
    db("update moderation.log set hour = hour - interval '1 hour' where hour < now() - interval '20 hours'");
    facts.nextDay = done(hide(ana, "Report number 7 of many"), "hidden");
    // The author is gone: another limit.
    report(null, "Its author has gone away");
    facts.ownerless = done(hide(ana, "Its author has gone away"), "hidden") === true && log().endsWith(`${ana.name} hide_ownerless not_true`);
    // Every other one, at its last number.
    const last = { open: 5, hide_ownerless: 20, ask_hide: 3, restore: 10, yes: 5, no: 10 };
    clear();
    const ben = moderator();
    const tries = {
      open: (who) => opened(who, "One of nobody, for limits"),
      hide_ownerless: (who) => hide(who, "One of nobody, for limits"),
      ask_hide: (who) => hide(who, "One confirmed, for limits"),
      restore: (who) => act(who, "restore", listed(who, "One hidden, for the limits").handle),
      yes: (who) => act(who, "yes", waiting(who).handle),
      no: (who) => act(who, "no", waiting(who).handle),
    };
    for (const [what, number] of Object.entries(last)) {
      clear();
      const who = moderator();
      report(null, "One of nobody, for limits");
      confirmed("One confirmed, for limits");
      confirmed("Asked for by the other one");
      report(person(DB), "One hidden, for the limits");
      enter(ben);
      hide(ben, "One hidden, for the limits");
      hide(ben, "Asked for by the other one");
      const fill = (count) => db(`delete from moderation.log where moderator = '${who.name}'; insert into moderation.log (moderator, action) select '${who.name}', '${what}' from generate_series(1, ${count})`);
      fill(number);
      facts[`${what} full`] = says(tries[what](who), "limit");
      fill(number - 1);
      facts[`${what} last`] = tries[what](who).ok === true;
    }
    db(`update moderation.limits set an_hour = 1, a_day = 1 where what = 'open'`);
    clear();
    report(null, "One of nobody, for limits");
    enter(ana);
    facts.changed = opened(ana, "One of nobody, for limits").ok && says(opened(ana, "One of nobody, for limits"), "limit");
    db(`update moderation.limits set an_hour = 5, a_day = 15 where what = 'open'`);
    return all(facts);
  });
  await check("Moderation: of many calls at the same moment only as many pass as the limit allows, and one signature passes once", async () => {
    clear();
    const ana = moderator();
    for (let n = 1; n <= 12; n++) report(person(DB), `Report number ${n} at once`);
    const calls = Array.from({ length: 12 }, (_, n) => {
      const handle = shown(ana, `Report number ${n + 1} at once`).handle;
      const asked = challenge(ana.session, "hide", handle, { reason: "not_true" });
      return `set local role anon; ${call("mod_act", SITE, ana.session, "hide", handle, { reason: "not_true" }, asked, ...ana.phone.touch(asked))}`;
    });
    // Without the rule that only a newer question counts, so that all of them reach the limit.
    db(`create or replace function public.forget_touch() returns trigger language plpgsql as $$ begin new.last_touch := old.last_touch; return new; end $$;
        create trigger forget before update on moderation.moderators for each row execute function public.forget_touch()`);
    let said;
    try {
      said = await Promise.all(calls.map((one) => together(one, DB)));
    } finally {
      db("drop trigger forget on moderation.moderators");
    }
    const hidden = Number(db("select count(*) from public.sightings where hidden = 2"));
    const facts = { five: hidden === 5 || `${hidden}: ${said.join(" ").slice(0, 600)}`, log: db("select count(*) from moderation.log where action = 'hide'") === "5" };
    clear();
    enter(ana);
    report(person(DB), "The same signature many times");
    const handle = shown(ana, "The same signature many times").handle;
    const asked = challenge(ana.session, "open", handle, { reason: "not_true" });
    const same = `set local role anon; ${call("mod_act", SITE, ana.session, "open", handle, { reason: "not_true" }, asked, ...ana.phone.touch(asked))}`;
    await Promise.all(Array.from({ length: 6 }, () => together(same, DB)));
    facts.once = db("select count(*) from moderation.log where action = 'open'") === "1" || db("select count(*) from moderation.log where action = 'open'");
    return all(facts);
  });
  await check("Moderation: two who hide the same report at the same moment do it once, and neither waits for the clean-up for long", async () => {
    clear();
    const [ana, ben] = [moderator(), moderator()];
    const id = confirmed("Hidden by both at once");
    const prepared = [ana, ben].map((who) => {
      const handle = shown(who, "Hidden by both at once").handle;
      const asked = challenge(who.session, "hide", handle, { reason: "not_true" });
      return `set local role anon; ${call("mod_act", SITE, who.session, "hide", handle, { reason: "not_true" }, asked, ...who.phone.touch(asked))}`;
    });
    // The first has asked, but isn't finished yet, when the second one comes.
    const first = together(`${prepared[0]}; select pg_sleep(0.6)`, DB);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await Promise.all([first, together(prepared[1], DB)]);
    const facts = { together: (row(id).hidden === 2 && db("select count(*) from moderation.requests") === "0") || `${JSON.stringify(row(id))} ${log()}` };
    // The clean-up holds its tables for 2.5 seconds; every run of the API ends after 3.
    report(person(DB), "While the clean-up is busy");
    const handle = shown(ana, "While the clean-up is busy").handle;
    const asked = challenge(ana.session, "hide", handle, { reason: "not_true" });
    const slow = together("lock table public.sighting_photos, public.profiles in share row exclusive mode; select pg_sleep(2.5)", DB);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const start = Date.now();
    // The answer comes back as an error, because that is what together() returns.
    const said = await together(`set local role anon; set local statement_timeout = '3s'; do $$ begin raise exception '%', (${call("mod_act", SITE, ana.session, "hide", handle, { reason: "not_true" }, asked, ...ana.phone.touch(asked))}); end $$`, DB);
    facts.busy = String(said).includes('"code": "busy"') || said;
    facts.quick = Date.now() - start < 2200 || Date.now() - start;
    await slow;
    facts.after = done(hide(ana, "While the clean-up is busy"), "hidden");
    return all(facts);
  });
  await check("Moderation: a vote at the moment of hiding counts before it or not at all", async () => {
    clear();
    const ana = moderator();
    const id = report(person(DB), "A vote on its way to this", "lat = 39.95, lng = -75.16");
    const voter = person(DB);
    // The hiding has done its work but isn't finished; the vote has to wait for it.
    const handle = shown(ana, "A vote on its way to this").handle;
    const asked = challenge(ana.session, "hide", handle, { reason: "not_true" });
    const hiding = together(`set local role anon; ${call("mod_act", SITE, ana.session, "hide", handle, { reason: "not_true" }, asked, ...ana.phone.touch(asked))}; select pg_sleep(1)`, DB);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const vote = await together(asPerson(voter, `select id from public.vote_on_sighting('${id}', 'confirm', 39.95, -75.16)`), DB);
    await hiding;
    return all({ refused: String(vote).includes("no longer exists") || vote, none: row(id).confirm_count === 0 && row(id).hidden === 2 });
  });
  await check("Moderation: the owner's overview says how things are, and whether the messages arrived", () => {
    clear();
    const ana = moderator();
    db("select moderation.lock(); select moderation.unlock()");
    enter(ana);
    const first = db("select message from moderation.log where message is not null limit 1") || db("insert into moderation.log (moderator, action, message) values ('x', 'limit', 900001) returning message");
    db(`insert into moderation.log (moderator, action, message) values ('x', 'limit', 900002); insert into net._http_response (id, status_code) values (${first}, 200), (900002, 404)`);
    const rows = () => Object.fromEntries(table("select * from moderation.overview()").map((one) => [`${one.what} ${one.what.startsWith("log") ? one.detail : ""}`.trim(), one.detail]));
    const now = rows();
    const facts = {
      open: now.site === "open" || now,
      keys: now["key for codes"] === "can be read" && now["key for the marker"] === "can be read" && now.address === ADDRESS && now.messages === "are sent",
      moderator: /^last login .* UTC, logged in now$/.test(now[`moderator ${ana.name}`]) || now[`moderator ${ana.name}`],
      arrived: Object.values(now).some((text) => text.endsWith(", message arrived")) && Object.values(now).some((text) => text.endsWith("MESSAGE DID NOT ARRIVE")),
    };
    db("select moderation.lock(); alter view vault.decrypted_secrets rename to away");
    const broken = rows();
    db("alter view vault.away rename to decrypted_secrets; select moderation.unlock()");
    facts.locked = broken.site.startsWith("LOCKED") && broken["key for codes"] === "CAN'T BE READ" && broken["key for the marker"] === "CAN'T BE READ" && broken.messages.startsWith("no address");
    return all(facts);
  });

  // --- 5. Blocks, the marker, and deleting an account -----------------------
  // Which browser asks, as Supabase writes it into the access token.
  db(`create or replace function auth.jwt() returns jsonb language sql stable as $$
        select jsonb_build_object('session_id', nullif(current_setting('icepik.browser', true), '')) $$`);
  const browser = (who) => db(`insert into auth.sessions (user_id) values ('${who}') returning id`);
  const profile = (who, session = "", whose = who) =>
    db(`set local icepik.who = '${who}'; set local icepik.browser = '${session}'; set local role authenticated; select p.blocked_until from public.profiles p where id = '${whose}'`);
  const state = (who, session) => profile(who, session).split(".")[0];
  const inDays = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  const signed = (date) => createHmac("sha256", Buffer.from(MARKER, "hex")).update(`icepik-until ${date}`).digest("base64url");
  const on = (who, text, action, choices = {}, wrong = {}) => act(who, action, opened(who, text).account.case, { reason: "threat", ...(action === "block" ? { days: 7 } : {}), ...choices }, wrong);
  const posts = (who) => db(asPerson(who, "insert into public.sightings (lat, lng, category) values (39.95, -75.16, 'patrol') returning id"));
  const votes = (who, id) => db(asPerson(who, `select id from public.vote_on_sighting('${id}', 'confirm', 39.95, -75.16)`));
  const blocked = (who) => fails(() => posts(who), "You can post up to 5 sightings an hour. Try again later.");
  const blocks = () => table("select * from moderation.blocks order by until, code nulls first");
  const full = () => {
    clear();
    db("delete from auth.sessions; delete from auth.users");
  };
  // Someone who has posted a lot for a long time.
  const regular = (who) => (aged(who, 30, 21), who);

  await check("Moderation: a blocked account can't post, vote or add photos, and gets answers that others get too", () => {
    full();
    const ana = moderator();
    const [troll, other] = [person(DB, true), person(DB)];
    const judged = report(troll, "Free money, write to me", "lat = 39.95, lng = -75.16");
    const theirs = report(other, "Something real by the station", "lat = 39.95, lng = -75.16");
    const facts = { before: Boolean(posts(troll)) };
    facts.block = JSON.stringify((({ left, ...said }) => (left.block === 2 ? said : left))(on(ana, "Free money, write to me", "block"))) === '{"ok":true,"days":7,"done":"blocked","asked":false}';
    facts.post = blocked(troll);
    facts.vote = fails(() => votes(troll, theirs), "This sighting no longer exists.");
    facts.photo = fails(() => db(asPerson(troll, `select public.reserve_sighting_photo('${db(`select id from public.sightings where description is null`)}', 9, 9)`)), "You can only add photos to a report you just posted.");
    facts.others = Boolean(posts(other)) && !onMap(judged) && Boolean(votes(person(DB), theirs));
    facts.message = sent().at(-1).includes(`${ana.name} has blocked an account.`);
    facts.log = log().endsWith(`${ana.name} block 7 threat`) || log();
    const row = blocks()[0];
    facts.row = (blocks().length === 1 && row.until === inDays(8) && row.moderators.join() === ana.name && row.browsers.length === 32 && !JSON.stringify(row).includes(troll) && !JSON.stringify(row).includes(troll.replaceAll("-", ""))) || row;
    const listed = list(ana, "blocks").blocks;
    facts.listed = (listed.length === 1 && listed[0].report.text === "Free money, write to me" && listed[0].reason === "threat" && listed[0].moderators.join() === ana.name && !listed[0].lift_needs_second && Object.keys(listed[0]).sort().join() === "asked,handle,hour,lift_needs_second,moderators,reason,report") || listed;
    facts.notInHidden = list(ana, "hidden").hidden.length === 0;
    // The end: at midnight UTC of the date.
    db(`update moderation.blocks set until = '${inDays(1)}'`);
    facts.lastDay = blocked(troll);
    db(`update moderation.blocks set until = '${inDays(0)}'`);
    facts.over = Boolean(posts(troll)) && state(troll) === "n";
    db(`update moderation.blocks set until = '${inDays(8)}'`);
    facts.canDelete = db(`set local icepik.who = '${other}'; set local role authenticated; select public.delete_my_account()`) === "";
    return all(facts);
  });
  await check("Moderation: a blocked account can delete its own reports that are still on the map, and nothing ties them to it then", () => {
    full();
    const ana = moderator();
    const [troll, other] = [person(DB, true), person(DB)];
    const session = browser(troll);
    report(troll, "The one that was judged");
    // Confirmed ones stay on the map, and the others until their second comes.
    const stays = report(troll, "Two people confirmed this", "confirm_count = 2");
    const waits = report(troll, "On the map for a few minutes");
    const theirs = report(other, "Of somebody else");
    photo(stays);
    const facts = { blocked: on(ana, "The one that was judged", "block").done === "blocked" && blocked(troll) === true && state(troll, session) === "m" };
    const as = (what) => db(`set local icepik.who = '${troll}'; set local icepik.browser = '${session}'; set local role authenticated; ${what}`);
    const mine = () => as("select string_agg(r.sighting_id::text, ' ' order by r.sighting_id) from public.sighting_reporters r join public.sightings s on s.id = r.sighting_id");
    // What the app shows as one's own.
    facts.shown = mine() === [stays, waits].sort().join(" ") || mine();
    const remove = (id) => as(`select public.delete_my_sighting('${id}')`);
    for (const [name, id] of Object.entries({ stays, waits })) {
      facts[`${name}: goes`] = remove(id) === "" && !onMap(id);
      facts[`${name}: no trace`] = db(`select (select count(*) from public.sightings where id = '${id}') + (select count(*) from public.sighting_reporters where sighting_id = '${id}')
        + (select count(*) from public.sighting_photos where sighting_id = '${id}') + (select count(*) from moderation.hidden where sighting_id = '${id}')`) === "0";
    }
    facts.notOthers = fails(() => remove(theirs), "You can only delete active sightings you posted.") === true && onMap(theirs);
    facts.blockStays = blocks().length === 1 && blocks()[0].until === inDays(8) && blocked(troll) === true && state(troll, session) === "m";
    return all(facts);
  });
  await check("Moderation: a block needs the account to have been opened, a reason, and a number of days that exists", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const troll = person(DB);
    report(troll, "The one to be blocked now");
    report(null, "Its author is not there");
    const { account } = opened(ana, "The one to be blocked now");
    const block = (who, handle, choices) => act(who, "block", handle, choices);
    const facts = {
      reportHandle: says(block(ana, shown(ana, "The one to be blocked now").handle, { reason: "threat", days: 7 }), "gone"),
      deleteToo: says(act(ana, "delete", shown(ana, "The one to be blocked now").handle, { reason: "threat" }), "gone"),
      otherModerator: says(block(ben, account.case, { reason: "threat", days: 7 }), "gone"),
      noReason: says(block(ana, account.case, { days: 7 }), "input"),
    };
    for (const days of [2, 0, -1, 31, "7", null, 7.5, [7]]) facts[`days ${JSON.stringify(days)}`] = says(block(ana, account.case, { reason: "threat", days }), "input");
    facts.none = blocks().length === 0 && Boolean(posts(troll));
    db(`delete from auth.users where id = '${troll}'`);
    facts.gone = says(block(ana, account.case, { reason: "threat", days: 7 }), "author_gone") === true && says(act(ana, "delete", account.case, { reason: "threat" }), "author_gone");
    db("update public.sightings set expires_at = now()");
    facts.expired = says(block(ana, account.case, { reason: "threat", days: 7 }), "gone");
    return all(facts);
  });
  await check("Moderation: the judged report goes at once, the others at random moments within 15 minutes and at least 20 seconds apart", () => {
    full();
    const ana = moderator();
    const seen = [];
    const facts = {};
    for (let round = 0; round < 3; round++) {
      full();
      enter(ana);
      const troll = person(DB);
      report(troll, "The one that was judged");
      for (let n = 0; n < 20; n++) report(troll, `One of twenty others, ${n}`);
      on(ana, "The one that was judged", "block");
      const due = table("select extract(epoch from h.goes_at - now()) as at, s.hidden from moderation.hidden h join public.sightings s on s.id = h.sighting_id where not h.judged order by 1");
      const times = due.map((one) => Number(one.at));
      facts[`round ${round}`] = (times.length === 20 && due.every((one) => one.hidden === 0) && times[0] >= 19 && times.at(-1) <= 901 && times.every((at, n) => !n || at - times[n - 1] >= 19.9)) || times.join();
      seen.push(times.map(Math.round).join());
      db("update moderation.hidden set goes_at = null where goes_at is not null; select moderation.refresh_report(id) from public.sightings");
      const lift = act(ana, "lift", list(ana, "blocks").blocks[0].handle);
      const back = table("select extract(epoch from h.back_at - now()) as at from moderation.hidden h order by 1").map((one) => Number(one.at));
      facts[`back ${round}`] = (lift.done === "lifted" && back.length === 21 && back[0] >= 19 && back.at(-1) <= 1801 && back.every((at, n) => !n || at - back[n - 1] >= 19.9)) || back.join();
    }
    facts.random = new Set(seen).size === 3;
    return all(facts);
  });
  await check("Moderation: a block hides no confirmed report, not even the judged one", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const troll = person(DB);
    const judged = report(troll, "Confirmed, but a bad one", "confirm_count = 2");
    const other = report(troll, "Confirmed, and nobody looked", "confirm_count = 3");
    const plain = report(troll, "Not confirmed by anybody");
    on(ana, "Confirmed, but a bad one", "block");
    const facts = {
      stay: onMap(judged) && onMap(other) && onMap(plain),
      planned: db(`select string_agg(sighting_id::text, ' ') from moderation.hidden where goes_at is not null`) === plain,
      blocked: blocked(troll),
      listed: list(ana, "blocks").blocks[0].report.text === "Confirmed, but a bad one",
      noRequest: db("select count(*) from moderation.requests") === "0",
    };
    facts.asked = done(hide(ana, "Confirmed, but a bad one"), "asked") === true && done(act(ben, "yes", waiting(ben).handle), "hidden") === true && !onMap(judged);
    return all(facts);
  });
  await check("Moderation: a post or vote that is on its way while the account gets blocked comes before the block or is refused", async () => {
    full();
    const ana = moderator();
    const troll = person(DB, true);
    const theirs = report(person(DB), "Something real by the station", "lat = 39.95, lng = -75.16");
    report(troll, "Blocked in this very moment");
    const { account } = opened(ana, "Blocked in this very moment");
    const choices = { reason: "threat", days: 7 };
    const asked = challenge(ana.session, "block", account.case, choices);
    const mine = db("select s.id from public.sightings s where s.description = 'Blocked in this very moment'");
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    // A post that isn't finished when the block comes: the block waits for it and plans it too.
    const early = together(asPerson(troll, "insert into public.sightings (lat, lng, category, description) values (39.95, -75.16, 'patrol', 'Posted a moment before'); select pg_sleep(0.7)"), DB);
    await pause(300);
    const block = together(`set local role anon; ${call("mod_act", SITE, ana.session, "block", account.case, choices, asked, ...ana.phone.touch(asked))}; select pg_sleep(0.8)`, DB);
    await pause(650);
    const said = await Promise.all([
      together(asPerson(troll, "insert into public.sightings (lat, lng, category) values (39.95, -75.16, 'patrol')"), DB),
      together(asPerson(troll, `select id from public.vote_on_sighting('${theirs}', 'confirm', 39.95, -75.16)`), DB),
      together(asPerson(troll, `select public.reserve_sighting_photo('${mine}', 9, 9)`), DB),
    ]);
    return all({
      early: (await early) === null && (await block) === null,
      planned: db("select count(*) from moderation.hidden h join public.sightings s on s.id = h.sighting_id where s.description = 'Posted a moment before' and h.goes_at is not null") === "1",
      post: String(said[0]).includes("up to 5 sightings an hour") || said[0],
      vote: String(said[1]).includes("no longer exists") || said[1],
      photo: String(said[2]).includes("a report you just posted") || said[2],
      count: row(theirs).confirm_count === 0,
    });
  });
  await check("Moderation: one moderator blocks an old account with many reports for 1 day only, again and again no longer, and two for longer", () => {
    full();
    const [ana, ben, cy] = [moderator(), moderator(), moderator()];
    const helper = person(DB);
    const session = browser(helper);
    report(helper, "From somebody who posts a lot");
    regular(helper);
    const said = on(ana, "From somebody who posts a lot", "block", { days: 30 });
    const facts = { oneDay: (said.days === 1 && said.asked && blocks().length === 1 && blocks()[0].until === inDays(2) && blocked(helper) === true) || said };
    facts.log = log().endsWith(`${ana.name} block 1 asked 30 threat`) || log();
    // The next day, in the last hours of that block.
    db(`update moderation.blocks set until = '${inDays(1)}'`);
    facts.own = says(on(ana, "From somebody who posts a lot", "block", { days: 30 }), "own");
    facts.noLonger = on(cy, "From somebody who posts a lot", "block", { days: 1 }).ok && blocks()[0].until === inDays(1) && blocks().length === 1;
    const asked = waiting(ben);
    facts.request = (asked.what === "block" && asked.days === 30 && asked.reason === "threat" && asked.report.text === "From somebody who posts a lot") || asked;
    // One browser more, during the block.
    const later = browser(helper);
    facts.yes = done(act(ben, "yes", asked.handle), "blocked");
    facts.both = (blocks().length === 2 && blocks()[1].until === inDays(31) && blocks()[1].moderators.join() === `${ana.name},${ben.name}`) || blocks();
    facts.oldDate = (blocks()[0].until === inDays(1) && !blocks()[0].code && !blocks()[0].browsers && !blocks()[0].moderators && !blocks()[0].lifted) || blocks()[0];
    facts.browsers = state(helper, session) === "m" && state(helper, later) === "m";
    // A third one alone changes nothing about what two decided.
    on(cy, "From somebody who posts a lot", "block", { days: 1 });
    facts.stays = (blocks()[1].until === inDays(31) && blocks()[1].moderators.join() === `${ana.name},${ben.name}` && list(cy, "blocks").blocks[0].lift_needs_second) || blocks();
    // And only two lift it.
    facts.askLift = done(act(cy, "lift", list(cy, "blocks").blocks[0].handle), "asked") === true && blocked(helper) === true;
    facts.askTwice = says(act(cy, "lift", list(cy, "blocks").blocks[0].handle), "own") === true && !waiting(cy);
    facts.what = waiting(ana).what === "lift" && waiting(ana).report.text === "From somebody who posts a lot";
    facts.lift = done(act(ana, "yes", waiting(ana).handle), "lifted") === true && Boolean(posts(helper));
    facts.after = (blocks()[1].lifted && !blocks()[1].moderators && !blocks()[1].browsers && Boolean(blocks()[1].code) && list(ana, "blocks").blocks.length === 0) || blocks();
    // Two who ask for the same have agreed.
    full();
    [ana, ben].forEach(enter);
    const second = person(DB);
    report(second, "From somebody who posts a lot");
    regular(second);
    on(ana, "From somebody who posts a lot", "block", { days: 7 });
    const agreed = on(ben, "From somebody who posts a lot", "block", { days: 7 });
    facts.agreed = (agreed.days === 7 && !agreed.asked && blocks().at(-1).until === inDays(8) && db("select count(*) from moderation.requests") === "0") || agreed;
    act(ana, "lift", list(ana, "blocks").blocks[0].handle);
    facts.liftAgreed = done(act(ben, "lift", list(ben, "blocks").blocks[0].handle), "lifted");
    facts.messages = sent().at(-1).includes(`${ana.name} and ${ben.name} have lifted a block.`) || sent().at(-1);
    return all(facts);
  });
  await check("Moderation: a longer block of one moderator keeps the old date and the first browsers, and only its end can grow", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const troll = person(DB);
    const [first, second] = [browser(troll), report(troll, "Blocked for a short time", "confirm_count = 2")];
    on(ana, "Blocked for a short time", "block", { days: 7 });
    const later = browser(troll);
    on(ben, "Blocked for a short time", "block", { days: 1 });
    const facts = { shorter: blocks().length === 1 && blocks()[0].until === inDays(8) };
    on(ben, "Blocked for a short time", "block", { days: 30 });
    facts.longer = (blocks().map((one) => one.until).join() === [inDays(8), inDays(31)].join() && !blocks()[0].code) || blocks();
    facts.browsers = state(troll, first) === "m" && state(troll, later) === "m";
    facts.oneList = list(ana, "blocks").blocks.length === 1 && Boolean(second);
    return all(facts);
  });
  await check("Moderation: the profile answer is 56 characters for everybody, and every browser of a blocked account gets the marker", () => {
    full();
    const ana = moderator();
    const [troll, other] = [person(DB), person(DB)];
    const mine = Array.from({ length: 9 }, () => browser(troll));
    const theirs = browser(other);
    report(troll, "The one who gets blocked");
    const facts = { before: state(troll, mine[0]) === "n" };
    on(ana, "The one who gets blocked", "block");
    const later = browser(troll);
    const said = { m: profile(troll, mine[0]), b: profile(troll, later), none: profile(troll), n: profile(other, theirs) };
    facts.length = Object.values(said).every((text) => /^[nbmdl]\.\d{4}-\d\d-\d\d\.[A-Za-z0-9_-]{43}$/.test(text)) || said;
    facts.marker = said.m === `m.${inDays(8)}.${signed(inDays(8))}` || said.m;
    facts.all = mine.every((session) => profile(troll, session) === said.m);
    facts.later = (said.b === said.m && said.none === said.m) || said;
    facts.other = said.n.startsWith("n.") && profile(other, theirs) !== said.n;
    facts.browserOfOther = state(other, mine[0]) === "n";
    facts.codes = blocks()[0].browsers.length === 32 || blocks()[0].browsers.length;
    // Not about somebody else, also not with a made-up row.
    facts.forged = db(`set local icepik.who = '${other}'; set local icepik.browser = '${mine[0]}'; set local role authenticated; select public.blocked_until(row('${troll}', 0, 0, now(), null, null)::public.profiles)`).startsWith("n.");
    facts.visitor = ["anon", "service_role"].every((role) => fails(() => db(`set local role ${role}; select public.blocked_until(null)`), "permission denied") === true);
    act(ana, "lift", list(ana, "blocks").blocks[0].handle);
    const lifted = profile(troll, mine[0]);
    facts.lifted = (lifted.startsWith(`l.${inDays(8)}.`) && lifted.length === 56 && !lifted.endsWith(signed(inDays(8)))) || lifted;
    return all(facts);
  });
  await check("Moderation: a block always holds 32 codes for browsers, however many sessions the account has, and real ones for the newest", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const facts = {};
    for (const many of [0, 1, 9, 32, 40]) {
      const troll = person(DB);
      report(troll, `Signed in with ${many} browsers`);
      // The newest first.
      const made = db(`insert into auth.sessions (user_id, created_at) select '${troll}', now() - make_interval(hours => n) from generate_series(1, ${many}) n returning id`).split("\n").filter(Boolean);
      db("delete from moderation.log");
      on(ana, `Signed in with ${many} browsers`, "delete");
      act(ben, "yes", waiting(ben).handle);
      const mine = () => blocks().find((one) => one.waits);
      const codes = made.length ? db(`select moderation.code('browser', id::text) from unnest(array['${made.join("','")}']) id`).split("\n") : [];
      const real = () => codes.filter((code) => mine().browsers.includes(code));
      const right = () => new Set(mine().browsers).size === 32 && mine().browsers.length === 32;
      facts[`${many}`] = right() || mine().browsers.length;
      facts[`${many}: real`] = real().join() === codes.slice(0, 32).join() || real().length;
      // In no order: not the newest first, and not the real ones before the others.
      if (many >= 9) facts[`${many}: order`] = mine().browsers.slice(0, codes.length).join() !== codes.slice(0, 32).join();
      if (many) {
        db(`set local role service_role; select public.marker_is_set('${made[0]}')`);
        facts[`${many}: set`] = (right() && real().join() === codes.slice(1, 32).join()) || mine().browsers.length;
      }
      // Longer, after more browsers: the same codes stay.
      const before = mine().browsers.join();
      Array.from({ length: 3 }, () => browser(troll));
      db(`update moderation.blocks set until = '${inDays(3)}' where waits; delete from moderation.log`);
      const longer = on(ben, `Signed in with ${many} browsers`, "block", { days: 30 });
      facts[`${many}: longer`] = (longer.ok && mine().until === inDays(31) && right() && mine().browsers.join() === before) || longer;
      // Only the listed ones are waited for: the older ones and the 3 new ones aren't.
      if (many > 32) {
        facts.older = made.slice(32).every((id) => state(troll, id) === "m") && state(troll, made[31]) === "d";
        made.slice(1, 32).forEach((id) => db(`set local role service_role; select public.marker_is_set('${id}')`));
        facts.allSet = right() && real().length === 0;
        db(`update public.sightings set expires_at = now(); select moderation.delete_accounts()`);
        facts.gone = db(`select count(*) from auth.users where id = '${troll}'`) === "0";
      }
      full();
    }
    return all(facts);
  });
  await check("Moderation: a date no longer counts only when every block that ended then was lifted", () => {
    full();
    const ana = moderator();
    const [one, two] = [person(DB), person(DB)];
    report(one, "The first of two blocked");
    report(two, "The second of two blocked");
    const dates = (role = "service_role") => db(`set local role ${role}; select string_agg(d::text, ' ') from public.lifted_dates() d`);
    on(ana, "The first of two blocked", "block");
    on(ana, "The second of two blocked", "block");
    const facts = { none: dates() === "" };
    facts.first = done(act(ana, "lift", list(ana, "blocks").blocks.find((block) => block.report.text === "The first of two blocked").handle), "lifted");
    facts.still = dates() === "" && blocked(two) === true && state(one) === "l";
    db("select moderation.lift(b.id::text) from moderation.blocks b where not b.lifted");
    facts.both = dates() === inDays(8) || dates();
    facts.roles = ["anon", "authenticated"].every((role) => fails(() => dates(role), "permission denied") === true);
    // Blocked again after that: the old date stays lifted, without the account.
    db("delete from moderation.log; delete from moderation.hidden; select moderation.refresh_report(id) from public.sightings");
    const again = on(ana, "The first of two blocked", "block", { days: 30 });
    facts.again = (again.days === 30 && dates() === inDays(8) && state(one) === "m" && db(`select count(*) from moderation.blocks where until = '${inDays(8)}' and code is null and lifted`) === "1") || blocks();
    db(`update moderation.blocks set until = '${inDays(0)}' where lifted`);
    facts.past = dates() === "";
    return all(facts);
  });
  await check("Moderation: asking to delete an account blocks it at once, and it waits for its browsers only after a second one agrees", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const [troll, helper] = [person(DB), person(DB)];
    const session = browser(troll);
    report(troll, "Delete this account please");
    const said = on(ana, "Delete this account please", "delete");
    const facts = { blocked: (said.days === 30 && said.asked && blocks()[0].until === inDays(31) && !blocks()[0].waits && blocked(troll) === true) || said };
    facts.own = says(on(ana, "Delete this account please", "delete"), "limit");
    db("delete from moderation.log");
    facts.own2 = says(on(ana, "Delete this account please", "delete"), "own");
    facts.state = state(troll, session) === "m";
    facts.request = waiting(ben).what === "delete" && waiting(ben).days === null;
    facts.yes = done(act(ben, "yes", waiting(ben).handle), "blocked");
    facts.waits = (blocks().length === 1 && blocks()[0].waits && blocks()[0].moderators.length === 2 && state(troll, session) === "d") || blocks();
    const before = blocks()[0].browsers;
    const set = (id, role = "service_role") => db(`set local role ${role}; select public.marker_is_set('${id}')`);
    facts.roles = ["anon", "authenticated"].every((role) => fails(() => set(session, role), "permission denied") === true);
    set(db("select gen_random_uuid()"));
    facts.unknown = blocks()[0].browsers.join() === before.join();
    set(session);
    facts.set = (blocks()[0].browsers.filter((code) => !before.includes(code)).length === 1 && blocks()[0].browsers.length === 32 && state(troll, session) === "m") || blocks()[0].browsers;
    // Of somebody whose account doesn't wait, nothing is noted.
    report(helper, "This helper posts very much");
    regular(helper);
    const theirs = browser(helper);
    const asked = on(ben, "This helper posts very much", "delete");
    facts.oneDay = (asked.days === 1 && asked.asked) || asked;
    set(theirs);
    facts.notNoted = state(helper, theirs) === "m";
    facts.yesToo = done(act(ana, "yes", waiting(ana).handle), "blocked") === true && state(helper, theirs) === "d" && blocks().at(-1).until === inDays(31);
    // The report leaves the map first: the request ends, the block stays.
    const third = person(DB);
    report(third, "Nobody agrees to this one");
    db("delete from moderation.log");
    on(ana, "Nobody agrees to this one", "delete");
    db("update public.sightings set expires_at = now(); select public.purge_expired_links()");
    facts.ended = db("select count(*) from moderation.requests") === "0" && blocked(third) === true && state(third) === "m";
    return all(facts);
  });
  await check("Moderation: a blocked account can't be deleted by its person, and when it goes all the same only the date of its block stays", () => {
    full();
    const ana = moderator();
    const troll = person(DB);
    const judged = report(troll, "Deletes the account after this");
    on(ana, "Deletes the account after this", "block");
    const byThemselves = () => db(`set local icepik.who = '${troll}'; set local role authenticated; select public.delete_my_account()`);
    const refused = fails(byThemselves, "Enter your password again to delete your account.");
    const there = db(`select count(*) from auth.users where id = '${troll}'`) === "1" && Boolean(blocks()[0].code);
    db(`delete from auth.users where id = '${troll}'`);
    const left = blocks()[0];
    const facts = { refused, there, left: (blocks().length === 1 && left.until === inDays(8) && !left.code && !left.browsers && !left.moderators && !left.waits && !left.lifted) || left, hidden: !onMap(judged) && list(ana, "blocks").blocks.length === 1 };
    facts.lift = done(act(ana, "lift", list(ana, "blocks").blocks[0].handle), "lifted") === true && blocks()[0].lifted;
    // Lifted, or over: deleting works again.
    const [freed, waited] = [person(DB), person(DB)];
    for (const [who, text] of [[freed, "The block of this one is lifted"], [waited, "The block of this one ends"]]) {
      report(who, text);
      db("delete from moderation.log");
      on(ana, text, "block");
    }
    const code = (who) => `code = moderation.code('account', '${who}')`;
    db(`update moderation.blocks set lifted = true where ${code(freed)}; update moderation.blocks set until = '${inDays(0)}' where ${code(waited)}`);
    facts.again = [freed, waited].every((who) => db(`set local icepik.who = '${who}'; set local role authenticated; select public.delete_my_account()`) === "" && db(`select count(*) from auth.users where id = '${who}'`) === "0");
    return all(facts);
  });
  await check("Moderation: a deletion that comes while the account is being blocked waits for the block, and is refused", async () => {
    full();
    const ana = moderator();
    const troll = person(DB);
    report(troll, "Wants to be faster than the block");
    const { account } = opened(ana, "Wants to be faster than the block");
    const choices = { reason: "threat", days: 7 };
    const asked = challenge(ana.session, "block", account.case, choices);
    const block = together(`set local role anon; ${call("mod_act", SITE, ana.session, "block", account.case, choices, asked, ...ana.phone.touch(asked))}; select pg_sleep(1)`, DB);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const said = await together(`set local icepik.who = '${troll}'; set local role authenticated; select public.delete_my_account()`, DB);
    return all({
      blocked: (await block) === null && Boolean(blocks()[0]?.code),
      refused: String(said).includes("Enter your password again to delete your account.") || said,
      there: db(`select count(*) from auth.users where id = '${troll}'`) === "1",
    });
  });
  await check("Moderation: if the Vault doesn't answer, posts, votes and deletions go through, and nobody gets blocked by mistake", () => {
    full();
    const ana = moderator();
    const [troll, other] = [person(DB), person(DB)];
    const session = browser(troll);
    report(troll, "While the Vault is broken");
    const theirs = report(other, "Something real by the station", "lat = 39.95, lng = -75.16");
    const { account } = opened(ana, "While the Vault is broken");
    const choices = { reason: "threat", days: 7 };
    const asked = challenge(ana.session, "block", account.case, choices);
    db("alter view vault.decrypted_secrets rename to away");
    const facts = {};
    try {
      facts.post = Boolean(posts(troll)) && Boolean(votes(troll, theirs));
      facts.profile = state(troll, session) === "n" && profile(troll, session).length === 56;
      facts.block = says(ask("mod_challenge", SITE, ana.session, "block", account.case, choices), "unavailable");
      facts.act = says(act(ana, "block", account.case, choices, { question: asked }), "passkey");
      facts.login = says(ask("mod_challenge", SITE, null, "login", null, null), "unavailable");
      db(`delete from auth.users where id = '${troll}'`);
      facts.deleted = db(`select count(*) from public.profiles where id = '${troll}'`) === "0";
    } finally {
      db("alter view vault.away rename to decrypted_secrets");
    }
    return all({ ...facts, none: blocks().length === 0 });
  });
  await check("Moderation: the owner undoes everything of one moderator, also a removed one and while the site is locked, and lifts any block", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const [troll, other, third] = [person(DB, true), person(DB), person(DB)];
    const ids = [report(null, "Hidden by the wrong one"), confirmed("Without its text for now"), confirmed("Hidden by the two of them")];
    const fine = report(null, "Hidden by the right one");
    report(troll, "The one the wrong one blocked");
    report(other, "The one the right one blocked");
    report(third, "One that asks for a deletion");
    hide(ana, "Hidden by the wrong one");
    hide(ana, "Without its text for now", { take_off: true });
    hide(ana, "Hidden by the two of them");
    act(ben, "yes", (() => { for (;;) { const one = waiting(ben); if (one.report.text === "Hidden by the two of them") return one; } })().handle);
    hide(ben, "Hidden by the right one");
    on(ana, "The one the wrong one blocked", "block");
    on(ben, "The one the right one blocked", "block");
    db(`select moderation.remove_moderator('${ana.name}'); select moderation.lock()`);
    const said = db(`select moderation.undo('${ana.name}')`);
    const facts = {
      said: said === "Brought back: 3. Blocks lifted: 1, their reports come back within half an hour." || said,
      back: ids.every((id) => row(id).hidden === 0 && row(id).description),
      others: row(fine).hidden === 2 && blocked(other) === true,
      lifted: Boolean(posts(troll)) && db("select count(*) from moderation.hidden where back_at is not null") === "1",
      requests: db("select count(*) from moderation.requests") === "0",
      message: sent().at(-1).includes("the owner has undone what"),
    };
    db("select moderation.unlock()");
    const lift = (whose) => db(`select moderation.lift('${whose}')`);
    facts.none = ["nobody_here", "00000000-0000-4000-8000-000000000000", ""].every((whose) => fails(() => lift(whose), "no block with this number") === true);
    facts.byAccount = lift(other).startsWith("Lifted.") && Boolean(posts(other));
    enter(ben);
    db("delete from moderation.log");
    report(troll, "Blocked again by the other");
    on(ben, "Blocked again by the other", "block");
    const name = db(`select split_part(email, '@', 1) from auth.users where id = '${troll}'`);
    facts.byName = blocked(troll) === true && lift(` ${name.toUpperCase()} `).startsWith("Lifted.") && Boolean(posts(troll));
    return all(facts);
  });
  await check("Moderation: the two measures against trolls are off, and count what they say when the owner switches them on", () => {
    full();
    const post = (who, text) => db(asPerson(who, `insert into public.sightings (lat, lng, category, description) values (39.95, -75.16, 'patrol', ${q(text)}) returning id`));
    const facts = { off: (() => { const who = person(DB); return [1, 2, 3].every(() => post(who, "The same text three times")); })() };
    db("update moderation.limits set switched_on = true");
    try {
      const fresh = person(DB);
      post(fresh, "The first text of a day");
      post(fresh, "Another text of that day");
      facts.third = fails(() => post(fresh, "One more text of that day"), "A new account can post 2 sightings in its first 24 hours. Try again later.");
      aged(fresh, 1, 2);
      facts.nextDay = Boolean(post(fresh, "One more text of that day"));
      const old = person(DB);
      aged(old, 2, 0);
      const first = post(old, "They are at every door");
      const same = "You already posted a report with the same details. Change the text, or wait until that report has left the map.";
      facts.same = fails(() => post(old, " they are at EVERY  door"), same);
      const ana = moderator();
      hide(ana, "They are at every door");
      facts.hidden = fails(() => post(old, "They are at every door"), same);
      facts.others = Boolean(post(person(DB), "They are at every door"));
      facts.short = Boolean(post(old, "At a door")) && Boolean(post(old, "At a door"));
      db(`update public.sightings set expires_at = now() where id = '${first}'`);
      facts.after = Boolean(post(old, "They are at every door"));
    } finally {
      db("update moderation.limits set switched_on = false where what in ('new_account', 'same_text')");
    }
    return all(facts);
  });

  const same = (who, ...texts) => db(asPerson(who, `insert into public.sightings (lat, lng, category, description) values ${texts.map((text, n) => `(39.9${n}, -75.16, 'patrol', '${text}')`).join(", ")} returning id`));
  await check("Moderation: a weaker block by another moderator changes neither who blocked nor why, and undo finds the first one", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const troll = person(DB);
    report(troll, "The first one looked at", "confirm_count = 2");
    report(troll, "The second one looked at", "confirm_count = 2");
    on(ana, "The first one looked at", "block", { reason: "threat", days: 30 });
    const facts = { weaker: on(ben, "The second one looked at", "block", { reason: "not_ice", days: 1 }).done === "blocked" };
    const seen = list(ben, "blocks").blocks;
    facts.kept = (seen.length === 1 && seen[0].moderators.join() === ana.name && seen[0].reason === "threat" && blocks()[0].moderators.join() === ana.name) || seen;
    db(`select moderation.undo('${ben.name}')`);
    facts.notBens = blocked(troll);
    db(`select moderation.undo('${ana.name}')`);
    facts.undone = Boolean(posts(troll));
    // A longer one is a decision of its own.
    on(ana, "The first one looked at", "block", { reason: "threat", days: 1 });
    on(ben, "The second one looked at", "block", { reason: "not_ice", days: 7 });
    const longer = list(ana, "blocks").blocks;
    facts.longer = (longer.length === 1 && longer[0].moderators.join() === ben.name && longer[0].reason === "not_ice") || longer;
    return all(facts);
  });
  await check("Moderation: a second block doesn't start the 15 minutes again", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const troll = person(DB);
    report(troll, "The first one looked at");
    report(troll, "The second one looked at", "confirm_count = 2");
    [1, 2, 3].forEach((n) => report(troll, `Has a moment already ${n}`));
    on(ana, "The first one looked at", "block");
    db("update moderation.hidden set goes_at = now() + interval '2 minutes' * n.n from (select id, row_number() over () n from moderation.hidden where goes_at is not null) n where hidden.id = n.id");
    const moments = () => db("select string_agg(goes_at::text, ' ' order by goes_at) from moderation.hidden where goes_at is not null");
    const before = moments();
    on(ben, "The second one looked at", "block", { days: 30 });
    const facts = { same: moments() === before && before.split(" ").length === 6 };
    // The report that is judged now goes at once, so the next one waits.
    db("update moderation.hidden set goes_at = now() + interval '1 second' where goes_at = (select min(goes_at) from moderation.hidden)");
    const last = db("select s.description from moderation.hidden h join public.sightings s on s.id = h.sighting_id where goes_at is not null order by goes_at desc limit 1");
    on(ben, last, "block", { days: 30 });
    facts.apart = Number(db("select extract(epoch from min(goes_at) - now()) from moderation.hidden where goes_at is not null")) > 18;
    return all(facts);
  });
  await check("Moderation: a photo that is being uploaded while its author is blocked doesn't appear", () => {
    full();
    const ana = moderator();
    const troll = person(DB, true);
    const id = report(troll, "A photo is on its way to it", "confirm_count = 2");
    report(troll, "The one that is judged");
    const there = photo(id);
    const coming = db(`insert into public.sighting_photos (sighting_id, position, width, height) values ('${id}', 2, 10, 10) returning id`);
    on(ana, "The one that is judged", "block");
    const uploaded = (what) => db(`set local role service_role; select id from public.photo_uploaded('${what}')`);
    // The app gets the report back, as always.
    const facts = { answer: uploaded(coming) === id };
    facts.unseen = db(`select string_agg(id::text, ' ') from public.sighting_photos where sighting_id = '${id}' and ready`) === there && row(id).photo_count === 1 && onMap(id);
    const honest = report(person(DB, true), "Somebody else adds one as well");
    const theirs = db(`insert into public.sighting_photos (sighting_id, position, width, height) values ('${honest}', 1, 10, 10) returning id`);
    db("alter view vault.decrypted_secrets rename to away");
    uploaded(theirs);
    db("alter view vault.away rename to decrypted_secrets");
    facts.honest = row(honest).photo_count === 1;
    return all(facts);
  });
  await check("Moderation: two who ask to delete the same account from different reports agree, and nothing stays waiting", () => {
    full();
    const [ana, ben, cat] = [moderator(), moderator(), moderator()];
    const troll = person(DB);
    report(troll, "Ana looks at this one", "confirm_count = 2");
    report(troll, "Ben looks at that one", "confirm_count = 2");
    on(ana, "Ana looks at this one", "delete");
    const facts = { own: (db("delete from moderation.log"), says(on(ana, "Ben looks at that one", "delete"), "own")) };
    const both = on(ben, "Ben looks at that one", "delete");
    facts.agreed = (both.done === "blocked" && both.asked === false && blocks().at(-1).waits) || both;
    facts.nothingWaits = waiting(cat) === null && db("select count(*) from moderation.requests") === "0";
    // The author deletes the account while a request waits.
    const other = person(DB);
    report(other, "Deletes the account in time", "confirm_count = 2");
    db("delete from moderation.log");
    on(ana, "Deletes the account in time", "delete");
    facts.waits = waiting(cat) !== null;
    db(`delete from auth.users where id = '${other}'`);
    facts.over = waiting(cat) === null && list(cat, "waiting").new === false;
    return all(facts);
  });
  await check("Moderation: the same text can't come twice in one request either", () => {
    full();
    db("update moderation.limits set switched_on = true where what = 'same_text'");
    const [me, other] = [person(DB), person(DB)];
    const facts = {
      twice: fails(() => same(me, "They are at every door", "they are  at every DOOR"), "You already posted a report with the same details"),
      different: same(me, "They are at every door", "They are at the school").split("\n").length === 2,
      others: Boolean(same(other, "They are at every door")),
    };
    db("update moderation.limits set switched_on = false where what = 'same_text'");
    return all(facts);
  });
  await check("Moderation: the limits for blocking, lifting and asking to delete hold too", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const texts = [1, 2, 3, 4].map((n) => (report(person(DB), `Limits of blocks, number ${n}`), `Limits of blocks, number ${n}`));
    const cases = texts.map((text) => opened(ana, text).account.case);
    const does = (action, handle, choices) => act(ana, action, handle, choices);
    const facts = {
      three: cases.slice(0, 3).every((one) => does("block", one, { reason: "threat", days: 1 }).ok),
      fourth: says(does("block", cases[3], { reason: "threat", days: 1 }), "limit"),
      one: does("delete", cases[3], { reason: "threat" }).ok,
      second: says(does("delete", cases[2], { reason: "threat" }), "limit"),
    };
    const lifting = list(ana, "blocks").blocks.map((one) => one.handle);
    facts.lifts = lifting.length === 4 && lifting.slice(0, 3).every((one) => does("lift", one).ok) && says(does("lift", lifting[3]), "limit") === true;
    // What the owner reads without an address for messages.
    does("yes", "x");
    const told = db("select string_agg(detail, '; ') from moderation.overview() where what like 'log %'");
    facts.which = ["limit, block", "limit, lift", "limit, delete"].every((part) => told.includes(`${ana.name}, ${part}`)) || told;
    ask("mod_end", SITE, ana.session, null, true);
    facts.lock = db("select reason from moderation.log where action = 'lock'") === "hid 0 and blocked 4 in the last hour or two";
    db("select moderation.unlock(); select moderation.lock()");
    facts.owner = db("select count(*) from moderation.log where action = 'lock' and moderator is null") === "1";
    db("select moderation.unlock()");
    return all({ ...facts, ben: Boolean(ben) });
  });
  await check("Moderation: whichever report somebody opens, the same 5 others of the account are the most that anybody sees", () => {
    full();
    const ana = moderator();
    const troll = person(DB);
    const texts = Array.from({ length: 9 }, (_, n) => (report(troll, `One of nine, number ${n}`), `One of nine, number ${n}`));
    const seen = new Set();
    const counts = [];
    for (const text of texts) {
      db("delete from moderation.log");
      const { others } = opened(ana, text).account;
      counts.push(others.length);
      others.forEach((one) => seen.add(one.text));
    }
    return all({ five: seen.size === 5 || [...seen], counts: counts.sort().join() === "4,4,4,4,4,5,5,5,5" || counts });
  });
  await check("Moderation: of an account that is deleted while the Vault doesn't answer, only the date of the block stays in the end", () => {
    full();
    const ana = moderator();
    const [troll, other] = [person(DB), person(DB)];
    report(troll, "Deleted without the Vault");
    report(other, "Still there afterwards");
    on(ana, "Deleted without the Vault", "block");
    on(ana, "Still there afterwards", "block");
    db("alter view vault.decrypted_secrets rename to away");
    db(`delete from auth.users where id = '${troll}'`);
    db("alter view vault.away rename to decrypted_secrets");
    const facts = { before: blocks().filter((one) => one.code).length === 2 };
    db("select moderation.delete_accounts()");
    facts.after = blocks().filter((one) => !one.code && !one.moderators && !one.browsers).length === 1;
    facts.other = blocked(other);
    return all(facts);
  });

  // --- 6. The jobs, the photo function, a copy of the database, and undoing ---
  // As pg_cron runs it: not inside a transaction, because these end several.
  const alone = (text) => execFileSync(program("psql"), ["-h", dir, "-U", "postgres", "-d", DB, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", text], options);
  const job = (name) => alone(db(`select command from cron.job where jobname = '${name}'`));
  // Today's clean-up and rewriting jobs, in their order.
  const cleanUp = () =>
    db("select command from cron.job where schedule in ('0,20,40 * * * *', '1,21,41 * * * *') order by schedule, jobname").split("\n").forEach((command) => alone(command.replace("pg_sleep(10)", "pg_sleep(0)")));
  const tidy = () => job("moderation-tidy");
  // What the job does with one of the reports of a block: sets the moment, then runs it.
  const dueNow = (id, column = "goes_at") => db(`update moderation.hidden set ${column} = now() - interval '1 second' where sighting_id = '${id}' and block_id is not null`);

  await check("Moderation: the job hides and brings back each report by itself and in its own second, and leaves one that got confirmed", () => {
    full();
    const ana = moderator();
    const trolls = [person(DB), person(DB), person(DB)];
    const others = trolls.map((who, n) => (report(who, `The judged one of number ${n}`), report(who, `The other one of number ${n}`)));
    trolls.forEach((_, n) => on(ana, `The judged one of number ${n}`, "block"));
    others.forEach((id) => dueNow(id));
    db(`update public.sightings set confirm_count = 2 where id = '${others[2]}'`);
    const start = Date.now();
    job("moderation-due");
    const took = Date.now() - start;
    const facts = {
      hidden: (row(others[0]).hidden === 2 && row(others[1]).hidden === 2) || others.map((id) => row(id).hidden),
      confirmed: row(others[2]).hidden === 0 && db(`select count(*) from moderation.hidden where sighting_id = '${others[2]}'`) === "0",
      apart: (took > 1900 && took < 20000) || took,
      own: db(`select count(distinct xmin::text) from public.sightings where id in ('${others.join("','")}')`) === "3",
    };
    act(ana, "lift", list(ana, "blocks").blocks.find((one) => one.report.text.endsWith("0")).handle);
    facts.notYet = row(others[0]).hidden === 2;
    db("update moderation.hidden set back_at = back_at + interval '1 hour' where back_at is not null");
    dueNow(others[0], "back_at");
    job("moderation-due");
    facts.back = row(others[0]).hidden === 0 && row(others[1]).hidden === 2;
    facts.schedule = db("select string_agg(jobname || ' ' || schedule, ', ' order by jobname) from cron.job where jobname like 'moderation%'") === "moderation-due * * * * *, moderation-tidy 3,23,43 * * * *";
    return all(facts);
  });
  await check("Moderation: two reports of a blocked account never vanish together, also when the job comes late", () => {
    full();
    const ana = moderator();
    const troll = person(DB);
    report(troll, "The one that was judged here");
    const others = [1, 2, 3, 4].map((n) => report(troll, `Number ${n} is late with the others`));
    on(ana, "The one that was judged here", "block");
    db("update moderation.hidden set goes_at = now() - interval '5 minutes' where goes_at is not null");
    const facts = {};
    for (let n = 1; n <= 4; n++) {
      // Everything that is due now, as the job takes it.
      db("select moderation.hide_or_bring_back(h.id) from moderation.hidden h where h.goes_at <= now()");
      const gone = others.filter((id) => row(id).hidden === 2).length;
      const next = Number(db("select coalesce(min(extract(epoch from goes_at - now())), 99) from moderation.hidden where goes_at is not null"));
      facts[`after ${n}`] = (gone === n && next > 19.5) || `${gone} are gone, the next one in ${next} seconds`;
      db("update moderation.hidden set goes_at = goes_at - interval '31 seconds' where goes_at is not null");
    }
    return all(facts);
  });
  // Two agree to delete the account behind this report.
  const agreed = (ana, ben, text) => {
    db("delete from moderation.log");
    on(ana, text, "delete");
    return act(ben, "yes", waiting(ben).handle).ok;
  };
  const there = (who) => db(`select count(*) from auth.users where id = '${who}'`) === "1";
  const setMarker = (id) => db(`set local role service_role; select public.marker_is_set('${id}')`);
  const offTheMap = (id) => db(`update public.sightings set expires_at = now() where id = '${id}'`);
  await check("Moderation: an account that is to be deleted stays while one of its reports is on the map, and goes with the first clean-up after that", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const troll = person(DB);
    const session = browser(troll);
    const judged = report(troll, "Two of us want it deleted");
    const good = report(troll, "Confirmed by many of us", "confirm_count = 3");
    photo(good);
    agreed(ana, ben, "Two of us want it deleted");
    setMarker(session);
    offTheMap(judged);
    tidy();
    const facts = { live: there(troll) && onMap(good), photo: db(`select count(*) from public.sighting_photos where sighting_id = '${good}'`) === "1" };
    offTheMap(good);
    tidy();
    facts.gone = !there(troll);
    facts.date = db("select count(*) from moderation.blocks where code is null and moderators is null and browsers is null and not waits") === "1";
    return all(facts);
  });
  await check("Moderation: a hidden report that is still live keeps such an account too, whether a block or a moderator hid it", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const [troll, other] = [person(DB), person(DB)];
    const facts = {};
    for (const [name, who, text] of [["block", troll, "Hidden by its block alone"], ["both", other, "Hidden by a moderator before"]]) {
      const id = report(who, text);
      const handle = opened(ana, text).account.case;
      if (name === "both") act(ana, "hide", shown(ana, text).handle, { reason: "threat" });
      act(ana, "delete", handle, { reason: "threat" });
      db("delete from moderation.log");
      act(ben, "yes", waiting(ben).handle);
      tidy();
      facts[name] = there(who) && row(id).hidden === 2 && db("select count(*) from moderation.blocks where waits") === "1";
      offTheMap(id);
      tidy();
      facts[`${name}, then gone`] = !there(who);
    }
    return all(facts);
  });
  await check("Moderation: without a live report, such an account goes when all its browsers have the marker, and with one when its block ends", () => {
    full();
    const [ana, ben] = [moderator(), moderator()];
    const [troll, late] = [person(DB), person(DB)];
    const sessions = [browser(troll), browser(troll)];
    browser(late);
    const judged = report(troll, "Two of us want it deleted");
    // Only blocked, and signed in nowhere.
    const plain = person(DB);
    report(plain, "Blocked, and nothing more");
    on(ben, "Blocked, and nothing more", "block");
    const good = report(late, "Confirmed by many of us", "confirm_count = 3");
    photo(good);
    const hidden = report(late, "Never comes back to ICEPik");
    on(ana, "Two of us want it deleted", "delete");
    offTheMap(judged);
    tidy();
    const facts = { asked: there(troll) && there(plain) };
    db(`update public.sightings set expires_at = now() + interval '1 hour' where id = '${judged}'`);
    act(ben, "yes", waiting(ben).handle);
    offTheMap(judged);
    on(ben, "Never comes back to ICEPik", "delete");
    act(ana, "yes", waiting(ana).handle);
    setMarker(sessions[0]);
    tidy();
    facts.waits = there(troll) && there(late);
    setMarker(sessions[1]);
    tidy();
    facts.gone = !there(troll) && there(late) && there(plain);
    facts.date = db("select count(*) from moderation.blocks where code is null and moderators is null and browsers is null and not waits") === "1";
    // The Vault doesn't answer on the last day: nothing goes by mistake, and the block stays for the next time.
    db(`update moderation.blocks set until = '${inDays(0)}' where waits; alter view vault.decrypted_secrets rename to away`);
    tidy();
    facts.vault = there(late) && db("select count(*) from moderation.blocks where waits") === "1";
    db("alter view vault.away rename to decrypted_secrets");
    tidy();
    facts.lastDay = !there(late);
    // Its reports are still live, and stay, no longer hidden, as whenever a block ends; its photos went.
    facts.reports = onMap(hidden) && onMap(good) && db(`select count(*) from public.sighting_photos where sighting_id = '${good}'`) === "0";
    // Somebody who logs out in the meantime isn't waited for.
    const third = person(DB);
    const only = browser(third);
    const last = report(third, "Logs out while it waits");
    agreed(ana, ben, "Logs out while it waits");
    offTheMap(last);
    tidy();
    facts.stays = there(third);
    db(`delete from auth.sessions where id = '${only}'`);
    tidy();
    facts.loggedOut = !there(third);
    return all(facts);
  });
  await check("Moderation: a new block at the last moment doesn't save an account from its deletion, and a block that ends lets its live reports go", () => {
    full();
    const [ana, ben, cat] = [moderator(), moderator(), moderator()];
    const troll = person(DB);
    browser(troll);
    report(troll, "Two agree to delete this one");
    on(ana, "Two agree to delete this one", "delete");
    act(ben, "yes", waiting(ben).handle);
    // Its last day is over, and the tidying hasn't run yet: it can post again.
    db(`update moderation.blocks set until = '${inDays(0)}' where waits`);
    const facts = { posts: Boolean(posts(troll)) };
    report(troll, "Posted after midnight at once");
    facts.blocked = on(cat, "Posted after midnight at once", "block", { days: 1 }).done === "blocked" && blocks().filter((one) => one.code).length === 1 && blocks().at(-1).waits;
    // The new block made it longer, so its live reports have to leave the map first.
    db("delete from auth.sessions");
    tidy();
    facts.stays = there(troll);
    db("update public.sightings set expires_at = now()");
    tidy();
    facts.gone = !there(troll);
    // Hidden by a block, and still live when it ends.
    const other = person(DB);
    const id = report(other, "Still live after the block");
    on(cat, "Still live after the block", "block", { days: 1.0 });
    facts.hidden = row(id).hidden === 2;
    db(`update moderation.blocks set until = '${inDays(0)}' where code is not null`);
    tidy();
    facts.back = row(id).hidden === 0 && onMap(id);
    // JSON can write the same number in another way.
    const handle = opened(ana, "Still live after the block").account.case;
    db(`insert into auth.sessions (user_id) values ('${other}')`);
    facts.number = db(`select moderation.act('${ana.name}', (select secret from moderation.sessions where moderator = '${ana.name}' and token_hash is not null), 'block', '${handle}', '{"reason": "threat", "days": 7.0}') ->> 'days'`) === "7";
    return all(facts);
  });
  await check("Moderation: what is over goes: blocks, sessions, lock keys, setup codes, unused passkeys, and the log after 90 days", () => {
    full();
    db("delete from moderation.sessions; delete from moderation.moderators");
    const [quiet, unused, old, here] = [moderator(), moderator(), moderator(), moderator()];
    const [code, passkey] = [added(), added()];
    calm();
    setup(passkey);
    ago(quiet, "seen_at", "3 minutes");
    ago(unused, "used_at", "11 minutes");
    ago(old, "started_at", "4 hours 1 minute");
    db(`update moderation.moderators set setup_until = now() - interval '1 minute' where name in ('${code.name}', '${passkey.name}');
        update moderation.settings set wrong_logins = array[now() - interval '11 minutes', now() - interval '1 minute'];
        insert into moderation.blocks (until, code) values ('${inDays(0)}', '\\x01'), ('${inDays(1)}', '\\x02');
        insert into moderation.log (moderator, action, hour) values ('x', 'old', date_trunc('hour', now()) - interval '90 days 1 hour'), ('x', 'young', date_trunc('hour', now()) - interval '89 days');
        insert into cron.job_run_details (command, start_time) values ('call moderation.hide_what_is_due()', now() - interval '25 hours'), ('call moderation.hide_what_is_due()', now()), ('another', now() - interval '9 days')`);
    tidy();
    const facts = {
      sessions: db(`select string_agg(moderator || case when token_hash is null and secret is null then ' ended' else ' open' end, ', ' order by moderator) from moderation.sessions`) === [`${quiet.name} ended`, `${unused.name} ended`, `${here.name} open`].sort().join(", ") || db("select * from moderation.sessions"),
      stillLocks: db(`select count(lock_hash) from moderation.sessions`) === "3",
      setup: db(`select count(*) from moderation.moderators where name in ('${code.name}', '${passkey.name}') and setup_hash is null and passkey is null`) === "2",
      others: db("select count(*) from moderation.moderators where passkey_confirmed and passkey is not null") === "4",
      wrong: db("select cardinality(wrong_logins) from moderation.settings") === "1",
      blocks: db("select string_agg(until::text, ' ') from moderation.blocks") === inDays(1),
      log: db("select string_agg(action, ' ') from moderation.log where action in ('old', 'young')") === "young",
      history: db("select string_agg(command, ', ' order by command) from cron.job_run_details") === "another, call moderation.hide_what_is_due()",
      open: ask("mod_alive", SITE, here.session).ok,
    };
    return all(facts);
  });
  await check("Moderation: every tidying forgets the finished runs of the job that hides reports, and no other job's", () => {
    db(`delete from cron.job_run_details;
        insert into cron.job_run_details (command, status, start_time, end_time) values
          ('call moderation.hide_what_is_due()', 'succeeded', now() - interval '2 minutes', now() - interval '1 minute'),
          ('call moderation.hide_what_is_due()', 'failed', now() - interval '1 minute', now()),
          ('call moderation.hide_what_is_due()', 'running', now() - interval '30 seconds', null),
          ('call moderation.hide_what_is_due()', 'lost', now() - interval '25 hours', null),
          ('another', 'succeeded', now() - interval '9 days', now() - interval '9 days'),
          ('another', 'failed', now() - interval '1 minute', now()),
          ('another', 'running', now() - interval '9 days', null)`);
    tidy();
    const left = db("select string_agg(command || ' ' || status, ', ' order by command, status) from cron.job_run_details");
    db("delete from cron.job_run_details");
    return left === "another failed, another running, another succeeded, call moderation.hide_what_is_due() running" || left;
  });
  await check("Moderation: after a report is gone, a copy of the database ties no account to a place: no row, no deleted row in a file, no sample, no trace of the moment", () => {
    full();
    db("delete from moderation.sessions; delete from moderation.moderators");
    const [ana, ben] = [moderator(), moderator()];
    const people = Array.from({ length: 8 }, () => person(DB));
    const sessions = people.map(browser);
    const pins = people.flatMap((who, n) => [report(who, `made up text number ${n} a`), report(who, `made up text number ${n} b`)]);
    pins.slice(8).forEach((id) => db(`update public.sightings set confirm_count = 2 where id = '${id}'`));
    const text = (n, which = "a") => `made up text number ${n} ${which}`;
    // Blocked, blocked and lifted, asked to be deleted, hidden, text taken off.
    db("update moderation.limits set an_hour = 99, a_day = 99 where an_hour is not null and what <> 'translate'");
    try {
      [0, 1, 2].forEach((n) => on(ana, text(n), "block"));
      act(ana, "lift", list(ana, "blocks").blocks.find((one) => one.report.text === text(1)).handle);
      on(ana, text(3), "delete");
      act(ben, "yes", waiting(ben).handle);
      hide(ben, text(4), { take_off: true });
      hide(ben, text(5));
      act(ana, "yes", waiting(ana).handle);
      db(`insert into moderation.picks select id from public.sightings where description = '${text(6)}'`);
    } finally {
      db("update moderation.limits l set an_hour = o.h, a_day = o.d from (values ('open', 5, 15), ('hide', 5, 20), ('hide_ownerless', 20, 60), ('ask_hide', 3, 10), ('block', 3, 8), ('lift', 3, 8), ('delete', 1, 3), ('yes', 5, 15), ('no', 10, 30), ('restore', 10, 30)) o(w, h, d) where o.w = l.what");
    }
    const bytes = (id) => Buffer.from(id.replaceAll("-", ""), "hex");
    // Every table of the site with its indexes, as files on the disk.
    const look = () => {
      db("analyze");
      alone("checkpoint");
      const files = db(`with t as (select oid, reltoastrelid from pg_class where relkind = 'r' and (relnamespace = 'moderation'::regnamespace or oid = 'public.map_removals'::regclass))
        select pg_relation_filepath(c.oid) from pg_class c where pg_relation_filepath(c.oid) is not null and (c.oid in (select oid from t union select reltoastrelid from t)
          or c.oid in (select indexrelid from pg_index where indrelid in (select oid from t union select reltoastrelid from t)))`).split("\n").map((file) => readFileSync(join(data, file)));
      const holds = (what) => what.filter((part) => files.some((file) => file.includes(part))).length;
      return {
        accounts: holds(people.map(bytes)), sessions: holds(sessions.map(bytes)), reports: holds(pins.map(bytes)), texts: holds([Buffer.from("made up text")]),
        samples: Number(db("select count(*) from pg_stats where schemaname = 'moderation' or tablename = 'map_removals'")),
        // Rows that the same transaction wrote or locked as an account's or a report's.
        together: Number(db(`with ours as (${["sessions", "moderators", "blocks", "hidden", "requests", "picks", "log"].map((name) => `select xmin::text as a, nullif(xmax::text, '0') as b from moderation.${name}`).join(" union all ")}),
          theirs as (select xmin::text as a, nullif(xmax::text, '0') as b from public.profiles union all select xmin::text, nullif(xmax::text, '0') from public.sightings)
          select count(*) from ours, theirs where array[ours.a, ours.b] && array[theirs.a, theirs.b]`)),
        moments: Number(db(`select count(distinct x) from (${["sessions", "moderators", "blocks", "log", "limits"].map((name) => `select xmin::text as x from moderation.${name}`).join(" union all ")}) t`)),
        order: db("select (select string_agg(id::text, ' ' order by ctid) = string_agg(id::text, ' ' order by id) from moderation.blocks) and (select string_agg(id::text, ' ' order by ctid) = string_agg(id::text, ' ' order by id) from moderation.log)"),
      };
    };
    const before = look();
    db("update public.sightings set expires_at = now()");
    cleanUp();
    tidy();
    const now = look();
    return all({
      power: (before.reports > 8 && before.texts === 1 && before.together > 0 && before.moments > 3) || before,
      gone: JSON.stringify(now) === JSON.stringify({ accounts: 0, sessions: 0, reports: 0, texts: 0, samples: 0, together: 0, moments: 1, order: "t" }) || now,
      blocks: db("select count(*) from moderation.blocks") === "4" && db("select count(*) from moderation.hidden") === "0" && db("select count(*) from moderation.requests") === "0",
      // The accounts are blocked all the same.
      works: blocked(people[0]) === true && blocked(people[2]) === true && Boolean(posts(people[1])),
    });
  });
  await check("Moderation: the tidying gets out of the way of posts and calls, and each of its steps stands alone", async () => {
    full();
    const ana = moderator();
    // Something reads the log for 4 seconds. A post, which needs other tables of
    // the site, doesn't have to wait as long.
    const slow = together("select 1 from moderation.log; select pg_sleep(4)", DB);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const start = Date.now();
    const old = "insert into moderation.log (moderator, action, hour) values ('x', 'old', now() - interval '100 days'); insert into cron.job_run_details (command, start_time) values ('call moderation.hide_what_is_due()', now() - interval '2 days')";
    const left = () => db("select (select count(*) from moderation.log where action = 'old') + (select count(*) from cron.job_run_details)");
    db(`delete from cron.job_run_details; ${old}`);
    const tidying = together("select pg_sleep(0.3)", DB).then(() => {
      const from = Date.now();
      posts(person(DB));
      return Date.now() - from;
    });
    const ended = new Promise((resolve, reject) =>
      execFile(program("psql"), ["-h", dir, "-U", "postgres", "-d", DB, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", "call moderation.tidy()"], options, (error) => (error ? reject(error) : resolve())));
    const waited = await tidying;
    await Promise.all([slow, ended]);
    const tidied = left() === "0";
    db(`${old}; alter table moderation.picks rename to away`);
    let broken;
    try {
      tidy();
      broken = left() === "0" || left();
    } finally {
      db("alter table moderation.away rename to picks");
    }
    return all({ finished: Date.now() - start < 20000, waited: waited < 1500 || waited, tidied, broken, alive: ask("mod_alive", SITE, ana.session).ok });
  });
  await check("Moderation: the photo function hands out a photo only with the site key, an open session and a handle of it, and logs nothing about it", async () => {
    full();
    const ana = moderator();
    const id = report(person(DB), "A report with a photo to show");
    const file = photo(id);
    const { photos, handle } = shown(ana, "A report with a photo to show");
    const sender = await loadSender("moderation-photo");
    const asked = [];
    let stored = new Response(Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]));
    const answer = async (url, body) => {
      asked.push(url);
      if (url.endsWith("/rest/v1/rpc/mod_photo")) {
        const { p_site_key, p_session, p_photo } = JSON.parse(body);
        return new Response(db(`set local role service_role; ${call("mod_photo", p_site_key, p_session, p_photo)}`));
      }
      return stored;
    };
    const get = async (given, how = answer) => {
      asked.length = 0;
      const said = await sender.call({ site_key: SITE, session: ana.session, photo: photos[0], ...given }, how);
      return { status: said.status, log: said.log, type: said.answer.headers.get("content-type"), cache: said.answer.headers.get("cache-control"), body: Buffer.from(await said.answer.arrayBuffer()) };
    };
    const word = (said, status, text) => (said.status === status && said.body.toString() === text && !said.log && asked.length === 1) || { ...said, body: said.body.toString() };
    const right = await get({});
    const facts = {
      right: (right.status === 200 && right.type === "image/jpeg" && right.cache === "no-store" && right.body.length === 6 && right.log === "") || right,
      file: asked[1] === `http://sender.invalid/storage/v1/object/sighting-photos/${file}.jpg` || asked,
      siteKey: word(await get({ site_key: "wrong" }), 403, "closed"),
      session: word(await get({ session: random() }), 401, "session"),
      handle: word(await get({ photo: handle }), 404, "gone"),
      noPhoto: (await get({ photo: 5 })).status === 400 && asked.length === 0,
      long: (await get({ photo: "x".repeat(3000) })).status === 400 && asked.length === 0,
    };
    stored = new Response("no", { status: 400 });
    facts.purged = (await get({})).status === 404;
    const failed = await get({}, async () => { throw new Error(`secret ${file}`); });
    facts.failure = (failed.status === 500 && failed.body.toString() === "error" && failed.log === '{"event":"moderation-photo","error":"unexpected"}') || failed;
    const down = await get({}, async () => new Response("x", { status: 503 }));
    facts.down = (down.status === 500 && down.log === '{"event":"moderation-photo","error":"lookup_failed"}') || down;
    db("select moderation.lock()");
    facts.locked = word(await get({}), 403, "closed");
    db("select moderation.unlock()");
    return all(facts);
  });
  // --- Translations --------------------------------------------------------
  // What the translation function asks, in one answer as it gets it.
  const start = (who, handle, again = false, site = SITE) => db(`set local role service_role; ${call("mod_translate", site, who.session, handle, again)}`);
  const begun = (...what) => JSON.parse(start(...what));
  const finish = (who, handle, ticket, answered = true, text = "English") => JSON.parse(db(`set local role service_role; ${call("mod_translated", SITE, who.session, handle, ticket, answered, text)}`));
  // What ICEPik's own server asks for a reader.
  const reader = (id) => table(`select * from public.start_translation('${id}', 'en', 15000)`)[0];
  const keptOf = (id) => table(`select language, translated, asked_at is null as done from public.sighting_translations where sighting_id = '${id}'`);
  const usedToday = () => Number(db("select coalesce(sum(characters_used), 0) from public.translation_usage"));
  const byModerators = () => Number(db("select coalesce(sum(characters), 0) from moderation.translated_characters"));
  const fresh = () => {
    full();
    db("delete from public.translation_usage; delete from moderation.translated_characters; delete from moderation.translations");
  };

  await check("Moderation: a text on the map uses the one translation that ICEPik keeps, and its characters count once", () => {
    fresh();
    const [ana, ben] = [moderator(), moderator()];
    const id = report(person(DB), "Tres camionetas en la calle");
    const handle = shown(ana, "Tres camionetas en la calle").handle;
    const first = begun(ana, handle);
    const facts = {
      ask: (first.state === "ask" && first.original === "Tres camionetas en la calle" && Boolean(first.ticket)) || first,
      readerWaits: reader(id).state === "wait",
      wait: begun(ana, handle, true).state === "wait",
      done: finish(ana, handle, first.ticket, true, "Three vans in the street").ok,
      kept: JSON.stringify(keptOf(id)) === '[{"language":"en","translated":"Three vans in the street","done":true}]' || keptOf(id),
      reader: reader(id).translated === "Three vans in the street",
      other: begun(ben, shown(ben, "Tres camionetas en la calle").handle).translated === "Three vans in the street",
      once: usedToday() === 27 && byModerators() === 27,
    };
    // The other way round: a reader was first.
    const id2 = report(person(DB), "Una patrulla en la esquina");
    const asked = reader(id2);
    db(`select public.finish_translation('${id2}', 'en', '${asked.ticket}', true, 'A patrol at the corner')`);
    facts.byReader = begun(ana, shown(ana, "Una patrulla en la esquina").handle).translated === "A patrol at the corner" && byModerators() === 27;
    // Google didn't answer: the next one may ask again.
    const id3 = report(person(DB), "Una redada en la fábrica");
    const failed = begun(ana, shown(ana, "Una redada en la fábrica").handle);
    facts.failed = finish(ana, shown(ana, "Una redada en la fábrica").handle, failed.ticket, false, null).ok && keptOf(id3).length === 0 && reader(id3).state === "ask";
    // In English already.
    const id4 = report(person(DB), "It is in English already");
    const same = shown(ana, "It is in English already").handle;
    finish(ana, same, begun(ana, same).ticket, true, null);
    facts.english = (({ state, translated }) => state === "saved" && translated === null)(begun(ana, same)) && keptOf(id4)[0].done;
    return all(facts);
  });
  await check("Moderation: the translation of a hidden text, or of one that was taken off, is never kept, also when it is hidden while Google answers", () => {
    fresh();
    const [ana, ben] = [moderator(), moderator()];
    const off = report(person(DB), "Un texto que se oculta");
    const taken = confirmed("Un texto que se quita");
    hide(ana, "Un texto que se oculta");
    hide(ana, "Un texto que se quita", { take_off: true });
    const facts = {};
    for (const [text, id] of [["Un texto que se oculta", off], ["Un texto que se quita", taken]]) {
      const { handle } = listed(ben, text);
      const said = begun(ben, handle);
      facts[text] = (said.state === "ask" && said.original === text && said.ticket === null && keptOf(id).length === 0) || said;
      facts[`${text}, answered`] = finish(ben, handle, null, true, "Hidden words").ok && keptOf(id).length === 0;
      facts[`${text}, for readers`] = reader(id).state === "gone" || reader(id);
      facts[`${text}, again`] = begun(ben, handle).state === "ask";
    }
    facts.counted = usedToday() === 2 * (22 + 21) && byModerators() === usedToday();
    const id = report(person(DB), "Se oculta mientras tanto");
    const { handle } = shown(ben, "Se oculta mientras tanto");
    const { ticket } = begun(ben, handle);
    hide(ana, "Se oculta mientras tanto");
    facts.meanwhile = Boolean(ticket) && finish(ben, handle, ticket, true, "Hidden meanwhile").ok && keptOf(id).length === 0;
    facts.nowhere = db("select count(*) from public.sighting_translations") === "0";
    // Nor does the log know of any of it.
    facts.log = db("select count(*) from moderation.log where action like '%transl%'") === "0";
    return all(facts);
  });
  await check("Moderation: translating an account's other report leaves no trace on the map, and doesn't tell when it leaves", () => {
    fresh();
    const ana = moderator();
    const who = person(DB);
    report(who, "The one that is opened");
    const id = report(who, "Otro texto de la cuenta");
    report(who);
    const others = opened(ana, "The one that is opened").account.others;
    const { handle } = others.find((one) => one.text);
    const said = begun(ana, handle);
    const facts = {
      ask: (said.state === "ask" && said.original === "Otro texto de la cuenta" && said.ticket === null) || said,
      done: finish(ana, handle, null, true, "Another text").ok,
      noTrace: keptOf(id).length === 0 && reader(id).state === "ask",
      noText: others.find((one) => !one.text).handle === null,
      // It is only good for the text.
      onlyText: says(act(ana, "hide", handle, { reason: "threat" }), "gone") === true && JSON.parse(db(`set local role service_role; ${call("mod_photo", SITE, ana.session, handle)}`)).code === "gone",
    };
    // A reader's request for this very report, on its way or kept, looks the
    // same as one for another report with the same text.
    facts.onItsWay = begun(ana, handle).state === "ask";
    db("delete from public.sighting_translations");
    const twin = report(person(DB), "Otro texto de la cuenta");
    db(`insert into public.sighting_translations values ('${twin}', 'en', 'From the twin', null)`);
    facts.twin = begun(ana, handle).translated === "From the twin";
    db(`delete from public.sighting_translations; insert into public.sighting_translations values ('${id}', 'en', 'From itself', null)`);
    facts.itself = begun(ana, handle).translated === "From itself";
    db("delete from public.sighting_translations");
    db(`update public.sightings set expires_at = now() where id = '${id}'`);
    facts.left = begun(ana, handle).state === "ask" || "it says that the report has left the map";
    db(`update public.sightings set expires_at = now() + interval '1 hour', hidden = 2 where id = '${id}'`);
    facts.hidden = begun(ana, handle).state === "ask";
    return all(facts);
  });
  await check("Moderation: a moderator can have 30 texts translated in an hour and 100 in a day, counting every press", () => {
    fresh();
    const [ana, ben] = [moderator(), moderator()];
    const id = report(person(DB), "Lo mismo otra vez");
    db(`insert into public.sighting_translations values ('${id}', 'en', 'The same again', null)`);
    const handle = shown(ana, "Lo mismo otra vez").handle;
    const presses = (who, what) => Array.from({ length: 32 }, () => begun(who, what)).filter((said) => said.ok).length;
    const facts = { hour: presses(ana, handle) === 30, code: says(((s) => ({ ok: s.ok, code: s.code }))(begun(ana, handle)), "limit") };
    facts.waiting = begun(ana, handle, true).ok === true;
    facts.others = begun(ben, shown(ben, "Lo mismo otra vez").handle).ok === true;
    const back = (hours) => db(`delete from moderation.translations; insert into moderation.translations values ${hours.map(([ago, many]) => `('${ana.name}', date_trunc('hour', now()) - interval '${ago} hours', ${many})`).join(", ")}`);
    back([[1, 29]]);
    facts.hourBefore = presses(ana, handle) === 1;
    back([[2, 30], [5, 30], [23, 25]]);
    facts.day = presses(ana, handle) === 15 || "not 100 a day";
    // A handle that isn't one counts too, so that nobody can try them out.
    back([[2, 1]]);
    facts.madeUp = begun(ana, "x".repeat(64)).code === "gone" && db(`select sum(how_many) from moderation.translations where moderator = '${ana.name}'`) === "2";
    back([[24, 7], [25, 5], [40, 9]]);
    db("insert into moderation.translated_characters values ((now() at time zone 'UTC')::date - 1, 50); select moderation.end_what_is_over()");
    facts.goes = db("select string_agg(how_many::text, ',') from moderation.translations") === "7" && db("select count(*) from moderation.translated_characters where utc_day < (now() at time zone 'UTC')::date") === "0";
    facts.left = !("translate" in list(ana, "reports").left);
    return all(facts);
  });
  await check("Moderation: all moderators together get 7,500 of the 15,000 characters a day, and no more than the readers leave", () => {
    fresh();
    const [ana, ben] = [moderator(), moderator()];
    const id = report(person(DB), "x".repeat(280));
    const other = report(person(DB), "Un texto corto");
    const facts = {};
    const spent = (moderators, everybody) => db(`delete from public.sighting_translations; delete from public.translation_usage; delete from moderation.translated_characters;
      insert into moderation.translated_characters values ((now() at time zone 'UTC')::date, ${moderators}); insert into public.translation_usage values ((now() at time zone 'UTC')::date, ${everybody})`);
    const off = report(person(DB), "y".repeat(280));
    hide(ana, "y".repeat(280));
    const [onMapHandle, hiddenHandle, short] = [shown(ana, "x".repeat(280)).handle, listed(ana, "y".repeat(280)).handle, shown(ben, "Un texto corto").handle];
    for (const [where, handle] of [["map", onMapHandle], ["hidden", hiddenHandle]]) {
      spent(7220, 7220);
      facts[`${where}, just enough`] = begun(ana, handle).state === "ask" && usedToday() === 7500 && byModerators() === 7500;
      spent(7221, 7221);
      facts[`${where}, one too many`] = begun(ana, handle).code === "day" && usedToday() === 7221 && byModerators() === 7221;
      spent(0, 14720);
      facts[`${where}, the readers' day`] = begun(ana, handle).state === "ask" && usedToday() === 15000;
      spent(0, 14721);
      facts[`${where}, the readers' day is over`] = begun(ana, handle).code === "day" && usedToday() === 14721 && byModerators() === 0;
    }
    spent(7500, 7500);
    facts.refused = begun(ben, short).code === "day" && keptOf(other).length === 0;
    facts.readerStill = reader(other).state === "ask";
    db(`update public.sighting_translations set translated = 'A short text', asked_at = null where sighting_id = '${other}'`);
    facts.keptStill = begun(ben, short).translated === "A short text";
    // The same number in the app and in the database.
    const inApp = Number(readFileSync(new URL("../../app/api/translate/route.ts", import.meta.url), "utf8").match(/DAILY_LIMIT = ([\d_]+)/)[1].replace("_", ""));
    facts.sameNumber = db("select prosrc from pg_proc where proname = 'mod_translate'").includes(`daily_limit constant integer := ${inApp};`);
    return all({ ...facts, there: Boolean(id && off) });
  });
  await check("Moderation: the translation function gives Google only the text and the language, hands out nothing after a lock or a logout, and logs nothing about it", async () => {
    fresh();
    const [ana, ben] = [moderator(), moderator()];
    const words = 'Dos "agentes" \\ en la calle 🚐';
    const id = report(person(DB), words);
    const { handle } = shown(ana, words);
    const sender = await loadSender("moderation-translate");
    const asked = [];
    const google = (text, from = "es", status = 200) => () => Response.json({ data: { translations: [{ translatedText: text, detectedSourceLanguage: from }] } }, { status });
    let googleSays = google("Two agents");
    const sizes = new Set();
    const saving = new Set();
    const answer = async (url, body, init) => {
      asked.push({ url, body, headers: init.headers, redirect: init.redirect });
      if (url.includes("googleapis")) return googleSays();
      const { p_site_key, p_session, p_text, ...more } = JSON.parse(body);
      saving.add(Buffer.byteLength(body));
      const name = url.split("/").at(-1);
      if (init.headers["accept-encoding"] !== "identity") saving.add("compressed");
      const said = db(`set local role service_role; ${call(name, p_site_key, p_session, p_text, ...Object.values(more))}`);
      if (name === "mod_translate") sizes.add(Buffer.byteLength(said));
      return new Response(said);
    };
    const lengths = new Set();
    const logs = [];
    const get = async (given = {}, how = answer) => {
      asked.length = 0;
      const said = await sender.call({ site_key: SITE, session: ana.session, text: handle, ...given }, how);
      const body = Buffer.from(await said.answer.arrayBuffer());
      lengths.add(body.length);
      logs.push(said.log);
      return { status: said.status, log: said.log, cache: said.answer.headers.get("cache-control"), said: JSON.parse(body.toString()) };
    };
    const forget = () => db("delete from public.sighting_translations; delete from moderation.translations");
    const is = (said, expected, log = "") => (JSON.stringify(said.said) === JSON.stringify(expected) && said.log === log) || said;
    const no = (code) => ({ ok: false, code });
    const line = (error) => JSON.stringify({ event: "moderation-translate", error });
    const right = await get();
    const facts = { right: is(right, { ok: true, text: "Two agents" }), store: right.cache === "no-store, no-transform" };
    const [, toGoogle, last] = asked;
    facts.google = asked.length === 3 && toGoogle.url === "https://translation.googleapis.com/language/translate/v2" && toGoogle.redirect === "manual";
    facts.onlyText = toGoogle.body === JSON.stringify({ q: words, target: "en", format: "text" }) || toGoogle.body;
    facts.headers = JSON.stringify(toGoogle.headers) === '{"content-type":"application/json","X-goog-api-key":"test-google-key"}' || toGoogle.headers;
    facts.last = last.url.endsWith("/mod_translated") && keptOf(id)[0]?.translated === "Two agents";
    facts.keyOnlyThere = asked.filter((one) => JSON.stringify(one).includes("test-google-key")).length === 1;
    facts.saved = is(await get(), { ok: true, text: "Two agents" }) === true && asked.length === 1;
    forget();
    googleSays = google(words, "en");
    facts.english = is(await get(), { ok: true, text: null });
    forget();
    googleSays = google("\u0001".repeat(4000));
    facts.longest = (await get()).said.text?.length === 4000;
    facts.longestAgain = (await get()).said.text?.length === 4000 && asked.length === 1;
    for (const [what, how, log] of [
      ["refused", google("x", "es", 403), "google_answered_403"], ["empty", google("  "), "no_usable_answer_from_google"], ["noLanguage", google("x", ""), "no_usable_answer_from_google"], ["tooLong", google("x".repeat(4001)), "no_usable_answer_from_google"],
      ["nothing", () => new Response("no"), "no_usable_answer_from_google"], ["broken", () => { throw new Error(`secret ${words}`); }, "no_usable_answer_from_google"],
    ]) {
      forget();
      googleSays = how;
      facts[what] = is(await get(), no("failed"), line(log)) === true && keptOf(id).length === 0;
    }
    // Locked, logged out or taken over while Google answers.
    const during = async (happens) => {
      forget();
      googleSays = () => (happens(), google("Two agents")());
      return get();
    };
    facts.lockedMeanwhile = is(await during(() => db("update moderation.settings set locked = true")), no("closed"));
    facts.locked = is(await get(), no("closed")) === true && asked.length === 1;
    db("update moderation.settings set locked = false");
    facts.loggedOutMeanwhile = is(await during(() => ask("mod_end", SITE, ana.session, null, false)), no("session"));
    facts.loggedOut = is(await get(), no("session")) === true && asked.length === 1;
    const { handle: his } = shown(ben, words);
    forget();
    googleSays = google("Two agents");
    const as = { session: ben.session, text: his };
    facts.noSecondLook = is(await get(as, async (url, ...more) => (url.endsWith("mod_translated") ? new Response("x", { status: 503 }) : answer(url, ...more))), no("failed"), line("second_look_failed"));
    forget();
    facts.siteKey = is(await get({ ...as, site_key: "wrong" }), no("closed"));
    facts.hers = is(await get({ ...as, text: handle }), no("gone"));
    facts.down = is(await get(as, async () => new Response("x", { status: 503 })), no("failed"), line("lookup_failed"));
    // A reader's request is on its way: waits, asks nobody, then gives up.
    forget();
    reader(id);
    const waited = await get(as);
    facts.waits = is(waited, no("failed")) === true && !asked.some((one) => one.url.includes("googleapis")) && asked.length > 5 && db(`select sum(how_many) from moderation.translations where moderator = '${ben.name}'`) === "1";
    facts.noText = (await get({ text: 5 })).status === 400 && asked.length === 0;
    facts.long = (await get({ text: "x".repeat(3000) })).status === 400 && asked.length === 0;
    facts.oneLength = lengths.size === 1 && sizes.size === 1 && saving.size === 1 ? true : { lengths: [...lengths], sizes: [...sizes], saving: [...saving] };
    facts.logs = !logs.some((one) => one && !/^\{"event":"moderation-translate","error":"[a-z_0-9]+"\}$/.test(one));
    return all(facts);
  });
  await check("Moderation: every function refuses a visitor, an account, a moderator without the passkey, a removed one, after logging out and while the site is locked", () => {
    full();
    const [ana, gone, out] = [moderator(), moderator(), moderator()];
    report(person(DB), "The report for everybody here");
    const handle = shown(ana, "The report for everybody here").handle;
    const secret = (who) => db(`select secret from moderation.sessions where moderator = '${who.name}' and token_hash is not null`);
    const id = db("select id from public.sightings");
    const handles = Object.fromEntries([gone, out].map((who) => [who.name, db(`select moderation.handle('${secret(who)}', 'report', '${id}')`)]));
    const ACTIONS = ["open", "hide", "restore", "block", "delete", "lift", "yes", "no"];
    const choices = { open: { reason: "threat" }, hide: { reason: "threat" }, block: { reason: "threat", days: 1 }, delete: { reason: "threat" } };
    const LISTS = ["reports", "waiting", "hidden", "blocks"];
    const picture = (who, session) => JSON.parse(db(`set local role service_role; ${call("mod_photo", SITE, session, handles[who.name] ?? handle)}`));
    const english = (who, session) => [["mod_translate", false], ["mod_translated", null, true, "x"]].map(([name, ...more]) => JSON.parse(db(`set local role service_role; ${call(name, SITE, session, handles[who.name] ?? handle, ...more)}`)));
    // Everything with a session, as somebody whose session isn't open.
    const everything = (who, session, code) => {
      const said = [ask("mod_alive", SITE, session), picture(who, session), ...english(who, session), ...LISTS.map((name) => ask("mod_read", SITE, session, name)), ...ACTIONS.map((action) => act({ ...who, session }, action, handles[who.name] ?? handle, choices[action] ?? {}))];
      return said.every((one) => says(one, code) === true) || said;
    };
    const facts = { visitor: everything(ana, null, "session"), madeUp: everything(ana, random(), "session") };
    // An account, with everything right but its role.
    const calls = [call("mod_challenge", SITE, null, "login", null, null), call("mod_login", SITE, ana.login_name, ana.password, "x", "x", "x", "x", null), call("mod_alive", SITE, ana.session), call("mod_read", SITE, ana.session, "reports"),
      call("mod_act", SITE, ana.session, "open", handle, {}, "x", "x", "x", "x"), call("mod_end", SITE, ana.session, ana.lock, true), call("mod_photo", SITE, ana.session, handle),
      call("mod_translate", SITE, ana.session, handle, false), call("mod_translated", SITE, ana.session, handle, null, true, "x")];
    facts.account = calls.every((one) => fails(() => db(`set local role authenticated; ${one}`), "permission denied") === true);
    facts.serverOnlyAsVisitor = calls.slice(-3).every((one) => fails(() => db(`set local role anon; ${one}`), "permission denied") === true);
    // Her session is stolen, but not her passkey: only looking works.
    facts.noPasskey = ACTIONS.every((action) => says(act({ ...ana, phone: phone() }, action, handle, choices[action] ?? {}), "passkey") === true && says(act(ana, action, handle, choices[action] ?? {}, { answer: [null, null, null] }), "passkey") === true);
    facts.nothingDone = row(id).hidden === 0 && db("select count(*) from moderation.log where action <> 'passkey'") === "0" && blocks().length === 0;
    db(`select moderation.remove_moderator('${gone.name}')`);
    facts.removed = everything(gone, gone.session, "session");
    ask("mod_end", SITE, out.session, null, false);
    facts.loggedOut = everything(out, out.session, "session");
    db("select moderation.lock()");
    // With a session as if the lock had forgotten it.
    db(`insert into moderation.sessions (moderator, token_hash, secret, seen_at, used_at) values ('${ana.name}', '\\x${hash(ana.session).toString("hex")}', '\\x00', now(), now())`);
    const said = [ask("mod_alive", SITE, ana.session), picture(ana, ana.session), ...english(ana, ana.session), ask("mod_challenge", SITE, null, "login", null, null), ...LISTS.map((name) => ask("mod_read", SITE, ana.session, name)),
      ...ACTIONS.map((action) => act(ana, action, handle, choices[action] ?? {}, { question: older(1, ana.session, action, handle, choices[action] ?? {}) }))];
    facts.locked = said.every((one) => says(one, "closed") === true) || said;
    db("select moderation.unlock()");
    return all(facts);
  });
  await check("Moderation: the undo script leaves nothing hidden or private behind, and brings no hidden report back", () => {
    full();
    const ana = moderator();
    const [troll, other] = [person(DB), person(DB)];
    const hidden = report(other, "Hidden before the undoing");
    const bare = confirmed("Bare before the undoing");
    photo(bare);
    report(troll, "Blocked before the undoing");
    hide(ana, "Hidden before the undoing");
    hide(ana, "Bare before the undoing", { take_off: true });
    on(ana, "Blocked before the undoing", "block");
    copy("undo", DB);
    const said = [1, 2].map(() => sql(read("undo_moderation.sql"), "undo").split("\n").at(-1));
    const there = (text) => sql(text, "undo");
    return all({
      said: said.join() === "t,t" || said,
      reports: there(`select string_agg(coalesce(description, '-'), ',') from public.sightings`) === "-" || there("select string_agg(coalesce(description, '-'), ',') from public.sightings"),
      hidden: there(`select count(*) from public.sightings where id = '${hidden}'`) === "0",
      photos: there("select count(*) from public.sighting_photos") === "0",
      vault: there("select count(*) from vault.secrets") === "0",
      jobs: there("select count(*) from cron.job where jobname like 'moderation%'") === "0",
      posts: Boolean(sql(asPerson(troll, "insert into public.sightings (lat, lng, category) values (39.95, -75.16, 'patrol') returning id"), "undo")),
    });
  });
  await check("Moderation: no answer that the site ever got holds an id, a username, an exact place or the end of a block", () => {
    const text = answers.join("\n");
    const found = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|test_\d+|icepik\.invalid|"(lat|lng|until|username|reporter_id|voter_id|created_at|expires_at)"|(?<!T\d\d:\d\d:)39\.9\d|-75\.1\d/);
    return (answers.length > 100 || pattern !== undefined) && !found ? true : `${answers.length} answers, ${found?.[0]}`;
  });

  return { answers };
}
