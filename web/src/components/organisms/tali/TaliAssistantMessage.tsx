import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { TaliAvatar } from '@/components/atoms/tali-avatar';
import { TaliActionReceipts } from '@/components/organisms/tali/TaliActionReceipts';
import { taliErrorKey } from '@/services/tali/errors';
import {
  type TaliToolLabel,
  taliReads,
  taliToolLabel,
} from '@/services/tali/labels';
import type { TaliMessage } from '@/services/tali/types';
import {
  isInternalPath,
  renderTaliMarkdown,
  splitStreamingMarkdown,
  taliAnswerClipboardHtml,
  taliAnswerText,
} from '@/utils/taliMarkdown';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

// How long the copy button says the answer was copied.
const COPIED_MS = 2000;
// « D'après… » names this many reads, then « and 2 others ».
const NAMED_READS = 4;

interface TaliAssistantMessageProps {
  message: TaliMessage;
  /** Formatted time of the answer */
  timestamp?: string;
  /** Réessayer: only on the last answer, once it has ended */
  onRetry?: () => void;
  /** The `tool` messages that follow the answer: what Tali read for it */
  reads?: TaliMessage[];
  /** The conversation on screen: its receipts' Confirm, Cancel and Undo */
  conversationId?: string | null;
}

/**
 * TaliAssistantMessage
 *
 * One answer of Tali (piste B of `tali-fenetre`, with the card of A): no
 * bubble, the avatar beside the text, Copy and Try again below. The text is
 * Markdown, sanitised (`utils/taliMarkdown.ts`); while it streams, the
 * finished paragraphs are rendered and the one being written stays plain
 * text. Before the first word, Tali talks and says it is writing.
 *
 * Tali's reads (status of piste B of `tali-ajouter`): while it reads with its
 * tools, one line says what it reads (« Lecture de votre CV… ») until the
 * text that follows. Once the answer has ended, one sentence above Copy names
 * what it read (« D'après la candidature Qonto et vos notes Qonto. »), and a
 * line per read that failed. Only the tools' reads: the chips added by hand
 * stay in « Tali lit ».
 *
 * What the answer changed (lot 7): its receipts, under the text
 * (`TaliActionReceipts`).
 *
 * @example
 * <TaliAssistantMessage message={answer} timestamp="14:02" onRetry={regenerate} />
 */
