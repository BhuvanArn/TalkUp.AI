/** The languages the web app speaks (web/src/i18n/config.ts). */
export const SUPPORTED_LANGUAGES = ["fr", "en"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

/** The web's fallback language too: a request that names none gets English. */
export const DEFAULT_LANGUAGE: Language = "en";

const isSupported = (tag: string): tag is Language =>
  (SUPPORTED_LANGUAGES as readonly string[]).includes(tag);

/**
 * The language to write to the user in, from an `Accept-Language` header.
 * The web sends its interface language alone (`fr`); a browser sends a
 * weighted list (`fr-FR,fr;q=0.9,en;q=0.8`). Takes the highest-weighted entry
 * whose primary subtag is supported, else {@link DEFAULT_LANGUAGE}.
 */
export function parseAcceptLanguage(header: string | undefined): Language {
  if (!header) return DEFAULT_LANGUAGE;
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [range, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const weight = q ? Number(q.slice(2)) : 1;
      return {
        tag: range.trim().split("-")[0].toLowerCase(),
        weight: Number.isFinite(weight) ? weight : 0,
        index,
      };
    })
    .filter((entry) => entry.weight > 0 && isSupported(entry.tag))
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  return (ranked[0]?.tag as Language | undefined) ?? DEFAULT_LANGUAGE;
}
