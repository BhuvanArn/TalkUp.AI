import { useRouterState } from '@tanstack/react-router';
import type { ParseKeys } from 'i18next';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { FileRouteTypes } from '../routeTree.gen';
import { isNotFound } from './-is-not-found';

type RouteId = Exclude<FileRouteTypes['id'], '__root__'>;

/** Every route needs a line, or the types fail. `null`: it only redirects. */
const TITLE_KEYS: Record<RouteId, ParseKeys<'app'> | null> = {
  '/': 'pageTitles.home',
  '/about': 'pageTitles.about',
  '/privacy': 'pageTitles.privacy',
  '/login': 'pageTitles.login',
  '/register': 'pageTitles.register',
  '/register-organization': 'pageTitles.registerOrganization',
  '/organization-created': 'pageTitles.organizationCreated',
  '/forgot-password': 'pageTitles.forgotPassword',
  '/reset-password': 'pageTitles.resetPassword',
  '/verify-email': 'pageTitles.verifyEmail',
  '/applications/': 'pageTitles.applications',
  '/applications/$applicationId/': null,
  '/applications/$applicationId/roadmap': 'pageTitles.roadmap',
  '/applications/$applicationId/simulations': 'pageTitles.simulation',
  '/applications/$applicationId/analytics': 'pageTitles.analytics',
  '/cv-analysis': 'pageTitles.cvAnalysis',
  '/agenda': 'pageTitles.agenda',
  '/notes/': 'pageTitles.notes',
  '/notes/$noteId': 'pageTitles.note',
  '/profile': 'pageTitles.profile',
  '/organization/': 'pageTitles.organization',
  '/organization/members': 'pageTitles.organizationMembers',
  '/organization/invites': 'pageTitles.organizationInvites',
  '/organization/settings': 'pageTitles.organizationSettings',
  '/diary': 'diary.title',
  '/settings/': null,
  '/settings/$': null,
  '/simulations': null,
};

/**
 * Names the page in the browser tab, and tells screen readers when it changes:
 * in a single-page app nothing else does.
 */
export const PageTitle = () => {
  const { t } = useTranslation('app');
  const page = useRouterState({
    select: (s): RouteId | 'notFound' | undefined =>
      isNotFound(s) ? 'notFound' : s.matches.at(-1)?.routeId,
  });
  const key =
    page === 'notFound' ? 'pageTitles.notFound' : page && TITLE_KEYS[page];
  const title = key ? `${t(key)} | TalkUp` : 'TalkUp';

  useEffect(() => {
    document.title = title;
  }, [title]);

  // The browser reads the first page's title itself: only a later one is
  // announced.
  const [visit, setVisit] = useState({ page, moved: false });
  if (visit.page !== page) {
    setVisit({ page, moved: visit.page !== undefined });
  }

  return (
    <p aria-live="polite" className="sr-only" data-testid="page-announcer">
      {visit.moved ? title : ''}
    </p>
  );
};
