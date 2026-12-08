import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { ApplicationTitle } from '@/components/molecules/application-title';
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
} from '@/services/applications/hooks';
import { createAuthGuard } from '@/utils/auth.guards';
import { Link, createFileRoute } from '@tanstack/react-router';
import type { ParseKeys } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const RegenerateIcon = iconMap.redo;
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
  const { data: roadmap, isLoading, isError } = useRoadmap(applicationId);
  const regenerate = useRegenerateRoadmap(applicationId);
  // Which view is showing. The "talking" tab only appears when there are points
  // (see below), so this only ever reaches 'talking' while that tab exists.
  const [activeTab, setActiveTab] = useState<'path' | 'talking'>('path');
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
                  <Button
                    variant="outlined"
                    color="neutral"
                    className="border-border text-text-weak px-5 border"
                    disabled
                  >
                    <RegenerateIcon size={16} aria-hidden="true" />
                    {t('roadmap.regenerate')}
                  </Button>
                </div>
              </div>
            }
          />
        </div>
      </RoadmapShell>
    );
  }

  if (isError || !roadmap) {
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
  // on the wire). Drives whether the second tab shows at all.
  const talkingPoints = roadmap.talking_points ?? [];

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
      <div className="ml-auto flex flex-col items-end gap-1">
        <div className="flex items-center gap-4">
          {application && (
            <Button
              variant="outlined"
              color="neutral"
              className="border-border text-text-weak hover:border-accent hover:text-accent px-5 border"
              onClick={() => setSourcesOpen(true)}
            >
              <SourcesIcon size={16} aria-hidden="true" />
              {t('roadmap.sources')}
            </Button>
          )}
          <Button
            variant="outlined"
            color="neutral"
            className="border-border text-text-weak hover:border-accent hover:text-accent px-5 border"
            onClick={() => regenerate.mutate()}
            disabled={regenerate.isPending}
          >
            <RegenerateIcon
              size={16}
              aria-hidden="true"
              className={regenerate.isPending ? 'animate-spin' : ''}
            />
            {regenerate.isPending
              ? t('roadmap.regenerating')
              : t('roadmap.regenerate')}
          </Button>
        </div>
        {regenerate.isError && (
          <p className="text-body-s text-error">
            {t('roadmap.regenerateError')}
          </p>
        )}
      </div>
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
          <div className="flex min-h-0 flex-1 flex-col gap-6">
            <div className="border-border flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-10 text-center">
              {hasOfferButEmpty ? (
                <>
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
                </>
              ) : (
                <>
                  <p className="text-body-l text-text-weak">
                    {t('roadmap.emptyNoOffer')}
                  </p>
                  <Link to="/cv-analysis" className="text-button-m text-accent">
                    {t('roadmap.goToCvAnalysis')}
                  </Link>
                </>
              )}
            </div>
            <footer className="border-border shrink-0 border-t pt-6">
              {actions}
            </footer>
          </div>
        ) : talkingPoints.length > 0 ? (
          <RoadmapTabs
            activeTab={activeTab}
            onTabChange={setActiveTab}
            timeline={
              <RoadmapTimeline
                roadmap={roadmap}
                interviewAt={application?.interviewAt ?? null}
                actions={actions}
              />
            }
            talkingPoints={<RoadmapTalkingPoints points={talkingPoints} />}
          />
        ) : (
          <div className="min-h-0 flex-1">
            <RoadmapTimeline
              roadmap={roadmap}
              interviewAt={application?.interviewAt ?? null}
              actions={actions}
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

const TABS = [
  { key: 'path', labelKey: 'roadmap.tabs.path' },
  { key: 'talking', labelKey: 'roadmap.tabs.talking' },
] as const satisfies readonly {
  key: 'path' | 'talking';
  labelKey: ParseKeys<'app'>;
}[];

/**
 * Two-view switcher implementing the full ARIA tabs pattern: a `tablist` of
 * `tab`s wired to their `tabpanel`s via `aria-controls`/`aria-labelledby`, with
 * roving tabindex + Left/Right/Home/End arrow-key navigation (only the active
 * tab is in the tab order; arrows move between them).
 */
function RoadmapTabs({
  activeTab,
  onTabChange,
  timeline,
  talkingPoints,
}: {
  activeTab: 'path' | 'talking';
  onTabChange: (tab: 'path' | 'talking') => void;
  timeline: ReactNode;
  talkingPoints: ReactNode;
}) {
  const { t } = useTranslation('app');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const focusTab = (index: number) => {
    const bounded = (index + TABS.length) % TABS.length;
    onTabChange(TABS[bounded].key);
    tabRefs.current[bounded]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusTab(index + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusTab(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusTab(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusTab(TABS.length - 1);
    }
  };

  return (
    <>
      <div
        role="tablist"
        aria-label={t('roadmap.tabs.label')}
        className="border-border flex shrink-0 gap-1 border-b"
      >
        {TABS.map((tab, index) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`roadmap-tab-${tab.key}`}
              aria-selected={isActive}
              aria-controls={`roadmap-panel-${tab.key}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onTabChange(tab.key)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={`text-button-m cursor-pointer rounded-none border-b-[2.5px] px-5 py-3 transition-colors ${
                isActive
                  ? 'border-accent text-text'
                  : 'text-text-weaker hover:text-text border-transparent'
              }`}
            >
              {t(tab.labelKey)}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id="roadmap-panel-path"
        aria-labelledby="roadmap-tab-path"
        hidden={activeTab !== 'path'}
        className="min-h-0 flex-1"
      >
        {activeTab === 'path' && timeline}
      </div>
      <div
        role="tabpanel"
        id="roadmap-panel-talking"
        aria-labelledby="roadmap-tab-talking"
        hidden={activeTab !== 'talking'}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {activeTab === 'talking' && talkingPoints}
      </div>
    </>
  );
}
