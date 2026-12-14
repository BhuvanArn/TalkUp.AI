/**
 * Types of Tali's API (`/tali`, docs/architecture/tali-agent.md §6). The server
 * reloads everything Tali reads from identifiers: the web never sends content.
 */

/** What Tali can read with a message (§5.1). */
export type TaliContextKind =
  | 'application'
  | 'offer'
  | 'cv'
  | 'notes'
  | 'note'
  | 'agenda'
  | 'simulation';

/** One « Tali lit » element: a kind and, for most, an id. */
export interface TaliContextItem {
  kind: TaliContextKind;
  id?: string;
}

export type TaliMessageRole = 'user' | 'assistant' | 'tool';

export type TaliMessageStatus = 'streaming' | 'complete' | 'stopped' | 'error';

/** Closed list of the codes the server sends (§6.1). */
export type TaliErrorCode =
  | 'tali.not_found'
  | 'tali.busy'
  | 'tali.nothing_to_regenerate'
  | 'tali.quota_exceeded'
  | 'tali.rate_limited'
  | 'tali.provider_busy'
  | 'tali.unavailable'
  | 'tali.upstream_error'
  | 'tali.timeout'
  | 'tali.conversation_deleted'
  | 'tali.shutdown'
  | 'tali.truncated';

export interface TaliMessage {
  messageId: string;
  role: TaliMessageRole;
  /** Markdown for an answer, plain text for a question, empty for a tool. */
  content: string;
  status: TaliMessageStatus;
  createdAt: string;
  context?: TaliContextItem[];
  tool?: string;
  labelKey?: string;
  labelParams?: Record<string, string | number>;
  /** A tool's read: whether it found something (lot 4). */
  ok?: boolean;
  /** A tool's read: the element it read, when it succeeded. */
  target?: TaliContextItem;
  /**
   * Web only: the read Tali is doing for an answer that streams, from
   * `tool.start`. It stays until the text that follows it arrives.
   */
  reading?: { labelKey: string; labelParams?: Record<string, string | number> };
  /**
   * Web only: why an answer ended in `error`, from the stream. A message
   * loaded from the server has none and shows the generic error.
   */
  errorCode?: TaliErrorCode;
  /**
   * Web only: the id a message had before the server named it. It stays its
   * React key, so the message is not mounted again (and not read out again
   * by the live log) when `message.start` gives it its real id.
   */
  localKey?: string;
}

export interface TaliConversationSummary {
  conversationId: string;
  /** Start of the first message; null while the conversation is empty. */
  title: string | null;
  lastActivityAt: string;
}

export interface TaliConversationPage {
  items: TaliConversationSummary[];
  nextCursor: string | null;
}

export interface TaliConversation extends TaliConversationSummary {
  /** The 100 most recent messages, oldest first. */
  messages: TaliMessage[];
}

export interface TaliConversationCreated {
  conversationId: string;
  createdAt: string;
}

/** What « Ajouter » offers (§7.4): a document, never its content. */
export type TaliContextSourceKind =
  | 'cv'
  | 'application'
  | 'offer'
  | 'notes'
  | 'simulation';

export interface TaliContextSource {
  kind: TaliContextSourceKind;
  /** Application id; interview id for `simulation`; absent for `cv`. */
  id?: string;
  labelKey: string;
  labelParams?: Record<string, string | number>;
  updatedAt: string;
  /** The application the row belongs to; absent for `cv`. */
  applicationId?: string;
  group?: {
    company: string | null;
    jobTitle: string | null;
    interviewAt: string | null;
  };
}

/**
 * A page of `GET /tali/context-sources`: 20 rows at most, an application's
 * rows never split across two pages, the CV on the first page only.
 */
export interface TaliContextSourcePage {
  items: TaliContextSource[];
  nextCursor: string | null;
}

/** Body of `POST /tali/conversations/:id/messages`. */
export interface TaliPostMessage {
  message: string;
  context?: TaliContextItem[];
}

/** Events of the answer stream (§6.2). */
export type TaliStreamEvent =
  | {
      type: 'message.start';
      data: { userMessageId?: string; assistantMessageId: string };
    }
  | { type: 'context.skipped'; data: TaliContextItem }
  | {
      type: 'tool.start';
      data: {
        callId: string;
        tool: string;
        labelKey: string;
        labelParams?: Record<string, string | number>;
      };
    }
  | { type: 'tool.end'; data: { callId: string; ok: boolean } }
  | { type: 'text.delta'; data: { text: string } }
  | {
      type: 'message.end';
      data: {
        status: Exclude<TaliMessageStatus, 'streaming'>;
        usage?: { in: number; out: number };
      };
    }
  | { type: 'error'; data: { code: TaliErrorCode } };