export const TaliAssistantMessage = ({
  message,
  timestamp,
  onRetry,
  reads = [],
  conversationId = null,
}: TaliAssistantMessageProps) => {
  const { t } = useTranslation('app');
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const streaming = message.status === 'streaming';
  const { content } = message;

  const { html, tail } = useMemo(() => {
    if (!streaming) return { html: renderTaliMarkdown(content), tail: '' };
    const { done, tail: rest } = splitStreamingMarkdown(content);
    return { html: done ? renderTaliMarkdown(done) : '', tail: rest };
  }, [content, streaming]);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(id);
  }, [copied]);

  const reading =
    streaming && message.reading
      ? taliToolLabel(message.reading.labelKey, message.reading.labelParams)
      : undefined;
  const readingText = reading
    ? t(`chat.tools.${reading.id}.reading`, reading.params)
    : undefined;

  if (streaming && !content) {
    return (
      // No own live region: this sits inside ChatWindow's role="log", which
      // reads the line out each time it changes.
      <div className="flex items-center gap-2">
        <TaliAvatar size={24} state="parle" />
        <span className="text-body-s text-text-weaker">
          {readingText ?? t('chat.typing')}
        </span>
      </div>
    );
  }

  const noun = (l: TaliToolLabel) => t(`chat.tools.${l.id}.noun`, l.params);
  const { read, failed } = streaming
    ? { read: [], failed: [] }
    : taliReads(reads);
  const named = read.slice(0, NAMED_READS).map(noun);
  if (read.length > NAMED_READS) {
    named.push(t('chat.tools.others', { count: read.length - NAMED_READS }));
  }
  const basedOn = named.length
    ? // i18next's `list` formatter joins them in the language's way.
      t('chat.tools.basedOn', { list: named })
    : undefined;

  // Copies what the answer shows, never its Markdown: an external link's
  // address stays out of the clipboard as it stays off the screen. Plain text
  // and HTML together, so a mail or a document keeps the formatting. The
  // ClipboardItem is built before any await (Safari wants it in the click).
  const copy = async () => {
    const text = taliAnswerText(html);
    const { clipboard } = navigator;
    try {
      if (typeof ClipboardItem === 'undefined' || !clipboard.write) {
        throw new Error('No rich clipboard');
      }
      await clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob(
            [taliAnswerClipboardHtml(html, window.location.origin)],
            { type: 'text/html' },
          ),
        }),
      ]);
      setCopied(true);
    } catch {
      try {
        await clipboard.writeText(text);
        setCopied(true);
      } catch {
        // Clipboard refused (permissions, insecure context): nothing to undo.
      }
    }
  };

  return (
    <div className="grid grid-cols-[24px_1fr] items-start gap-2">
      <TaliAvatar size={24} state={streaming ? 'parle' : 'repos'} />
      <div className="flex min-w-0 flex-col gap-1">
        {html && (
          // Internal links go through the router instead of reloading the
          // app. The HTML is sanitised: only app paths stay links.
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the click only reroutes the links inside, which keep their own keyboard behaviour.
          <div
            className="tali-answer"
            onClick={(e) => {
              const link = (e.target as Element).closest('a');
              const href = link?.getAttribute('href');
              if (!href || !isInternalPath(href)) return;
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) {
                return;
              }
              e.preventDefault();
              router.history.push(href);
            }}
            // Sanitised by renderTaliMarkdown (DOMPurify, closed tag list).
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
        {tail && (
          <p className="text-body-m whitespace-pre-wrap text-text">{tail}</p>
        )}
        {readingText && (
          <p className="text-body-s text-text-weaker">{readingText}</p>
        )}
        {!!message.actions?.length && (
          <div className="mt-2">
            <TaliActionReceipts
              actions={message.actions}
              conversationId={conversationId}
            />
          </div>
        )}
        {message.status === 'stopped' && (
          <p className="text-body-s text-text-weaker">
            {t('chat.answer.stopped')}
          </p>
        )}
        {message.status === 'error' && (
          <p className="text-body-s text-error">
            {t(taliErrorKey(message.errorCode))}
          </p>
        )}
        {basedOn && (
          <p className="flex gap-1.5 text-body-s text-text-weaker">
            <Icon
              icon="check"
              size="sm"
              color="inherit"
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
            />
            <span>{basedOn}</span>
          </p>
        )}
        {failed.map((l) => (
          <p
            key={`${l.id}:${JSON.stringify(l.params)}`}
            className="flex gap-1.5 text-body-s text-text-weaker"
          >
            <Icon
              icon="warning"
              size="sm"
              color="inherit"
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-error"
            />
            <span>{t('chat.tools.failed', { what: noun(l) })}</span>
          </p>
        ))}
        {!streaming && (
          <div className="-ml-1.5 flex items-center gap-0.5">
            {content && (
              <Button
                type="button"
                variant="text"
                color="neutral"
                size="sm"
                squared
                onClick={copy}
                aria-label={t(
                  copied ? 'chat.answer.copied' : 'chat.answer.copy',
                )}
                title={t(copied ? 'chat.answer.copied' : 'chat.answer.copy')}
                className="h-7 w-7"
              >
                <Icon
                  icon={copied ? 'copied' : 'copy'}
                  size="sm"
                  color="inherit"
                />
              </Button>
            )}
            {onRetry && (
              <Button
                type="button"
                variant="text"
                color="neutral"
                size="sm"
                squared
                onClick={onRetry}
                aria-label={t('chat.answer.retry')}
                title={t('chat.answer.retry')}
                className="h-7 w-7"
              >
                <Icon icon="retry" size="sm" color="inherit" />
              </Button>
            )}
            {timestamp && (
              <span className="ml-1.5 text-body-s text-text-weaker">
                {timestamp}
              </span>
            )}
          </div>
        )}
        {copied && (
          <span className="sr-only" role="status">
            {t('chat.answer.copied')}
          </span>
        )}
      </div>
    </div>
  );
};
