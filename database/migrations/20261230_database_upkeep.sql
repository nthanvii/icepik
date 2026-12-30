-- =====================================================================
-- ICEPik migration, December 2026: what is deleted is really gone, and
-- nothing in the app gets in the way of the hourly clean-up.
--
-- For a project that already ran 20261229_database_fixes.sql. It doesn't
-- need the alerts (20261125) or the translations (20261221). A fresh project
-- doesn't need this file: icepik_schema.sql includes all of it.
--
-- It is one transaction (if any statement fails, nothing changes) and safe
-- to run more than once. The app works with the database before and after
-- it. The last lines should all say true. After any earlier file of this
-- folder runs again, run this one again too.
--
-- What it changes:
--   * The hourly clean-up no longer collides with accounts or sightings that
--     are deleted at the same moment, and slow requests don't keep it away.
--     Nor can a vote of the last moment bring back a sighting whose links are
--     already gone.
--   * Postgres keeps no samples of who posted, who voted and which map
--     squares have alerts, and three times an hour these tables and the
--     accounts are written anew, in the order of their ids. So what was
--     deleted doesn't stay behind in the statistics, the tables' files or the
--     order.
--   * A vote adds one to a count or takes one away, instead of counting all
--     votes again. So the vote of a deleted account stays in the count until
--     the sighting leaves the map.
--   * A number before North, South, East or West stays only if it ends in 00
--     or 50, as the names of numbered streets do: "200 South" stays, and
--     "614 South" becomes "South".
--   * The browser roles have only the rights the app needs on the five tables
--     that people read or write.
-- =====================================================================

begin;

-- Stop if the file before this one is missing.
do $$
begin
  if to_regprocedure('public.purge_disputed_photos()') is null
     or not exists (select 1 from pg_proc p
                    where p.oid = to_regprocedure('public.purge_expired_links()')
                      and p.prosrc like '%votes_cast%') then
    raise exception 'Stopped before changing anything: run database/migrations/20261229_database_fixes.sql first, then this file again.';
  end if;
end $$;

-- Votes and posts sent at this moment wait until the end.
lock table public.sighting_votes, public.sightings, public.sighting_photos, public.profiles, public.sighting_reporters
  in access exclusive mode;


-- ---------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------

-- The rights the app needs, and no others: Supabase used to give the two
-- browser roles every right on a new table by itself. Row level security
-- still decides which rows. Visitors (anon) have none on the three private
-- tables.
revoke all on public.sightings, public.sighting_photos, public.profiles, public.sighting_reporters, public.sighting_votes from anon, authenticated;
grant select on public.sightings, public.sighting_photos to anon, authenticated;
grant insert on public.sightings to authenticated;
grant select on public.profiles, public.sighting_reporters, public.sighting_votes to authenticated;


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
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- Votes
-- ---------------------------------------------------------------------

-- Add a new vote to the confirm/dispute totals, or move a switched one from
-- one total to the other. Never count the votes again: the vote of a deleted
-- account stays in the total, and a total that dropped at the next vote would
-- show where that person had voted (AUDIT.md, 9.6).
-- Counts only change while the sighting is active, so its final result stays.
-- Each person's first vote on a sighting, if it's a confirmation, also keeps
-- the sighting on the map for at least 2 more hours. Switching a vote later
-- (dispute to confirm or back) doesn't.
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

-- Every request that was sent while a sighting was still on the map is over
-- 10 seconds later (none may take more than 8). So wait that long before
-- looking: a vote of the last moment can still keep its sighting on the map,
-- and that must not come after its links are gone. now() stays the time at
-- which the job began.
select cron.schedule('purge-expired-links', '0 * * * *', 'select pg_sleep(10); select public.purge_expired_links()');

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


-- ---------------------------------------------------------------------
-- Nothing stays behind
-- ---------------------------------------------------------------------

