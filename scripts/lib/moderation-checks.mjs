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
  const opened = (who, text, reason = "not_true") => act(who, "open", shown(who, text).handle, { reason });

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
    const { handle, photos, ...rest } = one;
    return all({
      two: said.first.length + said.others.length === 2,
      seen: JSON.stringify(Object.entries(rest).sort()) === JSON.stringify(Object.entries({ kind: "raid", place: "Market St & 52nd St", minutes: 12, text: "At the corner, two cars", agents: 2, vehicles: 1, yes: 1, no: 0, status: "unverified", taken_off: false, needs_second: false, asked: false, disputed: false, same_text: false }).sort()) || rest,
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
    const about = (said) => (({ live, disputed, posted, age, block_needs_second }) => [live, disputed, posted, age, block_needs_second].join())(said.account);
    report(who, "The first of eight reports");
    aged(who, 0, 1);
    const facts = { new: about(opened(ana, "The first of eight reports")) === "1,none,<5,<day,false" || "new" };
    for (let n = 2; n <= 5; n++) report(who, `Number ${n} of eight reports`);
    db(`update public.sightings set dispute_count = 2 where description like 'Number 2%'`);
    aged(who, 3, 5);
    facts.five = about(opened(ana, "The first of eight reports")) === "2-5,some,5-20,<week,false" || about(opened(ana, "The first of eight reports"));
    for (let n = 6; n <= 8; n++) report(who, `Number ${n} of eight reports`);
    const other = report(person(DB), "From somebody else here");
    photo(other);
    db(`update public.sightings set dispute_count = 2 where description like 'Number%'`);
    aged(who, 8, 21);
    db("delete from moderation.log");
    const [a, b] = [opened(ana, "The first of eight reports"), opened(ben, "The first of eight reports")];
    facts.many = about(a) === ">5,most,>20,older,true" || about(a);
    aged(who, 8, 20);
    facts.twenty = about(opened(ana, "The first of eight reports")) === ">5,most,5-20,older,false";
    aged(who, 6, 21);
    facts.week = about(opened(ana, "The first of eight reports")) === ">5,most,>20,<week,false";
    const texts = (said) => said.account.others.map((one) => one.text);
    facts.others = a.account.others.length === 5 && texts(a).every((text) => /^Number \d of eight reports$/.test(text));
    facts.same = [...texts(a)].sort().join() === [...texts(b)].sort().join() || `${texts(a)} and ${texts(b)}`;
    facts.keys = a.account.others.every((one) => Object.keys(one).sort().join() === "kind,photos,text");
    // In random order: 8 times the same one happens once in 120^7.
    db("delete from moderation.log");
    db("update moderation.limits set an_hour = 100, a_day = 100 where what = 'open'");
    const seen = Array.from({ length: 8 }, () => opened(ana, "The first of eight reports"));
    db("update moderation.limits set an_hour = 5, a_day = 15 where what = 'open'");
    facts.order = new Set(seen.map((said) => texts(said).join())).size > 1;
    facts.cases = new Set(seen.map((said) => said.account.case_number)).size > 1 && seen.every((said) => said.account.case_number >= 1000 && said.account.case_number <= 9999);
    facts.nothingElse = Object.keys(a.account).sort().join() === "age,block_needs_second,case,case_number,disputed,gone,live,others,posted" || Object.keys(a.account).sort().join();
    facts.log = db(`select string_agg(distinct concat_ws(' ', moderator, action, reason, hour = date_trunc('hour', now())), ', ') from moderation.log where action = 'open'`) === `${ana.name} open not_true t`;
    db(`delete from auth.users where id = '${who}'; delete from moderation.log`);
    const gone = opened(ana, "The first of eight reports");
    facts.gone = JSON.stringify(gone.account) === '{"gone":true}' || gone;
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

  return { answers };
}
