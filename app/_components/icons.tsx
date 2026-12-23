import { LineIcon, MorphIcon } from "./morph";
import type { Status } from "@/lib/sightings";

// One family: a 2-unit line on a 24-unit grid, round ends, and big smooth
// corners, like something worn by water. A body's path is its outer edge, and
// what is inside it stays at least 1 unit clear of the line, so it reads as a
// gap once the icon is filled (morph.tsx, morph.css).
const LINE = 2;

const ink = { fill: "none", stroke: "currentColor", strokeWidth: LINE, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function PinIcon() {
  return (
    <MorphIcon
      className="detail-pin"
      viewBox="0 0 24 32"
      weight={LINE}
      reach={11.5}
      body="M12 1C5.9 1 1 5.8 1 11.8 1 20.2 8.7 27 11 30.4a1.2 1.2 0 0 0 2 0C15.3 27 23 20.2 23 11.8 23 5.8 18.1 1 12 1Z"
      details={<circle cx="12" cy="12" r="3.75" fill="currentColor" />}
    />
  );
}

export function CloseIcon() {
  return <LineIcon className="close-icon" weight={LINE} lines={["M18.25 5.75l-12.5 12.5", "M18.25 18.25l-12.5-12.5"]} />;
}

const CHEVRON_PATH = {
  up: "M5.5 15l6.5-6.5 6.5 6.5",
  down: "M5.5 9l6.5 6.5 6.5-6.5",
  left: "M15 5.5 8.5 12l6.5 6.5",
  right: "M9 5.5l6.5 6.5L9 18.5",
};

export function ChevronIcon({ direction }: { direction: keyof typeof CHEVRON_PATH }) {
  return <LineIcon className="chevron" weight={LINE} lines={[CHEVRON_PATH[direction]]} />;
}

// A lens with the light on its top left, as on the glass it sits in.
export function SearchIcon() {
  return (
    <MorphIcon
      className="search-icon"
      weight={LINE}
      reach={8.25}
      body="M10.5 2.25a8.25 8.25 0 1 1 0 16.5 8.25 8.25 0 0 1 0-16.5Z"
      details={<path d="M6.9 10.5a3.6 3.6 0 0 1 3.6-3.6" {...ink} />}
      extra={<path d="m16.7 16.7 4.3 4.3" {...ink} />}
    />
  );
}

// A list on a card: the Reports tab.
export function ReportsIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={10}
      body="M8 2.5h8A5.5 5.5 0 0 1 21.5 8v8a5.5 5.5 0 0 1-5.5 5.5H8A5.5 5.5 0 0 1 2.5 16V8A5.5 5.5 0 0 1 8 2.5Z"
      details={<path d="M7.5 9h.01M11.5 9h5M7.5 15h.01M11.5 15h5" {...ink} strokeWidth={2.2} />}
    />
  );
}

export function DocumentIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={9.5}
      body="M4 6.2A4.2 4.2 0 0 1 8.2 2h5.21a2.4 2.4 0 0 1 1.69.7l4.2 4.2a2.4 2.4 0 0 1 .7 1.69V17.8a4.2 4.2 0 0 1-4.2 4.2H8.2A4.2 4.2 0 0 1 4 17.8Z"
      details={<path d="M8.75 8h2.5M8.75 12.25h6.5M8.75 16.5h6.5" {...ink} />}
    />
  );
}

export function ShieldIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={9.5}
      body="M10.9 2.1a3 3 0 0 1 2.2 0l5.5 2.2A3 3 0 0 1 20.5 7.1V11c0 5.2-3.2 9.1-7.5 10.9a2.6 2.6 0 0 1-2 0C6.7 20.1 3.5 16.2 3.5 11V7.1a3 3 0 0 1 1.9-2.8Z"
      details={<path d="M12 10.25v3.5M12 9.25a.75.75 0 1 1 0 1.5.75.75 0 0 1 0-1.5Z" {...ink} strokeWidth={2.2} />}
    />
  );
}

