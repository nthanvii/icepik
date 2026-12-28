import { useId, type ReactNode } from "react";

// The two ways every icon moves (morph.css says when):
//
//   MorphIcon  an icon with an inside. Outline at rest, filled when on. The
//              colour grows inward from the edge: a stroke along the body,
//              clipped to the body, gets wider until it covers it. The same
//              growing stroke masks the inner details, so they are coloured
//              lines where the colour hasn't come yet and gaps where it has.
//              It ends on a solid fill, since a very wide stroke can leave a
//              small hole. The edge itself never moves.
//   LineIcon   an icon with no inside (a cross, an arrow): its lines run off
//              one end and are drawn again from the other.
//
// Both only carry the drawing. Every mask and clip path has its own id, as the
// same icon can be on a page more than once.

type Common = {
  className?: string;
  viewBox?: string;
  /** The family's line width, in the icon's own units. */
  weight: number;
};

export function MorphIcon({
  body,
  reach = 10,
  details,
  extra,
  className = "",
  viewBox = "0 0 24 24",
  weight,
}: Common & {
  /** The body's outer edge: one closed path, or several. */
  body: string;
  /** How far the colour has to come from the edge: half the body's width at its
      widest. A circle's radius and no more: a stroke that goes past the middle
      of a circle leaves a small hole there. */
  reach?: number;
  /** Shapes inside the body, drawn with currentColor: lines at rest, gaps when
      filled. Keep them clear of the edge. */
  details?: ReactNode;
  /** Lines outside the body, such as a flag's pole. They stay lines. */
  extra?: ReactNode;
}) {
  const id = useId();
  const all = { x: -4, y: -4, width: "150%", height: "150%" };
  const size = { "--rest": `${weight * 2}px`, "--reach": `${reach * 2}px` } as React.CSSProperties;
  const grown = <path className="morph-grow" d={body} fill="none" stroke="currentColor" strokeLinejoin="round" />;
  return (
    <svg className={`icon morph ${className}`.trim()} viewBox={viewBox} style={size} aria-hidden="true">
      <defs>
        <clipPath id={`${id}b`}>
          <path d={body} />
        </clipPath>
        {details && (
          <>
            {/* The gaps: everything but the details. */}
            <mask id={`${id}g`} maskUnits="userSpaceOnUse" {...all}>
              <rect {...all} fill="#fff" />
              <g className="morph-black">{details}</g>
            </mask>
            {/* Where the colour hasn't come yet. */}
            <mask id={`${id}n`} maskUnits="userSpaceOnUse" {...all}>
              <rect {...all} fill="#fff" />
              <g className="morph-black" clipPath={`url(#${id}b)`}>
                {grown}
              </g>
            </mask>
          </>
        )}
      </defs>
      {extra}
      <g mask={details ? `url(#${id}g)` : undefined}>
        <g clipPath={`url(#${id}b)`}>{grown}</g>
        <path className="morph-solid" d={body} fill="currentColor" />
      </g>
      {/* The edge, whole at every moment. */}
      <g clipPath={`url(#${id}b)`}>
        <path d={body} fill="none" stroke="currentColor" strokeWidth={weight * 2} strokeLinejoin="round" />
      </g>
      {details && (
        <g className="morph-lines" clipPath={`url(#${id}b)`}>
          <g mask={`url(#${id}n)`}>{details}</g>
        </g>
      )}
    </svg>
  );
}

export function LineIcon({
  lines,
  className = "",
  viewBox = "0 0 24 24",
  weight,
  cap = "round",
}: Common & {
  /** Each line runs from its end to its start when it is drawn again: write an
      arrow from its tip to its tail. */
  lines: string[];
  cap?: "round" | "butt" | "square";
}) {
  const pen = { fill: "none", stroke: "currentColor", strokeLinecap: cap, strokeLinejoin: "round" } as const;
  return (
    <svg className={`icon line ${className}`.trim()} viewBox={viewBox} aria-hidden="true">
      {lines.map((d) => (
        <path key={d} className="line-draw" d={d} pathLength={1} {...pen} strokeWidth={weight} />
      ))}
      {/* Reduced motion: a stronger copy fades in instead. */}
      <g className="line-strong">
        {lines.map((d) => (
          <path key={d} d={d} {...pen} strokeWidth={weight * 1.45} />
        ))}
      </g>
    </svg>
  );
}
