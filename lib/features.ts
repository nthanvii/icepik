// Features that ship switched off, in one place. Each is read on the server
// (which refuses what a switched-off feature would do) and on the phone
// (which then shows nothing of it). Switching one on is a change to this file,
// made when the owner approves the feature.
const SHIPPED = {
  // Photos on reports (PLAN.md): switched on 17 December 2026, with the
  // owner's approval of the layout and the policy text (POLICY_VERSION
  // 2026-12-17).
  photos: true,
  // Photos on the demo (/demo), which also needs "photos": off until the
  // demo project has the photo migration, the purge-photos function and its
  // Vault secrets (docs/database-handoff.md, "Owner steps for photos").
  demoPhotos: false,
  // The button "Translate with Google" under a sighting: switched on 29
  // December 2026, with the owner's approval of the policy text
  // (POLICY_VERSION 2026-12-29). /demo never has it.
  descriptionTranslation: true,
} as const;

export type Feature = keyof typeof SHIPPED;

// For the checks only: a build made with NEXT_PUBLIC_FEATURES_FOR_CHECKS
// naming features (for example "photos") has them on, or off with a minus in
// front ("-photos"), so that both can be checked against the stand-ins,
// whatever is shipped. next.config.ts empties it in production
// builds, so the phone and the server agree that it never applies there; the
// server also checks VERCEL_ENV when it runs.
const FOR_CHECKS = (process.env.NEXT_PUBLIC_FEATURES_FOR_CHECKS ?? "")
  .split(",")
  .map((name) => name.trim())
  .filter(Boolean);

export function featureOn(name: Feature): boolean {
  if (typeof window === "undefined" && process.env.VERCEL_ENV === "production") return SHIPPED[name];
  if (FOR_CHECKS.includes(`-${name}`)) return false;
  return SHIPPED[name] || FOR_CHECKS.includes(name);
}

// Photos on the real map, or on the demo when demo is true.
export function photosOn(demo: boolean): boolean {
  return featureOn("photos") && (!demo || featureOn("demoPhotos"));
}
