import { cn } from '@/utils/cn';

import { splitMatches } from './split-matches';

interface HighlightProps {
  text: string;
  /** Searched text; matched without regard to case or accents. */
  query?: string;
  /** Further terms to mark, matched like `query`. */
  terms?: readonly string[];
  /** A term inside a longer word is not marked. */
  wholeWords?: boolean;
  markClassName?: string;
}

/**
 * Marks every occurrence of `query` and `terms` in `text`, so the reader sees
 * what matched. Matching is accent- and case-insensitive ("ecole" marks
 * "École"), and the original text is what gets displayed.
 */
export const Highlight = ({
  text,
  query,
  terms = [],
  wholeWords,
  markClassName,
}: HighlightProps) => {
  const wanted = query === undefined ? terms : [query, ...terms];
  if (!wanted.some((term) => term.trim())) return <>{text}</>;

  return (
    <>
      {splitMatches(text, wanted, { wholeWords }).parts.map((part, index) =>
        part.match ? (
          <mark
            key={index}
            className={cn(
              'bg-warning-weak rounded-xs text-inherit',
              markClassName,
            )}
          >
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
