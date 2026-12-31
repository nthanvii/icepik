// Stand-in for Supabase, for local UI checks only: fixture sightings over
// plain HTTP, accounts and the recovery-key functions. Nothing here is a real
// key or a real account.
//
//   node scripts/mock-supabase.mjs            (port 54321, 8 sightings)
//   MOCK_COUNT=10 node scripts/mock-supabase.mjs   (adds a cluster)
//
// Build and start the app against it with
//   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon-key NEXT_PUBLIC_TURNSTILE_SITE_KEY=
// and, for the password reset, start it with SUPABASE_SECRET_KEY=test-secret-key:
// the fake secret key this stand-in accepts for its server-only calls.
//
// Accounts, as Supabase Auth and database/icepik_schema.sql behave:
// - each anonymous sign-up is its own account, with its own session;
// - saving (PUT /auth/v1/user) adds a username@icepik.invalid login ID and a
//   password: usernames follow the database's rule, a taken one answers
//   email_exists, a password under 15 characters weak_password;
// - a password sign-in starts a new session; a wrong password answers
//   invalid_credentials; signing out ends that session;
// - create_recovery_key works only for a saved account, within 10 minutes
//   of a password sign-in, from a session that still exists; it returns a
//   new key (8 groups of 4) and keeps only its SHA-256 hash;
// - has_recovery_key; and, with the secret key only, check_recovery_key
//   (dashes, spaces and capitals in the key don't matter, as in the SQL) and
//   replace_recovery_key;
// - delete_my_account deletes the account and its sessions (not its posts);
// - the admin API (secret key): list accounts, and set a password, which
//   ends every session of that account.
// Push alerts, as database/icepik_schema.sql, with the secret key only (any
// other caller gets permission denied): push_create, push_update and
// push_delete, in memory, with the SQL's results and errors (push_invalid,
// push_endpoint_taken, a table check's 23514). Only the device secret's
// SHA-256 is kept.
// The alert sender's shared VAPID tokens (push_vapid_tokens), in memory, as
// the same file: push_vapid_put stores or replaces the token of a push
// service's origin (push_invalid for an expiry that is missing, past or more
// than 24 hours ahead; a table check's 23514 for a bad origin, public key,
// subject or header), and push_vapid_get returns it only for the same
// public key and subject with at least 15 minutes left, else null. Both take
// the secret key in apikey, with no Authorization header (as the Edge
// Function sends it) or with "Bearer <secret key>" (as supabase-js does);
// any other caller gets permission denied.
// Photos on reports, as database/migrations/20261217_sighting_photos.sql:
// - posting a sighting (POST /rest/v1/sightings) stores it with who posted
//   it, and sighting_reporters lists the signed-in account's own posts;
//   delete_my_sighting deletes one of them;
// - a saved account's email_confirmed_at is when it was saved;
// - reserve_sighting_photo refuses an anonymous account, one saved less than
//   an hour ago, someone else's or an older report (10 minutes) and a 4th
//   photo, with the SQL's messages; photo_uploaded, photo_upload_failed and
//   photos_to_delete take the secret key only; sighting_photo returns a
//   ready photo of a pin on the map that isn't Disputed;
// - Storage: the private bucket sighting-photos, upload, download and bulk
//   delete with the secret key only (anyone else: not found), as it has no
//   policies.
// POST /__mock/age makes every account an hour older ({ username }: only
// that one); POST /__mock/expire
// expires every posted sighting (or { id }); POST /__mock/purge runs the
// hourly cleanup's photo and translation parts and deletes the files nothing
// points to.
// GET /__mock/photos lists stored files as { name, bytes, markers, width,
// height } (the JPEG markers up to the image data, never the bytes).
// GET /__mock/requests lists the requests this project received (method,
// path, query, whether they used the secret key in both apikey and
// Authorization, and how many bytes the answer had: never a body or a
// header).
// POST /__mock/requests clears that list.
// GET /__mock/translation returns { used, kept }: the characters counted today
// and, by "sighting id|language", whether a translation is kept or Google is
// still being asked (never a text). POST /__mock/translation { used } sets
// today's count, { asked } makes every request under way that many
// milliseconds older, { describe: { "sighting id": text } } changes a
// description by hand, and { trouble: { "sighting id": how } } breaks a
// sighting's translations: how names the function that never answers, or is
// "error". MOCK_TRANSLATION=1 gives every fixture its own
// description, except the second, which has none.
// POST /__mock/renewals says how the next session renewals are answered:
// { answer: "503" } as while Supabase Auth is down, { answer: "429" } as while
// it has too much to do, { answer: "409" } as when several ask at once and wait
// too long for each other, { answer: "403" } with a web page, as from something
// between the browser and Supabase, { answer: "none" } never, any other answer
// is the code of a refusal ({ answer: "session_expired" }),
// { wait: 1500 } that many milliseconds late, {} as usual again.
// Moderation, as database/migrations/20270102_moderation.sql (the site's own
// functions aren't here: scripts/moderation-flows.mjs uses a real Postgres):
// - a profile request that asks for blocked_until gets the account's own
//   numbers and those 56 characters. The marker in them is signed with
//   BLOCK_MARKER_KEY, the same made-up key that the app is started with;
// - a blocked account's posts, votes and photos get the SQL's refusals;
// - a hidden sighting (2) is in no list, one without its text (1) has none;
// - lifted_dates and marker_is_set take the secret key only.
// POST /__mock/block { id, until, wait } blocks that account for the browsers
// signed in now; wait: it waits to be deleted. { id, lift: true } lifts it. lifted_dates always answers with the
// date in 9 days. POST /__mock/hide { id, level } hides a sighting
// (2), takes off its text (1) or brings it back (0). GET /__mock/block returns
// { marked }: how often marker_is_set fit a browser of such an account.
// GET /__mock/push lists the push subscriptions as { id, cells } only (never
// an endpoint, key or secret hash), for scripts/alerts-flows.mjs to see what
// the server would alert for; POST /__mock/push deletes them all, as the
// daily cleanup does to expired rows.
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import http from "node:http";

