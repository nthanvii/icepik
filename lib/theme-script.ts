// What app/layout.tsx (on the server) and lib/theme.ts (in the browser) share.
// No React and no browser code here, so the server can load it.
export type Theme = "light" | "dark";

// localStorage: "light" or "dark", when the person picked one in the setup or
// in Settings. No key: the same as the device. Never a cookie: cookies travel
// to the server with every request.
export const THEME_KEY = "icepik.theme";

export const DARK_QUERY = "(prefers-color-scheme: dark)";

// The browser bar's colour in each mode: --surface in app/globals.css. Safari
// 26 and later ignores the tag and takes the page's background, which is
// --surface too.
export const THEME_COLOR: Record<Theme, string> = { dark: "#1a1e22", light: "#ffffff" };

// Runs before the first paint, so nobody sees a flash of the other mode. It
// adds the browser bar's tag itself: one that comes from Next.js (viewport's
// themeColor) is added again after the page has loaded, with the wrong
// colour. layout.tsx gives the script the page's nonce.
export const THEME_SCRIPT = `(function(){var d=document,c=null;try{c=localStorage.getItem(${JSON.stringify(THEME_KEY)})}catch(e){}
var t=c==="light"||c==="dark"?c:matchMedia(${JSON.stringify(DARK_QUERY)}).matches?"dark":"light";
d.documentElement.setAttribute("data-theme",t);
var m=d.createElement("meta");m.name="theme-color";m.content=${JSON.stringify(THEME_COLOR)}[t];d.head.appendChild(m)})()`;
