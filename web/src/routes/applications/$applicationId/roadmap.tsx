import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { ApplicationTitle } from '@/components/molecules/application-title';
import { EmptyState } from '@/components/molecules/empty-state';
import { InterviewDatePill } from '@/components/molecules/interview-date-pill';
import { RoadmapScoreCard } from '@/components/molecules/roadmap-score-card';
import { RoadmapSourcesModal } from '@/components/organisms/roadmap-sources-modal';
import { RoadmapTalkingPoints } from '@/components/organisms/roadmap-talking-points';
import {
  RoadmapTimeline,
  RoadmapTimelineLoading,
} from '@/components/organisms/roadmap-timeline';
import {
  useApplications,
  useRegenerateRoadmap,
  useRoadmap,
  useUpdateTalkingPoint,
} from '@/services/applications/hooks';
import type { RoadmapTalkingPoint } from '@/services/applications/types';
import useTaliStore from '@/stores/useTaliStore';
import { createAuthGuard } from '@/utils/auth.guards';
import { Link, createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const SourcesIcon = iconMap.cv;
const NotesIcon = iconMap.notes;
const StartIcon = iconMap['arrow-right'];

/**
 * Standard TalkUp window frame — matches Notes/Agenda: full-width with
 * responsive side padding (no max-width centering), a fixed-height title band,
 * then a content row that fills the rest of the viewport. `header` is the title
 * band; `children` is the content row (which manages its own scroll).
 */
function RoadmapShell({
  header,
  children,
}: {
  header: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid h-screen w-full min-w-0 grid-rows-[auto_1fr] gap-6 px-4 pt-11 pb-8 sm:px-8 md:px-16">
      <div className="flex w-full min-w-0 flex-col justify-center">
        {header}
      </div>
      <div className="flex min-h-0 w-full min-w-0 flex-col gap-6">
        {children}
      </div>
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
  const { data: roadmap, isLoading } = useRoadmap(applicationId);
  // Only offered when the generation failed or came back empty: a roadmap
  // that worked is not rebuilt from the page (backlog R2).
  const regenerate = useRegenerateRoadmap(applicationId);
  const updateTalkingPoint = useUpdateTalkingPoint(applicationId);
  const [sourcesOpen, setSourcesOpen] = useState(false);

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

  if (isLoading) {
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
                <p
                  role="status"
                  className="text-body-m text-text-weak max-w-[38rem]"
                >
                  {company
                    ? t('roadmap.loadingSummary', { company })
                    : t('roadmap.loading')}
                </p>
                <InterviewDatePill
                  applicationId={applicationId}
                  interviewAt={application?.interviewAt ?? null}
                  topicsCount={0}
                />
              </div>
              <RoadmapScoreCard score={null} />
            </div>
          </div>
        }
      >
        <div aria-busy="true" className="min-h-0 flex-1">
          <RoadmapTimelineLoading
            interviewAt={application?.interviewAt ?? null}
            actions={
              <div className="flex flex-wrap items-center gap-4">
                <Button color="accent" className="px-8" disabled>
                  {t('roadmap.startSimulation')}
                  <StartIcon size={16} aria-hidden="true" />
                </Button>
                <Button
                  asChild
                  variant="outlined"
                  color="accent"
                  className="border px-8"
                >
                  <Link to="/notes" search={{ applicationId }}>
                    <NotesIcon size={16} aria-hidden="true" />
                    {t('roadmap.myNotes')}
                  </Link>
                </Button>
                <div className="ml-auto flex items-center gap-4">
                  <Button
                    variant="outlined"
                    color="neutral"
                    className="border-border text-text-weak px-5 border"
                    disabled
                  >
                    <SourcesIcon size={16} aria-hidden="true" />
                    {t('roadmap.sources')}
                  </Button>
                </div>
              </div>
            }
          />
        </div>
      </RoadmapShell>
    );
  }

  // A roadmap already on screen stays when a reload fails (after a talking
  // point could not be saved, say): its Retry would rebuild it with the LLM.
  if (!roadmap) {
    return (
      <RoadmapShell header={title}>
        <div className="border-border flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center">
          <p className="text-body-l text-error">{t('roadmap.loadError')}</p>
          <Button
            color="accent"
            onClick={() => regenerate.mutate()}
            disabled={regenerate.isPending}
          >
            {regenerate.isPending
              ? t('roadmap.retrying')
              : t('common:actions.retry')}
          </Button>
          {regenerate.isError && (
            <p className="text-body-s text-error">
              {t('roadmap.regenerateError')}
            </p>
          )}
        </div>
      </RoadmapShell>
    );
  }

  const isEmpty = roadmap.topics.length === 0 && !roadmap.summary;
  const hasOfferButEmpty = isEmpty && Boolean(application?.offerDetails);
  // `?? []` guards roadmaps cached before talking_points existed (field absent
  // on the wire). The server gives the marks their default.
  const talkingPoints = roadmap.talking_points ?? [];

  // "Prepare with Tali": opens Tali with the question written, ready to send.
  // Text already waiting in Tali's field is kept, above the question.
  const askTali = (point: RoadmapTalkingPoint) => {
    const { draft, setDraft, open } = useTaliStore.getState();
    const question = t('roadmap.talkingPoints.askTaliPrompt', {
      mission: point.mission,
    });
    setDraft(draft.trim() ? `${draft.trimEnd()}\n\n${question}` : question);
    open();
  };

  // Action bar — shared by the ready state (pinned inside the timeline's scroll
  // frame) and the empty state (plain footer). Never scrolls horizontally.
  const actions = (
    <div className="flex flex-wrap items-center gap-4">
      {/* Figma R1: 8px radius, 40px high (Button size md). */}
      <Button asChild color="accent" className="px-8">
        <Link
          to="/applications/$applicationId/simulations"
          params={{ applicationId }}
        >
          {t('roadmap.startSimulation')}
          <StartIcon size={16} aria-hidden="true" />
        </Link>
      </Button>
      <Button asChild variant="outlined" color="accent" className="border px-8">
        <Link to="/notes" search={{ applicationId }}>
          <NotesIcon size={16} aria-hidden="true" />
          {t('roadmap.myNotes')}
        </Link>
      </Button>
      {application && (
        <Button
          variant="outlined"
          color="neutral"
          className="border-border text-text-weak hover:border-accent hover:text-accent ml-auto px-5 border"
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
                    {roadmap.summary}
                  </p>
                )}
                <InterviewDatePill
                  applicationId={applicationId}
                  interviewAt={application?.interviewAt ?? null}
                  topicsCount={roadmap.topics.length}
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
            <footer className="border-border shrink-0 border-t pt-6">
              {actions}
            </footer>
          </div>
        ) : (
          // Figma R2: the talking points sit under the path, 32 px below it.
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-1 pb-1">
            <RoadmapTimeline
              roadmap={roadmap}
              interviewAt={application?.interviewAt ?? null}
              actions={actions}
            />
            <RoadmapTalkingPoints
              points={talkingPoints}
              onChange={(change) => updateTalkingPoint.mutate(change)}
              onAskTali={askTali}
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
