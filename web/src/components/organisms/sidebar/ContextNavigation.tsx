import {
  ApplicationPicker,
  STATUS_DOT_CLASS,
} from '@/components/molecules/application-picker';
import NavMenu from '@/components/molecules/nav-menu';
import { NavSelector } from '@/components/molecules/nav-selector';
import { navigationContexts } from '@/config/navigation-contexts';
import { useNavigation } from '@/contexts/NavigationContext';
import { MIN_APPLICATIONS_FOR_FILTERS } from '@/services/applications/filters';
import { useApplications } from '@/services/applications/hooks';
import type { ApplicationStatus } from '@/services/applications/types';
import { NavItem } from '@/types/navigation';
import { applicationName } from '@/utils/applicationName';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import type { ParseKeys } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { NavigationProps } from './types';

const STATUS_LABEL_KEY: Record<ApplicationStatus, ParseKeys<'app'>> = {
  sent: 'applications.status.sent',
  interview: 'applications.status.interview',
  accepted: 'applications.status.accepted',
  rejected: 'applications.status.rejected',
};

/**
 * Context-aware navigation section
 *
 * Shows navigation items specific to the current context:
 * - Application context: Shows all applications, each can be expanded to show their app-specific items
 * - Settings context: Shows settings-specific navigation items
 * - Other contexts: To be defined
 */
export const ContextNavigation = ({ isCollapsed = false }: NavigationProps) => {
  const { t } = useTranslation('app');
  const { contextType, contextData } = useNavigation();
  // Only the application context renders the applications list, so gate the
  // query on it — otherwise the sidebar fires GET /applications on every
  // authenticated route (and can 401→refresh before auth settles).
  const { data: applications = [] } = useApplications({
    enabled: contextType === 'application',
  });
  const [expandedAppId, setExpandedAppId] = useState<string | null>(
    (contextData?.applicationId as string | undefined) || null,
  );
  const userToggledRef = useRef(false);
  const previousAppIdRef = useRef<string | undefined>(undefined);
  const navigate = useNavigate();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  // Auto-expand the menu when navigating to an application page
  useEffect(() => {
    const currentAppId = contextData?.applicationId as string | undefined;

    if (currentAppId !== previousAppIdRef.current) {
      previousAppIdRef.current = currentAppId;

      if (currentAppId) {
        userToggledRef.current = false;
        setExpandedAppId(currentAppId);
      }
    }
  }, [contextData?.applicationId]);

  if (contextType === 'settings') {
    const settingsContext = navigationContexts['settings'];
    const settingsItems = settingsContext ? settingsContext.items : [];

    return (
      <div className="flex flex-col gap-2">
        <hr className="border-border mb-2" />

        <NavMenu items={settingsItems} isCollapsed={isCollapsed} />
      </div>
    );
  }

  if (contextType === 'organization') {
    const organizationContext = navigationContexts['organization'];
    const organizationItems = organizationContext
      ? organizationContext.items
      : [];

    return (
      <div className="flex flex-col gap-2">
        <hr className="border-border mb-2" />

        <NavMenu items={organizationItems} isCollapsed={isCollapsed} />
      </div>
    );
  }

  if (contextType === 'application') {
    const applicationContext = navigationContexts['application'];
    const appNavTemplate = applicationContext ? applicationContext.items : [];
    const navItemsOf = (applicationId: string): NavItem[] =>
      appNavTemplate.map((item) => ({
        ...item,
        to: `/applications/${applicationId}${item.to}`,
        group: 'application',
      }));

    // From 3 applications on (the threshold of the applications page's
    // search), the list gives way to a counter and a searchable selector
    // (Figma Ap2), so the sidebar no longer grows with every offer. The
    // collapsed sidebar keeps its short status bars.
    if (applications.length >= MIN_APPLICATIONS_FOR_FILTERS && !isCollapsed) {
      const currentId = contextData?.applicationId as string | undefined;
      const isCurrentListed = applications.some(
        (app) => app.applicationId === currentId,
      );
      // Switching keeps the page you are on: simulations stay simulations.
      const section = pathname.split('/')[3];
      const open = (applicationId: string) => {
        if (section === 'simulations') {
          navigate({
            to: '/applications/$applicationId/simulations',
            params: { applicationId },
          });
        } else if (section === 'analytics') {
          navigate({
            to: '/applications/$applicationId/analytics',
            params: { applicationId },
          });
        } else {
          navigate({
            to: '/applications/$applicationId/roadmap',
            params: { applicationId },
          });
        }
      };

      return (
        <div className="flex flex-col gap-2">
          <hr className="border-border mb-2" />
          <p className="text-label-s text-weaker px-3">
            {t('sidebar.applicationsCount', { count: applications.length })}
          </p>
          <ApplicationPicker
            applications={applications}
            currentId={currentId}
            onSelect={open}
          />
          {currentId && isCurrentListed && (
            <div className="pl-4">
              <NavMenu items={navItemsOf(currentId)} />
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="gap-4 flex flex-col">
        <hr className="border-border mb-2" />

        {applications.map((application) => {
          const isExpanded = application.applicationId === expandedAppId;

          const appNavItems = navItemsOf(application.applicationId);

          return (
            <div
              key={application.applicationId}
              className="flex flex-col gap-2"
            >
              <NavSelector
                label={
                  applicationName(application) ??
                  t('sidebar.applicationFallback')
                }
                statusClassName={
                  STATUS_DOT_CLASS[application.status] ?? 'bg-status-sent'
                }
                statusLabel={
                  STATUS_LABEL_KEY[application.status]
                    ? t(STATUS_LABEL_KEY[application.status])
                    : undefined
                }
                isExpanded={isExpanded}
                onToggle={() => {
                  userToggledRef.current = true;
                  setExpandedAppId(
                    isExpanded ? null : application.applicationId,
                  );
                }}
                isCollapsed={isCollapsed}
              />

              {isExpanded && (
                <div className={isCollapsed ? '' : 'pl-4'}>
                  <NavMenu items={appNavItems} isCollapsed={isCollapsed} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return null;
};
