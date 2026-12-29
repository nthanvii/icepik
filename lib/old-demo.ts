// ICEPik had a demo at /demo until January 2027, with its own database. What it
// kept in this browser is of no use any more and goes the next time ICEPik
// opens (instrumentation-client.ts): its saved places, setup and emoji, and the
// cookies of its account, which would otherwise travel with every request.
const KEYS = ["icepik.demo.places", "icepik.demo.custom-places", "icepik.demo.setup", "icepik.demo.avatar-emoji"];
const COOKIE = "sb-icepik-demo-auth-token";

export function forgetOldDemo() {
  try {
    for (const key of KEYS) window.localStorage.removeItem(key);
    for (const cookie of document.cookie.split("; ")) {
      const name = cookie.split("=")[0];
      if (name.startsWith(COOKIE)) document.cookie = `${name}=; Max-Age=0; path=/`;
    }
  } catch {
    // Storage is blocked: then the demo kept nothing here either.
  }
}
