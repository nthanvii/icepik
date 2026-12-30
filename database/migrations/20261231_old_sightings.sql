-- =====================================================================
-- ICEPik migration, December 2026: old sightings are counted, then deleted.
--
-- For a project that already ran 20261230_database_upkeep.sql. It doesn't
-- need the alerts (20261125) or the translations (20261221). A fresh project
-- doesn't need this file: icepik_schema.sql includes all of it.
--
-- THIS DELETES EVERY SIGHTING THAT HAS LEFT THE MAP, for good. If you want to
-- keep anything from old sightings, take it out first. Test pins are counted
-- like all others, so delete them before.
--
-- It is one transaction (if any statement fails, nothing changes) and safe
-- to run more than once. "deadlock detected" or "lock timeout" means that
-- somebody used the app at that moment, or that something was reading the
-- webhook's table, and that nothing changed: run it again.
-- The app works with the database before and after it. The last lines should all
-- say true. After any earlier file of this folder runs again, run this one again
-- too.
--
-- What it changes:
--   * Until now a sighting stayed in the database after it had left the map,
--     with the exact time it was posted, and only the links to people were
--     deleted. An account keeps the exact time it was made, and many people
--     post right after that. So the times alone could point from an old
--     sighting to the account that had posted it.
--   * Now the clean-up counts the sightings that have left the map, by
--     month and result, in a small table of their own, and deletes them with
--     everything that belongs to them.
--   * The clean-up runs three times an hour instead of once, and so does the one for the
--     photos of a Disputed sighting. So everything is gone within an hour, as the
--     privacy notice says, also when a run starts late or fails.
--   * What was deleted doesn't stay behind in Postgres's samples, and normally
--     not for more than 20 minutes in the table's file, as for the tables that
--     name a person.
--   * The times of posts that Supabase's webhook notes go too, three times an
--     hour.
-- =====================================================================

begin;

-- Stop if the file before this one is missing.
do $$
begin
  if not exists (select 1 from pg_proc p
                 where p.oid = to_regprocedure('public.purge_expired_links()')
                   and p.prosrc like '%deadlock_detected%') then
    raise exception 'Stopped before changing anything: run database/migrations/20261230_database_upkeep.sql first, then this file again.';
  end if;
end $$;

-- Votes and posts sent at this moment wait until the end, and so does reading
-- the map.
lock table public.sighting_votes, public.sightings, public.sighting_photos, public.profiles, public.sighting_reporters
  in access exclusive mode;


-- ---------------------------------------------------------------------
-- The results of old sightings
-- ---------------------------------------------------------------------

-- How the sightings of each month ended: this is what the accuracy metric
-- reads. Nothing in it says where or when a single one was. Only the SQL
-- editor can read it.
create table if not exists public.sighting_results (
  month     date primary key,
  verified  integer not null default 0,
  disputed  integer not null default 0,
  undecided integer not null default 0
);

alter table public.sighting_results enable row level security;
revoke all on public.sighting_results from anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- The clean-up, three times an hour
-- ---------------------------------------------------------------------

-- A sighting that has left the map is counted and deleted, with everything
-- that belongs to it: who posted and voted on it, its translations, and its
-- photos (their rows here, then their files: see "Photos on reports" below).
-- Its exact time could otherwise be held against the time an account was
-- made. Posting-limit hours that have already ended go too.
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

-- With the full hour alone, a sighting that ended a moment after it stayed for
-- an hour and some seconds, or for two hours when a run failed.
select cron.schedule('purge-expired-links', '0,20,40 * * * *', 'select pg_sleep(10); select public.purge_expired_links()');
select cron.schedule('purge-disputed-photos', '0,20,40 * * * *', 'select public.purge_disputed_photos()');

-- The sightings that have already left the map.
select public.purge_expired_links();


-- ---------------------------------------------------------------------
-- Nothing stays behind
-- ---------------------------------------------------------------------

