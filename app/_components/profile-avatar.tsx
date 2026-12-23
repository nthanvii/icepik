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
    // The 5×5 grid sits inside the frame: an 8-unit box, a 1.5-unit margin.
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

  // The classic silhouette: a head and shoulders, cut off by the frame.
  return (
    <span className={kind} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        {/* PersonIcon (icons.tsx), filled. */}
        <path d="M12 4.75a4.25 4.25 0 1 1 0 8.5 4.25 4.25 0 0 1 0-8.5ZM12 15c5.2 0 8.75 3.4 8.75 8.25H3.25C3.25 18.4 6.8 15 12 15Z" />
      </svg>
    </span>
  );
}
