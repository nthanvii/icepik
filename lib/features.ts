// Features that ship switched off, in one place. Each is read on the server
// (which refuses what a switched-off feature would do) and on the phone
// (which then shows nothing of it). Switching one on is a change to this file,
// made when the owner approves the feature.
const SHIPPED = {
  // Photos on reports (PLAN.md): waits for the owner's approval of the layout
  // and the policy text, and switches on with the 23 December update.
  photos: false,
} as const;

export type Feature = keyof typeof SHIPPED;

// For the checks only: a build made with NEXT_PUBLIC_FEATURES_FOR_CHECKS
// naming features (for example "photos") has them on, so their screens can be
// checked against the stand-ins. next.config.ts empties it in production
// builds, so the phone and the server agree that it never applies there; the
// server also checks VERCEL_ENV when it runs.
const FOR_CHECKS = (process.env.NEXT_PUBLIC_FEATURES_FOR_CHECKS ?? "")
  .split(",")
  .map((name) => name.trim())
  .filter(Boolean);

export function featureOn(name: Feature): boolean {
  if (SHIPPED[name]) return true;
  if (typeof window === "undefined" && process.env.VERCEL_ENV === "production") return false;
  return FOR_CHECKS.includes(name);
}
