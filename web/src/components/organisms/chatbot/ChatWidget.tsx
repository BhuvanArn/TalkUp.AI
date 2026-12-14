import { TALI_NAME } from '@/components/atoms/tali-avatar';
import {
  ChatWindow,
  type TaliNavigation,
} from '@/components/organisms/chatbot/ChatWindow';
import {
  SOURCE_ICONS,
  sameItem,
  sourceCompany,
} from '@/components/organisms/tali/TaliAddMenu';
import type { TaliChip } from '@/components/organisms/tali/TaliContextRow';
import { useTaliStream } from '@/hooks/tali/useTaliStream';
import { useChatContext } from '@/hooks/ui/useChatContext';
import { useTaliWelcome } from '@/hooks/ui/useTaliWelcome';
import { TALI_CONTEXT_MAX, toTaliContext } from '@/services/tali/context';
import { useTaliConversation } from '@/services/tali/hooks';
import { taliSourceKind } from '@/services/tali/labels';
import type { TaliContextItem, TaliContextSource } from '@/services/tali/types';
import useTaliStore, {
  TALI_PANEL_ID,
  TALI_TRIGGER_ID,
} from '@/stores/useTaliStore';
import { isAxiosError } from 'axios';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const itemOf = (source: TaliContextSource): TaliContextItem => ({
  kind: source.kind,
  ...(source.id ? { id: source.id } : {}),
});
const keyOf = (item: TaliContextItem) => `${item.kind}:${item.id ?? ''}`;

/**
 * ChatWidget
 *
 * Tali, the interview coach, mounted app-wide for signed-in users (backlog
 * G2). From 1024 px it is the right-hand column of the app shell, which pushes
 * the page aside instead of covering it; below that it slides over the page,
 * full screen on a phone. "Ask Tali" in the nav opens it (G1).
 *
 * The panel stays mounted while closed, hidden, so the conversation and the
 * field keep their content between two openings. The conversation lives on
 * the server (`/tali`): its messages come from the query cache, which the
 * answer stream fills as it arrives (`useTaliStream`).
 *
 * « Tali lit » holds what the page designates and the documents added with
 * « + », six elements at most; the added ones stay for the next questions of
 * the conversation, and go with a new one.
 */
