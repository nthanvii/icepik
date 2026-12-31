// The two emergency keys, on every screen and in every state:
//
//   Clear and log out   Esc twice, or the button. The page empties itself and
//                       is gone; the server hears of it on the way.
//   Lock everyone out   Ctrl+Shift+Enter, or the button. The page empties
//                       itself and keeps trying until the server has the lock.
//                       Only then it says so.
//
// The screen never waits for an answer. They delete nothing that a moderator
// did: they are there against somebody looking on.
import { h } from "./dom.js";
import { clearButton, lockButton, lockKeyNow, wipe } from "./session.js";
import { T } from "./texts.js";

const TWICE_MS = 700;
const AGAIN_MS = 2000;
const TRY_MS = 10_000;

// keepalive: the browser still sends it when the page is gone by then.
const end = (body, signal) =>
  fetch("/api/call", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "end", ...body }), keepalive: true, signal });

// The site's other tabs in this browser empty themselves too. "lock" comes from
// a tab without a key: whichever has one locks.
const tabs = new BroadcastChannel("emergency");
tabs.addEventListener("message", ({ data }) => (data === "lock" && lockKeyNow() ? lock() : clear(null)));

// tell: what the other tabs hear.
function clear(tell = "clear") {
  const left = wipe();
  // Emptied before: gone already, or waiting for the lock.
  if (!left) return;
  if (tell) tabs.postMessage(tell);
  // Without an answer the session ends by itself, because the page is silent.
  if (left.token) end({ session: left.token, lock_key: null, lock: false }).catch(() => {});
  // In place of this page in the history, so that Back doesn't lead here.
  location.replace("about:blank");
}

// While the lock hasn't reached the server: sends it once more.
let sendAgain = null;
// Closing the page can stop the lock. What the browser still sends then, it
// sends.
addEventListener("pagehide", () => sendAgain?.());

async function lock() {
  // Without a key there is nothing to lock with.
  if (!lockKeyNow()) return clear("lock");
  const { token, key } = wipe();
  tabs.postMessage("clear");
  const word = h("p", { id: "done", role: "status" });
  document.body.append(word);
  const body = { session: token, lock_key: key.value, lock: true };
  sendAgain = () => void end(body).catch(() => {});
  while (Date.now() < key.until) {
    let said = null;
    try {
      said = await (await end(body, AbortSignal.timeout(TRY_MS))).json();
    } catch {
      // no connection, or no answer: again below
    }
    if (said?.ok === true) {
      word.textContent = T.locked;
      break;
    }
    // The key no longer locks: the owner has unlocked the site since.
    if (said?.code === "session") break;
    await soon();
  }
  sendAgain = null;
}

// In a moment, or as soon as the connection is back.
const soon = () =>
  new Promise((done) => {
    const again = () => {
      clearTimeout(timer);
      removeEventListener("online", again);
      done();
    };
    const timer = setTimeout(again, AGAIN_MS);
    addEventListener("online", again);
  });

// --- The keys -------------------------------------------------------------
let escapedAt = -Infinity;
// While the passkey window is open, the keys go to it and not to the page. The
// Esc that closes it counts as the first one (passkey.js).
export function countEscape(at = performance.now()) {
  if (Math.abs(at - escapedAt) <= TWICE_MS) return clear();
  escapedAt = at;
}

addEventListener(
  "keydown",
  (event) => {
    // A key that is held down is one press.
    if (event.key === "Escape" && !event.repeat) countEscape(event.timeStamp);
    if (event.key === "Enter" && event.ctrlKey && event.shiftKey) {
      // Not also a press on whatever has the focus.
      event.preventDefault();
      event.stopPropagation();
      lock();
    }
  },
  { capture: true },
);
clearButton.addEventListener("click", () => clear());
lockButton.addEventListener("click", () => lock());
