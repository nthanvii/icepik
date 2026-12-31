// The moderation site's one server function. The page talks only to this, and
// this talks only to our database and its two functions, for photos and for
// translations. It has the public key and the site key, never Supabase's secret
// key or Google's. The database decides
// everything; here are only the things it can't do itself:
//
//   - refusing whatever doesn't come from the site's own page, or has the
//     wrong form, before the database is asked;
//   - the waiting: every answer to a login takes the same time;
//   - answering a locked site like a wrong password, or like a session that
//     has ended.
//
// Environment: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, MODERATION_SITE_KEY.
// Rules for this file: it logs nothing, and no package is imported.
import { randomBytes, randomInt } from "node:crypto";

// Every answer to a login takes this long, and the database's 10 seconds on
// top when it asks for them. It has to be longer than the database ever needs
// (the passkey check is the slow part, and only a right password gets there).
const LOGIN_MS = 1500;
// ...and every question for a login this long.
const START_MS = 300;
const MAX_BODY = 8192;
const TIMEOUT_MS = 8000;
// Longer than the translation function takes at most, and shorter than the 30
// seconds that vercel.json gives this one.
const TRANSLATION_MS = 26_000;
const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

// --- What a request may hold --------------------------------------------
// Base64url without "=", of a length in this range.
const encoded = (min, max = min) => (value) => typeof value === "string" && value.length >= min && value.length <= max && /^[A-Za-z0-9_-]+$/.test(value);
const oneOf = (...values) => (value) => values.includes(value);
const nullOr = (is) => (value) => value === null || is(value);
const typed = (value) => typeof value === "string" && value.length <= 100;
const token = encoded(43); // a session's token
const handle = encoded(64); // a report, photo, text, block or request, for this session only
const question = encoded(75); // what a passkey signs
const passkey = { client: encoded(1, 2700), device: encoded(1, 1500) };

const action = oneOf("open", "hide", "restore", "block", "delete", "lift", "yes", "no");
// What was chosen for an action. The database knows which action takes which.
const CHOICES = { reason: oneOf("not_true", "shows_who", "threat", "same_text", "not_ice"), take_off: oneOf(true, false), days: oneOf(1, 7, 30) };
const choices = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value) && Object.entries(value).every(([name, chosen]) => Object.hasOwn(CHOICES, name) && CHOICES[name](chosen));

// For each operation, exactly these members, each passing its test.
const FORMS = {
  // The question for a login or a first passkey.
  start: { action: oneOf("login", "setup") },
  login: { name: typed, password: typed, challenge: question, ...passkey, signature: nullOr(encoded(1, 200)), code: nullOr(typed) },
  alive: { session: token },
  read: { session: token, list: oneOf("reports", "waiting", "hidden", "blocks") },
  photo: { session: token, photo: handle },
  translate: { session: token, text: handle },
  // The question for one action, and the action with the passkey's answer.
  question: { session: token, action, handle, choices },
  act: { session: token, action, handle, choices, challenge: question, ...passkey, signature: encoded(1, 200) },
  // Logging out, or locking the site. lock_key: the key that can only lock, for
  // when the session has ended.
  end: { session: nullOr(token), lock_key: nullOr(token), lock: oneOf(true, false) },
};

function readForm(body) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const { op, ...rest } = body;
  const form = typeof op === "string" && Object.hasOwn(FORMS, op) ? FORMS[op] : null;
  if (!form) return null;
  const names = Object.keys(form);
  if (Object.keys(rest).length !== names.length || !names.every((name) => Object.hasOwn(rest, name) && form[name](rest[name]))) return null;
  return { op, ...rest };
}

// Only the site's own page: a browser says where a request comes from, and no
// other page can change that.
function fromOwnPage(request) {
  const site = request.headers.get("sec-fetch-site");
  const host = request.headers.get("host");
  if (site !== null && site !== "same-origin") return false;
  try {
    const origin = new URL(request.headers.get("origin"));
    return origin.host === host && (origin.protocol === "https:" || origin.hostname === "localhost");
  } catch {
    return false;
  }
}

// --- The database -------------------------------------------------------
function readConfig() {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, MODERATION_SITE_KEY: siteKey } = process.env;
  return url && key && siteKey ? { url: url.replace(/\/+$/, ""), key, siteKey } : null;
}

