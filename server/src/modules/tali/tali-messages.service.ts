import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";

import type { tali_conversation } from "@entities/taliConversation.entity";
import {
  tali_message,
  TaliContextRef,
  TaliMessageRole,
  TaliMessageStatus,
  TaliToolPart,
} from "@entities/taliMessage.entity";

import { TaliActionsService } from "./actions/tali-actions.service";
import { TaliConversationsService } from "./tali-conversations.service";
import type { TaliLlmMessage } from "./tali-llm.service";
import { makeTaliTitle, selectTaliHistory } from "./tali-prompt";
import { TALI_ERROR, TaliErrorCode, TaliException } from "./tali.errors";

/** Earlier messages loaded to build the history; the token budget cuts further. */
const HISTORY_ROWS = 80;

/** Postgres: insert or update violates a foreign key. */
const PG_FOREIGN_KEY_VIOLATION = "23503";

/**
 * Whether a write failed because the conversation it points to is gone: it was
 * deleted since the caller checked it.
 */
export const isForeignKeyViolation = (error: unknown): boolean => {
  const failure = error as {
    code?: string;
    driverError?: { code?: string };
  } | null;
  return (
    (failure?.code ?? failure?.driverError?.code) === PG_FOREIGN_KEY_VIOLATION
  );
};

/** The final state of a reply, stored when its stream ends. */
export interface TaliReplyOutcome {
  text: string;
  status: TaliMessageStatus;
  tokensIn: number | null;
  tokensOut: number | null;
}

/**
 * The messages of a conversation as the stream writes and reads them. Owns the
 * `tali_message` rows of a turn: the `user` message, the reply from
 * `streaming` to its final state, what a retry deletes, and the history sent
 * back to the model. Admission (lock, budget) and the stream itself live in
 * `TaliStreamService`.
 */
@Injectable()
export class TaliMessagesService {
  private readonly logger = new Logger(TaliMessagesService.name);

  constructor(
    @InjectRepository(tali_message)
    private readonly messageRepo: Repository<tali_message>,
    private readonly conversations: TaliConversationsService,
    private readonly actions: TaliActionsService,
  ) {}

  /**
   * Stores a `user` message, and titles the conversation with its start when
   * it has no title yet.
   */
  async recordUserMessage(
    conversation: Pick<tali_conversation, "conversation_id" | "title">,
    message: { messageId: string; content: string; context: TaliContextRef[] },
  ): Promise<void> {
    await this.messageRepo.save(
      this.messageRepo.create({
        message_id: message.messageId,
        conversation_id: conversation.conversation_id,
        role: TaliMessageRole.USER,
        content: message.content,
        context: message.context.length ? message.context : null,
        status: TaliMessageStatus.COMPLETE,
      }),
    );
    if (!conversation.title) {
      await this.conversations.setTitle(
        conversation.conversation_id,
        makeTaliTitle(message.content),
      );
    }
  }

  /**
   * Creates the reply in `streaming` and bumps the conversation's activity.
   * To be called with the conversation's lock held.
   */
  async createReply(
    conversationId: string,
    assistantMessageId: string,
    model: string,
  ): Promise<void> {
    await this.failLeftoverStreams(conversationId);
    await this.messageRepo.save(
      this.messageRepo.create({
        message_id: assistantMessageId,
        conversation_id: conversationId,
        role: TaliMessageRole.ASSISTANT,
        content: "",
        status: TaliMessageStatus.STREAMING,
        model,
      }),
    );
    await this.conversations.touch(conversationId);
  }

  /**
   * Stores a tool call of the reply being streamed: the tool, its label,
   * `ok` and what it read, never its result. `ok` is kept in `parts` and in
   * the status: `complete` when it read something, `error` when it did not.
   * Sorted after the reply's row, which exists since the start of the
   * stream; a retry deletes them with it.
   *
   * Never throws: a lost row must not break the stream. When the conversation
   * was deleted meanwhile, the reply's own update reports it.
   */
  async recordToolCall(
    conversationId: string,
    part: TaliToolPart,
    ok: boolean,
  ): Promise<void> {
    try {
      await this.messageRepo.save(
        this.messageRepo.create({
          conversation_id: conversationId,
          role: TaliMessageRole.TOOL,
          content: "",
          parts: { ...part, ok },
          status: ok ? TaliMessageStatus.COMPLETE : TaliMessageStatus.ERROR,
        }),
      );
    } catch (error) {
      this.logger.warn(
        `Could not store a Tali tool call: ${(error as Error).name}`,
      );
    }
  }

