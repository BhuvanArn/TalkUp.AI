import NavLink from '@/components/molecules/nav-link';
import { isNavItemCurrent, organizeNavigation } from '@/utils/navigation';
import { useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { NavMenuProps } from './types';

/**
 * Navigation menu component that renders navigation items from configuration
 *
 * Features:
 * - Automatic ordering of navigation items
 * - Active state tracking based on current route
 * - Support for collapsed sidebar mode
 *
 * @component
 * @example
 * ```tsx
 * <NavMenu
 *   items={navigationItems}
 *   label="Main navigation"
 *   isCollapsed={false}
 * />
 * ```
 */
export const NavMenu = ({
  items,
  label,
  className = '',
  isCollapsed = false,
  fillActiveIcon = true,
}: NavMenuProps & { isCollapsed?: boolean }) => {
  const { t } = useTranslation('app');
  const currentPath = useRouterState().location.pathname;

  const sortedItems = organizeNavigation(items);

  return (
    <nav aria-label={label} className={className}>
      <ul className="space-y-2">
        {sortedItems.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              label={t(item.labelKey)}
              icon={item.icon}
              isActive={isNavItemCurrent(item, currentPath)}
              fillActiveIcon={fillActiveIcon}
              isCollapsed={isCollapsed}
            />
          </li>
        ))}
      </ul>
    </nav>
  );
};

export default NavMenu;
