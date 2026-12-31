-- =====================================================================
-- ICEPik: MVP database schema for Supabase
--
-- How to run: Supabase Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Run it once on a fresh project. A project that already runs an earlier
-- version keeps its data with the files in database/migrations instead
-- (20261116_recovery_keys.sql, then 20261125_push_subscriptions.sql, then
-- 20261217_sighting_photos.sql, then 20261221_description_translation.sql, then
-- 20261229_database_fixes.sql, then 20261230_database_upkeep.sql, then
-- 20261231_old_sightings.sql, then 20270102_moderation.sql). Never use the
-- "Starting over" lines at the bottom on real data.
--
-- Dashboard settings this schema expects (Authentication section):
--   1. Sign In / Providers -> "Allow anonymous sign-ins": ON
--      Once a visitor accepts the terms and privacy policy, the app calls
--      supabase.auth.signInAnonymously(), so people can post and verify right
--      away without giving any personal info.
--   2. Sign In / Providers -> Email -> "Confirm email": OFF
--      Lets an anonymous user save their account with a username + password
--      (no real email inbox needed). See "Saving an account" below.
--   3. Attack Protection -> CAPTCHA: ON (required), provider Turnstile
--      It guards account creation, password sign-in and Supabase's own
--      password-reset endpoint. Without it, one person can create many
--      throwaway accounts to fake confirmations or get around the posting
--      limit, and anyone can check whether a username has an account
--      (that endpoint answers differently for a username that exists).
--      Saving an account ("That username is taken") has no CAPTCHA; only
--      Supabase's per-IP rate limits (Authentication -> Rate Limits) slow
--      checks made that way. Put the Turnstile site key in the app's build
--      before turning CAPTCHA on, or every sign-in fails.
--   4. Audit Logs -> "Write audit logs to the database": OFF
--      Otherwise every sign-in's IP address is copied into auth.audit_log_entries.
--      Supabase Auth still keeps each session's latest IP address and browser
--      in auth.sessions; that can't be turned off (see the handoff doc's gaps).
--   5. Hooks -> Send Email -> Postgres -> public.block_auth_emails (defined below)
--      Supabase then never creates an emailed reset or sign-in code for an
--      account, so there is no hidden code to guess for a known username.
--   6. Sign In / Providers -> Email -> "Minimum password length": 15
--      NIST's rule for accounts where the password is the only factor.
--   7. Sign In / Providers -> Email -> "Require current password when
--      changing password": ON. Someone holding an unlocked phone then can't
--      change the password without knowing it.
--   Keep "Secure password change" OFF: it emails a code to the account's
--   address, which for ICEPik can never arrive, and saving accounts would break.
--
-- Saving an account (optional for users):
--   Supabase signs people in by email, so the app turns a username into a
--   login ID ending in the reserved domain ".invalid", which can never receive
--   mail. That way nobody can be emailed a password reset for someone else.
--   Usernames are 3 to 20 lowercase letters, numbers or underscores, and a
--   saved username can't be changed (the check_login_id trigger enforces both).
--     loginId: `${username.trim().toLowerCase()}@icepik.invalid`
--     save:    supabase.auth.updateUser({ email: loginId, password })
--     then:    supabase.auth.signInWithPassword({ email: loginId, password, options: { captchaToken } })
--              and supabase.rpc('create_recovery_key')
--     log in on another device: the same signInWithPassword call
--   The user keeps the same id, so their posts and votes carry over.
--   Passwords are stored (hashed) by Supabase Auth, never in these tables.
--   A forgotten password is reset with the recovery key shown when the
--   account was saved (see "Forgot password" below). Without the key, a
--   forgotten password means a new account.
--
-- Tables
--   profiles            one row per app user, no personal info
--   sightings           public ICE sighting pins shown on the map, while they are on it
--   sighting_results    how many sightings ended with which result, per month
--   sighting_votes      confirm / dispute votes that drive the verification factor
--   sighting_reporters  private link between a sighting and the user who posted it
--   recovery_keys       a hash of each saved account's recovery key
--   push_subscriptions  push endpoints for alerts, by coarse square only
--   push_vapid_tokens   the alert sender's signed token for each push service
--   sighting_translations  a description in another language, while it is on the map
--   translation_usage   characters sent to Google per UTC day, one total
--   sighting_photos     up to 3 photos per sighting, no user id (files in Storage)
--   map_removals        always empty: tells open maps that a pin was hidden
--   moderation.*        what the moderation site keeps, in a private schema
--
-- Privacy model (PRD Part 5):
--   * Nothing anyone else can read links a person to a place. Active
--     sightings are public (expired ones can't be read through the app's
--     API); who posted or voted on one is visible only to that same user.
--   * Those private links are deleted within an hour after a sighting
--     expires, so even someone with full database access (a breach, a legal
--     demand) can't rebuild who reported what in the past. The sighting itself
--     goes with them: its exact time could point to the account that was made
--     just before it.
--   * Pin locations are rounded to about 100 m. Voter locations are used for
--     the 1 km check and never stored. Saved places (home, work) never leave
--     the device: the app checks them against the pins it has loaded. For
--     push alerts the server gets only the ~2.2 km squares around them,
--     with no user id (push_subscriptions).
--   * Supabase's request logs record each request's IP address, full URL and
--     the user id from its session token, but not its body. So nothing that
--     identifies a pin goes in a URL: deleting a post and changing settings
--     go through rpc() calls, which send their arguments in the body.
-- =====================================================================


-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------

create type public.sighting_category as enum ('patrol', 'vehicle', 'checkpoint', 'raid', 'other');

create type public.vote_type as enum ('confirm', 'dispute');


-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

-- One profile per Supabase auth user (anonymous or saved).
-- Deliberately holds no name, email, phone or location. The two totals
-- survive the clean-up so you can still measure repeat contributors.
create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  sightings_posted   integer not null default 0,
  votes_cast         integer not null default 0,
  -- Posting limit: the clock hour of the user's latest post and how many
  -- posts they made in it. Cleared by the clean-up.
  post_limit_hour    timestamptz,
  post_limit_count   smallint not null default 0,
  created_at         timestamptz not null default now()
);

-- A reported ICE sighting. Everything here is safe to show publicly.
-- category + agent_count + vehicle_count are the at-a-glance summary;
-- description is optional extra detail.
-- Sightings expire after 4 hours. Each person's first vote on a sighting, if
-- it's a confirmation, keeps it on the map for at least 2 more hours.
create table public.sightings (
  id                  uuid primary key default gen_random_uuid(),
  lat                 double precision not null check (lat between -90 and 90),   -- rounded to ~100 m on save
  lng                 double precision not null check (lng between -180 and 180),
  location_label      text check (char_length(location_label) <= 120),  -- e.g. 'Broad St & Girard Ave', no house number
  category            public.sighting_category not null default 'other',
  agent_count         smallint check (agent_count between 0 and 99),     -- null = not sure
  vehicle_count       smallint check (vehicle_count between 0 and 99),   -- null = not sure
  description         text check (char_length(description) <= 280),
  created_at          timestamptz not null default now(),
  expires_at          timestamptz not null default now() + interval '4 hours',

  -- Kept up to date by a trigger on sighting_votes; clients can't write these.
  -- They freeze when the sighting expires.
  confirm_count       integer not null default 0,
  dispute_count       integer not null default 0,

  -- How many photos it has (see "Photos on reports"). Kept up to date by a
  -- trigger on sighting_photos; clients can't write it.
  photo_count         smallint not null default 0 check (photo_count between 0 and 3),

  -- Verification factor: 0.00 to 1.00, starts at 0.50 with no votes.
  verification_score  numeric(3, 2) generated always as (
                        round((confirm_count + 1)::numeric / (confirm_count + dispute_count + 2), 2)
                      ) stored,
  verification_status text generated always as (
                        case
                          when confirm_count >= 2 and confirm_count >= 2 * dispute_count then 'verified'
                          when dispute_count >= 2 and dispute_count > confirm_count then 'disputed'
                          else 'unverified'
                        end
                      ) stored,

  -- 0: as posted. 1: a moderator took off its text and photos. 2: off the map.
  -- Only the moderation functions change it.
  hidden              smallint not null default 0 check (hidden between 0 and 2)
);

create index sightings_expires_at_idx on public.sightings (expires_at);

-- How the sightings of each month ended: this is what the accuracy metric
-- reads. Nothing in it says where or when a single one was. Only the SQL
-- editor can read it.
create table public.sighting_results (
  month     date primary key,
  verified  integer not null default 0,
  disputed  integer not null default 0,
  undecided integer not null default 0
);

