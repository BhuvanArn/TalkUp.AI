import { useRouter, useRouterState } from '@tanstack/react-router';
import type { ParseKeys } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { FileRouteTypes } from '../routeTree.gen';
import { isNotFound } from './-is-not-found';

type RouteId = Exclude<FileRouteTypes['id'], '__root__'>;

/** Every route needs a line, or the types fail. `null`: it only redirects,
 * so nobody stays on it. */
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
  '/shared-note': 'pageTitles.sharedNote',
  '/profile': 'pageTitles.profile',
  '/organization/': null,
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

  // Announced once the navigation has ended: `/` and a few others render, then
  // redirect, and must not be read out. The browser reads the first page's
  // title itself.
  const router = useRouter();
  const titleRef = useRef(title);
  titleRef.current = title;
  const [announced, setAnnounced] = useState('');
  useEffect(
    () =>
      router.subscribe('onResolved', ({ fromLocation, pathChanged }) => {
        if (fromLocation && pathChanged) setAnnounced(titleRef.current);
      }),
    [router],
  );

  return (
    <p aria-live="polite" className="sr-only" data-testid="page-announcer">
      {announced}
    </p>
  );
};
