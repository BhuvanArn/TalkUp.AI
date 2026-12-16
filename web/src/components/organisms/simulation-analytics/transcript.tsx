import { Button } from '@/components/atoms/button';
import {
  type RecruiterPersonaId,
  getRecruiterPersona,
} from '@/config/recruiter-personas';
import { useInterview } from '@/services/ai/hooks';
import { useTranslation } from 'react-i18next';

export function Transcript({
  interviewId,
  personaId,
}: {
  interviewId: string;
  personaId: RecruiterPersonaId;
}) {
  const { t } = useTranslation(['app', 'common']);
  const { data, isLoading, isError, refetch } = useInterview(interviewId);

  if (isLoading) {
    return (
      <p role="status" className="text-body-m text-text-weaker">
        {t('simulationAnalytics.transcript.loading')}
      </p>
    );
  }
  if (isError || !data) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-body-m text-error">
          {t('simulationAnalytics.transcript.error')}
        </p>
        <Button color="accent" size="sm" onClick={() => void refetch()}>
          {t('common:actions.retry')}
        </Button>
      </div>
    );
  }
  if (data.transcripts.length === 0) {
    return (
      <p className="text-body-m text-text-weaker">
        {t('simulationAnalytics.transcript.empty')}
      </p>
    );
  }

  const onlyUser = data.transcripts.every((line) => line.who_stated === 'user');
  return (
    <div className="border-border bg-background rounded-card flex flex-col gap-4 border px-5 py-4">
      {onlyUser && (
        <p className="text-body-s text-text-weaker">
          {t('simulationAnalytics.transcript.onlyYou')}
        </p>
      )}
      <ol className="flex flex-col gap-4">
        {data.transcripts.map((line) => (
          <li key={line.transcript_id}>
            <p className="text-body-s-strong text-text-weaker">
              {line.who_stated === 'user'
                ? t('simulationAnalytics.transcript.you')
                : getRecruiterPersona(personaId).name}
            </p>
            <p className="text-body-l text-text [overflow-wrap:anywhere]">
              {line.content}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
