import { Avatar } from '@/components/atoms/avatar';
import { Icon } from '@/components/atoms/icon';
import LanguageSwitcher from '@/components/molecules/language-switcher';
import { useTheme } from '@/contexts/ThemeContext';
import { useLogout } from '@/hooks/auth/useLogout';
import { fetchMyProfile } from '@/services/users/http';
import { cn } from '@/utils/cn';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmModal } from '../confirm-modal';
import { AppVersionItem } from './app-version-item';
import { UserProfileSwitcherProps } from './types';

const DOCUMENTATION_URL =
  import.meta.env.VITE_DOCUMENTATION_URL ?? 'https://talkupai.online';

const menuPanelClass =
  'min-w-[220px] rounded-xl border border-border bg-surface-raised p-1 shadow-lg ring-1 ring-black/5';

const menuItemClass =
  'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-body-s font-medium text-text transition-colors hover:bg-surface-sidebar-hover focus-ring';

// Shared by the compact theme and language buttons of the menu's bottom row.
const menuIconButtonClass =
  'h-9 rounded-lg text-text transition-colors hover:bg-surface-sidebar-hover focus-ring cursor-pointer';
// Falls back to the live brand accent token so the avatar follows the active
// view (blue normally, emerald in the organization view). A user's explicit
// avatarAccentColor still overrides it.
const DEFAULT_AVATAR_COLOR = 'var(--color-accent)';

function getDisplayName(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
  username: string | null | undefined,
  fallback: string,
) {
  const fullName = [firstName?.trim(), lastName?.trim()]
    .filter(Boolean)
    .join(' ');
  return fullName || username?.trim() || fallback;
}

function namesFromUsername(username?: string | null): {
  first: string;
  last: string;
} {
  const parts = (username ?? '').split(/[.\s_]+/).filter(Boolean);
  if (parts.length === 0) {
    return { first: '', last: '' };
  }
  const cap = (s: string) =>
    s.length ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
  if (parts.length === 1) {
    return { first: cap(parts[0]), last: '' };
  }
  return {
    first: cap(parts[0]),
    last: parts.slice(1).map(cap).join(' '),
  };
}

/**
 * UserProfileSwitcher
 *
 * A small user profile UI component that toggles between a compact (collapsed) and expanded view
 * and provides a logout confirmation flow.
 *
 * Behavior:
 * - When isCollapsed is true, the component renders a centered avatar and a menu icon button.
 * - When isCollapsed is false, the whole profile row (avatar, name, email, menu icon) is one
 *   button that toggles the account menu; Log out still uses a confirmation modal.
 * - Opening the confirmation modal sets internal state; confirming invokes the logout() function
 *   obtained from useLogout() and closes the modal; cancelling simply closes the modal.
 *
 * Accessibility:
 * - The avatar image includes descriptive alt text ("User Avatar"). Consumers should ensure that
 *   IconAction and ConfirmModal expose appropriate keyboard and ARIA support (focusable button,
 *   aria-label/aria-haspopup for the action, role/aria-modal for the dialog, etc.).
 *
 * Props:
 * @param isCollapsed - boolean flag that controls layout:
 *                       - true: render avatar-only, centered
 *                       - false: render avatar + user name + user email + caret action
 *
 * Side effects:
 * - Uses the useLogout hook to perform the actual logout when the user confirms in the modal.
 *
 * Styling / layout:
 * - Uses flex layout with fixed height (h-8) and avatar size (w-8 h-8), with border and rounded
 *   appearance; assumes surrounding design system classes (e.g. Tailwind utilities).
 *
 * Implementation notes:
 * - Current implementation contains hard-coded user display values (name, email, avatar src).
 *   For production use, pass user data via props or context rather than hard-coding.
 *
 * Example:
 * <UserProfileSwitcher isCollapsed={false} />
 */
