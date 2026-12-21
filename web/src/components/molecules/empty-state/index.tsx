import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { Illustration } from '@/components/atoms/illustration';

import { EmptyStateProps } from './types';

/**
 * EmptyState component — displays a centered empty-state UI with an illustration, title,
 * description and an optional action button.
 *
 * @param props : EmptyStateProps - Component props
 *
 * @remarks
 * - Content is centered both vertically and horizontally and constrained for readable line length.
 * - When `actionLabel` and `onAction` are present, a contained accent Button with a "plus" icon is displayed. With
 *   `actionCreates` false it is outlined and has no icon: an action that only changes the view (showing everything
 *   again after a filter) must not look like a creation.
 *
 * @returns A React element representing the empty state.
 *
 * @example
 * <EmptyState
 *   illustration="note"
 *   title="No items"
 *   description="You don't have any items yet. Create your first item to get started."
 *   actionLabel="Create item"
 *   onAction={() => openCreateModal()}
 * />
 */
export const EmptyState = ({
  illustration,
  title,
  description,
  actionLabel,
  onAction,
  actionCreates = true,
  action,
  headingLevel = 2,
}: EmptyStateProps) => {
  const Heading = `h${headingLevel}` as const;

  return (
    <div className="flex flex-col items-center justify-center min-h-full py-8 md:py-16 px-4">
      <div className="mb-6">
        <Illustration name={illustration} />
      </div>
      <Heading className="text-h2 text-text-idle font-semibold mb-2 text-center">
        {title}
      </Heading>
      <p className="text-body-m text-text-weaker mb-6 text-center max-w-md">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button
          variant={actionCreates ? 'contained' : 'outlined'}
          color={actionCreates ? 'accent' : 'neutral'}
          onClick={onAction}
        >
          {actionCreates && <Icon icon="plus" />}
          {actionLabel}
        </Button>
      )}
      {action}
    </div>
  );
};