export function ArrowIcon() {
  return <LineIcon className="arrow" weight={LINE} lines={["M19 12H5", "M13 6l6 6-6 6"]} />;
}

// A map pin, for the empty report list.
export function PinOutlineIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={9}
      body="M12 1.5a8.5 8.5 0 0 0-8.5 8.5c0 5.2 4.7 9 7.3 12a1.6 1.6 0 0 0 2.4 0c2.6-3 7.3-6.8 7.3-12A8.5 8.5 0 0 0 12 1.5Z"
      details={<circle cx="12" cy="10" r="2.6" fill="currentColor" />}
    />
  );
}

export function LocateIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={7.75}
      body="M12 4.25a7.75 7.75 0 1 1 0 15.5 7.75 7.75 0 0 1 0-15.5Z"
      details={<circle cx="12" cy="12" r="2.6" fill="currentColor" />}
      extra={<path d="M12 1.75V5M12 19v3.25M1.75 12H5M19 12h3.25" {...ink} />}
    />
  );
}

export function PlusIcon() {
  return <LineIcon weight={LINE} lines={["M12 4.5v15", "M4.5 12h15"]} />;
}

export function CameraIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={9.5}
      body="M2 8.7a2.5 2.5 0 0 1 2.5-2.5h1.93a1 1 0 0 0 .86-.49l1.04-1.73A1.6 1.6 0 0 1 9.71 3.2h4.58a1.6 1.6 0 0 1 1.38.78l1.04 1.73a1 1 0 0 0 .86.49H19.5A2.5 2.5 0 0 1 22 8.7v7.9a3.8 3.8 0 0 1-3.8 3.8H5.8A3.8 3.8 0 0 1 2 16.6Z"
      details={<circle cx="12" cy="12.75" r="3.25" {...ink} />}
    />
  );
}

// The cover tool's Undo: an arrow curving back.
export function UndoIcon() {
  return <LineIcon weight={LINE} lines={["M4.5 9.5H14a5.25 5.25 0 0 1 0 10.5h-3.5", "M9 14 4.5 9.5 9 5"]} />;
}

// Remove: a bin.
export function TrashIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={7.5}
      body="M5.1 8.29A1.2 1.2 0 0 1 6.29 7h11.42a1.2 1.2 0 0 1 1.19 1.29l-.78 10.35a3.2 3.2 0 0 1-3.19 2.96H9.07a3.2 3.2 0 0 1-3.19-2.96Z"
      details={<path d="M10 11.5v5.5M14 11.5v5.5" {...ink} />}
      extra={<path d="M4 4.75h16M10 2.25h4" {...ink} />}
    />
  );
}

export function MinusIcon() {
  return <LineIcon weight={LINE} lines={["M4.5 12h15"]} />;
}

// The lava lamp's pause button: pause while it moves, play while it's still.
export function PauseIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={3.75}
      body="M7 3.5A2.75 2.75 0 0 1 9.75 6.25v11.5a2.75 2.75 0 0 1-5.5 0V6.25A2.75 2.75 0 0 1 7 3.5ZM17 3.5a2.75 2.75 0 0 1 2.75 2.75v11.5a2.75 2.75 0 0 1-5.5 0V6.25A2.75 2.75 0 0 1 17 3.5Z"
    />
  );
}

export function PlayIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={7}
      body="M5.5 6.2A3 3 0 0 1 10 3.6l9.2 5.8a3 3 0 0 1 0 5.2L10 20.4a3 3 0 0 1-4.5-2.6Z"
    />
  );
}

