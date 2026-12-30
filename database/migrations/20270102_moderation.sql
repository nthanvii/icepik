-- =====================================================================
-- ICEPik migration, January 2027: the moderation site. NOT FINISHED YET:
-- don't run it on a real project.
--
-- For a project that already ran 20261231_old_sightings.sql, and the alerts
-- (20261125) and the translations (20261221) too. A fresh project doesn't
-- need this file: icepik_schema.sql includes all of it.
--
-- It is one transaction (if any statement fails, nothing changes) and safe
-- to run more than once. "deadlock detected" or "lock timeout" means that
-- somebody used the app at that moment, and that nothing changed: run it
-- again. The app works with the database before and after it. The last lines
-- should all say true. After any earlier file of this folder runs again, run
-- this one again too. database/undo_moderation.sql takes it all back.
--
-- What it changes:
--   * A few chosen moderators can hide a harmful report, or only its text and
--     photos, and block or delete the account that posted it. They have a
--     site and a login of their own, and see neither who somebody is nor any
--     exact place. Everything for that is in the private schema "moderation".
--   * A report people have confirmed twice needs two moderators, and what two
--     decided only two can take back, or the owner.
--   * Nothing changes for anybody until the owner has run
--     moderation.set_up(), and nobody can log in before
--     moderation.add_moderator().
--   * Two measures against trolls, off until the owner switches them on: 2
--     reports in an account's first 24 hours, and not the same text twice.
-- =====================================================================

begin;

-- Stop if a file before this one is missing.
do $$
begin
  if not exists (select 1 from pg_proc p
                 where p.oid = to_regprocedure('public.purge_expired_links()')
                   and p.prosrc like '%sighting_results%') then
    raise exception 'Stopped before changing anything: run database/migrations/20261231_old_sightings.sql first, then this file again.';
  end if;
  if to_regclass('public.sighting_translations') is null then
    raise exception 'Stopped before changing anything: run database/migrations/20261221_description_translation.sql first, then every later file again, in the order of their dates.';
  end if;
end $$;

-- Votes and posts sent at this moment wait until the end, and so does reading
-- the map.
lock table public.sighting_votes, public.sightings, public.sighting_photos, public.profiles, public.sighting_reporters
  in access exclusive mode;

-- Private: the API doesn't reach this schema, and nobody but the owner has
-- rights on it.
create schema if not exists moderation;
revoke all on schema moderation from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- The check of a passkey's signature
-- ---------------------------------------------------------------------

-- Bytes as one whole number, the first byte being the highest.
create or replace function moderation.bytes_to_number(p_bytes bytea)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  total numeric := 0;
begin
  for i in 0 .. octet_length(p_bytes) - 1 loop
    total := total * 256 + get_byte(p_bytes, i);
  end loop;
  return total;
end;
$$;

revoke execute on function moderation.bytes_to_number(bytea) from public, anon, authenticated, service_role;

-- Did the owner of this public key sign exactly this message? ECDSA on the
-- curve P-256 with SHA-256, which passkeys call ES256 (FIPS 186-5, 6.4.2).
--
--   p_key        65 bytes: 04, then x and y with 32 bytes each
--   p_message    what was signed. For a passkey: its authenticatorData,
--                then the SHA-256 of its clientDataJSON
--   p_signature  r and s in DER, as passkeys send them
--
-- Always true or false: anything damaged, missing or too long is false, never
-- null and never an error. Everything it sees is public, so it doesn't matter
-- that it takes longer for some signatures than for others.
--
-- The whole numbers are "numeric", which Postgres multiplies and divides
-- exactly with % and div(). "/" would round, so it isn't used. After % a
-- number can be negative. That is fine: it still stands for the same number
-- on the curve.
create or replace function moderation.signature_is_right(p_key bytea, p_message bytea, p_signature bytea)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  -- The curve y² = x³ - 3x + b over the numbers up to p. Its point g, added
  -- to itself n times, gives nothing.
  p constant numeric := 115792089210356248762697446949407573530086143415290314195533631308867097853951;
  n constant numeric := 115792089210356248762697446949407573529996955224135760342422259061068512044369;
  b constant numeric := 41058363725152142129326129780047268409114441015993725554835256314039467401291;
  gx constant numeric := 48439561293906451759052585252797914202762949526041747995844080717082404635286;
  gy constant numeric := 36134250956749795798585127919587881956611106672985015071877198253568414405109;
  key_x numeric;
  key_y numeric;
  -- The signature: r and s, read one after the other.
  size int := octet_length(p_signature);
  place int := 2;
  length int;
  part numeric;
  r numeric;
  s numeric;
  -- For 1/s.
  rest numeric;
  other numeric;
  factor numeric;
  other_factor numeric;
  quotient numeric;
  -- How often to add g and the key, as 256 zeros and ones each.
  times numeric;
  bits text[] := array['', ''];
  add_x numeric;
  add_y numeric;
  -- The sum so far: the point (x / z², y / z³), or nothing while z = 0.
  x numeric := 0;
  y numeric := 0;
  z numeric := 0;
  -- In between.
  dx numeric;
  dy numeric;
  t numeric;
  u numeric;
  v numeric;
