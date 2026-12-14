import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import {
  useApplicationSimulations,
  useApplications,
} from '@/services/applications/hooks';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { ScoreCard } from './score-card';
import { SimulationDetail } from './simulation-detail';
import { SimulationList } from './simulation-list';

const COLUMNS =
  'grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18.75rem]';

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="bg-surface min-h-full w-full min-w-0 px-4 py-8 sm:px-8">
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
    data: simulations,
    isLoading,
    isError,
    refetch,
  } = useApplicationSimulations(applicationId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  if (isLoading) return <Skeleton />;

  if (isError || !simulations) {
    return (
      <CenteredState>
        <h1 className="text-h4 text-text">
          {t('simulationAnalytics.defaultTitle')}
        </h1>
        <p role="alert" className="text-body-l text-error">
          {t('simulationAnalytics.error')}
        </p>
        <Button color="accent" onClick={() => void refetch()}>
          {t('common:actions.retry')}
        </Button>
      </CenteredState>
    );
  }

  if (simulations.length === 0) {
    return (
      <CenteredState>
        <div className="bg-surface-raised rounded-full p-5">
          <Icon icon="simulations" className="text-text-weaker h-10 w-10" />
        </div>
        <h1 className="text-h4 text-text">
          {t('simulationAnalytics.empty.title')}
        </h1>
        <p className="text-body-m text-text-weak">
          {t('simulationAnalytics.empty.body')}
        </p>
        <Button asChild color="accent" className="mt-2">
          <Link
            to="/applications/$applicationId/simulations"
            params={{ applicationId }}
          >
            {t('simulationAnalytics.empty.action')}
          </Link>
        </Button>
      </CenteredState>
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
          simulation={selected}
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
              companyName={application?.companyName ?? null}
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
