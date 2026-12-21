import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { isUUID } from "class-validator";
import {
  And,
  FindOperator,
  FindOptionsWhere,
  LessThan,
  Raw,
  Repository,
} from "typeorm";

import { tali_conversation } from "@entities/taliConversation.entity";
import {
  tali_message,
  TaliMessageRole,
  TaliMessageStatus,
  TaliToolPart,
} from "@entities/taliMessage.entity";

import {
  ConversationCreatedDto,
  ConversationDto,
  ConversationListDto,
  ConversationSummaryDto,
  MessageDto,
} from "./dto/conversationResponse.dto";
import {
  ListConversationsQueryDto,
  TALI_LIST_DEFAULT_LIMIT,
} from "./dto/listConversationsQuery.dto";
import { TaliActionsService } from "./actions/tali-actions.service";
import { TaliAttachmentsService } from "./attachments/tali-attachments.service";
import { TaliLockService } from "./tali-lock.service";
import { taliBusy, taliNotFound } from "./tali.errors";

/** Messages returned with a conversation: the most recent ones. */
export const TALI_CONVERSATION_MESSAGE_LIMIT = 100;

const toIso = (value: Date | string): string => new Date(value).toISOString();

/** Opaque list cursor: base64 of `lastActivityAt` + `conversationId`. */
export const encodeConversationCursor = (
  lastActivityAt: Date | string,
  conversationId: string,
): string =>
  Buffer.from(`${toIso(lastActivityAt)}|${conversationId}`).toString(
    "base64url",
  );

// What `toIso` writes: a UTC date to the millisecond, with a 4-digit year.
const CURSOR_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * Accepts only what `encodeConversationCursor` writes. Anything else `Date`
 * would parse (a bare year, an offset, a year Postgres cannot store) is a 400.
 */
export const decodeConversationCursor = (
  cursor: string,
): { lastActivityAt: Date; conversationId: string } => {
  const [iso, conversationId, ...rest] = Buffer.from(cursor, "base64url")
    .toString("utf8")
    .split("|");
  const lastActivityAt = new Date(CURSOR_DATE.test(iso) ? iso : NaN);
  if (
    rest.length > 0 ||
    Number.isNaN(lastActivityAt.getTime()) ||
    // A date that does not exist (February 30th) parses to another day.
    lastActivityAt.toISOString() !== iso ||
    !isUUID(conversationId)
  ) {
    throw new BadRequestException("Badly formatted cursor.");
  }
  return { lastActivityAt, conversationId };
};

const MESSAGE_OF_CONVERSATION = `SELECT 1 FROM "tali_message" "m" WHERE "m"."conversation_id" = "tali_conversation"."conversation_id"`;

/**
 * Conditions on `conversation_id`: the conversation has at least one message,
 * or none. Served by the index of `tali_message` on `conversation_id`.
 *
 * The outer column is named with its table on purpose. TypeORM writes it bare
 * in a DELETE, and a bare `conversation_id` inside the subquery would be the
 * message's own column, making the condition always true.
 */
export const hasMessage = (): FindOperator<string> =>
  Raw(() => `EXISTS (${MESSAGE_OF_CONVERSATION})`);
export const hasNoMessage = (): FindOperator<string> =>
  Raw(() => `NOT EXISTS (${MESSAGE_OF_CONVERSATION})`);

@Injectable()
export class TaliConversationsService {
  constructor(
    @InjectRepository(tali_conversation)
    private readonly conversationRepo: Repository<tali_conversation>,
    @InjectRepository(tali_message)
    private readonly messageRepo: Repository<tali_message>,
    private readonly lock: TaliLockService,
    private readonly attachments: TaliAttachmentsService,
    private readonly actions: TaliActionsService,
  ) {}

  async create(userId: string): Promise<ConversationCreatedDto> {
    const saved = await this.conversationRepo.save(
      this.conversationRepo.create({ user_id: userId }),
    );
    return {
      conversationId: saved.conversation_id,
      createdAt: toIso(saved.created_at),
    };
  }

