import { TALI_NAME } from '@/components/atoms/tali-avatar';
import {
  ChatWindow,
  type TaliNavigation,
} from '@/components/organisms/chatbot/ChatWindow';
import CalendarModal from '@/components/organisms/event-modal';
import type { TaliChip } from '@/components/organisms/tali/TaliContextRow';
import {
  type TaliPendingFile,
  useTaliAttachments,
} from '@/hooks/tali/useTaliAttachments';
import { useTaliChangesSync } from '@/hooks/tali/useTaliChangesSync';
import { useTaliStream } from '@/hooks/tali/useTaliStream';
import { useChatContext } from '@/hooks/ui/useChatContext';
import { useMediaQuery } from '@/hooks/ui/useMediaQuery';
import { useTaliWelcome } from '@/hooks/ui/useTaliWelcome';
import { useApplications } from '@/services/applications/hooks';
import {
  TALI_CONTEXT_MAX,
  heldBy,
  itemOf,
  keyOf,
  sameItem,
  toTaliContext,
} from '@/services/tali/context';
import { useTaliConversation } from '@/services/tali/hooks';
import { taliPageChip, taliSourceChip } from '@/services/tali/labels';
import type {
  TaliAttachment,
  TaliContextItem,
  TaliContextSource,
} from '@/services/tali/types';
import useTaliStore, {
  TALI_PANEL_ID,
  TALI_TRIGGER_ID,
} from '@/stores/useTaliStore';
import { useRouterState } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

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
 * « + », six elements at most, each shown as a chip that removes it: what is
 * sent, and counted, is what is shown. The added ones stay for the next
 * questions of the conversation, and go with a new one. The page's elements
 * change with the page (a removed one comes back on another page) while the
 * added ones stay, so a move can take « Tali lit » past six: sending then
 * waits, and « Tali lit » says to remove one.
 *
 * What Tali changed (lot 7): while the panel is open on a conversation, the
 * objects its receipts changed get the accent border in the page
 * (`useTaliChange`). Closing Tali, or another conversation, takes it away;
 * on a phone, « Voir » keeps one object bordered until the user leaves its
 * page or opens another conversation. « Modifier » on a proposed event opens
 * the agenda's form from here, on any page.
 *
 * The files of the message (lot 5) are uploaded as soon as they are picked
 * and wait in the card, like the draft, until the message is sent; sending
 * waits while one is read. A message the server refuses gives them back.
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
  const welcome = useTaliWelcome(pageContext, { enabled: isOpen });

  const inputRef = useRef<HTMLTextAreaElement>(null);
  // The documents added with « + », in the order they were added.
  const [added, setAdded] = useState<TaliContextSource[]>([]);
  // The page's elements removed (by hand, or skipped by the server), by key,
  // until the page changes.
  const [pageRemoved, setPageRemoved] = useState<string[]>([]);
  // The names of the page's applications, for their chips.
  const { data: apps } = useApplications({ enabled: isOpen });

  // Another page, or a different application on screen, brings its chips back.
  const scopeId = welcome.candidateId ?? pageContext?.applicationId;
  const pageKey = [
    pageContext?.surface,
    pageContext?.applicationId,
    pageContext?.noteId,
    scopeId,
  ].join('|');
  useEffect(() => {
    setPageRemoved([]);
  }, [pageKey]);

  // What the page designates (or the next interview), less what was removed:
  // each element has its own chip, removed on its own.
  const pageItems = useMemo(() => {
    const list: TaliContextItem[] = [];
    for (const item of toTaliContext(welcome.context)) {
      if (
        !pageRemoved.includes(keyOf(item)) &&
        !list.some((i) => sameItem(i, item))
      ) {
        list.push(item);
      }
    }
    return list;
  }, [welcome.context, pageRemoved]);

  // What is sent: the page's elements, then the added ones, each once (a
  // simulation the page already names counts once too).
  const selected = useMemo(() => {
    const list = [...pageItems];
    for (const source of added) {
      if (!heldBy(list, source)) list.push(itemOf(source));
    }
    return list;
  }, [pageItems, added]);

  // One chip per element sent, in the same order.
  const companyOf = (id?: string) => {
    const app = id ? apps?.find((a) => a.applicationId === id) : undefined;
    return app?.companyName?.trim() || app?.jobTitle?.trim() || undefined;
  };
  const sourceOf = (item: TaliContextItem) =>
    added.find((s) => sameItem(itemOf(s), item));
  const chips: TaliChip[] = selected.map((item) => {
    const key = keyOf(item);
    const source = sourceOf(item);
    return source
      ? { key, ...taliSourceChip(source, t) }
      : { key, ...taliPageChip(item, companyOf(item.id), t) };
  });

  // The application a chip belongs to: an added row says it; on the page,
  // an application, its notes and its simulation carry its id.
  const applicationOf = (item: TaliContextItem) =>
    sourceOf(item)?.applicationId ??
    (item.kind === 'application' ||
    item.kind === 'notes' ||
    item.kind === 'simulation'
      ? item.id
      : undefined);
  // The suggestions about an application stay while a chip carries it.
  const scope = welcome.scope;
  const shownWelcome =
    scope &&
    welcome.unscoped &&
    !selected.some((i) => applicationOf(i) === scope.applicationId)
      ? welcome.unscoped
      : welcome;

  // An element goes with what stands for it: a simulation added by hand
  // goes with the page's simulation of its application.
  const removeItem = useCallback(
    (item: TaliContextItem) => {
      if (pageItems.some((i) => sameItem(i, item))) {
        setPageRemoved((keys) => [...keys, keyOf(item)]);
      }
      setAdded((list) => list.filter((s) => !heldBy([item], s)));
    },
    [pageItems],
  );

  // An element the server could not read (deleted, or no longer the user's)
  // goes, as if removed by hand.
  const onContextSkipped = removeItem;

  const toggleSource = (source: TaliContextSource, on: boolean) => {
    // Off: what holds the row goes, its chip with it (the page's simulation
    // for its row in « Ajouter »).
    if (!on) return removeItem(heldBy(selected, source) ?? itemOf(source));
    if (selected.length >= TALI_CONTEXT_MAX || heldBy(selected, source)) return;
    setAdded((list) => [...list, source]);
  };

  // Past the limit, the server would refuse the message: sending waits.
  const overLimit = selected.length > TALI_CONTEXT_MAX;

  const attachments = useTaliAttachments();
  const { take: takeFiles, restore: restoreFiles } = attachments;

  const conversation = useTaliConversation(conversationId);
  const stream = useTaliStream({ onContextSkipped });
  const { send: sendToTali, lastNotice } = stream;

  // A conversation deleted or purged meanwhile: back to a new one.
  useEffect(() => {
    if (
      isAxiosError(conversation.error) &&
      conversation.error.response?.status === 404
    ) {
      setConversationId(null);
    }
  }, [conversation.error, setConversationId]);

  // The objects the conversation on screen changed, bordered in the page.
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useTaliChangesSync({
    isOpen,
    conversationId,
    messages: conversation.data?.messages,
    pathname,
  });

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

  // A conversation not loaded yet (or that failed to load) has nothing to
  // write the question and its answer into; past six elements, the server
  // would refuse the message; one at a time. Sending waits, from the field
  // and from a suggestion alike.
  const unloaded = !!conversationId && !conversation.data;
  const sendWaits = stream.isStreaming || unloaded || overLimit;

  // Sends a question with « Tali lit » and the files given. Refused before
  // Tali answered, the question comes back to the field, unless the user
  // already started another one, and its files to the card.
  const ask = useCallback(
    async (text: string, files: TaliPendingFile[] = []) => {
      // Only the files read go with the question.
      const ready = files.flatMap((f) =>
        f.state === 'ready' && f.attachment ? [f.attachment] : [],
      ) satisfies TaliAttachment[];
      const accepted = await sendToTali(text, selected, ready);
      if (accepted) return;
      if (!useTaliStore.getState().draft) setInputValue(text);
      if (files.length) {
        restoreFiles(files, lastNotice()?.code === 'tali.attachment_not_found');
      }
    },
    [lastNotice, restoreFiles, selected, sendToTali, setInputValue],
  );

  const handleSend = useCallback(() => {
    const text = inputValue.trim();
    if (!text || sendWaits || attachments.reading) return;
    setInputValue('');
    // Every tile leaves the card, with the question.
    void ask(text, takeFiles());
  }, [
    attachments.reading,
    ask,
    inputValue,
    sendWaits,
    setInputValue,
    takeFiles,
  ]);

  useEffect(() => {
    return () => {
      // Whenever the shell drops the panel (signed out, a public page), close
      // it so the shell keeps no column for it.
      close();
    };
  }, [close]);

  const panelRef = useRef<HTMLElement>(null);

  // A suggestion is a whole question: a click sends it (piste A of
  // `tali-suggestion-envoie`). It goes alone, with « Tali lit »: a draft in
  // the field and its files are the user's next message, and stay there.
  // A double click sends once: the first click starts the answer, and the
  // re-render before the second one marks the suggestions `blocked` in the
  // welcome, which ignores it; `sendWaits` here and the stream's own busy
  // guard stand behind.
  const touch = useMediaQuery('(pointer: coarse)');
  const sendSuggestion = useCallback(
    (text: string) => {
      // The welcome and its buttons go: with a keyboard or a mouse, the field
      // takes the focus, ready for the next question. On a touch screen it
      // would open the keyboard over the answer (the field's Enter follows
      // the same rule): the panel takes it, so Escape still closes Tali.
      if (touch) panelRef.current?.focus({ preventScroll: true });
      else inputRef.current?.focus({ preventScroll: true });
      if (!sendWaits) void ask(text);
    },
    [ask, sendWaits, touch],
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
    <>
      <aside
        id={TALI_PANEL_ID}
        ref={panelRef}
        aria-label={TALI_NAME}
        // Closed: out of reach at once, while it still slides away.
        inert={!isOpen}
        // Takes the focus after a suggestion on a touch screen.
        tabIndex={-1}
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
        className={`fixed inset-y-0 right-0 z-50 w-full overflow-clip outline-none bg-surface-sidebar shadow-lg duration-240 ease-out motion-reduce:transition-none sm:w-108 sm:border-l sm:border-border lg:static lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 lg:border-l-0 lg:shadow-none ${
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
            onSendSuggestion={sendSuggestion}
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
              over: overLimit,
              onToggle: toggleSource,
            }}
            welcome={shownWelcome}
            isStreaming={stream.isStreaming}
            notice={stream.notice}
            inputRef={inputRef}
            nav={nav}
            files={{
              pending: attachments.files,
              ignored: attachments.ignored,
              reading: attachments.reading,
              full: attachments.full,
              onAdd: attachments.add,
              onRemove: attachments.remove,
            }}
          />
        </div>
      </aside>
      {/* The agenda's form, opened by « Modifier » on a proposed event. */}
      <CalendarModal host="tali" />
    </>
  );
};
