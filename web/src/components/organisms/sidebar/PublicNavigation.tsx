import NavMenu from '@/components/molecules/nav-menu';
import { navigationContexts } from '@/config/navigation-contexts';
import { useTranslation } from 'react-i18next';

import { NavigationProps } from './types';

/**
 * Public navigation section
 *
 * Shows navigation items for unauthenticated users: Home, About, Login, Register
 */
export const PublicNavigation = ({ isCollapsed = false }: NavigationProps) => {
  const { t } = useTranslation('app');
  const publicContext = navigationContexts['public'];
  const items = publicContext ? publicContext.items : [];

  return (
    <div className="flex flex-col gap-2">
      <NavMenu
        items={items}
        label={t('mobileNav.label')}
        isCollapsed={isCollapsed}
      />
    </div>
  );
};
