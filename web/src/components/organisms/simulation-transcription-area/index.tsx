import { Icon } from '@/components/atoms/icon';
import type { WordReveal } from '@/hooks/simulation/useWordReveal';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import RevealingText from './revealing-text';
import { TranscriptionProps } from './types';

/** Within this distance of the bottom, the panel keeps following the voice. */
const FOLLOW_THRESHOLD_PX = 48;

interface TranscriptionAreaProps {
  transcriptions: TranscriptionProps[];
  /** Name shown on the recruiter's turns. */
  recruiterName?: string;
  /** The recruiter's last turn while she speaks it, word by word. */
  reveal?: WordReveal | null;
}

const SimulationTranscriptionArea = ({
  transcriptions,
  recruiterName,
  reveal = null,
}: TranscriptionAreaProps) => {
  const { t } = useTranslation('app');
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Follow the conversation; only the panel scrolls.
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [transcriptions.length]);

  const shown = reveal?.shown ?? 0;
  useEffect(() => {
    // Keep the spoken words in view, unless the user scrolled up to reread.
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const fromBottom =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    if (fromBottom <= FOLLOW_THRESHOLD_PX) {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }, [shown]);

  const lastIndex = transcriptions.length - 1;

  if (transcriptions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
        <div className="bg-surface-raised rounded-full p-4">
          <Icon icon="conversation" size="lg" className="text-text-weaker" />
        </div>
        <p className="text-body-m text-text-weaker max-w-xs">
          {t('simulations.transcriptions.empty')}
        </p>
      </div>
    );
  }

  return (
    <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto">
      <ol className="flex flex-col gap-4 p-4">
        {transcriptions.map((turn, index) => (
          <li key={index}>
            <p className="text-label-s text-text-weaker">
              {turn.isIA
                ? (recruiterName ?? t('simulations.speakers.ai'))
                : t('simulations.speakers.you')}
            </p>
            {/* The interview is held in French whatever the UI language. */}
            <p lang="fr" className="text-body-m text-text mt-1">
              {index === lastIndex &&
              turn.isIA &&
              reveal?.text === turn.text ? (
                <RevealingText reveal={reveal} />
              ) : (
                turn.text
              )}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
};

export default SimulationTranscriptionArea;
