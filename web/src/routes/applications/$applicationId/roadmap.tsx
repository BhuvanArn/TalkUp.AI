import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { ApplicationTitle } from '@/components/molecules/application-title';
import { EmptyState } from '@/components/molecules/empty-state';
import { InterviewDatePill } from '@/components/molecules/interview-date-pill';
import { RoadmapScoreCard } from '@/components/molecules/roadmap-score-card';
import {
  RoadmapPath,
  RoadmapPathLoading,
} from '@/components/organisms/roadmap-path';
import { RoadmapSourcesModal } from '@/components/organisms/roadmap-sources-modal';
import { RoadmapTalkingPoints } from '@/components/organisms/roadmap-talking-points';
import { PATH_WRITING_SECONDS } from '@/config/analysis-wait';
import { pathWritingSince } from '@/hooks/ui/useWaitStage';
import {
  useApplicationSimulations,
  useApplications,
  useRegenerateRoadmap,
  useRoadmap,
  useUpdateRoadmapTopic,
  useUpdateTalkingPoint,
} from '@/services/applications/hooks';
import { countSimulations } from '@/services/applications/roadmap-path';
import type {
  RoadmapTalkingPoint,
  RoadmapTopic,
} from '@/services/applications/types';
import useTaliStore from '@/stores/useTaliStore';
import { createAuthGuard } from '@/utils/auth.guards';
import { httpErrorKind } from '@/utils/error';
import { frenchSpacing } from '@/utils/frenchSpacing';
import { Link, createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const SourcesIcon = iconMap.cv;
const NotesIcon = iconMap.notes;

/** Page actions that must not compete with the step to do now. */
const QUIET =
  'border border-border-strong bg-transparent text-text-weak hover:border-accent hover:text-accent hover:bg-background';

/** The section's title takes the focus, which also scrolls it into view. */
const showTalkingPoints = () =>
  document.getElementById('talking-points-heading')?.focus();

/**
 * The page's frame: full width with the side padding of Notes and Agenda, the
 * title band, then the content. The page scrolls as a whole: on a phone the
 * title band alone takes half the screen, so a frame scrolling under it would
 * leave the path a slit.
 */
function RoadmapShell({
  header,
  children,
}: {
  header: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-full w-full min-w-0 flex-col gap-6 px-4 pt-6 pb-8 sm:px-8 md:px-16 md:pt-11">
      {header}
      {children}
    </div>
  );
}

export const Route = createFileRoute('/applications/$applicationId/roadmap')({
  beforeLoad: createAuthGuard('/applications/$applicationId/roadmap'),
  component: ApplicationRoadmap,
});

function ApplicationRoadmap() {
  const { applicationId } = Route.useParams();
  // The router keeps the component when only the id changes (switching from
  // the sidebar, Back/Forward): the key resets the page's own state, so an
  // open rename popover or tab never carries over to another application.
  return <RoadmapPage key={applicationId} applicationId={applicationId} />;
}

/**
 * F6 preparation path: LLM-generated, cached roadmap for one application.
 * Exported for tests; orchestrates loading / error / empty / ready states.
 */
export function RoadmapPage({ applicationId }: { applicationId: string }) {
  // Sim-route pattern: read the application from the cached list (renders on
  // stale cache and on deep links; header/date are cosmetic until it lands).
  const { t } = useTranslation(['app', 'common']);
  const { data: applications } = useApplications();
  const application = applications?.find(
    (item) => item.applicationId === applicationId,
  );
  const {
    data: roadmap,
    isLoading,
    error,
    refetch,
  } = useRoadmap(applicationId);
  // Only offered when the path came back empty, or lacks the
  // how-to of the steps: a complete roadmap is not rebuilt from the page
  // (backlog R2).
  const regenerate = useRegenerateRoadmap(applicationId);
  const updateTalkingPoint = useUpdateTalkingPoint(applicationId);
  const updateTopic = useUpdateRoadmapTopic(applicationId);
  // Only counted. The page waits for it, or "to do now" would point at the
  // simulation, then jump; if it fails, the path reads as before the first one.
  const { data: simulations, isLoading: simulationsLoading } =
    useApplicationSimulations(applicationId);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [openedAt] = useState(() => Date.now());
  // Only an answer from the server says the writing failed: when the network
  // drops, the path is still being written. The next try after a failure, by
  // Retry or by coming back to the tab, is a new wait with its own start.
  const serverFailed = httpErrorKind(error) === 'server';
  const [attempt, setAttempt] = useState<{
    failed: boolean;
    startedAt: number | null;
  }>({ failed: false, startedAt: null });
  if (serverFailed && !attempt.failed) {
    setAttempt({ failed: true, startedAt: null });
  } else if (attempt.failed && isLoading) {
    setAttempt({ failed: false, startedAt: Date.now() });
  }

  // Ghost-reopen guard: if the application drops out of the cache while the
  // modal is open, close it so a later cache refill can't resurrect it.
  useEffect(() => {
    if (!application) setSourcesOpen(false);
  }, [application]);

  // Back link, name and rename pencil (Figma Ap1), the same in every state.
  const title = (
    <ApplicationTitle
      application={application}
      fallback={t('roadmap.defaultHeading')}
    />
  );

  // When the AI started writing the path, null when it is not known to be: a
  // finished path is only being loaded, so no duration may flash by. `failed`
  // counts only with an offer or a CV: without them there is nothing to write.
  const status = application?.matchScoreStatus;
  const isWriting =
    status === 'pending' ||
    (status === 'failed' &&
      Boolean(application?.offerDetails || application?.cvDetails));
  const writingSince =
    application && isWriting
      ? // The latest: after a failure, the list may still give the old start.
        Math.max(
          attempt.startedAt ?? 0,
          pathWritingSince(application.roadmapStartedAt, openedAt),
        )
      : null;

  // The page comes by itself after the analysis, and Retry leaves with the
  // error: the focus is then nowhere. It follows the wait, then the path. Never
  // taken from something the user is on, nor for a path that only loads.
  const isWaiting = isLoading || simulationsLoading;
  const isWaitingForWriting = isWaiting && writingSince !== null;
  const hasWaited = useRef(false);
  useEffect(() => {
    if (isWaitingForWriting) hasWaited.current = true;
    if (!hasWaited.current || document.activeElement !== document.body) return;
    document
      .getElementById(isWaiting ? 'roadmap-wait' : 'application-title')
      ?.focus({ preventScroll: true });
  }, [isWaiting, isWaitingForWriting]);

  if (isWaiting) {
    // The finished page's layout, with what is already known shown for real
    // (title, interview pill, goal card, notes) and the AI's work shown on the
    // score ring and the path itself. Same state for a cached roadmap: it
    // only flashes by.
    const company = application?.companyName;
    return (
      <RoadmapShell
        header={
          <div className="flex w-full min-w-0 flex-col gap-2">
            {title}
            <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
              <div className="flex min-w-0 flex-[1_1_22rem] flex-col items-start gap-4">
                {/* Its own key: the summary of the finished path must not reuse
                    this element, and keep its focus. */}
                <p
                  key="wait"
                  id="roadmap-wait"
                  role="status"
                  tabIndex={-1}
                  className="text-body-m text-text-weak max-w-[38rem] outline-none"
                >
                  {writingSince
                    ? company
                      ? t('roadmap.writingSummary', { company })
                      : t('roadmap.writingSummaryNoCompany')
                    : company
                      ? t('roadmap.loadingSummary', { company })
                      : t('roadmap.loading')}
                </p>
                <InterviewDatePill
                  applicationId={applicationId}
                  interviewAt={application?.interviewAt ?? null}
                />
              </div>
              <RoadmapScoreCard score={null} waitingSince={writingSince} />
            </div>
          </div>
        }
      >
        <div aria-busy="true">
          <RoadmapPathLoading interviewAt={application?.interviewAt ?? null} />
        </div>
      </RoadmapShell>
    );
  }

  // A roadmap already on screen stays when a reload fails (after a talking
  // point could not be saved, say).
  if (!roadmap) {
    const writeFailed = isWriting && serverFailed;
    return (
      <RoadmapShell header={title}>
        <div className="border-border flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center">
          <p role="alert" className="text-body-l text-error">
            {t(writeFailed ? 'roadmap.writeError' : 'roadmap.loadError')}
          </p>
          {/* Reading it again is enough: the server returns the path, joins
              the writing in progress, or starts it when there is none. */}
          <Button color="accent" onClick={() => refetch()}>
            {t('common:actions.retry')}
          </Button>
          {writeFailed && (
            <p className="text-body-s text-text-weak">
              {t('wait.about', { seconds: PATH_WRITING_SECONDS })}
            </p>
          )}
        </div>
      </RoadmapShell>
    );
  }

  const isEmpty = roadmap.topics.length === 0 && !roadmap.summary;
  const hasOfferButEmpty = isEmpty && Boolean(application?.offerDetails);
  const talkingPoints = roadmap.talking_points;

  // "Prepare with Tali": opens Tali with the question written, ready to send.
  // Text already waiting in Tali's field is kept, above the question.
  const askTali = (question: string) => {
    const { draft, setDraft, open } = useTaliStore.getState();
    setDraft(draft.trim() ? `${draft.trimEnd()}\n\n${question}` : question);
    open();
  };

  const askAboutPoint = (point: RoadmapTalkingPoint) =>
    askTali(
      t('roadmap.talkingPoints.askTaliPrompt', { mission: point.mission }),
    );

  // With a likely question, Tali plays the recruiter on it: rehearsing out
  // loud prepares better than reading advice.
  const askAboutStep = (topic: RoadmapTopic) =>
    askTali(
      [
        t('roadmap.step.askTaliPrompt', { title: topic.title }),
        topic.question &&
          t('roadmap.step.askTaliQuestion', { question: topic.question }),
      ]
        .filter(Boolean)
        .join(' '),
    );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild variant="outlined" color="neutral" className={QUIET}>
        <Link to="/notes" search={{ applicationId }}>
          <NotesIcon size={16} aria-hidden="true" />
          {t('roadmap.myNotes')}
        </Link>
      </Button>
      {application && (
        <Button
          variant="outlined"
          color="neutral"
          className={QUIET}
          onClick={() => setSourcesOpen(true)}
        >
          <SourcesIcon size={16} aria-hidden="true" />
          {t('roadmap.sources')}
        </Button>
      )}
    </div>
  );

  return (
    <>
      <RoadmapShell
        header={
          // Figma R1: the title takes the full width; under it, the summary
          // (its width capped so a one-sentence summary wraps to about two
          // lines) and the interview pill on the left, the match score in its
          // own card on the right.
          <div className="flex w-full min-w-0 flex-col gap-2">
            {title}
            <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
              <div className="flex min-w-0 flex-[1_1_22rem] flex-col items-start gap-4">
                {roadmap.summary && (
                  <p className="text-body-m text-text-weak max-w-[38rem]">
                    {frenchSpacing(roadmap.summary)}
                  </p>
                )}
                <InterviewDatePill
                  applicationId={applicationId}
                  interviewAt={application?.interviewAt ?? null}
                />
              </div>
              {!isEmpty && <RoadmapScoreCard score={roadmap.match_score} />}
            </div>
          </div>
        }
      >
        {isEmpty ? (
          <div className="flex flex-1 flex-col gap-6 pb-8">
            {hasOfferButEmpty ? (
              <div className="border-border flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-10 text-center">
                <p className="text-body-l text-text-weak">
                  {t('roadmap.emptyWithOffer')}
                </p>
                <Button
                  color="accent"
                  onClick={() => regenerate.mutate()}
                  disabled={regenerate.isPending}
                >
                  {regenerate.isPending
                    ? t('roadmap.regenerating')
                    : t('roadmap.regenerate')}
                </Button>
                {regenerate.isError && (
                  <p className="text-body-s text-error">
                    {t('roadmap.regenerateError')}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex-1">
                <EmptyState
                  illustration="path"
                  title={t('roadmap.emptyNoOffer.title')}
                  description={t('roadmap.emptyNoOffer.body')}
                  action={
                    <Button asChild color="accent">
                      <Link to="/cv-analysis">
                        {t('roadmap.goToCvAnalysis')}
                      </Link>
                    </Button>
                  }
                />
              </div>
            )}
            <footer className="border-border flex shrink-0 flex-wrap items-center gap-4 border-t pt-6">
              <Button asChild color="accent">
                <Link
                  to="/applications/$applicationId/simulations"
                  params={{ applicationId }}
                >
                  {t('roadmap.startSimulation')}
                </Link>
              </Button>
              {toolbar}
            </footer>
          </div>
        ) : (
          // Figma R2: the talking points sit under the path, 32 px below it.
          <div className="flex flex-col gap-8">
            <RoadmapPath
              applicationId={applicationId}
              roadmap={roadmap}
              interviewAt={application?.interviewAt ?? null}
              simulationsDone={countSimulations(simulations ?? [])}
              onTopicChange={(change) => updateTopic.mutate(change)}
              onAskTali={askAboutStep}
              failedTitles={updateTopic.failed.map(({ title }) => title)}
              onUpdate={() => regenerate.mutate()}
              updating={regenerate.isPending}
              updateFailed={regenerate.isError}
              onShowTalkingPoints={
                talkingPoints.some((point) => !point.hidden)
                  ? showTalkingPoints
                  : undefined
              }
              toolbar={toolbar}
            />
            <RoadmapTalkingPoints
              points={talkingPoints}
              onChange={(change) => updateTalkingPoint.mutate(change)}
              onAskTali={askAboutPoint}
              saveFailed={updateTalkingPoint.saveFailed}
            />
          </div>
        )}
      </RoadmapShell>
      {sourcesOpen && application && (
        <RoadmapSourcesModal
          application={application}
          onClose={() => setSourcesOpen(false)}
        />
      )}
    </>
  );
}
