// Next.js runs this file as soon as the shell's code is here, before React
// starts on the page. Someone who agreed before goes straight to the map: ask
// for its code and the sightings now, so that they are on their way while
// React is still starting. Everyone else reads the terms first
// (consent-screen.tsx).
import { loadMap } from "@/app/_components/map-code";
import { POLICY_VERSION } from "@/app/_components/policy-version";
import { readAcceptedPolicyVersion } from "@/lib/device-storage";
import { askForSightings } from "@/lib/first-sightings";
import { forgetOldDemo } from "@/lib/old-demo";

forgetOldDemo();

// As in lib/start-script.ts: not on an address that doesn't exist.
if (window.location.pathname === "/" && readAcceptedPolicyVersion() === POLICY_VERSION) {
  // icepik-app.tsx shows a failure.
  loadMap().catch(() => {});
  askForSightings();
}
