import type { ReactNode } from "react";
import { useT } from "@/lib/i18n/react";
import type { MessageKey } from "@/lib/i18n/core";

// Plain-language terms and privacy notice, shown first of all.
// The owner approved this text on 28 November 2026, the profile picture's
// part of "What this device keeps" on 14 December 2026, and the choice for
// keeping messages on 15 December 2026, photos on reports on 17 December 2026,
// the choice of light or dark on 22 December 2026, the closed Know Your
// Rights card, the choice of miles or kilometers and the distances in both units
// on 23 December 2026, the choice of language and what Vercel can tell from its
// download on 28 December 2026, what "Translate with Google" sends on 29
// December 2026, and on 30 December 2026 what the address search sends and that
// a sighting is deleted once it has left the map, and on 31 December 2026 what
// moderators can see and do, and what a block and its cookie keep. The words live in
// messages/en.json (one message per list item, tier 1); changing them changes
// the terms, so it needs the owner's approval and a new POLICY_VERSION
// (policy-version.ts).
const TERMS: MessageKey[] = [
  "policy.terms.sightings",
  "policy.terms.ownEyes",
  "policy.terms.noIdentifying",
  "policy.terms.noHarm",
  "policy.terms.moderation",
  "policy.terms.keepSecrets",
  "policy.terms.notLegalAdvice",
];

const PRIVACY: MessageKey[] = [
  "policy.privacy.noName",
  "policy.privacy.recoveryKey",
  "policy.privacy.sightingsPublic",
  "policy.privacy.photos",
  "policy.privacy.nobodySeesWho",
  "policy.privacy.moderators",
  "policy.privacy.blocked",
  "policy.privacy.blockCookie",
  "policy.privacy.location",
  "policy.privacy.blueDot",
  "policy.privacy.providers",
  "policy.privacy.addressSearch",
  "policy.privacy.translations",
  "policy.privacy.noAnonymity",
  "policy.privacy.alertsOptional",
  "policy.privacy.alertsServer",
  "policy.privacy.pushCompanies",
  "policy.privacy.lockedPhone",
  "policy.privacy.alertsLastOpened",
  "policy.privacy.alertsFarther",
  "policy.privacy.alertsEnd",
  "policy.privacy.noTracking",
  "policy.privacy.deviceKeeps",
  "policy.privacy.profilePicture",
  "policy.privacy.deleteAccount",
];

const tags = { lead: (chunks: ReactNode) => <strong>{chunks}</strong> };

// heading: h2 on the terms screen, h3 in Settings, under the dialog's own h2.
export function PolicyText({ heading: Heading = "h3" }: { heading?: "h2" | "h3" }) {
  const { t, tr } = useT();
  return (
    <div className="policy">
      <Heading>{t("policy.termsHeading")}</Heading>
      <ul>
        {TERMS.map((key) => (
          <li key={key}>{tr(key, undefined, tags)}</li>
        ))}
      </ul>

      <Heading>{t("policy.privacyHeading")}</Heading>
      <ul>
        {PRIVACY.map((key) => (
          <li key={key}>
            {tr(key, undefined, tags)}
            {/* Google's own words, in English in every language. */}
            {key === "policy.privacy.translations" && <p lang="en">{t("policy.privacy.googleDisclaimer")}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
