import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { Illustration } from '@/components/atoms/illustration';
import { applicationCardId } from '@/components/molecules/application-card';
import { ApplicationsToolbar } from '@/components/molecules/applications-toolbar';
import { NextStepCard } from '@/components/molecules/next-step-card';
import {
  ApplicationsKanban,
  REJECTED_TOGGLE_ID,
} from '@/components/organisms/applications-kanban';
import { ApplicationsTable } from '@/components/organisms/applications-table';
import { InterviewDateDialog } from '@/components/organisms/interview-date-dialog';
import { PHONE_QUERY, useMediaQuery } from '@/hooks/ui/useMediaQuery';
import {
  DEFAULT_SORT,
  MIN_APPLICATIONS_FOR_FILTERS,
  activeFacets,
  filterApplications,
  firstDir,
  parseApplicationsSearch,
  withoutFacet,
} from '@/services/applications/filters';
import type {
  ApplicationsSearch,
  Facet,
} from '@/services/applications/filters';
import {
  useApplications,
  useDeleteApplication,
  useUpdateApplicationInterviewAt,
  useUpdateApplicationStatus,
} from '@/services/applications/hooks';
import { pickNextStep } from '@/services/applications/next-step';
import type { ApplicationStatus } from '@/services/applications/types';
import useTabBarActionStore from '@/stores/useTabBarActionStore';
import { applicationName } from '@/utils/applicationName';
import { createAuthGuard } from '@/utils/auth.guards';
import { Link, createFileRoute } from '@tanstack/react-router';
import type { ParseKeys } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';

export const Route = createFileRoute('/applications/')({
  validateSearch: parseApplicationsSearch,
  beforeLoad: createAuthGuard('/applications'),
  component: ApplicationsPage,
});

const REMOVE_FACET_KEYS = {
  q: 'applications.results.remove.q',
  status: 'applications.results.remove.status',
  company: 'applications.results.remove.company',
  interview: 'applications.results.remove.interview',
} as const satisfies Record<Facet, ParseKeys<'app'>>;

/** The Rejected column starts folded; the choice is kept on this device. */
const REJECTED_COLLAPSED_KEY = 'talkup.applications.rejectedCollapsed';

const readRejectedCollapsed = () => {
  try {
    return localStorage.getItem(REJECTED_COLLAPSED_KEY) !== 'false';
  } catch {
    return true;
  }
};

/** Drops empty values so the URL only carries what is set. */
const compact = (search: ApplicationsSearch): ApplicationsSearch =>
  Object.fromEntries(
    Object.entries(search).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  );

/**
 * Applications page: the user's real job applications as a board (one column
 * per tracking status) or a sortable table, with search and filters once there
 * are a few (Figma Ap3 + Ap4). Search, filters, view and sort live in the URL.
 * Applications are created by the CV + offer analysis flow (/cv-analysis).
 */
