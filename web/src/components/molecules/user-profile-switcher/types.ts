import type { ReactNode } from 'react';

/**
 * Props for the UserProfileSwitcher component.
 * @interface UserProfileSwitcherProps
 *
 * @property {boolean} isCollapsed - Indicates if the profile switcher is in a collapsed state.
 */
export interface UserProfileSwitcherProps {
  isCollapsed: boolean;
  /**
   * Where the menu opens. `up` (default): above the profile, at the foot of
   * the sidebar. `down`: below an avatar-only button, in the phone's top bar.
   */
  placement?: 'up' | 'down';
  /** Shown at the top of the menu panel, outside the menu items: the phone
   * puts the sidebar's banner and organization switch there (backlog M1). */
  menuTop?: ReactNode;
}