-- Postgres keeps samples of a table's columns, to plan queries with, and they
-- outlive the rows. These tables are read by their keys, so they need none.
-- "set statistics 0" stops new samples, and giving a column its own type
-- again removes the old ones. A column that a policy names can't be given a
-- type, so the two policies go and come back.
drop policy if exists "Users can see the sightings they posted" on public.sighting_reporters;
drop policy if exists "Users can see their own votes" on public.sighting_votes;

alter table public.sighting_reporters
  alter column sighting_id type uuid,
  alter column reporter_id type uuid,
  alter column sighting_id set statistics 0,
  alter column reporter_id set statistics 0;

alter table public.sighting_votes
  alter column sighting_id type uuid,
  alter column voter_id    type uuid,
  alter column vote        type public.vote_type,
  alter column sighting_id set statistics 0,
  alter column voter_id    set statistics 0,
  alter column vote        set statistics 0;

create policy "Users can see the sightings they posted"
  on public.sighting_reporters for select
  to authenticated
  using ((select auth.uid()) = reporter_id);

create policy "Users can see their own votes"
  on public.sighting_votes for select
  to authenticated
  using ((select auth.uid()) = voter_id);

-- A minute after the clean-up, and twice more in the hour, write the tables
-- that name a person anew, in the order of their ids. Deleted rows are then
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

-- The same for the map squares with alerts, where the project has them. Each
-- row is also written again by the clean-up, all in one step: nothing in the
-- row may show the moment it was last renewed, because an account is used at
-- that same moment.
do $$
begin
  if to_regclass('public.push_subscriptions') is null then
    return;
  end if;

  alter table public.push_subscriptions
    alter column endpoint    type text,
    alter column p256dh      type text,
    alter column auth        type text,
    alter column cells       type bigint[],
    alter column secret_hash type bytea,
    alter column endpoint    set statistics 0,
    alter column p256dh      set statistics 0,
    alter column auth        set statistics 0,
    alter column cells       set statistics 0,
    alter column secret_hash set statistics 0;

  perform cron.schedule('renew-push-subscriptions', '0 * * * *',
    'lock table public.push_subscriptions in share row exclusive mode; update public.push_subscriptions set expires_on = expires_on');
  perform cron.schedule('rewrite-push-subscriptions', '1,21,41 * * * *',
    'set lock_timeout = ''2s''; cluster public.push_subscriptions using push_subscriptions_pkey');
end $$;

commit;

-- All of these should say true.
select
  exists (select 1 from pg_proc where oid = to_regprocedure('public.purge_expired_links()') and prosrc like '%deadlock_detected%') as clean_up_tries_again,
  not exists (select 1 from pg_stats where schemaname = 'public' and tablename in ('sighting_votes', 'sighting_reporters')) as no_samples_kept,
  (select count(*) from cron.job where jobname in ('rewrite-votes', 'rewrite-reporters', 'rewrite-profiles')) = 3 as tables_written_anew,
  not has_table_privilege('authenticated', 'public.sighting_votes', 'insert, update, delete, truncate')
    and has_table_privilege('authenticated', 'public.sighting_votes', 'select')
    and has_table_privilege('authenticated', 'public.sightings', 'insert')
    and has_table_privilege('anon', 'public.sightings', 'select') as only_the_needed_rights,
  -- The clean-up waits 10 seconds for requests that are still under way. This
  -- is only enough while Supabase stops a request after 8.
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) as visitor
    where coalesce((
      select extract(epoch from split_part(setting, '=', 2)::interval)
      from pg_roles, unnest(rolconfig) as setting
      where rolname in (visitor, 'authenticator') and setting like 'statement_timeout=%'
      order by rolname <> visitor
      limit 1), 0) not between 1 and 9) as requests_end_in_time,
  -- This file changes nothing about GraphQL. ICEPik doesn't use it, and a way
  -- into the database that nobody needs is better closed.
  not exists (select 1 from pg_extension where extname = 'pg_graphql') as graphql_is_off;