  async list(
    userId: string,
    query: ListConversationsQueryDto,
  ): Promise<ConversationListDto> {
    const limit = query.limit ?? TALI_LIST_DEFAULT_LIMIT;

    // A conversation without a message is not listed: it shows up with its
    // first message, or is purged after 24 hours.
    let where:
      | FindOptionsWhere<tali_conversation>
      | FindOptionsWhere<tali_conversation>[] = {
      user_id: userId,
      conversation_id: hasMessage(),
    };
    if (query.cursor) {
      // Keyset paging on (last_activity_at, conversation_id), both descending.
      const { lastActivityAt, conversationId } = decodeConversationCursor(
        query.cursor,
      );
      where = [
        {
          user_id: userId,
          last_activity_at: LessThan(lastActivityAt),
          conversation_id: hasMessage(),
        },
        {
          user_id: userId,
          last_activity_at: lastActivityAt,
          conversation_id: And(LessThan(conversationId), hasMessage()),
        },
      ];
    }

    // One extra row tells whether another page follows. Empty conversations
    // are filtered out by the query itself, so that row is a listed one.
    const rows = await this.conversationRepo.find({
      where,
      order: { last_activity_at: "DESC", conversation_id: "DESC" },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];

    return {
      items: page.map((row) => this.toSummary(row)),
      nextCursor:
        rows.length > limit && last
          ? encodeConversationCursor(
              last.last_activity_at,
              last.conversation_id,
            )
          : null,
    };
  }

  async getOne(
    userId: string,
    conversationId: string,
  ): Promise<ConversationDto> {
    const conversation = await this.findOwned(userId, conversationId);
    const latest = await this.messageRepo.find({
      where: { conversation_id: conversationId },
      order: { created_at: "DESC", message_id: "DESC" },
      take: TALI_CONVERSATION_MESSAGE_LIMIT,
    });
    const files = await this.attachments.byMessage(conversationId);
    const actions = await this.actions.byMessage(conversationId);
    return {
      ...this.toSummary(conversation),
      messages: latest.reverse().map((row) => {
        const message = this.toMessage(row);
        const joined = files.get(row.message_id);
        if (row.role === TaliMessageRole.USER && joined?.length) {
          message.attachments = joined;
        }
        const receipts = actions.get(row.message_id);
        if (row.role === TaliMessageRole.ASSISTANT && receipts?.length) {
          message.actions = receipts;
        }
        return message;
      }),
    };
  }

  /**
   * Messages follow by cascade. Refused with 409 while a reply is streaming
   * in the conversation.
   */
  async remove(userId: string, conversationId: string): Promise<void> {
    await this.findOwned(userId, conversationId);
    if (await this.lock.isLocked(conversationId)) throw taliBusy();

    const result = await this.conversationRepo.delete({
      conversation_id: conversationId,
      user_id: userId,
    });
    if (!result.affected) throw taliNotFound();
  }

  /**
   * Deletes the caller's whole history. Not blocked by a streaming reply: that
   * stream then ends with `tali.conversation_deleted` and keeps nothing.
   */
  async removeAll(userId: string): Promise<void> {
    await this.conversationRepo.delete({ user_id: userId });
    // Sent files went with their conversations; these were never sent.
    await this.attachments.removeUnsent(userId);
  }

  /**
   * 404 (never 403) when the conversation is missing or someone else's: do not
   * leak other users' conversation ids.
   */
  async findOwned(
    userId: string,
    conversationId: string,
  ): Promise<tali_conversation> {
    const row = await this.conversationRepo.findOne({
      where: { conversation_id: conversationId, user_id: userId },
    });
    if (!row) throw taliNotFound();
    return row;
  }

  /**
   * Moves the conversation to the top of the list and resets its retention.
   * Called on every message and regenerate (lot 2b).
   */
  async touch(conversationId: string): Promise<void> {
    await this.conversationRepo.update(
      { conversation_id: conversationId },
      { last_activity_at: () => "now()" },
    );
  }

  /** Titles a conversation: the start of its first message (lot 2b). */
  async setTitle(conversationId: string, title: string): Promise<void> {
    await this.conversationRepo.update(
      { conversation_id: conversationId },
      { title },
    );
  }

  private toSummary(row: tali_conversation): ConversationSummaryDto {
    return {
      conversationId: row.conversation_id,
      title: row.title ?? null,
      lastActivityAt: toIso(row.last_activity_at),
    };
  }

  private toMessage(row: tali_message): MessageDto {
    const message: MessageDto = {
      messageId: row.message_id,
      role: row.role,
      content: row.content ?? "",
      status: row.status,
      createdAt: toIso(row.created_at),
    };
    if (row.role === TaliMessageRole.USER && row.context?.length) {
      message.context = row.context;
    }
    if (row.role === TaliMessageRole.TOOL && row.parts) {
      const part = row.parts as TaliToolPart;
      message.tool = part.tool;
      message.labelKey = part.labelKey;
      message.labelParams = part.labelParams ?? {};
      // Rows stored before `ok` was kept say it through their status.
      message.ok = part.ok ?? row.status !== TaliMessageStatus.ERROR;
      if (part.target) message.target = part.target;
    }
    return message;
  }
}
