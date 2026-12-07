import { normalizeText as normalize } from '@/utils/normalizeText';

interface HighlightProps {
  text: string;
  /** Searched text; matched without regard to case or accents. */
  query?: string;
}

/**
 * Marks every occurrence of `query` in `text`, so a search shows why each
 * result matched. Matching is accent- and case-insensitive ("ecole" marks
 * "École"), and the original text is what gets displayed.
 */
export const Highlight = ({ text, query }: HighlightProps) => {
  const needle = normalize(query?.trim() ?? '');
  if (!needle) return <>{text}</>;

  // Normalize character by character so each index of the normalized string
  // maps back to a position in the original text.
  const chars = Array.from(text);
  const starts: number[] = [];
  let haystack = '';
  let offset = 0;
  for (const char of chars) {
    const folded = normalize(char);
    for (let i = 0; i < folded.length; i++) starts.push(offset);
    haystack += folded;
    offset += char.length;
  }
  starts.push(text.length);

  const parts: { text: string; match: boolean }[] = [];
  let cursor = 0;
  let found = haystack.indexOf(needle);
  while (found !== -1) {
    const from = starts[found];
    const to = starts[found + needle.length];
    if (from > cursor)
      parts.push({ text: text.slice(cursor, from), match: false });
    parts.push({ text: text.slice(from, to), match: true });
    cursor = to;
    found = haystack.indexOf(needle, found + needle.length);
  }
  if (cursor < text.length)
    parts.push({ text: text.slice(cursor), match: false });

  return (
    <>
      {parts.map((part, index) =>
        part.match ? (
          <mark key={index} className="bg-warning-weak rounded-xs text-inherit">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
};

export default Highlight;