const PORT = Number(process.env.MOCK_PORT || 54321);
// Votes cast against this server: sighting id -> { confirm, dispute }.
const votes = new Map();
const now = Date.now();
// Ages are counted from each request, so "posted N minutes ago" (and so the
// width of that text) is the same however long the server has run.
let clock = now;
const iso = (ms) => new Date(ms).toISOString();
const C = [39.9526, -75.1652];
const base = (i, o) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  agent_count: 2,
  vehicle_count: 1,
  category: "patrol",
  confirm_count: 0,
  dispute_count: 0,
  created_at: iso(clock - i * 7 * 60000),
  description: "Fixture sighting",
  expires_at: iso(clock + 6 * 3600000),
  lat: C[0],
  lng: C[1],
  location_label: `Fixture street ${i}`,
  verification_score: null,
  verification_status: "unverified",
  photo_count: 0,
  hidden: 0,
  ...o,
});
const N = Number(process.env.MOCK_COUNT || 8);
const spots = [
  [39.9526, -75.1652, "verified", "Market Street & 15th"],
  [39.958, -75.158, "unverified", "Spring Garden Street"],
  [39.945, -75.155, "disputed", "South 9th Street"],
  [39.962, -75.172, "unverified", "Fairmount Avenue"],
  [39.94, -75.175, "verified", "Washington Avenue"],
  [39.95, -75.145, "unverified", "Chestnut Street & 3rd"],
  [39.97, -75.15, "disputed", "Girard Avenue"],
  [39.935, -75.16, "unverified", "Passyunk Avenue"],
  [39.9528, -75.1648, "unverified", "Market Street & 15th (2)"],
  [39.948, -75.19, "unverified", "University City"],
];
// The database's rule for the status (icepik_schema.sql).
const statusFor = (c, d, fallback) =>
  !c && !d
    ? fallback
    : c >= 2 && c >= 2 * d ? "verified" : d >= 2 && d > c ? "disputed" : "unverified";
