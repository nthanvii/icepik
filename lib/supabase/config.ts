// Vercel's Supabase integration sets these. Newer projects get a publishable
// key; older ones an anon key. Either works for signing users in.
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// The map works without Supabase, so a missing config turns login off
// instead of breaking the site.
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

// The session cookie's other options: over https it is marked for https only,
// so no browser ever sends the account's keys over plain http. Never a name
// here: see below.
export const sessionCookieOptions = (protocol: string | null) => ({ secure: protocol?.startsWith("https") ?? false });

// The name of the session cookie, supabase-js's own default: with another name
// everyone would be signed out, and an unsaved account can't be recovered.
export const sessionCookieName = () => `sb-${new URL(supabaseUrl!).hostname.split(".")[0]}-auth-token`;
