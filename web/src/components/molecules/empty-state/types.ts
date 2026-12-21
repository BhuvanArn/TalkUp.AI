import type { IllustrationName } from '@/components/atoms/illustration';
import type { ReactNode } from 'react';

/**
 * @interface EmptyStateProps
 * @property {IllustrationName} illustration - Drawing above the title. A filter that finds nothing takes its own drawing ('note-search'), not the one of a first visit.
 * @property {string} title - Required main heading text shown in the empty state.
 * @property {string} description - Required descriptive text that explains the empty state or guides the user.
 * @property {string} [actionLabel] - Optional label for a primary action (e.g., "Create", "Retry"); if present, it indicates an actionable affordance.
 * @property {() => void} [onAction] - Optional callback invoked when the action is triggered; typically provided when actionLabel is supplied.
 * @property {boolean} [actionCreates] - Whether the action creates something (default true): an accent button with a "plus" icon; false gives an outlined button.
 * @property {ReactNode} [action] - Optional action rendered as given, for what a callback button cannot express (a link).
 * @property {1 | 2 | 3} [headingLevel] - Level of the title heading; 1 when the empty state is the whole page.
 */
export interface EmptyStateProps {
  illustration: IllustrationName;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionCreates?: boolean;
  action?: ReactNode;
  headingLevel?: 1 | 2 | 3;
}
