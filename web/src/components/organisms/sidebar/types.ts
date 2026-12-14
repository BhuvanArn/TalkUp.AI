/**
 * Props for the Sidebar component.
 */
export interface SidebarProps {
  /** Whether the sidebar is collapsed */
  isCollapsed: boolean;
  /** Function to set the collapsed state */
  setIsCollapsed: (collapsed: boolean) => void;
  /** Offers "Ask Tali": only where the shell mounts Tali's panel */
  askTali?: boolean;
  /**
   * Whether the page sits in its bordered window (Tali open): the window's
   * own border then separates it from the nav.
   */
  framed?: boolean;
  /** Out of reach while Tali lies over the page (below `lg`) */
  inert?: boolean;
}

/**
 * Props for the Navigation component
 */
export interface NavigationProps {
  isCollapsed?: boolean;
}
