-- =====================================================================
-- ICEPik migration, December 2026: photos on reports.
--
-- For a project that already runs database/icepik_schema.sql from before
-- this date (the real project, and the demo project before
-- database/icepik_demo_changes.sql is run again). A fresh project doesn't
-- need it: icepik_schema.sql includes all of this.
-- It runs as one transaction (if any statement fails, nothing changes) and
-- is safe to run more than once; then run 20261229_database_fixes.sql again,
-- which replaces some of the same functions. See "Photos on reports" in
-- docs/database-handoff.md for the steps around it (the Edge Function and
-- its two Vault secrets).
--
-- What it adds:
--   * sightings.photo_count: how many photos a pin has (0 to 3).
--   * sighting_photos: one row per photo (no user id, no time). Anyone can
--     read the rows of a pin that is on the map and not Disputed; nobody
--     writes them except the functions below.
--   * reserve_sighting_photo(): the database's own check, with the
--     reporter's session, before a photo is stored: a saved account, saved
--     at least an hour ago; a report this account posted in the last 10
--     minutes and that is still on the map; at most 3 photos.
--   * The private Storage bucket "sighting-photos". It has no policies:
--     only the server's secret key can read or write it, so nobody can
--     download, list or make a link to a photo. The server shows a photo
--     only after sighting_photo() (row level security, the viewer's
--     session) says the pin is still on the map.
--   * The hourly cleanup (purge_expired_links) also deletes the photo rows
--     of expired pins and asks the purge-photos Edge Function to delete the
--     files nothing points to any more. Deleting an account deletes the
--     photos of its active reports first.
-- =====================================================================

begin;

create extension if not exists pg_net;

-- Stop if a policy on storage.objects could already let the browser roles
-- into every bucket (one that doesn't name a bucket).
do $$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and coalesce(qual, '') not like '%bucket_id%'
      and coalesce(with_check, '') not like '%bucket_id%'
  ) then
    raise exception 'Stopped before changing anything: a policy on storage.objects doesn''t name a bucket, so it could open the photo bucket to everyone. Remove it or limit it to its own bucket, then run this file again.';
  end if;
end $$;


-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

alter table public.sightings
  add column if not exists photo_count smallint not null default 0
    check (photo_count between 0 and 3);

-- One row per photo. Its id is also the stored file's name (<id>.jpg). No
-- user id and no time: who added it is in sighting_reporters, which the
-- hourly cleanup empties, and when is the sighting's own created_at.
create table if not exists public.sighting_photos (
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

drop policy if exists "Anyone can read the photos of active sightings" on public.sighting_photos;
create policy "Anyone can read the photos of active sightings"
  on public.sighting_photos for select to anon, authenticated
  using (
    ready and exists (
      select 1 from public.sightings s
      where s.id = sighting_id
        and s.expires_at > now()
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

-- New sightings start with no photos (as in icepik_schema.sql, with the
-- one added line marked below).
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
  -- and '1200 block of N Broad St' are left alone. The app should still
  -- build the label from the rounded point, using street names only.
  new.location_label := nullif(btrim(regexp_replace(
    new.location_label, '^\s*\d+(-\d+)?[a-z]?\s+(?!block\y)', '', 'i')), '');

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
  new.photo_count   := 0;   -- photos
  return new;
end;
$$;

-- Keep sightings.photo_count equal to the number of ready photos, while the
-- sighting is on the map (like the vote counts, it freezes after that).
create or replace function public.refresh_photo_count()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  target_id uuid;
begin
  for target_id in
    select distinct x
    from unnest(array[old.sighting_id, new.sighting_id]) as x
    where x is not null
  loop
    update public.sightings s
    set photo_count = (select count(*) from public.sighting_photos p
                       where p.sighting_id = target_id and p.ready)
    where s.id = target_id
      and s.expires_at > now();
  end loop;
  return null;
end;
$$;

drop trigger if exists after_photo_change on public.sighting_photos;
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

-- Server only (secret key), after the file is stored: the photo can be
-- seen. Returns the sighting with its new photo count.
create or replace function public.photo_uploaded(p_photo_id uuid)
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
create or replace function public.photo_upload_failed(p_photo_id uuid)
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
create or replace function public.sighting_photo(target_sighting_id uuid, photo_position integer)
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
-- photo of a pin on the map points to (the pin expired or was deleted, or
-- an upload never finished), at most 1000 at a time.
create or replace function public.photos_to_delete()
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
create or replace function public.request_photo_purge()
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

-- The hourly cleanup, as in icepik_schema.sql: who posted and voted on
-- expired sightings, ended posting-limit hours, and now photos.
create or replace function public.purge_expired_links()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.sighting_votes v
  using public.sightings s
  where s.id = v.sighting_id and s.expires_at <= now();

  delete from public.sighting_reporters r
  using public.sightings s
  where s.id = r.sighting_id and s.expires_at <= now();

  update public.profiles
  set post_limit_hour = null, post_limit_count = 0
  where post_limit_hour < date_trunc('hour', now());

  -- Photos of expired pins, and places reserved for uploads that never
  -- finished. They could no longer be seen; now their rows go, and then
  -- their files.
  delete from public.sighting_photos p
  using public.sightings s
  where s.id = p.sighting_id
    and (s.expires_at <= now()
         or (not p.ready and s.created_at <= now() - interval '20 minutes'));

  perform public.request_photo_purge();
end;
$$;

-- Deleting an account, as in icepik_schema.sql, now first deletes the
-- photos of its active reports (the reports themselves stay).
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

  delete from public.sighting_photos p
  using public.sighting_reporters r
  where r.sighting_id = p.sighting_id
    and r.reporter_id = auth.uid();

  delete from auth.users where id = auth.uid();
end;
$$;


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
revoke execute on function public.purge_expired_links() from public, anon, authenticated;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

commit;
