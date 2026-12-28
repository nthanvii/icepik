-- =====================================================================
-- ICEPik migration, December 2026: translate sighting descriptions.
--
-- Run in the SQL Editor of the real project, before the app's button is
-- switched on (docs/database-handoff.md, "Owner steps for translation").
-- It is one transaction and safe to run again. A fresh project gets the
-- same from database/icepik_schema.sql. The demo project doesn't need it.
--
-- The check at the end should show three true values. It asks for nothing
-- to be translated.
-- =====================================================================

begin;

-- An earlier draft of this file made these two.
drop function if exists public.translation_description(uuid);
drop function if exists public.reserve_translation_characters(integer, integer);

-- ---------------------------------------------------------------------
-- Sighting description translation ("Translate with Google")
-- ---------------------------------------------------------------------

-- Each description is translated once per language and kept while the
-- sighting is on the map, so more readers, or the same one again, cost
-- nothing more. Nothing here says who asked. asked_at is set only while
-- Google is being asked. A finished row has none, and no text either if
-- the description was already in that language.
create table if not exists public.sighting_translations (
  sighting_id  uuid not null references public.sightings (id) on delete cascade,
  language     text not null check (language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
  translated   text check (char_length(translated) <= 4000),
  asked_at     timestamptz default now(),
  primary key (sighting_id, language)
);
alter table public.sighting_translations enable row level security;   -- and no policies
revoke all on public.sighting_translations from public, anon, authenticated, service_role;

-- What Google was sent, as one total per UTC day.
create table if not exists public.translation_usage (
  utc_day          date primary key,
  characters_used  integer not null check (characters_used > 0)
);
alter table public.translation_usage enable row level security;   -- and no policies
revoke all on public.translation_usage from public, anon, authenticated, service_role;

-- Nobody can edit a sighting in the app. If the owner takes something out of
-- a description by hand, its translations go at the same moment.
create or replace function public.forget_translations()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.sighting_translations t where t.sighting_id = new.id;
  return null;
end;
$$;

create or replace trigger after_description_change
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

-- Keeps Google's answer (p_translated null: already in that language), or,
-- if there was none, lets the next reader ask again. p_ticket is the one
-- start_translation() gave, so an answer that comes after someone else has
-- taken over, or after the description has changed, is dropped.
create or replace function public.finish_translation(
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

revoke execute on function public.forget_translations() from public, anon, authenticated;
revoke execute on function public.start_translation(uuid, text, integer) from public, anon, authenticated;
revoke execute on function public.finish_translation(uuid, text, timestamptz, boolean, text) from public, anon, authenticated;
grant execute on function public.start_translation(uuid, text, integer) to service_role;
grant execute on function public.finish_translation(uuid, text, timestamptz, boolean, text) to service_role;

-- The hourly cleanup, as in icepik_schema.sql, now also deletes the
-- translations of descriptions that are off the map.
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

  -- Translations of descriptions that are off the map.
  delete from public.sighting_translations t
  using public.sightings s
  where s.id = t.sighting_id and s.expires_at <= now();

  perform public.request_photo_purge();
end;
$$;

revoke execute on function public.purge_expired_links() from public, anon, authenticated;

commit;

select
  not has_function_privilege('anon', 'public.start_translation(uuid,text,integer)', 'execute') as anon_blocked,
  not has_function_privilege('authenticated', 'public.start_translation(uuid,text,integer)', 'execute') as signed_in_blocked,
  has_function_privilege('service_role', 'public.start_translation(uuid,text,integer)', 'execute') as server_allowed;
