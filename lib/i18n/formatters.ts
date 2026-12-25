// Number, plural and list formatters, each made once and kept: making one
// costs many times more than using it, and a list of sightings uses several in
// every row. Times of day aren't kept (format.ts): a kept formatter would go
// on using the time zone from when it was made.
const numbers = new Map<string, Intl.NumberFormat>();
const plurals = new Map<string, Intl.PluralRules>();
const lists = new Map<string, Intl.ListFormat>();

function keep<T>(kept: Map<string, T>, key: string, make: () => T): T {
  let formatter = kept.get(key);
  if (!formatter) kept.set(key, (formatter = make()));
  return formatter;
}

export function numberFormat(locale: string, options?: Intl.NumberFormatOptions) {
  return keep(numbers, `${locale} ${JSON.stringify(options)}`, () => new Intl.NumberFormat(locale, options));
}

export function pluralRules(locale: string) {
  return keep(plurals, locale, () => new Intl.PluralRules(locale));
}

export function listFormat(locale: string, type: Intl.ListFormatType) {
  return keep(lists, `${locale} ${type}`, () => new Intl.ListFormat(locale, { style: "long", type }));
}
