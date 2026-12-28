import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { demoSupabaseUrl, supabaseUrl } from "./config";

/**
 * Supabase clients with a SECRET key. They bypass row level security.
 * Restrict imports to the following server modules.
 * - app/actions/recovery.ts for a password reset
 * - app/actions/push.ts for push alerts, including /api/push/renew
 * - lib/photo-server.ts for the private photo bucket, after the database
 *   has checked the person's own session
 * - app/api/translate/route.ts for translated descriptions, through two
 *   database functions that only answer for sightings on the map
 * Never create a secret-key client anywhere else.
 * Never give a secret key a NEXT_PUBLIC_ name.
 */

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/**
 * The real project. SUPABASE_SECRET_KEY is set in Vercel's Production
 * environment only, marked Sensitive. Preview deployments don't get it, so
 * there this returns null and the features above are unavailable.
 */
export function createAdminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !secretKey) return null;
  return createClient<Database>(supabaseUrl, secretKey, options);
}

/**
 * The demo project at /demo, for its demo-only reset. It is built only from
 * the demo's URL and DEMO_SUPABASE_SECRET_KEY, so it can never reach the real
 * project. As a second guard it returns null when the demo's URL points at
 * the real project's host. DEMO_SUPABASE_SECRET_KEY is server-only, like
 * SUPABASE_SECRET_KEY.
 */
export function createDemoAdminClient() {
  const secretKey = process.env.DEMO_SUPABASE_SECRET_KEY;
  if (!demoSupabaseUrl || !secretKey) return null;
  if (supabaseUrl && new URL(demoSupabaseUrl).host === new URL(supabaseUrl).host) return null;
  return createClient<Database>(demoSupabaseUrl, secretKey, options);
}