begin
  if p_key is null or p_message is null or p_signature is null then
    return false;
  end if;

  -- The key has to be a point of the curve. With any other, signatures can be
  -- made up without knowing a secret.
  if octet_length(p_key) <> 65 then
    return false;
  end if;
  if get_byte(p_key, 0) <> 4 then
    return false;
  end if;
  key_x := moderation.bytes_to_number(substr(p_key, 2, 32));
  key_y := moderation.bytes_to_number(substr(p_key, 34, 32));
  if key_x >= p or key_y >= p then
    return false;
  end if;
  if (key_y * key_y - key_x * key_x % p * key_x + 3 * key_x - b) % p <> 0 then
    return false;
  end if;

  -- 30, the length of the rest, and then twice: 02, a length, a number. Only
  -- the one shortest way to write it counts, and nothing may follow.
  if size < 8 or size > 72 then
    return false;
  end if;
  if get_byte(p_signature, 0) <> 48 or get_byte(p_signature, 1) <> size - 2 then
    return false;
  end if;
  for turn in 1 .. 2 loop
    if place + 3 > size then
      return false;
    end if;
    length := get_byte(p_signature, place + 1);
    if get_byte(p_signature, place) <> 2 or length < 1 or length > 33 or place + 2 + length > size then
      return false;
    end if;
    -- From 128 on, the first byte would mean a negative number. Then, and only
    -- then, a zero stands before it.
    if get_byte(p_signature, place + 2) > 127 then
      return false;
    end if;
    if length > 1 and get_byte(p_signature, place + 2) = 0 then
      if get_byte(p_signature, place + 3) < 128 then
        return false;
      end if;
    end if;
    part := moderation.bytes_to_number(substr(p_signature, place + 3, length));
    if part < 1 or part >= n then
      return false;
    end if;
    if turn = 1 then
      r := part;
    else
      s := part;
    end if;
    place := place + 2 + length;
  end loop;
  if place <> size then
    return false;
  end if;

  -- factor = 1/s, with Euclid's algorithm. n is prime, so there always is one.
  rest := n;
  other := s;
  factor := 0;
  other_factor := 1;
  while other <> 0 loop
    quotient := div(rest, other);
    t := rest - quotient * other;
    rest := other;
    other := t;
    t := factor - quotient * other_factor;
    factor := other_factor;
    other_factor := t;
  end loop;

  -- g is added hash/s times, and the key r/s times.
  for turn in 1 .. 2 loop
    times := case turn when 1 then moderation.bytes_to_number(sha256(p_message)) % n else r end;
    times := (times * factor % n + n) % n;
    for piece in 1 .. 8 loop
      bits[turn] := (times % 4294967296)::bigint::bit(32)::text || bits[turn];
      times := div(times, 4294967296);
    end loop;
  end loop;

  -- From the highest bit to the lowest: double the sum, then add g and the
  -- key where their bit is 1.
  for i in 1 .. 256 loop
    for step in 0 .. 2 loop
      if step > 0 then
        continue when substr(bits[step], i, 1) = '0';
        if step = 1 then
          add_x := gx;
          add_y := gy;
        else
          add_x := key_x;
          add_y := key_y;
        end if;
        if z = 0 then
          x := add_x;
          y := add_y;
          z := 1;
          continue;
        end if;
        t := z * z % p;
        dx := (add_x * t - x) % p;
        dy := (t * z % p * add_y - y) % p;
        if dx <> 0 then
          -- Two different points.
          t := dx * dx % p;
          u := t * dx % p;
          v := x * t % p;
          x := (dy * dy - u - 2 * v) % p;
          y := (dy * (v - x) - y * u) % p;
          z := z * dx % p;
          continue;
        elsif dy <> 0 then
          -- A point and its opposite: nothing is left.
          z := 0;
          continue;
        end if;
        -- Twice the same point: it is doubled, as below.
      end if;
      continue when z = 0;
      t := z * z % p;
      u := y * y % p;
      v := x * u % p;
      dx := 3 * (x - t) * (x + t) % p;
      z := 2 * y * z % p;
      x := (dx * dx - 8 * v) % p;
      y := (dx * (4 * v - x) - 8 * u * u) % p;
    end loop;
  end loop;

  -- The signature is right if the x of the sum is r. That x goes up to p, which
  -- is a little more than n, so r can stand for r + n too.
  if z = 0 then
    return false;
  end if;
  t := z * z % p;
  return (x - r * t) % p = 0 or (r + n < p and (x - (r + n) * t) % p = 0);
