// For moves a page makes by itself: with reduced motion it jumps.
export const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
