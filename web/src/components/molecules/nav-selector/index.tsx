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
  statusClassName,
  statusLabel,
  isExpanded,
  onToggle,
  isCollapsed,
}: NavSelectorProps) => {
  // A comma keeps the status from being read as a second word of the name.
  const accessibleName = statusLabel ? `${label}, ${statusLabel}` : label;

  if (isCollapsed) {
    return (
      // 32x24 hit area (WCAG 2.5.8) around the 32x16 status-coloured bar;
      // the name and status are the accessible name, the title its tooltip.
      <button
        type="button"
        onClick={onToggle}
        className="w-8 h-6 my-1 rounded-button flex items-center justify-center cursor-pointer mx-auto focus-ring"
        title={accessibleName}
        aria-label={accessibleName}
        aria-expanded={isExpanded}
      >
        <span
          className={`w-8 h-4 rounded-button flex items-center justify-center transition-colors ${statusClassName}`}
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
      className={`w-full px-3 py-2 rounded-button h-8 flex items-center gap-3 transition-colors cursor-pointer focus-ring ${
        isExpanded
          ? 'bg-surface-sidebar-active'
          : 'hover:bg-surface-sidebar-hover'
      }`}
      aria-label={statusLabel ? accessibleName : undefined}
    >
      <span
        aria-hidden="true"
        className={`w-4 h-4 shrink-0 rounded-full ${statusClassName}`}
      />
      <span
        className="min-w-0 flex-1 truncate text-left text-button-s text-idle"
        title={label}
      >
        {label}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {statusLabel ? (
          <span className="text-label-s text-weaker">{statusLabel}</span>
        ) : null}
        <Icon
          icon={isExpanded ? 'caret-down' : 'caret-right'}
          size="sm"
          color="neutral"
        />
      </span>
    </button>
  );
};