end;
$$;

revoke execute on function moderation.signature_is_right(bytea, bytea, bytea) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- What the moderation site keeps
-- ---------------------------------------------------------------------

-- A moderator is known by name everywhere, so what somebody did can still be
-- undone after they are gone. Only hashes of the password and of the setup code
-- are kept. The passkey counts once somebody has logged in with it: until then
-- it ends together with the setup code.
create table if not exists moderation.moderators (
  name              text primary key check (char_length(name) between 1 and 30 and name = btrim(name) and name !~ '[^[:alnum:] .''-]'),
  login_name        text not null unique,
  password_hash     bytea not null,
  setup_hash        bytea,
  setup_until       timestamptz,
  passkey           bytea check (octet_length(passkey) = 65),
  passkey_confirmed boolean not null default false,
  wrong_in_a_row    integer not null default 0,
  last_login        timestamptz,
  last_touch        timestamptz        -- when the newest question its passkey answered was made
);
create unique index if not exists moderators_name_idx on moderation.moderators (lower(name));

-- One open session per moderator. When it ends, everything goes but the hash
-- of the key that can only lock the site: that one stays until 4 hours after
-- the login.
create table if not exists moderation.sessions (
  id          uuid primary key default gen_random_uuid(),
  moderator   text not null references moderation.moderators (name) on delete cascade,
  token_hash  bytea unique,
  lock_hash   bytea unique,
  secret      bytea,                   -- for the handles
  started_at  timestamptz not null default now(),
  seen_at     timestamptz,
  used_at     timestamptz
);

create table if not exists moderation.settings (
  one           boolean primary key default true check (one),
  locked        boolean not null default false,
  site_key_hash bytea,
  address       text,                  -- for example https://example.vercel.app
  -- The times of the last wrong logins, 5 at most: did 5 come within 10 minutes?
  wrong_logins  timestamptz[] not null default '{}'
);
insert into moderation.settings default values on conflict (one) do nothing;

-- What each moderator may do in an hour and in a day, and the two measures
-- against trolls, which are off at first. The owner can change the numbers.
-- To switch the measures on:
--   update moderation.limits set switched_on = true;
create table if not exists moderation.limits (
  what        text primary key,
  an_hour     integer,
  a_day       integer,
  switched_on boolean not null default true
);
insert into moderation.limits (what, an_hour, a_day, switched_on) values
  ('open', 5, 15, true),               -- see an account
  ('hide', 5, 20, true),               -- hide a report
  ('hide_ownerless', 20, 60, true),    -- hide a report whose author has deleted the account
  ('ask_hide', 3, 10, true),           -- ask to hide a confirmed report
  ('block', 3, 8, true),
  ('lift', 3, 8, true),                -- lift a block, or ask for it
  ('delete', 1, 3, true),              -- ask to delete an account
  ('yes', 5, 15, true),
  ('no', 10, 30, true),
  ('restore', 10, 30, true),           -- restore a report, or ask for it
  ('new_account', null, 2, false),     -- reports in an account's first 24 hours
  ('same_text', null, null, false)     -- not the same text twice
on conflict (what) do nothing;

