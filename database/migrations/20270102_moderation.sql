-- =====================================================================
-- ICEPik migration, January 2027: the moderation site.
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
--   * A blocked account can't post, vote, add photos or be deleted by its
--     person until the block ends. Every browser that is signed in to it gets
--     a marker with the date.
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
  ('translate', 30, 100, true),        -- have a text translated
  ('translate_characters', null, 7500, true),  -- in those texts, for all moderators together
  ('new_account', null, 2, false),     -- reports in an account's first 24 hours
  ('same_text', null, null, false)     -- not the same text twice
on conflict (what) do nothing;

-- How many texts each moderator had translated, per hour. Only the count, never
-- which text, and only for the last 24 hours.
create table if not exists moderation.translations (
  moderator text not null references moderation.moderators (name) on delete cascade,
  hour      timestamptz not null default date_trunc('hour', now()),
  how_many  integer not null default 1,
  primary key (moderator, hour)
);

-- How many characters of today's went to Google for the moderation site.
create table if not exists moderation.translated_characters (
  utc_day    date primary key,
  characters integer not null default 0
);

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
-- always holds 32 codes: one for each browser in which the account was signed
-- in, up to the newest 32, and made-up ones. A number that depends on the
-- account's sessions would point to it.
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
  -- Postgres samples what an index works out, too.
  for c in
    select i.indexrelid::regclass as in_table, k.place
    from pg_index i
    join pg_class t on t.oid = i.indrelid
    cross join lateral unnest(i.indkey::int2[]) with ordinality k (attnum, place)
    where t.relnamespace = 'moderation'::regnamespace and k.attnum = 0
  loop
    execute format('alter index %s alter column %s set statistics 0', c.in_table, c.place);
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
  perform moderation.end_sessions(null);
  perform moderation.note(null, 'lock', null, 'the owner has locked the moderation site. To open it again, run: select moderation.unlock();');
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
-- Login and sessions
-- ---------------------------------------------------------------------

-- The key that only the site's server has. Without it every function refuses.
create or replace function moderation.site_key_is_right(p_site_key text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select s.site_key_hash = sha256(convert_to(p_site_key, 'UTF8')) from moderation.settings s), false);
$$;

