import { iconMap } from '@/components/atoms/icon/icon-map';
import { RoadmapTopicCard } from '@/components/molecules/roadmap-topic-card';
import { useLocale } from '@/hooks/i18n/useLocale';
import type { Roadmap } from '@/services/applications/types';
import { format, isValid } from 'date-fns';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const ScrollHintIcon = iconMap['arrow-right'];

interface RoadmapTimelineProps {
  roadmap: Roadmap;
  /** ISO string or null — drives the goal card's date line only. */
  interviewAt: string | null;
  /** The page action bar, shown in a white band at the bottom of the track. */
  actions?: ReactNode;
}

/** A numbered (or ✓) dot on the rail. */
const RailDot = ({
  goal = false,
  children,
}: {
  goal?: boolean;
  children: ReactNode;
}) => (
  <span
    aria-hidden="true"
    data-rail-dot
    className={`text-label-s relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-semibold ${
      goal
        ? 'border-success bg-success-weak text-success border-2'
        : 'bg-accent text-on-accent'
    }`}
  >
    {children}
  </span>
);

/**
 * Preparation path (Figma R1): one straight line of white step cards on a grey
 * track, ending on a "Ready for the interview" card. On `lg+` the steps sit in
 * a single row: a numbered dot above each card, joined by a line; with more
 * steps than fit (the roadmap has 3 to 8) the row scrolls sideways and a fade +
 * chevron say so. Below `lg` it is a vertical list with the dots in a gutter.
 * The action bar sits in a white band inside the track, under the steps.
 * Token-only: every color theme-flips.
 */
export const RoadmapTimeline = ({
  roadmap,
  interviewAt,
  actions,
}: RoadmapTimelineProps) => {
  const { t } = useTranslation('app');
  const { dateFnsLocale } = useLocale();
  // An unparsable date falls back to the "set the date" line: format() would
  // throw a RangeError and take the whole page down.
  const interviewDate = interviewAt ? new Date(interviewAt) : null;
  const goalDate =
    interviewDate && isValid(interviewDate)
      ? t('roadmap.timeline.goalDate', {
          date: format(interviewDate, 'd MMM yyyy', { locale: dateFnsLocale }),
        })
      : t('roadmap.timeline.goalNoDate');

  // Scroll affordance: a right-edge fade + chevron while the row can still
  // scroll right. The chevron sits on the dots' line, measured from a dot.
  const scrollerRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLOListElement>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [railCenterY, setRailCenterY] = useState<number | null>(null);

  const syncScrollHint = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    // 2px slack so sub-pixel rounding at the end doesn't leave the hint stuck on.
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    const dot = railRef.current?.querySelector<HTMLElement>('[data-rail-dot]');
    if (dot) {
      const dotRect = dot.getBoundingClientRect();
      const frameTop = el.getBoundingClientRect().top;
      setRailCenterY(dotRect.top - frameTop + dotRect.height / 2);
    }
  }, []);

  useLayoutEffect(() => {
    syncScrollHint();
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncScrollHint);
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncScrollHint, roadmap.topics.length]);

  return (
    <div className="bg-surface-raised rounded-card flex flex-col gap-6 p-4 lg:p-6">
      <div className="relative">
        <div
          ref={scrollerRef}
          onScroll={syncScrollHint}
          className="lg:overflow-x-auto"
        >
          <ol
            ref={railRef}
            data-testid="roadmap-timeline"
            className="flex flex-col gap-3 lg:grid lg:auto-cols-[minmax(14.5rem,1fr)] lg:grid-flow-col lg:gap-4"
          >
            {roadmap.topics.map((topic, index) => (
              <RailStep
                key={`${index}-${topic.title}`}
                dot={<RailDot>{index + 1}</RailDot>}
              >
                <RoadmapTopicCard step={index + 1} topic={topic} />
              </RailStep>
            ))}
            <RailStep last dot={<RailDot goal>✓</RailDot>}>
              <div className="border-success-weak bg-success-weaker rounded-card flex flex-col gap-1 self-start border p-4">
                <p className="text-button-l text-success-active font-semibold">
                  {t('roadmap.timeline.goalTitle')}
                </p>
                <p className="text-body-s text-text-weak">{goalDate}</p>
              </div>
            </RailStep>
          </ol>
        </div>

        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 right-0 hidden w-24 transition-opacity duration-300 lg:block ${
            canScrollRight ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background:
              'linear-gradient(to left, var(--color-surface-raised) 25%, transparent)', // design-ok: scroll-hint fade onto the track, not decoration
          }}
        />
        {railCenterY !== null && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute right-0 hidden -translate-y-1/2 transition-opacity duration-300 lg:block ${
              canScrollRight ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ top: `${railCenterY}px` }}
          >
            <span className="border-border bg-background text-accent flex h-8 w-8 motion-safe:animate-[scroll-nudge_1.2s_ease-in-out_infinite] items-center justify-center rounded-full border">
              <ScrollHintIcon size={16} />
            </span>
          </div>
        )}
      </div>

      {actions && (
        <div className="bg-surface-card rounded-card px-4 py-4">{actions}</div>
      )}
    </div>
  );
};

/**
 * One stop of the path, its payload rendered once. Desktop: a 2-row grid, the
 * dot (with the line to the next stop) above the card. Mobile: the dot in a
 * left gutter with a vertical line down to the next stop, the card beside it.
 */
const RailStep = ({
  dot,
  last = false,
  children,
}: {
  dot: ReactNode;
  last?: boolean;
  children: ReactNode;
}) => (
  <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-3 lg:grid-cols-1 lg:grid-rows-[2rem_auto] lg:gap-4">
    <div className="relative flex items-start lg:items-center">
      {dot}
      {!last && (
        <span
          aria-hidden="true"
          className="bg-border-input absolute top-8 -bottom-3 left-[15px] w-0.5 lg:top-1/2 lg:bottom-auto lg:left-10 lg:-right-4 lg:h-0.5 lg:w-auto lg:-translate-y-1/2"
        />
      )}
    </div>
    {children}
  </li>
);

export default RoadmapTimeline;
