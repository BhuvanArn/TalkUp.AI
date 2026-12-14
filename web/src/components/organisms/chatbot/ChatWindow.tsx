import { Button } from '@/components/atoms/button';
import { Icon } from '@/components/atoms/icon';
import { TALI_NAME, TaliAvatar } from '@/components/atoms/tali-avatar';
import { ChatMessage } from '@/components/molecules/chatbot/ChatMessage';
import { TaliAddMenu } from '@/components/organisms/tali/TaliAddMenu';
import { TaliAssistantMessage } from '@/components/organisms/tali/TaliAssistantMessage';
import { TaliComposer } from '@/components/organisms/tali/TaliComposer';
import {
  type TaliChip,
  TaliContextRow,
} from '@/components/organisms/tali/TaliContextRow';
import { TaliConversationList } from '@/components/organisms/tali/TaliConversationList';
import { TaliResume } from '@/components/organisms/tali/TaliResume';
import { useLocale } from '@/hooks/i18n/useLocale';
import {
  type TaliNotice,
  isLocalTaliMessage,
} from '@/hooks/tali/useTaliStream';
import type { TaliWelcome } from '@/hooks/ui/useTaliWelcome';
import { taliErrorKey } from '@/services/tali/errors';
import type {
  TaliContextItem,
  TaliContextSource,
  TaliMessage,
} from '@/services/tali/types';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

/**
 * ChatWindow
 *
 * The content of Tali's panel (ChatWidget holds the panel itself): a quiet
 * header (avatar, name, role, close), the conversation,
 * and the message field. With no message yet it shows the welcome screen
 * (backlog G6, piste B): who Tali is, one line on what it does, and three
 * suggestions built from the user's data that drop into the field. Below,
 * « Tali lit » shows what Tali answers from (the application of the page, as a
 * removable chip), above the field card (piste B of `tali-fenetre`). « + » in
 * the card opens « Ajouter » above it (piste A of `tali-ajouter`), to add the
 * CV or an application's documents to « Tali lit ».
 *
 * The conversation stays pinned to its bottom while it was there: as an answer
 * streams in, and as the field grows and takes height from it. Scrolled up to
 * read, it stays where the user left it.
 *
 * Conversations (piste C of `tali-historique`): the welcome offers to continue
 * the last three, « Nouvelle conversation » in the header brings the welcome
 * back, and « Tout l'historique » opens the history in place of the
 * conversation. An answer goes on while another conversation is on screen;
 * sending waits for it everywhere, and Stop shows where it is written.
 */

/** Where Tali is in its conversations, and how to move between them. */
export interface TaliNavigation {
  /** What the panel shows: a conversation (or the welcome), or the history */
  view: 'chat' | 'history';
  /** The conversation on screen, or the welcome (null) */
  conversationId: string | null;
  /** The conversation Tali is answering in, if any */
  streamingId: string | null;
  /** The conversation on screen is still loading */
  loading: boolean;
  /** The conversation on screen could not be loaded (not a 404) */
  loadFailed: boolean;
  /** Loads the conversation on screen again */
  onReload: () => void;
  onNew: () => void;
  onOpen: (conversationId: string) => void;
  onShowHistory: () => void;
  onBack: () => void;
  onDeleted: (conversationId: string | 'all') => void;
}

const formatTime = (iso: string, intlLocale: string) =>
  new Date(iso).toLocaleTimeString(intlLocale, {
    hour: '2-digit',
    minute: '2-digit',
  });

// Within this distance of the bottom, the conversation counts as at the bottom.
const BOTTOM_SLACK = 4;

