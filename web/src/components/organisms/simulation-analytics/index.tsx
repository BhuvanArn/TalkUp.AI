import { Button } from '@/components/atoms/button';
import { EmptyState } from '@/components/molecules/empty-state';
import {
  useApplicationSimulations,
  useApplications,
  useRoadmap,
} from '@/services/applications/hooks';
import { tookPlace } from '@/services/applications/roadmap-path';
import { applicationName } from '@/utils/applicationName';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { ScoreCard } from './score-card';
import { SimulationDetail } from './simulation-detail';
import { SimulationList } from './simulation-list';

const COLUMNS =
  'grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18.75rem]';

function Frame({
  children,
  centered = false,
}: {
  children: ReactNode;
  centered?: boolean;
}) {
  return (
    <div
      className={`bg-surface min-h-full w-full min-w-0 px-4 py-8 sm:px-8 ${centered ? 'flex flex-col justify-center' : ''}`}
    >
      {children}
    </div>
  );
}

function CenteredState({ children }: { children: ReactNode }) {
  return (
    <Frame>
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
        {children}
      </div>
    </Frame>
  );
}

/** Placeholder with the shape of the loaded page. */
function Skeleton() {
  const { t } = useTranslation('app');
  const block = 'bg-surface-raised rounded-card motion-safe:animate-pulse';
  return (
    <Frame>
      <h1 className="sr-only">{t('navigation.analytics')}</h1>
      <p role="status" className="sr-only">
        {t('simulationAnalytics.loading')}
      </p>
      <div aria-hidden="true" className={COLUMNS}>
        <div className="flex flex-col gap-4">
          <div className={`${block} h-8 w-3/4`} />
          <div className={`${block} h-5 w-1/3`} />
          <div className={`${block} h-11 w-full`} />
          <div className={`${block} h-36 w-full`} />
          <div className={`${block} h-36 w-full`} />
        </div>
        <div className="hidden flex-col gap-4 lg:flex">
          <div className={`${block} h-64 w-full`} />
          <div className={`${block} h-48 w-full`} />
        </div>
      </div>
    </Frame>
  );
}

/**
 * An application's simulations: the chosen one (the latest by default) with
 * the candidate's answers annotated, its speaking score and the others.
 */
export function SimulationAnalytics({
  applicationId,
}: {
  applicationId: string;
}) {
  const { t } = useTranslation(['app', 'common']);
  const { data: applications } = useApplications();
  const {
    data: listed,
    isLoading,
    refetch,
  } = useApplicationSimulations(applicationId);
  const simulations = listed?.filter(tookPlace);
  // Here and not in the detail, which is another one for each simulation: a
  // missing roadmap is generated when it is read.
  const { data: roadmap } = useRoadmap(applicationId, {
    enabled: Boolean(simulations?.length),
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // One cut short without an analysis leaves the list once it is read: the
  // page must not say then that there was none.
  const reading =
    simulations?.length === 0 &&
    listed?.some((item) => item.pathReviewPending) === true;
  const [hasRead, setHasRead] = useState(false);
  if (reading && !hasRead) setHasRead(true);

  if (isLoading) return <Skeleton />;

  // Simulations already on screen stay when a later read fails.
  if (!simulations) {
    return (
      <CenteredState>
        <h1 className="text-h4 text-text">{t('navigation.analytics')}</h1>
        <p role="alert" className="text-body-l text-error">
          {t('simulationAnalytics.error')}
        </p>
        <Button color="accent" onClick={() => void refetch()}>
          {t('common:actions.retry')}
        </Button>
      </CenteredState>
    );
  }

  if (simulations.length === 0 && (reading || hasRead)) {
    return (
      <CenteredState>
        <h1 className="text-h4 text-text">{t('navigation.analytics')}</h1>
        <p role="status" className="text-body-l text-text-weak">
          {t(
            reading
              ? 'simulationAnalytics.empty.pending'
              : 'simulationAnalytics.empty.read',
          )}
        </p>
        <Button asChild color="accent">
          <Link
            to="/applications/$applicationId/roadmap"
            params={{ applicationId }}
          >
            {t('simulationAnalytics.path.open')}
          </Link>
        </Button>
      </CenteredState>
    );
  }

  if (simulations.length === 0) {
    return (
      <Frame centered>
        <EmptyState
          illustration="micro"
          headingLevel={1}
          title={t('simulationAnalytics.empty.title')}
          description={t('simulationAnalytics.empty.body')}
          action={
            <Button asChild color="accent">
              <Link
                to="/applications/$applicationId/simulations"
                params={{ applicationId }}
              >
                {t('simulationAnalytics.empty.action')}
              </Link>
            </Button>
          }
        />
      </Frame>
    );
  }

  const selected =
    simulations.find((item) => item.interviewId === selectedId) ??
    simulations[0];
  // The list is newest first: the last scored one is the first that was run.
  const firstScored = simulations.filter((item) => item.analysis).at(-1);
  const application = applications?.find(
    (item) => item.applicationId === applicationId,
  );

  const select = (interviewId: string) => {
    setSelectedId(interviewId);
    // Below the two-column width the list sits under the content it changes.
    headingRef.current?.scrollIntoView?.({ block: 'nearest' });
  };

  return (
    <Frame>
      <div className={COLUMNS}>
        <SimulationDetail
          key={selected.interviewId}
          applicationId={applicationId}
          simulation={selected}
          topics={roadmap?.topics ?? []}
          headingRef={headingRef}
        />
        <div className="flex min-w-0 flex-col gap-4">
          {selected.analysis && (
            <ScoreCard
              key={selected.interviewId}
              analysis={selected.analysis}
              firstScore={
                firstScored === selected
                  ? null
                  : (firstScored?.analysis?.overallScore ?? null)
              }
              applicationName={
                application ? applicationName(application) : null
              }
            />
          )}
          <SimulationList
            simulations={simulations}
            selectedId={selected.interviewId}
            onSelect={select}
          />
        </div>
      </div>
    </Frame>
  );
}
