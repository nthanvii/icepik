-- =====================================================================
-- ICEPik migration, December 2026: small repairs to votes, photos, rights
-- and the hourly clean-up.
--
-- For a project that already runs icepik_schema.sql from before this date,
-- with 20261116_recovery_keys.sql and 20261217_sighting_photos.sql. It
-- doesn't need the alerts (20261125) or the translations (20261221), so it
-- runs on the demo project too. There, run database/icepik_demo_changes.sql
-- again afterwards, as after any change of the schema. A fresh project
-- doesn't need this file: icepik_schema.sql includes all of it.
--
-- It is one transaction (if any statement fails, nothing changes) and safe
-- to run more than once. The app works with the database before and after
-- it. The last lines should all say true.
--
-- What it changes:
--   * Two votes at the same moment both count. Before, one of them could fail.
--   * A vote or a photo that changes nothing about a sighting no longer sends
--     an update to every open map, and one that does sends one, not two.
--   * Items 9.6 and 9.12 of AUDIT.md.
--   * The photos of a Disputed sighting are deleted within an hour, as the
--     privacy policy says. Before, they were only hidden until it expired.
--   * "200 South" keeps its number, which is the street's name.
--   * The rights that the app needs on each table are written down, and
--     visitors can't ask for the three private tables any more.
--   * What nothing used goes: set_my_language(), profiles.preferred_language,
--     sightings_near() and the time of a vote.
-- =====================================================================

begin;

-- Stop if a file that comes before this one is missing.
do $$
declare
  missing text;
begin
  missing := case
    when to_regclass('public.sightings') is null or to_regclass('public.sighting_votes') is null
      or to_regclass('public.sighting_reporters') is null or to_regclass('public.profiles') is null
      then 'icepik_schema.sql'
    when to_regclass('public.recovery_keys') is null
      or to_regprocedure('public.signed_in_with_password_recently()') is null
      then 'migrations/20261116_recovery_keys.sql, and after it migrations/20261217_sighting_photos.sql'
    when to_regclass('public.sighting_photos') is null
      or to_regprocedure('public.request_photo_purge()') is null
      -- The November file puts back an account deletion that leaves the photos.
      or not exists (select 1 from pg_proc p
                     where p.oid = to_regprocedure('public.delete_my_account()')
                       and p.prosrc like '%sighting_photos%')
      then 'migrations/20261217_sighting_photos.sql'
  end;
  if missing is not null then
    raise exception 'Stopped before changing anything: run database/% first, then this file again.', missing;
  end if;
end $$;


-- ---------------------------------------------------------------------
-- What nothing uses
-- ---------------------------------------------------------------------

drop function if exists public.set_my_language(text);
drop function if exists public.sightings_near(double precision, double precision, double precision);
-- In the order in which a vote uses these tables, so that votes sent at this
-- moment only wait.
alter table public.sighting_votes drop column if exists created_at;
alter table public.profiles drop column if exists preferred_language;


-- ---------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------

-- The rights the app needs, written down: Supabase used to give the two
-- browser roles every right on a new table by itself, and newer projects may
-- not. Row level security still decides which rows. Visitors (anon) have none
-- on the three private tables.
grant select on public.sightings, public.sighting_photos to anon, authenticated;
grant insert on public.sightings to authenticated;
grant select on public.profiles, public.sighting_reporters, public.sighting_votes to authenticated;
revoke all on public.profiles, public.sighting_reporters, public.sighting_votes from anon;


-- ---------------------------------------------------------------------
-- A new sighting: the house number
-- ---------------------------------------------------------------------

