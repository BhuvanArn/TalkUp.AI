import NavMenu from '@/components/molecules/nav-menu';
import { navigationContexts } from '@/config/navigation-contexts';
import { useNavigation } from '@/contexts/NavigationContext';

import { NavigationProps } from './types';

/**
 * Root navigation section
 *
 * Shows the main navigation items: Applications, Calendar, Notes
 * In collapsed mode, shows icon-only squared buttons
 */
export const RootNavigation = ({ isCollapsed = false }: NavigationProps) => {
  const rootContext = navigationContexts['root'];
  const rootItems = rootContext ? rootContext.items : [];
  // Inside an application the current page is its sub-page (Roadmap,
  // Simulations…), filled in the application menu: Applications keeps only
  // its pill, so a single icon says where you are.
  const { contextType } = useNavigation();

  return (
    <div>
      <NavMenu
        items={rootItems}
        isCollapsed={isCollapsed}
        fillActiveIcon={contextType !== 'application'}
      />
    </div>
  );
};