const rows = () =>
  spots.slice(0, N).map(([lat, lng, s, label], i) => {
    const id = `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;
    const v = votes.get(id) ?? { confirm: 0, dispute: 0 };
    return base(i + 1, {
      lat,
      lng,
      location_label: label,
      ...(process.env.MOCK_TRANSLATION === "1" && {
        description: i === 1 ? null : `Map fixture ${i} 🌎`,
      }),
      photo_count: i === FIXTURE_WITH_PHOTOS - 1 ? FIXTURE_PHOTOS.length : 0,
      confirm_count: v.confirm,
      dispute_count: v.dispute,
      verification_status: statusFor(v.confirm, v.dispute, s),
    });
  });
const distanceM = (a, b, c, d) => {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
};
const readBody = (req) =>
  new Promise((resolve) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => {
      try {
        resolve(JSON.parse(data || "{}"));
      } catch {
        resolve({});
      }
    });
  });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const SECRET_KEY = process.env.MOCK_SECRET_KEY || "test-secret-key";
const LOGIN_DOMAIN = "@icepik.invalid";
const TEN_MINUTES = 10 * 60 * 1000;

// Accounts by id, and sessions by access token (and by refresh token).
const users = new Map();
const sessions = new Map();
const refreshTokens = new Map();
// The requests this project received: method, path and whether the secret
// key was used. Never bodies or headers.
let requests = [];

const userJson = (u) => ({
  id: u.id,
  aud: "authenticated",
  role: "authenticated",
  email: u.email ?? "",
  is_anonymous: u.email === null,
  app_metadata: {},
  user_metadata: {},
  identities: [],
  created_at: u.createdAt,
  email_confirmed_at: u.savedAt ?? null,
});

// A login, and its renewals: over once it was logged out. passwordAt: when a
// password was given. renewed: the last renewal.
const newLogin = (password) => ({ id: randomUUID(), passwordAt: password ? Date.now() : null, over: false, latest: null, renewed: 0 });

function newSession(u, password, login = newLogin(password)) {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const access = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: u.id,
    role: "authenticated",
    aud: "authenticated",
    exp,
    session_id: login.id,
    is_anonymous: u.email === null,
    amr: [{ method: password ? "password" : "anonymous", timestamp: Math.floor(Date.now() / 1000) }],
    iss: `http://127.0.0.1:${PORT}/auth/v1`,
  })}.sig`;
  const refresh = randomBytes(12).toString("hex");
  const s = { userId: u.id, login, access, refresh, exp, before: login.latest };
  login.latest = s;
  sessions.set(access, s);
  refreshTokens.set(refresh, s);
  return sessionJson(s);
}

const sessionJson = (s) => ({
  access_token: s.access,
  refresh_token: s.refresh,
  expires_in: 86400,
  expires_at: s.exp,
  token_type: "bearer",
  user: userJson(users.get(s.userId)),
});

const bearer = (req) => (req.headers.authorization ?? "").replace(/^Bearer /, "");
const isAdmin = (req) => req.headers.apikey === SECRET_KEY && bearer(req) === SECRET_KEY;
const live = (req) => {
  const s = sessions.get(bearer(req));
  return s && !s.login.over ? s : null;
};
const hash = (key) => createHash("sha256").update(key).digest("hex");
const newKey = () => randomBytes(16).toString("hex").replace(/(.{4})(?!$)/g, "$1-");
// The SQL's normalising: lower case, then only 0-9 and a-f.
const keyHash = (typed) => hash(String(typed).toLowerCase().replace(/[^0-9a-f]/g, ""));
// In the format that supabase-js asks for (AUTH_VERSION below).
const authError = (status, code, message) => [status, { code, message }];
const dbError = (message, code = "P0001") => [400, { code, message, details: null, hint: null }];
const replaceKey = (u) => {
  const key = newKey();
  u.keyHash = keyHash(key);
  return key;
};

// How a session renewal is answered (POST /__mock/renewals).
let renewals = {};
const AUTH_VERSION = { "X-Supabase-Api-Version": "2024-01-01", "Access-Control-Expose-Headers": "X-Supabase-Api-Version" };

// Auth and the recovery-key functions. Returns [status, body] or null.
async function accounts(req, url) {
  const path = url.pathname;
  if (path === "/auth/v1/signup" && req.method === "POST") {
    const u = { id: randomUUID(), email: null, password: null, keyHash: null, createdAt: iso(Date.now()) };
    users.set(u.id, u);
    return [200, newSession(u, false)];
  }
  if (path === "/auth/v1/token" && req.method === "POST") {
    const input = await readBody(req);
    if (url.searchParams.get("grant_type") === "refresh_token") {
      if (renewals.answer === "none") return new Promise(() => {});
      if (renewals.answer === "503") return authError(503, "unexpected_failure", "Service unavailable");
      if (renewals.answer === "429") return authError(429, "over_request_rate_limit", "Request rate limit reached");
      if (renewals.answer === "409") return authError(409, "conflict", "Too many concurrent token refresh requests on the same session or refresh token");
      if (renewals.answer === "403") return [403, null, "<!doctype html><title>403</title>", "text/html"];
      if (renewals.answer) return authError(400, renewals.answer, "Invalid Refresh Token");
      if (renewals.wait) await new Promise((resolve) => setTimeout(resolve, renewals.wait));
      const s = refreshTokens.get(input.refresh_token);
      if (!s || s.login.over) return authError(400, "refresh_token_not_found", "Invalid Refresh Token");
      const { login } = s;
      if (s !== login.latest) {
        // Used once already. As with Supabase, that is fine for the token right
        // before the one in use, whose answer may have been lost, and for 10
        // seconds after a renewal, when several ask at once (two tabs, or the
        // browser and a server action): they get the session in use. An older
        // one ends the login for everybody.
        // (supabase.com/docs/guides/auth/sessions)
        if (s === login.latest.before || Date.now() - login.renewed < 10_000) return [200, sessionJson(login.latest)];
        login.over = true;
        return authError(400, "refresh_token_already_used", "Invalid Refresh Token: Already Used");
      }
      login.renewed = Date.now();
      return [200, newSession(users.get(s.userId), false, login)];
    }
    const u = [...users.values()].find((x) => x.email && x.email === input.email);
    if (!u || u.password !== input.password) {
      return authError(400, "invalid_credentials", "Invalid login credentials");
    }
    return [200, newSession(u, true)];
  }
  if (path === "/auth/v1/logout" && req.method === "POST") {
    const s = sessions.get(bearer(req));
    if (s) s.login.over = true;
    return [204, null];
  }
  if (path === "/auth/v1/user") {
    const s = live(req);
    // Supabase looks for the token's account first, then for its session.
    const sub = JSON.parse(Buffer.from(bearer(req).split(".")[1] ?? "e30", "base64url").toString() || "{}").sub;
    if (sub && !users.has(sub)) return authError(403, "user_not_found", "User from sub claim in JWT does not exist");
    if (!s) return authError(403, "session_not_found", "Session from session_id claim in JWT does not exist");
    const u = users.get(s.userId);
    if (req.method === "PUT") {
      const input = await readBody(req);
      if (input.email !== undefined && input.email !== u.email) {
        if (u.email !== null) return authError(500, "unexpected_failure", "Database error updating user");
        const name = String(input.email).toLowerCase();
        if (!name.endsWith(LOGIN_DOMAIN) || !/^[a-z0-9_]{3,20}$/.test(name.slice(0, -LOGIN_DOMAIN.length))) {
          return authError(500, "unexpected_failure", "Database error updating user");
        }
        if ([...users.values()].some((x) => x.email === name)) {
          return authError(422, "email_exists", "A user with this email address has already been registered");
        }
        if (typeof input.password !== "string" || Array.from(input.password).length < 15) {
          return authError(422, "weak_password", "Password should be at least 15 characters.");
        }
        u.email = name;
        u.password = input.password;
        u.savedAt = iso(Date.now());
      } else if (input.password !== undefined) {
        if (u.password !== null && input.current_password === undefined) {
          return authError(400, "current_password_required", "Current password required");
        }
        if (u.password !== null && input.current_password !== u.password) {
          return authError(400, "current_password_invalid", "Current password is invalid");
        }
        u.password = input.password;
      }
    }
    return [200, userJson(u)];
  }
  if (path === "/auth/v1/admin/users" && req.method === "GET") {
    if (!isAdmin(req)) return authError(401, "no_authorization", "This endpoint requires a valid secret key");
    const page = Number(url.searchParams.get("page") || 1);
    const perPage = Number(url.searchParams.get("per_page") || 50);
    const all = [...users.values()];
    return [200, { users: all.slice((page - 1) * perPage, page * perPage).map(userJson), aud: "authenticated" }];
  }
  const adminUser = path.match(/^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/);
  if (adminUser && req.method === "PUT") {
    if (!isAdmin(req)) return authError(401, "no_authorization", "This endpoint requires a valid secret key");
    const u = users.get(adminUser[1]);
    if (!u) return authError(404, "user_not_found", "User not found");
    const input = await readBody(req);
    if (typeof input.password !== "string" || Array.from(input.password).length < 15) {
      return authError(422, "weak_password", "Password should be at least 15 characters.");
    }
    u.password = input.password;
    // An admin password change ends every session of the account.
    for (const s of sessions.values()) if (s.userId === u.id) s.login.over = true;
    return [200, userJson(u)];
  }

  const rpc = path.match(/^\/rest\/v1\/rpc\/(create_recovery_key|has_recovery_key|check_recovery_key|replace_recovery_key|delete_my_account)$/);
  if (!rpc || req.method !== "POST") return null;
  const input = await readBody(req);
  if (rpc[1] === "check_recovery_key" || rpc[1] === "replace_recovery_key") {
    if (!isAdmin(req)) return dbError(`permission denied for function ${rpc[1]}`, "42501");
    if (rpc[1] === "replace_recovery_key") {
      const u = users.get(input.p_user_id);
      return u ? [200, replaceKey(u)] : dbError("insert or update violates foreign key constraint", "23503");
    }
    const loginId = `${String(input.p_username ?? "").trim().toLowerCase()}${LOGIN_DOMAIN}`;
    const u = [...users.values()].find((x) => x.email === loginId);
    return [200, u && u.keyHash && u.keyHash === keyHash(input.p_key ?? "") ? u.id : null];
  }
  // The browser's calls, with the user's own session token. The database
  // accepts a token until it expires, then checks the session itself.
  const token = sessions.get(bearer(req));
  if (!token) return dbError(`permission denied for function ${rpc[1]}`, "42501");
  const u = users.get(token.userId);
  if (rpc[1] === "delete_my_account") {
    if (isBlocked(token)) return dbError("A blocked account can't be deleted before its block ends.");
    users.delete(u.id);
    for (const s of sessions.values()) {
      if (s.userId !== u.id) continue;
      sessions.delete(s.access);
      refreshTokens.delete(s.refresh);
    }
    return [204, null];
  }
  if (rpc[1] === "has_recovery_key") return [200, Boolean(u.keyHash)];
  if (u.email === null) return dbError("Save your account with a username and password first.");
  if (token.login.over || !token.login.passwordAt || Date.now() - token.login.passwordAt > TEN_MINUTES) {
    return dbError("Enter your password again to make a recovery key.");
  }
  return [200, replaceKey(u)];
}

// Server-only translation functions (start_translation, finish_translation in
// database/icepik_schema.sql). Everything after the request body is in runs
// without a pause, as the SQL's row locks make it.
const translationUsage = new Map();
const translations = new Map(); // "sighting id|language" -> { text, askedAt, ticket }
const described = new Map(); // sighting id -> the description after a change by hand
let translationTrouble = {};
const utcDay = () => new Date().toISOString().slice(0, 10);
async function translation(req, url) {
  const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(start_translation|finish_translation)$/);
  if (!rpc || req.method !== "POST") return null;
  if (!isAdmin(req)) return dbError(`permission denied for function ${rpc[1]}`, "42501");
  const input = await readBody(req);
  const trouble = translationTrouble[input.p_sighting_id];
  if (trouble === "error") return dbError("an explanation that nobody should see", "PGRST202");
  if (trouble === rpc[1]) return new Promise(() => {});
  const key = `${input.p_sighting_id}|${input.p_language}`;
  const kept = translations.get(key);
  if (rpc[1] === "finish_translation") {
    if (kept?.ticket === input.p_ticket) {
      if (input.p_answered) translations.set(key, { text: input.p_translated, askedAt: null, ticket: null });
      else translations.delete(key);
    }
    return [204, null];
  }
  // supabase-js asks for a single object (Accept: application/vnd.pgrst.object+json).
  const say = (state, more = {}) => [200, { state, original: null, translated: null, ticket: null, ...more }];
  const text = activeRows().find((r) => r.id === input.p_sighting_id)?.description;
  if (!text?.trim()) return say("gone");
  if (kept && !kept.askedAt) return say("saved", { translated: kept.text });
  if (kept && kept.askedAt > Date.now() - 15000) return say("wait");
  const count = Array.from(text).length;
  const used = translationUsage.get(utcDay()) ?? 0;
  if (used + count > input.p_limit) return say("limit");
  translationUsage.set(utcDay(), used + count);
  const ticket = randomUUID();
  translations.set(key, { text: null, askedAt: Date.now(), ticket });
  return say("ask", { original: text, ticket });
}

// Push alerts (push_subscriptions in database/icepik_schema.sql).
const pushRows = new Map();
const PUSH_ENDPOINT =
  /^https:\/\/(fcm\.googleapis\.com|jmt17\.google\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
const pushHash = (secret) => (typeof secret === "string" ? createHash("sha256").update(secret, "utf8").digest("hex") : null);
const plusDays = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const checkViolation = () => dbError('new row for relation "push_subscriptions" violates check constraint', "23514");
// push_clean_cells(): sorted, without repeats; push_invalid off the grid.
function pushCleanCells(cells) {
  if (cells === null || cells === undefined) return { cells: null };
  if (!Array.isArray(cells)) return { error: dbError("malformed array literal", "22P02") };
  if (cells.some((c) => !Number.isSafeInteger(c) || c < 0 || c > 180019999 || c % 20000 > 13846)) {
    return { error: dbError("push_invalid") };
  }
  return { cells: [...new Set(cells)].sort((a, b) => a - b) };
}
// The table's checks.
const pushRowOk = (r) =>
  typeof r.endpoint === "string" &&
  r.endpoint.length <= 1024 &&
  PUSH_ENDPOINT.test(r.endpoint) &&
  typeof r.p256dh === "string" &&
  /^[A-Za-z0-9_-]{87}$/.test(r.p256dh) &&
  typeof r.auth === "string" &&
  /^[A-Za-z0-9_-]{22}$/.test(r.auth) &&
  r.cells.length >= 1 &&
  r.cells.length <= 1000;

async function push(req, url) {
  const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(push_create|push_update|push_delete)$/);
  if (!rpc || req.method !== "POST") return null;
  const input = await readBody(req);
  if (!isAdmin(req)) return dbError(`permission denied for function ${rpc[1]}`, "42501");

  if (rpc[1] === "push_create") {
    if (typeof input.p_secret !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(input.p_secret)) return dbError("push_invalid");
    const clean = pushCleanCells(input.p_cells);
    if (clean.error) return clean.error;
    const row = {
      id: randomUUID(),
      endpoint: input.p_endpoint,
      p256dh: input.p_p256dh,
      auth: input.p_auth,
      cells: clean.cells ?? [],
      secretHash: pushHash(input.p_secret),
      createdOn: plusDays(0),
      expiresOn: plusDays(30),
    };
    if (!pushRowOk(row)) return checkViolation();
    if ([...pushRows.values()].some((r) => r.endpoint === row.endpoint)) return dbError("push_endpoint_taken");
    pushRows.set(row.id, row);
    return [200, row.id];
  }

  const found = pushRows.get(input.p_id);
  const matches = Boolean(found && pushHash(input.p_secret) !== null && found.secretHash === pushHash(input.p_secret));
  if (rpc[1] === "push_delete") {
    if (matches) pushRows.delete(found.id);
    return [200, matches];
  }

  // push_update
  const swap = [input.p_endpoint, input.p_p256dh, input.p_auth].map((v) => v === undefined || v === null);
  if (swap[0] !== swap[1] || swap[0] !== swap[2]) return dbError("push_invalid");
  const clean = pushCleanCells(input.p_cells);
  if (clean.error) return clean.error;
  if (!matches) return [200, false];
  const next = {
    ...found,
    cells: clean.cells ?? found.cells,
    endpoint: input.p_endpoint ?? found.endpoint,
    p256dh: input.p_p256dh ?? found.p256dh,
    auth: input.p_auth ?? found.auth,
    expiresOn: plusDays(30),
  };
  if (!pushRowOk(next)) return checkViolation();
  if ([...pushRows.values()].some((r) => r.id !== next.id && r.endpoint === next.endpoint)) {
    return dbError("push_endpoint_taken");
  }
  pushRows.set(next.id, next);
  return [200, true];
}

// The alert sender's VAPID tokens (push_vapid_tokens in
// database/icepik_schema.sql), by push service origin.
const vapidRows = new Map();
const PUSH_ORIGIN =
  /^https:\/\/(fcm\.googleapis\.com|jmt17\.google\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const VAPID_HEADER = /^vapid t=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+, k=[A-Za-z0-9_-]{87}$/;
const MINUTE = 60000;
// The secret key in apikey, with no Authorization header (the Edge
// Function's way) or with the same key as a Bearer token (supabase-js's way).
const isSecretKey = (req) =>
  req.headers.apikey === SECRET_KEY &&
  (req.headers.authorization === undefined || req.headers.authorization === `Bearer ${SECRET_KEY}`);
// The table's checks.
const vapidRowOk = (r) =>
  PUSH_ORIGIN.test(r.origin) &&
  /^[A-Za-z0-9_-]{87}$/.test(r.publicKey) &&
  Array.from(r.subject).length <= 512 &&
  /^(mailto:|https:\/\/)[^\s<>]+$/.test(r.subject) &&
  r.header.length <= 2048 &&
  VAPID_HEADER.test(r.header) &&
  r.header.slice(-87) === r.publicKey;

async function vapid(req, url) {
  const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(push_vapid_get|push_vapid_put)$/);
  if (!rpc || req.method !== "POST") return null;
  const input = (await readBody(req)) ?? {};
  if (!isSecretKey(req)) return dbError(`permission denied for function ${rpc[1]}`, "42501");

  if (rpc[1] === "push_vapid_get") {
    const row = vapidRows.get(input.p_origin);
    const usable =
      row !== undefined &&
      row.publicKey === input.p_public_key &&
      row.subject === input.p_subject &&
      row.expiresAt >= Date.now() + 15 * MINUTE;
    // PostgREST answers a function's text as JSON, and SQL null as null.
    return usable ? [200, row.header] : [200, null, "null"];
  }

  // push_vapid_put
  const at = input.p_expires_at ?? null;
  if (at !== null && (typeof at !== "string" || Number.isNaN(Date.parse(at)))) {
    return dbError("invalid input syntax for type timestamp with time zone", "22007");
  }
  const expiresAt = at === null ? null : Date.parse(at);
  if (expiresAt === null || expiresAt <= Date.now() || expiresAt > Date.now() + 24 * 60 * MINUTE) {
    return dbError("push_invalid");
  }
  const row = {
    origin: input.p_origin ?? null,
    publicKey: input.p_public_key ?? null,
    subject: input.p_subject ?? null,
    header: input.p_header ?? null,
    expiresAt,
  };
  const column = { origin: "origin", publicKey: "public_key", subject: "subject", header: "header" };
  const missing = Object.keys(column).find((k) => row[k] === null);
  if (missing) {
    const message = `null value in column "${column[missing]}" of relation "push_vapid_tokens" violates not-null constraint`;
    return dbError(message, "23502");
  }
  if (Object.keys(column).some((k) => typeof row[k] !== "string") || !vapidRowOk(row)) {
    return dbError('new row for relation "push_vapid_tokens" violates check constraint', "23514");
  }
  // on conflict (origin) do update: the last writer wins.
  vapidRows.set(row.origin, row);
  return [204, null];
}

// ---------------------------------------------------------------- photos

// Sightings posted against this stand-in: id -> { row, reporter }.
const posted = new Map();
// sighting_photos rows: id -> { id, sightingId, position, width, height, ready }.
const photoRows = new Map();
// The bucket: file name -> Buffer.
const bucket = new Map();
// Fixture sighting 2 (Spring Garden Street) has two photos from the start,
// so a card with photos can be checked without posting one: two drawn
// 640 x 480 street scenes (no people, no plates), with no metadata segment.
const FIXTURE_WITH_PHOTOS = 2;
const FIXTURE_PHOTOS = [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxO" +
    "UlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P" +
    "T09PT09PT0//wAARCAHgAoADASIAAhEBAxEB/8QAGwABAQEBAQEBAQAAAAAAAAAAAAUGBwQDAgH/xABEEAEAAAIDDAQMBAYCAwAA" +
    "AAAAAQIDBBUFERZSY2SRoqPR4eISITFzBhM1QURRVIGCk7LCFCKxwTI0Q2FxoSQzQvDx/8QAGAEBAQEBAQAAAAAAAAAAAAAAAAEC" +
    "AwT/xAAZEQEAAwEBAAAAAAAAAAAAAAAAAQISETH/2gAMAwEAAhEDEQA/ALgD1PKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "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" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf//Z",
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxO" +
    "UlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P" +
    "T09PT09PT0//wAARCAHgAoADASIAAhEBAxEB/8QAGwABAAIDAQEAAAAAAAAAAAAAAAUHAwQGAgH/xABAEAEAAAMDBwYLBgcBAAAA" +
    "AAAAAQIDBBajBRETU2SS4QYSITE1shQyRFFhZXSDwtLiIkFzobHBIzRDcXKBkUL/xAAYAQEBAQEBAAAAAAAAAAAAAAAAAQMCBP/E" +
    "AB0RAQACAgMBAQAAAAAAAAAAAAABEgITETFhAzL/2gAMAwEAAhEDEQA/AOnAeVsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADkuXfkPvPhci1x+do55cTnxPC2xUgun1LrbFSBp9LrbFSBp" +
    "9LrbFSBp9LrbFSBp9LrbFSBp9LrbFSBp9LrbFSBp9LrbFSBp9LrbFSBp9LrbFSBp9LrbFSBp9LrbFSBp9LrbFSBp9LrbFSBp9Lrb" +
    "FSBp9LrbFSBp9LrbFSBp9LrbGnkjsexez0+7BuMZdgAoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADkuXfkPvPhci67l35D7" +
    "z4XIvV8/zDHLsB1lzPWGD9TuI5czPDkx1lzPWGD9Rcz1hg/UvEpaHJjrLmesMH6i5nrDB+o4ktDkx1lzPWGD9Rcz1hg/UcSWhyY6" +
    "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" +
    "oN8AAQAAAAAAAAAAAAAAAAAAAAAAAAeKlOSrTmp1JYTSzQzRhFF2jIssYxms9Tm+aWbq/wCpcUQMuRbRzoc6pShDP0xhGMf2b9ky" +
    "XQs80J5s9SpCOeEY9EIf2g3wABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//Z",
].map((text) => Buffer.from(text, "base64"));
FIXTURE_PHOTOS.forEach((bytes, i) => {
  const id = `00000000-0000-4000-9000-${String(i + 1).padStart(12, "0")}`;
  const sightingId = `00000000-0000-4000-8000-${String(FIXTURE_WITH_PHOTOS).padStart(12, "0")}`;
  photoRows.set(id, { id, sightingId, position: i + 1, width: 640, height: 480, ready: true });
  bucket.set(`${id}.jpg`, bytes);
});
// Sightings on the map: the fixtures and the active posted ones.
const activeRows = () =>
  [...rows(), ...postedRows()]
    .map((r) => (described.has(r.id) ? { ...r, description: described.get(r.id) } : r))
    .filter((r) => hidden.get(r.id) !== 2)
    .map((r) => (hidden.get(r.id) === 1 ? { ...r, hidden: 1, description: null, photo_count: 0 } : r));
const HOUR = 3600000;
const postedRows = () => [...posted.values()].map((p) => p.row).filter((r) => Date.parse(r.expires_at) > Date.now());
const readRaw = (req) =>
  new Promise((resolve) => {
    const parts = [];
    req.on("data", (chunk) => parts.push(chunk));
    req.on("end", () => resolve(Buffer.concat(parts)));
  });
const photoCount = (id) => [...photoRows.values()].filter((p) => p.sightingId === id && p.ready).length;
const notFound = () => [400, { statusCode: "404", error: "not_found", message: "Object not found" }];
// The JPEG markers up to the image data, and the frame's size.
function jpegSummary(buf) {
  const markers = [];
  let width = 0;
  let height = 0;
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return { markers, width, height };
  markers.push("SOI");
  let at = 2;
  while (at + 4 <= buf.length && buf[at] === 0xff) {
    const m = buf[at + 1];
    const len = buf.readUInt16BE(at + 2);
    const name =
      m >= 0xe0 && m <= 0xef ? `APP${m - 0xe0}` : m === 0xfe ? "COM" : m === 0xdb ? "DQT" : m === 0xc4 ? "DHT" : m === 0xda ? "SOS" : m >= 0xc0 && m <= 0xcf ? `SOF${m - 0xc0}` : `0x${m.toString(16)}`;
    markers.push(name);
    if (name.startsWith("SOF")) {
      height = buf.readUInt16BE(at + 5);
      width = buf.readUInt16BE(at + 7);
    }
    if (m === 0xda) break;
    at += 2 + len;
  }
  return { markers, width, height };
}

// Moderation: see the top of this file.
const hidden = new Map(); // sighting id -> 1 or 2
const blocks = new Map(); // account id -> { until, logins, wait, lifted }
const liftedDates = [plusDays(9)];
let marked = 0;
const made = () => randomBytes(32).toString("base64url");
const markerFor = (date) =>
  createHmac("sha256", Buffer.from(process.env.BLOCK_MARKER_KEY ?? "", "hex")).update(`icepik-until ${date}`).digest("base64url");
const isBlocked = (session) => {
  const block = session && blocks.get(session.userId);
  return Boolean(block && !block.lifted && block.until > utcDay());
};
function blockedUntil(session) {
  const block = blocks.get(session.userId);
  if (!block || block.until <= utcDay()) return `n.${plusDays(1 + Math.floor(Math.random() * 30))}.${made()}`;
  if (block.lifted) return `l.${block.until}.${made()}`;
  return `${block.wait && block.logins.has(session.login.id) ? "d" : "m"}.${block.until}.${markerFor(block.until)}`;
}

async function moderation(req, url) {
  const path = url.pathname;
  const session = live(req);
  if (path === "/rest/v1/profiles" && req.method === "GET" && url.searchParams.get("select")?.includes("blocked_until")) {
    if (!session) return [200, []];
    const own = [...posted.values()].filter((p) => p.reporter === session.userId).length;
    return [200, [{ sightings_posted: own, votes_cast: 0, blocked_until: blockedUntil(session) }]];
  }
  const rpc = path.match(/^\/rest\/v1\/rpc\/(lifted_dates|marker_is_set)$/)?.[1];
  if (!rpc || req.method !== "POST") return null;
  const input = await readBody(req);
  if (!isSecretKey(req)) return dbError(`permission denied for function ${rpc}`, "42501");
  if (rpc === "lifted_dates") return [200, liftedDates];
  if ([...blocks.values()].some((block) => block.wait && block.logins.has(input.p_session))) marked++;
  return [204, null];
}

async function photos(req, url) {
  const path = url.pathname;
  const session = live(req);
  if (path === "/rest/v1/sightings" && req.method === "POST") {
    if (!session) return dbError("new row violates row-level security policy", "42501");
    const input = await readBody(req);
    if (isBlocked(session)) return dbError("You can post up to 5 sightings an hour. Try again later.");
    const row = base(0, {
      id: randomUUID(),
      lat: Math.round(input.lat * 1000) / 1000,
      lng: Math.round(input.lng * 1000) / 1000,
      category: input.category,
      agent_count: input.agent_count ?? null,
      vehicle_count: input.vehicle_count ?? null,
      location_label: input.location_label ?? null,
      description: input.description ?? null,
      created_at: iso(Date.now()),
      expires_at: iso(Date.now() + 4 * HOUR),
      verification_status: "unverified",
      photo_count: 0,
    });
    posted.set(row.id, { row, reporter: session.userId });
    return [201, row];
  }
  if (path === "/rest/v1/sighting_reporters" && req.method === "GET") {
    if (!session) return [200, []];
    return [200, [...posted.values()].filter((p) => p.reporter === session.userId && Date.parse(p.row.expires_at) > Date.now()).map((p) => ({ sighting_id: p.row.id }))];
  }
  const rpc = path.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
  if (rpc === "delete_my_sighting" && req.method === "POST") {
    const input = await readBody(req);
    const p = posted.get(input.target_sighting_id);
    if (!session || !p || p.reporter !== session.userId || Date.parse(p.row.expires_at) <= Date.now()) {
      return dbError("You can only delete active sightings you posted.");
    }
    posted.delete(p.row.id);
    for (const photo of photoRows.values()) if (photo.sightingId === p.row.id) photoRows.delete(photo.id);
    return [204, null];
  }
  if (rpc === "reserve_sighting_photo" && req.method === "POST") {
    const input = await readBody(req);
    const u = session && users.get(session.userId);
    if (!u || !u.email) return dbError("Save your account to add photos.");
    const savedAt = Math.max(Date.parse(u.createdAt), u.savedAt ? Date.parse(u.savedAt) : 0);
    if (savedAt > Date.now() - HOUR) return dbError("You can add photos an hour after saving your account.");
    const p = posted.get(input.target_sighting_id);
    if (
      !p ||
      isBlocked(session) ||
      hidden.has(p.row.id) ||
      p.reporter !== u.id ||
      Date.parse(p.row.expires_at) <= Date.now() ||
      Date.parse(p.row.created_at) <= Date.now() - 10 * MINUTE
    ) {
      return dbError("You can only add photos to a report you just posted.");
    }
    const position = [...photoRows.values()].filter((x) => x.sightingId === p.row.id).length + 1;
    if (position > 3) return dbError("A report can have up to 3 photos.");
    const ok = (n) => Number.isInteger(n) && n >= 1 && n <= 1600;
    if (!ok(input.photo_width) || !ok(input.photo_height)) return checkViolation();
    const id = randomUUID();
    photoRows.set(id, { id, sightingId: p.row.id, position, width: input.photo_width, height: input.photo_height, ready: false });
    return [200, id];
  }
  if ((rpc === "photo_uploaded" || rpc === "photo_upload_failed" || rpc === "photos_to_delete") && req.method === "POST") {
    const input = await readBody(req);
    if (!isSecretKey(req)) return dbError(`permission denied for function ${rpc}`, "42501");
    if (rpc === "photos_to_delete") return [200, toDelete()];
    const photo = photoRows.get(input.p_photo_id);
    if (rpc === "photo_upload_failed") {
      if (photo && !photo.ready) photoRows.delete(photo.id);
      return [204, null];
    }
    if (!photo) return [200, null];
    photo.ready = true;
    const p = posted.get(photo.sightingId);
    if (!p) return [200, null];
    p.row.photo_count = photoCount(p.row.id);
    return [200, p.row];
  }
  if (rpc === "sighting_photo" && req.method === "POST") {
    const input = await readBody(req);
    const photo = [...photoRows.values()].find((x) => x.sightingId === input.target_sighting_id && x.position === input.photo_position);
    const row = activeRows().find((r) => r.id === input.target_sighting_id);
    const visible = photo && photo.ready && row && row.verification_status !== "disputed";
    return [200, visible ? [{ id: photo.id, width: photo.width, height: photo.height }] : []];
  }
  const object = path.match(/^\/storage\/v1\/object\/sighting-photos\/([0-9a-f-]{36}\.jpg)$/)?.[1];
  if (object && req.method === "POST") {
    const bytes = await readRaw(req);
    if (!isSecretKey(req)) return [403, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }];
    if (bucket.has(object)) return [409, { statusCode: "409", error: "Duplicate", message: "The resource already exists" }];
    if (req.headers["content-type"] !== "image/jpeg" || bytes.length > 1048576) {
      return [400, { statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" }];
    }
    bucket.set(object, bytes);
    return [200, { Key: `sighting-photos/${object}`, Id: randomUUID() }];
  }
  if (object && req.method === "GET") {
    if (!isSecretKey(req) || !bucket.has(object)) return notFound();
    return [200, null, bucket.get(object)];
  }
  if (path === "/storage/v1/object/sighting-photos" && req.method === "DELETE") {
    const input = await readBody(req);
    if (!isSecretKey(req)) return [200, []];
    const gone = (input.prefixes ?? []).filter((name) => bucket.delete(name));
    return [200, gone.map((name) => ({ name }))];
  }
  if (path.startsWith("/storage/v1/object/")) return notFound();
  return null;
}

// photos_to_delete(): files that no photo of a pin on the map points to.
function toDelete() {
  const live = new Set(
    [...photoRows.values()]
      .filter((x) => {
        const row = activeRows().find((r) => r.id === x.sightingId);
        return row && (x.ready || Date.parse(row.created_at) > Date.now() - 20 * MINUTE);
      })
      .map((x) => `${x.id}.jpg`),
  );
  return [...bucket.keys()].filter((name) => !live.has(name));
}

http
  .createServer(async (req, res) => {
    const h = {
      "Access-Control-Allow-Origin": req.headers.origin || "*",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Headers":
        req.headers["access-control-request-headers"] || "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      "Content-Type": "application/json",
    };
    if (req.method === "OPTIONS") {
      res.writeHead(204, h);
      return res.end();
    }
    const url = new URL(req.url, "http://x");
    let body = "[]";
    let status = 200;
    if (url.pathname === "/__mock/requests") {
      if (req.method === "POST") requests = [];
      res.writeHead(200, h);
      return res.end(JSON.stringify(requests));
    }
    if (url.pathname === "/__mock/translation") {
      if (req.method === "POST") {
        const input = await readBody(req);
        if ("used" in input) translationUsage.set(utcDay(), input.used);
        if (input.trouble) translationTrouble = input.trouble;
        for (const [id, text] of Object.entries(input.describe ?? {})) {
          described.set(id, text);
          for (const key of translations.keys()) if (key.startsWith(id)) translations.delete(key);
        }
        for (const x of translations.values()) if (x.askedAt) x.askedAt -= input.asked ?? 0;
      }
      const kept = Object.fromEntries([...translations].map(([key, x]) => [key, x.askedAt ? "asking" : "kept"]));
      res.writeHead(200, h);
      return res.end(JSON.stringify({ used: translationUsage.get(utcDay()) ?? 0, kept }));
    }
    if (url.pathname === "/__mock/renewals" && req.method === "POST") {
      renewals = await readBody(req);
      res.writeHead(200, h);
      return res.end("{}");
    }
    if (url.pathname === "/__mock/age" && req.method === "POST") {
      const input = await readBody(req);
      const email = input.username ? `${input.username}${LOGIN_DOMAIN}` : null;
      for (const u of users.values()) {
        if (email && u.email !== email) continue;
        u.createdAt = iso(Date.parse(u.createdAt) - HOUR - MINUTE);
        if (u.savedAt) u.savedAt = iso(Date.parse(u.savedAt) - HOUR - MINUTE);
      }
      res.writeHead(200, h);
      return res.end("{}");
    }
    if (url.pathname === "/__mock/expire" && req.method === "POST") {
      const input = await readBody(req);
      for (const p of posted.values()) if (!input.id || p.row.id === input.id) p.row.expires_at = iso(Date.now() - 1000);
      res.writeHead(200, h);
      return res.end("{}");
    }
    if (url.pathname === "/__mock/purge" && req.method === "POST") {
      // The rows of pins no longer on the map (the fixtures always are), and
      // the finished photos of a Disputed one (purge_disputed_photos()).
      const active = activeRows();
      const live = new Set(active.map((r) => r.id));
      const disputed = new Set(active.filter((r) => r.verification_status === "disputed").map((r) => r.id));
      for (const x of photoRows.values()) if (!live.has(x.sightingId) || (x.ready && disputed.has(x.sightingId))) photoRows.delete(x.id);
      for (const p of posted.values()) if (disputed.has(p.row.id)) p.row.photo_count = photoCount(p.row.id);
      const names = toDelete();
      names.forEach((name) => bucket.delete(name));
      for (const key of translations.keys()) if (!live.has(key.split("|")[0])) translations.delete(key);
      res.writeHead(200, h);
      return res.end(JSON.stringify({ deleted: names.length }));
    }
    if (url.pathname === "/__mock/photos") {
      res.writeHead(200, h);
      return res.end(JSON.stringify([...bucket].map(([name, buf]) => ({ name, bytes: buf.length, ...jpegSummary(buf) }))));
    }
    if (url.pathname === "/__mock/block") {
      if (req.method === "POST") {
        const input = await readBody(req);
        const u = users.get(input.id);
        if (!u) {
          res.writeHead(404, h);
          return res.end("{}");
        }
        if (input.lift) blocks.get(u.id).lifted = true;
        else {
          const logins = new Set([...sessions.values()].filter((s) => s.userId === u.id && !s.login.over).map((s) => s.login.id));
          blocks.set(u.id, { until: input.until, logins, wait: Boolean(input.wait), lifted: false });
        }
      }
      res.writeHead(200, h);
      return res.end(JSON.stringify({ marked }));
    }
    if (url.pathname === "/__mock/hide" && req.method === "POST") {
      const input = await readBody(req);
      if (input.level) hidden.set(input.id, input.level);
      else hidden.delete(input.id);
      res.writeHead(200, h);
      return res.end("{}");
    }
    if (url.pathname === "/__mock/push") {
      if (req.method === "POST") pushRows.clear();
      res.writeHead(200, h);
      return res.end(JSON.stringify([...pushRows.values()].map((r) => ({ id: r.id, cells: r.cells }))));
    }
    const noted = { method: req.method, path: url.pathname, query: url.search, secretKey: isAdmin(req), bytes: null };
    requests.push(noted);
    const end = res.end.bind(res);
    res.end = (body) => {
      noted.bytes = Buffer.byteLength(body ?? "");
      return end(body);
    };
    if (requests.length > 5000) requests.shift();
    const answer =
      (await translation(req, url)) ??
      (await accounts(req, url)) ?? (await moderation(req, url)) ?? (await push(req, url)) ?? (await vapid(req, url)) ?? (await photos(req, url));
    if (answer) {
      const [code, json, raw, type = "image/jpeg"] = answer;
      if (url.pathname.startsWith("/auth/") && !raw) Object.assign(h, AUTH_VERSION);
      res.writeHead(code, raw ? { ...h, "Content-Type": type } : h);
      return res.end(raw ?? (json === null ? "" : JSON.stringify(json)));
    }
    if (url.pathname === "/rest/v1/sightings" && req.method === "GET") {
      clock = Date.now();
      body = JSON.stringify(activeRows());
    } else if (url.pathname === "/rest/v1/rpc/vote_on_sighting" && req.method === "POST") {
      // As the database's vote_on_sighting(): one vote per person (this
      // stand-in has one person), and the real map's 1 km check.
      const input = await readBody(req);
      const row = rows().find((r) => r.id === input.target_sighting_id && hidden.get(r.id) !== 2);
      if (!row || isBlocked(live(req))) {
        status = 400;
        body = JSON.stringify({ code: "P0001", message: "This sighting no longer exists." });
      } else if (
        input.my_lat == null ||
        input.my_lng == null ||
        distanceM(input.my_lat, input.my_lng, row.lat, row.lng) > 1000
      ) {
        status = 400;
        body = JSON.stringify({
          code: "P0001",
          message: "You need to be within 1 km of a sighting to confirm or dispute it.",
        });
      } else {
        votes.set(row.id, {
          confirm: input.my_vote === "confirm" ? 1 : 0,
          dispute: input.my_vote === "dispute" ? 1 : 0,
        });
        body = JSON.stringify(rows().find((r) => r.id === row.id));
      }
    } else if (url.pathname.startsWith("/rest/v1/")) body = "[]";
    else if (url.pathname.includes("jwks")) body = JSON.stringify({ keys: [] });
    else {
      status = 404;
      body = "{}";
    }
    res.writeHead(status, h);
    res.end(body);
  })
  .listen(PORT, "127.0.0.1", () =>
    console.log("mock supabase on", PORT, "rows", N),
  );
