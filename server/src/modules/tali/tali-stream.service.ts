import {
  BeforeApplicationShutdown,
  HttpStatus,
  Injectable,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";
import { uuidv7 } from "uuidv7";

import type { tali_conversation } from "@entities/taliConversation.entity";
import {
  TaliContextRef,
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
  isForeignKeyViolation,
  TaliMessagesService,
} from "./tali-messages.service";
import { buildTaliMessages, countPromptChars } from "./tali-prompt";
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
  taliNotFound,
  taliUnavailable,
} from "./tali.errors";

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
  /**
   * When the conversation's lock was taken. The cut-off counts from here, not
   * from the start of the stream, so the lock always outlives the reply.
   */
  lockedAt: number;
}

interface ActiveStream {
  abort: AbortController;
  shutdown: boolean;
  done: Promise<void>;
}

/**
 * Runs a step of the stream that takes no signal of its own. Null when the
 * stream was aborted: before the step, which then does not run, or during it,
 * which then stops being waited for.
 */
const unlessAborted = <T>(
  signal: AbortSignal,
  step: () => Promise<T>,
): Promise<T | null> => {
  if (signal.aborted) return Promise.resolve(null);

  return new Promise<T | null>((resolve, reject) => {
    const onAbort = () => resolve(null);
    signal.addEventListener("abort", onAbort, { once: true });
    // Settling twice is a no-op: a step that fails after the abort is ignored.
    step().then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
};

/**
 * Sends a message to the model and streams the reply as server-sent events.
 *
 * Two phases. `prepare*` runs before any byte is sent and fails with a normal
 * HTTP error. `stream` then owns the response: from there nothing throws, an
 * error becomes an `error` event, and the reply's row always ends in
 * `complete`, `stopped` or `error`.
 *
 * This service keeps the admission (lock, budget) and the stream. The rows
 * themselves are written and read by `TaliMessagesService`.
 */
@Injectable()
export class TaliStreamService implements BeforeApplicationShutdown {
  private readonly logger = new Logger(TaliStreamService.name);
  private readonly active = new Set<ActiveStream>();
  private shuttingDown = false;

  constructor(
    private readonly conversations: TaliConversationsService,
    private readonly messages: TaliMessagesService,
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
    const { conversation, lockedAt } = await this.admit(
      userId,
      conversationId,
      assistantMessageId,
    );

    try {
      const context = normalizeTaliContext(dto.context);
      await this.messages.recordUserMessage(conversation, {
        messageId: userMessageId,
        content: dto.message,
        context,
      });
      await this.messages.createReply(
        conversationId,
        assistantMessageId,
        this.llm.model(),
      );

      return {
        userId,
        conversationId,
        userMessageId,
        announceUserMessage: true,
        assistantMessageId,
        message: dto.message,
        context,
        lockedAt,
      };
    } catch (error) {
      await this.lock.release(conversationId, assistantMessageId);
      throw this.toPrepareError(error);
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
    const { lockedAt } = await this.admit(
      userId,
      conversationId,
      assistantMessageId,
    );

    try {
      const lastUser =
        await this.messages.rewindToLastUserMessage(conversationId);
      if (!lastUser) {
        throw new TaliException(
          HttpStatus.CONFLICT,
          TALI_ERROR.NOTHING_TO_REGENERATE,
          "This conversation has no message to answer again.",
        );
      }

      await this.messages.createReply(
        conversationId,
        assistantMessageId,
        this.llm.model(),
      );

      return {
        userId,
        conversationId,
        userMessageId: lastUser.message_id,
        announceUserMessage: false,
        assistantMessageId,
        message: lastUser.content,
        context: normalizeTaliContext(lastUser.context),
        lockedAt,
      };
    } catch (error) {
      await this.lock.release(conversationId, assistantMessageId);
      throw this.toPrepareError(error);
    }
  }

  /** Streams the reply. Never throws; always ends the response. */
  async stream(run: TaliRun, res: Response): Promise<void> {
    const entry: ActiveStream = {
      abort: new AbortController(),
      shutdown: false,
      done: Promise.resolve(),
    };
    // Admitted before the shutdown began, but not yet in `active` when it
    // went through the open streams: this one ends itself, without the model.
    if (this.shuttingDown) {
      entry.shutdown = true;
      entry.abort.abort();
    }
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
  ): Promise<{ conversation: tali_conversation; lockedAt: number }> {
    if (this.shuttingDown) {
      throw taliUnavailable("The server is shutting down.");
    }
    const conversation = await this.conversations.findOwned(
      userId,
      conversationId,
    );
    // Read before the lock is asked for: never later than its real start.
    const lockedAt = Date.now();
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
    return { conversation, lockedAt };
  }

  /**
   * The conversation can be deleted between the admission and the insert of
   * its rows, which then point to nothing: that is a 404, not a 500.
   */
  private toPrepareError(error: unknown): unknown {
    return isForeignKeyViolation(error) ? taliNotFound() : error;
  }

  private async execute(
    run: TaliRun,
    res: Response,
    entry: ActiveStream,
  ): Promise<void> {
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
    // The client may have left while the message was prepared: "close" was
    // then emitted before anyone listened.
    if (res.destroyed || res.closed) {
      clientGone = true;
      abort.abort();
    }
    const ping = setInterval(() => sse.ping(), TALI_PING_INTERVAL_MS);
    // Counted from the lock, so the time spent preparing is not given back.
    const cutOff = () => {
      timedOut = true;
      abort.abort();
    };
    const remainingMs = TALI_STREAM_TIMEOUT_MS - (Date.now() - run.lockedAt);
    const timeout = remainingMs > 0 ? setTimeout(cutOff, remainingMs) : null;
    if (!timeout) cutOff();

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
    // Whether the reply's row left `streaming`, and the client got its last
    // event: what the fallback below still has to do.
    let persisted = false;
    let finalEventSent = false;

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

        // Neither read takes a signal: an abort (stop, cut-off, shutdown)
        // skips them or stops waiting for them.
        const resolved = await unlessAborted(abort.signal, () =>
          this.context.resolve(run.userId, run.context),
        );
        skipped = resolved?.skipped.length ?? 0;
        for (const ref of resolved?.skipped ?? []) {
          sse.event("context.skipped", ref);
        }

        const history = await unlessAborted(abort.signal, () =>
          this.messages.loadHistory(run.conversationId, [
            run.userMessageId,
            run.assistantMessageId,
          ]),
        );

        if (resolved && history && !abort.signal.aborted) {
          const messages = buildTaliMessages({
            blocks: resolved.blocks,
            history,
            message: run.message,
          });
          promptChars = countPromptChars(messages);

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

      // The provider's usage whenever it sent one, whatever the outcome: that
      // is what was billed. Otherwise an estimate of what was sent and
      // produced.
      const realUsage = usage as { in: number; out: number } | null;
      if (llmStarted) {
        tokensIn = realUsage ? realUsage.in : estimateTokens(promptChars);
        tokensOut = realUsage ? realUsage.out : estimateTokens(text.length);
      }

      const persistError = await this.messages.persistReply(
        run.assistantMessageId,
        {
          text,
          status,
          tokensIn: llmStarted ? tokensIn : null,
          tokensOut: llmStarted ? tokensOut : null,
        },
      );
      persisted = true;
      if (persistError) {
        status = TaliMessageStatus.ERROR;
        code = persistError;
      }

      // A real usage is always charged. An estimate is not when the reply
      // failed without producing any text.
      if (
        llmStarted &&
        (realUsage || status !== TaliMessageStatus.ERROR || text)
      ) {
        try {
          await this.budget.add(run.userId, tokensIn + tokensOut);
        } catch (error) {
          // The reply is stored: a lost debit must not turn it into an error.
          this.logger.error(
            `Could not charge a Tali reply: ${(error as Error).name}`,
          );
        }
      }

      if (code) {
        sse.event("error", { code });
      } else {
        sse.event("message.end", {
          status,
          usage: { in: tokensIn, out: tokensOut },
        });
      }
      finalEventSent = true;
    } catch (error) {
      // Nothing above is expected to throw; if it does, the reply's row still
      // leaves `streaming` and the client still gets a last event.
      this.logger.error(
        `Tali stream crashed: ${(error as Error).name}`,
        (error as Error).stack,
      );
      code = code ?? TALI_ERROR.UPSTREAM_ERROR;
      if (!persisted) {
        status = TaliMessageStatus.ERROR;
        await this.messages
          .persistReply(run.assistantMessageId, {
            text,
            status,
            tokensIn: llmStarted ? tokensIn : null,
            tokensOut: llmStarted ? tokensOut : null,
          })
          .catch(() => undefined);
      }
      // A row already stored keeps its status, and the log line below says
      // that one: only the client is told the stream broke.
      if (!finalEventSent) {
        try {
          sse.event("error", { code });
        } catch {
          // The response cannot be written to; `finally` still ends it.
        }
      }
    } finally {
      clearInterval(ping);
      if (timeout) clearTimeout(timeout);
      // Only removes the lock if it still holds this reply's id.
      await this.lock.release(run.conversationId, run.assistantMessageId);
      sse.end();
      // One line per message, never any content. The duration counts from the
      // lock, like the cut-off.
      this.logger.log(
        `Tali message: conversation=${run.conversationId} status=${status}` +
          ` code=${code ?? "-"} durationMs=${Date.now() - run.lockedAt}` +
          ` toolRounds=0 tokensIn=${tokensIn} tokensOut=${tokensOut}` +
          ` contextRead=${run.context.length - skipped} contextSkipped=${skipped}`,
      );
    }
  }
}
