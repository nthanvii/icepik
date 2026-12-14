import { PATTERN_SIZE, type Avatar } from "@/lib/avatar";

// The profile picture: the silhouette, the account's pattern or its emoji.
// Always beside a text label ("Settings", the username), so it's hidden from
// screen readers.
export function ProfileAvatar({ avatar, className = "" }: { avatar: Avatar; className?: string }) {
  const kind = `avatar avatar-${avatar.kind} ${className}`.trim();

  if (avatar.kind === "emoji") {
    return (
      <span className={kind} aria-hidden="true">
        <span className="avatar-emoji-glyph">{avatar.emoji}</span>
      </span>
    );
  }

  if (avatar.kind === "pattern") {
    // The 5×5 grid sits inside the circle: an 8-unit box, a 1.5-unit margin.
    return (
      <span className={`${kind} avatar-tone-${avatar.tone}`} aria-hidden="true">
        <svg viewBox="0 0 8 8">
          {avatar.cells.map((on, index) =>
            on ? (
              <rect
                key={index}
                x={1.5 + (index % PATTERN_SIZE)}
                y={1.5 + Math.floor(index / PATTERN_SIZE)}
                // A hair over 1, so neighbouring cells don't show a seam.
                width="1.02"
                height="1.02"
              />
            ) : null,
          )}
        </svg>
      </span>
    );
  }

  // The classic silhouette: a head and shoulders, cut off by the circle.
  return (
    <span className={kind} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <circle cx="12" cy="9.25" r="4.25" />
        <path d="M3.5 22.5c0-5 3.8-8.25 8.5-8.25s8.5 3.25 8.5 8.25Z" />
      </svg>
    </span>
  );
}
