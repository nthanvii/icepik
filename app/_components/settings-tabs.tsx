import { BellIcon, GearIcon, PersonIcon, PinOutlineIcon, ShieldIcon } from "./icons";

// Settings' sections, shown as tabs beside the content on tablets and
// desktop, and as a list that opens each one on phones. The profile menu
// lists them too, with the same icons and words. Alerts isn't on /demo.
export type SettingsTab = "account" | "places" | "alerts" | "general" | "privacy";

export const SETTINGS_TABS: { id: SettingsTab; label: string; lead: string }[] = [
  { id: "account", label: "Account", lead: "Who you are on ICEPik, and how to get back in on another phone." },
  {
    id: "places",
    label: "Places",
    lead: "Kept on this device only and never sent anywhere. ICEPik checks them against the sightings already on your map.",
  },
  { id: "alerts", label: "Alerts", lead: "" },
  { id: "general", label: "General", lead: "How ICEPik looks and starts on this device." },
  { id: "privacy", label: "Privacy", lead: "What ICEPik keeps, and how to remove it." },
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