-- Who did what, why and in which hour. Never about whom, or which report.
-- message is the number that pg_net gave the message to the owner, until it is
-- known whether it arrived.
create table if not exists moderation.log (
  id        uuid primary key default gen_random_uuid(),
  moderator text,
  action    text not null,
  reason    text,
  hour      timestamptz not null default date_trunc('hour', now()),
  message   bigint,
  arrived   boolean
);

-- A block doesn't name the account: code is made from it with a key from the
-- Vault. It ends at midnight UTC at the start of the date in "until". browsers
-- holds a code for each browser in which the account was signed in, and made-up
-- ones: 8, 16, 24... in all.
-- After lifting, only the code and the date are left; after the account is
-- deleted, or for the old date when a block gets longer, only the date.
create table if not exists moderation.blocks (
  id         uuid primary key default gen_random_uuid(),
  code       bytea unique,
  until      date not null,
  moderators text[],
  browsers   bytea[],
  waits      boolean not null default false,   -- the account waits to be deleted
  lifted     boolean not null default false
);

-- Why a report is hidden. It can have two rows: one of the moderators who
-- judged it, and one of a block. sightings.hidden is the highest level of the
-- rows that are in force.
create table if not exists moderation.hidden (
  id          uuid primary key default gen_random_uuid(),
  sighting_id uuid not null references public.sightings (id) on delete cascade,
  block_id    uuid references moderation.blocks (id) on delete cascade,
  judged      boolean not null default false,  -- the report its block was made from
  level       smallint not null check (level between 0 and 2),  -- 0: only judged, 1: without text and photos, 2: off the map
  moderators  text[] not null,
  reason      text not null,
  hour        timestamptz not null default date_trunc('hour', now()),
  description text,                            -- the text that was taken off
  goes_at     timestamptz,                     -- not in force yet: when it will be
  back_at     timestamptz                      -- when it comes back
);
create unique index if not exists hidden_by_moderators_idx on moderation.hidden (sighting_id) where block_id is null;
create unique index if not exists hidden_by_block_idx on moderation.hidden (sighting_id) where block_id is not null;
create index if not exists hidden_block_idx on moderation.hidden (block_id);

-- What waits for a second moderator.
create table if not exists moderation.requests (
  id          uuid primary key default gen_random_uuid(),
  sighting_id uuid not null references public.sightings (id) on delete cascade,
  block_id    uuid references moderation.blocks (id) on delete cascade,   -- only to lift it
  what        text not null check (what in ('hide', 'restore', 'block', 'lift', 'delete')),
  days        smallint check ((days is null) = (what <> 'block') and days in (7, 30)),
  reason      text not null,
  asked_by    text not null,
  refused_by  text[] not null default '{}'
);
create unique index if not exists requests_idx on moderation.requests (sighting_id, what, coalesce(days, 0));

-- The reports that belong in the upper part of the list without a label.
create table if not exists moderation.picks (
  sighting_id uuid primary key references public.sightings (id) on delete cascade
);

-- Open maps get no message about a report that people may no longer read, but
-- they do get one when a row is deleted. So the id of a hidden report goes in
-- here and out again in the same moment, and every open map removes that pin.
-- Always empty. Everyone may read it, because the live channel needs that.
create table if not exists public.map_removals (
  sighting_id uuid primary key
);
alter table public.map_removals enable row level security;
revoke all on public.map_removals from public, anon, authenticated, service_role;
grant select on public.map_removals to anon, authenticated;
drop policy if exists "Anyone can listen for removed sightings" on public.map_removals;
create policy "Anyone can listen for removed sightings"
  on public.map_removals for select to anon, authenticated
  using (true);
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'map_removals') then
    alter publication supabase_realtime add table public.map_removals;
  end if;
end $$;

-- No samples of any of these columns: they would outlive the rows.
do $$
declare
  c record;
begin
  for c in
    select a.attrelid::regclass as in_table, a.attname
    from pg_attribute a
    join pg_class t on t.oid = a.attrelid
    where t.relkind = 'r' and a.attnum > 0 and not a.attisdropped
      and (t.relnamespace = 'moderation'::regnamespace or t.oid = 'public.map_removals'::regclass)
  loop
    execute format('alter table %s alter column %I set statistics 0', c.in_table, c.attname);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Keys, codes and random texts
-- ---------------------------------------------------------------------

