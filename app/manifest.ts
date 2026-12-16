import type { MetadataRoute } from "next";
import { EN } from "@/lib/i18n/core";

// Lets a phone install ICEPik to its home screen. The colour is --surface
// (#1a1e22), the same as the viewport's theme-color in layout.tsx. The icons
// come from scripts/render-icons.mjs. Launching the installed app again
// brings up its open window rather than a second copy. The manifest is one
// file for every visitor, so its description is the English one
// (messages/en.json).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ICEPik",
    short_name: "ICEPik",
    description: EN["meta.description"],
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