export const ChatWidget = () => {
  const { t } = useTranslation('app');
  const isOpen = useTaliStore((s) => s.isOpen);
  const close = useTaliStore((s) => s.close);
  const conversationId = useTaliStore((s) => s.conversationId);
  const setConversationId = useTaliStore((s) => s.setConversationId);
  const inputValue = useTaliStore((s) => s.draft);
  const setInputValue = useTaliStore((s) => s.setDraft);
  // The page the widget is on right now — sent as grounding context so the
  // assistant can answer about what the user is looking at.
  const pageContext = useChatContext();
  const [scopeRemoved, setScopeRemoved] = useState(false);
  const welcome = useTaliWelcome(pageContext, {
    enabled: isOpen,
    scopeRemoved,
  });

  const inputRef = useRef<HTMLTextAreaElement>(null);
  // The documents added with « + », in the order they were added.
  const [added, setAdded] = useState<TaliContextSource[]>([]);

  // A different application on screen brings its chip back.
  const scopeId = welcome.candidateId ?? pageContext?.applicationId;
  useEffect(() => {
    setScopeRemoved(false);
  }, [scopeId]);

  // The server could not read the application of the chip (deleted, or no
  // longer the user's): the chip goes, as if removed by hand.
  // An added document the server could not read goes the same way.
  const onContextSkipped = useCallback(
    (item: TaliContextItem) => {
      if (
        item.kind === 'application' &&
        item.id === welcome.scope?.applicationId
      )
        setScopeRemoved(true);
      setAdded((list) => list.filter((s) => !sameItem(itemOf(s), item)));
    },
    [welcome.scope?.applicationId],
  );

  // What is sent: the page's elements, then the added ones, each once.
  const selected = useMemo(() => {
    const list: TaliContextItem[] = [];
    for (const item of [
      ...toTaliContext(welcome.context),
      ...added.map(itemOf),
    ])
      if (!list.some((i) => sameItem(i, item))) list.push(item);
    return list;
  }, [welcome.context, added]);

  const scopeItem: TaliContextItem | undefined = welcome.scope
    ? { kind: 'application', id: welcome.scope.applicationId }
    : undefined;
  const chips: TaliChip[] = [];
  if (welcome.scope && scopeItem)
    chips.push({
      key: keyOf(scopeItem),
      icon: 'applications',
      label: t('chat.scope.label', { company: welcome.scope.companyName }),
      removeLabel: t('chat.scope.remove', {
        company: welcome.scope.companyName,
      }),
    });
  for (const source of added) {
    const key = keyOf(itemOf(source));
    if (chips.some((c) => c.key === key)) continue;
    const kind = taliSourceKind(source.labelKey, source.kind);
    const company = sourceCompany(source) ?? t('chat.sources.untitled');
    chips.push({
      key,
      icon: SOURCE_ICONS[kind],
      label:
        kind === 'cv'
          ? t('chat.sources.kind.cv')
          : t('chat.sources.chip', {
              kind: t(`chat.sources.chipKind.${kind}`),
              company,
            }),
      removeLabel: t(`chat.sources.remove.${kind}`, { company }),
    });
  }

  const removeItem = (item: TaliContextItem) => {
    if (scopeItem && sameItem(item, scopeItem)) setScopeRemoved(true);
    setAdded((list) => list.filter((s) => !sameItem(itemOf(s), item)));
  };

  const toggleSource = (source: TaliContextSource, on: boolean) => {
    const item = itemOf(source);
    if (!on) return removeItem(item);
    if (
      selected.length >= TALI_CONTEXT_MAX ||
      selected.some((i) => sameItem(i, item))
    )
      return;
    setAdded((list) => [...list, source]);
  };

  const conversation = useTaliConversation(conversationId);
  const stream = useTaliStream({ onContextSkipped });
  const { send: sendToTali } = stream;

  // A conversation deleted or purged meanwhile: back to a new one.
  useEffect(() => {
    if (
      isAxiosError(conversation.error) &&
      conversation.error.response?.status === 404
    )
      setConversationId(null);
  }, [conversation.error, setConversationId]);

  // The welcome, a conversation, or the history in its place.
  const [view, setView] = useState<TaliNavigation['view']>('chat');
  const { dismissNotice } = stream;

  // Each move lands in the field, ready for the next question; a notice
  // belongs to the conversation it was shown in.
  const goTo = useCallback(
    (id: string | null) => {
      setConversationId(id);
      setView('chat');
      setAdded([]);
      dismissNotice();
      requestAnimationFrame(() =>
        inputRef.current?.focus({ preventScroll: true }),
      );
    },
    [dismissNotice, setConversationId],
  );

  const nav: TaliNavigation = {
    view,
    conversationId,
    streamingId: stream.streamingId,
    loading: !!conversationId && conversation.isPending,
    loadFailed: !!conversationId && conversation.isError,
    onReload: () => conversation.refetch(),
    onNew: () => goTo(null),
    onOpen: goTo,
    onShowHistory: () => setView('history'),
    onBack: () => goTo(conversationId),
    // The conversation on screen is gone: back to the welcome, in the history.
    onDeleted: (id) => {
      if (id === 'all' || id === conversationId) setConversationId(null);
    },
  };

  const handleSend = useCallback(async () => {
    const text = inputValue.trim();
    // A conversation not loaded yet (or that failed to load) has nothing to
    // write the question and its answer into: sending waits for it.
    const unloaded = !!conversationId && !conversation.data;
    if (!text || stream.isStreaming || unloaded) return;
    setInputValue('');
    const accepted = await sendToTali(text, selected);
    // Refused before Tali answered: the question comes back to the field,
    // unless the user already started another one.
    if (!accepted && !useTaliStore.getState().draft) setInputValue(text);
  }, [
    conversationId,
    conversation.data,
    inputValue,
    stream.isStreaming,
    sendToTali,
    setInputValue,
    selected,
  ]);

  useEffect(() => {
    return () => {
      // Whenever the shell drops the panel (signed out, a public page), close
      // it so the shell keeps no column for it.
      close();
    };
  }, [close]);

  const panelRef = useRef<HTMLElement>(null);

  // A suggestion waits in the field: the user can edit it before sending.
  const pickSuggestion = useCallback(
    (text: string) => {
      setInputValue(text);
      inputRef.current?.focus();
    },
    [setInputValue],
  );

  // Focus follows the panel. On open it goes to the field, so keyboard and
  // screen-reader users land there rather than in the page beside it;
  // `preventScroll`, or the still-narrow column scrolls sideways to show the
  // field and its content jumps while it slides in. On close it goes back to
  // "Ask Tali", after the render: below `lg` the page and the nav are inert
  // while Tali is open, so the trigger cannot take focus any earlier. Only when
  // focus was in the panel, or lost with it: a click elsewhere keeps its focus.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus({ preventScroll: true });
    } else if (wasOpen.current) {
      const active = document.activeElement;
      if (
        !active ||
        active === document.body ||
        panelRef.current?.contains(active)
      ) {
        document.getElementById(TALI_TRIGGER_ID)?.focus();
      }
    }
    wasOpen.current = isOpen;
  }, [isOpen]);

  return (
    <aside
      id={TALI_PANEL_ID}
      ref={panelRef}
      aria-label={TALI_NAME}
      // Closed: out of reach at once, while it still slides away.
      inert={!isOpen}
      // Escape closes Tali only from inside it: on the page beside it, Escape
      // belongs to the page (a modal, a menu).
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
      // `overflow-clip`, not `hidden`: a clipped box cannot be scrolled, so
      // focusing the field while the column is still narrow cannot shift its
      // content sideways.
      // Closed, it is also invisible once it has slid away. Only closing
      // transitions visibility, so it stays visible while it slides out;
      // opening shows it at once, so the field can take focus straight away.
      className={`fixed inset-y-0 right-0 z-50 w-full overflow-clip bg-surface-sidebar shadow-lg duration-240 ease-out motion-reduce:transition-none sm:w-108 sm:border-l sm:border-border lg:static lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 lg:border-l-0 lg:shadow-none ${
        isOpen
          ? 'visible translate-x-0 transition-[translate]'
          : 'invisible translate-x-full transition-[translate,visibility]'
      }`}
    >
      {/* Fixed width: while the column opens or closes, the content slides
          with its left edge instead of reflowing at every frame. */}
      <div className="h-full w-full sm:w-108">
        <ChatWindow
          isOpen={isOpen}
          messages={conversationId ? (conversation.data?.messages ?? []) : []}
          inputValue={inputValue}
          onInputChange={setInputValue}
          onSend={handleSend}
          onStop={stream.stop}
          onRetry={stream.regenerate}
          onClose={close}
          onPickSuggestion={pickSuggestion}
          // The chip's button goes with it: focus moves to the field rather
          // than falling to the page, where Escape would no longer close Tali.
          chips={chips}
          onRemoveChip={(key) => {
            const item = selected.find((i) => keyOf(i) === key);
            if (item) removeItem(item);
            inputRef.current?.focus();
          }}
          sources={{
            selected,
            max: TALI_CONTEXT_MAX,
            onToggle: toggleSource,
          }}
          welcome={welcome}
          isStreaming={stream.isStreaming}
          notice={stream.notice}
          inputRef={inputRef}
          nav={nav}
        />
      </div>
    </aside>
  );
};
