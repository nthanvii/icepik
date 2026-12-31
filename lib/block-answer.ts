// What the database says about the person's own block, in their profile
// (blocked_until in database/icepik_schema.sql). Always 56 characters, so that
// the length of the answer says nothing:
//   n  not blocked; the rest is made up
//   m  blocked, and this browser gets the marker
//   b  blocked, but the database has no key for a marker
//   d  the same, and the account waits to be deleted
//   l  the block until that date was lifted
export type Block = { state: "b" | "m" | "d" | "l"; until: string; marker: string };

const FORM = /^([bmdl])\.((\d{4}-\d{2}-\d{2})\.[\w-]{43})$/;

// null: not blocked, or not an answer.
export function readBlock(answer: unknown): Block | null {
  const [, state, marker, until] = (typeof answer === "string" && FORM.exec(answer)) || [];
  return state ? { state: state as Block["state"], until, marker } : null;
}

// Stands for "no date" wherever the server says until when a marker counts: as
// long as a date, and always over.
export const NO_DATE = "0000-00-00";