interface ChatWindowProps {
  /** Whether the panel is open: Tali greets and moves only then */
  isOpen: boolean;
  /** The conversation, oldest first (from the query cache) */
  messages: TaliMessage[];
  /** Current value of the input */
  inputValue: string;
  /** Callback fired on input change */
  onInputChange: (value: string) => void;
  /** Callback fired when the user sends a message */
  onSend: () => void;
  /** Stops the answer being written */
  onStop: () => void;
  /** Réessayer: answers the last question again */
  onRetry: () => void;
  /** Closes the window */
  onClose: () => void;
  /** Puts a welcome suggestion in the field, without sending it */
  onPickSuggestion: (text: string) => void;
  /** « Tali lit »: the page's application, then the documents added */
  chips: TaliChip[];
  /** Removes a chip of « Tali lit » */
  onRemoveChip: (key: string) => void;
  /** « Ajouter »: what « Tali lit » sends, its limit, and how to change it */
  sources: {
    selected: TaliContextItem[];
    max: number;
    /** More than `max` elements: sending waits until some are removed */
    over?: boolean;
    onToggle: (source: TaliContextSource, on: boolean) => void;
  };
  /** Welcome suggestions and grounding, from useTaliWelcome */
  welcome: TaliWelcome;
  /** When true, Tali is answering: sending is blocked, Stop is offered */
  isStreaming?: boolean;
  /** A request refused before Tali answered */
  notice?: TaliNotice | null;
  /** Ref forwarded to the text input so the widget can focus it on open */
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** Conversations: the welcome, one conversation, or the history */
  nav: TaliNavigation;
}

const Welcome = ({
  welcome,
  onPick,
  isOpen,
  nav,
}: {
  welcome: TaliWelcome;
  onPick: (text: string) => void;
  isOpen: boolean;
  nav: TaliNavigation;
}) => {
  const { t } = useTranslation('app');
  // Tali smiles once the panel is open: the change is the greeting. The panel
  // stays mounted while closed, so the smile resets on each opening.
  const [smile, setSmile] = useState(false);
  useEffect(() => {
    if (!isOpen) {
      setSmile(false);
      return;
    }
    const id = setTimeout(() => setSmile(true), 200);
    return () => clearTimeout(id);
  }, [isOpen]);

  return (
    <div className="mt-auto flex flex-col items-start">
      <TaliAvatar size={56} state={smile ? 'sourire' : 'repos'} />
      <h2 className="mt-4 mb-1 font-display text-h5 text-text">
        {t('chat.welcome.title')}
      </h2>
      <p className="text-body-m text-text-weaker">{t('chat.welcome.line')}</p>
      {welcome.label && (
        <p className="mt-6 mb-2 text-body-s font-semibold text-text-weak">
          {welcome.label}
        </p>
      )}
      {/* While the applications load, no suggestion yet: they would swap
          under the pointer. */}
      <ul
        className={`flex w-full flex-col gap-2 ${welcome.label ? '' : 'mt-6'}`}
        aria-label={t('chat.welcome.suggestions')}
        aria-busy={welcome.loading || undefined}
      >
        {welcome.suggestions.map((s) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => onPick(s)}
              className="focus-ring w-full min-h-10 rounded-button border border-border-strong bg-background px-3 py-2 text-left text-body-m font-medium text-text cursor-pointer hover:border-accent hover:bg-accent-weaker"
            >
              {s}
            </button>
          </li>
        ))}
      </ul>
      <TaliResume
        enabled={isOpen}
        streamingId={nav.streamingId}
        onOpen={nav.onOpen}
        onShowAll={nav.onShowHistory}
      />
    </div>
  );
};

