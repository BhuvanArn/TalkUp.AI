import { Icon } from '@/components/atoms/icon';
import Logo from '@/components/molecules/logo';
import { UserProfileSwitcher } from '@/components/molecules/user-profile-switcher';
import { NewsBanner } from '@/components/organisms/sidebar/NewsBanner';
import { OrgViewFlip } from '@/components/organisms/sidebar/OrgViewFlip';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigation } from '@/contexts/NavigationContext';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MobileSearch } from './MobileSearch';

/**
 * The phone's top bar (backlog M1): logo, search, avatar. The avatar opens the
 * account menu, which also holds what the sidebar showed besides navigation:
 * the "New" banner and, for org managers, the organization switch.
 */
export const MobileTopBar = ({ inert = false }: { inert?: boolean }) => {
  const { t } = useTranslation('app');
  const { isAuthenticated } = useAuth();
  const { contextType } = useNavigation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [bannerVisible, setBannerVisible] = useState(true);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  // Search finds applications: the organization view has none.
  const withSearch = isAuthenticated && contextType !== 'organization';

  return (
    <header
      inert={inert}
      className="flex h-14 shrink-0 items-center gap-1 border-b border-border bg-surface-sidebar pr-2 pl-4"
    >
      <Link
        to="/"
        className="focus-ring mr-auto flex items-center rounded-button"
      >
        <Logo variant="line" color="accent" />
      </Link>

      {withSearch && (
        <button
          ref={searchButtonRef}
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label={t('mobileNav.search.open')}
          aria-haspopup="dialog"
          className="focus-ring flex size-11 cursor-pointer items-center justify-center rounded-button text-idle hover:bg-surface-sidebar-hover"
        >
          <Icon icon="search" size="md" />
        </button>
      )}

      {isAuthenticated && (
        <UserProfileSwitcher
          isCollapsed={false}
          placement="down"
          menuTop={
            <>
              <OrgViewFlip />
              {bannerVisible && (
                <NewsBanner onDismiss={() => setBannerVisible(false)} />
              )}
            </>
          }
        />
      )}

      {searchOpen && (
        <MobileSearch
          onClose={() => {
            setSearchOpen(false);
            searchButtonRef.current?.focus();
          }}
        />
      )}
    </header>
  );
};