-- Postgres keeps samples of a table's columns, to plan queries with, and they
-- outlive the rows. The map reads the whole table, so it needs none. Setting a
-- column's type again, to the same one, deletes its old samples. For that, the
-- rules and the trigger that name a column have to go for a moment. Old samples
-- of the ids, the counts and the result stay: they are random numbers and small
-- ones, and say nothing about when or where.
drop policy if exists "Anyone can read active sightings" on public.sightings;
drop policy if exists "Anyone can read the photos of active sightings" on public.sighting_photos;
drop trigger if exists after_description_change on public.sightings;

alter table public.sightings
  alter column lat            type double precision,
  alter column lng            type double precision,
  alter column location_label type text,
  alter column category       type public.sighting_category,
  alter column agent_count    type smallint,
  alter column vehicle_count  type smallint,
  alter column description    type text,
  alter column created_at     type timestamptz,
  alter column expires_at     type timestamptz;

create policy "Anyone can read active sightings"
  on public.sightings for select to anon, authenticated
  using (expires_at > now());

create policy "Anyone can read the photos of active sightings"
  on public.sighting_photos for select to anon, authenticated
  using (
    ready and exists (
      select 1 from public.sightings s
      where s.id = sighting_id
        and s.expires_at > now()
        and s.verification_status <> 'disputed'));

do $$
begin
  if to_regprocedure('public.forget_translations()') is not null then
    create trigger after_description_change
      after update of description on public.sightings
      for each row when (old.description is distinct from new.description)
      execute function public.forget_translations();
  end if;
end $$;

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
  alter column verification_status set statistics 0;

-- Written anew three times an hour, like the tables that name a person.
select cron.schedule('rewrite-sightings', '1,21,41 * * * *',
  'set lock_timeout = ''2s''; cluster public.sightings using sightings_pkey');

-- The database webhook that sends the alerts is Supabase's own. It notes the
-- exact time of every call, so of every post, in a table that Supabase never
-- empties. Nothing reads it, and it may not be there: a project without a
-- webhook doesn't have it. The first time, the job also stops Postgres from
-- keeping samples of those times, and deletes the old ones.
select cron.schedule('purge-webhook-times', '1,21,41 * * * *',
  'do $$ declare hooks oid := to_regclass(''supabase_functions.hooks''); begin if has_table_privilege(hooks, ''truncate'') then set local lock_timeout = ''2s''; truncate supabase_functions.hooks; if exists (select 1 from pg_attribute join pg_class c on c.oid = attrelid where attrelid = hooks and attname = ''created_at'' and attstattarget is distinct from 0 and pg_has_role(relowner, ''usage'')) then alter table supabase_functions.hooks alter column created_at type timestamptz, alter column created_at set statistics 0; end if; end if; end $$');

-- Its first run is now. If Supabase doesn't allow it, the last lines say so.
do $$
begin
  execute (select command from cron.job where jobname = 'purge-webhook-times');
end $$;

commit;

-- All of these should say true.
select
  not exists (select 1 from public.sightings where expires_at <= now() - interval '2 hours') as old_sightings_are_gone,
  exists (select 1 from pg_proc where oid = to_regprocedure('public.purge_expired_links()') and prosrc like '%sighting_results%') as clean_up_counts_them,
  not has_table_privilege('anon', 'public.sighting_results', 'select')
    and not has_table_privilege('authenticated', 'public.sighting_results', 'select') as only_you_can_read_the_counts,
  not exists (select 1 from pg_stats where schemaname = 'public' and tablename = 'sightings'
              and attname in ('lat', 'lng', 'location_label', 'description', 'created_at', 'expires_at')) as no_samples_of_time_and_place,
  (select count(*) = 2 from cron.job where jobname in ('purge-expired-links', 'purge-disputed-photos')
     and schedule = '0,20,40 * * * *') as clean_up_runs_three_times_an_hour,
  exists (select 1 from cron.job where jobname = 'rewrite-sightings') as table_will_be_written_anew,
  exists (select 1 from cron.job where jobname = 'purge-webhook-times')
    and coalesce(has_table_privilege(to_regclass('supabase_functions.hooks'), 'truncate'), true)
    and not exists (select 1 from pg_attribute where attrelid = to_regclass('supabase_functions.hooks')
                    and attname = 'created_at' and attstattarget is distinct from 0) as webhook_times_will_go;
