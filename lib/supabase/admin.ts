import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { supabaseUrl } from "./config";

/**
 * Supabase clients with a SECRET key. They bypass row level security.
 * Restrict imports to the following server modules.
 * - app/actions/recovery.ts for a password reset
 * - app/actions/push.ts for push alerts, including /api/push/renew
 * - app/actions/photos.ts and lib/photo-server.ts for the private photo
 *   bucket, after the database has checked the person's own session
 * - app/api/translate/route.ts for translated descriptions, through two
 *   database functions that only answer for sightings on the map
 * - lib/block-marker.ts for the marker of a block: which dates no longer
 *   count, and that a browser has it
 * Never create a secret-key client anywhere else.
 * Never give a secret key a NEXT_PUBLIC_ name.
 */

/**
 * SUPABASE_SECRET_KEY is set in Vercel's Production environment only, marked
 * Sensitive. Preview deployments don't get it, so there this returns null and
 * the features above are unavailable.
 */
export function createAdminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !secretKey) return null;
  return createClient<Database>(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
