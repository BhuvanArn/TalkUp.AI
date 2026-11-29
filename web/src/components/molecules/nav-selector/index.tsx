import { Icon } from '@/components/atoms/icon';

import { NavSelectorProps } from './types';

/**
 * Generic navigation selector component
 *
 * Displays a selectable item with a colored indicator and toggle functionality.
 * Used for switching between contexts like applications.
 *
 * @component
 */
export const NavSelector = ({
  label,
  color,
  isExpanded,
  onToggle,
  isCollapsed,
}: NavSelectorProps) => {
  if (isCollapsed) {
    return (
      // 32x24 hit area (WCAG 2.5.8) around the 32x16 coloured bar; the
      // application name is the accessible name, the title its tooltip.
      <button
        type="button"
        onClick={onToggle}
        className="w-8 h-6 my-1 rounded-button flex items-center justify-center cursor-pointer mx-auto focus-ring"
        title={label}
        aria-label={label}
        aria-expanded={isExpanded}
      >
        <span
          className="w-8 h-4 rounded-button flex items-center justify-center"
          style={{ backgroundColor: `${color}CC` }}
        >
          <Icon
            icon={isExpanded ? 'caret-down' : 'caret-right'}
            size="xs"
            className="text-surface-sidebar"
          />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isExpanded}
      className={`w-full px-3 py-2 rounded-button h-8 flex justify-between items-center transition-colors cursor-pointer focus-ring ${
        isExpanded
          ? 'bg-surface-sidebar-active'
          : 'hover:bg-surface-sidebar-hover'
      }`}
    >
      <div className="flex items-center gap-3">
        <div className="w-4 h-4 relative">
          <div
            className="w-4 h-4 rounded-full"
            style={{
              background: `${color}CC`,
            }}
          />
        </div>
        <span className="text-button-s text-idle">{label}</span>
      </div>
      <div className="w-4 h-4 relative">
        <Icon
          icon={isExpanded ? 'caret-down' : 'caret-right'}
          size="sm"
          color="neutral"
        />
      </div>
    </button>
  );
};
