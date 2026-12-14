import { useLocale } from '@/hooks/i18n/useLocale';
import type { ApplicationSimulation } from '@/services/applications/types';
import { cn } from '@/utils/cn';
import type { ParseKeys } from 'i18next';
import { useRef, useState } from 'react';
import type { KeyboardEvent, Ref } from 'react';
import { useTranslation } from 'react-i18next';

import { AnswerCard, type NumberedAnswer } from './answer-card';
import { recruiterName, shortDate } from './format';
import { splitAnswer } from './split-answer';
import { Transcript } from './transcript';

/** Same "good" mark as the live analysis panel. */
export const GOOD_SCORE = 70;
/** How many of the best answers « What worked » shows. */
const BEST_ANSWERS = 3;

const needsWork = (answer: NumberedAnswer) =>
  answer.overallScore < GOOD_SCORE ||
  splitAnswer(answer.transcription, [...answer.fillers, ...answer.tics]).found
    .length > 0;

const TABS = [
  { key: 'worked', labelKey: 'simulationAnalytics.tabs.worked' },
  { key: 'toWork', labelKey: 'simulationAnalytics.tabs.toWork' },
  { key: 'transcript', labelKey: 'simulationAnalytics.tabs.transcript' },
] as const satisfies readonly { key: string; labelKey: ParseKeys<'app'> }[];

type TabKey = (typeof TABS)[number]['key'];

/** Title, facts and content of the simulation being shown. */
export function SimulationDetail({
  simulation,
  headingRef,
}: {
  simulation: ApplicationSimulation;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const { analysis, durationSeconds, interviewId, personaId } = simulation;

  const facts = [
    durationSeconds === null
      ? null
      : durationSeconds < 60
        ? t('simulationAnalytics.durationShort')
        : t('simulationAnalytics.duration', {
            minutes: Math.round(durationSeconds / 60),
          }),
    simulation.status === 'completed'
      ? null
      : t('simulationAnalytics.interrupted'),
    analysis
      ? t('simulationAnalytics.answerCount', {
          count: analysis.answers.length,
        })
      : null,
  ].filter(Boolean);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header>
        <h1
          ref={headingRef}
          className="text-h4 text-text scroll-mt-4 [overflow-wrap:anywhere]"
        >
          {t('simulationAnalytics.title', {
            date: shortDate(simulation.createdAt, intlLocale),
            name: recruiterName(personaId),
          })}
        </h1>
        <p className="text-body-m text-text-weak mt-1">{facts.join(' · ')}</p>
      </header>

      {analysis ? (
        <AnalysisTabs simulation={simulation} />
      ) : (
        <>
          <div className="border-border bg-background rounded-card border px-5 py-4">
            <h2 className="text-h6 text-text">
              {t('simulationAnalytics.noAnalysis.title')}
            </h2>
            <p className="text-body-m text-text-weak mt-1">
              {t('simulationAnalytics.noAnalysis.body')}
            </p>
          </div>
          <h2 className="text-h6 text-text">
            {t('simulationAnalytics.transcript.title')}
          </h2>
          <Transcript interviewId={interviewId} personaId={personaId} />
        </>
      )}
    </div>
  );
}

/** ARIA tabs: arrows, Home and End move; only the active tab is tabbable. */
function AnalysisTabs({ simulation }: { simulation: ApplicationSimulation }) {
  const { t } = useTranslation('app');
  const [active, setActive] = useState<TabKey>('worked');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const answers: NumberedAnswer[] = (simulation.analysis?.answers ?? []).map(
    (answer, index) => ({ ...answer, number: index + 1 }),
  );
  const best = [...answers]
    .sort((a, b) => b.overallScore - a.overallScore)
    .slice(0, BEST_ANSWERS);
  const toWork = answers.filter(needsWork);
  const summary = simulation.analysis?.summaryAdvice ?? [];

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const target = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = (target + TABS.length) % TABS.length;
    setActive(TABS[next].key);
    tabRefs.current[next]?.focus();
  };

  return (
    <>
      <div
        role="tablist"
        aria-label={t('simulationAnalytics.tabs.label')}
        className="border-border flex gap-1 border-b"
      >
        {TABS.map((tab, index) => (
          <button
            key={tab.key}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`analytics-tab-${tab.key}`}
            aria-selected={active === tab.key}
            aria-controls="analytics-panel"
            tabIndex={active === tab.key ? 0 : -1}
            onClick={() => setActive(tab.key)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              'focus-ring text-button-m min-h-11 cursor-pointer border-b-2 px-2 py-2 transition-colors sm:px-4',
              active === tab.key
                ? 'border-accent text-text'
                : 'text-text-weaker hover:text-text border-transparent',
            )}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id="analytics-panel"
        aria-labelledby={`analytics-tab-${active}`}
        className="flex flex-col gap-4"
      >
        {active === 'worked' && (
          <>
            <p className="text-body-m text-text-weaker">
              {t('simulationAnalytics.workedIntro')}
            </p>
            {best.map((answer) => (
              <AnswerCard
                key={answer.number}
                answer={answer}
                variant="worked"
              />
            ))}
          </>
        )}
        {active === 'toWork' && (
          <>
            {summary.length > 0 && (
              <div className="border-border bg-background rounded-card border px-5 py-4">
                <h2 className="text-h6 text-text mb-1">
                  {t('simulationAnalytics.overallAdvice')}
                </h2>
                <ul className="text-body-m text-text-weak" lang="fr">
                  {summary.map((advice) => (
                    <li key={advice}>{advice}</li>
                  ))}
                </ul>
              </div>
            )}
            {toWork.length === 0 ? (
              <p className="border-border text-body-m text-text-weak rounded-card border border-dashed p-5">
                {t('simulationAnalytics.toWorkEmpty', { score: GOOD_SCORE })}
              </p>
            ) : (
              toWork.map((answer) => (
                <AnswerCard
                  key={answer.number}
                  answer={answer}
                  variant="toWork"
                />
              ))
            )}
          </>
        )}
        {active === 'transcript' && (
          <Transcript
            interviewId={simulation.interviewId}
            personaId={simulation.personaId}
          />
        )}
      </div>
    </>
  );
}
