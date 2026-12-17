'use server'

// Photos on reports. The same rules as app/actions/sightings.ts apply here:
// every argument is checked, nothing is logged, errors are codes, and the
// demo flag only picks the demo database.
//
// How a photo is stored (database/icepik_schema.sql, "Photos on reports"):
//   1. The browser sends only its own JPEG copy of the photo (lib/photos.ts).
//      This action checks the bytes and removes any metadata block again
//      (lib/jpeg.ts), so a hand-made request stores no EXIF or GPS either.
//   2. reserve_sighting_photo(), called with the reporter's own session,
//      decides: a saved account at least an hour old, a report this account
//      posted minutes ago, fewer than 3 photos. It returns a random id.
//   3. The photo is stored as <id>.jpg in the private bucket with the secret
//      key, so the object has no owner (no user id), then marked ready.
// How a photo is shown: sighting_photo(), called with the viewer's own
// session, returns the photo's id only while row level security lets the
// viewer read it (the pin is on the map). Only then is the file fetched,
// with the secret key, and returned in the response. The bucket has no
// policies, so nobody else can read it or make a link to it.
//
// Pin ids travel in request bodies (rpc), never in a URL that Supabase logs.
//
// Photos ship switched off (lib/features.ts): then every action here answers
// photosUnavailable and touches neither the database nor the bucket.

import type { PostgrestError } from '@supabase/supabase-js'
import { pickDemo } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient, createDemoAdminClient } from '@/lib/supabase/admin'
import { databaseErrorCode } from '@/lib/errors'
import { cleanJpeg } from '@/lib/jpeg'
import { PHOTO_LIMITS } from '@/lib/photos'
import { featureOn, photosOn } from '@/lib/features'
import type { ActionResult } from './sightings'
import type { Database } from '@/database.types'

type Sighting = Database['public']['Tables']['sightings']['Row']

const BUCKET = 'sighting-photos'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function adminFor(useDemo: boolean) {
  return useDemo ? createDemoAdminClient() : createAdminClient()
}

// Whether photos can be stored and shown here: false where the server has no
// secret key (Vercel's preview deployments).
export async function photosAvailable(demo?: boolean): Promise<boolean> {
  if (!featureOn('photos')) return false
  const useDemo = pickDemo(demo)
  return useDemo !== null && photosOn(useDemo) && adminFor(useDemo) !== null
}

// form: sightingId, photo (the browser's JPEG copy), and demo = "1" on /demo.
// Returns the sighting with its new photo count.
export async function addSightingPhoto(form: FormData): Promise<ActionResult<Sighting>> {
  if (!featureOn('photos')) return { ok: false, code: 'photosUnavailable' }
  if (!(form instanceof FormData)) return { ok: false, code: 'generic' }
  const useDemo = pickDemo(form.get('demo') === '1' ? true : undefined)
  if (useDemo === null) return { ok: false, code: 'noDemo' }
  if (!photosOn(useDemo)) return { ok: false, code: 'photosUnavailable' }
  const admin = adminFor(useDemo)
  if (!admin) return { ok: false, code: 'photosUnavailable' }

  const sightingId = form.get('sightingId')
  const photo = form.get('photo')
  if (typeof sightingId !== 'string' || !UUID.test(sightingId)) return { ok: false, code: 'generic' }
  if (!(photo instanceof Blob) || photo.size > PHOTO_LIMITS.uploadBytes || photo.type !== 'image/jpeg') {
    return { ok: false, code: 'photoInvalid' }
  }
  const jpeg = cleanJpeg(new Uint8Array(await photo.arrayBuffer()))
  if (!jpeg || jpeg.width > PHOTO_LIMITS.longEdge || jpeg.height > PHOTO_LIMITS.longEdge) {
    return { ok: false, code: 'photoInvalid' }
  }

  // The database decides, with the reporter's own session.
  const supabase = await createClient(useDemo)
  const { data: photoId, error } = await supabase.rpc('reserve_sighting_photo', {
    target_sighting_id: sightingId,
    photo_width: jpeg.width,
    photo_height: jpeg.height,
  })
  if (error) return failure(error)
  if (typeof photoId !== 'string' || !UUID.test(photoId)) return { ok: false, code: 'generic' }

  const stored = await admin.storage.from(BUCKET).upload(`${photoId}.jpg`, jpeg.bytes, {
    contentType: 'image/jpeg',
    cacheControl: '0',
    upsert: false,
  })
  if (stored.error) {
    await admin.rpc('photo_upload_failed', { p_photo_id: photoId })
    return { ok: false, code: 'generic' }
  }
  const { data, error: readyError } = await admin.rpc('photo_uploaded', { p_photo_id: photoId })
  if (readyError || !data) return { ok: false, code: 'generic' }
  return { ok: true, data }
}

export type SightingPhoto = { bytes: Uint8Array; width: number; height: number }

// One photo of a pin on the map (position 1 to 3), or photoGone when it can't
// be seen any more.
export async function loadSightingPhoto(
  input: { sightingId: string; position: number },
  demo?: boolean,
): Promise<ActionResult<SightingPhoto>> {
  if (!featureOn('photos')) return { ok: false, code: 'photosUnavailable' }
  const useDemo = pickDemo(demo)
  if (useDemo === null) return { ok: false, code: 'noDemo' }
  if (!photosOn(useDemo)) return { ok: false, code: 'photosUnavailable' }
  const admin = adminFor(useDemo)
  if (!admin) return { ok: false, code: 'photosUnavailable' }
  if (typeof input !== 'object' || input === null) return { ok: false, code: 'generic' }
  const { sightingId, position } = input
  if (!UUID.test(String(sightingId)) || !Number.isInteger(position) || position < 1 || position > PHOTO_LIMITS.count) {
    return { ok: false, code: 'generic' }
  }

  // Row level security, with the viewer's own session: only while the pin is
  // on the map.
  const supabase = await createClient(useDemo)
  const { data: rows, error } = await supabase.rpc('sighting_photo', {
    target_sighting_id: sightingId,
    photo_position: position,
  })
  if (error) return failure(error)
  const row = rows?.[0]
  if (!row) return { ok: false, code: 'photoGone' }

  const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(`${row.id}.jpg`)
  if (downloadError || !file) return { ok: false, code: 'photoGone' }
  return { ok: true, data: { bytes: new Uint8Array(await file.arrayBuffer()), width: row.width, height: row.height } }
}

function failure(error: PostgrestError): ActionResult<never> {
  if (error.code === 'P0001') return { ok: false, code: databaseErrorCode(error) }
  if (error.code === '42501') return { ok: false, code: 'sessionExpired' }
  return { ok: false, code: 'generic' }
}
