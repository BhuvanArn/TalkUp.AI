import { cn } from '@/utils/cn';

const DELAYS = ['', '[animation-delay:200ms]', '[animation-delay:400ms]'];

/**
 * Three dots that pulse while the recruiter prepares a reply. Decorative: the
 * text next to them says what is happening. They hold still when the user
 * asks for reduced motion.
 */
export function ThinkingDots({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex gap-1', className)} aria-hidden="true">
      {DELAYS.map((delay) => (
        <span
          key={delay || 'first'}
          className={cn(
            'size-1.5 rounded-full bg-current motion-safe:animate-pulse',
            delay,
          )}
        />
      ))}
    </span>
  );
}

export default ThinkingDots;
