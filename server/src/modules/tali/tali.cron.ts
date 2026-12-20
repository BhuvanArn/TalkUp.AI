import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { InjectRepository } from "@nestjs/typeorm";
import { And, In, LessThan, Raw, Repository } from "typeorm";

import { tali_conversation } from "@entities/taliConversation.entity";
import { tali_message, TaliMessageStatus } from "@entities/taliMessage.entity";

import { TaliActionsService } from "./actions/tali-actions.service";
import { TaliAttachmentsService } from "./attachments/tali-attachments.service";
import { hasNoMessage } from "./tali-conversations.service";
import {
  isTaliCronEnabled,
  TALI_EMPTY_CONVERSATION_TTL_HOURS,
  TALI_PURGE_BATCH_SIZE,
  TALI_RETENTION_DAYS,
  TALI_STREAMING_ORPHAN_MS,
} from "./tali.config";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Retention of conversations with Tali: 30 days after their last activity, or
 * 24 hours after their creation when they never got a message.
 * Every step is idempotent, so several instances can run it at once.
 */
@Injectable()
export class TaliRetentionCron implements OnModuleInit {
  private readonly logger = new Logger(TaliRetentionCron.name);

  constructor(
    @InjectRepository(tali_conversation)
    private readonly conversationRepo: Repository<tali_conversation>,
    @InjectRepository(tali_message)
    private readonly messageRepo: Repository<tali_message>,
    private readonly attachments: TaliAttachmentsService,
    private readonly actions: TaliActionsService,
  ) {}

  /**
   * A server that died mid-stream leaves replies in `streaming`. Never fatal:
   * the tables may not exist yet when POSTGRES_SYNC is off.
   */
  async onModuleInit(): Promise<void> {
    try {
      await this.failOrphanedStreams();
    } catch (error) {
      this.logger.warn(
        `Could not sweep orphaned Tali replies at startup: ${(error as Error).message}`,
      );
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purge(): Promise<void> {
    if (!isTaliCronEnabled()) return;

    try {
      const deleted = await this.purgeExpiredConversations();
      const deletedEmpty = await this.purgeEmptyConversations();
      const failed = await this.failOrphanedStreams();
      const deletedFiles = await this.attachments.purgeUnsent();
      const expired = await this.actions.expirePending();
      this.logger.log(
        `Tali retention completed: deleted ${deleted} conversations, deleted ${deletedEmpty} empty conversations, failed ${failed} orphaned replies, deleted ${deletedFiles} unsent files, expired ${expired} pending actions`,
      );
    } catch (error) {
      this.logger.error("Tali retention failed", (error as Error).stack);
    }
  }

  /** Deletes expired conversations by batches; messages follow by cascade. */
  async purgeExpiredConversations(): Promise<number> {
    const cutoff = new Date(Date.now() - TALI_RETENTION_DAYS * DAY_MS);
    let deleted = 0;

    for (;;) {
      const batch = await this.conversationRepo.find({
        select: { conversation_id: true },
        where: { last_activity_at: LessThan(cutoff) },
        take: TALI_PURGE_BATCH_SIZE,
      });
      if (batch.length === 0) break;

      // The cutoff is checked again: a conversation that came back to life
      // since the select is kept.
      const result = await this.conversationRepo.delete({
        conversation_id: In(batch.map((row) => row.conversation_id)),
        last_activity_at: LessThan(cutoff),
      });
      deleted += result.affected ?? 0;

      if (batch.length < TALI_PURGE_BATCH_SIZE) break;
    }

    return deleted;
  }

  /**
   * Deletes by batches the conversations created over 24 hours ago that still
   * have no message.
   *
   * The age is computed by the database, whose clock also wrote `created_at`.
   * Both conditions are checked again by the DELETE itself: a conversation
   * that got its first message since the select is kept.
   */
  async purgeEmptyConversations(): Promise<number> {
    const createdBeforeTheTtl = () =>
      Raw(
        (column) =>
          `${column} < now() - make_interval(hours => :emptyTtlHours)`,
        { emptyTtlHours: TALI_EMPTY_CONVERSATION_TTL_HOURS },
      );
    let deleted = 0;

    for (;;) {
      const batch = await this.conversationRepo.find({
        select: { conversation_id: true },
        where: {
          created_at: createdBeforeTheTtl(),
          conversation_id: hasNoMessage(),
        },
        take: TALI_PURGE_BATCH_SIZE,
      });
      if (batch.length === 0) break;

      const result = await this.conversationRepo.delete({
        conversation_id: And(
          In(batch.map((row) => row.conversation_id)),
          hasNoMessage(),
        ),
        created_at: createdBeforeTheTtl(),
      });
      deleted += result.affected ?? 0;

      if (batch.length < TALI_PURGE_BATCH_SIZE) break;
    }

    return deleted;
  }

  /**
   * Marks replies stuck in `streaming` for over 2 minutes as `error`.
   *
   * The cutoff is computed by the database, whose clock also wrote
   * `created_at`: a Node clock running ahead would fail live replies.
   */
  async failOrphanedStreams(): Promise<number> {
    const result = await this.messageRepo.update(
      {
        status: TaliMessageStatus.STREAMING,
        created_at: Raw(
          (column) => `${column} < now() - make_interval(secs => :orphanSecs)`,
          { orphanSecs: TALI_STREAMING_ORPHAN_MS / 1000 },
        ),
      },
      { status: TaliMessageStatus.ERROR },
    );
    return result.affected ?? 0;
  }
}