export function GearIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={10}
      body="M9.24 4.85A0.9 0.9 0 0 0 9.79 4.12L9.9 3.17A1.1 1.1 0 0 1 10.99 2.2L13.01 2.2A1.1 1.1 0 0 1 14.1 3.17L14.21 4.12A0.9 0.9 0 0 0 14.76 4.85L15.11 4.99A0.9 0.9 0 0 0 16.01 4.86L16.76 4.27A1.1 1.1 0 0 1 18.22 4.36L19.64 5.78A1.1 1.1 0 0 1 19.73 7.24L19.14 7.99A0.9 0.9 0 0 0 19.01 8.89L19.15 9.24A0.9 0.9 0 0 0 19.88 9.79L20.83 9.9A1.1 1.1 0 0 1 21.8 10.99L21.8 13.01A1.1 1.1 0 0 1 20.83 14.1L19.88 14.21A0.9 0.9 0 0 0 19.15 14.76L19.01 15.11A0.9 0.9 0 0 0 19.14 16.01L19.73 16.76A1.1 1.1 0 0 1 19.64 18.22L18.22 19.64A1.1 1.1 0 0 1 16.76 19.73L16.01 19.14A0.9 0.9 0 0 0 15.11 19.01L14.76 19.15A0.9 0.9 0 0 0 14.21 19.88L14.1 20.83A1.1 1.1 0 0 1 13.01 21.8L10.99 21.8A1.1 1.1 0 0 1 9.9 20.83L9.79 19.88A0.9 0.9 0 0 0 9.24 19.15L8.89 19.01A0.9 0.9 0 0 0 7.99 19.14L7.24 19.73A1.1 1.1 0 0 1 5.78 19.64L4.36 18.22A1.1 1.1 0 0 1 4.27 16.76L4.86 16.01A0.9 0.9 0 0 0 4.99 15.11L4.85 14.76A0.9 0.9 0 0 0 4.12 14.21L3.17 14.1A1.1 1.1 0 0 1 2.2 13.01L2.2 10.99A1.1 1.1 0 0 1 3.17 9.9L4.12 9.79A0.9 0.9 0 0 0 4.85 9.24L4.99 8.89A0.9 0.9 0 0 0 4.86 7.99L4.27 7.24A1.1 1.1 0 0 1 4.36 5.78L5.78 4.36A1.1 1.1 0 0 1 7.24 4.27L7.99 4.86A0.9 0.9 0 0 0 8.89 4.99Z"
      details={<circle cx="12" cy="12" r="2.75" fill="currentColor" />}
    />
  );
}

// Home, work, or a place someone added and named (a star).
export function PlaceIcon({ name }: { name: "home" | "work" | "custom" }) {
  if (name === "custom") return <MorphIcon weight={LINE} reach={7} body="M10.49 5.07A1.7 1.7 0 0 1 13.51 5.07L14.99 7.97A0.8 0.8 0 0 0 15.58 8.4L18.78 8.9A1.7 1.7 0 0 1 19.72 11.78L17.42 14.08A0.8 0.8 0 0 0 17.2 14.77L17.71 17.98A1.7 1.7 0 0 1 15.26 19.76L12.36 18.29A0.8 0.8 0 0 0 11.64 18.29L8.74 19.76A1.7 1.7 0 0 1 6.29 17.98L6.8 14.77A0.8 0.8 0 0 0 6.58 14.08L4.28 11.78A1.7 1.7 0 0 1 5.22 8.9L8.42 8.4A0.8 0.8 0 0 0 9.01 7.97Z" />;
  return name === "home" ? (
    <MorphIcon
      weight={LINE}
      reach={10}
      body="M10.46 3.19a2.4 2.4 0 0 1 3.08 0l6.87 5.75a2.2 2.2 0 0 1 .79 1.69V17.2a4 4 0 0 1-4 4H6.8a4 4 0 0 1-4-4v-6.57a2.2 2.2 0 0 1 .79-1.69Z"
      details={<path d="M12 13.5v3.75" {...ink} strokeWidth={2.5} />}
    />
  ) : (
    <MorphIcon
      weight={LINE}
      reach={8}
      body="M6.3 6.5h11.4a4.3 4.3 0 0 1 4.3 4.3v6.4a4.3 4.3 0 0 1-4.3 4.3H6.3A4.3 4.3 0 0 1 2 17.2v-6.4a4.3 4.3 0 0 1 4.3-4.3Z"
      details={<path d="M6.5 13h11" {...ink} />}
      extra={<path d="M8.25 6V5.5a2.25 2.25 0 0 1 2.25-2.25h3a2.25 2.25 0 0 1 2.25 2.25V6" {...ink} />}
    />
  );
}

