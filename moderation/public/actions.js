// Everything a moderator does. Each action is signed by a fresh touch of the
// passkey, for exactly this action with exactly these choices.
import { h } from "./dom.js";
import { signWithPasskey } from "./passkey.js";
import { aside, ask, say, session, show, used, withPasskey } from "./session.js";
import { T } from "./texts.js";
import { go, latest, photos, run } from "./views.js";

// One action: the server's question for it, the passkey, the action. Returns
// the server's answer, or why there is none.
async function act(action, handle, choices) {
  const passkeyId = session.passkeyId;
  const asked = await ask({ op: "question", action, handle, choices });
  if (!asked.ok) return asked;
  let proof;
  try {
    proof = await withPasskey(() => signWithPasskey(asked.challenge, passkeyId));
  } catch {
    return { ok: false, code: "cancelled" };
  }
  const { client, device, signature } = proof;
  const said = await ask({ op: "act", action, handle, choices, challenge: asked.challenge, client, device, signature });
  // The database only counts what remains once the passkey was right.
  if (said.left) {
    latest.left = said.left;
    used();
  }
  return said;
}

// After these the question can be asked again; the others change what is there.
const STAYS = ["cancelled", "passkey", "limit", "busy"];
const failed = (code) => T.failed[code] ?? T.failed.input;

let working = false;
// Runs one action and says how it went. then: what to show after it worked.
export function perform(action, handle, choices, { list, then }) {
  return run(async () => {
    if (working) return;
    working = true;
    try {
      say(T.pleaseWait);
      const said = await act(action, handle, choices);
      if (said.ok) return then(said);
      if (STAYS.includes(said.code)) return say(failed(said.code));
      go(list, { message: failed(said.code) });
    } finally {
      working = false;
    }
  });
}

// --- Why ----------------------------------------------------------------
// Asks for the reason, then for the passkey. takeOff: the report was confirmed.
function reason({ action, handle, list, more, choices = {}, takeOff = false, then }) {
  let back;
  const radios = Object.entries(T.choices).map(([value, label]) =>
    h("label", { class: "choice" }, h("input", { type: "radio", name: "reason", value, required: true }), label),
  );
  const box = takeOff && h("input", { type: "checkbox", checked: true });
  const submit = (event) => {
    event.preventDefault();
    const chosen = new FormData(event.target).get("reason");
    perform(action, handle, { reason: chosen, ...choices, ...(box ? { take_off: box.checked } : {}) }, { list, then: (said) => then(said, back) });
  };
  back = aside([
    h(
      "main",
      {},
      h("h1", { id: "why" }, T.why[action]),
      h(
        "form",
        { method: "post", onsubmit: submit },
        h("fieldset", { "aria-labelledby": "why" }, radios),
        takeOff && h("p", {}, T.secondHasToAgree),
        box && h("label", { class: "choice" }, box, T.takeOffNow),
        h("p", { class: "note" }, T.logged(T.more[more](latest.left[more]))),
        h(
          "div",
          { class: "actions between" },
          h("button", { type: "button", onclick: () => (say(), back()) }, T.cancel),
          h("button", { type: "submit", class: "primary" }, T.goOn),
        ),
      ),
    ),
  ]);
  say();
}

// --- The account behind a report -----------------------------------------
export function seeAccount(report, list) {
  reason({ action: "open", handle: report.handle, list, more: "open", then: (said) => showAccount(said.account, list) });
}

// After an action on the account or a report: back to the list, with what
// happened.
export const finished = (list) => (answer) => {
  const done = answer.done === "blocked" && answer.asked ? "blockedAndAsked" : answer.done;
  go(list, { message: T.done[done](answer.days) });
};

function showAccount(account, list) {
  say();
  const back = h("button", { type: "button", onclick: () => go(list) }, T.back);
  if (account.gone) return show([h("main", {}, h("h1", {}, T.seeAccount), h("p", {}, T.accountGone), back)]);

  const fact = (name, value) => [h("div", {}, h("dt", {}, name), h("dd", {}, value))];
  const others = account.others.map((other, i) => {
    const id = `other-${i}`;
    const words = other.text === null ? [T.noText, other.photos.length > 0 && T.photoCount(other.photos.length)].filter(Boolean).join(", ") : T.quoted(other.text);
    return h("li", {}, h("p", { id }, `${T.kinds[other.kind]}: ${words}`), photos(other, id));
  });
  const block = (days) =>
    h(
      "button",
      {
        type: "button",
        "aria-describedby": "block-for",
        onclick: () => reason({ action: "block", handle: account.case, list, more: "block", choices: { days }, then: finished(list) }),
      },
      T.days(days),
    );
  const remove = h(
    "button",
    { type: "button", onclick: () => reason({ action: "delete", handle: account.case, list, more: "delete", then: finished(list) }) },
    T.askDelete,
  );
  show([
    h(
      "main",
      {},
      h("div", { class: "heading" }, h("h1", {}, T.caseNumber(account.case_number)), h("p", { class: "note" }, T.onlyThisVisit)),
      h(
        "dl",
        {},
        fact(T.liveReports, T.live[account.live]),
        fact(T.disputedShare, T.share[account.disputed]),
        fact(T.postedSoFar, T.posted[account.posted]),
        fact(T.accountAge, T.accountAges[account.age]),
      ),
      h("h2", {}, T.otherOfAccount),
      others.length ? h("ul", {}, others) : h("p", { class: "note" }, T.noOthers),
      account.block_needs_second && h("p", {}, T.postedALot),
      h("div", { class: "actions" }, h("span", { id: "block-for" }, T.blockFor), block(1), block(7), block(30)),
      h("div", { class: "actions between" }, remove, back),
    ),
  ]);
}