async function post(config, path, body, { timeout = TIMEOUT_MS, headers = {} } = {}) {
  return fetch(`${config.url}${path}`, {
    method: "POST",
    headers: { apikey: config.key, "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
}

async function rpc(config, name, body) {
  const res = await post(config, `/rest/v1/rpc/${name}`, body);
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new Error("database");
  }
  return res.json();
}

const askForQuestion = (config, session, action, handle, choices) =>
  rpc(config, "mod_challenge", { p_site_key: config.siteKey, p_session: session, p_action: action, p_handle: handle, p_choices: choices });

// --- Logging in ---------------------------------------------------------
const sleep = (ms) => new Promise((done) => setTimeout(done, Math.max(0, ms)));

// A locked site gives its question and its wait like an open one, and refuses
// every login: nothing is kept here. Without any question from the database
// (a wrong site key, or a database that isn't set up) the page still gets one
// of the same form: the time in microseconds, then 48 random bytes.
function standIn() {
  const time = Buffer.alloc(8);
  time.writeBigInt64BE(BigInt(Date.now()) * 1000n + BigInt(randomInt(1000)));
  return Buffer.concat([time, randomBytes(48)]).toString("base64url");
}

// The page never learns how long the wait is: this server does the waiting.
async function start(config, { action }) {
  const started = Date.now();
  const said = await askForQuestion(config, null, action, null, null);
  const challenge = said.challenge ?? standIn();
  await sleep(started + START_MS - Date.now());
  return { ok: true, challenge, wait: 0 };
}

async function login(config, asked) {
  const started = Date.now();
  let waited = 0;
  let answer;
  try {
    const action = asked.code === null ? "login" : "setup";
    const now = await askForQuestion(config, null, action, null, null);
    let wait = now.wait ?? 0;
    for (let attempt = 1; !answer; attempt++) {
      waited += wait;
      await sleep(wait * 1000);
      const said = await rpc(config, "mod_login", {
        p_site_key: config.siteKey,
        p_name: asked.name,
        p_password: asked.password,
        p_challenge: asked.challenge,
        p_client_data: asked.client,
        p_authenticator_data: asked.device,
        p_signature: asked.signature,
        p_setup_code: asked.code,
      });
      // Wrong logins have piled up since the question above: wait and send the same again.
      if (said.code === "slow" && attempt === 1) wait = said.wait;
      else if (said.ok === true) answer = said;
      else answer = { ok: false, code: "login" };
    }
  } catch {
    answer = { ok: false, code: "unreachable" };
  }
  await sleep(started + LOGIN_MS + waited * 1000 - Date.now());
  return answer;
}

// --- Everything else ----------------------------------------------------
const alive = (config, { session }) => rpc(config, "mod_alive", { p_site_key: config.siteKey, p_session: session });

// The database makes a question for any token, and none when it is locked. So
// look first whether the session is there: without one, open and locked say the
// same.
async function actionQuestion(config, asked) {
  const here = await alive(config, asked);
  return here.ok === true ? askForQuestion(config, asked.session, asked.action, asked.handle, asked.choices) : here;
}

// What needs a session answers on a locked site as for a session that has
// ended. The page treats the two the same.
const asEnded = (said) => (said.code === "closed" ? { ok: false, code: "session" } : said);

const OPERATIONS = {
  start,
  login,
  alive,
  read: (config, { session, list }) => rpc(config, "mod_read", { p_site_key: config.siteKey, p_session: session, p_list: list }),
  photo,
  translate,
  question: actionQuestion,
  act: (config, asked) =>
    rpc(config, "mod_act", {
      p_site_key: config.siteKey,
      p_session: asked.session,
      p_action: asked.action,
      p_handle: asked.handle,
      p_choices: asked.choices,
      p_challenge: asked.challenge,
      p_client_data: asked.client,
      p_authenticator_data: asked.device,
      p_signature: asked.signature,
    }),
  end: (config, { session, lock_key, lock }) => rpc(config, "mod_end", { p_site_key: config.siteKey, p_session: session, p_lock_key: lock_key, p_lock: lock }),
};

const json = (answer, status = 200) => Response.json(answer, { status, headers: HEADERS });

// The photo function answers with the picture, or with one word.
async function photo(config, { session, photo: which }) {
  const res = await post(config, "/functions/v1/moderation-photo", { site_key: config.siteKey, session, photo: which });
  if (res.ok && res.headers.get("content-type") === "image/jpeg") {
    return new Response(res.body, { headers: { ...HEADERS, "content-type": "image/jpeg" } });
  }
  const word = (await res.text()).trim();
  return json(asEnded({ ok: false, code: ["closed", "session", "gone"].includes(word) ? word : "unreachable" }));
}

// The translation function answers with the English text (null: it was English
// already), or with a code.
async function translate(config, { session, text }) {
  // Not compressed: every answer has the same length, for Supabase's logs.
  const how = { timeout: TRANSLATION_MS, headers: { "accept-encoding": "identity" } };
  const res = await post(config, "/functions/v1/moderation-translate", { site_key: config.siteKey, session, text }, how);
  const said = await res.json();
  if (said?.ok === true) return { ok: true, text: typeof said.text === "string" ? said.text : null };
  return { ok: false, code: ["closed", "session", "gone", "limit", "day", "failed"].includes(said?.code) ? said.code : "unreachable" };
}

const handler = {
  async fetch(request) {
    try {
      if (request.method !== "POST") return json({ ok: false, code: "input" }, 405);
      if (!fromOwnPage(request)) return json({ ok: false, code: "input" }, 403);
      if (request.headers.get("content-type") !== "application/json" || Number(request.headers.get("content-length")) > MAX_BODY) return json({ ok: false, code: "input" }, 400);
      const text = await request.text();
      let asked = null;
      try {
        if (text.length <= MAX_BODY) asked = readForm(JSON.parse(text));
      } catch {
        // not JSON: refused below
      }
      if (!asked) return json({ ok: false, code: "input" }, 400);
      const config = readConfig();
      if (!config) return json({ ok: false, code: "unreachable" }, 500);
      const answer = await OPERATIONS[asked.op](config, asked);
      if (answer instanceof Response) return answer;
      return json("session" in asked ? asEnded(answer) : answer);
    } catch {
      // Nothing is written down: an error could hold what was sent.
      return json({ ok: false, code: "unreachable" }, 502);
    }
  },
};

export default handler;
