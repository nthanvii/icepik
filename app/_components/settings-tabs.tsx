import type { MessageKey } from "@/lib/i18n/core";
import { BellIcon, GearIcon, PersonIcon, PinOutlineIcon, ShieldIcon } from "./icons";

// Settings' sections, shown as tabs beside the content on tablets and
// desktop, and as a list that opens each one on phones. The profile menu
// lists them too, with the same icons and words. Alerts isn't on /demo.
export type SettingsTab = "account" | "places" | "alerts" | "general" | "privacy";

// label and lead are message keys (messages/en.json), turned into text where
// they are shown. The Alerts section's lead comes from alerts.entryIntro.
export const SETTINGS_TABS: { id: SettingsTab; label: MessageKey; lead: MessageKey | null }[] = [
  { id: "account", label: "settings.tabAccount", lead: "settings.leadAccount" },
  { id: "places", label: "settings.tabPlaces", lead: "settings.leadPlaces" },
  { id: "alerts", label: "settings.tabAlerts", lead: null },
  { id: "general", label: "settings.tabGeneral", lead: "settings.leadGeneral" },
  { id: "privacy", label: "settings.tabPrivacy", lead: "settings.leadPrivacy" },
];

export const settingsTabs = (demo: boolean) => SETTINGS_TABS.filter((t) => !(demo && t.id === "alerts"));

export function SettingsTabIcon({ tab }: { tab: SettingsTab }) {
  switch (tab) {
    case "account":
      return <PersonIcon />;
    case "places":
      return <PinOutlineIcon />;
    case "alerts":
      return <BellIcon />;
    case "general":
      return <GearIcon />;
    case "privacy":
      return <ShieldIcon />;
  }
}
