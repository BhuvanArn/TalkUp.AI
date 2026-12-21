import { normalizeText } from '@/utils/normalizeText';

export interface TextPart {
  text: string;
  match: boolean;
}

/** Case, accents and typographic apostrophes do not count. */
export const foldTerm = (text: string) =>
  normalizeText(text).replace(/’/g, "'");

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Cuts `text` around every occurrence of the `terms`, without regard to case or
 * accents; the parts keep the original text. With `wholeWords`, a term inside
 * a longer word does not match. `found` lists the terms that matched.
 */
export const splitMatches = (
  text: string,
  terms: readonly string[],
  { wholeWords = false }: { wholeWords?: boolean } = {},
): { parts: TextPart[]; found: string[] } => {
  // Longest first, so "du coup" wins over "coup".
  const needles = [
    ...new Set(terms.map((term) => foldTerm(term.trim())).filter(Boolean)),
  ].sort((a, b) => b.length - a.length);
  if (needles.length === 0) {
    return { parts: [{ text, match: false }], found: [] };
  }

  // Fold character by character so each index of the folded string maps back to
  // a position in the original text: folding can change the length.
  const starts: number[] = [];
  let haystack = '';
  let offset = 0;
  for (const char of text) {
    const folded = foldTerm(char);
    for (let i = 0; i < folded.length; i++) starts.push(offset);
    haystack += folded;
    offset += char.length;
  }
  starts.push(text.length);

  const alternatives = needles.map(escapeRegExp).join('|');
  const pattern = new RegExp(
    wholeWords
      ? `(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`
      : alternatives,
    'gu',
  );

  const parts: TextPart[] = [];
  const matched = new Set<string>();
  let cursor = 0;
  for (const match of haystack.matchAll(pattern)) {
    const from = starts[match.index];
    const to = starts[match.index + match[0].length];
    matched.add(match[0]);
    if (from > cursor) {
      parts.push({ text: text.slice(cursor, from), match: false });
    }
    parts.push({ text: text.slice(from, to), match: true });
    cursor = to;
  }
  if (cursor < text.length) {
    parts.push({ text: text.slice(cursor), match: false });
  }

  return {
    parts,
    found: terms.filter((term) => matched.has(foldTerm(term.trim()))),
  };
};
