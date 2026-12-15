import { cn } from '@/utils/cn';

import { foldTerm, splitMatches } from './split-matches';

interface HighlightProps {
  text: string;
  /** Searched text; matched without regard to case or accents. */
  query?: string;
  /** Further terms to mark, matched like `query`. */
  terms?: readonly string[];
  /** A term inside a longer word is not marked. */
  wholeWords?: boolean;
  markClassName?: string;
  /**
   * Positive terms, marked in the success tone. A term also in `query` or
   * `terms` keeps the default tone.
   */
  okTerms?: readonly string[];
  okClassName?: string;
}

/**
 * Marks every occurrence of `query` and `terms` in `text`, so the reader sees
 * what matched. Matching is accent- and case-insensitive ("ecole" marks
 * "École"), and the original text is what gets displayed. `okTerms` are marked
 * apart, as strengths.
 */
export const Highlight = ({
  text,
  query,
  terms = [],
  wholeWords,
  markClassName,
  okTerms = [],
  okClassName,
}: HighlightProps) => {
  const wanted = query === undefined ? terms : [query, ...terms];
  const all = [...wanted, ...okTerms];
  if (!all.some((term) => term.trim())) return <>{text}</>;
  const folded = (list: readonly string[]) =>
    new Set(list.map((term) => foldTerm(term.trim())));
  const flagged = folded(wanted);
  const ok = folded(okTerms);
  const isOk = (match: string) => {
    const term = foldTerm(match);
    return ok.has(term) && !flagged.has(term);
  };

  return (
    <>
      {splitMatches(text, all, { wholeWords }).parts.map((part, index) =>
        part.match ? (
          <mark
            key={index}
            className={
              isOk(part.text)
                ? cn('bg-success-weak rounded-xs text-inherit', okClassName)
                : cn('bg-warning-weak rounded-xs text-inherit', markClassName)
            }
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
