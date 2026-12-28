import { Button } from '@/components/atoms/button';
import { iconMap } from '@/components/atoms/icon/icon-map';
import { TaliAvatar } from '@/components/atoms/tali-avatar';
import { isContested, isToConfirm } from '@/services/applications/roadmap-path';
import type { RoadmapTopic } from '@/services/applications/types';
import { frenchSpacing } from '@/utils/frenchSpacing';
import { useId } from 'react';
import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';

import { PracticeVerdict } from './practice-verdict';

const CaretIcon = iconMap['caret-down'];
const ReadyIcon = iconMap.check;
const NotReadyIcon = iconMap.undo;

const QUIET =
  'border-border-strong text-text hover:border-accent hover:text-accent hover:bg-background border';

interface RoadmapStepProps {
  topic: RoadmapTopic;
  /** The step to do now: outlined, and the only one with a filled button. */
  current: boolean;
  open: boolean;
  onToggle: () => void;
  onReady: (ready: boolean) => void;
  /** Opens Tali with the step's question, ready to send. */
  onAskTali: () => void;
  /** Said under the title, in view whatever the length of the step. */
  error?: string;
  /** The title's button, to move the focus to this step. */
  toggleRef?: Ref<HTMLButtonElement>;
}

/** The badge of the one stop to do now: a step, or the simulation. */
export const NowBadge = () => {
  const { t } = useTranslation('app');
  return (
    <span className="text-label-s bg-accent-weak text-accent-hover rounded-button px-2 py-0.5">
      {t('roadmap.step.now')}
    </span>
  );
};

/**
 * One step of the preparation path. Closed, it is its title and what sets it
 * apart (to do now, ready, missing from the CV, what the last simulation
 * showed). Open, it says how that simulation went, why the step matters, how
 * to work on it and what the recruiter could ask, then offers to rehearse it
 * with Tali. The full text always shows: nothing is cut.
 */
export const RoadmapStep = ({
  topic,
  current,
  open,
  onToggle,
  onReady,
  onAskTali,
  error,
  toggleRef,
}: RoadmapStepProps) => {
  const { t } = useTranslation('app');
  const id = useId();
  const panelId = `${id}-panel`;
  const titleId = `${id}-title`;
  const { practice } = topic;
  // Ready, but the last simulation went otherwise: the choice is offered
  // beside the verdict, instead of the usual button.
  const contested = isContested(topic);
  // The simulation already proved it: marking it ready is the thing to do,
  // unless the user has said otherwise since.
  const proven = isToConfirm(topic);
  // One filled button per step, and only on the one to do now.
  const taliFirst = current && !contested && !proven;

  return (
    <article
      aria-labelledby={titleId}
      className={`bg-surface-card rounded-card @container border ${
        current ? 'border-accent' : 'border-transparent'
      }`}
    >
      <h3>
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="focus-ring rounded-card flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3.5 text-left sm:px-5"
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <span
              id={titleId}
              className={`text-h6 min-w-0 break-words ${
                topic.ready ? 'text-text-weak' : 'text-text'
              }`}
            >
              {frenchSpacing(topic.title)}
            </span>
            {current && <NowBadge />}
            {topic.ready && (
              <span className="text-body-s text-success-active">
                {t('roadmap.step.ready')}
              </span>
            )}
            {!topic.ready && practice?.verdict === 'solid' && (
              <span className="text-body-s text-success-active">
                {t('roadmap.practice.solidTag')}
              </span>
            )}
            {(contested ||
              (!topic.ready && practice?.verdict === 'to_improve')) && (
              <span className="text-body-s text-warning-active">
                {t('roadmap.practice.toImproveTag')}
              </span>
            )}
            {!topic.ready && !practice && topic.gap && (
              <span className="text-body-s text-text-weak">
                {t('roadmap.step.gap')}
              </span>
            )}
          </span>
          <CaretIcon
            size={16}
            aria-hidden="true"
            className={`text-text-weak mt-1.5 shrink-0 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
      </h3>

      {error && (
        <p role="alert" className="text-body-s text-error px-4 pb-3 sm:px-5">
          {error}
        </p>
      )}

      <div id={panelId} hidden={!open}>
        {open && (
          <div className="flex flex-col gap-5 px-4 pb-5 sm:px-5">
            {practice && (
              <PracticeVerdict practice={practice}>
                {proven && (
                  <p className="text-body-m text-text">
                    {t('roadmap.practice.confirm')}
                  </p>
                )}
                {contested && (
                  <>
                    <p className="text-body-m text-text">
                      {t('roadmap.practice.decide')}
                    </p>
                    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                      <Button
                        color="accent"
                        variant={current ? 'contained' : 'outlined'}
                        className={current ? undefined : 'border'}
                        aria-describedby={titleId}
                        onClick={() => onReady(false)}
                      >
                        {t('roadmap.practice.rework')}
                      </Button>
                      <Button
                        variant="outlined"
                        color="neutral"
                        className={QUIET}
                        aria-describedby={titleId}
                        onClick={() => onReady(true)}
                      >
                        {t('roadmap.practice.keep')}
                      </Button>
                    </div>
                  </>
                )}
              </PracticeVerdict>
            )}
            {topic.rationale && (
              <p className="text-body-m text-text-weak max-w-[68ch]">
                {frenchSpacing(topic.rationale)}
              </p>
            )}
            {(topic.actions.length > 0 || topic.question) && (
              <div className="grid items-start gap-5 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                {topic.actions.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <h4 className="text-body-m text-text font-semibold">
                      {t('roadmap.step.howTo')}
                    </h4>
                    <ul className="text-body-m text-text marker:text-text-weaker flex list-disc flex-col gap-1.5 pl-5">
                      {topic.actions.map((action) => (
                        <li key={action}>{frenchSpacing(action)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {topic.question && (
                  <div className="border-border bg-surface rounded-button flex flex-col gap-2 border p-4">
                    <h4 className="text-body-m text-text font-semibold">
                      {t('roadmap.step.question')}
                    </h4>
                    <p className="text-body-m text-text">
                      {frenchSpacing(topic.question)}
                    </p>
                  </div>
                )}
              </div>
            )}
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Button
                color="accent"
                variant={taliFirst ? 'contained' : 'outlined'}
                className={taliFirst ? undefined : 'border'}
                aria-describedby={titleId}
                onClick={onAskTali}
              >
                <TaliAvatar size={24} />
                {t('roadmap.step.askTali')}
              </Button>
              {!contested && (
                <Button
                  variant={current && proven ? 'contained' : 'outlined'}
                  color={current && proven ? 'accent' : 'neutral'}
                  className={current && proven ? undefined : QUIET}
                  aria-describedby={titleId}
                  onClick={() => onReady(!topic.ready)}
                >
                  {topic.ready ? (
                    <NotReadyIcon size={16} aria-hidden="true" />
                  ) : (
                    <ReadyIcon size={16} aria-hidden="true" />
                  )}
                  {topic.ready
                    ? t('roadmap.step.markNotReady')
                    : t('roadmap.step.markReady')}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  );
};

export default RoadmapStep;