create or replace function moderation.is_open(p_site_key text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select moderation.site_key_is_right(p_site_key) and coalesce((select not s.locked from moderation.settings s), false);
$$;

create or replace function moderation.refuse(p_code text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('ok', false, 'code', p_code);
$$;

-- A message to the owner, to Slack or Discord, if an address for it is in the
-- Vault (icepik_moderation_messages_url). Returns pg_net's number for it, or
-- null. It never says anything about a user or a report, and a failure here
-- never stops what it is about.
create or replace function moderation.message_address()
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  address text;
begin
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into address using 'icepik_moderation_messages_url';
  return case when address ~ '^https://' then address end;
exception
  when others then
    return null;
end;
$$;

create or replace function moderation.tell(p_text text)
returns bigint
language plpgsql
volatile
set search_path = ''
as $$
declare
  address text := moderation.message_address();
  number bigint;
begin
  if address is null then
    return null;
  end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)' into number
    using address,
          case when address ~ '^https://([a-z]+\.)?discord(app)?\.com/'
               then jsonb_build_object('content', p_text, 'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb))
               else jsonb_build_object('text', p_text) end,
          jsonb_build_object('Content-Type', 'application/json');
  return number;
exception
  when others then
    return null;
end;
$$;

-- Writes something down, and tells the owner if there is a message.
create or replace function moderation.note(p_moderator text, p_action text, p_reason text default null, p_message text default null)
returns void
language sql
volatile
set search_path = ''
as $$
  insert into moderation.log (moderator, action, reason, message)
  values (p_moderator, p_action, p_reason, case when p_message is not null then moderation.tell('ICEPik moderation: ' || p_message) end);
$$;

-- The question that a passkey signs: when it was made (microseconds, 8 bytes),
-- 16 random bytes, and a signature of both and of everything it is for: the
-- session, the action, the report's handle and every choice. So no table has
-- to keep it, and an answer counts only for exactly that.
create or replace function moderation.question_signature(p_start bytea, p_token text, p_action text, p_handle text, p_choices jsonb)
returns bytea
language sql
stable
set search_path = ''
as $$
  select moderation.code('question', jsonb_build_array(
    encode(p_start, 'hex'), encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex'), p_action, p_handle, p_choices)::text);
$$;

create or replace function moderation.question(p_at timestamptz, p_token text, p_action text, p_handle text, p_choices jsonb)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  start bytea := int8send((extract(epoch from p_at) * 1000000)::bigint) || extensions.gen_random_bytes(16);
begin
  return moderation.to_text(start || moderation.question_signature(start, p_token, p_action, p_handle, p_choices));
end;
$$;

-- When this question was made, or null if it isn't ours, isn't for this, or is
-- older than 2 minutes.
create or replace function moderation.question_time(p_question text, p_token text, p_action text, p_handle text, p_choices jsonb)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  bytes bytea := moderation.to_bytes(p_question);
  made_at timestamptz;
begin
  if bytes is null or octet_length(bytes) <> 56 then
    return null;
  end if;
  if (substr(bytes, 25) = moderation.question_signature(substr(bytes, 1, 24), p_token, p_action, p_handle, p_choices)) is not true then
    return null;
  end if;
  made_at := timestamptz 'epoch' + (('x' || encode(substr(bytes, 1, 8), 'hex'))::bit(64)::bigint) * interval '1 microsecond';
  return case when made_at > clock_timestamp() - interval '2 minutes' then made_at end;
end;
$$;

-- Everything about a passkey's answer but its signature: the type, our
-- question, the site's exact address, its domain, and that the device has
-- checked that the person is there and who it is (PIN, fingerprint or face).
create or replace function moderation.answer_is_right(p_type text, p_question text, p_client_data text, p_authenticator_data text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  client bytea := moderation.to_bytes(p_client_data);
  device bytea := moderation.to_bytes(p_authenticator_data);
  said jsonb;
  address text;
begin
  if client is null or device is null or octet_length(client) > 2000 or octet_length(device) < 37 then
    return false;
  end if;
  said := convert_from(client, 'UTF8')::jsonb;
  select s.address into address from moderation.settings s;
  return coalesce(
    said ->> 'type' = p_type
    and said ->> 'challenge' = p_question
    and said ->> 'origin' = address
    and coalesce(said ->> 'crossOrigin', 'false') = 'false'
    and substr(device, 1, 32) = sha256(convert_to(regexp_replace(address, '^https?://|:[0-9]+$', '', 'g'), 'UTF8'))
    and get_byte(device, 32) & 1 = 1
    and get_byte(device, 32) & 4 = 4, false);
exception
  when others then
    return false;
end;
$$;

-- The public key in the answer of a new passkey, as 65 bytes, or null. Only a
-- key for ES256 counts, written in the one way that the standard allows, and
-- only a point of the curve P-256.
create or replace function moderation.new_key(p_authenticator_data text)
returns bytea
language plpgsql
immutable
set search_path = ''
as $$
declare
  p constant numeric := 115792089210356248762697446949407573530086143415290314195533631308867097853951;
  b constant numeric := 41058363725152142129326129780047268409114441015993725554835256314039467401291;
  device bytea := moderation.to_bytes(p_authenticator_data);
  place integer;
  x numeric;
  y numeric;
begin
  if device is null or octet_length(device) < 132 then
    return null;
  end if;
  if get_byte(device, 32) & 64 = 0 then
    return null;
  end if;
  -- After the id of the passkey, whose length stands before it.
  place := 56 + get_byte(device, 53) * 256 + get_byte(device, 54);
  if octet_length(device) < place + 76 or (get_byte(device, 32) & 128 = 0 and octet_length(device) <> place + 76)
     or substr(device, place, 10) <> '\xa5010203262001215820' or substr(device, place + 42, 3) <> '\x225820' then
    return null;
  end if;
  x := moderation.bytes_to_number(substr(device, place + 10, 32));
  y := moderation.bytes_to_number(substr(device, place + 45, 32));
  if x >= p or y >= p or (y * y - x * x % p * x + 3 * x - b) % p <> 0 then
    return null;
  end if;
  return '\x04'::bytea || substr(device, place + 10, 32) || substr(device, place + 45, 32);
end;
$$;

-- The open session with this token. It ends 4 hours after the login, after 2
-- minutes without a sign of life and after 10 without use.
create or replace function moderation.session(p_token text)
returns moderation.sessions
language sql
stable
set search_path = ''
as $$
  select s from moderation.sessions s
  where s.token_hash = sha256(convert_to(left(p_token, 100), 'UTF8'))
    and s.started_at > now() - interval '4 hours'
    and s.seen_at > now() - interval '2 minutes'
    and s.used_at > now() - interval '10 minutes';
$$;

-- Only the key that can lock stays.
create or replace function moderation.end_sessions(p_moderator text)
returns void
language sql
volatile
set search_path = ''
as $$
  update moderation.sessions s
  set token_hash = null, secret = null, seen_at = null, used_at = null
  where s.token_hash is not null and (p_moderator is null or s.moderator = p_moderator);
$$;

-- How many seconds a login has to wait: 10 when 5 wrong ones came within the
-- last 10 minutes, whatever their names.
create or replace function moderation.login_wait()
returns integer
language sql
stable
set search_path = ''
as $$
  select case when cardinality(s.wrong_logins) = 5 and s.wrong_logins[1] > now() - interval '10 minutes' then 10 else 0 end
  from moderation.settings s;
$$;

-- A question for the passkey: for 'setup' or 'login' without a session, or for
-- one action. wait: how many seconds old it has to be before a login with it
-- counts. A locked site says so, but gives the question and the wait for a
-- setup or login all the same, so that a login there takes as long as on an
-- open one.
create or replace function public.mod_challenge(p_site_key text, p_session text, p_action text, p_handle text, p_choices jsonb)
returns jsonb
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  for_login constant boolean := coalesce(p_action in ('setup', 'login'), false);
  is_open constant boolean := moderation.is_open(p_site_key);
  challenge text;
begin
  if not is_open and not (for_login and moderation.site_key_is_right(p_site_key)) then
    return moderation.refuse('closed');
  end if;
  challenge := moderation.question(clock_timestamp(), p_session, p_action, p_handle, p_choices);
  if challenge is null then
    return moderation.refuse('unavailable');
  end if;
  return case when is_open then jsonb_build_object('ok', true) else moderation.refuse('closed') end
    || jsonb_build_object('challenge', challenge, 'wait', case when for_login then moderation.login_wait() else 0 end);
end;
$$;

-- With a setup code: saves a new passkey, and opens nothing. Without: logs in.
-- Every wrong name, password, code or passkey gets the same answer.
-- A locked site checks and counts in the same way, but refuses the right ones
-- too, and changes nothing else than that count.
create or replace function public.mod_login(
  p_site_key text, p_name text, p_password text, p_challenge text,
  p_client_data text, p_authenticator_data text, p_signature text, p_setup_code text
)
returns jsonb
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  setup constant boolean := p_setup_code is not null;
  made_at timestamptz;
  who moderation.moderators;
  is_open boolean;
  is_right boolean;
  new_passkey bytea;
  token text;
  lock_key text;
begin
  if not moderation.site_key_is_right(p_site_key) then
    return moderation.refuse('closed');
  end if;

  -- One after the other, so that many at the same moment are counted too.
  perform pg_advisory_xact_lock(hashtext('icepik moderation login'));
  -- Only now: the site may have been locked while this one waited its turn.
  is_open := moderation.is_open(p_site_key);

  made_at := moderation.question_time(p_challenge, null, case when setup then 'setup' else 'login' end, null, null);
  if made_at is null then
    return moderation.refuse('stale');
  end if;
  if made_at > clock_timestamp() - make_interval(secs => moderation.login_wait()) then
    return moderation.refuse('slow') || jsonb_build_object('wait', moderation.login_wait());
  end if;

  select * into who from moderation.moderators m where m.login_name = moderation.typed(p_name) for update;
  is_right := found and who.password_hash = moderation.typed_hash(p_password);

  -- The passkey is looked at only if name and password are right.
  if coalesce(is_right, false) and setup then
    new_passkey := moderation.new_key(p_authenticator_data);
    is_right := who.setup_hash = moderation.typed_hash(p_setup_code) and who.setup_until > now()
      and new_passkey is not null
      and moderation.answer_is_right('webauthn.create', p_challenge, p_client_data, p_authenticator_data);
  elsif coalesce(is_right, false) then
    is_right := who.passkey is not null
      and (who.passkey_confirmed or who.setup_until > now())
      and (who.last_touch is null or made_at > who.last_touch)
      and moderation.answer_is_right('webauthn.get', p_challenge, p_client_data, p_authenticator_data)
      and moderation.signature_is_right(who.passkey,
            moderation.to_bytes(p_authenticator_data) || sha256(moderation.to_bytes(p_client_data)), moderation.to_bytes(p_signature));
  end if;

  if is_right is not true then
    -- Not while the site is locked: the owner gets no message then, and the
    -- count for it goes on where it was once the site is open again.
    if is_open then
      update moderation.moderators m set wrong_in_a_row = m.wrong_in_a_row + 1 where m.name = who.name;
    end if;
    if is_open and who.wrong_in_a_row = 4 then
      perform moderation.note(who.name, 'wrong_logins', null, 'somebody tried to log in as ' || who.name || ' 5 times in a row, and it was wrong each time.');
    end if;
    update moderation.settings s
    set wrong_logins = (s.wrong_logins || clock_timestamp())[greatest(cardinality(s.wrong_logins) - 3, 1):];
    return moderation.refuse(case when is_open then 'login' else 'closed' end);
  end if;

  if not is_open then
    return moderation.refuse('closed');
  end if;

  if setup then
    update moderation.moderators m
    set passkey = new_passkey, passkey_confirmed = false, setup_hash = null, wrong_in_a_row = 0, last_touch = made_at
    where m.name = who.name;
    perform moderation.note(who.name, 'passkey', null, who.name || ' has set up a passkey. If that wasn''t ' || who.name || ', run: select * from moderation.new_passkey(''' || replace(who.name, '''', '''''') || ''');');
    return jsonb_build_object('ok', true, 'setup', true);
  end if;

  token := moderation.to_text(extensions.gen_random_bytes(32));
  lock_key := moderation.to_text(extensions.gen_random_bytes(32));
  update moderation.moderators m
  set passkey_confirmed = true, setup_until = null, wrong_in_a_row = 0, last_touch = made_at, last_login = now()
  where m.name = who.name;
  perform moderation.end_sessions(who.name);
  insert into moderation.sessions (moderator, token_hash, lock_hash, secret, seen_at, used_at)
  values (who.name, sha256(convert_to(token, 'UTF8')), sha256(convert_to(lock_key, 'UTF8')), extensions.gen_random_bytes(32), now(), now());
  return jsonb_build_object('ok', true, 'session', token, 'lock_key', lock_key, 'name', who.name, 'last_login', who.last_login);
end;
$$;

-- The page is still there. idle and ends: in how many seconds the session ends
-- if nobody does anything, and in any case. This isn't use: mod_read is.
create or replace function public.mod_alive(p_site_key text, p_session text)
returns jsonb
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  session moderation.sessions;
begin
  if not moderation.is_open(p_site_key) then
    return moderation.refuse('closed');
  end if;
  session := moderation.session(p_session);
  if session.id is null then
    return moderation.refuse('session');
  end if;
  update moderation.sessions s set seen_at = now() where s.id = session.id;
  return jsonb_build_object('ok', true,
    'idle', floor(extract(epoch from session.used_at + interval '10 minutes' - now())),
    'ends', floor(extract(epoch from session.started_at + interval '4 hours' - now())));
end;
$$;

-- Logs out, or locks the site for everybody. For that, the key that can only
-- lock is enough, also when its session has ended.
create or replace function public.mod_end(p_site_key text, p_session text, p_lock_key text, p_lock boolean)
returns jsonb
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  who text := (moderation.session(p_session)).moderator;
  hid integer;
  blocked integer;
begin
  if not moderation.site_key_is_right(p_site_key) then
    return moderation.refuse('closed');
  end if;
  if who is null and p_lock then
    select s.moderator into who from moderation.sessions s
    where s.lock_hash = sha256(convert_to(left(p_lock_key, 100), 'UTF8')) and s.started_at > now() - interval '4 hours';
  end if;
  if who is null then
    return moderation.refuse('session');
  end if;
  if not coalesce(p_lock, false) then
    perform moderation.end_sessions(who);
    return jsonb_build_object('ok', true);
  end if;
  update moderation.settings s set locked = true where not s.locked;
  if found then
    perform moderation.end_sessions(null);
    select count(*) filter (where l.action in ('hide', 'hide_ownerless', 'ask_hide agreed', 'yes hide')),
           count(*) filter (where split_part(l.action, ' ', 1) in ('block', 'delete') or l.action ~ '^yes (block|delete)')
    into hid, blocked
    from moderation.log l
    where l.moderator = who and l.hour >= date_trunc('hour', now()) - interval '1 hour';
    perform moderation.note(who, 'lock', 'hid ' || hid || ' and blocked ' || blocked || ' in the last hour or two',
      who || ' has locked the moderation site. In the last hour or two, ' || who || ' hid ' || hid || ' reports and blocked '
      || blocked || ' accounts. To open it again, run: select moderation.unlock();');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.mod_challenge(text, text, text, text, jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.mod_login(text, text, text, text, text, text, text, text) from public, anon, authenticated, service_role;
revoke execute on function public.mod_alive(text, text) from public, anon, authenticated, service_role;
revoke execute on function public.mod_end(text, text, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.mod_challenge(text, text, text, text, jsonb) to anon;
grant execute on function public.mod_login(text, text, text, text, text, text, text, text) to anon;
grant execute on function public.mod_alive(text, text) to anon;
grant execute on function public.mod_end(text, text, text, boolean) to anon;

-- ---------------------------------------------------------------------
-- Handles, limits and what a moderator can see
-- ---------------------------------------------------------------------

-- The page never gets an id. It gets a handle: the id, encrypted with the
-- session's own secret, for one kind of use. It is another one every time, so
-- two of them can't be compared.
create or replace function moderation.handle(p_secret bytea, p_kind text, p_id uuid)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  mixed bytea := extensions.gen_random_bytes(16);
begin
  mixed := mixed || extensions.encrypt_iv(uuid_send(p_id), extensions.hmac('handle', p_secret, 'sha256'), mixed, 'aes-cbc/pad:none');
  return moderation.to_text(mixed || substr(extensions.hmac(convert_to(p_kind, 'UTF8') || mixed, p_secret, 'sha256'), 1, 16));
end;
$$;

-- The id behind a handle, or null if it is another session's or for something else.
create or replace function moderation.from_handle(p_secret bytea, p_kind text, p_handle text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  bytes bytea := moderation.to_bytes(p_handle);
begin
  if bytes is null or octet_length(bytes) <> 48 then
    return null;
  end if;
  if (substr(bytes, 33) = substr(extensions.hmac(convert_to(p_kind, 'UTF8') || substr(bytes, 1, 32), p_secret, 'sha256'), 1, 16)) is not true then
    return null;
  end if;
  return encode(extensions.decrypt_iv(substr(bytes, 17, 16), extensions.hmac('handle', p_secret, 'sha256'), substr(bytes, 1, 16), 'aes-cbc/pad:none'), 'hex')::uuid;
end;
$$;

-- How often a moderator can still do something now. The log only knows the
-- hour, so the hour before counts too.
create or replace function moderation.left_of(p_moderator text, p_what text)
returns integer
language sql
stable
set search_path = ''
as $$
  select greatest(0, least(
    a.an_hour - count(l.id) filter (where l.hour >= date_trunc('hour', now()) - interval '1 hour'),
    a.a_day - count(l.id)))::integer
  from moderation.limits a
  left join moderation.log l on l.moderator = p_moderator and split_part(l.action, ' ', 1) = a.what
    and l.hour >= date_trunc('hour', now()) - interval '24 hours'
  where a.what = p_what
  group by a.an_hour, a.a_day;
$$;

-- The same for translations, which have a count of their own.
create or replace function moderation.translations_left(p_moderator text)
returns integer
language sql
stable
set search_path = ''
as $$
  select greatest(0, least(
    a.an_hour - coalesce(sum(t.how_many) filter (where t.hour >= date_trunc('hour', now()) - interval '1 hour'), 0),
    a.a_day - coalesce(sum(t.how_many), 0)))::integer
  from moderation.limits a
  left join moderation.translations t on t.moderator = p_moderator and t.hour >= date_trunc('hour', now()) - interval '24 hours'
  where a.what = 'translate'
  group by a.an_hour, a.a_day;
$$;

create or replace function moderation.all_left(p_moderator text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_object_agg(a.what, moderation.left_of(p_moderator, a.what)) from moderation.limits a
  where a.an_hour is not null and a.what <> 'translate';
$$;

-- A text as it is compared with others, or null if it is too short to say
-- anything: "ICE is here" can come from many people.
create or replace function moderation.comparable(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when char_length(t.said) >= 10 then t.said end
  from (select lower(btrim(regexp_replace(p_text, '\s+', ' ', 'g'))) as said) t;
$$;

-- The photos of a report, as handles. Those of a Disputed one can be seen by
-- nobody, as on the map.
create or replace function moderation.photo_handles(p_sighting uuid, p_secret bytea)
returns jsonb
language sql
volatile
set search_path = ''
as $$
  select coalesce(jsonb_agg(moderation.handle(p_secret, 'photo', p.id) order by p.position), '[]')
  from public.sighting_photos p
  join public.sightings s on s.id = p.sighting_id
  where p.sighting_id = p_sighting and p.ready and s.verification_status <> 'disputed';
$$;

-- A report as a moderator sees it: what the map shows, without the exact
-- position. p_all: also a text and photos that were taken off. can_open: the
-- account behind it can still be seen.
create or replace function moderation.report(p_sighting uuid, p_secret bytea, p_all boolean)
returns jsonb
language sql
volatile
set search_path = ''
as $$
  select jsonb_build_object(
    'handle', moderation.handle(p_secret, 'report', s.id),
    'kind', s.category,
    'place', s.location_label,
    'minutes', floor(extract(epoch from now() - s.created_at) / 60),
    'text', case when p_all then coalesce(s.description, h.description) else s.description end,
    'agents', s.agent_count,
    'vehicles', s.vehicle_count,
    'yes', s.confirm_count,
    'no', s.dispute_count,
    'status', s.verification_status,
    'photos', case when h.level = 1 and not p_all then '[]' else moderation.photo_handles(s.id, p_secret) end,
    'taken_off', coalesce(h.level = 1, false),
    'needs_second', s.confirm_count >= 2,
    'can_open', s.created_at >= now() - interval '4 hours')
  from public.sightings s
  left join moderation.hidden h on h.sighting_id = s.id and h.block_id is null
  where s.id = p_sighting;
$$;

-- What a moderator learns about the account behind a report: three ranges, and
-- up to 5 of its other live reports, in random order and without time or place.
-- They come from the same 5 whoever opens it and from whichever report (4, if
-- that one is among them), and only those posted within 4 hours of that report
-- are shown. gone: the author has deleted the account.
create or replace function moderation.account(p_sighting uuid, p_secret bytea)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  who public.profiles;
  live integer;
  others jsonb;
begin
  select p.* into who from public.profiles p
  join public.sighting_reporters r on r.reporter_id = p.id
  where r.sighting_id = p_sighting;
  if not found then
    return jsonb_build_object('gone', true);
  end if;

  select count(*) into live
  from public.sighting_reporters r
  join public.sightings s on s.id = r.sighting_id
  where r.reporter_id = who.id and s.expires_at > now();

  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', o.category, 'text', o.description,
           'handle', case when o.description is not null then moderation.handle(p_secret, 'text', o.id) end,
           'photos', case when o.hidden = 1 then '[]' else moderation.photo_handles(o.id, p_secret) end) order by random()), '[]')
  into others
  from (
    select s.* from public.sighting_reporters r
    join public.sightings s on s.id = r.sighting_id
    where r.reporter_id = who.id and s.expires_at > now()
    order by moderation.code('other', s.id::text), s.id
    limit 5) o
  join public.sightings this on this.id = p_sighting
  where o.id <> p_sighting
    and o.created_at between this.created_at - interval '4 hours' and this.created_at + interval '4 hours';

  return jsonb_build_object(
    'gone', false,
    'case', moderation.handle(p_secret, 'case', p_sighting),
    'case_number', 1000 + floor(random() * 9000),
    'live', case when live <= 1 then '1' when live <= 5 then '2-5' else '>5' end,
    'posted', case when who.sightings_posted < 5 then '<5' when who.sightings_posted <= 20 then '5-20' else '>20' end,
    'age', case when who.created_at > now() - interval '1 day' then '<day' when who.created_at > now() - interval '7 days' then '<week' else 'older' end,
    'block_needs_second', moderation.is_established(who),
    'others', others);
end;
$$;

-- Older than a week and more than 20 reports: one moderator alone can block
-- such an account for 1 day only.
create or replace function moderation.is_established(p_who public.profiles)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_who.created_at < now() - interval '7 days' and p_who.sightings_posted > 20;
$$;

-- When a report is posted, it is decided once whether it belongs in the upper
-- part of the list without a label: about every 8th does at random, and one of
-- those of an account that posts a lot in a short time. A mistake here never
-- stops a post.
create or replace function moderation.pick_report()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  picked boolean;
begin
  picked := coalesce(get_byte(moderation.code('pick', new.id::text), 0) % 8 = 0, random() < 0.125);
  if not picked and auth.uid() is not null then
    picked := (
        select count(*) >= 3 from public.sighting_reporters r
        join public.sightings s on s.id = r.sighting_id
        where r.reporter_id = auth.uid() and s.created_at > now() - interval '1 hour' and s.expires_at > now())
      and not exists (
        select 1 from public.sighting_reporters r
        join moderation.picks p on p.sighting_id = r.sighting_id
        where r.reporter_id = auth.uid());
  end if;
  if picked then
    insert into moderation.picks (sighting_id) values (new.id);
  end if;
  return null;
exception
  when others then
    return null;
end;
$$;

drop trigger if exists after_sighting_pick on public.sightings;
create trigger after_sighting_pick
  after insert on public.sightings
  for each row execute function moderation.pick_report();

-- The four lists: 'reports', 'waiting', 'hidden' and 'blocks'. This counts as
-- use. here: the names of the others who are logged in. new: something waits
-- for this moderator. left: how often each thing can still be done now.
create or replace function public.mod_read(p_site_key text, p_session text, p_list text)
returns jsonb
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  session moderation.sessions;
  me text;
  secret bytea;
  answer jsonb;
begin
  if not moderation.is_open(p_site_key) then
    return moderation.refuse('closed');
  end if;
  session := moderation.session(p_session);
  if session.id is null then
    return moderation.refuse('session');
  end if;
  me := session.moderator;
  secret := session.secret;

  if p_list = 'reports' then
    -- Disputed ones and copies first, then those without a label. Of the same
    -- text only the later copies are marked.
    select jsonb_build_object(
      'first', coalesce(jsonb_agg(r.report order by r.labelled desc, r.created_at desc) filter (where r.labelled or r.picked), '[]'),
      'others', coalesce(jsonb_agg(r.report order by r.created_at desc) filter (where not (r.labelled or r.picked)), '[]'))
    into answer
    from (
      select l.created_at, l.labelled, l.picked,
             moderation.report(l.id, secret, false) || jsonb_build_object(
               'disputed', l.disputed, 'same_text', l.is_copy,
               'asked', exists (select 1 from moderation.requests q where q.sighting_id = l.id and q.what = 'hide' and q.asked_by = me)) as report
      from (
        select a.*, a.disputed or a.is_copy as labelled,
               exists (select 1 from moderation.picks p where p.sighting_id = a.id) as picked
        from (
          select s.id, s.created_at, s.hidden, s.verification_status = 'disputed' as disputed,
                 moderation.comparable(coalesce(s.description, h.description)) is not null
                 and row_number() over (partition by moderation.comparable(coalesce(s.description, h.description)) order by s.created_at, s.id) > 1 as is_copy
          from public.sightings s
          left join moderation.hidden h on h.sighting_id = s.id and h.block_id is null
          where s.expires_at > now()) a
        where a.hidden < 2) l) r;

  elsif p_list = 'waiting' then
    -- One at a time, in random order. It doesn't say who asked, or when.
    select jsonb_build_object(
      'more', count(*) > 1,
      'request', (jsonb_agg(jsonb_build_object(
        'handle', moderation.handle(secret, 'request', q.id),
        'what', q.what, 'days', q.days, 'reason', q.reason,
        'report', case when q.what <> 'lift' then moderation.report(q.sighting_id, secret, true)
                       else (select moderation.report(h.sighting_id, secret, true) from moderation.hidden h
                             join public.sightings s on s.id = h.sighting_id
                             where h.block_id = q.block_id and h.judged and s.expires_at > now()) end)) filter (where q.place = 1)) -> 0)
    into answer
    from (select w.*, row_number() over (order by random()) as place from moderation.waiting_for(me) w) q;

  elsif p_list = 'hidden' then
    -- What moderators hid. What a block hid isn't here.
    select jsonb_build_object('hidden', coalesce(jsonb_agg(
      moderation.report(h.sighting_id, secret, true) || jsonb_build_object(
        'moderators', h.moderators, 'reason', h.reason, 'hour', h.hour,
        'restore_needs_second', cardinality(h.moderators) > 1,
        'asked', exists (select 1 from moderation.requests q where q.sighting_id = h.sighting_id and q.what = 'restore' and q.asked_by = me))
      order by h.hour desc, h.id), '[]'))
    into answer
    from moderation.hidden h
    join public.sightings s on s.id = h.sighting_id
    where h.block_id is null and h.level > 0 and s.expires_at > now();

  elsif p_list = 'blocks' then
    -- Each block once, with the report it was made from as long as that is
    -- live. Neither how many reports it hid nor when it ends.
    select jsonb_build_object('blocks', coalesce(jsonb_agg(jsonb_build_object(
        'handle', moderation.handle(secret, 'block', b.block_id),
        'moderators', b.moderators, 'reason', b.reason, 'hour', b.hour,
        'lift_needs_second', cardinality(b.moderators) > 1,
        'asked', exists (select 1 from moderation.requests q where q.block_id = b.block_id and q.asked_by = me),
        'report', case when b.judged then moderation.report(b.sighting_id, secret, true) end)
      order by b.hour desc, b.block_id), '[]'))
    into answer
    from (
      select distinct on (h.block_id) h.*
      from moderation.hidden h
      join public.sightings s on s.id = h.sighting_id
      where h.block_id is not null and h.back_at is null and s.expires_at > now()
      order by h.block_id, h.judged desc, h.id) b;

  else
    return moderation.refuse('input');
  end if;

  update moderation.sessions s set seen_at = now(), used_at = now() where s.id = session.id;
  return jsonb_build_object('ok', true) || answer || jsonb_build_object(
    'here', (select coalesce(jsonb_agg(distinct s.moderator), '[]') from moderation.sessions s
             where s.moderator <> me and s.token_hash is not null and s.started_at > now() - interval '4 hours'
               and s.seen_at > now() - interval '2 minutes' and s.used_at > now() - interval '10 minutes'),
    'new', exists (select 1 from moderation.waiting_for(me)),
    'left', moderation.all_left(me));
end;
$$;

-- The requests that this moderator can decide. Those about an account that is
-- deleted by now have nothing left to decide.
create or replace function moderation.waiting_for(p_moderator text)
returns setof moderation.requests
language sql
stable
set search_path = ''
as $$
  select q.* from moderation.requests q
  join public.sightings s on s.id = q.sighting_id
  where s.expires_at > now() and q.asked_by <> p_moderator and not p_moderator = any(q.refused_by)
    and (q.what not in ('block', 'delete') or exists (select 1 from public.sighting_reporters r where r.sighting_id = q.sighting_id));
$$;

-- For the Edge Function moderation-photo only: the file behind a photo's
-- handle, while its report would still be on the map. This counts as use.
create or replace function public.mod_photo(p_site_key text, p_session text, p_photo text)
returns jsonb
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  session moderation.sessions;
  photo uuid;
begin
  if not moderation.is_open(p_site_key) then
    return moderation.refuse('closed');
  end if;
  session := moderation.session(p_session);
  if session.id is null then
    return moderation.refuse('session');
  end if;
  update moderation.sessions s set seen_at = now(), used_at = now() where s.id = session.id;
  photo := moderation.from_handle(session.secret, 'photo', p_photo);
  if not exists (
    select 1 from public.sighting_photos p
    join public.sightings s on s.id = p.sighting_id
    where p.id = photo and p.ready and s.expires_at > now() and s.verification_status <> 'disputed'
  ) then
    return moderation.refuse('gone');
  end if;
  return jsonb_build_object('ok', true, 'name', photo::text || '.jpg');
end;
$$;

revoke execute on function public.mod_read(text, text, text) from public, anon, authenticated, service_role;
revoke execute on function public.mod_photo(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.mod_read(text, text, text) to anon;
grant execute on function public.mod_photo(text, text, text) to service_role;

-- ---------------------------------------------------------------------
-- Translating a text into English
-- ---------------------------------------------------------------------

-- An answer that always has the same length: Supabase's logs keep how long an
-- answer was, and that would say how long a text is. A translation has 4,000
-- characters at most, and jsonb writes one with 6 bytes at most.
create or replace function moderation.of_one_length(p_answer jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select p_answer || jsonb_build_object('fill', repeat(' ', greatest(0, 24200 - octet_length(p_answer::text))));
$$;

-- For the Edge Function moderation-translate only: what to do about the text
-- behind a handle. p_again: it asked a moment ago and was told to wait. Says
-- in "state":
--   saved  here is the translation (null: it is in English already)
--   wait   a reader's request for the same translation is on its way
--   ask    send "original" to Google, then call mod_translated()
-- or refuses: closed, session, gone, limit (this moderator's), day (the
-- characters of the day). This counts as use, and every press counts toward
-- the limit, also for a saved translation.
--
-- A text on the map uses the translation that ICEPik keeps for its readers.
-- One that is hidden or taken off the map is never kept.
-- Nor is the text of an account's other reports, wherever it is: whoever then
-- found it translated already on the map would know which pin it is. For the
-- same reason the answer about those doesn't depend on whether the report is
-- still on the map. Both can use what is kept for the same text of any pin.
create or replace function public.mod_translate(p_site_key text, p_session text, p_text text, p_again boolean)
returns jsonb
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  -- For ICEPik's readers and the moderators together, as in app/api/translate/route.ts.
  daily_limit constant integer := 15000;
  session moderation.sessions;
  report uuid;
  words text;
  on_map boolean;
  used integer;
  allowed integer;
  now_state text;
  now_text text;
  now_ticket timestamptz;
begin
  if not moderation.is_open(p_site_key) then
    return moderation.of_one_length(moderation.refuse('closed'));
  end if;
  session := moderation.session(p_session);
  if session.id is null then
    return moderation.of_one_length(moderation.refuse('session'));
  end if;
  -- Several presses at once wait for each other here, so all of them count.
  update moderation.sessions s set seen_at = now(), used_at = now() where s.id = session.id;
  if p_again is not true then
    if coalesce(moderation.translations_left(session.moderator), 0) = 0 then
      return moderation.of_one_length(moderation.refuse('limit'));
    end if;
    insert into moderation.translations as t (moderator) values (session.moderator)
    on conflict (moderator, hour) do update set how_many = t.how_many + 1;
  end if;

  report := moderation.from_handle(session.secret, 'report', p_text);
  if report is not null then
    select coalesce(s.description, h.description), s.hidden = 0 into words, on_map
    from public.sightings s
    left join moderation.hidden h on h.sighting_id = s.id and h.block_id is null
    where s.id = report and s.expires_at > now();
  else
    select coalesce(s.description, h.description), false into words, on_map
    from public.sightings s
    left join moderation.hidden h on h.sighting_id = s.id and h.block_id is null
    where s.id = moderation.from_handle(session.secret, 'text', p_text);
  end if;
  if (words ~ '[^[:space:]]') is not true then
    return moderation.of_one_length(moderation.refuse('gone'));
  end if;

  -- The moderators together get only a part of the day's characters, so that
  -- the readers' translations never run out because of them.
  insert into moderation.translated_characters (utc_day) values (moderation.today()) on conflict (utc_day) do nothing;
  select c.characters into used from moderation.translated_characters c where c.utc_day = moderation.today() for update;
  select case when used + char_length(words) <= a.a_day then daily_limit else 0 end into allowed
  from moderation.limits a where a.what = 'translate_characters';
  allowed := coalesce(allowed, 0);

  if on_map then
    -- With 0 characters it still gives a translation that is kept.
    select t.state, t.original, t.translated, t.ticket into now_state, words, now_text, now_ticket
    from public.start_translation(report, 'en', allowed) t;
  else
    select 'saved', t.translated into now_state, now_text
    from public.sighting_translations t
    join public.sightings s on s.id = t.sighting_id
    where s.description = words and s.hidden = 0 and s.expires_at > now() and t.language = 'en' and t.asked_at is null
    limit 1;
    if not found then
      -- Counted before Google is asked, as start_translation() does.
      insert into public.translation_usage as u (utc_day, characters_used)
      select moderation.today(), char_length(words) where char_length(words) <= allowed
      on conflict (utc_day) do update
      set characters_used = u.characters_used + excluded.characters_used
      where u.characters_used + excluded.characters_used <= allowed;
      now_state := case when found then 'ask' else 'limit' end;
    end if;
  end if;

  if now_state = 'ask' then
    update moderation.translated_characters c set characters = c.characters + char_length(words) where c.utc_day = moderation.today();
    return moderation.of_one_length(jsonb_build_object('ok', true, 'state', 'ask', 'original', words, 'ticket', now_ticket));
  elsif now_state in ('saved', 'wait') then
    return moderation.of_one_length(jsonb_build_object('ok', true, 'state', now_state, 'translated', now_text));
  end if;
  return moderation.of_one_length(moderation.refuse(case when now_state = 'limit' then 'day' else 'gone' end));
end;
$$;

-- After Google has answered, or hasn't (p_answered). Keeps the translation if
-- there is a ticket: only a text on the map has one, and it is worth nothing
-- any more once the report has been hidden. Then says whether the moderator may
-- still see it: the site can have been locked meanwhile, or the session ended.
-- A translation isn't kept then, and the next reader asks again.
create or replace function public.mod_translated(
  p_site_key text, p_session text, p_text text, p_ticket timestamptz, p_answered boolean, p_translated text
)
returns jsonb
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  session moderation.sessions;
begin
  if not moderation.is_open(p_site_key) then
    return moderation.refuse('closed');
  end if;
  session := moderation.session(p_session);
  if session.id is null then
    return moderation.refuse('session');
  end if;
  if p_ticket is not null then
    perform public.finish_translation(moderation.from_handle(session.secret, 'report', p_text), 'en', p_ticket, p_answered, p_translated);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.mod_translate(text, text, text, boolean) from public, anon, authenticated, service_role;
revoke execute on function public.mod_translated(text, text, text, timestamptz, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.mod_translate(text, text, text, boolean) to service_role;
grant execute on function public.mod_translated(text, text, text, timestamptz, boolean, text) to service_role;

-- ---------------------------------------------------------------------
-- Hiding and restoring
-- ---------------------------------------------------------------------

-- Before anything is changed: the same locks in the same order as the clean-up
-- (purge_expired_links), so that neither can stop the other. Then the report
-- itself. Returns it, or null if it has left the map.
create or replace function moderation.lock_report(p_sighting uuid)
returns public.sightings
language plpgsql
volatile
set search_path = ''
as $$
declare
  target public.sightings;
begin
  lock table public.sighting_photos, public.profiles in row exclusive mode;
  select s.* into target from public.sightings s
  where s.id = p_sighting and s.expires_at > now()
  for no key update;
  return target;
end;
$$;

-- Brings a report in line with its rows in moderation.hidden. p_text: a text
-- that comes back. Everything in one update, because every update goes to every
-- open map. A report that goes off the map is announced to them (map_removals).
create or replace function moderation.refresh_report(p_sighting uuid, p_text text default null)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  was smallint;
  becomes smallint;
begin
  select s.hidden into was from public.sightings s where s.id = p_sighting and s.expires_at > now();
  if not found then
    return;
  end if;
  select coalesce(max(h.level), 0) into becomes from moderation.hidden h where h.sighting_id = p_sighting and h.goes_at is null;

  update public.sightings s
  set hidden      = becomes,
      description = case when becomes = 1 then null else coalesce(s.description, p_text) end,
      photo_count = case becomes
                      when 0 then (select count(*) from public.sighting_photos p where p.sighting_id = s.id and p.ready)
                      when 1 then 0
                      else s.photo_count end
  where s.id = p_sighting and (was <> becomes or p_text is not null);

  if becomes > 0 then
    delete from public.sighting_translations t where t.sighting_id = p_sighting;
  end if;
  if was < 2 and becomes = 2 then
    insert into public.map_removals (sighting_id) values (p_sighting);
    delete from public.map_removals m where m.sighting_id = p_sighting;
  end if;
end;
$$;

create or replace function moderation.hide_report(p_sighting uuid, p_moderators text[], p_reason text)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  insert into moderation.hidden (sighting_id, level, moderators, reason)
  values (p_sighting, 2, p_moderators, p_reason)
  on conflict (sighting_id) where block_id is null
  do update set level = 2, moderators = excluded.moderators, reason = excluded.reason, hour = excluded.hour;
  delete from moderation.requests q where q.sighting_id = p_sighting and q.what in ('hide', 'restore');
  perform moderation.refresh_report(p_sighting);
end;
$$;

-- Only the text and the photos. The pin, its place and the votes stay.
create or replace function moderation.take_off(p_sighting uuid, p_moderator text, p_reason text)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  insert into moderation.hidden (sighting_id, level, moderators, reason, description)
  select s.id, 1, array[p_moderator], p_reason, s.description from public.sightings s where s.id = p_sighting;
  perform moderation.refresh_report(p_sighting);
end;
$$;

-- The alerts aren't sent again: they only go out for a new report.
create or replace function moderation.restore_report(p_sighting uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  taken_off text;
begin
  delete from moderation.hidden h where h.sighting_id = p_sighting and h.block_id is null returning h.description into taken_off;
  delete from moderation.requests q where q.sighting_id = p_sighting and q.what = 'restore';
  perform moderation.refresh_report(p_sighting, taken_off);
end;
$$;

-- Did the messages arrive? pg_net keeps the answers for a few hours.
create or replace function moderation.look_for_answers()
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  execute 'update moderation.log l
           set arrived = coalesce(r.status_code between 200 and 299, false), message = null
           from net._http_response r where r.id = l.message';
exception
  when others then
    null;
end;
$$;

-- For the owner: how things are, and what happened lately.
--   select * from moderation.overview();
create or replace function moderation.overview()
returns table (what text, detail text)
language plpgsql
volatile
set search_path = ''
as $$
begin
  perform moderation.look_for_answers();
  return query
    select 'site', case when s.site_key_hash is null then 'not set up yet: select * from moderation.set_up(''https://...'');'
                        when s.locked then 'LOCKED. To open it: select moderation.unlock();' else 'open' end from moderation.settings s;
  return query select 'address', coalesce(s.address, '-') from moderation.settings s;
  return query select 'key for codes', case when moderation.vault_key('icepik_moderation_key') is null then 'CAN''T BE READ' else 'can be read' end;
  return query select 'key for the marker', case when moderation.vault_key('icepik_block_marker_key') is null then 'CAN''T BE READ' else 'can be read' end;
  return query select 'messages', case when moderation.message_address() is null
    then 'no address: they are only in this list' else 'are sent' end;
  return query
    select 'moderator ' || m.name,
           case when m.passkey is null and m.setup_until > now() then 'has no passkey yet'
                when m.passkey is null then 'has no passkey, and the setup code is too old: select * from moderation.new_passkey(''' || replace(m.name, '''', '''''') || ''');'
                when not m.passkey_confirmed and m.setup_until > now() then 'has a passkey, and hasn''t logged in with it yet'
                when not m.passkey_confirmed then 'has a passkey that has ended, because nobody logged in with it in time'
                else 'last login ' || to_char(m.last_login at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC' end
           || case when exists (select 1 from moderation.sessions s where s.moderator = m.name and s.token_hash is not null
                                and s.seen_at > now() - interval '2 minutes') then ', logged in now' else '' end
    from moderation.moderators m order by m.name;
  return query
    select 'block ' || b.id, 'until ' || b.until || ' 00:00 UTC'
           || coalesce(', by ' || array_to_string(b.moderators, ' and '), '')
           || case when b.lifted then ', lifted' when b.code is null then ', only its date' else '' end
           || case when b.waits then ', the account is waiting to be deleted' else '' end
    from moderation.blocks b order by b.until, b.id;
  return query
    select 'log ' || to_char(l.hour at time zone 'UTC', 'YYYY-MM-DD HH24') || ':00 UTC',
           concat_ws(', ', l.moderator, l.action, l.reason,
             case when l.arrived then 'message arrived' when not l.arrived then 'MESSAGE DID NOT ARRIVE' when l.message is not null then 'message on its way' end)
    from (select * from moderation.log order by hour desc, id limit 200) l;
end;
$$;

-- ---------------------------------------------------------------------
-- Blocks, and the marker in a blocked person's browsers
-- ---------------------------------------------------------------------

create or replace function moderation.today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'UTC')::date;
$$;

-- May this account not post, vote or add photos now? No, if the Vault doesn't
-- answer: a mistake here may never stop honest people from reporting.
create or replace function moderation.is_blocked(p_account uuid)
returns boolean
language sql
volatile
set search_path = ''
as $$
  select exists (
    select 1 from moderation.blocks b
    where b.code = moderation.code('account', p_account::text) and b.until > moderation.today() and not b.lifted);
$$;

-- Like lock_report(), for everything of the account behind a report: its
-- profile first, so that a post, vote or photo on its way comes before the
-- block or is refused, then its reports. Returns the account, or null if its
-- author has deleted it.
create or replace function moderation.lock_account(p_sighting uuid)
returns uuid
language plpgsql
volatile
set search_path = ''
as $$
declare
  account uuid;
begin
  lock table public.sighting_photos, public.profiles in row exclusive mode;
  select p.id into account from public.profiles p
  where p.id = (select r.reporter_id from public.sighting_reporters r where r.sighting_id = p_sighting)
  for no key update;
  perform 1 from public.sightings s
  where s.id in (select r.sighting_id from public.sighting_reporters r where r.reporter_id = account)
  order by s.id
  for no key update;
  return account;
end;
$$;

-- Gives everything of a block that still has to go (or, p_back, to come back)
-- a moment of its own: at random within 15 minutes (30), and at least 20
-- seconds after the one before. Reports that vanish together would show that
-- they belong together. Moments that are set already stay: a second block or a
-- "yes" doesn't start the time again.
create or replace function moderation.spread(p_block uuid, p_back boolean)
returns void
language sql
volatile
set search_path = ''
as $$
  with places as (
    select h.id, row_number() over (order by random()) as place, count(*) over () as of_all
    from moderation.hidden h
    where h.block_id = p_block and case when p_back then h.back_at else h.goes_at end is not null
      and exists (select 1 from moderation.hidden n where n.block_id = p_block and 'infinity' in (n.goes_at, n.back_at))
  ), apart as (
    select greatest(max(of_all), 1) as of_all,
           least(20, case when p_back then 1800 else 900 end / (greatest(max(of_all), 1) + 1.0)) as seconds,
           case when p_back then 1800 else 900 end as within_seconds
    from places
  ), moments as (
    select row_number() over (order by m.moment) as place, m.moment
    from (select random() * (a.within_seconds - a.of_all * a.seconds) as moment from apart a, generate_series(1, a.of_all)) m
  ), due as (
    select p.id, now() + make_interval(secs => p.place * a.seconds + m.moment) as at
    from places p join moments m on m.place = p.place cross join apart a
  )
  update moderation.hidden h
  set goes_at = case when p_back then null else d.at end,
      back_at = case when p_back then d.at end
  from due d
  where h.id = d.id;
$$;

-- Blocks the account behind a report, which lock_account() has locked. The
-- judged report goes at once, the account's others one by one. Confirmed ones
-- stay, the judged one too: only two moderators who have looked at a report can
-- hide it. A running block only ever gets longer, and p_lengthen false leaves
-- its end alone. When it does get longer, the old date goes on counting too,
-- without the account, because browsers have a marker with it. A block that
-- changes nothing about the end of a running one leaves its moderators and its
-- reason alone too.
create or replace function moderation.block(
  p_sighting uuid, p_account uuid, p_days integer, p_moderators text[], p_reason text, p_lengthen boolean, p_waits boolean
)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  new_code constant bytea := moderation.code('account', p_account::text);
  new_until constant date := moderation.today() + 1 + p_days;
  running moderation.blocks;
  block uuid;
  who text[] := p_moderators;
  why text := p_reason;
  since timestamptz := date_trunc('hour', now());
begin
  -- Of a lifted block only the date stays, for the browsers that still have it.
  -- One whose account still waits to be deleted gets longer instead, so that
  -- the account is deleted all the same.
  update moderation.blocks b set code = null
  where b.code = new_code and (b.lifted or (b.until <= moderation.today() and not b.waits));

  select * into running from moderation.blocks b where b.code = new_code for update;
  if found then
    block := running.id;
    -- What two decided stays a decision of two.
    if cardinality(running.moderators) > cardinality(p_moderators)
       or (cardinality(running.moderators) = cardinality(p_moderators) and not (p_lengthen and new_until > running.until)) then
      who := running.moderators;
      select h.reason, h.hour into why, since from moderation.hidden h where h.block_id = block order by h.hour, h.id limit 1;
      if not found then
        why := p_reason;
        since := date_trunc('hour', now());
      end if;
    end if;
    if new_until > running.until and p_lengthen then
      insert into moderation.blocks (until) values (running.until);
    end if;
    update moderation.blocks b
    set until = case when p_lengthen then greatest(b.until, new_until) else b.until end,
        moderators = who,
        waits = b.waits or p_waits
    where b.id = block;
  else
    -- The browsers in which the account is signed in at this moment, up to the
    -- newest 32. If it is to be deleted, it waits until these have the marker.
    insert into moderation.blocks (code, until, moderators, waits, browsers)
    select new_code, new_until, p_moderators, p_waits, array_agg(c.code order by random())
    from (
      (select moderation.code('browser', s.id::text) as code from auth.sessions s where s.user_id = p_account
       order by s.created_at desc nulls last, s.id limit 32)
      union all
      select extensions.gen_random_bytes(32)
      from generate_series(1, 32 - (select count(*) from auth.sessions s where s.user_id = p_account))
    ) c
    returning id into block;
  end if;

  -- What an earlier block of this account hid belongs to this one now.
  update moderation.hidden h
  set block_id = block, judged = false, back_at = null, moderators = who, reason = why, hour = since
  where h.block_id is not null
    and h.sighting_id in (select r.sighting_id from public.sighting_reporters r where r.reporter_id = p_account);

  insert into moderation.hidden as h (sighting_id, block_id, judged, level, moderators, reason, hour)
  select s.id, block, true, case when s.confirm_count >= 2 then 0 else 2 end, who, why, since
  from public.sightings s where s.id = p_sighting
  on conflict (sighting_id) where block_id is not null
  do update set judged = true, goes_at = null,
                level = case when h.goes_at is null then greatest(h.level, excluded.level) else excluded.level end;

  insert into moderation.hidden as h (sighting_id, block_id, level, moderators, reason, hour, goes_at)
  select s.id, block, 2, who, why, since, 'infinity'
  from public.sightings s
  join public.sighting_reporters r on r.sighting_id = s.id
  where r.reporter_id = p_account and s.id <> p_sighting and s.expires_at > now() and s.confirm_count < 2
  on conflict (sighting_id) where block_id is not null
  do update set level = 2, goes_at = 'infinity' where h.level = 0;
  perform moderation.spread(block, false);
  -- The judged one goes now, so none of the others may in the next 20 seconds.
  update moderation.hidden h
  set goes_at = now() + make_interval(secs => 20 + random() * 10)
  where h.block_id = block and h.goes_at < now() + interval '20 seconds';

  perform moderation.refresh_report(p_sighting);
end;
$$;

-- Everything of a block, in the same order.
create or replace function moderation.lock_block(p_block uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  lock table public.sighting_photos, public.profiles in row exclusive mode;
  perform 1 from public.sightings s
  where s.id in (select h.sighting_id from moderation.hidden h where h.block_id = p_block)
  order by s.id
  for no key update;
  perform 1 from moderation.blocks b where b.id = p_block for update;
end;
$$;

-- Ends a block early. Only the code and the date stay, until that date: so the
-- marker can be taken out of the person's browsers. The reports come back one
-- by one within half an hour.
create or replace function moderation.lift_block(p_block uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  perform moderation.lock_block(p_block);
  delete from moderation.requests q
  where q.block_id = p_block
     or (q.what in ('block', 'delete') and q.sighting_id in (select h.sighting_id from moderation.hidden h where h.block_id = p_block));
  update moderation.blocks b set lifted = true, moderators = null, browsers = null, waits = false where b.id = p_block;
  delete from moderation.hidden h where h.block_id = p_block and (h.level = 0 or h.goes_at is not null);
  update moderation.hidden h set back_at = 'infinity' where h.block_id = p_block and h.back_at is null;
  perform moderation.spread(p_block, true);
end;
$$;

-- For the owner. Lifts a block, whoever made it: by its number in overview(),
-- by the account's id, or by its username.
--   select moderation.lift('some_username');
create or replace function moderation.lift(p_whose text)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  block uuid;
begin
  select b.id into block from moderation.blocks b
  where not b.lifted
    and (b.id::text = lower(btrim(p_whose))
         or b.code = (
           select moderation.code('account', u.id::text) from auth.users u
           where u.id::text = lower(btrim(p_whose)) or u.email = lower(btrim(p_whose)) || '@icepik.invalid'));
  if not found then
    raise exception 'Stopped before changing anything: there is no block with this number, account or username.';
  end if;
  perform moderation.lift_block(block);
  perform moderation.note(null, 'lift', null, 'the owner has lifted a block.');
  return 'Lifted. Its reports come back within half an hour.';
end;
$$;

-- For the owner: brings back what this moderator hid, alone or with another
-- one, lifts the blocks and ends the requests. Works while the site is locked,
-- and also when the moderator is already removed.
--   select moderation.undo('Ana');
create or replace function moderation.undo(p_name text)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  one uuid;
  reports integer := 0;
  blocks integer := 0;
begin
  lock table public.sighting_photos, public.profiles in row exclusive mode;
  for one in
    select s.id from public.sightings s
    where s.id in (select h.sighting_id from moderation.hidden h where p_name = any(h.moderators))
    order by s.id
    for no key update
  loop
    if exists (select 1 from moderation.hidden h where h.sighting_id = one and h.block_id is null and p_name = any(h.moderators)) then
      perform moderation.restore_report(one);
      reports := reports + 1;
    end if;
  end loop;
  for one in
    select b.id from moderation.blocks b
    where p_name = any(b.moderators) or exists (select 1 from moderation.hidden h where h.block_id = b.id and h.back_at is null and p_name = any(h.moderators))
    order by b.id
  loop
    perform moderation.lift_block(one);
    blocks := blocks + 1;
  end loop;
  delete from moderation.requests q where q.asked_by = p_name;
  perform moderation.note(null, 'undo', null, 'the owner has undone what ' || p_name || ' did: ' || reports || ' hidden, ' || blocks || ' blocked.');
  return 'Brought back: ' || reports || '. Blocks lifted: ' || blocks || ', their reports come back within half an hour.';
end;
$$;

-- A photo whose upload ends after its author was blocked never gets ready, so
-- nobody sees it, and today's clean-up deletes it. The app gets the same answer
-- as always. A mistake here never stops a photo.
create or replace function moderation.keep_photo_back()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  author uuid;
begin
  -- Its profile first: a block that is being made at this moment comes first.
  select p.id into author from public.profiles p
  where p.id = (select r.reporter_id from public.sighting_reporters r where r.sighting_id = new.sighting_id)
  for share;
  if moderation.is_blocked(author) then
    new.ready := false;
  end if;
  return new;
exception
  when others then
    return new;
end;
$$;

drop trigger if exists before_photo_ready on public.sighting_photos;
create trigger before_photo_ready
  before update of ready on public.sighting_photos
  for each row when (new.ready and not old.ready) execute function moderation.keep_photo_back();

-- Whoever deletes an account, only the date of its block stays, so that the
-- marker goes on working. A mistake here never stops a deletion.
create or replace function moderation.forget_account()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  update moderation.blocks b
  set code = null, moderators = null, browsers = null, waits = false
  where b.code = moderation.code('account', old.id::text);
  return null;
exception
  when others then
    return null;
end;
$$;

drop trigger if exists after_profile_delete on public.profiles;
create trigger after_profile_delete
  after delete on public.profiles
  for each row execute function moderation.forget_account();

-- The marker of a block is its end date and a signature, the same for everyone
-- with that date. ICEPik's server makes the same one:
--   base64url(HMAC-SHA256(marker key as 32 bytes, 'icepik-until 2027-01-06'))
create or replace function moderation.marker(p_until date)
returns text
language sql
stable
set search_path = ''
as $$
  select moderation.to_text(extensions.hmac(convert_to('icepik-until ' || p_until, 'UTF8'), moderation.vault_key('icepik_block_marker_key'), 'sha256'));
$$;

-- Part of the profile that the app asks for:
--   supabase.from('profiles').select('sightings_posted, votes_cast, blocked_until').maybeSingle()
-- Always 56 characters, "s.2027-01-06.<43 characters>", so that Supabase's log
-- of the answers' lengths says nothing. The first one says what it means:
--   n  not blocked; the rest is made up
--   m  blocked, and this browser gets the marker: the date and its signature.
--      Every browser that is signed in to the account gets it, also one that
--      logs in during the block
--   d  the same, and the account waits to be deleted until this browser has it
--   b  blocked, but there is no marker key: the rest is made up
--   l  the block until that date was lifted; the rest is made up
create or replace function public.blocked_until(who public.profiles)
returns text
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  block moderation.blocks;
  state text := 'n';
  ends date := moderation.today() + 1 + floor(random() * 31)::integer;
  signature text := moderation.to_text(extensions.gen_random_bytes(32));
begin
  if who.id = auth.uid() then
    select * into block from moderation.blocks b
    where b.code = moderation.code('account', who.id::text) and b.until > moderation.today();
    if found then
      ends := block.until;
      state := case when block.lifted then 'l' else 'b' end;
      if not block.lifted and moderation.marker(block.until) is not null then
        state := case when block.waits and moderation.code('browser', auth.jwt() ->> 'session_id') = any(block.browsers)
                      then 'd' else 'm' end;
        signature := moderation.marker(block.until);
      end if;
    end if;
  end if;
  return state || '.' || ends || '.' || signature;
end;
$$;

-- For ICEPik's server, every 10 minutes: the dates that no longer count,
-- because every block that ended then was lifted.
create or replace function public.lifted_dates()
returns setof date
language sql
stable
security definer set search_path = ''
as $$
  select b.until from moderation.blocks b
  where b.until > moderation.today()
  group by b.until
  having bool_and(b.lifted)
  order by b.until;
$$;

-- For ICEPik's server, right after it has set the marker in a browser of an
-- account that waits to be deleted. For everybody else it calls this too, with
-- a made-up session. That browser's code turns into a made-up one. When no real
-- one is left, the account can go once its reports have left the map.
create or replace function public.marker_is_set(p_session uuid)
returns void
language sql
volatile
security definer set search_path = ''
as $$
  update moderation.blocks b
  set browsers = array_replace(b.browsers, moderation.code('browser', p_session::text), extensions.gen_random_bytes(32))
  where b.waits and moderation.code('browser', p_session::text) = any(b.browsers);
$$;

revoke execute on function public.blocked_until(public.profiles) from public, anon, authenticated, service_role;
revoke execute on function public.lifted_dates() from public, anon, authenticated, service_role;
revoke execute on function public.marker_is_set(uuid) from public, anon, authenticated, service_role;
grant execute on function public.blocked_until(public.profiles) to authenticated;
grant execute on function public.lifted_dates() to service_role;
grant execute on function public.marker_is_set(uuid) to service_role;

-- ---------------------------------------------------------------------
-- Everything that needs a touch of the passkey
-- ---------------------------------------------------------------------

-- Writes down what a moderator did, and tells the owner when that was the last
-- time for now.
create or replace function moderation.did(p_moderator text, p_action text, p_reason text, p_message text default null)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  what text := split_part(p_action, ' ', 1);
begin
  perform moderation.note(p_moderator, p_action, p_reason, p_message);
  if moderation.left_of(p_moderator, what) = 0 then
    perform moderation.note(p_moderator, 'limit', what, p_moderator || ' has reached the limit for: '
      || case what when 'open' then 'seeing accounts' when 'hide' then 'hiding reports' when 'hide_ownerless' then 'hiding reports whose author has deleted the account'
           when 'ask_hide' then 'asking to hide confirmed reports' when 'block' then 'blocking accounts' when 'lift' then 'lifting blocks'
           when 'delete' then 'asking to delete accounts' when 'yes' then 'saying yes to requests' when 'no' then 'saying no to requests'
           else 'restoring reports' end || '.');
  end if;
end;
$$;

-- The second moderator agrees: as long as was asked for, or 30 days if the
-- account is to be deleted. It then waits until its browsers have the marker.
-- p_sighting: the report that the second one has looked at.
create or replace function moderation.agree_to_block(p_request moderation.requests, p_sighting uuid, p_account uuid, p_me text)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  perform moderation.block(p_sighting, p_account, coalesce(p_request.days, 30), array[p_request.asked_by, p_me],
                           p_request.reason, true, p_request.what = 'delete');
  delete from moderation.requests q
  where q.id = p_request.id
     or (q.sighting_id in (select r.sighting_id from public.sighting_reporters r where r.reporter_id = p_account)
         and q.what = 'block' and q.days <= coalesce(p_request.days, 30));
end;
$$;

-- One action of a moderator whose passkey has just signed it. First the limit,
-- then whether it is possible. p_handle and p_choices for each:
--   open     a report   reason             the account behind it, up to 4 hours
--                                          after the report was posted
--   hide     a report   reason, take_off   off the map; a confirmed one only by
--                                          two (take_off: its text and photos
--                                          at once)
--   restore  a report                      what two hid, only by two
--   block    a case     reason, days       1, 7 or 30 days. An account that has
--                                          posted a lot: 1 day, and the rest
--                                          only by two
--   delete   a case     reason             blocks for 30 days (or 1), and asks
--   lift     a block                       what two decided, only by two
--   yes, no  a request                     never one's own
-- A case is what only 'open' gives: nobody blocks an account unseen.
create or replace function moderation.act(p_me text, p_secret bytea, p_action text, p_handle text, p_choices jsonb)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  choices constant jsonb := coalesce(p_choices, '{}');
  reason constant text := choices ->> 'reason';
  sighting uuid;
  target public.sightings;
  counts_as text;
  request moderation.requests;
  before moderation.hidden;
  agreed boolean;
  account uuid;
  established boolean;
  for_days integer;
begin
  -- Only the choices that this action has, each with a value it may have.
  if jsonb_typeof(choices) <> 'object'
     or choices - (case p_action when 'open' then array['reason'] when 'hide' then array['reason', 'take_off']
                               when 'block' then array['reason', 'days'] when 'delete' then array['reason'] else '{}' end) <> '{}'
     or (p_action in ('open', 'hide', 'block', 'delete')
         and (reason is null or reason not in ('not_true', 'shows_who', 'threat', 'same_text', 'not_ice')))
     or (choices ? 'take_off' and jsonb_typeof(choices -> 'take_off') <> 'boolean')
     or (p_action = 'block' and coalesce(choices -> 'days', 'null') not in ('1', '7', '30')) then
    return moderation.refuse('input');
  end if;

  if p_action = 'open' then
    sighting := moderation.from_handle(p_secret, 'report', p_handle);
    if moderation.left_of(p_me, 'open') = 0 then
      return moderation.refuse('limit');
    end if;
    if not exists (select 1 from public.sightings s where s.id = sighting and s.expires_at > now()) then
      return moderation.refuse('gone');
    end if;
    if not exists (select 1 from public.sightings s where s.id = sighting and s.created_at >= now() - interval '4 hours') then
      return moderation.refuse('too_old');
    end if;
    perform moderation.did(p_me, 'open', reason);
    return jsonb_build_object('ok', true, 'account', moderation.account(sighting, p_secret));

  elsif p_action = 'hide' then
    target := moderation.lock_report(moderation.from_handle(p_secret, 'report', p_handle));
    counts_as := case when target.confirm_count >= 2 then 'ask_hide'
                      when target.id is not null and not exists (select 1 from public.sighting_reporters r where r.sighting_id = target.id) then 'hide_ownerless'
                      else 'hide' end;
    if moderation.left_of(p_me, counts_as) = 0 then
      return moderation.refuse('limit');
    end if;
    if target.id is null or target.hidden = 2 then
      return moderation.refuse('gone');
    end if;
    if counts_as <> 'ask_hide' then
      perform moderation.hide_report(target.id, array[p_me], reason);
      perform moderation.did(p_me, counts_as, reason);
      return jsonb_build_object('ok', true, 'done', 'hidden');
    end if;

    select * into request from moderation.requests q where q.sighting_id = target.id and q.what = 'hide';
    select * into before from moderation.hidden h where h.sighting_id = target.id and h.block_id is null;
    -- Somebody else has asked for the same: that makes two.
    if request.asked_by <> p_me then
      perform moderation.hide_report(target.id, array[request.asked_by, p_me], request.reason);
      perform moderation.did(p_me, 'ask_hide agreed', reason);
      return jsonb_build_object('ok', true, 'done', 'hidden');
    end if;
    if request.id is not null and (before.id is not null or not coalesce((choices -> 'take_off')::boolean, false)) then
      return moderation.refuse('own');
    end if;
    insert into moderation.requests (sighting_id, what, reason, asked_by)
    values (target.id, 'hide', reason, p_me)
    on conflict do nothing;
    if before.id is null and (choices -> 'take_off')::boolean then
      perform moderation.take_off(target.id, p_me, reason);
    end if;
    perform moderation.did(p_me, 'ask_hide', reason);
    return jsonb_build_object('ok', true, 'done', 'asked');

  elsif p_action = 'restore' then
    target := moderation.lock_report(moderation.from_handle(p_secret, 'report', p_handle));
    if moderation.left_of(p_me, 'restore') = 0 then
      return moderation.refuse('limit');
    end if;
    select * into before from moderation.hidden h where h.sighting_id = target.id and h.block_id is null and h.level > 0;
    if not found then
      return moderation.refuse('gone');
    end if;
    select * into request from moderation.requests q where q.sighting_id = target.id and q.what = 'restore';
    agreed := request.asked_by <> p_me;
    if cardinality(before.moderators) = 1 or agreed then
      perform moderation.restore_report(target.id);
      perform moderation.did(p_me, case when agreed then 'restore agreed' else 'restore' end, before.reason);
      return jsonb_build_object('ok', true, 'done', 'restored');
    end if;
    if request.id is not null then
      return moderation.refuse('own');
    end if;
    insert into moderation.requests (sighting_id, what, reason, asked_by) values (target.id, 'restore', before.reason, p_me);
    perform moderation.did(p_me, 'restore asked', before.reason);
    return jsonb_build_object('ok', true, 'done', 'asked');

  elsif p_action in ('block', 'delete') then
    sighting := moderation.from_handle(p_secret, 'case', p_handle);
    account := moderation.lock_account(sighting);
    if moderation.left_of(p_me, p_action) = 0 then
      return moderation.refuse('limit');
    end if;
    if not exists (select 1 from public.sightings s where s.id = sighting and s.expires_at > now()) then
      return moderation.refuse('gone');
    end if;
    if account is null then
      return moderation.refuse('author_gone');
    end if;
    if moderation.code('account', account::text) is null then
      return moderation.refuse('unavailable');
    end if;
    select moderation.is_established(p) into established from public.profiles p where p.id = account;
    for_days := case when p_action = 'delete' then 30 else (choices ->> 'days')::numeric::integer end;

    -- What one can't do alone is a request, unless somebody else has asked for
    -- the same, from any report of this account: that makes two.
    if p_action = 'delete' or (established and for_days > 1) then
      select * into request from moderation.requests q
      where q.sighting_id in (select r.sighting_id from public.sighting_reporters r where r.reporter_id = account)
        and q.what = p_action and q.days is not distinct from case when p_action = 'block' then for_days end;
      if request.asked_by = p_me then
        return moderation.refuse('own');
      end if;
      if request.id is not null then
        perform moderation.agree_to_block(request, sighting, account, p_me);
        perform moderation.did(p_me, p_action || case when p_action = 'block' then ' ' || for_days else '' end || ' agreed', reason,
                               request.asked_by || ' and ' || p_me || ' have blocked an account.');
        return jsonb_build_object('ok', true, 'done', 'blocked', 'days', for_days, 'asked', false);
      end if;
      insert into moderation.requests (sighting_id, what, days, reason, asked_by)
      values (sighting, p_action, case when p_action = 'block' then for_days end, reason, p_me);
      agreed := false;
    end if;
    perform moderation.block(sighting, account, case when established then 1 else for_days end, array[p_me], reason, not established, false);
    perform moderation.did(p_me, p_action || ' ' || case when established then 1 else for_days end || case when p_action = 'block' and not agreed then ' asked ' || for_days else '' end,
                           reason, p_me || ' has blocked an account.');
    return jsonb_build_object('ok', true, 'done', 'blocked', 'days', case when established then 1 else for_days end, 'asked', agreed is not null);

  elsif p_action = 'lift' then
    -- As long as a report that it hid would still be on the map. After that,
    -- only the owner can: moderation.lift().
    perform moderation.lock_block(moderation.from_handle(p_secret, 'block', p_handle));
    if moderation.left_of(p_me, 'lift') = 0 then
      return moderation.refuse('limit');
    end if;
    select h.* into before from moderation.hidden h
    join public.sightings s on s.id = h.sighting_id
    where h.block_id = moderation.from_handle(p_secret, 'block', p_handle) and h.back_at is null and s.expires_at > now()
    order by s.expires_at desc, s.id limit 1;
    if not found then
      return moderation.refuse('gone');
    end if;
    select * into request from moderation.requests q where q.block_id = before.block_id;
    agreed := request.asked_by <> p_me;
    if cardinality(before.moderators) = 1 or agreed then
      perform moderation.lift_block(before.block_id);
      perform moderation.did(p_me, case when agreed then 'lift agreed' else 'lift' end, before.reason,
                             case when agreed then request.asked_by || ' and ' || p_me || ' have' else p_me || ' has' end || ' lifted a block.');
      return jsonb_build_object('ok', true, 'done', 'lifted');
    end if;
    if request.id is not null then
      return moderation.refuse('own');
    end if;
    insert into moderation.requests (sighting_id, block_id, what, reason, asked_by)
    values (before.sighting_id, before.block_id, 'lift', before.reason, p_me);
    perform moderation.did(p_me, 'lift asked', before.reason);
    return jsonb_build_object('ok', true, 'done', 'asked');

  elsif p_action in ('yes', 'no') then
    select * into request from moderation.requests q where q.id = moderation.from_handle(p_secret, 'request', p_handle);
    if request.what in ('block', 'delete') then
      account := moderation.lock_account(request.sighting_id);
    end if;
    target := moderation.lock_report(request.sighting_id);
    if moderation.left_of(p_me, p_action) = 0 then
      return moderation.refuse('limit');
    end if;
    -- Again, now that nothing can change it.
    select * into request from moderation.requests q where q.id = request.id and q.sighting_id = target.id;
    if not found or p_me = any(request.refused_by) then
      return moderation.refuse('gone');
    end if;
    if request.asked_by = p_me then
      return moderation.refuse('own');
    end if;

    if p_action = 'no' then
      update moderation.requests q set refused_by = q.refused_by || p_me where q.id = request.id;
      perform moderation.did(p_me, 'no ' || request.what, request.reason);
      return jsonb_build_object('ok', true, 'done', 'refused');
    end if;
    if request.what = 'hide' then
      perform moderation.hide_report(target.id, array[request.asked_by, p_me], request.reason);
    elsif request.what = 'restore' then
      perform moderation.restore_report(target.id);
    elsif request.what = 'lift' then
      perform moderation.lift_block(request.block_id);
    elsif account is null then
      return moderation.refuse('author_gone');
    elsif moderation.code('account', account::text) is null then
      return moderation.refuse('unavailable');
    else
      perform moderation.agree_to_block(request, request.sighting_id, account, p_me);
    end if;
    perform moderation.did(p_me, 'yes ' || request.what || coalesce(' ' || request.days, ''), request.reason,
                           case when request.what in ('block', 'delete') then request.asked_by || ' and ' || p_me || ' have blocked an account.'
                                when request.what = 'lift' then request.asked_by || ' and ' || p_me || ' have lifted a block.' end);
    return jsonb_build_object('ok', true, 'done', case request.what when 'hide' then 'hidden' when 'restore' then 'restored' when 'lift' then 'lifted' else 'blocked' end);
  end if;

  return moderation.refuse('input');
end;
$$;

-- p_challenge is a question that mod_challenge() made for the same session,
-- action, handle and choices. The passkey's answer to it counts once.
create or replace function public.mod_act(
  p_site_key text, p_session text, p_action text, p_handle text, p_choices jsonb,
  p_challenge text, p_client_data text, p_authenticator_data text, p_signature text
)
returns jsonb
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  who moderation.moderators;
  session moderation.sessions;
  made_at timestamptz;
  answer jsonb;
begin
  if not moderation.is_open(p_site_key) then
    return moderation.refuse('closed');
  end if;

  -- The moderator's row first: of two calls at the same moment, the second
  -- waits, and then finds what the first one has done.
  select m.* into who from moderation.moderators m
  where m.name = (moderation.session(p_session)).moderator
  for update;
  session := moderation.session(p_session);
  if who.name is null or session.id is null then
    return moderation.refuse('session');
  end if;

  made_at := moderation.question_time(p_challenge, p_session, p_action, p_handle, p_choices);
  if (made_at is not null
      and (who.last_touch is null or made_at > who.last_touch)
      and moderation.answer_is_right('webauthn.get', p_challenge, p_client_data, p_authenticator_data)
      and moderation.signature_is_right(who.passkey,
            moderation.to_bytes(p_authenticator_data) || sha256(moderation.to_bytes(p_client_data)), moderation.to_bytes(p_signature))) is not true then
    return moderation.refuse('passkey');
  end if;
  update moderation.moderators m set last_touch = made_at where m.name = who.name;

  -- If the clean-up holds a table or somebody else the same report, wait a
  -- moment and look again. The API ends every call after 3 seconds.
  for attempt in 1..3 loop
    begin
      perform set_config('lock_timeout', '500ms', true);
      answer := moderation.act(who.name, session.secret, p_action, p_handle, p_choices);
      exit;
    exception
      when lock_not_available or deadlock_detected then
        answer := moderation.refuse('busy');
    end;
  end loop;

  update moderation.sessions s set seen_at = now(), used_at = now() where s.id = session.id and s.token_hash is not null;
  return answer || jsonb_build_object('left', moderation.all_left(who.name));
end;
$$;

revoke execute on function public.mod_act(text, text, text, text, jsonb, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.mod_act(text, text, text, text, jsonb, text, text, text, text) to anon;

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

-- A new report is never hidden from the start, and a blocked account can't
-- post one.
create or replace function public.prepare_new_sighting()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  posts_this_hour smallint;
  posts_so_far integer;
  is_new boolean;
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
  returning p.post_limit_count, p.sightings_posted, p.created_at > now() - interval '24 hours'
  into posts_this_hour, posts_so_far, is_new;

  -- A blocked account gets the answer that others get too, so that Supabase's
  -- logs don't show who is blocked. The app then asks for the profile and says
  -- what is really the matter. Its profile is locked by now (the update above),
  -- so a post that is on its way while a moderator blocks it is refused too.
  if posts_this_hour > 5 or moderation.is_blocked(auth.uid()) then
    raise exception 'You can post up to 5 sightings an hour. Try again later.';
  end if;

  -- Two measures against trolls, off until the owner switches them on in
  -- moderation.limits.
  if is_new and posts_so_far > (select l.a_day from moderation.limits l where l.what = 'new_account' and l.switched_on) then
    raise exception 'A new account can post 2 sightings in its first 24 hours. Try again later.';
  end if;
  if exists (select 1 from moderation.limits l where l.what = 'same_text' and l.switched_on)
     and exists (
       select 1 from public.sightings s
       left join moderation.hidden h on h.sighting_id = s.id and h.block_id is null
       where s.expires_at > now()
         -- Who posted it is only written down at the end of the request, so the
         -- ones that came with the same request count by themselves.
         and (s.xmin = pg_current_xact_id()::xid
              or exists (select 1 from public.sighting_reporters r where r.sighting_id = s.id and r.reporter_id = auth.uid()))
         and moderation.comparable(coalesce(s.description, h.description)) = moderation.comparable(new.description)) then
    raise exception 'You already posted a report with the same details. Change the text, or wait until that report has left the map.';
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

-- Nobody can vote on a hidden report, and a blocked account on none. While only its text and photos are off,
-- votes go on.
create or replace function public.vote_on_sighting(
  target_sighting_id uuid,
  my_vote            public.vote_type,
  my_lat             double precision,
  my_lng             double precision
)
returns public.sightings
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.sightings;
begin
  if auth.uid() is null then
    raise exception 'Sign in to confirm or dispute a sighting.';
  end if;

  if my_lat is null or my_lng is null then
    raise exception 'Turn on location to confirm or dispute a sighting.';
  end if;

  -- In the order of the clean-up, and before anything is looked at: so a report
  -- that a moderator hides at this moment is hidden, or the vote was first.
  lock table public.profiles in row exclusive mode;
  perform 1 from public.profiles p where p.id = auth.uid() for no key update;
  select * into target from public.sightings where id = target_sighting_id for no key update;

  if not found or target.hidden = 2 or moderation.is_blocked(auth.uid()) then
    raise exception 'This sighting no longer exists.';
  end if;

  if target.expires_at <= now() then
    raise exception 'This sighting has expired.';
  end if;

  if exists (
    select 1 from public.sighting_reporters r
    where r.sighting_id = target_sighting_id and r.reporter_id = auth.uid()
  ) then
    raise exception 'You can''t confirm or dispute your own sighting.';
  end if;

  if public.distance_m(my_lat, my_lng, target.lat, target.lng) > 1000 then
    raise exception 'You need to be within 1 km of a sighting to confirm or dispute it.';
  end if;

  insert into public.sighting_votes (sighting_id, voter_id, vote)
  values (target_sighting_id, auth.uid(), my_vote)
  on conflict (sighting_id, voter_id) do update set vote = excluded.vote;

  select * into target from public.sightings where id = target_sighting_id;
  return target;
end;
$$;

-- Nor delete the account before the block ends.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to delete your account.';
  end if;

  -- A block that is being made right now comes first (moderation.lock_account).
  lock table public.sighting_photos, public.profiles in row exclusive mode;
  perform 1 from public.profiles p where p.id = auth.uid() for no key update;

  -- Nor while a moderator blocks the account: with the same answer, because
  -- the database's log keeps it. The app says the real reason.
  if (exists (select 1 from auth.users u
              where u.id = auth.uid() and nullif(u.email, '') is not null)
      and not public.signed_in_with_password_recently())
     or moderation.is_blocked(auth.uid()) then
    raise exception 'Enter your password again to delete your account.';
  end if;

  -- The photos of its active reports go too; the reports stay.
  delete from public.sighting_photos p
  using public.sighting_reporters r
  where r.sighting_id = p.sighting_id
    and r.reporter_id = auth.uid();

  delete from auth.users where id = auth.uid();
end;
$$;

-- Nor add a photo. A block locks the account's reports too, so one that is on its
-- way at that moment is refused as well.
create or replace function public.reserve_sighting_photo(
  target_sighting_id uuid,
  photo_width        integer,
  photo_height       integer
)
returns uuid
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  saved     boolean;
  saved_at  timestamptz;
  next_spot integer;
  new_id    uuid;
begin
  select nullif(u.email, '') is not null, greatest(u.created_at, u.email_confirmed_at)
  into saved, saved_at
  from auth.users u
  where u.id = auth.uid();

  if not coalesce(saved, false) then
    raise exception 'Save your account to add photos.';
  end if;

  if saved_at is null or saved_at > now() - interval '1 hour' then
    raise exception 'You can add photos an hour after saving your account.';
  end if;

  -- In the order of the clean-up.
  lock table public.sighting_photos, public.profiles in row exclusive mode;

  -- Locks the sighting, so two photos sent at once get different places.
  perform 1
  from public.sightings s
  join public.sighting_reporters r on r.sighting_id = s.id
  where s.id = target_sighting_id
    and r.reporter_id = auth.uid()
    and s.expires_at > now()
    and s.hidden = 0
    and s.created_at > now() - interval '10 minutes'
  for update of s;

  if not found or moderation.is_blocked(auth.uid()) then
    raise exception 'You can only add photos to a report you just posted.';
  end if;

  select count(*) + 1 into next_spot
  from public.sighting_photos p
  where p.sighting_id = target_sighting_id;

  if next_spot > 3 then
    raise exception 'A report can have up to 3 photos.';
  end if;

  insert into public.sighting_photos (sighting_id, position, width, height)
  values (target_sighting_id, next_spot, photo_width, photo_height)
  returning id into new_id;

  return new_id;
end;
$$;

-- While its photos are off, the count stays 0, also when one of them arrives.
create or replace function public.refresh_photo_count()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  target_id uuid;
  photos integer;
begin
  for target_id in
    select distinct x
    from unnest(array[old.sighting_id, new.sighting_id]) as x
    where x is not null
  loop
    select count(*) into photos
    from public.sighting_photos p
    where p.sighting_id = target_id and p.ready;

    update public.sightings s
    set photo_count = photos
    where s.id = target_id
      and s.expires_at > now()
      and s.hidden <> 1
      and s.photo_count <> photos;
  end loop;
  return null;
end;
$$;

-- Nor have it translated.
create or replace function public.start_translation(p_sighting_id uuid, p_language text, p_limit integer)
returns table (state text, original text, translated text, ticket timestamptz)
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  v_original text;
begin
  -- for share: a change of the description waits until this is done, and
  -- then finds the new row and deletes it.
  select s.description into v_original
  from public.sightings s
  where s.id = p_sighting_id
    and s.expires_at > now()
    and s.hidden = 0
    and s.description ~ '[^[:space:]]'
  for share;
  if not found then
    return query select 'gone', null::text, null::text, null::timestamptz;
    return;
  end if;

  insert into public.sighting_translations as t (sighting_id, language)
  values (p_sighting_id, p_language)
  on conflict (sighting_id, language) do update
  set asked_at = now()
  where t.asked_at <= now() - interval '15 seconds';
  if not found then
    return query
      select case when t.asked_at is null then 'saved' else 'wait' end, null::text, t.translated, null::timestamptz
      from public.sighting_translations t
      where t.sighting_id = p_sighting_id and t.language = p_language;
    -- The other request failed at this very moment.
    if not found then
      return query select 'wait', null::text, null::text, null::timestamptz;
    end if;
    return;
  end if;

  insert into public.translation_usage as u (utc_day, characters_used)
  select (now() at time zone 'UTC')::date, char_length(v_original)
  where char_length(v_original) <= p_limit
  on conflict (utc_day) do update
  set characters_used = u.characters_used + excluded.characters_used
  where u.characters_used + excluded.characters_used <= p_limit;
  if not found then
    delete from public.sighting_translations t
    where t.sighting_id = p_sighting_id and t.language = p_language;
    return query select 'limit', null::text, null::text, null::timestamptz;
    return;
  end if;

  return query select 'ask', v_original, null::text, now();
end;
$$;

-- ---------------------------------------------------------------------
-- Two jobs
-- ---------------------------------------------------------------------

-- Hides or brings back one report whose moment has come. A report that two
-- people have confirmed in the meantime stays on the map. The others of the
-- same block that are late, because the job didn't run for a while, get a new
-- moment, 20 seconds away or more.
create or replace function moderation.hide_or_bring_back(p_hidden uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  one moderation.hidden;
  target public.sightings;
begin
  perform set_config('lock_timeout', '900ms', true);
  target := moderation.lock_report((select h.sighting_id from moderation.hidden h where h.id = p_hidden));
  select * into one from moderation.hidden h
  where h.id = p_hidden and h.sighting_id = target.id and least(h.goes_at, h.back_at) <= clock_timestamp()
  for update;
  if not found then
    return;
  end if;
  if one.back_at is not null or target.confirm_count >= 2 then
    delete from moderation.hidden h where h.id = one.id;
  else
    update moderation.hidden h set goes_at = null where h.id = one.id;
  end if;
  perform moderation.refresh_report(target.id);

  update moderation.hidden h
  set goes_at = case when h.goes_at is not null then clock_timestamp() + make_interval(secs => 20 + random() * 10) end,
      back_at = case when h.back_at is not null then clock_timestamp() + make_interval(secs => 20 + random() * 10) end
  where h.block_id = one.block_id and h.id <> one.id
    and least(h.goes_at, h.back_at) < clock_timestamp() + interval '20 seconds';
exception
  -- Something else has the report at this moment: again in a second.
  when lock_not_available or deadlock_detected then
    return;
end;
$$;

-- Every minute: what is due in this minute, each report in its own second. It
-- waits in between without holding anything.
create or replace procedure moderation.hide_what_is_due()
language plpgsql
as $$
declare
  ends constant timestamptz := clock_timestamp() + interval '57 seconds';
  one uuid;
  due timestamptz;
begin
  loop
    select h.id, least(h.goes_at, h.back_at) into one, due
    from moderation.hidden h
    join public.sightings s on s.id = h.sighting_id
    where least(h.goes_at, h.back_at) < ends and s.expires_at > clock_timestamp()
    order by 2, 1 limit 1;
    exit when one is null or clock_timestamp() > ends;
    if due <= clock_timestamp() then
      perform moderation.hide_or_bring_back(one);
      commit;
      perform pg_sleep(1);
    else
      commit;
      perform pg_sleep(least(5, greatest(0.05, extract(epoch from due - clock_timestamp()))));
    end if;
    commit;
  end loop;
end;
$$;

-- An account that two moderators want deleted goes once every browser in which
-- it is still signed in has the marker (of those whose codes the block holds)
-- and none of its reports is live any more, hidden ones included: a live report
-- without an account would show the moment. When its block ends, it goes in any
-- case. As with delete_my_account(), its photos go first, and reports that are
-- still live then stay.
create or replace function moderation.delete_accounts()
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  waiting moderation.blocks;
  secret bytea := moderation.vault_key('icepik_moderation_key');
  account uuid;
begin
  if secret is null then
    return;
  end if;
  -- Whoever was deleted while the Vault didn't answer: only the date stays.
  if exists (select 1 from moderation.blocks b where b.code is not null) then
    with codes as materialized (select extensions.hmac(convert_to('account ' || u.id, 'UTF8'), secret, 'sha256') as code from auth.users u)
    update moderation.blocks b set code = null, moderators = null, browsers = null, waits = false
    where b.code is not null and b.code not in (select c.code from codes c);
  end if;
  for waiting in select * from moderation.blocks b where b.waits and b.code is not null order by b.id loop
    select u.id into account from auth.users u
    where extensions.hmac(convert_to('account ' || u.id, 'UTF8'), secret, 'sha256') = waiting.code;
    if account is null or (waiting.until > moderation.today() and (
         exists (select 1 from auth.sessions s where s.user_id = account and moderation.code('browser', s.id::text) = any(waiting.browsers))
         or exists (select 1 from public.sighting_reporters r
                    join public.sightings s on s.id = r.sighting_id
                    where r.reporter_id = account and s.expires_at > now()))) then
      continue;
    end if;
    delete from public.sighting_photos p
    using public.sighting_reporters r
    where r.sighting_id = p.sighting_id and r.reporter_id = account;
    delete from auth.users u where u.id = account;
  end loop;
end;
$$;

-- What has ended goes.
create or replace function moderation.end_what_is_over()
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  one record;
begin
  -- A report that is still live when its block ends isn't hidden by it any more.
  for one in
    select h.id, h.sighting_id from moderation.hidden h
    join moderation.blocks b on b.id = h.block_id
    where b.until <= moderation.today() and not b.waits
    order by h.sighting_id
  loop
    perform moderation.lock_report(one.sighting_id);
    delete from moderation.hidden h where h.id = one.id;
    perform moderation.refresh_report(one.sighting_id);
  end loop;
  -- A block whose account should be gone by now, but isn't, stays for the next
  -- time.
  delete from moderation.blocks b where b.until <= moderation.today() and not b.waits;
  delete from moderation.sessions s where s.started_at <= now() - interval '4 hours';
  update moderation.sessions s set token_hash = null, secret = null, seen_at = null, used_at = null
  where s.token_hash is not null and (s.seen_at <= now() - interval '2 minutes' or s.used_at <= now() - interval '10 minutes');
  -- A setup code, or a passkey that nobody has logged in with, after 48 hours.
  update moderation.moderators m
  set setup_hash = null, setup_until = null, passkey = case when m.passkey_confirmed then m.passkey end
  where m.setup_until <= now();
  update moderation.settings s
  set wrong_logins = array(select w from unnest(s.wrong_logins) w where w > now() - interval '10 minutes' order by w)
  where s.wrong_logins[1] <= now() - interval '10 minutes';
  perform moderation.look_for_answers();
  -- pg_net has forgotten the answer by then.
  update moderation.log l set arrived = false, message = null where l.message is not null and l.hour < now() - interval '1 day';
  delete from moderation.log l where l.hour < now() - interval '90 days';
  delete from moderation.translations t where t.hour < date_trunc('hour', now()) - interval '24 hours';
  delete from moderation.translated_characters c where c.utc_day < moderation.today();
end;
$$;

-- Writes every row of these tables anew at the same moment, so that nothing
-- shows which ones were written together, or together with a report.
create or replace function moderation.write_anew()
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  -- "settings" first, as every call does.
  lock table moderation.settings, moderation.sessions, moderation.moderators, moderation.limits, moderation.blocks,
    moderation.hidden, moderation.requests, moderation.picks, moderation.log, moderation.translations,
    moderation.translated_characters in access exclusive mode;
  update moderation.settings set one = one;
  update moderation.sessions set id = id;
  update moderation.moderators set name = name;
  update moderation.limits set what = what;
  update moderation.blocks set id = id;
  update moderation.hidden set id = id;
  update moderation.requests set id = id;
  update moderation.picks set sighting_id = sighting_id;
  update moderation.log set id = id;
  update moderation.translations set hour = hour;
  update moderation.translated_characters set utc_day = utc_day;
end;
$$;

-- Every 20 minutes, two minutes after today's rewriting jobs: ends what is
-- over, then does with these tables what those jobs do with the others, so that
-- deleted rows are gone from the files too. Each step by itself: if one can't
-- run, the others still do.
create or replace procedure moderation.tidy()
language plpgsql
as $$
declare
  step text;
begin
  foreach step in array array[
    'select moderation.delete_accounts()',
    'select moderation.end_what_is_over()',
    'select moderation.write_anew()',
    'cluster moderation.settings using settings_pkey',
    'cluster moderation.sessions using sessions_pkey',
    'cluster moderation.moderators using moderators_pkey',
    'cluster moderation.limits using limits_pkey',
    'cluster moderation.blocks using blocks_pkey',
    'cluster moderation.hidden using hidden_pkey',
    'cluster moderation.requests using requests_pkey',
    'cluster moderation.picks using picks_pkey',
    'cluster moderation.log using log_pkey',
    'cluster moderation.translations using translations_pkey',
    'cluster moderation.translated_characters using translated_characters_pkey',
    'cluster public.map_removals using map_removals_pkey',
    -- pg_cron notes every run of the other job to the second, and so when a
    -- report was hidden; the log keeps only the hour. Finished runs go at once,
    -- and one that never got an end after a day.
    'delete from cron.job_run_details d where d.command = ''call moderation.hide_what_is_due()'' and (d.end_time is not null or d.start_time < now() - interval ''1 day'')'
  ] loop
    -- Never in the way for long: posts and logins wait for it. If something else
    -- is busy with a table, it looks again in a moment.
    for attempt in 1..10 loop
      begin
        perform set_config('lock_timeout', '500ms', true);
        execute step;
        exit;
      exception
        when lock_not_available or deadlock_detected then
          null;
        when others then
          raise warning 'ICEPik moderation: a step of the tidying failed.';
          exit;
      end;
      commit;
      perform pg_sleep(0.5);
    end loop;
    commit;
  end loop;
end;
$$;

do $$
begin
  perform cron.schedule('moderation-due', '* * * * *', 'call moderation.hide_what_is_due()');
  perform cron.schedule('moderation-tidy', '3,23,43 * * * *', 'call moderation.tidy()');
end $$;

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
