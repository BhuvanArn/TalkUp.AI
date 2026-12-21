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
  | 'tali.truncated'
  | 'tali.attachment_not_found'
  | 'tali.action_not_found'
  | 'tali.action_conflict'
  | 'tali.action_stale'
  | 'tali.action_expired'
  | 'tali.has_actions';

/** How the server read a file (lot 5). */
export type TaliAttachmentReadBy = 'text' | 'ocr' | 'vision';

/** A file read by the server, as it answers it: never the file itself. */
export interface TaliAttachment {
  attachmentId: string;
  kind: 'pdf' | 'image';
  fileName: string;
  /** A PDF's pages; null for an image */
  pages: number | null;
  /** Set when only the first pages of a scan were read */
  pagesRead: number | null;
  readBy: TaliAttachmentReadBy;
  /** The text was cut at 40 000 characters */
  truncated: boolean;
}

/** Why the server refused a file (§8). */
export type TaliFileErrorCode =
  | 'file.too_large'
  | 'file.too_many'
  | 'file.type_unsupported'
  | 'pdf.too_many_pages'
  | 'file.unreadable'
  | 'image.unreadable'
  | 'image.too_large';

/** One row of `POST /tali/attachments`. */
export interface TaliAttachmentUploadItem {
  fileName: string;
  status: 'ready' | 'failed';
  errorCode?: TaliFileErrorCode;
  attachment?: TaliAttachment;
}

/** A change Tali makes or proposes with a write tool (§10, lot 7). */
export type TaliActionType =
  | 'application.rename'
  | 'application.set_status'
  | 'application.set_interview_day'
  | 'note.create'
  | 'note.append'
  | 'agenda.create_event'
  | 'agenda.move_event';

export type TaliActionStatus =
  | 'pending'
  | 'done'
  | 'cancelled'
  | 'expired'
  | 'failed'
  | 'undone';

/** The object an action changed; null for a creation not made yet. */
export interface TaliActionTarget {
  kind: 'application' | 'note' | 'agenda_event';
  id: string;
}

/**
 * An action's receipt, as the server sends it (the `action` event, `actions`
 * of an answer, Confirm, Cancel and Undo). `labelParams` come from the
 * database, never from the model.
 */
export interface TaliAction {
  actionId: string;
  messageId: string;
  type: TaliActionType;
  status: TaliActionStatus;
  target: TaliActionTarget | null;
  labelParams: Record<string, string | number | boolean>;
  createdAt: string;
  /** Pending: end of the 24 h to confirm. Done: end of the 24 h to undo. */
  expiresAt: string | null;
  /**
   * Web only: Undo was refused because the object changed since (409
   * `tali.action_stale`); the action stays done. Not stored: once the
   * conversation is read again, Undo shows again and answers the same 409.
   */
  stale?: boolean;
  /**
   * Web only: the user saved the event through the agenda's form instead of
   * confirming, which cancelled the action. A reload shows it cancelled.
   */
  editedByUser?: boolean;
}

export interface TaliMessage {
  messageId: string;
  role: TaliMessageRole;
  /** Markdown for an answer, plain text for a question, empty for a tool. */
  content: string;
  status: TaliMessageStatus;
  createdAt: string;
  context?: TaliContextItem[];
  /** A question's files (lot 5) */
  attachments?: TaliAttachment[];
  tool?: string;
  labelKey?: string;
  labelParams?: Record<string, string | number>;
  /** A tool's read: whether it found something (lot 4). */
  ok?: boolean;
  /** A tool's read: the element it read, when it succeeded. */
  target?: TaliContextItem;
  /** An answer's changes, oldest first (lot 7) */
  actions?: TaliAction[];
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
  /** Files uploaded and not sent yet, 3 at most (lot 5) */
  attachmentIds?: string[];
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
  | { type: 'action'; data: { callId: string; action: TaliAction } }
  | { type: 'text.delta'; data: { text: string } }
  | {
      type: 'message.end';
      data: {
        status: Exclude<TaliMessageStatus, 'streaming'>;
        usage?: { in: number; out: number };
      };
    }
  | { type: 'error'; data: { code: TaliErrorCode } };
