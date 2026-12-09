import {
  BeforeApplicationShutdown,
  HttpStatus,
  Injectable,
  Logger,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import type { Response } from "express";
import { In, MoreThanOrEqual, Repository } from "typeorm";
import { uuidv7 } from "uuidv7";

import { tali_conversation } from "@entities/taliConversation.entity";
import {
  tali_message,
  TaliContextRef,
  TaliMessageRole,
  TaliMessageStatus,
} from "@entities/taliMessage.entity";

import {
  normalizeTaliContext,
  TaliContextService,
} from "./context/tali-context.service";
import { PostMessageDto } from "./dto/postMessage.dto";
import { TaliBudgetService } from "./tali-budget.service";
import { TaliConversationsService } from "./tali-conversations.service";
import { TaliLlmService } from "./tali-llm.service";
import { TaliLockService } from "./tali-lock.service";
import {
  buildTaliMessages,
  countPromptChars,
  makeTaliTitle,
  selectTaliHistory,
} from "./tali-prompt";
import { TaliSseWriter } from "./tali-sse";
import {
  estimateTokens,
  TALI_PING_INTERVAL_MS,
  TALI_STREAM_TIMEOUT_MS,
} from "./tali.config";
import {
  TALI_ERROR,
  taliBusy,
  TaliErrorCode,
  TaliException,
  taliUnavailable,
} from "./tali.errors";

/** Earlier messages loaded to build the history; the token budget cuts further. */
const HISTORY_ROWS = 80;

/** Postgres: insert or update violates a foreign key. */
const PG_FOREIGN_KEY_VIOLATION = "23503";

/** A reply admitted for streaming: every check that answers in plain HTTP passed. */
export interface TaliRun {
  userId: string;
  conversationId: string;
  /** The `user` message being answered. */
  userMessageId: string;
  /** False for a regenerate: `message.start` then only names the reply. */
  announceUserMessage: boolean;
  /** The reply, created in `streaming`. Also the value of the lock. */
  assistantMessageId: string;
  message: string;
  context: TaliContextRef[];
}

interface ActiveStream {
  abort: AbortController;
  shutdown: boolean;
  done: Promise<void>;
}

/**
 * Sends a message to the model and streams the reply as server-sent events.
 *
 * Two phases. `prepare*` runs before any byte is sent and fails with a normal
 * HTTP error. `stream` then owns the response: from there nothing throws, an
 * error becomes an `error` event, and the reply's row always ends in
 * `complete`, `stopped` or `error`.
 */
@Injectable()
export class TaliStreamService implements BeforeApplicationShutdown {
  private readonly logger = new Logger(TaliStreamService.name);
  private readonly active = new Set<ActiveStream>();
  private shuttingDown = false;

  constructor(
    private readonly conversations: TaliConversationsService,
    @InjectRepository(tali_conversation)
    private readonly conversationRepo: Repository<tali_conversation>,
    @InjectRepository(tali_message)
    private readonly messageRepo: Repository<tali_message>,
    private readonly lock: TaliLockService,
    private readonly budget: TaliBudgetService,
    private readonly llm: TaliLlmService,
    private readonly context: TaliContextService,
  ) {}

  /** Admits a new message: stores it and creates the reply in `streaming`. */
  async prepareMessage(
    userId: string,
    conversationId: string,
    dto: PostMessageDto,
  ): Promise<TaliRun> {
    // Generated in this order: uuidv7 is monotonic, so the reply sorts after
    // the message even when both rows get the same timestamp.
    const userMessageId = uuidv7();
    const assistantMessageId = uuidv7();
    const conversation = await this.admit(
      userId,
      conversationId,
      assistantMessageId,
    );

    try {
      const context = normalizeTaliContext(dto.context);
      await this.messageRepo.save(
        this.messageRepo.create({
          message_id: userMessageId,
          conversation_id: conversationId,
          role: TaliMessageRole.USER,
          content: dto.message,
          context: context.length ? context : null,
          status: TaliMessageStatus.COMPLETE,
        }),
      );
      if (!conversation.title) {
        await this.conversationRepo.update(
          { conversation_id: conversationId },
          { title: makeTaliTitle(dto.message) },
        );
      }
      await this.createReply(conversationId, assistantMessageId);

      return {
        userId,
        conversationId,
        userMessageId,
        announceUserMessage: true,
        assistantMessageId,
        message: dto.message,
        context,
      };
    } catch (error) {
      await this.lock.release(conversationId, assistantMessageId);
      throw error;
    }
  }

  /**
   * Admits a retry: drops what follows the last `user` message (its reply and
   * tool messages — no versions are kept) and answers it again with the
   * context stored on it.
   */
  async prepareRegenerate(
    userId: string,
    conversationId: string,
  ): Promise<TaliRun> {
    const assistantMessageId = uuidv7();
    await this.admit(userId, conversationId, assistantMessageId);

    try {
      const lastUser = await this.messageRepo.findOne({
        where: { conversation_id: conversationId, role: TaliMessageRole.USER },
        order: { created_at: "DESC", message_id: "DESC" },
      });
      if (!lastUser) {
        throw new TaliException(
          HttpStatus.CONFLICT,
          TALI_ERROR.NOTHING_TO_REGENERATE,
          "This conversation has no message to answer again.",
        );
      }

      const since = new Date(lastUser.created_at);
      const candidates = await this.messageRepo.find({
        select: { message_id: true, created_at: true },
        where: {
          conversation_id: conversationId,
          created_at: MoreThanOrEqual(since),
        },
      });
      const laterIds = candidates
        .filter((row) => {
          const at = new Date(row.created_at).getTime();
          return (
            at > since.getTime() ||
            (at === since.getTime() && row.message_id > lastUser.message_id)
          );
        })
        .map((row) => row.message_id);
      if (laterIds.length) {
        await this.messageRepo.delete({ message_id: In(laterIds) });
      }

      await this.createReply(conversationId, assistantMessageId);

      return {
        userId,
        conversationId,
        userMessageId: lastUser.message_id,
        announceUserMessage: false,
        assistantMessageId,
        message: lastUser.content,
        context: normalizeTaliContext(lastUser.context),
      };
    } catch (error) {
      await this.lock.release(conversationId, assistantMessageId);
      throw error;
    }
  }

  /** Streams the reply. Never throws; always ends the response. */
  async stream(run: TaliRun, res: Response): Promise<void> {
    const entry: ActiveStream = {
      abort: new AbortController(),
      shutdown: false,
      done: Promise.resolve(),
    };
    entry.done = this.execute(run, res, entry);
    this.active.add(entry);
    try {
      await entry.done;
    } finally {
      this.active.delete(entry);
    }
  }

  /**
   * Ends the open streams before the server stops. It has to be this hook:
   * Nest closes the HTTP server next, and that waits for open responses.
   */
  async beforeApplicationShutdown(): Promise<void> {
    this.shuttingDown = true;
    const entries = [...this.active];
    for (const entry of entries) {
      entry.shutdown = true;
      entry.abort.abort();
    }
    await Promise.allSettled(entries.map((entry) => entry.done));
  }

  /**
   * The checks made before the stream, in order: conversation owned, lock,
   * budget of the day, model reachable. Returns with the lock held.
   */
  private async admit(
    userId: string,
    conversationId: string,
    lockOwner: string,
  ): Promise<tali_conversation> {
    if (this.shuttingDown) {
      throw taliUnavailable("The server is shutting down.");
    }
    const conversation = await this.conversations.findOwned(
      userId,
      conversationId,
    );
    if (!(await this.lock.acquire(conversationId, lockOwner))) {
      throw taliBusy();
    }
    try {
      await this.budget.assertAvailable(userId);
      if (!this.llm.isAvailable()) {
        throw taliUnavailable("The assistant is not configured.");
      }
    } catch (error) {
      await this.lock.release(conversationId, lockOwner);
      throw error;
    }
    return conversation;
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

  private async createReply(
    conversationId: string,
    assistantMessageId: string,
  ): Promise<void> {
    await this.failLeftoverStreams(conversationId);
    await this.messageRepo.save(
      this.messageRepo.create({
        message_id: assistantMessageId,
        conversation_id: conversationId,
        role: TaliMessageRole.ASSISTANT,
        content: "",
        status: TaliMessageStatus.STREAMING,
        model: this.llm.model(),
      }),
    );
    await this.conversations.touch(conversationId);
  }

  private async execute(
    run: TaliRun,
    res: Response,
    entry: ActiveStream,
  ): Promise<void> {
    const startedAt = Date.now();
    const sse = new TaliSseWriter(res);
    const { abort } = entry;

    let clientGone = false;
    let timedOut = false;
    // Stop: the client drops the request. `res` is the one to listen to; since
    // Node 16 `req` emits "close" as soon as the POST body has been read.
    res.on("close", () => {
      if (!res.writableEnded) {
        clientGone = true;
        abort.abort();
      }
    });
    const ping = setInterval(() => sse.ping(), TALI_PING_INTERVAL_MS);
    const timeout = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, TALI_STREAM_TIMEOUT_MS);

    let text = "";
    let usage: { in: number; out: number } | null = null;
    let promptChars = 0;
    let llmStarted = false;
    let skipped = 0;
    let failure: TaliErrorCode | null = null;
    let status: TaliMessageStatus = TaliMessageStatus.ERROR;
    let code: TaliErrorCode | null = null;
    let tokensIn = 0;
    let tokensOut = 0;

    try {
      try {
        sse.open();
        sse.event(
          "message.start",
          run.announceUserMessage
            ? {
                userMessageId: run.userMessageId,
                assistantMessageId: run.assistantMessageId,
              }
            : { assistantMessageId: run.assistantMessageId },
        );

        const resolved = await this.context.resolve(run.userId, run.context);
        skipped = resolved.skipped.length;
        for (const ref of resolved.skipped) {
          sse.event("context.skipped", ref);
        }

        const messages = buildTaliMessages({
          blocks: resolved.blocks,
          history: await this.loadHistory(run),
          message: run.message,
        });
        promptChars = countPromptChars(messages);

        if (!abort.signal.aborted) {
          llmStarted = true;
          for await (const event of this.llm.stream(messages, abort.signal)) {
            if (event.usage) usage = event.usage;
            if (event.text) {
              text += event.text;
              sse.event("text.delta", { text: event.text });
            }
          }
          // The model spent its whole output on reasoning, or sent nothing.
          if (!abort.signal.aborted && !text) {
            failure = TALI_ERROR.UPSTREAM_ERROR;
          }
        }
      } catch (error) {
        // An abort surfaces here too; the flags below tell why it happened.
        if (!abort.signal.aborted) {
          const upstreamStatus = (error as { status?: number }).status;
          failure =
            upstreamStatus === HttpStatus.TOO_MANY_REQUESTS
              ? TALI_ERROR.RATE_LIMITED
              : TALI_ERROR.UPSTREAM_ERROR;
          this.logger.warn(
            `Tali stream failed: ${(error as Error).name}` +
              (upstreamStatus ? ` (upstream status ${upstreamStatus})` : ""),
          );
        }
      }

      if (entry.shutdown) {
        code = TALI_ERROR.SHUTDOWN;
      } else if (timedOut) {
        code = TALI_ERROR.TIMEOUT;
      } else if (clientGone) {
        status = TaliMessageStatus.STOPPED;
      } else if (failure) {
        code = failure;
      } else {
        status = TaliMessageStatus.COMPLETE;
      }

      // Real usage for a reply that ran to its end; an estimate otherwise.
      if (llmStarted) {
        const real = status === TaliMessageStatus.COMPLETE ? usage : null;
        tokensIn = real ? real.in : estimateTokens(promptChars);
        tokensOut = real ? real.out : estimateTokens(text.length);
      }

      const persistError = await this.persistReply(run, {
        text,
        status,
        tokensIn: llmStarted ? tokensIn : null,
        tokensOut: llmStarted ? tokensOut : null,
      });
      if (persistError) {
        status = TaliMessageStatus.ERROR;
        code = persistError;
      }

      // An error that produced no text is not charged.
      if (llmStarted && (status !== TaliMessageStatus.ERROR || text)) {
        await this.budget.add(run.userId, tokensIn + tokensOut);
      }

      if (code) {
        sse.event("error", { code });
      } else {
        sse.event("message.end", {
          status,
          usage: { in: tokensIn, out: tokensOut },
        });
      }
    } catch (error) {
      // Nothing above is expected to throw; if it does, the response still ends.
      this.logger.error(
        `Tali stream crashed: ${(error as Error).name}`,
        (error as Error).stack,
      );
      code = code ?? TALI_ERROR.UPSTREAM_ERROR;
      status = TaliMessageStatus.ERROR;
    } finally {
      clearInterval(ping);
      clearTimeout(timeout);
      // Only removes the lock if it still holds this reply's id.
      await this.lock.release(run.conversationId, run.assistantMessageId);
      sse.end();
      // One line per message, never any content.
      this.logger.log(
        `Tali message: conversation=${run.conversationId} status=${status}` +
          ` code=${code ?? "-"} durationMs=${Date.now() - startedAt}` +
          ` toolRounds=0 tokensIn=${tokensIn} tokensOut=${tokensOut}` +
          ` contextRead=${run.context.length - skipped} contextSkipped=${skipped}`,
      );
    }
  }

  /** Earlier `user` and `assistant` messages, replies in `error` left out. */
  private async loadHistory(run: TaliRun) {
    const rows = await this.messageRepo.find({
      where: {
        conversation_id: run.conversationId,
        role: In([TaliMessageRole.USER, TaliMessageRole.ASSISTANT]),
        status: In([TaliMessageStatus.COMPLETE, TaliMessageStatus.STOPPED]),
      },
      order: { created_at: "DESC", message_id: "DESC" },
      take: HISTORY_ROWS,
    });
    return selectTaliHistory(
      rows.filter(
        (row) =>
          row.message_id !== run.userMessageId &&
          row.message_id !== run.assistantMessageId,
      ),
    );
  }

  /**
   * Stores the reply's final state. Returns an error code when it could not:
   * the conversation was deleted while the reply streamed (its rows went with
   * it, so nothing is kept), or the database failed.
   */
  private async persistReply(
    run: TaliRun,
    reply: {
      text: string;
      status: TaliMessageStatus;
      tokensIn: number | null;
      tokensOut: number | null;
    },
  ): Promise<TaliErrorCode | null> {
    try {
      const result = await this.messageRepo.update(
        { message_id: run.assistantMessageId },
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
}
