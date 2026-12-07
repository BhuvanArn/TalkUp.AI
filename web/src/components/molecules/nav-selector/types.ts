/**
 * Props for the NavSelector component.
 *
 * Provides the pieces of data and callbacks required to render and control
 * a navigation selector that can expand/collapse.
 *
 * @property label - The visible label or title for the selector (used for display and accessibility).
 * @property statusClassName - Background token class for the status mark (`bg-status-sent`, `bg-warning`, `bg-success`, `bg-error`).
 * @property statusLabel - Status word, pinned to the chevron so it does not read as part of the name. Omitted on callers that have no status.
 * @property isExpanded - True when the selector is currently expanded; false when collapsed.
 * @property onToggle - Function invoked to toggle the expanded/collapsed state (no arguments).
 * @property isCollapsed - Optional explicit collapsed state; when present, can be used to override or indicate
 *                         a forced collapsed appearance separate from isExpanded.
 */
export interface NavSelectorProps {
  label: string;
  statusClassName: string;
  statusLabel?: string;
  isExpanded: boolean;
  onToggle: () => void;
  isCollapsed?: boolean;
}