-- Two keys are in Supabase's Vault, as 64 hex characters each. set_up() makes
-- them. icepik_moderation_key makes the codes for accounts and browsers, signs
-- the questions for a passkey and picks reports. icepik_block_marker_key signs
-- the marker of a block, and ICEPik's server has a copy of it.
-- Null if the Vault doesn't answer: whoever asks decides what that means.
create or replace function moderation.vault_key(p_name text)
returns bytea
language plpgsql
stable
set search_path = ''
as $$
declare
  secret text;
begin
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into secret using p_name;
  return case when secret ~ '^[0-9a-f]{64}$' then decode(secret, 'hex') end;
exception
  when others then
    return null;
end;
$$;

-- A code that stands for something without naming it. p_kind keeps the codes of
-- different things apart.
create or replace function moderation.code(p_kind text, p_what text)
returns bytea
language sql
stable
set search_path = ''
as $$
  select extensions.hmac(convert_to(p_kind || ' ' || p_what, 'UTF8'), moderation.vault_key('icepik_moderation_key'), 'sha256');
$$;

-- Bytes as text and back: base64url without padding. Only the one right way to
-- write some bytes counts; anything else is null.
create or replace function moderation.to_text(p_bytes bytea)
returns text
language sql
immutable
set search_path = ''
as $$
  select rtrim(translate(encode(p_bytes, 'base64'), E'+/\n', '-_'), '=');
$$;

create or replace function moderation.to_bytes(p_text text)
returns bytea
language plpgsql
immutable
set search_path = ''
as $$
declare
  bytes bytea;
begin
  if p_text is null or char_length(p_text) > 4000 or p_text !~ '^[A-Za-z0-9_-]*$' then
    return null;
  end if;
  bytes := decode(translate(p_text, '-_', '+/') || repeat('=', (4 - char_length(p_text) % 4) % 4), 'base64');
  return case when moderation.to_text(bytes) = p_text then bytes end;
exception
  when others then
    return null;
end;
$$;

-- p_length random letters and numbers, 5 bits each, in groups of 4. Without l,
-- o, 0 and 1, which look alike.
create or replace function moderation.random_code(p_length integer)
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('abcdefghijkmnpqrstuvwxyz23456789', get_byte(b.bytes, i) % 32 + 1, 1)
                    || case when i % 4 = 3 and i < p_length - 1 then '-' else '' end, '' order by i)
  from (select extensions.gen_random_bytes(p_length) as bytes) b, generate_series(0, p_length - 1) i;
$$;