-- Who posted each sighting. Kept out of the sightings table so the public
-- map feed and Realtime stream never carry a user id. Only the reporter can
-- read their own rows; rows are written by a trigger, never by the app.
create table public.sighting_reporters (
  sighting_id uuid primary key references public.sightings (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade
);

create index sighting_reporters_reporter_idx on public.sighting_reporters (reporter_id);

-- One vote per user per sighting. Written only through vote_on_sighting(),
-- which checks the voter is nearby. It doesn't say when: that would be the
-- moment that person was there.
create table public.sighting_votes (
  sighting_id uuid not null references public.sightings (id) on delete cascade,
  voter_id    uuid not null references public.profiles (id) on delete cascade,
  vote        public.vote_type not null,
  primary key (sighting_id, voter_id)
);

create index sighting_votes_voter_idx on public.sighting_votes (voter_id);

-- Postgres keeps samples of a table's columns, to plan queries with, and they
-- outlive the rows. The map reads all sightings, and the other two tables are
-- read by their keys, so they need none.
alter table public.sightings
  alter column id                  set statistics 0,
  alter column lat                 set statistics 0,
  alter column lng                 set statistics 0,
  alter column location_label      set statistics 0,
  alter column category            set statistics 0,
  alter column agent_count         set statistics 0,
  alter column vehicle_count       set statistics 0,
  alter column description         set statistics 0,
  alter column created_at          set statistics 0,
  alter column expires_at          set statistics 0,
  alter column confirm_count       set statistics 0,
  alter column dispute_count       set statistics 0,
  alter column photo_count         set statistics 0,
  alter column verification_score  set statistics 0,
  alter column verification_status set statistics 0,
  alter column hidden              set statistics 0;
alter table public.sighting_reporters
  alter column sighting_id set statistics 0,
  alter column reporter_id set statistics 0;
alter table public.sighting_votes
  alter column sighting_id set statistics 0,
  alter column voter_id    set statistics 0,
  alter column vote        set statistics 0;


-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

-- Distance in meters between two points (haversine formula).
create function public.distance_m(
  lat1 double precision, lng1 double precision,
  lat2 double precision, lng2 double precision
)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select 2 * 6371000 * asin(least(1.0, sqrt(
           power(sin(radians(lat2 - lat1) / 2), 2)
           + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
         )));
$$;


-- True when this session signed in with its password in the last 10 minutes
-- and still exists. Supabase writes how and when a session signed in into the
-- access token's amr claim, e.g. [{"method": "password", "timestamp": 1794614400}];
-- a refreshed token keeps the original sign-in time. The session check matters
-- because the database accepts an access token until it expires (1 hour by
-- default), even after a password reset or sign-out has ended its session.
-- Functions that someone holding an unlocked phone shouldn't run without the
-- password check this. Only security definer functions call it, so it reads
-- auth.sessions as their owner.
create function public.signed_in_with_password_recently()
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then
      exists (
        select 1 from jsonb_array_elements(auth.jwt() -> 'amr') m
        where m ->> 'method' = 'password'
          and (m ->> 'timestamp')::numeric > extract(epoch from now()) - 600)
      and exists (
        select 1 from auth.sessions s
        where s.user_id = auth.uid()
          and s.id::text = auth.jwt() ->> 'session_id')
    else false
  end;
$$;

revoke execute on function public.signed_in_with_password_recently() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------

-- Create a profile whenever someone signs up (including anonymous sign-ins).
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Give any users that already exist a profile too.
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

-- Saved accounts: the login ID must be username@icepik.invalid, with a
-- username of 3 to 20 lowercase letters, numbers or underscores (the rule the
-- password reset uses), and it can't change once saved. This keeps real email
-- addresses and phone numbers out of auth.users, and stops someone holding an
-- unlocked phone from renaming the account so its owner can't log in or reset
-- the password. Supabase reports a refusal here only as "Database error ..."
-- (code unexpected_failure), so the app checks the username before saving.
-- Supabase Auth's own soft delete overwrites the email and phone with hashes,
-- so that one update is let through.
-- If this trigger ever blocks Supabase Auth, run
--   drop function public.check_login_id() cascade;
-- (drop trigger is refused: Supabase's Auth role owns auth.users), then fix it
-- and run 20261116_recovery_keys.sql again to put it back. After it, run every
-- later migration again too, in the order of their dates, because they
-- replace the same functions.
create function public.check_login_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (to_jsonb(new) ->> 'deleted_at') is not null
     and (to_jsonb(old) ->> 'deleted_at') is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and nullif(old.email, '') is not null
     and new.email is distinct from old.email then
    raise exception 'A saved username can''t be changed.';
  end if;

  if (tg_op = 'INSERT' or new.email is distinct from old.email)
     and nullif(new.email, '') is not null
     and new.email !~ '^[a-z0-9_]{3,20}@icepik\.invalid$' then
    raise exception 'Usernames are 3 to 20 lowercase letters, numbers or underscores.';
  end if;

  if (tg_op = 'INSERT' or new.phone is distinct from old.phone)
     and nullif(new.phone, '') is not null then
    raise exception 'ICEPik accounts have no phone number.';
  end if;

  return new;
end;
$$;

create trigger before_auth_user_saved
  before insert or update of email, phone on auth.users
  for each row execute function public.check_login_id();

-- Before a new sighting is saved: round the location to about 100 m, then
-- rate-limit the reporter and set the server-controlled fields so the app
-- can't backdate, extend or pre-verify a sighting. Inserts from the SQL
-- editor (no signed-in user) skip the second part, so you can seed test pins.
create function public.prepare_new_sighting()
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

create trigger before_sighting_insert
  before insert on public.sightings
  for each row execute function public.prepare_new_sighting();

-- After a sighting is saved, privately record who posted it.
create function public.record_sighting_reporter()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is not null then
    insert into public.sighting_reporters (sighting_id, reporter_id)
    values (new.id, auth.uid());
  end if;
  return null;
end;
$$;

create trigger after_sighting_insert
  after insert on public.sightings
  for each row execute function public.record_sighting_reporter();

-- Add a new vote to the confirm/dispute totals, or move a switched one from
-- one total to the other. Never count the votes again: the vote of a deleted
-- account stays in the total, and a total that dropped at the next vote would
-- show where that person had voted (AUDIT.md, 9.6).
-- Counts only change while the sighting is active, so its final result stays.
-- Each person's first vote on a sighting, if it's a confirmation, also keeps
-- the sighting on the map for at least 2 more hours. Switching a vote later
-- (dispute to confirm or back) doesn't.
create function public.refresh_sighting_votes()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  confirms integer;
  disputes integer;
  stays_until timestamptz;
begin
  if tg_op = 'DELETE' then
    return null;
  end if;

  confirms := (new.vote = 'confirm')::integer;
  disputes := (new.vote = 'dispute')::integer;
  if tg_op = 'UPDATE' then
    confirms := confirms - (old.vote = 'confirm')::integer;
    disputes := disputes - (old.vote = 'dispute')::integer;
  end if;

  stays_until := case when tg_op = 'INSERT' and new.vote = 'confirm'
                      then now() + interval '2 hours' else '-infinity' end;

  -- One update for all of it, and none when nothing changes: every update
  -- goes to every open map. When two people vote at the same moment, the
  -- second update waits for the first and adds to its result.
  update public.sightings s
  set confirm_count = s.confirm_count + confirms,
      dispute_count = s.dispute_count + disputes,
      expires_at    = greatest(s.expires_at, stays_until)
  where s.id = new.sighting_id
    and s.expires_at > now()
    and (confirms <> 0 or disputes <> 0 or s.expires_at < stays_until);

  if tg_op = 'INSERT' then
    update public.profiles
    set votes_cast = votes_cast + 1
    where id = new.voter_id;
  end if;

  return null;
end;
$$;

create trigger after_vote_change
  after insert or update or delete on public.sighting_votes
  for each row execute function public.refresh_sighting_votes();


-- ---------------------------------------------------------------------
-- Functions the app calls with supabase.rpc(...)
-- ---------------------------------------------------------------------

-- Confirm or dispute a sighting. Calling it again changes your vote.
-- The voter must be within 1 km of the pin (PRD: verified by "users near
-- the area"). Their location is checked and never stored.
-- Returns the updated sighting so the app can redraw the pin.
-- Called only by the voteOnSighting server action, never from the browser.
--   supabase.rpc('vote_on_sighting', { target_sighting_id, my_vote: 'confirm', my_lat, my_lng })
create function public.vote_on_sighting(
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

revoke execute on function public.vote_on_sighting(uuid, public.vote_type, double precision, double precision) from public, anon;
grant execute on function public.vote_on_sighting(uuid, public.vote_type, double precision, double precision) to authenticated;

-- Permanently delete the signed-in user's account (Settings page).
-- Removes their profile and every private link to sightings they posted or
-- voted on; the sightings themselves stay on the map.
-- Users must be able to delete their account themselves from Settings.
-- A saved account must have signed in with its password in the last 10
-- minutes, so someone holding an unlocked phone can't delete it. An anonymous
-- account has no password and can delete itself without one. A blocked account
-- waits until its block ends.
--   saved accounts first: await supabase.auth.signInWithPassword({ email: loginId, password, options: { captchaToken } })
--   await supabase.rpc('delete_my_account'); await supabase.auth.signOut({ scope: 'local' })
create function public.delete_my_account()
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

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Delete an active sighting you posted. The pin's id travels in the request
-- body, not in a URL that Supabase logs. Called by the deleteSighting server
-- action.
--   supabase.rpc('delete_my_sighting', { target_sighting_id })
create function public.delete_my_sighting(target_sighting_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to delete a sighting.';
  end if;

  delete from public.sightings s
  using public.sighting_reporters r
  where s.id = target_sighting_id
    and r.sighting_id = s.id
    and r.reporter_id = auth.uid()
    and s.expires_at > now();

  if not found then
    raise exception 'You can only delete active sightings you posted.';
  end if;
end;
$$;

revoke execute on function public.delete_my_sighting(uuid) from public, anon;
grant execute on function public.delete_my_sighting(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- Supabase Auth email hook: ICEPik never sends email
-- ---------------------------------------------------------------------

-- Login IDs end in .invalid, so no email can ever arrive. Supabase's own
-- "forgot password" and magic-link endpoints would still store a 6-digit code
-- for a known username if an email provider accepted the message, leaving a
-- code that nobody receives but someone could guess. Refusing every email
-- that carries a code stops Supabase from storing one. Notification-only
-- emails are dropped quietly so they can't block a password change.
-- Turn it on: Authentication -> Hooks -> Send Email -> Postgres -> block_auth_emails.
create function public.block_auth_emails(event jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when event -> 'email_data' ->> 'email_action_type' like '%\_notification' then '{}'::jsonb
    else jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'ICEPik does not send email.'))
  end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.block_auth_emails(jsonb) to supabase_auth_admin;
revoke execute on function public.block_auth_emails(jsonb) from authenticated, anon, public;


-- ---------------------------------------------------------------------
-- Forgot password: recovery keys (no email, no phone)
-- ---------------------------------------------------------------------

-- When someone saves their account, the app shows them a one-time recovery
-- key; only a SHA-256 hash of it is stored. To reset a forgotten password
-- they enter their username, the key and a new password. The server action
-- resetPasswordWithRecoveryKey checks the pair, sets the new password with
-- the secret key and replaces the used key with a new one shown on the spot.
-- The reset ends every session on the account. A device that is already
-- signed in can still read and post until its access token expires (1 hour
-- by default), but it can no longer make a recovery key or delete the account:
-- those check that the token's session still exists.

create extension if not exists pgcrypto with schema extensions;

-- One recovery key per saved account. Nobody reads or writes this table
-- through the API; only the functions below touch it. Row level security
-- with no policies blocks every row, and the browser roles also lose their
-- table grants, so a policy added by mistake later still exposes nothing.
create table public.recovery_keys (
  user_id  uuid primary key references public.profiles (id) on delete cascade,
  key_hash bytea not null
);

alter table public.recovery_keys enable row level security;
revoke all on public.recovery_keys from anon, authenticated;

-- Server only (secret key): give an account a new recovery key and return it
-- once. Any older key stops working. 128 random bits, shown as 8 groups of 4
-- hex characters; at 128 bits a plain SHA-256 hash is enough to store it.
create function public.replace_recovery_key(p_user_id uuid)
returns text
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  raw_key text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  insert into public.recovery_keys (user_id, key_hash)
  values (p_user_id, extensions.digest(raw_key, 'sha256'))
  on conflict (user_id) do update set key_hash = excluded.key_hash;

  return rtrim(regexp_replace(raw_key, '(.{4})', '\1-', 'g'), '-');
end;
$$;

-- The signed-in user's first key (right after saving the account), or a new
-- one from Settings when they think someone saw theirs. Works only within
-- 10 minutes of signing in with the password, so someone holding an unlocked
-- phone can't make a key (and then reset the password) without knowing it.
-- The app signs in with the password first, then calls it:
--   await supabase.auth.signInWithPassword({ email: loginId, password, options: { captchaToken } })
--   const { data: key } = await supabase.rpc('create_recovery_key')
create function public.create_recovery_key()
returns text
language plpgsql
volatile
security definer set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, true) then
    raise exception 'Save your account with a username and password first.';
  end if;

  if not public.signed_in_with_password_recently() then
    raise exception 'Enter your password again to make a recovery key.';
  end if;

  return public.replace_recovery_key(auth.uid());
end;
$$;

-- Whether the signed-in user has a recovery key. Ask a saved account with
-- none to make one (for example when saving was interrupted).
--   const { data: hasKey } = await supabase.rpc('has_recovery_key')
create function public.has_recovery_key()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.recovery_keys where user_id = auth.uid());
$$;

-- Server only (secret key): the account id when the username and recovery key
-- match, otherwise null. Unknown usernames and wrong keys look the same.
-- Dashes, spaces and letter case in the typed key don't matter.
create function public.check_recovery_key(p_username text, p_key text)
returns uuid
language sql
stable
security definer set search_path = ''
as $$
  select k.user_id
  from public.recovery_keys k
  join auth.users u on u.id = k.user_id
  where u.email = lower(btrim(p_username)) || '@icepik.invalid'
    and k.key_hash = extensions.digest(regexp_replace(lower(p_key), '[^0-9a-f]', '', 'g'), 'sha256');
$$;

revoke execute on function public.create_recovery_key() from public, anon;
grant execute on function public.create_recovery_key() to authenticated;
revoke execute on function public.has_recovery_key() from public, anon;
grant execute on function public.has_recovery_key() to authenticated;
revoke execute on function public.replace_recovery_key(uuid) from public, anon, authenticated;
revoke execute on function public.check_recovery_key(text, text) from public, anon, authenticated;
grant execute on function public.replace_recovery_key(uuid) to service_role;
grant execute on function public.check_recovery_key(text, text) to service_role;


-- ---------------------------------------------------------------------
-- The clean-up: count the sightings that have left the map, and delete them
-- ---------------------------------------------------------------------

-- A sighting that has left the map is counted and deleted, with everything
-- that belongs to it: who posted and voted on it, its translations, and its
-- photos (their rows here, then their files: see "Photos on reports" below).
-- Its exact time could otherwise be held against the time an account was
-- made. Posting-limit hours that have already ended go too.
create function public.purge_expired_links()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  who uuid;
begin
  -- Again if something is in the way: a request that holds these tables for
  -- long, or a collision all the same.
  for attempt in 1..12 loop
    begin
      -- Deleting an account writes these two tables first, in this order. So
      -- an account that is deleted at this moment is gone before the clean-up
      -- starts, or waits until it is done, and neither can stop the other.
      -- Votes, posts and new accounts wait too; reading doesn't. They also
      -- wait while the clean-up itself waits for a slow request. So it gives
      -- up after a moment and lets them pass, but longer than the second after
      -- which Postgres sends its own tidying away. The last two times it waits
      -- longer than any request may take (8 seconds), so slow requests can't
      -- keep it away for good.
      perform set_config('lock_timeout', case when attempt <= 10 then '1500ms' else '12s' end, true);
      lock table public.sighting_photos, public.profiles in share row exclusive mode;

      delete from public.sighting_votes v
      using public.sightings s
      where s.id = v.sighting_id and s.expires_at <= now();

      delete from public.sighting_reporters r
      using public.sightings s
      where s.id = r.sighting_id and s.expires_at <= now();

      -- Photos of expired pins, and places reserved for uploads that never
      -- finished. They could no longer be seen; now their rows go, and then
      -- their files.
      delete from public.sighting_photos p
      using public.sightings s
      where s.id = p.sighting_id
        and (s.expires_at <= now()
             or (not p.ready and s.created_at <= now() - interval '20 minutes'));

      -- One statement, so that none is counted twice or lost.
      with ended as (
        delete from public.sightings s
        where s.expires_at <= now()
        returning date_trunc('month', s.created_at at time zone 'UTC')::date as month, s.verification_status as result
      )
      insert into public.sighting_results as r (month, verified, disputed, undecided)
      select e.month,
             count(*) filter (where e.result = 'verified'),
             count(*) filter (where e.result = 'disputed'),
             count(*) filter (where e.result = 'unverified')
      from ended e
      group by e.month
      on conflict (month) do update
      set verified  = r.verified  + excluded.verified,
          disputed  = r.disputed  + excluded.disputed,
          undecided = r.undecided + excluded.undecided;

      -- Posting hours that are over. Keep this as it is and as the last change
      -- (AUDIT.md, 9.12).
      for who in select id from public.profiles order by id loop
        update public.profiles
        set votes_cast       = votes_cast,
            post_limit_count = case when post_limit_hour < date_trunc('hour', now()) then 0 else post_limit_count end,
            post_limit_hour  = case when post_limit_hour < date_trunc('hour', now()) then null else post_limit_hour end
        where id = who;
      end loop;

      exit;
    exception
      when deadlock_detected or lock_not_available then
        if attempt = 12 then
          raise;
        end if;
        perform pg_sleep(0.5);
    end;
  end loop;

  perform public.request_photo_purge();
end;
$$;

revoke execute on function public.purge_expired_links() from public, anon, authenticated;

-- Create pg_cron only when it's missing. Supabase gives the postgres role
-- access to it when it's created; asking again on a project where it's
-- already on makes Supabase redo those grants, which can fail with
-- "dependent privileges exist".
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    create extension pg_cron with schema pg_catalog;
  end if;
end $$;

-- Every request that was sent while a sighting was still on the map is over
-- 10 seconds later (none may take more than 8). So wait that long before
-- looking: a vote of the last moment can still keep its sighting on the map,
-- and that must not come after its links are gone. now() stays the time at
-- which the job began.
-- Three times an hour, so that everything is gone within an hour, as the privacy
-- notice says, also when a run starts late or fails.
select cron.schedule('purge-expired-links', '0,20,40 * * * *', 'select pg_sleep(10); select public.purge_expired_links()');

-- A minute after each clean-up, write the sightings
-- and the tables that name a person anew, in the order of their ids. Deleted rows are then
-- gone from the tables' files too, not only marked as deleted (backups and
-- Postgres's log of changes keep them a while longer), and the order of the
-- rows says nothing about who was active. Each is a job of its own, so that it
-- holds one table for a moment. If something else holds that table for 2
-- seconds, it is left for the next time.
select cron.schedule('rewrite-votes', '1,21,41 * * * *',
  'set lock_timeout = ''2s''; cluster public.sighting_votes using sighting_votes_pkey');
select cron.schedule('rewrite-reporters', '1,21,41 * * * *',
  'set lock_timeout = ''2s''; cluster public.sighting_reporters using sighting_reporters_pkey');
select cron.schedule('rewrite-profiles', '1,21,41 * * * *',
  'set lock_timeout = ''2s''; cluster public.profiles using profiles_pkey');
select cron.schedule('rewrite-sightings', '1,21,41 * * * *',
  'set lock_timeout = ''2s''; cluster public.sightings using sightings_pkey');

-- The database webhook that sends the alerts is Supabase's own. It notes the
-- exact time of every call, so of every post, in a table that Supabase never
-- empties. Nothing reads it, and it may not be there: a project without a
-- webhook doesn't have it. The first time, the job also stops Postgres from
-- keeping samples of those times, and deletes the old ones.
select cron.schedule('purge-webhook-times', '1,21,41 * * * *',
  'do $$ declare hooks oid := to_regclass(''supabase_functions.hooks''); begin if has_table_privilege(hooks, ''truncate'') then set local lock_timeout = ''2s''; truncate supabase_functions.hooks; if exists (select 1 from pg_attribute join pg_class c on c.oid = attrelid where attrelid = hooks and attname = ''created_at'' and attstattarget is distinct from 0 and pg_has_role(relowner, ''usage'')) then alter table supabase_functions.hooks alter column created_at type timestamptz, alter column created_at set statistics 0; end if; end if; end $$');


-- ---------------------------------------------------------------------
-- Push alerts: subscriptions by coarse square, never by person or place
-- ---------------------------------------------------------------------

-- A phone that wants alerts sends its push endpoint and keys, a random
-- device secret, and the squares ("cells") around the places it watches.
-- A cell is a fixed square 0.020° of latitude by 0.026° of longitude, about
-- 2.2 km x 2.2 km at 40°N. For each place the phone sends every square within
-- its alert distance of the square that holds the place. That list depends
-- only on which square the place is in, so this table can't place anyone
-- more precisely than one square. Every push is shown, with its real
-- distance from the nearest watched place, because browsers require a
-- visible notification for each push; the phone still writes the alert text.
-- No row holds a user id or a time of day, and a row expires 30 days after
-- the app was last opened. Only the server (secret key) can call these
-- functions: app/actions/push.ts checks a Turnstile token before
-- push_create, and the device secret (kept here only as its SHA-256) guards
-- push_update and push_delete. The sender (a Supabase Edge Function) uses
-- push_targets and push_drop, and push_vapid_get and push_vapid_put for its
-- signed token (below).

-- Square id for a point. Must match cellOf() in lib/push-cells.ts.
create function public.push_cell(p_lat double precision, p_lng double precision)
returns bigint
language sql immutable parallel safe
set search_path = ''
as $$
  select ((round(p_lat * 1000)::bigint + 90000) / 20) * 20000
       + ((round(p_lng * 1000)::bigint + 180000) / 26)
$$;

-- Only the push services of Chrome (FCM), Apple, Mozilla and Microsoft, so
-- the sender can never be aimed at any other URL.
create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  endpoint    text not null unique check (
                char_length(endpoint) <= 1024 and endpoint ~
                '^https://(fcm\.googleapis\.com|jmt17\.google\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'),
  p256dh      text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth        text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  cells       bigint[] not null check (cardinality(cells) between 1 and 1000),
  secret_hash bytea not null check (octet_length(secret_hash) = 32),
  created_on  date not null default current_date,      -- a date: no time of day
  expires_on  date not null default current_date + 30   -- a date, for the same reason
);
create index push_subscriptions_cells_idx on public.push_subscriptions using gin (cells);
alter table public.push_subscriptions enable row level security;   -- and no policies
revoke all on public.push_subscriptions from anon, authenticated;
-- No samples of these columns: they would outlive a deleted subscription.
alter table public.push_subscriptions
  alter column endpoint    set statistics 0,
  alter column p256dh      set statistics 0,
  alter column auth        set statistics 0,
  alter column cells       set statistics 0,
  alter column secret_hash set statistics 0;

-- The cells sorted, without repeats. Refuses ('push_invalid') a missing
-- value or one outside the grid (rows 0 to 9000, columns 0 to 13846).
create function public.push_clean_cells(p_cells bigint[])
returns bigint[]
language plpgsql immutable
set search_path = ''
as $$
begin
  if p_cells is null then
    return null;
  end if;
  if exists (select 1 from unnest(p_cells) as c
             where c is null or c < 0 or c > 180019999 or c % 20000 > 13846) then
    raise exception 'push_invalid';
  end if;
  return array(select distinct c from unnest(p_cells) as c order by c);
end;
$$;

-- A new subscription; returns its id. The secret is 32 random bytes in
-- base64url (43 characters); only its SHA-256 is kept. An endpoint that
-- another row already holds raises 'push_endpoint_taken'.
create function public.push_create(p_endpoint text, p_p256dh text, p_auth text, p_cells bigint[], p_secret text)
returns uuid
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_secret is null or p_secret !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'push_invalid';
  end if;

  insert into public.push_subscriptions (endpoint, p256dh, auth, cells, secret_hash)
  values (p_endpoint, p_p256dh, p_auth, public.push_clean_cells(p_cells),
          pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8')))
  on conflict (endpoint) do nothing
  returning id into v_id;

  if v_id is null then
    raise exception 'push_endpoint_taken';
  end if;
  return v_id;
end;
$$;

-- Renew a subscription for 30 more days, and optionally replace its cells
-- or swap its push endpoint (endpoint, p256dh and auth together, or none).
-- False when the id or the secret doesn't match; a new endpoint that another
-- row holds raises 'push_endpoint_taken'.
create function public.push_update(
  p_id uuid,
  p_secret text,
  p_cells bigint[] default null,
  p_endpoint text default null,
  p_p256dh text default null,
  p_auth text default null)
returns boolean
language plpgsql
volatile
security definer set search_path = ''
as $$
begin
  if (p_endpoint is null) <> (p_p256dh is null) or (p_endpoint is null) <> (p_auth is null) then
    raise exception 'push_invalid';
  end if;

  update public.push_subscriptions s
  set cells      = coalesce(public.push_clean_cells(p_cells), s.cells),
      endpoint   = coalesce(p_endpoint, s.endpoint),
      p256dh     = coalesce(p_p256dh, s.p256dh),
      auth       = coalesce(p_auth, s.auth),
      expires_on = current_date + 30
  where s.id = p_id
    and s.secret_hash = pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8'));
  return found;
exception
  when unique_violation then
    raise exception 'push_endpoint_taken';
end;
$$;

-- Delete a subscription. False when the id or the secret doesn't match.
create function public.push_delete(p_id uuid, p_secret text)
returns boolean
language plpgsql
volatile
security definer set search_path = ''
as $$
begin
  delete from public.push_subscriptions s
  where s.id = p_id
    and s.secret_hash = pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8'));
  return found;
end;
$$;

-- For the sender: the live subscriptions whose cells hold a sighting's
-- square, a page at a time (at most 500), in id order. Pass the last id of
-- one page as p_after to get the next.
create function public.push_targets(p_lat double precision, p_lng double precision, p_after uuid, p_limit int)
returns table (id uuid, endpoint text, p256dh text, auth text)
language sql
stable
security definer set search_path = ''
as $$
  select s.id, s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s
  where s.cells @> array[public.push_cell(p_lat, p_lng)]
    and s.expires_on >= current_date
    and (p_after is null or s.id > p_after)
  order by s.id
  limit least(greatest(p_limit, 1), 500);
$$;

-- For the sender: forget subscriptions whose push service answered that
-- they are gone (404 or 410).
create function public.push_drop(p_ids uuid[])
returns void
language sql
volatile
security definer set search_path = ''
as $$
  delete from public.push_subscriptions where id = any(p_ids);
$$;

-- One signed VAPID token per push service, shared by every run of the
-- sender. A function worker on Supabase's Free plan lives at most 150 s, so
-- a token kept only in a worker's memory would be signed again for nearly
-- every pin, and Apple asks senders not to refresh it more than once an
-- hour. So the sender reads the token for a push service's origin with
-- push_vapid_get, and only when none is usable signs a new one and stores it
-- with push_vapid_put. A row holds the whole Authorization value
-- ("vapid t=<token>, k=<public key>"), never the private key. Keeping the
-- token here is acceptable: it expires within 12 hours (the sender signs it
-- for 12, and push_vapid_put refuses an expiry more than 24 hours ahead),
-- and it is useless without push endpoints, which only the secret key can
-- read. The origin is on the same allowlist as push_subscriptions.endpoint,
-- with no path and no port.
create table public.push_vapid_tokens (
  origin      text primary key check (origin ~
                '^https://(fcm\.googleapis\.com|jmt17\.google\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$'),
  public_key  text not null check (public_key ~ '^[A-Za-z0-9_-]{87}$'),
  subject     text not null check (char_length(subject) <= 512 and subject ~ '^(mailto:|https://)[^[:space:]<>]+$'),
  header      text not null check (char_length(header) <= 2048
                and header ~ '^vapid t=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+, k=[A-Za-z0-9_-]{87}$'
                and right(header, 87) = public_key),
  expires_at  timestamptz not null   -- the token's exp
);
alter table public.push_vapid_tokens enable row level security;   -- and no policies
revoke all on public.push_vapid_tokens from anon, authenticated;

-- For the sender: the stored Authorization value for a push service, or
-- null when no row has this origin, public key and subject with at least
-- 15 minutes left. Matching the key and subject means a rotated VAPID key
-- or a new subject never reuses an old token.
create function public.push_vapid_get(p_origin text, p_public_key text, p_subject text)
returns text
language sql
stable
security definer set search_path = ''
as $$
  select t.header
  from public.push_vapid_tokens t
  where t.origin = p_origin
    and t.public_key = p_public_key
    and t.subject = p_subject
    and t.expires_at >= now() + interval '15 minutes';
$$;

-- For the sender: store a newly signed Authorization value for a push
-- service, replacing the one before it (the last writer wins). Refuses
-- ('push_invalid') an expiry that is missing, past, or more than 24 hours
-- ahead (RFC 8292's limit); the table's checks refuse a bad origin, key,
-- subject or header.
create function public.push_vapid_put(p_origin text, p_public_key text, p_subject text, p_header text, p_expires_at timestamptz)
returns void
language plpgsql
volatile
security definer set search_path = ''
as $$
begin
  if p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '24 hours' then
    raise exception 'push_invalid';
  end if;

  insert into public.push_vapid_tokens (origin, public_key, subject, header, expires_at)
  values (p_origin, p_public_key, p_subject, p_header, p_expires_at)
  on conflict (origin) do update
  set public_key = excluded.public_key,
      subject    = excluded.subject,
      header     = excluded.header,
      expires_at = excluded.expires_at;
end;
$$;

-- Daily cleanup: subscriptions not renewed for 30 days, and expired tokens.
create function public.push_purge()
returns void
language sql
volatile
security definer set search_path = ''
as $$
  delete from public.push_subscriptions where expires_on < current_date;
  delete from public.push_vapid_tokens where expires_at < now();
$$;

-- Postgres grants EXECUTE to PUBLIC by default, so revoke first.
revoke execute on function public.push_cell(double precision, double precision) from public, anon, authenticated;
revoke execute on function public.push_clean_cells(bigint[]) from public, anon, authenticated;
revoke execute on function public.push_create(text, text, text, bigint[], text) from public, anon, authenticated;
revoke execute on function public.push_update(uuid, text, bigint[], text, text, text) from public, anon, authenticated;
revoke execute on function public.push_delete(uuid, text) from public, anon, authenticated;
revoke execute on function public.push_targets(double precision, double precision, uuid, int) from public, anon, authenticated;
revoke execute on function public.push_drop(uuid[]) from public, anon, authenticated;
revoke execute on function public.push_vapid_get(text, text, text) from public, anon, authenticated;
revoke execute on function public.push_vapid_put(text, text, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.push_purge() from public, anon, authenticated;
grant execute on function public.push_create(text, text, text, bigint[], text) to service_role;
grant execute on function public.push_update(uuid, text, bigint[], text, text, text) to service_role;
grant execute on function public.push_delete(uuid, text) to service_role;
grant execute on function public.push_targets(double precision, double precision, uuid, int) to service_role;
grant execute on function public.push_drop(uuid[]) to service_role;
grant execute on function public.push_vapid_get(text, text, text) to service_role;
grant execute on function public.push_vapid_put(text, text, text, text, timestamptz) to service_role;

-- Every day at 04:17 UTC, after pg_cron is set up above.
select cron.schedule('purge-push-subscriptions', '17 4 * * *', 'select public.push_purge()');

-- Written anew three times an hour, like the tables that name a person. Every
-- hour each row is also written again, all in one step: nothing in the row may show the
-- moment it was last renewed, because an account is used at that same moment.
select cron.schedule('renew-push-subscriptions', '0 * * * *',
  'lock table public.push_subscriptions in share row exclusive mode; update public.push_subscriptions set expires_on = expires_on');
select cron.schedule('rewrite-push-subscriptions', '1,21,41 * * * *',
  'set lock_timeout = ''2s''; cluster public.push_subscriptions using push_subscriptions_pkey');


-- ---------------------------------------------------------------------
-- Sighting description translation ("Translate with Google")
-- ---------------------------------------------------------------------

-- Each description is translated once per language and kept while the
-- sighting is on the map, so more readers, or the same one again, cost
-- nothing more. Nothing here says who asked. asked_at is set only while
-- Google is being asked. A finished row has none, and no text either if
-- the description was already in that language.
create table public.sighting_translations (
  sighting_id  uuid not null references public.sightings (id) on delete cascade,
  language     text not null check (language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
  translated   text check (char_length(translated) <= 4000),
  asked_at     timestamptz default now(),
  primary key (sighting_id, language)
);
alter table public.sighting_translations enable row level security;   -- and no policies
revoke all on public.sighting_translations from public, anon, authenticated, service_role;

-- What Google was sent, as one total per UTC day.
create table public.translation_usage (
  utc_day          date primary key,
  characters_used  integer not null check (characters_used > 0)
);
alter table public.translation_usage enable row level security;   -- and no policies
revoke all on public.translation_usage from public, anon, authenticated, service_role;

-- Nobody can edit a sighting in the app. If the owner takes something out of
-- a description by hand, its translations go at the same moment.
create function public.forget_translations()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.sighting_translations t where t.sighting_id = new.id;
  return null;
end;
$$;

create trigger after_description_change
  after update of description on public.sightings
  for each row when (old.description is distinct from new.description)
  execute function public.forget_translations();

-- What the server should do about one description in one language:
--   gone   no such sighting on the map, or it has no description
--   saved  here is the translation (null: already in that language)
--   wait   someone else is asking Google right now; look again soon
--   limit  the day's characters are used up
--   ask    send `original` to Google, then call finish_translation()
-- Only one caller at a time gets `ask`, and its characters are counted
-- before Google is asked. They are never given back: even a request that
-- timed out may have been billed. If the server stopped halfway, someone
-- else may ask again after 15 seconds, longer than it waits for Google.
create function public.start_translation(p_sighting_id uuid, p_language text, p_limit integer)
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

-- Keeps Google's answer (p_translated null: already in that language), or,
-- if there was none, lets the next reader ask again. p_ticket is the one
-- start_translation() gave, so an answer that comes after someone else has
-- taken over, or after the description has changed, is dropped.
create function public.finish_translation(
  p_sighting_id uuid, p_language text, p_ticket timestamptz, p_answered boolean, p_translated text
)
returns void
language plpgsql
volatile
security definer set search_path = ''
as $$
begin
  if p_answered then
    update public.sighting_translations t
    set translated = p_translated, asked_at = null
    where t.sighting_id = p_sighting_id and t.language = p_language and t.asked_at = p_ticket;
  else
    delete from public.sighting_translations t
    where t.sighting_id = p_sighting_id and t.language = p_language and t.asked_at = p_ticket;
  end if;
end;
$$;

-- Every hour: forget the translations of sightings that are off the map. A
-- job of its own, so that running an older migration again, which brings back
-- its own purge_expired_links(), can't stop it.
create function public.purge_translations()
returns void
language sql
security definer set search_path = ''
as $$
  delete from public.sighting_translations t
  using public.sightings s
  where s.id = t.sighting_id and s.expires_at <= now();
$$;

revoke execute on function public.forget_translations() from public, anon, authenticated;
revoke execute on function public.purge_translations() from public, anon, authenticated;
revoke execute on function public.start_translation(uuid, text, integer) from public, anon, authenticated;
revoke execute on function public.finish_translation(uuid, text, timestamptz, boolean, text) from public, anon, authenticated;
grant execute on function public.start_translation(uuid, text, integer) to service_role;
grant execute on function public.finish_translation(uuid, text, timestamptz, boolean, text) to service_role;

select cron.schedule('purge-translations', '0 * * * *', 'select public.purge_translations()');


-- ---------------------------------------------------------------------
-- Photos on reports
-- ---------------------------------------------------------------------

-- A saved account, saved at least an hour ago, can add up to 3 photos to a
-- report it has just posted. The browser sends only its own JPEG copy of
-- each photo, so no EXIF, GPS or camera data is sent, and the server
-- removes any metadata block again (lib/jpeg.ts). Files live in the private
-- Storage bucket "sighting-photos", which has no policies: only the
-- server's secret key reads or writes it, so nobody can download, list or
-- make a link to a photo. The server shows a photo only after
-- sighting_photo() (row level security, the viewer's own session) says its
-- pin is on the map and not Disputed. When the pin expires or is deleted,
-- its photos can't be seen at once; the clean-up deletes the rows, also
-- those of a Disputed pin, and asks the purge-photos Edge Function (supabase/functions/purge-photos) to
-- delete the files. See "Photos on reports" in docs/database-handoff.md.

create extension if not exists pg_net;

-- One row per photo. Its id is also the stored file's name (<id>.jpg). No
-- user id and no time: who added it is in sighting_reporters, which the
-- clean-up empties, and when is the sighting's own created_at.
create table public.sighting_photos (
  id          uuid primary key default gen_random_uuid(),
  sighting_id uuid not null references public.sightings (id) on delete cascade,
  position    smallint not null check (position between 1 and 3),
  width       smallint not null check (width between 1 and 1600),
  height      smallint not null check (height between 1 and 1600),
  ready       boolean not null default false,
  unique (sighting_id, position)
);

alter table public.sighting_photos enable row level security;
revoke insert, update, delete, truncate on public.sighting_photos from anon, authenticated;

create policy "Anyone can read the photos of active sightings"
  on public.sighting_photos for select to anon, authenticated
  using (
    ready and exists (
      select 1 from public.sightings s
      where s.id = sighting_id
        and s.expires_at > now()
        and s.hidden = 0
        and s.verification_status <> 'disputed'));

-- The private bucket: JPEG only, at most 1 MB a file (the server sends at
-- most 900 KB). No policies on storage.objects for it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sighting-photos', 'sighting-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;


-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------

-- Keep sightings.photo_count equal to the number of ready photos, while the
-- sighting is on the map (like the vote counts, it freezes after that). A
-- change that leaves the number as it is, such as a place reserved for an
-- upload, doesn't write the sighting or lock it: every update goes to every
-- open map.
create function public.refresh_photo_count()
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

create trigger after_photo_change
  after insert or update or delete on public.sighting_photos
  for each row execute function public.refresh_photo_count();


-- ---------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------

-- Called by the addSightingPhoto server action with the reporter's own
-- session, before any byte is stored. Returns the new photo's id, which is
-- also its file name. The hour counts from when the account was saved with
-- a username and password (Supabase sets email_confirmed_at then, as
-- "Confirm email" is off), or from its creation if that's later.
create function public.reserve_sighting_photo(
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

-- Server only (secret key), after the file is stored: the photo can be
-- seen. Returns the sighting with its new photo count.
create function public.photo_uploaded(p_photo_id uuid)
returns public.sightings
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  target public.sightings;
begin
  update public.sighting_photos set ready = true where id = p_photo_id;
  select s.* into target
  from public.sightings s
  join public.sighting_photos p on p.sighting_id = s.id
  where p.id = p_photo_id;
  return target;
end;
$$;

-- Server only (secret key): the file couldn't be stored, so its place goes.
create function public.photo_upload_failed(p_photo_id uuid)
returns void
language sql
volatile
security definer set search_path = ''
as $$
  delete from public.sighting_photos where id = p_photo_id and not ready;
$$;

-- One photo of a pin, for the loadSightingPhoto server action: runs with
-- the viewer's own session, so row level security decides (on the map, not
-- Disputed). The pin's id travels in the request body, not a logged URL.
create function public.sighting_photo(target_sighting_id uuid, photo_position integer)
returns table (id uuid, width smallint, height smallint)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.width, p.height
  from public.sighting_photos p
  where p.sighting_id = target_sighting_id
    and p.position = photo_position;
$$;

-- For the purge-photos Edge Function (secret key): the stored files that no
-- photo of a pin on the map points to (the pin expired, was Disputed or was
-- deleted, or an upload never finished), at most 1000 at a time.
create function public.photos_to_delete()
returns setof text
language sql
stable
security definer set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'sighting-photos'
    and not exists (
      select 1
      from public.sighting_photos p
      join public.sightings s on s.id = p.sighting_id
      where o.name = p.id::text || '.jpg'
        and s.expires_at > now()
        and (p.ready or s.created_at > now() - interval '20 minutes'))
  limit 1000;
$$;

-- Asks the purge-photos Edge Function to delete those files, when there are
-- any. Its address and header secret come from Supabase Vault
-- (icepik_purge_photos_url, icepik_purge_photos_secret); until both are set,
-- or if pg_net isn't there, nothing is sent. A failure here never stops the
-- rest of the cleanup.
create function public.request_photo_purge()
returns void
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  purge_url    text;
  purge_secret text;
begin
  if not exists (select 1 from public.photos_to_delete()) then
    return;
  end if;
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then
    return;
  end if;
  execute 'select (select decrypted_secret from vault.decrypted_secrets where name = $1),
                  (select decrypted_secret from vault.decrypted_secrets where name = $2)'
    into purge_url, purge_secret
    using 'icepik_purge_photos_url', 'icepik_purge_photos_secret';
  if purge_url is null or purge_secret is null then
    return;
  end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)'
    using purge_url, '{}'::jsonb,
          jsonb_build_object('Content-Type', 'application/json', 'x-icepik-purge', purge_secret);
exception
  when others then
    raise warning 'ICEPik: the photo cleanup request could not be sent.';
end;
$$;

-- The photos of a sighting that is Disputed at this moment go for good, rows
-- and then files, as the privacy policy says. Nobody could see them any more.
-- A photo that is still being sent keeps its place until it is there. A job
-- of its own.
create function public.purge_disputed_photos()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  -- Never wait for a sighting or a photo that something else is changing, such
  -- as its deletion: the two could wait for each other. Look again a second
  -- later instead.
  for attempt in 1..3 loop
    delete from public.sighting_photos
    where id in (
      select p.id
      from public.sighting_photos p
      join public.sightings s on s.id = p.sighting_id
      where p.ready
        and s.expires_at > now()
        and s.verification_status = 'disputed'
      for no key update of s skip locked
      for update of p skip locked);

    exit when attempt = 3 or not exists (
      select 1
      from public.sighting_photos p
      join public.sightings s on s.id = p.sighting_id
      where p.ready
        and s.expires_at > now()
        and s.verification_status = 'disputed');
    perform pg_sleep(1);
  end loop;

  perform public.request_photo_purge();
end;
$$;

revoke execute on function public.purge_disputed_photos() from public, anon, authenticated;

select cron.schedule('purge-disputed-photos', '0,20,40 * * * *', 'select public.purge_disputed_photos()');

-- ---------------------------------------------------------------------
-- Who may call what. Postgres grants EXECUTE to PUBLIC by default.
-- ---------------------------------------------------------------------

revoke execute on function public.refresh_photo_count() from public, anon, authenticated;
revoke execute on function public.reserve_sighting_photo(uuid, integer, integer) from public, anon;
grant execute on function public.reserve_sighting_photo(uuid, integer, integer) to authenticated;
revoke execute on function public.photo_uploaded(uuid) from public, anon, authenticated;
revoke execute on function public.photo_upload_failed(uuid) from public, anon, authenticated;
revoke execute on function public.photos_to_delete() from public, anon, authenticated;
revoke execute on function public.request_photo_purge() from public, anon, authenticated;
grant execute on function public.photo_uploaded(uuid) to service_role;
grant execute on function public.photo_upload_failed(uuid) to service_role;
grant execute on function public.photos_to_delete() to service_role;
grant execute on function public.sighting_photo(uuid, integer) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------

alter table public.profiles           enable row level security;
alter table public.sightings          enable row level security;
alter table public.sighting_reporters enable row level security;
alter table public.sighting_votes     enable row level security;
alter table public.sighting_results   enable row level security;

-- The rights the app needs, written down: Supabase used to give the two
-- browser roles every right on a new table by itself, and newer projects may
-- not. Row level security still decides which rows. Visitors (anon) have none
-- on the three private tables.
revoke all on public.sightings, public.sighting_photos, public.profiles, public.sighting_reporters, public.sighting_votes from anon, authenticated;
grant select on public.sightings, public.sighting_photos to anon, authenticated;
grant insert on public.sightings to authenticated;
grant select on public.profiles, public.sighting_reporters, public.sighting_votes to authenticated;
revoke all on public.sighting_results from anon, authenticated, service_role;

-- profiles: you can read your own. Only the functions above write them, so
-- there is no update policy.
create policy "Users can read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

revoke update on public.profiles from anon, authenticated;

-- sightings: anyone can read active ones; signed-in users can post.
-- Reporters delete their own through delete_my_sighting(), so there is no
-- delete policy. Nobody edits a sighting after posting it.
-- An expired sighting stays in the table until the next clean-up, but
-- can't be read through the API any more.
create policy "Anyone can read active sightings"
  on public.sightings for select to anon, authenticated
  using (expires_at > now() and hidden < 2);

create policy "Signed-in users can post sightings"
  on public.sightings for insert to authenticated
  with check ((select auth.uid()) is not null);

-- sighting_reporters: you can see which active sightings you posted.
-- No one else can, and only the trigger above writes here.
create policy "Users can see the sightings they posted"
  on public.sighting_reporters for select to authenticated
  using ((select auth.uid()) = reporter_id);

-- sighting_votes: you can see your own votes. Casting or changing a vote
-- goes through vote_on_sighting(); votes are removed only by the cleanup
-- or account deletion, so there is no insert, update or delete policy.
create policy "Users can see their own votes"
  on public.sighting_votes for select to authenticated
  using ((select auth.uid()) = voter_id);


-- ---------------------------------------------------------------------
-- Realtime: push new sightings and changing vote counts to every open map
-- Pins expire without sending an event, so the app should also remove any
-- pin whose expires_at has passed.
-- ---------------------------------------------------------------------

alter publication supabase_realtime add table public.sightings;


-- =====================================================================
-- The moderation site: a few chosen people hide harmful reports, and block or
-- delete the accounts that posted them. Everything below is the same as
-- database/migrations/20270102_moderation.sql.
-- =====================================================================

-- Private: the API doesn't reach this schema, and nobody but the owner has
-- rights on it.
create schema moderation;
revoke all on schema moderation from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- The check of a passkey's signature
-- ---------------------------------------------------------------------

-- Bytes as one whole number, the first byte being the highest.
create function moderation.bytes_to_number(p_bytes bytea)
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
create function moderation.signature_is_right(p_key bytea, p_message bytea, p_signature bytea)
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
create table moderation.moderators (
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
create unique index moderators_name_idx on moderation.moderators (lower(name));

-- One open session per moderator. When it ends, everything goes but the hash
-- of the key that can only lock the site: that one stays until 4 hours after
-- the login.
create table moderation.sessions (
  id          uuid primary key default gen_random_uuid(),
  moderator   text not null references moderation.moderators (name) on delete cascade,
  token_hash  bytea unique,
  lock_hash   bytea unique,
  secret      bytea,                   -- for the handles
  started_at  timestamptz not null default now(),
  seen_at     timestamptz,
  used_at     timestamptz
);

create table moderation.settings (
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
create table moderation.limits (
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
create table moderation.translations (
  moderator text not null references moderation.moderators (name) on delete cascade,
  hour      timestamptz not null default date_trunc('hour', now()),
  how_many  integer not null default 1,
  primary key (moderator, hour)
);

-- How many characters of today's went to Google for the moderation site.
create table moderation.translated_characters (
  utc_day    date primary key,
  characters integer not null default 0
);

-- Who did what, why and in which hour. Never about whom, or which report.
-- message is the number that pg_net gave the message to the owner, until it is
-- known whether it arrived.
create table moderation.log (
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
create table moderation.blocks (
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
create table moderation.hidden (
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
create unique index hidden_by_moderators_idx on moderation.hidden (sighting_id) where block_id is null;
create unique index hidden_by_block_idx on moderation.hidden (sighting_id) where block_id is not null;
create index hidden_block_idx on moderation.hidden (block_id);

-- What waits for a second moderator.
create table moderation.requests (
  id          uuid primary key default gen_random_uuid(),
  sighting_id uuid not null references public.sightings (id) on delete cascade,
  block_id    uuid references moderation.blocks (id) on delete cascade,   -- only to lift it
  what        text not null check (what in ('hide', 'restore', 'block', 'lift', 'delete')),
  days        smallint check ((days is null) = (what <> 'block') and days in (7, 30)),
  reason      text not null,
  asked_by    text not null,
  refused_by  text[] not null default '{}'
);
create unique index requests_idx on moderation.requests (sighting_id, what, coalesce(days, 0));

-- The reports that belong in the upper part of the list without a label.
create table moderation.picks (
  sighting_id uuid primary key references public.sightings (id) on delete cascade
);

-- Open maps get no message about a report that people may no longer read, but
-- they do get one when a row is deleted. So the id of a hidden report goes in
-- here and out again in the same moment, and every open map removes that pin.
-- Always empty. Everyone may read it, because the live channel needs that.
create table public.map_removals (
  sighting_id uuid primary key
);
alter table public.map_removals enable row level security;
revoke all on public.map_removals from public, anon, authenticated, service_role;
grant select on public.map_removals to anon, authenticated;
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
create function moderation.vault_key(p_name text)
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
create function moderation.code(p_kind text, p_what text)
returns bytea
language sql
stable
set search_path = ''
as $$
  select extensions.hmac(convert_to(p_kind || ' ' || p_what, 'UTF8'), moderation.vault_key('icepik_moderation_key'), 'sha256');
$$;

-- Bytes as text and back: base64url without padding. Only the one right way to
-- write some bytes counts; anything else is null.
create function moderation.to_text(p_bytes bytea)
returns text
language sql
immutable
set search_path = ''
as $$
  select rtrim(translate(encode(p_bytes, 'base64'), E'+/\n', '-_'), '=');
$$;

create function moderation.to_bytes(p_text text)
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
create function moderation.random_code(p_length integer)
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
create function moderation.typed(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(lower(left(p_text, 200)), '[^a-z0-9]', '', 'g');
$$;

create function moderation.typed_hash(p_text text)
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
create function moderation.set_up(p_address text)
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
create function moderation.add_moderator(p_name text)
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
create function moderation.new_passkey(p_name text)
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
create function moderation.remove_moderator(p_name text)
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
create function moderation.lock()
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
create function moderation.unlock()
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
create function moderation.site_key_is_right(p_site_key text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select s.site_key_hash = sha256(convert_to(p_site_key, 'UTF8')) from moderation.settings s), false);
$$;

create function moderation.is_open(p_site_key text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select moderation.site_key_is_right(p_site_key) and coalesce((select not s.locked from moderation.settings s), false);
$$;

create function moderation.refuse(p_code text)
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
create function moderation.message_address()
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

create function moderation.tell(p_text text)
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
create function moderation.note(p_moderator text, p_action text, p_reason text default null, p_message text default null)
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
create function moderation.question_signature(p_start bytea, p_token text, p_action text, p_handle text, p_choices jsonb)
returns bytea
language sql
stable
set search_path = ''
as $$
  select moderation.code('question', jsonb_build_array(
    encode(p_start, 'hex'), encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex'), p_action, p_handle, p_choices)::text);
$$;

create function moderation.question(p_at timestamptz, p_token text, p_action text, p_handle text, p_choices jsonb)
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
create function moderation.question_time(p_question text, p_token text, p_action text, p_handle text, p_choices jsonb)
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
create function moderation.answer_is_right(p_type text, p_question text, p_client_data text, p_authenticator_data text)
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
create function moderation.new_key(p_authenticator_data text)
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
create function moderation.session(p_token text)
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
create function moderation.end_sessions(p_moderator text)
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
create function moderation.login_wait()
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
create function public.mod_challenge(p_site_key text, p_session text, p_action text, p_handle text, p_choices jsonb)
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
create function public.mod_login(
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
create function public.mod_alive(p_site_key text, p_session text)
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
create function public.mod_end(p_site_key text, p_session text, p_lock_key text, p_lock boolean)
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
create function moderation.handle(p_secret bytea, p_kind text, p_id uuid)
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
create function moderation.from_handle(p_secret bytea, p_kind text, p_handle text)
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
create function moderation.left_of(p_moderator text, p_what text)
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
create function moderation.translations_left(p_moderator text)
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

create function moderation.all_left(p_moderator text)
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
create function moderation.comparable(p_text text)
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
create function moderation.photo_handles(p_sighting uuid, p_secret bytea)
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
create function moderation.report(p_sighting uuid, p_secret bytea, p_all boolean)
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
create function moderation.account(p_sighting uuid, p_secret bytea)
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
create function moderation.is_established(p_who public.profiles)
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
create function moderation.pick_report()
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

create trigger after_sighting_pick
  after insert on public.sightings
  for each row execute function moderation.pick_report();

-- The four lists: 'reports', 'waiting', 'hidden' and 'blocks'. This counts as
-- use. here: the names of the others who are logged in. new: something waits
-- for this moderator. left: how often each thing can still be done now.
create function public.mod_read(p_site_key text, p_session text, p_list text)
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
create function moderation.waiting_for(p_moderator text)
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
create function public.mod_photo(p_site_key text, p_session text, p_photo text)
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
create function moderation.of_one_length(p_answer jsonb)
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
create function public.mod_translate(p_site_key text, p_session text, p_text text, p_again boolean)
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
create function public.mod_translated(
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
create function moderation.lock_report(p_sighting uuid)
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
create function moderation.refresh_report(p_sighting uuid, p_text text default null)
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

create function moderation.hide_report(p_sighting uuid, p_moderators text[], p_reason text)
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
create function moderation.take_off(p_sighting uuid, p_moderator text, p_reason text)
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
create function moderation.restore_report(p_sighting uuid)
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
create function moderation.look_for_answers()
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
create function moderation.overview()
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

create function moderation.today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'UTC')::date;
$$;

-- May this account not post, vote or add photos now? No, if the Vault doesn't
-- answer: a mistake here may never stop honest people from reporting.
create function moderation.is_blocked(p_account uuid)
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
create function moderation.lock_account(p_sighting uuid)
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
create function moderation.spread(p_block uuid, p_back boolean)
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
create function moderation.block(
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
create function moderation.lock_block(p_block uuid)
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
create function moderation.lift_block(p_block uuid)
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
create function moderation.lift(p_whose text)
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
create function moderation.undo(p_name text)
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
create function moderation.keep_photo_back()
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

create trigger before_photo_ready
  before update of ready on public.sighting_photos
  for each row when (new.ready and not old.ready) execute function moderation.keep_photo_back();

-- Whoever deletes an account, only the date of its block stays, so that the
-- marker goes on working. A mistake here never stops a deletion.
create function moderation.forget_account()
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

create trigger after_profile_delete
  after delete on public.profiles
  for each row execute function moderation.forget_account();

-- The marker of a block is its end date and a signature, the same for everyone
-- with that date. ICEPik's server makes the same one:
--   base64url(HMAC-SHA256(marker key as 32 bytes, 'icepik-until 2027-01-06'))
create function moderation.marker(p_until date)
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
create function public.blocked_until(who public.profiles)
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
create function public.lifted_dates()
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
create function public.marker_is_set(p_session uuid)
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
create function moderation.did(p_moderator text, p_action text, p_reason text, p_message text default null)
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
create function moderation.agree_to_block(p_request moderation.requests, p_sighting uuid, p_account uuid, p_me text)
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
create function moderation.act(p_me text, p_secret bytea, p_action text, p_handle text, p_choices jsonb)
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
create function public.mod_act(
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
-- Two jobs
-- ---------------------------------------------------------------------

-- Hides or brings back one report whose moment has come. A report that two
-- people have confirmed in the meantime stays on the map. The others of the
-- same block that are late, because the job didn't run for a while, get a new
-- moment, 20 seconds away or more.
create function moderation.hide_or_bring_back(p_hidden uuid)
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
create procedure moderation.hide_what_is_due()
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
create function moderation.delete_accounts()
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
create function moderation.end_what_is_over()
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
create function moderation.write_anew()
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
create procedure moderation.tidy()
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


-- =====================================================================
-- Success metric queries (PRD Part 1). Run these separately in the SQL
-- editor when you want to check progress; they aren't part of the setup.
-- =====================================================================

-- Users who have posted or voted more than once in total (goal: 20+)
-- select count(*) as repeat_contributors
-- from public.profiles
-- where sightings_posted + votes_cast > 1;

-- Accuracy rate: share of community-decided sightings that were confirmed (goal: 80%+)
-- select round(100.0 * sum(verified) / nullif(sum(verified) + sum(disputed), 0), 1)
--        as accuracy_pct
-- from public.sighting_results;


-- =====================================================================
-- Starting over (test projects only): to wipe ICEPik and run this script
-- again, copy the four commented lines below into a new query, remove the
-- "-- " at the start of each, and run them. They delete every ICEPik table
-- and all its data: pins, votes and profile totals (accounts in
-- Authentication -> Users are kept). To upgrade a project with data, use the
-- files in database/migrations instead (see the top of this file).
-- =====================================================================

-- drop schema if exists moderation cascade;
-- drop table if exists public.map_removals, public.sighting_results, public.sighting_translations, public.translation_usage, public.sighting_photos, public.push_vapid_tokens, public.push_subscriptions, public.recovery_keys, public.sighting_votes, public.sighting_reporters, public.sightings, public.profiles cascade;
-- drop function if exists public.handle_new_user, public.prepare_new_sighting, public.record_sighting_reporter, public.refresh_sighting_votes, public.sightings_near, public.distance_m, public.vote_on_sighting, public.delete_my_account, public.delete_my_sighting, public.set_my_language, public.block_auth_emails, public.signed_in_with_password_recently, public.create_recovery_key, public.has_recovery_key, public.replace_recovery_key, public.check_recovery_key, public.check_login_id, public.purge_expired_links, public.can_vote_on, public.push_cell, public.push_clean_cells, public.push_create, public.push_update, public.push_delete, public.push_targets, public.push_drop, public.push_vapid_get, public.push_vapid_put, public.push_purge, public.forget_translations, public.start_translation, public.finish_translation, public.purge_translations, public.refresh_photo_count, public.reserve_sighting_photo, public.photo_uploaded, public.photo_upload_failed, public.sighting_photo, public.photos_to_delete, public.request_photo_purge, public.purge_disputed_photos cascade;
-- drop type if exists public.sighting_category, public.vote_type cascade;
