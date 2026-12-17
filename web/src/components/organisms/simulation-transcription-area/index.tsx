import { Icon } from '@/components/atoms/icon';
import { ThinkingDots } from '@/components/atoms/thinking-dots';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { TranscriptionProps } from './types';

interface TranscriptionAreaProps {
  transcriptions: TranscriptionProps[];
  /** Name shown on the recruiter's turns. */
  recruiterName?: string;
  /** The candidate's answer is in and the recruiter's reply is not. */
  isRecruiterThinking?: boolean;
}

const SimulationTranscriptionArea = ({
  transcriptions,
  recruiterName,
  isRecruiterThinking = false,
}: TranscriptionAreaProps) => {
  const { t } = useTranslation('app');
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Follow the conversation; only the panel scrolls.
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [transcriptions.length, isRecruiterThinking]);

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
              {turn.text}
            </p>
          </li>
        ))}
        {/* The reply takes this place when it arrives. Announced by the room's
            live region, which also works with this panel closed. */}
        {isRecruiterThinking ? (
          <li>
            <p className="text-label-s text-text-weaker">
              {recruiterName ?? t('simulations.speakers.ai')}
            </p>
            <p className="text-body-m text-text-weaker mt-1 flex items-center gap-2">
              <ThinkingDots />
              {t('simulations.transcriptions.thinking')}
            </p>
          </li>
        ) : null}
      </ol>
    </div>
  );
};

export default SimulationTranscriptionArea;