-- What somebody typed, as it is compared: letter case, spaces and dashes don't matter.
create or replace function moderation.typed(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(lower(left(p_text, 200)), '[^a-z0-9]', '', 'g');
$$;

create or replace function moderation.typed_hash(p_text text)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select sha256(convert_to(moderation.typed(p_text), 'UTF8'));
$$;

-- ---------------------------------------------------------------------
-- For the owner, in the SQL editor
-- ---------------------------------------------------------------------

-- Prepares everything, once: select * from moderation.set_up('https://example.vercel.app');
-- It shows two keys, once. The site key goes into the moderation site's Vercel
-- project, the marker key into ICEPik's.
-- Running it again changes the site's address, makes a new site key and ends
-- all sessions. The keys in the Vault stay, because the blocks need them. A
-- passkey belongs to one address, so after a change of it everybody needs
-- new_passkey().
create or replace function moderation.set_up(p_address text)
returns table (key_for text, secret text)
language plpgsql
volatile
set search_path = ''
as $$
declare
  site_key text := encode(extensions.gen_random_bytes(32), 'hex');
  marker_key text := encode(extensions.gen_random_bytes(32), 'hex');
  given text := rtrim(p_address, '/');
begin
  if given is null or given !~ '^(https://[a-z0-9-]+(\.[a-z0-9-]+)+|http://localhost(:[0-9]+)?)$' then
    raise exception 'Stopped before changing anything: give the whole address of the site, for example https://example.vercel.app';
  end if;

  if not exists (select 1 from vault.decrypted_secrets where name = 'icepik_moderation_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'icepik_moderation_key', 'ICEPik moderation: codes for blocked accounts. Never change it.');
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'icepik_block_marker_key') then
    perform vault.create_secret(marker_key, 'icepik_block_marker_key', 'ICEPik moderation: signs the marker of a block. ICEPik''s server has a copy.');
  else
    marker_key := 'as before';
  end if;

  update moderation.settings set site_key_hash = sha256(convert_to(site_key, 'UTF8')), address = given;
  delete from moderation.sessions;

  return query values ('the moderation site: site key', site_key), ('ICEPik: key for the marker of a block', marker_key);
end;
$$;

-- A new moderator: select * from moderation.add_moderator('Ana');
-- Shows the login name, the password (128 bits or more) and a setup code for
-- the first 48 hours, once.
create or replace function moderation.add_moderator(p_name text)
returns table (login_name text, password text, setup_code text, setup_code_works_until timestamptz)
language plpgsql
volatile
set search_path = ''
as $$
declare
  raw_key text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  login_name := moderation.random_code(8);
  password := rtrim(regexp_replace(raw_key, '(.{4})', '\1-', 'g'), '-');
  setup_code := upper(moderation.random_code(8));
  setup_code_works_until := now() + interval '48 hours';
  if exists (select 1 from moderation.moderators m where lower(m.name) = lower(btrim(p_name))) then
    raise exception 'Stopped before changing anything: there is a moderator with this name already.';
  end if;
  insert into moderation.moderators (name, login_name, password_hash, setup_hash, setup_until)
  values (btrim(p_name), moderation.typed(login_name), moderation.typed_hash(password), moderation.typed_hash(setup_code), setup_code_works_until);
  return next;
end;
$$;

-- For a lost phone: select * from moderation.new_passkey('Ana');
-- The old passkey stops working at once, and the setup code makes a new one.
create or replace function moderation.new_passkey(p_name text)
returns table (setup_code text, setup_code_works_until timestamptz)
language plpgsql
volatile
set search_path = ''
as $$
begin
  setup_code := upper(moderation.random_code(8));
  setup_code_works_until := now() + interval '48 hours';
  update moderation.moderators m
  set passkey = null, passkey_confirmed = false, wrong_in_a_row = 0,
      setup_hash = moderation.typed_hash(setup_code), setup_until = setup_code_works_until
  where m.name = p_name;
  if not found then
    raise exception 'Stopped before changing anything: there is no moderator with this name.';
  end if;
  delete from moderation.sessions s where s.moderator = p_name;
  return next;
end;
$$;

-- Ends everything at once: select moderation.remove_moderator('Ana');
-- What this moderator only asked for goes too. What they hid or blocked stays:
-- undo('Ana') takes that back, before this or after it.
create or replace function moderation.remove_moderator(p_name text)
returns text
language plpgsql
volatile
set search_path = ''
as $$
begin
  delete from moderation.moderators m where m.name = p_name;
  if not found then
    raise exception 'Stopped before changing anything: there is no moderator with this name.';
  end if;
  delete from moderation.requests r where r.asked_by = p_name;
  return p_name || ' can''t log in any more.';
end;
$$;

-- select moderation.lock(); ends every session and refuses every login.
create or replace function moderation.lock()
returns text
language plpgsql
volatile
set search_path = ''
as $$
begin
  update moderation.settings set locked = true;
  update moderation.sessions set token_hash = null, secret = null, seen_at = null, used_at = null;
  return 'The moderation site is locked.';
end;
$$;

-- select moderation.unlock(); opens it again. The keys that can only lock stop
-- working, so a page that was offline can't lock it again hours later.
create or replace function moderation.unlock()
returns text
language plpgsql
volatile
set search_path = ''
as $$
begin
  update moderation.settings set locked = false;
  delete from moderation.sessions;
  return 'The moderation site is open again.';
end;
$$;

-- ---------------------------------------------------------------------
-- What changes in the rest of the database
-- ---------------------------------------------------------------------

-- 0: as posted. 1: a moderator took off its text and photos. 2: off the map.
alter table public.sightings add column if not exists hidden smallint not null default 0 check (hidden between 0 and 2);
alter table public.sightings alter column hidden set statistics 0;

drop policy if exists "Anyone can read active sightings" on public.sightings;
create policy "Anyone can read active sightings"
  on public.sightings for select to anon, authenticated
  using (expires_at > now() and hidden < 2);

drop policy if exists "Anyone can read the photos of active sightings" on public.sighting_photos;
create policy "Anyone can read the photos of active sightings"
  on public.sighting_photos for select to anon, authenticated
  using (
    ready and exists (
      select 1 from public.sightings s
      where s.id = sighting_id
        and s.expires_at > now()
        and s.hidden = 0
        and s.verification_status <> 'disputed'));

-- A new report is never hidden from the start.
create or replace function public.prepare_new_sighting()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  posts_this_hour smallint;
begin
  -- 3 decimal places = about 111 m north-south, 85 m east-west in Philadelphia
  new.lat := round(new.lat::numeric, 3);
  new.lng := round(new.lng::numeric, 3);

  -- A full street address would undo the rounding, so drop a leading house
  -- number: '1234 N Broad St' -> 'N Broad St'. Labels like '5th St & Market St'
  -- and '1200 block of N Broad St' are left alone, and so are streets whose
  -- name is a number: '200 South', '300 East and 400 South' ("y" and "dan" are
  -- "and" in Spanish and Indonesian), '8 Mile Road'. Such a name ends in 00 or
  -- 50, so '614 South' is a house number. The app should still build the label
  -- from the rounded point, using street names only.
  -- More than 120 characters are refused anyway, and a very long text would keep
  -- the database busy here.
  new.location_label := nullif(btrim(regexp_replace(
    left(new.location_label, 300),
    -- Not a number that belongs to the name:
    '^\s*(?!\d{1,2}\s+mile\y)(?!\d+(-\d+)?\s+block\y)'
      || '(?!\d*[05]0\s+(north|south|east|west|[nsew])\y\s*($|&|and\y|(y|dan)\s+\d|,\s*[^\s\d]))'
      -- the house number:
      || '\d+(-\d+)?[a-z]?\s+',
    '', 'i')), '');

  if auth.uid() is null then
    return new;
  end if;

  -- Posts are counted per clock hour on the profile, so deleting a post
  -- doesn't free up room for another one.
  update public.profiles p
  set post_limit_count = case when p.post_limit_hour = date_trunc('hour', now())
                              then p.post_limit_count + 1 else 1 end,
      post_limit_hour  = date_trunc('hour', now()),
      sightings_posted = p.sightings_posted + 1
  where p.id = auth.uid()
  returning p.post_limit_count into posts_this_hour;

  if posts_this_hour > 5 then
    raise exception 'You can post up to 5 sightings an hour. Try again later.';
  end if;

  new.created_at    := now();
  new.expires_at    := now() + interval '4 hours';
  new.confirm_count := 0;
  new.dispute_count := 0;
  new.photo_count   := 0;
  new.hidden        := 0;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Rights: nobody but the owner has any on the schema "moderation"
-- ---------------------------------------------------------------------

do $$
declare
  t regclass;
begin
  for t in select oid from pg_class where relnamespace = 'moderation'::regnamespace and relkind = 'r' loop
    execute format('alter table %s enable row level security', t);
  end loop;
end $$;
revoke all on all tables in schema moderation from public, anon, authenticated, service_role;
revoke execute on all routines in schema moderation from public, anon, authenticated, service_role;

commit;

-- All of these should say true.
select
  not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) as visitor
    where has_schema_privilege(visitor, 'moderation', 'usage, create')
  ) and not exists (
    select 1 from pg_proc f, unnest(array['anon', 'authenticated', 'service_role']) as visitor
    where f.pronamespace = 'moderation'::regnamespace and has_function_privilege(visitor, f.oid, 'execute')
  ) and not exists (
    select 1 from pg_class t, unnest(array['anon', 'authenticated', 'service_role']) as visitor
    where t.relnamespace = 'moderation'::regnamespace and t.relkind = 'r'
      and has_table_privilege(visitor, t.oid, 'select, insert, update, delete, truncate, references, trigger')
  ) as only_you_can_use_it,
  -- The example "sample" of RFC 6979, A.2.5.
  moderation.signature_is_right(
    '\x0460fed4ba255a9d31c961eb74c6356d68c049b8923b61fa6ce669622e60f29fb67903fe1008b8bc99a41ae9e95628bc64f2f1b20c2d7e9f5177a3c294d4462299',
    'sample',
    '\x3046022100efd48b2aacb6a8fd1140dd9cd45e81d69d2c877b56aaf991c34d0ea84eaf3716022100f7cb1c942d657c41d436c7a1b6e29f65f3e900dbb9aff4064dc4ab2f843acda8'
  ) as passkey_check_works;
