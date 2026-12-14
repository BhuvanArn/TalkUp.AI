export interface AnswerSegment {
  text: string;
  /** A filler word or verbal tic the analyzer reported. */
  flagged: boolean;
}

// Same length in, same length out: positions found in the normalized text are
// valid in the original.
const normalize = (value: string) => value.replace(/’/g, "'").toLowerCase();

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Cuts an answer around the words the analyzer flagged, whole words only. The
 * analyzer matches substrings ("bon" inside "bonjour"), so `found` returns the
 * flagged words that really stand alone in the answer: the others are neither
 * highlighted nor listed.
 */
export const splitAnswer = (
  text: string,
  words: string[],
): { segments: AnswerSegment[]; found: string[] } => {
  const wanted = [...new Set(words.map(normalize).filter(Boolean))].sort(
    // Longest first, so "du coup" wins over "coup".
    (a, b) => b.length - a.length,
  );
  if (wanted.length === 0) {
    return { segments: [{ text, flagged: false }], found: [] };
  }

  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${wanted.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`,
    'gu',
  );
  const segments: AnswerSegment[] = [];
  const found = new Set<string>();
  let end = 0;
  for (const match of normalize(text).matchAll(pattern)) {
    if (match.index > end) {
      segments.push({ text: text.slice(end, match.index), flagged: false });
    }
    end = match.index + match[0].length;
    segments.push({ text: text.slice(match.index, end), flagged: true });
    found.add(match[0]);
  }
  if (end < text.length) {
    segments.push({ text: text.slice(end), flagged: false });
  }
  return { segments, found: [...found] };
};