export function ApplicationsPage() {
  const { t } = useTranslation(['app', 'common']);
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const { data: applications, isLoading, isError } = useApplications();
  const [rejectedCollapsed, setRejectedCollapsed] = useState(
    readRejectedCollapsed,
  );
  const updateStatus = useUpdateApplicationStatus();
  const updateInterviewAt = useUpdateApplicationInterviewAt();
  const deleteApplication = useDeleteApplication();
  // The application that has just moved to the interview step without a date.
  // Asked here, not in the card: on a phone the card leaves the list it was in.
  const [askingDateOf, setAskingDateOf] = useState<string | null>(null);
  // A phone shows the statuses as tabs over one list (backlog M1): no table.
  const isPhone = useMediaQuery(PHONE_QUERY);
  const view = isPhone ? 'board' : (search.view ?? 'board');
  const PlusIcon = iconMap.plus;
  const setTabBarAction = useTabBarActionStore((s) => s.setAction);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const pendingIds = new Set<string>();
  if (updateStatus.isPending && updateStatus.variables) {
    pendingIds.add(updateStatus.variables.applicationId);
  }
  if (updateInterviewAt.isPending && updateInterviewAt.variables) {
    pendingIds.add(updateInterviewAt.variables.applicationId);
  }
  if (deleteApplication.isPending && deleteApplication.variables) {
    pendingIds.add(deleteApplication.variables);
  }

  const openTraining = (applicationId: string) => {
    navigate({
      to: '/applications/$applicationId/roadmap',
      params: { applicationId },
    });
  };

  const nameOf = (applicationId: string) => {
    const application = applications?.find(
      (a) => a.applicationId === applicationId,
    );
    return (
      (application && applicationName(application)) ??
      t('applications.card.unknownCompany')
    );
  };

  /** Where the focus goes once a card has moved: the card, or what is left of
   * it on screen. */
  const cardFocusTarget = (applicationId: string) =>
    document.getElementById(applicationCardId(applicationId)) ??
    // On a phone the card is now under another step.
    document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
    // A filter no longer keeps it, or its column is folded.
    (applications?.find((a) => a.applicationId === applicationId)?.status ===
    'rejected'
      ? document.getElementById(REJECTED_TOGGLE_ID)
      : null) ??
    titleRef.current;

  // Moved from the keyboard: the card is mounted again in its new column, and
  // the focus with it lost. The date dialog, when open, keeps the focus.
  const movedRef = useRef<{ id: string; status: ApplicationStatus } | null>(
    null,
  );
  useEffect(() => {
    const moved = movedRef.current;
    if (!moved) return;
    const application = applications?.find((a) => a.applicationId === moved.id);
    if (application?.status !== moved.status) return;
    movedRef.current = null;
    if (document.activeElement === document.body) {
      cardFocusTarget(moved.id)?.focus();
    }
    // Only when the list changes: that is when the card moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applications]);

  const changeStatus = (applicationId: string, status: ApplicationStatus) => {
    // A mouse or a finger keeps its place: focusing the card would scroll to it.
    const byKeyboard =
      document.activeElement?.matches(':focus-visible') ?? false;
    movedRef.current = byKeyboard ? { id: applicationId, status } : null;
    const moved = applications?.find((a) => a.applicationId === applicationId);
    updateStatus.mutate(
      { applicationId, status },
      {
        onError: () => {
          // The card goes back to where it was: no interview, no date to ask.
          setAskingDateOf(null);
          if (byKeyboard && moved) {
            movedRef.current = { id: applicationId, status: moved.status };
          }
          toast.error(
            t('applications.notSaved.status', { name: nameOf(applicationId) }),
          );
        },
      },
    );
    if (status === 'interview' && !moved?.interviewAt) {
      setAskingDateOf(applicationId);
    }
  };

  const changeInterviewAt = (
    applicationId: string,
    interviewAt: string | null,
  ) => {
    updateInterviewAt.mutate(
      { applicationId, interviewAt },
      {
        onError: () => {
          toast.error(
            t('applications.notSaved.date', { name: nameOf(applicationId) }),
          );
        },
      },
    );
  };

  const interviewCount =
    applications?.filter((app) => app.status === 'interview').length ?? 0;

  const hasApplications = Boolean(applications && applications.length > 0);
  const isEmpty = Boolean(applications && applications.length === 0);

  const all = applications ?? [];
  const askingDate = all.find((a) => a.applicationId === askingDateOf);
  const showFilters = all.length >= MIN_APPLICATIONS_FOR_FILTERS;
  // Under the threshold the toolbar has no search or filters, so a stale URL
  // must not narrow the list either.
  const effective: ApplicationsSearch = showFilters
    ? search
    : { view: search.view, sort: search.sort, dir: search.dir };
  // ...and is cleared, so it does not come back once there are 3 again.
  const hasStaleFilters =
    Boolean(applications) && !showFilters && activeFacets(search).length > 0;
  useEffect(() => {
    if (hasStaleFilters) clearAll();
    // clearAll only writes the URL; rerun when the state flips, not per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStaleFilters]);
  const facets = activeFacets(effective);
  const isFiltered = facets.length > 0;
  const visible = filterApplications(all, effective);
  // On a phone: what to do now, above the track (pistes m1-mobile-bis, B).
  const nextStep =
    isPhone && hasApplications && !isFiltered ? pickNextStep(all) : null;

  // On a phone the add button leaves the title row for the tab bar, under the
  // thumb. Like the title-row button, only once an application exists: the
  // empty state carries its own call to action.
  const addLabel = t('applications.new');
  useEffect(() => {
    if (!isPhone || !hasApplications) return;
    setTabBarAction({ to: '/cv-analysis', label: addLabel });
    return () => setTabBarAction(null);
  }, [isPhone, hasApplications, addLabel, setTabBarAction]);
  // A search or filter that keeps rejected applications unfolds their column,
  // so a hit is never hidden, and drops its Hide button: hiding what the
  // filter asks for would do nothing.
  const isRejectedForcedOpen =
    isFiltered && visible.some((app) => app.status === 'rejected');
  const sortKey = search.sort ?? DEFAULT_SORT.key;
  const sortDir =
    search.dir ?? (search.sort ? firstDir(search.sort) : DEFAULT_SORT.dir);

  const setSearch = (patch: Partial<ApplicationsSearch>) => {
    navigate({
      search: (prev: ApplicationsSearch) => compact({ ...prev, ...patch }),
      replace: true,
    });
  };

  const clearAll = () =>
    setSearch({
      q: undefined,
      status: undefined,
      company: undefined,
      interview: undefined,
    });

  const changeRejectedCollapsed = (collapsed: boolean) => {
    setRejectedCollapsed(collapsed);
    try {
      localStorage.setItem(REJECTED_COLLAPSED_KEY, String(collapsed));
    } catch {
      // Private mode or blocked storage: the choice lasts for this visit.
    }
  };

  // With no result, offer each single step back that would bring some back.
  // Each one says what it brings back, so the user knows which to drop.
  const reliefs = facets
    .map((facet) => ({
      facet,
      back: filterApplications(all, withoutFacet(effective, facet)),
    }))
    .filter(({ back }) => back.length > 0);

  const noResults = (
    <div className="flex flex-col items-center gap-1 px-6 py-10 text-center">
      <p className="text-body-l-strong text-text">
        {t('applications.results.empty')}
      </p>
      {reliefs.length > 0 && facets.length > 1 && (
        <p className="text-body-m text-text-weak">
          {t('applications.results.removeOne')}
        </p>
      )}
      {/* From sm up, a two-column grid: buttons share one width and the
          counts line up, the whole block centered. */}
      <ul className="mt-4 flex flex-col items-center gap-2 sm:grid sm:grid-cols-[auto_auto] sm:gap-x-3">
        {reliefs.map(({ facet, back }) => (
          <li
            key={facet}
            className="flex flex-col items-center gap-1 sm:col-span-2 sm:grid sm:grid-cols-subgrid sm:items-center sm:gap-x-3"
          >
            <Button
              type="button"
              variant="outlined"
              color="neutral"
              onClick={() => setSearch({ [facet]: undefined })}
              className="sm:w-full"
            >
              {t(REMOVE_FACET_KEYS[facet])}
            </Button>
            <span className="text-body-m text-text-weak sm:text-left">
              {t('applications.results.bringsBack', {
                count: back.length,
                name:
                  applicationName(back[0]) ??
                  t('applications.card.unknownCompany'),
              })}
            </span>
          </li>
        ))}
        {reliefs.length === 0 && (
          <li className="sm:col-span-2 sm:justify-self-center">
            <Button
              type="button"
              variant="outlined"
              color="neutral"
              onClick={clearAll}
            >
              {t('applications.results.clearAll')}
            </Button>
          </li>
        )}
      </ul>
    </div>
  );

  return (
    <div className="flex min-h-full flex-col p-6">
      <div className="mb-6 flex items-start justify-between gap-3 md:flex-wrap md:items-end">
        <div className="min-w-0">
          <h2
            ref={titleRef}
            tabIndex={-1}
            className="text-h4 text-text rounded-sm focus-ring"
          >
            {t('applications.title')}
          </h2>
          {hasApplications && (
            <p aria-live="polite" className="text-body-s text-text-weaker mt-1">
              {isFiltered ? (
                <>
                  {effective.q
                    ? t('applications.results.matchQuery', {
                        count: visible.length,
                        total: all.length,
                        query: effective.q,
                      })
                    : t('applications.results.matchFilters', {
                        count: visible.length,
                        total: all.length,
                      })}
                  {' · '}
                  <Button
                    type="button"
                    variant="text"
                    color="accent"
                    size="xs"
                    onClick={clearAll}
                    className="text-accent-hover"
                  >
                    {t('applications.results.clearAll')}
                  </Button>
                </>
              ) : (
                <>
                  {t('applications.count', { count: applications!.length })}
                  {interviewCount > 0
                    ? ` · ${t('applications.upcomingInterviews', { count: interviewCount })}`
                    : ''}
                </>
              )}
            </p>
          )}
        </div>
        {/* The add button only shows once at least one application exists — the
            empty state carries its own single call to action instead. On a
            phone it lives in the tab bar (see above). */}
        {hasApplications && !isPhone && (
          <Button asChild color="accent" className="shrink-0">
            <Link to="/cv-analysis">
              <PlusIcon size={18} aria-hidden="true" />
              {addLabel}
            </Link>
          </Button>
        )}
      </div>

      {nextStep && (
        <div className="mb-4">
          <NextStepCard step={nextStep} onOpen={openTraining} />
        </div>
      )}

      {isLoading && (
        <p className="text-body-m text-text-weaker">
          {t('common:status.loading')}
        </p>
      )}

      {isError && (
        <p className="text-body-m text-error">{t('applications.loadError')}</p>
      )}

      {isEmpty && (
        <div className="relative flex flex-1">
          {/* The real board is rendered behind a forcefield: dimmed and made
              inert so it reads as "this is where your applications will live",
              while the overlay owns the only interaction. It stretches to fill
              the page so the empty state doesn't leave a blank lower half. */}
          <div
            aria-hidden="true"
            inert
            className="pointer-events-none flex-1 opacity-70 select-none [&>div]:h-full [&_[data-testid^=kanban-column]]:h-full"
          >
            <ApplicationsKanban
              applications={[]}
              pendingIds={pendingIds}
              onStatusChange={() => {}}
              onDelete={() => {}}
              onInterviewAtChange={() => {}}
              onOpenTraining={() => {}}
            />
          </div>

          {/* Forcefield: a light wash lets the board glow through. The dotted
              frame is inset into the page padding so it wraps the whole board
              without doubling up on the column edges. */}
          <div
            className="absolute inset-0 bg-background/25"
            aria-hidden="true"
          />
          <div
            aria-hidden="true"
            className="border-border-strong pointer-events-none absolute -inset-3 rounded-2xl border-2 border-dotted"
          />

          {/* The CTA sits on its own frosted card so it stays crisp and
              inviting over the columns behind it. */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="border-border bg-background/85 flex max-w-[400px] flex-col items-center rounded-2xl border px-8 py-9 text-center shadow-xl backdrop-blur-md">
              <div className="mb-4">
                <Illustration name="cv" size={96} />
              </div>
              <p className="text-body-l-strong text-text">
                {t('applications.empty.title')}
              </p>
              <p className="text-body-m text-text-weaker mt-2">
                {t('applications.empty.description')}
              </p>
              <Button asChild color="accent" className="mt-5">
                <Link to="/cv-analysis">{t('applications.empty.cta')}</Link>
              </Button>
            </div>
          </div>
        </div>
      )}

      {hasApplications && (
        <ApplicationsToolbar
          applications={all}
          search={effective}
          onSearchChange={setSearch}
          showFilters={showFilters}
        />
      )}

      {hasApplications &&
        isFiltered &&
        visible.length === 0 &&
        view === 'board' && (
          // Same surface as a board column, so the message sits where the
          // cards would be.
          <div className="bg-surface-raised rounded-card flex flex-1 items-center justify-center p-3">
            {noResults}
          </div>
        )}

      {hasApplications &&
        (visible.length > 0 || isFiltered) &&
        view === 'table' && (
          <ApplicationsTable
            applications={visible}
            sortKey={sortKey}
            sortDir={sortDir}
            onSortChange={(sort, dir) => setSearch({ sort, dir })}
            query={effective.q}
            onOpenTraining={openTraining}
            onInterviewAtChange={changeInterviewAt}
            emptyState={noResults}
          />
        )}

      {hasApplications &&
        (!isFiltered || visible.length > 0) &&
        view === 'board' && (
          <ApplicationsKanban
            applications={visible}
            query={effective.q}
            isFiltered={isFiltered}
            rejectedCollapsed={
              isRejectedForcedOpen ? undefined : rejectedCollapsed
            }
            onRejectedCollapsedChange={changeRejectedCollapsed}
            pendingIds={pendingIds}
            onStatusChange={changeStatus}
            onDelete={(applicationId) =>
              deleteApplication.mutate(applicationId)
            }
            onInterviewAtChange={changeInterviewAt}
            onOpenTraining={openTraining}
          />
        )}

      {askingDate && (
        <InterviewDateDialog
          application={askingDate}
          onSave={(interviewAt) => {
            changeInterviewAt(askingDate.applicationId, interviewAt);
            setAskingDateOf(null);
          }}
          onSkip={() => setAskingDateOf(null)}
          returnFocus={() => cardFocusTarget(askingDate.applicationId)}
        />
      )}
    </div>
  );
}
