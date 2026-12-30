// The browser's side of a passkey. The database checks what comes out: it
// accepts only ES256, and only when the device has checked the person.
import { T } from "./texts.js";

const fromText = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
const toText = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const TIMEOUT_MS = 110_000; // the database's question is good for 2 minutes

export async function makePasskey(challenge) {
  const { rawId, response } = await navigator.credentials.create({
    publicKey: {
      challenge: fromText(challenge),
      rp: { id: location.hostname, name: T.passkeyName },
      // A new number every time, so that one passkey never replaces another.
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: T.passkeyName, displayName: T.passkeyName },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      // Discoverable: the database keeps no id of the passkey to ask for it by.
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
      attestation: "none",
      timeout: TIMEOUT_MS,
    },
  });
  return { id: rawId, client: toText(response.clientDataJSON), device: toText(response.getAuthenticatorData()), signature: null };
}

// A passkey that the database didn't take would stay in the device's list and
// be offered at the next login. Where the browser can, it is told to drop it.
export async function forgetPasskey(id) {
  try {
    await globalThis.PublicKeyCredential?.signalUnknownCredential?.({ rpId: location.hostname, credentialId: toText(id) });
  } catch {
    // the passkey stays in the list
  }
}

// id: the passkey used at login, so the device doesn't ask which one again. It
// is kept only in this page's memory. signal: closes the window when the
// session ends under it.
export async function signWithPasskey(challenge, id, signal) {
  const credential = await navigator.credentials.get({
    signal,
    publicKey: {
      challenge: fromText(challenge),
      rpId: location.hostname,
      allowCredentials: id ? [{ type: "public-key", id }] : [],
      userVerification: "required",
      timeout: TIMEOUT_MS,
    },
  });
  const { response } = credential;
  return {
    id: credential.rawId,
    client: toText(response.clientDataJSON),
    device: toText(response.authenticatorData),
    signature: toText(response.signature),
  };
}
