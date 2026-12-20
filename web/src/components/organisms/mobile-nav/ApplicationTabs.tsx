import { navigationContexts } from '@/config/navigation-contexts';
import { useNavigation } from '@/contexts/NavigationContext';
import { isNavItemCurrent, organizeNavigation } from '@/utils/navigation';
import { Link, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

/**
 * Inside an application, on a phone (backlog M1): its pages (Roadmap,
 * Simulations, Analytics) as three tabs of equal width under the top bar, in
 * place of the sidebar's application menu. The bottom bar's Applications tab
 * leads back to the list.
 */
export const ApplicationTabs = ({ inert = false }: { inert?: boolean }) => {
  const { t } = useTranslation('app');
  const { contextData } = useNavigation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const applicationId = contextData?.applicationId as string | undefined;
  if (!applicationId) return null;

  const items = organizeNavigation(
    navigationContexts['application']?.items ?? [],
  ).map((item) => ({
    ...item,
    to: `/applications/${applicationId}${item.to}`,
  }));

  return (
    <nav
      inert={inert}
      aria-label={t('mobileNav.applicationLabel')}
      className="shrink-0 border-b border-border bg-surface-sidebar"
    >
      <ul className="grid grid-cols-3">
        {items.map((item) => {
          const current = isNavItemCurrent(item, pathname);
          return (
            <li key={item.to} className="min-w-0">
              <Link
                to={item.to}
                aria-current={current ? 'page' : undefined}
                className={`focus-ring text-button-m flex h-11 items-center justify-center border-b-2 px-2 transition-colors ${
                  current
                    ? 'border-accent text-active font-semibold'
                    : 'border-transparent text-idle hover:text-text'
                }`}
              >
                <span className="truncate">{t(item.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