-- Before a new sighting is saved: round the location to about 100 m, then
-- rate-limit the reporter and set the server-controlled fields so the app
-- can't backdate, extend or pre-verify a sighting. Inserts from the SQL
-- editor (no signed-in user) skip the second part, so you can seed test pins.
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
  -- "and" in Spanish and Indonesian), '8 Mile Road'. The app should still
  -- build the label from the rounded point, using street names only.
  new.location_label := nullif(btrim(regexp_replace(
    new.location_label,
    -- Not a number that belongs to the name:
    '^\s*(?!\d{1,2}\s+mile\y)(?!\d+(-\d+)?\s+block\y)'
      || '(?!\d+\s+(north|south|east|west|[nsew])\y\s*($|&|and\y|(y|dan)\s+\d|,\s*[^\s\d]))'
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
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- Votes
-- ---------------------------------------------------------------------

-- Recount confirm/dispute totals when someone votes or switches a vote.
-- Counts only change while the sighting is active, so its final result stays.
-- Each person's first vote on a sighting, if it's a confirmation, also keeps
-- the sighting on the map for at least 2 more hours. Switching a vote later
-- (dispute to confirm or back) doesn't.
-- See also AUDIT.md, 9.6.
create or replace function public.refresh_sighting_votes()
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

  -- Lock the sighting first. When two people vote at the same moment, the
  -- second recount waits here and then counts both votes. "No key", because
  -- each new vote already holds the lock of its foreign key on the sighting:
  -- a plain "for update" would make the two wait for each other for good.
  perform 1 from public.sightings
  where id = new.sighting_id and expires_at > now()
  for no key update;

  select count(*) filter (where v.vote = 'confirm'), count(*) filter (where v.vote = 'dispute')
  into confirms, disputes
  from public.sighting_votes v
  where v.sighting_id = new.sighting_id;

  stays_until := case when tg_op = 'INSERT' and new.vote = 'confirm'
                      then now() + interval '2 hours' else '-infinity' end;

  -- One update for all of it, and none when nothing changes: every update
  -- goes to every open map.
  update public.sightings s
  set confirm_count = confirms,
      dispute_count = disputes,
      expires_at    = greatest(s.expires_at, stays_until)
  where s.id = new.sighting_id
    and s.expires_at > now()
    and (s.confirm_count <> confirms or s.dispute_count <> disputes or s.expires_at < stays_until);

  if tg_op = 'INSERT' then
    update public.profiles
    set votes_cast = votes_cast + 1
    where id = new.voter_id;
  end if;

  return null;
end;
$$;


-- ---------------------------------------------------------------------
-- Photos
-- ---------------------------------------------------------------------

-- Keep sightings.photo_count equal to the number of ready photos, while the
-- sighting is on the map (like the vote counts, it freezes after that). A
-- change that leaves the number as it is, such as a place reserved for an
-- upload, doesn't write the sighting or lock it: every update goes to every
-- open map.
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
      and s.photo_count <> photos;
  end loop;
  return null;
end;
$$;

-- The photos of a sighting that is Disputed at this moment go for good, rows
-- and then files, as the privacy policy says. Nobody could see them any more.
-- A photo that is still being sent keeps its place until it is there. A job
-- of its own.
create or replace function public.purge_disputed_photos()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.sighting_photos p
  using public.sightings s
  where s.id = p.sighting_id
    and p.ready
    and s.expires_at > now()
    and s.verification_status = 'disputed';

  perform public.request_photo_purge();
end;
$$;

revoke execute on function public.purge_disputed_photos() from public, anon, authenticated;

select cron.schedule('purge-disputed-photos', '0 * * * *', 'select public.purge_disputed_photos()');


-- ---------------------------------------------------------------------
-- The hourly clean-up
-- ---------------------------------------------------------------------

-- Expired sightings keep their location, details and final counts (that's
-- what the accuracy metric uses); only the person-to-sighting links go,
-- along with posting-limit hours that have already ended, and the photos
-- (their rows here, then their files: see "Photos on reports" below).
create or replace function public.purge_expired_links()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  who uuid;
begin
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

  -- Posting hours that are over. Keep this as it is and as the last change
  -- (AUDIT.md, 9.12).
  for who in select id from public.profiles order by id loop
    update public.profiles
    set votes_cast       = votes_cast,
        post_limit_count = case when post_limit_hour < date_trunc('hour', now()) then 0 else post_limit_count end,
        post_limit_hour  = case when post_limit_hour < date_trunc('hour', now()) then null else post_limit_hour end
    where id = who;
  end loop;

  perform public.request_photo_purge();
end;
$$;

commit;

-- All of these should say true.
select
  to_regprocedure('public.purge_disputed_photos()') is not null
    and exists (select 1 from cron.job where jobname = 'purge-disputed-photos') as photos_of_disputed_go,
  not exists (select 1 from information_schema.columns
              where table_schema = 'public'
                and (table_name, column_name) in (('profiles', 'preferred_language'), ('sighting_votes', 'created_at'))) as unused_is_gone,
  has_table_privilege('anon', 'public.sightings', 'select')
    and has_table_privilege('anon', 'public.sighting_photos', 'select')
    and has_table_privilege('authenticated', 'public.sightings', 'insert') as app_can_read_and_post,
  not has_table_privilege('anon', 'public.profiles', 'select')
    and not has_table_privilege('anon', 'public.sighting_reporters', 'select')
    and not has_table_privilege('anon', 'public.sighting_votes', 'select') as visitors_kept_out;