export const ChatWindow = ({
  isOpen,
  messages,
  inputValue,
  onInputChange,
  onSend,
  onStop,
  onRetry,
  onClose,
  onPickSuggestion,
  chips,
  onRemoveChip,
  sources,
  welcome,
  isStreaming = false,
  notice,
  inputRef,
  nav,
}: ChatWindowProps) => {
  const { t } = useTranslation(['app', 'common']);
  const { intlLocale } = useLocale();
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);

  // A `tool` message is a read of the answer before it (the server stores
  // them after their answer): it belongs to that answer, not to the thread.
  const entries: { message: TaliMessage; reads: TaliMessage[] }[] = [];
  for (const message of messages) {
    if (message.role === 'tool') {
      const owner = entries[entries.length - 1];
      if (owner?.message.role === 'assistant') owner.reads.push(message);
      continue;
    }
    entries.push({ message, reads: [] });
  }
  const shown = entries.map((e) => e.message);
  const last = shown[shown.length - 1];

  // « Ajouter »: open until Escape, Tab or a click elsewhere.
  const [addOpen, setAddOpen] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const ownFieldRef = useRef<HTMLTextAreaElement | null>(null);
  const fieldRef = inputRef ?? ownFieldRef;
  const menuId = useId();
  // Says why sending waits, past the limit of « Tali lit ».
  const overId = useId();
  const closeAdd = useCallback(
    (focus: 'trigger' | 'field' | 'none') => {
      setAddOpen(false);
      if (focus === 'trigger') addRef.current?.focus();
      else if (focus === 'field') fieldRef.current?.focus();
    },
    [fieldRef],
  );
  // The panel closes or shows the history: the menu goes with it.
  useEffect(() => {
    if (!isOpen || nav.view === 'history') setAddOpen(false);
  }, [isOpen, nav.view]);

  const toBottom = () => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  // Focus follows the view: the history opens on its way back, and the way
  // back lands in the field.
  const backRef = useRef<HTMLButtonElement>(null);
  const historyOpen = nav.view === 'history';
  useEffect(() => {
    if (historyOpen) backRef.current?.focus({ preventScroll: true });
  }, [historyOpen]);

  // Pinned to the bottom while it was there: the conversation grows as an
  // answer streams, and its box shrinks as the field grows. The observer runs
  // after layout and before paint, so the last line never shows under the
  // field, even for a frame. The history replaces the scroll area: back from
  // it, the new one is observed.
  useEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (atBottom.current) toBottom();
    });
    observer.observe(scroller);
    observer.observe(content);
    return () => observer.disconnect();
  }, [historyOpen]);

  // A new message (the user's question, a new answer), another conversation
  // or the way back from the history bring the bottom back.
  useLayoutEffect(() => {
    atBottom.current = true;
    toBottom();
  }, [shown.length, nav.conversationId, historyOpen]);

  const isEmpty = shown.length === 0;
  const isWelcome = isEmpty && !nav.conversationId;
  // Stop sits where the answer is written; elsewhere, sending just waits.
  const stopHere = isStreaming && nav.streamingId === nav.conversationId;
  // Tali looks at what it is busy with: the text it writes, or the field once
  // a question waits there.
  const gaze = isStreaming ? 'text' : inputValue.trim() ? 'field' : 'person';

  return (
    <div className="flex h-full flex-col">
      {historyOpen ? (
        <>
          <div className="flex h-14 shrink-0 items-center gap-2 pr-2 pl-2">
            <Button
              ref={backRef}
              type="button"
              variant="text"
              color="neutral"
              size="sm"
              squared
              onClick={nav.onBack}
              aria-label={t('chat.history.back')}
              title={t('chat.history.back')}
              className="max-sm:h-10 max-sm:w-10"
            >
              <Icon icon="arrow-left" size="sm" color="inherit" />
            </Button>
            <h2 className="flex-1 font-display text-body-l font-semibold text-text">
              {t('chat.history.title')}
            </h2>
            <Button
              type="button"
              variant="text"
              color="neutral"
              size="sm"
              squared
              onClick={onClose}
              aria-label={t('chat.close')}
              className="max-sm:h-10 max-sm:w-10"
            >
              <Icon icon="caret-double-right" size="sm" color="inherit" />
            </Button>
          </div>
          <TaliConversationList
            currentId={nav.conversationId}
            streamingId={nav.streamingId}
            onOpen={nav.onOpen}
            onStop={onStop}
            onNew={nav.onNew}
            onDeleted={nav.onDeleted}
          />
        </>
      ) : (
        <>
          <div className="flex h-14 shrink-0 items-center gap-3 pl-4 pr-2">
            <TaliAvatar size={32} gaze={gaze} idle={isOpen} />
            <div className="flex-1 min-w-0">
              <p className="font-display text-body-l font-semibold leading-tight text-text">
                {TALI_NAME}
              </p>
              <p className="text-body-s text-text-weaker">
                {t('chat.window.role')}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {/* Not on the welcome: it is already a new conversation. */}
              {!isWelcome && (
                <Button
                  type="button"
                  variant="text"
                  color="neutral"
                  size="sm"
                  squared
                  onClick={nav.onNew}
                  aria-label={t('chat.history.newConversation')}
                  title={t('chat.history.newConversation')}
                  className="max-sm:h-10 max-sm:w-10"
                >
                  <Icon icon="compose" size="sm" color="inherit" />
                </Button>
              )}
              <Button
                type="button"
                variant="text"
                color="neutral"
                size="sm"
                squared
                onClick={onClose}
                aria-label={t('chat.close')}
                className="max-sm:h-10 max-sm:w-10"
              >
                <Icon icon="caret-double-right" size="sm" color="inherit" />
              </Button>
            </div>
          </div>

          <div
            ref={scrollRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              atBottom.current =
                el.scrollHeight - el.scrollTop - el.clientHeight <=
                BOTTOM_SLACK;
            }}
            className="flex flex-1 flex-col overflow-y-auto"
          >
            <div ref={contentRef} className="flex grow flex-col p-4">
              {/* The welcome is not conversation: it stays out of the live log, so
            its suggestions are not read out as they appear. */}
              {isWelcome && (
                <Welcome
                  welcome={welcome}
                  onPick={onPickSuggestion}
                  isOpen={isOpen}
                  nav={nav}
                />
              )}
              <div
                role="log"
                aria-live="polite"
                aria-label={t('chat.window.messages')}
                aria-busy={nav.loading || undefined}
                className={`flex flex-col gap-4 ${isEmpty ? '' : 'mt-auto'}`}
              >
                {entries.map(({ message: msg, reads }) =>
                  msg.role === 'user' ? (
                    <ChatMessage
                      key={msg.localKey ?? msg.messageId}
                      message={msg.content}
                      timestamp={formatTime(msg.createdAt, intlLocale)}
                    />
                  ) : (
                    <TaliAssistantMessage
                      key={msg.localKey ?? msg.messageId}
                      message={msg}
                      reads={reads}
                      timestamp={formatTime(msg.createdAt, intlLocale)}
                      // Only the last answer can be asked again, once it has
                      // ended, and only if the server has it: one stopped
                      // before it started may not exist there.
                      onRetry={
                        msg === last &&
                        !isStreaming &&
                        msg.status !== 'streaming' &&
                        !isLocalTaliMessage(msg)
                          ? onRetry
                          : undefined
                      }
                    />
                  ),
                )}
              </div>
              {nav.loadFailed && (
                <div
                  role="alert"
                  className="mt-auto flex items-center gap-2.5 text-body-s"
                >
                  <Icon
                    icon="warning"
                    size="sm"
                    color="inherit"
                    className="text-error"
                  />
                  <span className="flex-1 text-text-weaker">
                    {t('chat.history.loadError')}
                  </span>
                  <button
                    type="button"
                    onClick={nav.onReload}
                    className="focus-ring min-h-6 cursor-pointer rounded-button font-semibold text-text-link hover:underline"
                  >
                    {t('common:actions.retry')}
                  </button>
                </div>
              )}
              {notice && (
                <p role="alert" className="mt-4 text-body-s text-error">
                  {t(taliErrorKey(notice.code, notice.action))}
                </p>
              )}
            </div>
          </div>

          <div className="relative shrink-0 px-4 pt-3 pb-4">
            {addOpen && (
              <TaliAddMenu
                id={menuId}
                selected={sources.selected}
                max={sources.max}
                onToggle={sources.onToggle}
                onClose={closeAdd}
                triggerRef={addRef}
              />
            )}
            <TaliContextRow
              chips={chips}
              onRemove={onRemoveChip}
              notice={
                sources.over
                  ? {
                      id: overId,
                      text: t('chat.context.over', { max: sources.max }),
                    }
                  : undefined
              }
            />
            <TaliComposer
              value={inputValue}
              onChange={onInputChange}
              onSend={onSend}
              // Sending also waits for the conversation to load.
              isLoading={isStreaming || nav.loading || nav.loadFailed}
              onStop={stopHere ? onStop : undefined}
              blockedBy={sources.over ? overId : undefined}
              inputRef={fieldRef}
              add={{
                open: addOpen,
                onToggle: () => setAddOpen((o) => !o),
                menuId,
                ref: addRef,
              }}
            />
          </div>
        </>
      )}
    </div>
  );
};
