// The page's frame and the session. The session's token exists only here, in
// memory: reloading or leaving the page logs out, and nothing is written to
// the browser (no cookies, no storage, no history entries).
import { h } from "./dom.js";
import { T } from "./texts.js";

const IDLE_MS = 10 * 60_000; // the database's own limit, without use
const LONGEST_MS = 4 * 60 * 60_000;
const WARN_MS = 60_000;
const ALIVE_MS = 20_000;
const SILENCE_MS = 2 * 60_000;

// --- The frame ----------------------------------------------------------
// The two emergency buttons have their place on every screen, above the cover.
// What they do is in emergency.js.
const emergency = (label, keys, shortcut) =>
  h("button", { type: "button", class: "emergency", "aria-keyshortcuts": shortcut }, h("span", {}, label), h("kbd", {}, keys));
export const clearButton = emergency(T.clearAndLogOut, T.clearKeys);
export const lockButton = emergency(T.lockEveryone, T.lockKeys, "Control+Shift+Enter");
const bar = h("header", { id: "bar" }, clearButton, lockButton);
const status = h("p", { id: "status", role: "status" });
const view = h("div", { id: "app" });
const cover = h("div", { id: "cover", hidden: true }, h("button", { type: "button", onclick: () => uncover() }, T.clickToGoOn));
const stay = h("button", { type: "button", onclick: () => stayLoggedIn() }, T.stay);
const warning = h(
  "div",
  { id: "warning", role: "alertdialog", "aria-labelledby": "warning-text", hidden: true },
  h("p", { id: "warning-text" }, T.stillThere),
  stay,
);
document.body.append(bar, warning, status, view, cover);

export function say(message = "") {
  status.textContent = message;
}

// Photos exist as long as the view that shows them.
let photos = [];
export function photoUrl(blob) {
  const url = URL.createObjectURL(blob);
  photos.push(url);
  return url;
}
function dropPhotos() {
  for (const url of photos) URL.revokeObjectURL(url);
  photos = [];
}

// Replaces what the page shows. focus: the element that gets the focus, by
// default the view's heading.
export function show(nodes, focus) {
  dropPhotos();
  view.replaceChildren(...nodes.filter(Boolean));
  focusOn(focus ?? view.querySelector("h1"));
}

// While covered, the focus goes there when the cover is lifted.
export function focusOn(target) {
  if (!target) return;
  if (target.tagName === "H1") target.tabIndex = -1;
  if (covered) focusBeforeCover = target;
  else target.focus();
}

// Puts a question in place of the view. What it returns brings the view back
// as it was, with the focus where it was.
export function aside(nodes) {
  const before = [...view.childNodes];
  const focused = document.activeElement;
  view.replaceChildren(...nodes.filter(Boolean));
  focusOn(view.querySelector("h1"));
  return () => {
    view.replaceChildren(...before);
    focusOn(focused?.isConnected ? focused : null);
  };
}

// --- The session --------------------------------------------------------
export let session = null;
// Thrown when the session ended while something was waiting for an answer:
// whatever was about to be shown must not be.
export class Gone extends Error {}

let timer;
let forget = () => {};
let loggedOutView = () => {};
// forgetting: drops what others keep of the session. show: what comes then.
export function whenLoggedOut(forgetting, show) {
  forget = forgetting;
  loggedOutView = show;
}

// The key that can do nothing but lock the site. It outlives the session, for
// the 4 hours that the database takes it: a stolen login ends this session,
// and then its owner has to be able to lock the site.
let lockKey = null;
let lockKeyTimer;
function keepLockKey(value) {
  dropLockKey();
  if (!value) return;
  lockKey = { value, until: Date.now() + LONGEST_MS };
  lockKeyTimer = setTimeout(dropLockKey, LONGEST_MS);
}
function dropLockKey() {
  clearTimeout(lockKeyTimer);
  lockKey = null;
}
// Timers stand still while a computer sleeps, so the time is looked at too.
export function lockKeyNow() {
  if (lockKey && Date.now() >= lockKey.until) dropLockKey();
  return lockKey;
}

// Ends everything that runs once the page has been emptied for good.
const emptied = new AbortController();
export const untilEmptied = emptied.signal;

export function begin(said, passkeyId) {
  const now = Date.now();
  keepLockKey(said.lock_key);
  session = {
    token: said.session,
    name: said.name,
    lastLogin: said.last_login,
    passkeyId,
    idleAt: now + IDLE_MS,
    endAt: now + LONGEST_MS,
    heardAt: now,
    askedAt: now,
    uses: 0,
    abort: new AbortController(),
  };
  timer = setInterval(tick, 1000);
}

// Forgets everything but the key that locks, and shows the login.
export function leave(message = T.loggedOut) {
  if (!session) return;
  session.abort.abort();
  session = null;
  clearInterval(timer);
  uncover();
  hideWarning();
  dropPhotos();
  view.replaceChildren();
  // Nothing from the session is held on to.
  focusBeforeCover = focusBeforeWarning = undefined;
  forget();
  loggedOutView(message);
}

