import { Icon } from '@/components/atoms/icon';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useTaliConversations } from '@/services/tali/hooks';
import { formatHistoryWhen } from '@/utils/taliHistory';
import { useTranslation } from 'react-i18next';

// How many conversations the welcome offers to continue.
const RESUME_COUNT = 3;

interface TaliResumeProps {
  /** Whether Tali's panel is open: the conversations load only then */
  enabled: boolean;
  /** The conversation Tali is answering in, if any: its row says so */
  streamingId?: string | null;
  /** Opens a conversation */
  onOpen: (conversationId: string) => void;
  /** Opens the whole history */
  onShowAll: () => void;
}

/**
 * TaliResume
 *
 * « Reprendre une conversation » on Tali's welcome (piste C of
 * `tali-historique`): the three most recent conversations, under the
 * suggestions, and « Tout l'historique ». Rows, not buttons like the
 * suggestions: they open a conversation instead of filling the field. With no
 * conversation yet, the section is not there.
 *
 * @example
 * <TaliResume enabled={isOpen} onOpen={open} onShowAll={showHistory} />
 */
export const TaliResume = ({
  enabled,
  streamingId,
  onOpen,
  onShowAll,
}: TaliResumeProps) => {
  const { t } = useTranslation(['app', 'common']);
  const { intlLocale } = useLocale();
  const { data, isPending, isError, refetch } = useTaliConversations({
    enabled,
  });

  const items = (data ?? []).slice(0, RESUME_COUNT);
  if (!isPending && !isError && !items.length) return null;

  const now = new Date();

  return (
    <section aria-labelledby="tali-resume-title" className="mt-6 w-full">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3
          id="tali-resume-title"
          className="text-body-s font-semibold text-text-weak"
        >
          {t('chat.history.resume.label')}
        </h3>
        {!isPending && !isError && (
          <button
            type="button"
            onClick={onShowAll}
            className="focus-ring min-h-6 cursor-pointer rounded-button text-body-s font-semibold text-text-link hover:underline"
          >
            {t('chat.history.resume.all')}
          </button>
        )}
      </div>
      {isPending ? (
        <ul aria-busy="true" className="flex flex-col">
          {[70, 85, 60].map((width) => (
            <li
              key={width}
              className="flex min-h-10 items-center border-t border-border px-2 last:border-b"
            >
              <span
                className="block h-2.5 rounded bg-surface-raised"
                style={{ width: `${width}%` }}
              />
            </li>
          ))}
        </ul>
      ) : isError ? (
        <div
          role="alert"
          className="flex min-h-10 items-center gap-2.5 border-y border-border px-2"
        >
          <Icon
            icon="warning"
            size="sm"
            color="inherit"
            className="text-error"
          />
          <span className="flex-1 text-body-s text-text-weaker">
            {t('chat.history.resume.error')}
          </span>
          <button
            type="button"
            onClick={() => refetch()}
            className="focus-ring min-h-6 cursor-pointer rounded-button text-body-s font-semibold text-text-link hover:underline"
          >
            {t('common:actions.retry')}
          </button>
        </div>
      ) : (
        <ul className="flex flex-col">
          {items.map((c) => (
            <li
              key={c.conversationId}
              className="border-t border-border last:border-b"
            >
              <button
                type="button"
                onClick={() => onOpen(c.conversationId)}
                className="focus-ring flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-button px-2 text-left hover:bg-surface-sidebar-hover sm:min-h-10"
              >
                <Icon
                  icon="conversation"
                  size="sm"
                  color="inherit"
                  className="shrink-0 text-text-weak"
                />
                <span className="min-w-0 flex-1 truncate text-body-m text-text">
                  {c.title}
                </span>
                <span className="shrink-0 text-body-s text-text-weaker">
                  {c.conversationId === streamingId
                    ? t('chat.history.answering')
                    : formatHistoryWhen(c.lastActivityAt, now, intlLocale)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
