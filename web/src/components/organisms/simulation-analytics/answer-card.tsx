import { Highlight } from '@/components/atoms/highlight';
import {
  foldTerm,
  splitMatches,
} from '@/components/atoms/highlight/split-matches';
import type { SimulationAnswer } from '@/services/applications/types';
import { useTranslation } from 'react-i18next';

export interface NumberedAnswer extends SimulationAnswer {
  /** Position of the answer in the simulation, from 1. */
  number: number;
}

/**
 * The positive words standing alone in an answer. The analyzer's fillers win:
 * a word cannot be both.
 */
export const foundStrengths = (answer: SimulationAnswer): string[] => {
  const flagged = new Set(
    [...answer.fillers, ...answer.tics].map((word) => foldTerm(word.trim())),
  );
  // Once each, by the same folding as the matching: “s’il” and “s'il” are one.
  const seen = new Set<string>();
  const strengths = (answer.strengths ?? []).filter((word) => {
    const key = foldTerm(word.trim());
    if (flagged.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return splitMatches(answer.transcription, strengths, { wholeWords: true })
    .found;
};

/**
 * One answer in the candidate's own words, fillers and tics highlighted, and
 * strengths too in what worked. The underline marks them without relying on
 * colour alone: each kind is also listed below.
 */
export function AnswerCard({
  answer,
  variant,
}: {
  answer: NumberedAnswer;
  /** `worked` shows the scores, `toWork` the flagged words and advice. */
  variant: 'worked' | 'toWork';
}) {
  const { t } = useTranslation('app');
  // The analyzer matches substrings ("bon" inside "bonjour"): only the words
  // that stand alone in the answer are highlighted and listed.
  const flagged = [...answer.fillers, ...answer.tics];
  const { found } = splitMatches(answer.transcription, flagged, {
    wholeWords: true,
  });
  const quoted = (words: string[]) =>
    words
      .filter((word) => found.includes(word))
      .map((word) => t('simulationAnalytics.quoted', { word }))
      .join(', ');
  // A tic that is also a filler word is listed once, as a tic.
  const strengths = variant === 'worked' ? foundStrengths(answer) : [];
  const tics = quoted(answer.tics);
  const fillers = quoted(
    answer.fillers.filter((word) => !answer.tics.includes(word)),
  );

  return (
    <article className="border-border bg-background rounded-card border px-5 py-4">
      <div className="text-body-s text-text-weaker mb-2 flex flex-wrap justify-between gap-x-4">
        <h2>{t('simulationAnalytics.answer', { number: answer.number })}</h2>
        <span className="tabular-nums">
          {t('simulationAnalytics.answerScore', {
            score: answer.overallScore,
          })}
        </span>
      </div>
      <blockquote className="text-body-l text-text [overflow-wrap:anywhere]">
        <Highlight
          text={answer.transcription}
          terms={flagged}
          wholeWords
          markClassName="text-text px-0.5 shadow-[inset_0_-2px_0_var(--color-warning)]"
          okTerms={strengths}
          okClassName="text-text px-0.5 shadow-[inset_0_-2px_0_var(--color-success)]"
        />
      </blockquote>
      {strengths.length > 0 && (
        <p className="text-body-m text-text-weak mt-3">
          {t('simulationAnalytics.strengths', {
            words: strengths
              .map((word) => t('simulationAnalytics.quoted', { word }))
              .join(', '),
          })}
        </p>
      )}
      {variant === 'worked' ? (
        <dl className="text-body-m text-text-weak mt-3 flex flex-wrap gap-x-4 gap-y-1">
          {(
            [
              ['simulationAnalytics.score.clarity', answer.clarityScore],
              ['simulationAnalytics.score.politeness', answer.politenessScore],
              ['simulationAnalytics.score.vocabulary', answer.vocabularyScore],
            ] as const
          ).map(([key, value]) => (
            <div key={key} className="flex gap-1">
              <dt>{t(key)}</dt>
              <dd className="text-text font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="text-body-m text-text-weak mt-3 flex flex-col gap-1">
          {fillers && (
            <p>{t('simulationAnalytics.fillers', { words: fillers })}</p>
          )}
          {tics && <p>{t('simulationAnalytics.tics', { words: tics })}</p>}
          {answer.advice.map((advice) => (
            // The analyzer writes its advice in French.
            <p key={advice} lang="fr">
              {advice}
            </p>
          ))}
        </div>
      )}
    </article>
  );
}