  /**
   * For a retry: returns the last `user` message after deleting everything
   * that follows it (its reply and tool messages — no versions are kept).
   * Null, and nothing deleted, when the conversation has no `user` message.
   *
   * The reply's actions go with it: a pending one is never done. A reply
   * that made a change still in effect is not deleted: its receipt holds the
   * Undo (409 `tali.has_actions`).
   */
  async rewindToLastUserMessage(
    conversationId: string,
  ): Promise<tali_message | null> {
    const lastUser = await this.messageRepo.findOne({
      where: { conversation_id: conversationId, role: TaliMessageRole.USER },
      order: { created_at: "DESC", message_id: "DESC" },
    });
    if (!lastUser) return null;

    // On the order of the conversation: (created_at, message_id). A row
    // comparison, so a message of the same millisecond with a smaller id (an
    // earlier reply) is kept.
    const after =
      "conversation_id = :id AND (created_at, message_id) > (:at, :mid)";
    const bounds = {
      id: conversationId,
      at: lastUser.created_at,
      mid: lastUser.message_id,
    };
    const following = await this.messageRepo
      .createQueryBuilder()
      .select("message_id")
      .where(after, bounds)
      .getRawMany<{ message_id: string }>();
    const ids = following.map((row) => row.message_id);
    const hasActions = () =>
      new TaliException(
        HttpStatus.CONFLICT,
        TALI_ERROR.HAS_ACTIONS,
        "The reply made a change that is still in effect.",
      );
    if (await this.actions.hasDone(ids)) throw hasActions();
    // The pending ones go with the reply. Cancelled first, so a Confirm from
    // another tab cannot do one now; checked again for one confirmed just
    // before.
    await this.actions.cancelPending(ids);
    if (await this.actions.hasDone(ids)) throw hasActions();

    await this.messageRepo
      .createQueryBuilder()
      .delete()
      .where(after, bounds)
      .execute();

    return lastUser;
  }

  /**
   * Earlier `user` and `assistant` messages that fit the history budget,
   * oldest first. Replies in `error` are left out, but not the status of the
   * changes they made; so are the rows of the turn being answered
   * (`excludeIds`).
   */
  async loadHistory(
    conversationId: string,
    excludeIds: string[],
  ): Promise<TaliLlmMessage[]> {
    const rows = await this.messageRepo.find({
      where: {
        conversation_id: conversationId,
        role: In([TaliMessageRole.USER, TaliMessageRole.ASSISTANT]),
        status: In([
          TaliMessageStatus.COMPLETE,
          TaliMessageStatus.STOPPED,
          TaliMessageStatus.ERROR,
        ]),
      },
      order: { created_at: "DESC", message_id: "DESC" },
      take: HISTORY_ROWS,
    });
    // Where the changes of each reply stand now: the user may have
    // confirmed, cancelled or undone them since.
    const notes = await this.actions.historyNotes(conversationId);
    return selectTaliHistory(
      rows
        .filter((row) => !excludeIds.includes(row.message_id))
        .map((row) => ({
          role: row.role,
          // A reply in error never comes back; only its changes do.
          content: row.status === TaliMessageStatus.ERROR ? null : row.content,
          actionNote: notes.get(row.message_id),
        })),
    );
  }

  /**
   * Stores the reply's final state. Returns an error code when it could not:
   * the conversation was deleted while the reply streamed (its rows went with
   * it, so nothing is kept), or the database failed.
   */
  async persistReply(
    assistantMessageId: string,
    reply: TaliReplyOutcome,
  ): Promise<TaliErrorCode | null> {
    try {
      const result = await this.messageRepo.update(
        { message_id: assistantMessageId },
        {
          content: reply.text,
          status: reply.status,
          tokens_in: reply.tokensIn,
          tokens_out: reply.tokensOut,
        },
      );
      return result.affected === 0 ? TALI_ERROR.CONVERSATION_DELETED : null;
    } catch (error) {
      const pgCode = (error as { code?: string }).code;
      this.logger.error(
        `Could not store a Tali reply: ${(error as Error).name}`,
      );
      return pgCode === PG_FOREIGN_KEY_VIOLATION
        ? TALI_ERROR.CONVERSATION_DELETED
        : TALI_ERROR.UNAVAILABLE;
    }
  }

  /**
   * With the lock held, no other reply can be streaming here: one still marked
   * so was left by a server that died, and would otherwise wait for the cron.
   */
  private async failLeftoverStreams(conversationId: string): Promise<void> {
    await this.messageRepo.update(
      { conversation_id: conversationId, status: TaliMessageStatus.STREAMING },
      { status: TaliMessageStatus.ERROR },
    );
  }
}