export const UserProfileSwitcher = ({
  isCollapsed,
  placement = 'up',
  menuTop,
}: UserProfileSwitcherProps) => {
  const { t } = useTranslation(['app', 'common']);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const { logout } = useLogout();
  const { theme, toggleTheme } = useTheme();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { data: profile } = useQuery({
    queryKey: ['user-profile'],
    queryFn: fetchMyProfile,
    staleTime: Infinity,
  });

  const displayName = getDisplayName(
    profile?.firstName,
    profile?.lastName,
    profile?.username,
    t('userMenu.defaultName'),
  );
  const guessedNames = namesFromUsername(profile?.username);
  const resolvedFirstName =
    (profile?.firstName ?? '').trim() || guessedNames.first;
  const resolvedLastName =
    (profile?.lastName ?? '').trim() || guessedNames.last;
  const displayEmail = profile?.email ?? t('userMenu.noEmail');
  const avatarSrc = profile?.profilePicture ?? undefined;
  const avatarColor = profile?.avatarAccentColor ?? DEFAULT_AVATAR_COLOR;
  // A user-picked colour is a literal hex in both themes (white initials);
  // the default follows the theme accent, which turns pastel in dark.
  const avatarTextClass = profile?.avatarAccentColor
    ? 'text-on-media'
    : 'text-on-accent';
  const initials =
    (resolvedFirstName.charAt(0) || '').toUpperCase() +
    (resolvedLastName.charAt(0) || '').toUpperCase();

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const toggleMenu = useCallback(() => setMenuOpen((open) => !open), []);

  useEffect(() => {
    if (!menuOpen) return;

    const onDocMouseDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const openDocumentation = () => {
    window.open(DOCUMENTATION_URL, '_blank', 'noopener,noreferrer');
    closeMenu();
  };

  return (
    <div
      ref={rootRef}
      className={cn(
        'relative z-20',
        placement === 'down'
          ? 'flex'
          : isCollapsed
            ? 'flex flex-col items-center gap-1'
            : 'flex w-full min-h-10 items-stretch',
      )}
    >
      {isCollapsed || placement === 'down' ? (
        // The avatar alone opens the menu: in the icon rail, and in the
        // phone's top bar where the button is a 44 px target.
        <button
          ref={triggerRef}
          type="button"
          className={cn(
            'flex cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-surface-sidebar-hover focus-ring',
            placement === 'down' ? 'size-11' : 'size-8',
          )}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label={t('userMenu.open', { name: displayName })}
          onClick={toggleMenu}
        >
          <Avatar
            src={avatarSrc}
            alt=""
            fallback={initials}
            size="sm"
            className={`!h-8 !w-8 !border border-border font-semibold ${avatarTextClass}`}
            style={{ backgroundColor: avatarColor }}
          />
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          className="flex w-full min-w-0 items-center justify-between gap-2 rounded-lg py-0.5 pl-0.5 pr-1 text-left transition-colors hover:bg-surface-sidebar-hover focus-ring cursor-pointer"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label={t('userMenu.open', { name: displayName })}
          onClick={toggleMenu}
        >
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <Avatar
              src={avatarSrc}
              alt=""
              fallback={initials}
              size="sm"
              className={`!h-8 !w-8 shrink-0 !border border-border font-semibold ${avatarTextClass}`}
              style={{ backgroundColor: avatarColor }}
            />
            <span className="min-w-0 flex flex-col text-left">
              <span className="truncate text-body-s text-idle">
                {displayName}
              </span>
              <span className="truncate text-body-s text-text-weakest">
                {displayEmail}
              </span>
            </span>
          </span>
          <Icon
            icon="more-vert"
            size="sm"
            color="neutral"
            className="pointer-events-none shrink-0"
            aria-hidden
          />
        </button>
      )}

      {menuOpen && (
        <div
          className={cn(
            'absolute z-[200]',
            placement === 'down'
              ? 'top-full right-0 mt-1 w-[min(20rem,calc(100vw-1rem))]'
              : isCollapsed
                ? // From the rail's left edge: centred on a 64 px rail, the
                  // panel would start off screen.
                  'bottom-full left-0 mb-1'
                : 'bottom-full right-0 mb-1',
          )}
        >
          <div className={menuPanelClass}>
            {menuTop && (
              <>
                {/* A tap on one of its controls (the organization switch, the
                    banner's link) also closes the menu. Closing the banner
                    (`data-dismiss`) does not: the banner goes, and focus,
                    which would fall to the page with it, moves to the
                    first item. With nothing left to show (`empty`), the area
                    and its separator go too. */}
                {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- delegates from its buttons and links, which are focusable */}
                <div
                  className="peer flex flex-col gap-1 p-1 empty:hidden"
                  onClick={(event) => {
                    const target = event.target as Element;
                    if (target.closest('[data-dismiss]')) {
                      requestAnimationFrame(() =>
                        rootRef.current
                          ?.querySelector<HTMLElement>('[role="menuitem"]')
                          ?.focus(),
                      );
                    } else if (target.closest('a, button')) {
                      closeMenu();
                    }
                  }}
                >
                  {menuTop}
                </div>
                <hr className="my-1 border-border peer-empty:hidden" />
              </>
            )}
            <div role="menu" aria-label={t('userMenu.label')}>
              <Link
                to="/profile"
                className={menuItemClass}
                role="menuitem"
                onClick={closeMenu}
              >
                <Icon
                  icon="profile"
                  size="sm"
                  color="neutral"
                  className="shrink-0"
                />
                {t('userMenu.profile')}
              </Link>
              <button
                type="button"
                role="menuitem"
                className={menuItemClass}
                onClick={openDocumentation}
              >
                <Icon
                  icon="documentation"
                  size="sm"
                  color="neutral"
                  className="shrink-0"
                />
                {t('userMenu.documentation')}
              </button>
              <Link
                to="/about"
                className={menuItemClass}
                role="menuitem"
                onClick={closeMenu}
              >
                <Icon
                  icon="chat"
                  size="sm"
                  color="neutral"
                  className="shrink-0"
                />
                {t('userMenu.helpCenter')}
              </Link>

              <hr className="my-1 border-border" />

              <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    role="menuitem"
                    className={cn(
                      menuIconButtonClass,
                      'flex w-9 items-center justify-center',
                    )}
                    aria-label={
                      theme === 'light'
                        ? t('userMenu.darkTheme')
                        : t('userMenu.lightTheme')
                    }
                    onClick={() => toggleTheme()}
                  >
                    <Icon
                      icon={theme === 'light' ? 'moon' : 'sun'}
                      size="sm"
                      color="neutral"
                    />
                  </button>
                  <LanguageSwitcher
                    unstyled
                    role="menuitem"
                    className={cn(
                      menuIconButtonClass,
                      'flex items-center px-2 text-body-s font-medium',
                    )}
                  />
                </div>
                <button
                  type="button"
                  role="menuitem"
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-body-s font-medium text-error transition-colors hover:bg-error-weaker/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-error focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
                  onClick={() => {
                    closeMenu();
                    // The menu item goes away: the dialog gives the focus back
                    // to the menu's button.
                    triggerRef.current?.focus();
                    setShowLogoutModal(true);
                  }}
                >
                  <span>{t('userMenu.logout')}</span>
                  <Icon
                    icon="power"
                    size="sm"
                    color="error"
                    className="shrink-0"
                  />
                </button>
              </div>

              <hr className="my-1 border-border" />

              <AppVersionItem />
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={showLogoutModal}
        title={t('userMenu.logoutModal.title')}
        message={t('userMenu.logoutModal.message')}
        confirmLabel={t('userMenu.logoutModal.confirm')}
        cancelLabel={t('common:actions.cancel')}
        icon="warning"
        onConfirm={() => {
          logout();
          setShowLogoutModal(false);
        }}
        onCancel={() => setShowLogoutModal(false)}
      />
    </div>
  );
};