// The emergency keys: empties the page for good, at once, whatever it shows or
// waits for. Returns the session's token and the key that locks, for the last
// word to the server, or null if this was done before.
export function wipe() {
  if (untilEmptied.aborted) return null;
  const left = { token: session?.token ?? null, key: lockKeyNow() };
  emptied.abort();
  session?.abort.abort();
  session = null;
  clearInterval(timer);
  dropLockKey();
  dropPhotos();
  for (const input of view.querySelectorAll("input")) input.value = "";
  view.replaceChildren();
  status.textContent = "";
  document.body.replaceChildren();
  focusBeforeCover = focusBeforeWarning = undefined;
  forget();
  return left;
}

export async function call(body, signal = untilEmptied) {
  const res = await fetch("/api/call", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  if (res.headers.get("content-type") === "image/jpeg") return { ok: true, photo: await res.blob() };
  return res.json();
}

// A call for the open session. A session that has ended, or a locked site,
// clears the page.
export async function ask(body) {
  const mine = session;
  if (!mine) throw new Gone();
  let said;
  try {
    said = await call({ ...body, session: mine.token }, mine.abort.signal);
  } catch {
    said = { ok: false, code: "unreachable" };
  }
  if (mine !== session) throw new Gone();
  if (said.code === "session" || said.code === "closed") {
    leave();
    throw new Gone();
  }
  return said;
}

// After an answer to something that the database counts as use.
export function used() {
  if (!session) return;
  session.uses++;
  session.idleAt = Date.now() + IDLE_MS;
  session.heardAt = Date.now();
  hideWarning();
}

// Every 20 seconds: the page is still there. It isn't use.
async function alive() {
  const mine = session;
  const uses = mine.uses;
  mine.askedAt = Date.now();
  try {
    const said = await ask({ op: "alive" });
    if (!said.ok) return;
    mine.heardAt = Date.now();
    // Something used meanwhile knows better than this answer.
    if (mine.uses !== uses) return;
    mine.idleAt = Date.now() + said.idle * 1000;
    mine.endAt = Date.now() + said.ends * 1000;
  } catch {
    // the session ended: ask() has cleared the page
  }
}

function tick() {
  if (!session) return;
  const now = Date.now();
  if (now >= session.idleAt || now >= session.endAt || now - session.heardAt >= SILENCE_MS) return leave();
  if (session.idleAt - now <= WARN_MS) showWarning();
  else hideWarning();
  if (now - session.askedAt >= ALIVE_MS) alive();
}

let focusBeforeWarning;
function showWarning() {
  if (!warning.hidden) return;
  focusBeforeWarning = document.activeElement;
  warning.hidden = false;
  stay.focus();
}
function hideWarning() {
  if (warning.hidden) return;
  const inside = warning.contains(document.activeElement);
  warning.hidden = true;
  if (inside && focusBeforeWarning?.isConnected) focusBeforeWarning.focus();
}
// Looking at a list is use, so this asks for one and shows nothing of it.
async function stayLoggedIn() {
  try {
    const said = await ask({ op: "read", list: "reports" });
    if (said.ok) used();
  } catch {
    // the session ended: ask() has cleared the page
  }
}

// --- The cover ----------------------------------------------------------
// Covers what is shown while the window isn't in front, the tab is hidden or
// the passkey window is open.
let covered = false;
let clickNeeded = false;
let passkeyOpen = false;
let focusBeforeCover;

function coverUp() {
  if (!session || covered) return;
  focusBeforeCover = document.activeElement;
  covered = true;
  view.inert = true;
  view.classList.add("covered");
  status.classList.add("covered");
  cover.hidden = false;
  cover.firstElementChild.focus();
}
function uncover() {
  clickNeeded = false;
  if (!covered) return;
  covered = false;
  view.inert = false;
  view.classList.remove("covered");
  status.classList.remove("covered");
  cover.hidden = true;
  if (focusBeforeCover?.isConnected) focusBeforeCover.focus();
}
function lookedAway() {
  if (!session) return;
  clickNeeded = true;
  coverUp();
}

// The passkey window takes the focus itself, so that alone needs no click.
addEventListener("blur", () => {
  if (!passkeyOpen) lookedAway();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") lookedAway();
  else tick();
});
// Going to another page or closing this one: nothing of the session stays.
addEventListener("pagehide", () => leave());

export async function withPasskey(run) {
  passkeyOpen = true;
  coverUp();
  try {
    return await run();
  } finally {
    passkeyOpen = false;
    // A moment for the focus to come back.
    await new Promise((done) => setTimeout(done, 200));
    if (covered && !passkeyOpen) {
      if (!clickNeeded && document.hasFocus()) uncover();
      else clickNeeded = true;
    }
  }
}
