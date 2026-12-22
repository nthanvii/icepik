// Every icon component, in the order of the pictures, with a plain name.
const one = (name) => () => name;
export const VARIANTS = {
  ChevronIcon: ["up", "down", "left", "right"].map((direction) => ({ direction })),
  PlaceIcon: ["home", "work", "custom"].map((name) => ({ name })),
  StatusIcon: ["verified", "unverified", "disputed"].map((status) => ({ status })),
};
export const TITLES = {
  PlaceIcon: ({ name }) => ({ home: "Home", work: "Work", custom: "Star" })[name],
  ReportsIcon: one("Reports"), DocumentIcon: one("Document"), BellIcon: one("Bell"), GearIcon: one("Gear"),
  ShieldIcon: one("Shield"), PersonIcon: one("Person"), FlagIcon: one("Flag"), CameraIcon: one("Camera"),
  CarIcon: one("Car"), BarrierIcon: one("Barrier"), PinIcon: one("Pin, filled"), PinOutlineIcon: one("Pin"),
  LocateIcon: one("Locate"), BookIcon: one("Book"), ScalesIcon: one("Scales"), SignpostIcon: one("Signpost"),
  WarningIcon: one("Warning"), InfoIcon: one("Information"), ThemeIcon: one("Light or dark"), TrashIcon: one("Bin"),
  PauseIcon: one("Pause"), PlayIcon: one("Play"), MoreIcon: one("Three dots"),
  SearchIcon: one("Search"), CloseIcon: one("Close"), PlusIcon: one("Plus"), MinusIcon: one("Minus"),
  ArrowIcon: one("Arrow"), UndoIcon: one("Undo"), CheckIcon: one("Tick"),
  ChevronIcon: ({ direction }) => `Chevron ${direction}`,
  StatusIcon: ({ status }) => ({ verified: "Verified (doesn't change)", unverified: "Unverified (doesn't change)", disputed: "Disputed (doesn't change)" })[status],
};
