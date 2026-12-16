import type { MetadataRoute } from "next";
import { translate } from "@/lib/i18n/core";
import { serverLanguage } from "@/lib/i18n/server";

// Lets a phone install ICEPik to its home screen. The colour is --surface
// (#1a1e22), the same as the viewport's theme-color in layout.tsx. The icons
// come from scripts/render-icons.mjs. Launching the installed app again
// brings up its open window rather than a second copy. The description is in
// the language picked from the request's Accept-Language, as the page's is
// (app/layout.tsx); reading the header makes the route dynamic, and proxy.ts
// adds Vary: Accept-Language, so a cache keeps one copy per language. The
// name is the brand's and stays as it is.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const language = await serverLanguage();
  return {
    id: "/",
    name: "ICEPik",
    short_name: "ICEPik",
    description: translate(language, "meta.description"),
    start_url: "/",
    scope: "/",
    display: "standalone",
    launch_handler: { client_mode: ["focus-existing", "auto"] },
    theme_color: "#1a1e22",
    background_color: "#1a1e22",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
