// Logging in, and setting up a first passkey. After every kind of failure the
// same words, and the server takes the same time.
import { h } from "./dom.js";
import { forgetPasskey, makePasskey, signWithPasskey } from "./passkey.js";
import { begin, call, say, show, untilEmptied } from "./session.js";
import { T } from "./texts.js";

let entered = () => {};
export function whenLoggedIn(show) {
  entered = show;
}

const field = (label, props) => {
  const input = h("input", { required: true, maxlength: 100, spellcheck: "false", autocapitalize: "none", autocorrect: "off", ...props });
  return { input, row: h("p", { class: "field" }, h("label", { for: props.id }, label), input) };
};

// given: what stays typed after setting up a passkey.
export function showLogin(message = "", given) {
  form(false, message, given);
}

function form(setup, message = "", given = {}) {
  const name = field(T.loginName, { id: "name", name: "username", autocomplete: "username", type: "text" });
  const password = field(T.password, { id: "password", name: "password", autocomplete: "current-password", type: "password" });
  const code = setup && field(T.setupCode, { id: "code", name: "code", autocomplete: "one-time-code", type: "text" });
  name.input.value = given.name ?? "";
  password.input.value = given.password ?? "";
  const submit = h("button", { type: "submit", class: "primary" }, setup ? T.makePasskey : T.logInWithPasskey);
  let busy = false;

  const attempt = async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    submit.setAttribute("aria-disabled", "true");
    say(T.pleaseWait);
    const typed = { name: name.input.value, password: password.input.value };
    try {
      const asked = await call({ op: "start", action: setup ? "setup" : "login" });
      if (!asked.ok) return say(T.unreachable);
      let proof;
      try {
        proof = setup ? await makePasskey(asked.challenge, untilEmptied) : await signWithPasskey(asked.challenge, undefined, untilEmptied);
      } catch {
        return say(T.loginFailed);
      }
      const { id, ...answer } = proof;
      const said = await call({ op: "login", ...typed, challenge: asked.challenge, ...answer, code: setup ? code.input.value : null });
      // Refused, so the database didn't keep the new passkey. (Without an
      // answer it may have, and then it stays.)
      if (setup && !said.ok && said.code === "login") await forgetPasskey(id);
      // Another screen may be open by now: then this answer is no longer wanted.
      if (!submit.isConnected) return;
      if (!said.ok) return say(said.code === "login" ? T.loginFailed : T.unreachable);
      if (setup) return showLogin(T.passkeyMade, typed);
      say();
      begin(said, id);
      entered();
    } catch {
      say(T.unreachable);
    } finally {
      busy = false;
      submit.removeAttribute("aria-disabled");
    }
  };

  const heading = h("h1", {}, setup ? T.setUpPasskey : T.logIn);
  const other = h("button", { type: "button", class: "link", onclick: () => (setup ? form(false) : form(true)) }, setup ? T.backToLogin : T.firstTime);
  say(message);
  show(
    [
      h(
        "main",
        {},
        heading,
        h("form", { method: "post", onsubmit: attempt }, name.row, password.row, code?.row, submit),
        setup && h("p", { class: "note" }, T.keepPassword),
        other,
      ),
    ],
    given.name ? submit : name.input,
  );
  if (!globalThis.PublicKeyCredential) say(T.noPasskeys);
}
