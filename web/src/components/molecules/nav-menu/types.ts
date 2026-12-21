import { NavItem } from '@/types/navigation';

/**
 * Props for the NavMenu component
 */
export interface NavMenuProps {
  /** Navigation items to render */
  items: NavItem[];
  /** Additional CSS classes */
  className?: string;
  /**
   * Fill the active item's icon (default). False when the current page is a
   * sub-page shown in another menu, so only that one reads as "you are here".
   */
  fillActiveIcon?: boolean;
}
