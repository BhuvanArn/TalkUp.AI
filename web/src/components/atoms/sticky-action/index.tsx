import { cn } from '@/utils/cn';
import type { ReactNode } from 'react';

/**
 * Holds a page's main action. Below `lg` it stays at the bottom of the screen
 * while the page scrolls; from `lg` it takes its place in the layout. Its parent
 * must be a flex column with `px-4` and no bottom padding below `lg`.
 */
export function StickyAction({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-sticky-action
      className={cn(
        'max-lg:border-border max-lg:bg-background max-lg:sticky max-lg:bottom-0 max-lg:z-10 max-lg:-mx-4 max-lg:mt-auto max-lg:border-t max-lg:px-4 max-lg:pt-3 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        className,
      )}
    >
      {children}
    </div>
  );
}