// The three statuses don't morph: how they look is what they say.
export function StatusIcon({ status }: { status: Status }) {
  if (status === "verified") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="currentColor" />
        <path
          d="m8 12.3 2.7 2.7 5.3-5.6"
          fill="none"
          stroke="#fff"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (status === "disputed") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M9 9.2a3 3 0 1 1 4.3 2.7c-.9.4-1.3 1.1-1.3 2v.6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="12" cy="18" r="1.3" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {/* A dark edge in light mode, where the yellow is too faint (globals.css). */}
      <path className="status-edge" d="M12 4 21 19.5H3Z" fill="none" strokeWidth="4.5" strokeLinejoin="round" />
      <path d="M12 4 21 19.5H3Z" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 9.5v4.5" stroke="#1d1f26" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="16.8" r="1.2" fill="#1d1f26" />
    </svg>
  );
}

// Settings' Account: a head and shoulders.
export function PersonIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={5}
      body="M12 1.75a5 5 0 1 1 0 10 5 5 0 0 1 0-10ZM12 13.5c5 0 8.75 2.7 8.75 5.7 0 1.9-1.3 2.8-3.25 2.8h-11c-1.95 0-3.25-.9-3.25-2.8 0-3 3.75-5.7 8.75-5.7Z"
    />
  );
}

// Light or dark: half and half. Filled, the two halves have changed places.
export function ThemeIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={9.75}
      body="M12 2.25a9.75 9.75 0 1 1 0 19.5 9.75 9.75 0 0 1 0-19.5Z"
      details={<path d="M12 5.75a6.25 6.25 0 0 1 0 12.5Z" fill="currentColor" />}
    />
  );
}

// Settings' Alerts.
export function BellIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={8.5}
      body="M12 1.75A7 7 0 0 0 5 8.75v2.6c0 1-.3 1.9-.86 2.7l-.95 1.35A1.9 1.9 0 0 0 4.75 18.4h14.5a1.9 1.9 0 0 0 1.56-3l-.95-1.35a4.7 4.7 0 0 1-.86-2.7v-2.6a7 7 0 0 0-7-7Z"
      extra={<path d="M9.75 21.25a4.5 4.5 0 0 0 4.5 0" {...ink} />}
    />
  );
}

// Know Your Rights: "For everyone", an open book.
export function BookIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={8.5}
      body="M12 5.6C10 4.3 7.5 3.7 4.7 3.7A2.5 2.5 0 0 0 2.2 6.2v10.1a2.5 2.5 0 0 0 2.3 2.5c2.5.15 4.6.75 6.5 1.9a2 2 0 0 0 2 0c1.9-1.15 4-1.75 6.5-1.9a2.5 2.5 0 0 0 2.3-2.5V6.2a2.5 2.5 0 0 0-2.5-2.5c-2.8 0-5.3.6-7.3 1.9Z"
      details={<path d="M12 9.5v7.5" {...ink} />}
    />
  );
}

// Know Your Rights: "If you need them" (legal help), scales.
export function ScalesIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={4}
      body="M1.25 11.75h9.5v1.25a4.75 4.75 0 0 1-9.5 0ZM13.25 11.75h9.5v1.25a4.75 4.75 0 0 1-9.5 0Z"
      extra={<path d="M12 2.5V21M8 21.25h8M6 11.5V6h12v5.5" {...ink} />}
    />
  );
}

// Know Your Rights: "Report abuse or misconduct", a flag.
export function FlagIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={7}
      body="M5 4.6c3.3-2 6-1.6 8.3-.7 1.7.7 3.3.9 5 .4a1.75 1.75 0 0 1 2.2 1.7v7.2a2.3 2.3 0 0 1-1.6 2.2c-2.5.8-4.6.4-6.7-.4-2.3-.9-4.5-1-7.2.6Z"
      extra={<path d="M5 3v18.75" {...ink} />}
    />
  );
}

