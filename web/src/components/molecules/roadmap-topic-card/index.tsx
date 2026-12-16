import { useDismiss } from '@/hooks/ui/useDismiss';
import type { RoadmapTopic } from '@/services/applications/types';
import type { ParseKeys } from 'i18next';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface RoadmapTopicCardProps {
  /** 1-based position of this topic on the timeline. */
  step: number;
  topic: RoadmapTopic;
}

// HIGH -> error, MED -> warning (there is no `warn` token), LOW -> success.
// `-active` text shades keep the small labels above 4.5:1 on their weak
// backgrounds in both themes (the base status tokens fall short). Also used by
// the landing roadmap mock, so the two stay in sync.
export const PRIORITY_STYLES: Record<RoadmapTopic['priority'], string> = {
  HIGH: 'bg-error-weak text-error-active',
  MED: 'bg-warning-weak text-warning-active',
  LOW: 'bg-success-weak text-success-active',
};

/**
 * One step card of the roadmap path: a white card on the grey track (Figma
 * R1). Token-only styling. Width is driven by the path column; the card fills
 * it. The rationale is clamped to a few lines so the cards of one row keep a
 * bounded, even height. When the text is actually clamped, the card becomes a
 * button that opens a popover with the full title + rationale, so nothing is
 * permanently hidden.
 */
const PRIORITY_LABEL_KEYS = {
  HIGH: 'roadmap.priority.high',
  MED: 'roadmap.priority.med',
  LOW: 'roadmap.priority.low',
} as const satisfies Record<RoadmapTopic['priority'], ParseKeys<'app'>>;

export const RoadmapTopicCard = ({ step, topic }: RoadmapTopicCardProps) => {
  const { t } = useTranslation(['app', 'common']);
  const rationaleRef = useRef<HTMLParagraphElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [isTruncated, setIsTruncated] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  const isOpenRef = useRef(isOpen);
  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  // A block is clamped when its rendered content is taller/wider than the box.
  // Measured again whenever the card resizes: below lg its width follows the
  // window, so a resize or a sidebar toggle can clamp or unclamp the text.
  useLayoutEffect(() => {
    const clamped = (el: HTMLElement | null) =>
      !!el && el.scrollHeight > el.clientHeight + 1;
    const measure = () => {
      // While the details are open the card is display:none and would measure
      // as unclamped; keep the last reading.
      if (isOpenRef.current) return;
      setIsTruncated(
        clamped(rationaleRef.current) || clamped(titleRef.current),
      );
    };
    measure();
    const article = articleRef.current;
    if (!article || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(article);
    return () => observer.disconnect();
  }, [topic.title, topic.rationale]);

  // The card goes `inert` while the popover is open, which drops focus to
  // <body>. Hand it to the panel on open and take it back on close so keyboard
  // users stay on this card.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen) {
      panelRef.current?.focus();
    } else if (wasOpen.current && document.activeElement === document.body) {
      articleRef.current?.focus();
    }
    wasOpen.current = isOpen;
  }, [isOpen]);

  // Close the popover on outside-click or Escape.
  useDismiss(rootRef, isOpen, () => setIsOpen(false));

  const priorityChip = (
    <span
      className={`text-label-s rounded-full px-2 py-0.5 ${PRIORITY_STYLES[topic.priority]}`}
    >
      {t(PRIORITY_LABEL_KEYS[topic.priority])}
    </span>
  );

  return (
    <div ref={rootRef} className="relative h-full w-full">
      <article
        ref={articleRef}
        className={`bg-surface-card rounded-card flex h-full w-full flex-col gap-2 border border-transparent p-4 ${
          isTruncated
            ? 'hover:border-accent cursor-pointer transition-colors'
            : ''
        } ${isOpen ? 'hidden' : ''}`}
        aria-hidden={isOpen}
        // While the details are open they replace the card, so it must not be
        // focusable.
        inert={isOpen ? true : undefined}
        onClick={isTruncated ? () => setIsOpen((v) => !v) : undefined}
        role={isTruncated ? 'button' : undefined}
        tabIndex={isTruncated ? 0 : undefined}
        aria-expanded={isTruncated ? isOpen : undefined}
        aria-controls={isTruncated && isOpen ? panelId : undefined}
        onKeyDown={
          isTruncated
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsOpen((v) => !v);
                }
              }
            : undefined
        }
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-label-s text-text-weaker">
            {t('roadmap.topic.step', { step })}
          </p>
          {priorityChip}
        </div>
        <h3 ref={titleRef} className="text-h6 text-text line-clamp-2">
          {topic.title}
        </h3>
        <p
          ref={rationaleRef}
          className="text-body-s text-text-weak line-clamp-3"
        >
          {topic.rationale}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          {topic.gap ? (
            <p className="text-body-s text-error">{t('roadmap.topic.gap')}</p>
          ) : (
            <span />
          )}
          {isTruncated && (
            <span className="text-body-s text-accent-hover">
              {t('roadmap.topic.readMore')}
            </span>
          )}
        </div>
      </article>

      {isOpen && (
        <div
          id={panelId}
          ref={panelRef}
          tabIndex={-1}
          role="region"
          aria-label={t('roadmap.topic.details', { title: topic.title })}
          className="bg-surface-card border-border rounded-card flex h-full w-full flex-col gap-2 border p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-label-s text-text-weaker">
              {t('roadmap.topic.step', { step })}
            </p>
            {priorityChip}
          </div>
          <h3 className="text-h6 text-text">{topic.title}</h3>
          <p className="text-body-s text-text-weak">{topic.rationale}</p>
          {topic.gap && (
            <p className="text-body-s text-error">{t('roadmap.topic.gap')}</p>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="text-body-s text-accent self-start pt-1"
          >
            {t('common:actions.close')}
          </button>
        </div>
      )}
    </div>
  );
};

export default RoadmapTopicCard;
