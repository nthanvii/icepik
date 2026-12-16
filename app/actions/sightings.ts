'use server'

// Posting, voting and deleting run here, on Vercel, instead of in the browser.
// Supabase then logs Vercel's IP address for these requests instead of the
// user's. Its logs still record the user id from the session token, so while
// it keeps them they can match these requests to the same user's browser
// requests, which do carry their IP. See the known gaps in the handoff doc.
//
// Rules for this file:
// - Anyone can call these actions directly with any input, not just through
//   our UI. TypeScript types aren't checked at runtime, so every argument is
//   checked here before it reaches the database.
// - Build each database row field by field. Never pass client input straight
//   into a query, or callers could set fields they shouldn't.
// - Never accept a user id from the caller. The database takes the user from
//   the session cookie.
// - Never console.log the input. Vercel keeps runtime logs, and the input holds
//   coordinates and pin ids.
// - Return errors as values: codes (lib/errors.ts), which the screen shows in
//   the reader's language. Next.js hides the message of a thrown error in
//   production. The database's own messages map to codes by their text.
//
// Usage from a client component:
//   const result = await voteOnSighting({ sightingId, vote: 'confirm', myLat, myLng })
//   if (!result.ok) showMessage(t(errorKey(result.code)))
//
// The demo at /demo passes demo = true as the last argument. That only picks
// the demo database (its own project, with looser rules); anything else
// means the real one. The demo database decides what is allowed, as the real
// one does, so a caller who sets the flag gains nothing on the real map.

import type { PostgrestError } from '@supabase/supabase-js'
import { pickDemo } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'
import { inServiceArea } from '@/lib/service-area'
import { databaseErrorCode, type ErrorCode } from '@/lib/errors'
import type { Database } from '@/database.types'

type Sighting = Database['public']['Tables']['sightings']['Row']
type Category = Database['public']['Enums']['sighting_category']
type Vote = Database['public']['Enums']['vote_type']

export type ActionResult<T> = { ok: true; data: T } | { ok: false; code: ErrorCode }

export type NewSighting = {
  lat: number
  lng: number
  category: Category
  agentCount?: number | null
  vehicleCount?: number | null
  locationLabel?: string | null
  description?: string | null
}

const CATEGORIES: readonly Category[] = ['patrol', 'vehicle', 'checkpoint', 'raid', 'other']
const VOTES: readonly Vote[] = ['confirm', 'dispute']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// pickDemo() (lib/supabase/config.ts): true for the demo database, false for
// the real one, null if the demo was asked for but isn't set up.

export async function postSighting(
  input: NewSighting,
  demo?: boolean,
): Promise<ActionResult<Sighting>> {
  const useDemo = pickDemo(demo)
  if (useDemo === null) return { ok: false, code: 'noDemo' }
  const problem = checkNewSighting(input)
  if (problem) return { ok: false, code: problem }

  const supabase = await createClient(useDemo)
  const { data, error } = await supabase
    .from('sightings')
    .insert({
      lat: input.lat,
      lng: input.lng,
      category: input.category,
      agent_count: input.agentCount ?? null,
      vehicle_count: input.vehicleCount ?? null,
      location_label: input.locationLabel?.trim() || null,
      description: tidyLines(input.description) || null,
    })
    .select()
    .single()

  return error ? failure(error) : { ok: true, data }
}

// Details keep their line breaks (the card shows them), but not a run of
// empty lines, spaces at a line's end, or Windows line endings.
function tidyLines(text: string | null | undefined) {
  return (text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function voteOnSighting(
  input: {
    sightingId: string
    vote: Vote
    // The demo votes from anywhere and sends no location.
    myLat: number | null
    myLng: number | null
  },
  demo?: boolean,
): Promise<ActionResult<Sighting>> {
  const useDemo = pickDemo(demo)
  if (useDemo === null) return { ok: false, code: 'noDemo' }
  if (!isRecord(input)) return { ok: false, code: 'generic' }
  const located = isInRange(input.myLat, -90, 90) && isInRange(input.myLng, -180, 180)
  if (!located && !useDemo) {
    return { ok: false, code: 'voteNeedsLocation' }
  }
  if (!UUID.test(String(input.sightingId)) || !VOTES.includes(input.vote)) {
    return { ok: false, code: 'generic' }
  }

  const supabase = await createClient(useDemo)
  const { data, error } = await supabase.rpc('vote_on_sighting', {
    target_sighting_id: input.sightingId,
    my_vote: input.vote,
    // The demo app sends no location (null); the demo database ignores it.
    my_lat: (located ? input.myLat : null) as number,
    my_lng: (located ? input.myLng : null) as number,
  })

  return error ? failure(error) : { ok: true, data }
}

export async function deleteSighting(
  sightingId: string,
  demo?: boolean,
): Promise<ActionResult<null>> {
  const useDemo = pickDemo(demo)
  if (useDemo === null) return { ok: false, code: 'noDemo' }
  if (!UUID.test(String(sightingId))) return { ok: false, code: 'generic' }

  const supabase = await createClient(useDemo)
  const { error } = await supabase.rpc('delete_my_sighting', { target_sighting_id: sightingId })

  return error ? failure(error) : { ok: true, data: null }
}

// Server actions are public endpoints, so check the input even though the
// database enforces the same rules.
function checkNewSighting(input: unknown): ErrorCode | null {
  if (!isRecord(input)) return 'generic'
  if (!isInRange(input.lat, -90, 90) || !isInRange(input.lng, -180, 180)) {
    return 'pickSpot'
  }
  // Only where ICE works (lib/service-area.ts), as the map allows.
  if (!inServiceArea({ lat: input.lat, lng: input.lng })) return 'outsideServiceArea'
  if (!CATEGORIES.includes(input.category as Category)) return 'chooseCategory'
  if (!isCount(input.agentCount) || !isCount(input.vehicleCount)) {
    return 'countsRange'
  }
  if (!isOptionalText(input.locationLabel, 120)) return 'labelTooLong'
  if (!isOptionalText(input.description, 280)) return 'descriptionTooLong'
  return null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOptionalText(value: unknown, maxLength: number): boolean {
  return value == null || (typeof value === 'string' && value.length <= maxLength)
}

function isInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function isCount(value: unknown): boolean {
  return value == null || (Number.isInteger(value) && isInRange(value, 0, 99))
}

function failure(error: PostgrestError): ActionResult<never> {
  // P0001 = a message from ICEPik's own database checks: its code.
  if (error.code === 'P0001') return { ok: false, code: databaseErrorCode(error) }
  // 42501 = no session: the function's permission check or row-level
  // security refused it, usually because the session cookie expired.
  if (error.code === '42501') return { ok: false, code: 'sessionExpired' }
  return { ok: false, code: 'generic' }
}
