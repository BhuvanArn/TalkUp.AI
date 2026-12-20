import { Icon } from '@/components/atoms/icon';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { TaliAvatar } from '@/components/atoms/tali-avatar';
import { navigationContexts } from '@/config/navigation-contexts';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigation } from '@/contexts/NavigationContext';
import useTabBarActionStore from '@/stores/useTabBarActionStore';
import useTaliStore, {
  TALI_PANEL_ID,
  TALI_TRIGGER_ID,
} from '@/stores/useTaliStore';
import { isNavItemCurrent, organizeNavigation } from '@/utils/navigation';
import { Link, useRouterState } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const TAB_CLASS =
  'focus-ring flex h-14 w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-button px-1 transition-colors';

/** Holds a tab's icon; the current tab's grows a tinted indicator behind it
 * (Material 3), replayed on every change of tab. */
const IndicatorIcon = ({
  current,
  children,
}: {
  current: boolean;
  children: ReactNode;
}) => (
  <span className="relative flex h-7 w-14 items-center justify-center">
    {current && (
      <span
        aria-hidden="true"
        className="bg-accent-weak rounded-button absolute inset-0 motion-safe:animate-[indicator-in_240ms_ease-out]"
      />
    )}
    <span className="relative flex">{children}</span>
  </span>
);

/**
 * The phone's bottom tab bar (backlog M1): the sections of the current view,
 * then Tali, each a 56 px target under the thumb. The current section gets
 * its filled icon in accent on a tinted indicator, like the sidebar (backlog
 * G1). Tali opens its panel full screen. A page may lend the bar its main
 * action ("Add a job offer"), shown astride the bar's top edge.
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
  const action = useTabBarActionStore((s) => s.action);
  const PlusIcon = iconMap.plus;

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
      className={`relative shrink-0 border-t border-border bg-surface-sidebar px-1 pb-[env(safe-area-inset-bottom)] transition-[padding] duration-240 ease-out motion-reduce:transition-none ${
        action ? 'pt-5' : ''
      }`}
    >
      {action && (
        <Link
          // Keyed on the action, so it rises again when another page lends one.
          key={action.to}
          to={action.to}
          className="focus-ring bg-accent text-on-accent hover:bg-accent-hover text-button-m rounded-button absolute top-0 left-1/2 inline-flex h-10 -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 pr-4 pl-3 font-semibold whitespace-nowrap transition-colors motion-safe:animate-[bar-action-in_320ms_ease-out_both]"
        >
          <PlusIcon size={18} aria-hidden="true" />
          {action.label}
        </Link>
      )}
      <ul className="grid auto-cols-[minmax(0,1fr)] grid-flow-col">
        {items.map((item) => {
          const current = isNavItemCurrent(item, pathname);
          return (
            <li key={item.to} className="min-w-0">
              <Link
                to={item.to}
                aria-current={current ? 'page' : undefined}
                className={`${TAB_CLASS} ${
                  current ? 'text-active' : 'text-idle hover:text-text'
                }`}
              >
                <IndicatorIcon current={current}>
                  <Icon
                    icon={item.icon}
                    size="lg"
                    filled={current}
                    className={current ? 'text-accent' : undefined}
                  />
                </IndicatorIcon>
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
                taliOpen ? 'text-active' : 'text-idle hover:text-text'
              }`}
            >
              <IndicatorIcon current={taliOpen}>
                <TaliAvatar size={24} />
              </IndicatorIcon>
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
