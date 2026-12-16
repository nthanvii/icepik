// Choosing a language. No imports, so scripts can test it with plain node.
//
// stored: localStorage "icepik.language" (null: follow the phone).
// preferred: navigator.languages on the phone, or the parsed Accept-Language
// header on the server.

export function parseAcceptLanguage(header: string | null): string[] {
  return (header ?? "")
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { tag: tag.trim(), q: q ? Number(q.slice(2)) : 1 };
    })
    .filter((x) => x.tag && x.tag !== "*" && x.q > 0)
    .sort((a, b) => b.q - a.q)
    .map((x) => x.tag);
}

// The stored code when it is enabled; else the first preferred tag that
// matches an enabled code, whole or by its first part (es-MX: es);
// else English.
export function pickLang<T extends string>(
  stored: string | null | undefined,
  preferred: readonly string[],
  enabled: readonly T[],
  fallback: T = "en" as T,
): T {
  if (stored && (enabled as readonly string[]).includes(stored)) return stored as T;
  for (const tag of preferred) {
    const whole = enabled.find((code) => code.toLowerCase() === tag.toLowerCase());
    if (whole) return whole;
    const first = tag.split("-")[0].toLowerCase();
    const match = enabled.find((code) => code.toLowerCase() === first);
    if (match) return match;
  }
  return fallback;
}
