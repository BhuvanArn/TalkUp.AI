import { Icon } from '@/components/atoms/icon';
import { TaliAvatar } from '@/components/atoms/tali-avatar';
import { navigationContexts } from '@/config/navigation-contexts';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigation } from '@/contexts/NavigationContext';
import useTaliStore, {
  TALI_PANEL_ID,
  TALI_TRIGGER_ID,
} from '@/stores/useTaliStore';
import { isNavItemCurrent, organizeNavigation } from '@/utils/navigation';
import { Link, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

const TAB_CLASS =
  'focus-ring flex h-14 w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-button px-1 transition-colors';

/**
 * The phone's bottom tab bar (backlog M1): the sections of the current view,
 * then Tali, each a 56 px target under the thumb. The current section gets
 * its filled icon in accent, like the sidebar (backlog G1). Tali opens its
 * panel full screen.
 */
export const MobileTabBar = ({
  withTali,
  inert = false,
}: {
  /** Offers Tali (signed in) */
  withTali: boolean;
  /** Out of reach while Tali covers the page */
  inert?: boolean;
}) => {
  const { t } = useTranslation('app');
  const { isAuthenticated } = useAuth();
  const { contextType } = useNavigation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const taliOpen = useTaliStore((s) => s.isOpen);
  const toggleTali = useTaliStore((s) => s.toggle);

  const context = !isAuthenticated
    ? 'public'
    : contextType === 'organization'
      ? 'organization'
      : 'root';
  const items = organizeNavigation(navigationContexts[context]?.items ?? []);

  return (
    <nav
      inert={inert}
      aria-label={t('mobileNav.label')}
      className="shrink-0 border-t border-border bg-surface-sidebar px-1 pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="grid auto-cols-[minmax(0,1fr)] grid-flow-col">
        {items.map((item) => {
          const current = isNavItemCurrent(item, pathname);
          return (
            <li key={item.to} className="min-w-0">
              <Link
                to={item.to}
                aria-current={current ? 'page' : undefined}
                className={`${TAB_CLASS} ${
                  current ? 'text-accent' : 'text-idle hover:text-text'
                }`}
              >
                <Icon icon={item.icon} size="lg" filled={current} />
                <span className="text-button-s max-w-full truncate font-semibold">
                  {t(item.labelKey)}
                </span>
              </Link>
            </li>
          );
        })}
        {withTali && (
          <li className="min-w-0">
            <button
              type="button"
              id={TALI_TRIGGER_ID}
              onClick={toggleTali}
              aria-expanded={taliOpen}
              aria-controls={TALI_PANEL_ID}
              className={`${TAB_CLASS} ${
                taliOpen ? 'text-accent' : 'text-idle hover:text-text'
              }`}
            >
              <TaliAvatar size={24} />
              <span className="text-button-s max-w-full truncate font-semibold">
                {t('mobileNav.tali')}
              </span>
            </button>
          </li>
        )}
      </ul>
    </nav>
  );
};
