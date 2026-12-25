import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { TaliAvatar } from '@/components/atoms/tali-avatar';
import type {
  RoadmapTalkingPoint,
  TalkingPointChange,
} from '@/services/applications/types';
import { frenchSpacing } from '@/utils/frenchSpacing';
import { useEffect, useId, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

const UnderstoodIcon = iconMap.check;
const HideIcon = iconMap['eye-slash'];
const ShowIcon = iconMap.eye;
const CaretIcon = iconMap['caret-down'];

interface RoadmapTalkingPointsProps {
  points: RoadmapTalkingPoint[];
  /** Marks a point "Got it" or hidden; the page saves it. */
  onChange: (change: TalkingPointChange) => void;
  /** Opens Tali with a question about the point, ready to send. */
  onAskTali: (point: RoadmapTalkingPoint) => void;
  /** The last change could not be saved. */
  saveFailed?: boolean;
}

/**
 * "Got it", "Hide" and "Show again": the Button atom, 32 px, outlined with the
 * 1 px border of the page's other quiet buttons (Sources).
 */
const ACTION_IDLE =
  'border border-border-strong bg-background text-text-weak hover:border-accent hover:text-accent hover:bg-background';
const ACTION_ON =
  'border border-success-weak bg-success-weaker text-success-active hover:border-success-weak hover:bg-success-weaker hover:text-success-active';

/**
 * "See more", "Show hidden", "Prepare with Tali": text links in the accent,
 * 24 px high at least. Not the Button atom: its sizes pad the label, and these
 * sit flush with the text like links.
 */
const LINK =
  'focus-ring inline-flex min-h-6 cursor-pointer items-center gap-2 rounded-button text-accent-hover dark:text-accent';

/**
 * Talking points under the path (backlog R2, Figma 185:918): the role's
 * responsibilities, each with the candidate's angle on it. A card shows the
 * mission; a click on it or on "See more" opens the angle and "Prepare with
 * Tali". "Got it" ticks a point where it is, so the cards never move under
 * the pointer; "Hide" sets it aside, under "Show hidden", where Tali does not
 * see it either.
 *
 * Renders nothing when there are no points (offer without missions, or a
 * roadmap cached before this field existed).
 */
export const RoadmapTalkingPoints = ({
  points,
  onChange,
  onAskTali,
  saveFailed = false,
}: RoadmapTalkingPointsProps) => {
  const { t } = useTranslation('app');
  const [showHidden, setShowHidden] = useState(false);
  const hiddenListId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // "Hide" and "Show again" take the card, and the focus with it, out of its
  // list: once the list has changed (the page updates it a moment later), the
  // focus goes to "Show hidden", wherever it now is, or to the heading when
  // that link is gone (the last hidden point shown again).
  const hiddenCount = points.filter((point) => point.hidden).length;
  const refocusFrom = useRef<number | null>(null);
  useEffect(() => {
    if (refocusFrom.current === null || refocusFrom.current === hiddenCount) {
      return;
    }
    refocusFrom.current = null;
    (toggleRef.current ?? headingRef.current)?.focus();
  }, [hiddenCount]);

  if (points.length === 0) return null;

  const change = (next: TalkingPointChange) => {
    if (next.hidden !== undefined) refocusFrom.current = hiddenCount;
    onChange(next);
  };

  const visible = points.filter((point) => !point.hidden);
  const hidden = points.filter((point) => point.hidden);
  const meta = [
    visible.length > 0 &&
      t('roadmap.talkingPoints.toBring', { count: visible.length }),
    hidden.length > 0 &&
      t('roadmap.talkingPoints.hiddenCount', { count: hidden.length }),
  ]
    .filter(Boolean)
    .join(' · ');

  const toggleHidden = hidden.length > 0 && (
    <button
      type="button"
      ref={toggleRef}
      className={`${LINK} text-button-m`}
      aria-expanded={showHidden}
      aria-controls={hiddenListId}
      onClick={() => setShowHidden((open) => !open)}
    >
      {showHidden
        ? t('roadmap.talkingPoints.collapseHidden', { count: hidden.length })
        : t('roadmap.talkingPoints.showHidden', { count: hidden.length })}
      <CaretIcon
        size={16}
        aria-hidden="true"
        className={`transition-transform ${showHidden ? 'rotate-180' : ''}`}
      />
    </button>
  );

  return (
    <section
      aria-labelledby="talking-points-heading"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div>
          <h2
            ref={headingRef}
            id="talking-points-heading"
            tabIndex={-1}
            className="text-h5 text-text focus:outline-none"
          >
            {t('roadmap.talkingPoints.title')}
          </h2>
          <p className="text-body-s text-text-weaker mt-1 tabular-nums">
            {meta}
          </p>
          {visible.length > 0 && (
            <p className="text-body-s text-text-weak mt-1 max-w-[34rem]">
              {t('roadmap.talkingPoints.description')}
            </p>
          )}
        </div>
        {visible.length > 0 && toggleHidden}
      </div>

      {saveFailed && (
        <p role="alert" className="text-body-s text-error">
          {t('roadmap.talkingPoints.saveError')}
        </p>
      )}

      {visible.length > 0 ? (
        <ul className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((point) => (
            <TalkingPointCard
              key={point.mission}
              point={point}
              onChange={change}
              onAskTali={onAskTali}
            />
          ))}
        </ul>
      ) : (
        <div className="border-border text-body-m text-text-weak flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-dashed p-6">
          {t('roadmap.talkingPoints.allHidden', { count: hidden.length })}
          {toggleHidden}
        </div>
      )}

      {hidden.length > 0 && (
        <div id={hiddenListId} hidden={!showHidden}>
          {showHidden && (
            <div className="border-border flex flex-col gap-4 border-t pt-4">
              <h3 className="text-label-s text-text-weaker">
                {t('roadmap.talkingPoints.hiddenHeading')}
              </h3>
              <ul className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {hidden.map((point) => (
                  <TalkingPointCard
                    key={point.mission}
                    point={point}
                    onChange={change}
                    onAskTali={onAskTali}
                  />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

function TalkingPointCard({
  point,
  onChange,
  onAskTali,
}: {
  point: RoadmapTalkingPoint;
  onChange: (change: TalkingPointChange) => void;
  onAskTali: (point: RoadmapTalkingPoint) => void;
}) {
  const { t } = useTranslation('app');
  const [open, setOpen] = useState(false);
  const id = useId();
  const titleId = `${id}-title`;
  const detailId = `${id}-detail`;

  // A click anywhere on the card opens or closes it, like "See more", except
  // on its buttons and links, and except when the click ends a selection.
  const onCardClick = (event: MouseEvent<HTMLLIElement>) => {
    if ((event.target as HTMLElement).closest('button, a')) return;
    if (globalThis.getSelection()?.toString()) return;
    setOpen((value) => !value);
  };

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the click only repeats "See more", which keyboards reach.
    <li
      onClick={onCardClick}
      className={`flex cursor-pointer flex-col items-start gap-2 rounded-card border p-5 ${
        point.hidden
          ? 'border-border bg-background border-dashed'
          : 'border-border bg-surface-card'
      }`}
    >
      <h3
        id={titleId}
        className={`text-h6 ${point.hidden ? 'text-text-weaker' : 'text-text'}`}
      >
        {frenchSpacing(point.mission)}
      </h3>

      <div id={detailId} hidden={!open} className="flex flex-col gap-3">
        {open && (
          <>
            <p className="text-body-s text-text-weak">
              {frenchSpacing(point.angle)}
            </p>
            {!point.hidden && (
              <button
                type="button"
                className={`${LINK} text-button-s -ml-0.5`}
                aria-describedby={titleId}
                onClick={() => onAskTali(point)}
              >
                <TaliAvatar size={24} />
                {t('roadmap.talkingPoints.askTali')}
              </button>
            )}
          </>
        )}
      </div>

      <button
        type="button"
        className={`${LINK} text-body-s underline underline-offset-[3px]`}
        aria-expanded={open}
        aria-controls={detailId}
        aria-describedby={titleId}
        onClick={() => setOpen((value) => !value)}
      >
        {open
          ? t('roadmap.talkingPoints.seeLess')
          : t('roadmap.talkingPoints.seeMore')}
      </button>

      <div className="mt-2 flex flex-wrap gap-2">
        {point.hidden ? (
          <Button
            size="sm"
            variant="outlined"
            color="neutral"
            className={ACTION_IDLE}
            aria-describedby={titleId}
            onClick={() => onChange({ mission: point.mission, hidden: false })}
          >
            <ShowIcon size={16} aria-hidden="true" />
            {t('roadmap.talkingPoints.showAgain')}
          </Button>
        ) : (
          <>
            <Button
              size="sm"
              variant="outlined"
              color="neutral"
              className={point.understood ? ACTION_ON : ACTION_IDLE}
              aria-pressed={point.understood}
              aria-describedby={titleId}
              onClick={() =>
                onChange({
                  mission: point.mission,
                  understood: !point.understood,
                })
              }
            >
              <UnderstoodIcon size={14} aria-hidden="true" />
              {t('roadmap.talkingPoints.understood')}
            </Button>
            <Button
              size="sm"
              variant="outlined"
              color="neutral"
              className={ACTION_IDLE}
              aria-describedby={titleId}
              onClick={() => onChange({ mission: point.mission, hidden: true })}
            >
              <HideIcon size={16} aria-hidden="true" />
              {t('roadmap.talkingPoints.hide')}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

export default RoadmapTalkingPoints;
