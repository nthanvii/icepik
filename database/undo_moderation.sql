-- =====================================================================
-- Takes back database/migrations/20270102_moderation.sql: the database is then
-- as it was after 20261231_old_sightings.sql.
--
-- Only for the owner, in the SQL editor, and only if the moderation site should
-- go for good. To close it for a while: select moderation.lock();
--
-- First run "select moderation.lock();" and switch the moderation feature off in
-- the app (lib/features.ts). From then on ICEPik's server deletes every marker
-- it sees. Then wait a day, because pages that are still open use the version
-- from before.
--
-- What happens to people and reports:
--   * Every block ends, and nobody waits to be deleted any more. A marker that
--     is already in a browser does nothing without the app's part of it.
--   * A report that is hidden at this moment is deleted, so that it doesn't
--     come back to the map. One without its text and photos stays without them,
--     and its photos are deleted. To bring some back first, use
--     moderation.undo() or the site.
--   * The log, the moderators and both keys in the Vault are deleted.
--
-- It is one transaction (if any statement fails, nothing changes) and safe to
-- run more than once. The last line should say true.
-- =====================================================================

begin;

lock table public.sighting_votes, public.sightings, public.sighting_photos, public.profiles, public.sighting_reporters
  in access exclusive mode;

select cron.unschedule(j.jobname) from cron.job j where j.jobname in ('moderation-due', 'moderation-tidy');

do $$
begin
  if exists (select 1 from pg_attribute where attrelid = 'public.sightings'::regclass and attname = 'hidden' and not attisdropped) then
    delete from public.sightings where hidden = 2;
    delete from public.sighting_photos p using public.sightings s where s.id = p.sighting_id and s.hidden = 1;
  end if;
  if to_regclass('vault.secrets') is not null then
    delete from vault.secrets
    where name in ('icepik_moderation_key', 'icepik_block_marker_key', 'icepik_moderation_messages_url');
  end if;
  if exists (select 1 from pg_publication_tables
             where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'map_removals') then
    alter publication supabase_realtime drop table public.map_removals;
  end if;
end $$;

-- The rules and functions as they were.
drop policy if exists "Anyone can read active sightings" on public.sightings;
create policy "Anyone can read active sightings"
  on public.sightings for select to anon, authenticated
  using (expires_at > now());

drop policy if exists "Anyone can read the photos of active sightings" on public.sighting_photos;
create policy "Anyone can read the photos of active sightings"
  on public.sighting_photos for select to anon, authenticated
  using (
    ready and exists (
      select 1 from public.sightings s
      where s.id = sighting_id
        and s.expires_at > now()
        and s.verification_status <> 'disputed'));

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

  select * into target from public.sightings where id = target_sighting_id;

  if not found then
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

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to delete your account.';
  end if;

  if exists (select 1 from auth.users u
             where u.id = auth.uid() and nullif(u.email, '') is not null)
     and not public.signed_in_with_password_recently() then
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

  -- Locks the sighting, so two photos sent at once get different places.
  perform 1
  from public.sightings s
  join public.sighting_reporters r on r.sighting_id = s.id
  where s.id = target_sighting_id
    and r.reporter_id = auth.uid()
    and s.expires_at > now()
    and s.created_at > now() - interval '10 minutes'
  for update of s;

  if not found then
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

drop trigger if exists after_sighting_pick on public.sightings;
drop trigger if exists after_profile_delete on public.profiles;
drop trigger if exists before_photo_ready on public.sighting_photos;
drop function if exists public.mod_challenge(text, text, text, text, jsonb);
drop function if exists public.mod_login(text, text, text, text, text, text, text, text);
drop function if exists public.mod_alive(text, text);
drop function if exists public.mod_read(text, text, text);
drop function if exists public.mod_act(text, text, text, text, jsonb, text, text, text, text);
drop function if exists public.mod_end(text, text, text, boolean);
drop function if exists public.mod_photo(text, text, text);
drop function if exists public.mod_translate(text, text, text, boolean);
drop function if exists public.mod_translated(text, text, text, timestamptz, boolean, text);
drop function if exists public.blocked_until(public.profiles);
drop function if exists public.lifted_dates();
drop function if exists public.marker_is_set(uuid);
drop table if exists public.map_removals;
drop schema if exists moderation cascade;
alter table public.sightings drop column if exists hidden;

commit;

-- This should say true.
select to_regnamespace('moderation') is null
  and to_regprocedure('public.mod_login(text, text, text, text, text, text, text, text)') is null
  and not exists (select 1 from pg_attribute where attrelid = 'public.sightings'::regclass and attname = 'hidden' and not attisdropped)
  as everything_is_back;