// Know Your Rights: "For specific situations", a signpost.
export function SignpostIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={4.5}
      body="M4 4.3a1.6 1.6 0 0 1 1.6-1.6h10.35a1.6 1.6 0 0 1 1.12.45l2.65 2.59a1.2 1.2 0 0 1 0 1.72l-2.65 2.59a1.6 1.6 0 0 1-1.12.45H5.6A1.6 1.6 0 0 1 4 8.9ZM20 13.2a1.6 1.6 0 0 0-1.6-1.6H8.05a1.6 1.6 0 0 0-1.12.45l-2.65 2.59a1.2 1.2 0 0 0 0 1.72l2.65 2.59a1.6 1.6 0 0 0 1.12.45H18.4a1.6 1.6 0 0 0 1.6-1.6Z"
      extra={<path d="M12 19.5v2.75M12 1.75v.75" {...ink} />}
    />
  );
}

// A note that warns: a triangle.
export function WarningIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={7.5}
      body="M9.38 3.66a3 3 0 0 1 5.24 0l6.97 12.67A3.1 3.1 0 0 1 18.88 21H5.12a3.1 3.1 0 0 1-2.71-4.67Z"
      details={<path d="M12 9v4M12 16.75v.01" {...ink} strokeWidth={2.2} />}
    />
  );
}

// A note that tells: a circled "i".
export function InfoIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={9.75}
      body="M12 2.25a9.75 9.75 0 1 1 0 19.5 9.75 9.75 0 0 1 0-19.5Z"
      details={<path d="M12 11.5v5M12 7.5v.01" {...ink} strokeWidth={2.2} />}
    />
  );
}

// A step that's done (the setup's sidebar), or a chosen option.
export function CheckIcon() {
  return <LineIcon weight={LINE} lines={["M4.75 12.5l4.75 4.75L19.25 7"]} />;
}

// "What did you see?": a car (Vehicle), from the front.
export function CarIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={8.5}
      body="M4.58 9.33A1.6 1.6 0 0 0 4.92 8.8l1.64-4.24A2.6 2.6 0 0 1 8.98 2.9h6.04a2.6 2.6 0 0 1 2.42 1.66l1.64 4.24a1.6 1.6 0 0 0 .34.53l1.36 1.42a2.6 2.6 0 0 1 .72 1.79v3.36a2.6 2.6 0 0 1-2.6 2.6H5.1a2.6 2.6 0 0 1-2.6-2.6v-3.36a2.6 2.6 0 0 1 .72-1.79Z"
      details={<path d="M8.25 9.25h7.5M7 14h.01M17 14h.01" {...ink} strokeWidth={2.2} />}
      extra={<path d="M5.75 18.5V21M18.25 18.5V21" {...ink} />}
    />
  );
}

// "What did you see?": a road barrier (Checkpoint).
export function BarrierIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={5.5}
      body="M4.9 4.5h14.2a2.9 2.9 0 0 1 2.9 2.9v4.2a2.9 2.9 0 0 1-2.9 2.9H4.9A2.9 2.9 0 0 1 2 11.6V7.4a2.9 2.9 0 0 1 2.9-2.9Z"
      details={<path d="M8.75 8 7 11M13 8l-1.75 3M17.25 8 15.5 11" {...ink} />}
      extra={<path d="M6 14.5V20.5M18 14.5V20.5" {...ink} />}
    />
  );
}

// "What did you see?": three dots (Other).
export function MoreIcon() {
  return (
    <MorphIcon
      weight={LINE}
      reach={7}
      body="M7.75 5.75h8.5a6.25 6.25 0 0 1 0 12.5h-8.5a6.25 6.25 0 0 1 0-12.5Z"
      details={<path d="M7.5 12h.01M12 12h.01M16.5 12h.01" {...ink} strokeWidth={2.5} />}
    />
  );
}
