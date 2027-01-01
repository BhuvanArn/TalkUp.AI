import { splitMatches } from '@/components/atoms/highlight/split-matches';
import { Tabs } from '@/components/molecules/tabs';
import { getRecruiterPersona } from '@/config/recruiter-personas';
import { GOOD_SCORE } from '@/config/score';
import { useLocale } from '@/hooks/i18n/useLocale';
import type {
  RoadmapTopic,
  SimulationSummary,
} from '@/services/applications/types';
import type { ParseKeys } from 'i18next';
import { useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';

import { AnswerCard, type NumberedAnswer, foundStrengths } from './answer-card';
import { shortDate } from './format';
import { InterruptedBadge } from './interrupted-badge';
import { PathCard } from './path-card';
import { Transcript } from './transcript';

/** How many of the best answers « What worked » shows. */
const BEST_ANSWERS = 3;

const needsWork = (answer: NumberedAnswer) =>
  answer.overallScore < GOOD_SCORE ||
  splitMatches(answer.transcription, [...answer.fillers, ...answer.tics], {
    wholeWords: true,
  }).found.length > 0;

const TABS = [
  { key: 'worked', labelKey: 'simulationAnalytics.tabs.worked' },
  { key: 'toWork', labelKey: 'simulationAnalytics.tabs.toWork' },
  { key: 'transcript', labelKey: 'simulationAnalytics.tabs.transcript' },
] as const satisfies readonly { key: string; labelKey: ParseKeys<'app'> }[];

type TabKey = (typeof TABS)[number]['key'];

/** Title, facts and content of the simulation being shown. */
export function SimulationDetail({
  applicationId,
  simulation,
  topics,
  headingRef,
}: {
  applicationId: string;
  simulation: SimulationSummary;
  /** The steps of the application's preparation path. */
  topics: RoadmapTopic[];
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
            name: getRecruiterPersona(personaId).name,
          })}
        </h1>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <InterruptedBadge status={simulation.status} />
          <p className="text-body-m text-text-weak">{facts.join(' · ')}</p>
        </div>
      </header>

      <PathCard
        applicationId={applicationId}
        simulation={simulation}
        topics={topics}
      />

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

function AnalysisTabs({ simulation }: { simulation: SimulationSummary }) {
  const { t } = useTranslation('app');
  const [active, setActive] = useState<TabKey>('worked');

  const answers: NumberedAnswer[] = (simulation.analysis?.answers ?? []).map(
    (answer, index) => ({ ...answer, number: index + 1 }),
  );
  // Every answer with a strength is shown, whatever its score (owner decision
  // on #268: a strength is worth saying). Good answers without one fill in,
  // capped as before.
  const withStrengths = answers.filter(
    (answer) => foundStrengths(answer).length > 0,
  );
  const goodOnly = answers
    .filter(
      (answer) =>
        answer.overallScore >= GOOD_SCORE &&
        foundStrengths(answer).length === 0,
    )
    .sort((a, b) => b.overallScore - a.overallScore)
    .slice(0, BEST_ANSWERS);
  const best = [...withStrengths, ...goodOnly].sort(
    (a, b) => b.overallScore - a.overallScore,
  );
  const underlined = withStrengths.length > 0;
  const hasGood = goodOnly.length > 0;
  const toWork = answers.filter(needsWork);
  const summary = simulation.analysis?.summaryAdvice ?? [];

  const emptyMessage = (text: string) => (
    <p className="border-border text-body-m text-text-weak rounded-card border border-dashed p-5">
      {text}
    </p>
  );

  const panels: Record<TabKey, () => ReactNode> = {
    worked: () =>
      best.length === 0 ? (
        emptyMessage(
          t('simulationAnalytics.workedEmpty', { score: GOOD_SCORE }),
        )
      ) : (
        <>
          {hasGood && (
            <p className="text-body-m text-text-weaker">
              {underlined
                ? t('simulationAnalytics.workedIntroMixed', {
                    score: GOOD_SCORE,
                  })
                : t('simulationAnalytics.workedIntro', { score: GOOD_SCORE })}
            </p>
          )}
          {underlined && (
            <p className="text-body-m text-text-weaker">
              {t('simulationAnalytics.workedIntroStrengths')}
            </p>
          )}
          {best.map((answer) => (
            <AnswerCard key={answer.number} answer={answer} variant="worked" />
          ))}
          <p className="border-border text-body-m text-text-weaker rounded-card border border-dashed px-5 py-3">
            {t('simulationAnalytics.remarksSoon')}
          </p>
        </>
      ),
    toWork: () => (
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
        {toWork.length === 0
          ? emptyMessage(
              t('simulationAnalytics.toWorkEmpty', { score: GOOD_SCORE }),
            )
          : toWork.map((answer) => (
              <AnswerCard
                key={answer.number}
                answer={answer}
                variant="toWork"
              />
            ))}
      </>
    ),
    transcript: () => (
      <Transcript
        interviewId={simulation.interviewId}
        personaId={simulation.personaId}
      />
    ),
  };

  return (
    <>
      <Tabs
        idPrefix="analytics"
        label={t('simulationAnalytics.tabs.label')}
        tabs={TABS.map((tab) => ({ key: tab.key, label: t(tab.labelKey) }))}
        activeKey={active}
        onChange={setActive}
        tabClassName="focus-ring max-sm:px-2"
      />

      {TABS.map(({ key }) => (
        <div
          key={key}
          role="tabpanel"
          id={`analytics-panel-${key}`}
          aria-labelledby={`analytics-tab-${key}`}
          hidden={active !== key}
          className={active === key ? 'flex flex-col gap-4' : undefined}
        >
          {active === key && panels[key]()}
        </div>
      ))}
    </>
  );
}
