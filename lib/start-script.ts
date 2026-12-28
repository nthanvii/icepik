// The inline script of app/layout.tsx: what has to be right before the page
// first shows and only this browser knows. No React and no browser code here,
// so the server can load it.
//
// The server draws the terms (consent-screen.tsx) for everyone, because it
// can't know who agreed already. The script leaves marks on <html>, and
// app/base.css follows them until the app shell has read the same things
// and takes the marks away (useStartMarks in icepik-app.tsx). data-start is a
// list of words, or empty:
//   hold      don't show the terms: the person agreed to this version, or
//             this phone's language isn't the one the server picked
//   updated   the person agreed to an earlier version
//   still     the moving background is turned off
import { DEFAULT_LANG, enabledLanguages, type LangCode } from "./i18n/languages";
import { pickLang } from "./i18n/pick";
import { THEME_SCRIPT } from "./theme-script";

// The localStorage keys that lib/device-storage.ts and this script share.
export const POLICY_KEY = "icepik.policy-version";
// The language chosen in ICEPik: a code from i18n/languages.ts. No key: follow
// the phone's languages. It stays in this browser: a language can hint at where
// someone is from. The one exception is the language being read in, which goes
// to the server with a press on "Translate with Google" (sighting-description.tsx).
export const LANGUAGE_KEY = "icepik.language";
// "on" or "off": the moving background (Settings, "Moving background").
export const BACKGROUND_MOTION_KEY = "icepik.background-motion";

// In development builds of the translations the phone may show a language
// that the server doesn't know (lib/i18n/dev.ts).
const DEV = process.env.NEXT_PUBLIC_I18N_DEV === "1";

// Someone who agreed to this version goes straight to the map: for them the
// script also adds app/api/map-files/route.ts to the page, which asks for the
// map's files early.
//
// lang: the language of the page. policyVersion: today's.
export function startScript(lang: LangCode, policyVersion: string) {
  const js = JSON.stringify;
  const enabled = enabledLanguages();
  // pickLang() uses nothing from outside itself, so its own source works in
  // the page too.
  const otherLanguage = DEV
    ? "true"
    : enabled.length > 1
      ? `(${pickLang})(get(${js(LANGUAGE_KEY)}),navigator.languages||[navigator.language],${js(enabled)},${js(DEFAULT_LANG)})!==${js(lang)}`
      : "false";
  // Storage that is blocked reads as empty: the terms show.
  return `${THEME_SCRIPT};(function(){function get(k){try{return localStorage.getItem(k)}catch(e){return null}}
var p=get(${js(POLICY_KEY)}),m=[];
if(p===${js(policyVersion)}||${otherLanguage})m.push("hold");
if(p!==null)m.push("updated");
if(get(${js(BACKGROUND_MOTION_KEY)})==="off")m.push("still");
document.documentElement.setAttribute("data-start",m.join(" "));
if(p===${js(policyVersion)}&&/^\\/(demo)?$/.test(location.pathname)){var s=document.createElement("script");s.src="/api/map-files";s.nonce=document.currentScript.nonce;document.head.append(s)}})()`;
}
