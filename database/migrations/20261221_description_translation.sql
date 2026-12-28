-- =====================================================================
-- ICEPik migration, December 2026: translate sighting descriptions.
--
-- Run in the SQL Editor of each existing project (real and demo). This
-- transaction is safe to run again. Fresh projects get the same functions
-- from database/icepik_schema.sql. The check below should show three true
-- values without reserving any characters.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Sighting description translation
-- ---------------------------------------------------------------------

-- The server looks up the text in the project that owns the sighting. An
-- RPC keeps the sighting id in the POST body, out of request URLs and logs.
create or replace function public.translation_description(p_sighting_id uuid)
returns text
language sql
stable
security definer set search_path = ''
as $$
  select s.description
  from public.sightings s
  where s.id = p_sighting_id
    and s.expires_at > now()
    and s.description ~ '[^[:space:]]';
$$;

-- Both maps charge the real project's counter. Only the UTC day and its
-- total are stored, with no link to a sighting, language or reader.
create table if not exists public.translation_usage (
  utc_day          date primary key,
  characters_used  integer not null check (characters_used > 0)
);
alter table public.translation_usage enable row level security;   -- and no policies
revoke all on public.translation_usage from public, anon, authenticated, service_role;

-- Reserve before contacting Google. On conflict, Postgres locks the day's
-- row and checks the latest total. FOUND is false if neither the insert
-- nor the update ran, including when the first request exceeds the limit.
create or replace function public.reserve_translation_characters(p_characters integer, p_limit integer)
returns boolean
language plpgsql
volatile
security definer set search_path = ''
as $$
begin
  insert into public.translation_usage as usage (utc_day, characters_used)
  select (statement_timestamp() at time zone 'UTC')::date, p_characters
  where p_characters between 1 and p_limit
  on conflict (utc_day) do update
  set characters_used = usage.characters_used + excluded.characters_used
  where usage.characters_used <= p_limit - excluded.characters_used;
  return found;
end;
$$;

revoke execute on function public.translation_description(uuid) from public, anon, authenticated;
revoke execute on function public.reserve_translation_characters(integer, integer) from public, anon, authenticated;
grant execute on function public.translation_description(uuid) to service_role;
grant execute on function public.reserve_translation_characters(integer, integer) to service_role;

commit;

select
  not has_function_privilege('anon', 'public.reserve_translation_characters(integer,integer)', 'execute') as anon_blocked,
  not has_function_privilege('authenticated', 'public.reserve_translation_characters(integer,integer)', 'execute') as signed_in_blocked,
  has_function_privilege('service_role', 'public.reserve_translation_characters(integer,integer)', 'execute') as server_allowed;
