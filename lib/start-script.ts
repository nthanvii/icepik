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
//   failed    the app's code hasn't come (start-failed.tsx)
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
// map's files early. It finds the phone's language in its own lang attribute:
// that stays in the page, like the one on <html>.
//
// It also watches over the app's code. "failed" comes 3 seconds after a file
// that the browser couldn't get, or when no file has arrived for 30 seconds.
// The request for the map's files isn't one: without its answer the map only
// comes a little later.
// On a slow connection each one that does starts the 30 seconds anew: a
// script's load event reaches the document on its way down, but never the
// window. Code that comes after all takes the mark away with the others.
//
// lang: the language of the page. policyVersion: today's.
export function startScript(lang: LangCode, policyVersion: string) {
  const js = JSON.stringify;
  const enabled = enabledLanguages();
  // pickLang() uses nothing from outside itself, so its own source works in
  // the page too. "": not known here (development builds).
  const phoneLanguage = DEV
    ? `""`
    : enabled.length > 1
      ? `(${pickLang})(get(${js(LANGUAGE_KEY)}),navigator.languages||[navigator.language],${js(enabled)},${js(DEFAULT_LANG)})`
      : js(lang);
  // Storage that is blocked reads as empty: the terms show.
  return `${THEME_SCRIPT};(function(){function get(k){try{return localStorage.getItem(k)}catch(e){return null}}
var p=get(${js(POLICY_KEY)}),l=${phoneLanguage},m=[];
if(p===${js(policyVersion)}||l!==${js(lang)})m.push("hold");
if(p!==null)m.push("updated");
if(get(${js(BACKGROUND_MOTION_KEY)})==="off")m.push("still");
var r=document.documentElement,w,x,s;
function mark(){r.setAttribute("data-start",m.join(" "))}
function code(e){return e.target.tagName==="SCRIPT"&&e.target!==s}
function wait(ms){clearTimeout(w);w=setTimeout(function(){if(r.hasAttribute("data-start")){m.push("failed");mark()}},ms)}
mark();wait(30000);
document.addEventListener("load",function(e){if(code(e)&&!x)wait(30000)},true);
addEventListener("error",function(e){if(code(e)){x=1;wait(3000)}},true);
if(p===${js(policyVersion)}&&location.pathname==="/"){s=document.createElement("script");s.src="/api/map-files";s.nonce=document.currentScript.nonce;s.lang=l;document.head.append(s)}})()`;
}
