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

import { TaliAttachmentsService } from "./attachments/tali-attachments.service";
import {
  normalizeTaliContext,
  TaliContextService,
} from "./context/tali-context.service";
import { PostMessageDto, TaliContextKind } from "./dto/postMessage.dto";
import { RegenerateDto } from "./dto/regenerate.dto";
import { TaliBudgetService } from "./tali-budget.service";
import { TaliConversationsService } from "./tali-conversations.service";
import {
  describeProviderError,
  isMalformedToolCall,
  TaliLlmMessage,
  TaliLlmService,
  TaliLlmToolCall,
} from "./tali-llm.service";
import { TaliLockService } from "./tali-lock.service";
import {
  isForeignKeyViolation,
  TaliMessagesService,
} from "./tali-messages.service";
import {
  buildTaliMessages,
  countPromptChars,
  formatTaliAttachments,
  TALI_ANSWER_NOW,
  taliToolError,
} from "./tali-prompt";
import { TaliSseWriter } from "./tali-sse";
import { resolveTaliTimeZone } from "./tali-time";
import {
  estimateTokens,
  isTaliWriteToolsEnabled,
  TALI_MAX_TOOL_CALLS_PER_ROUND,
  TALI_MAX_TOOL_ROUNDS,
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
import { TaliToolsService, TaliWriteRun } from "./tools/tali-tools.service";
import { parseToolArguments, TALI_TOOLS } from "./tools/tali-tools";
import { TALI_WRITE_TOOLS } from "./tools/tali-write-tools";

/**
 * Context elements that carry text written by others: the job offer, and a
 * simulation's debrief (the interviewer's lines come from the offer).
 */
const EXTERNAL_CONTEXT = new Set<TaliContextKind>([
  TaliContextKind.APPLICATION,
  TaliContextKind.OFFER,
  TaliContextKind.SIMULATION,
]);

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
  /** The user's IANA time zone, checked: dates are written in it. */
  timeZone: string;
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
    private readonly tools: TaliToolsService,
    private readonly attachments: TaliAttachmentsService,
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

    let linked = false;
    try {
      const context = normalizeTaliContext(dto.context);
      // First: a file missing or already sent refuses the message (404)
      // before anything is stored. Not one transaction with the insert: if
      // the insert fails, the files are unlinked below; only a crash between
      // the two leaves them on a message that does not exist, where the user
      // no longer sees them and the purge of the conversation removes them.
      await this.attachments.link(
        userId,
        dto.attachmentIds ?? [],
        conversationId,
        userMessageId,
      );
      linked = Boolean(dto.attachmentIds?.length);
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
        timeZone: resolveTaliTimeZone(dto.timeZone),
        lockedAt,
      };
    } catch (error) {
      // The message was not stored: its files go back to the user, unsent.
      if (linked) {
        await this.attachments.unlink(userMessageId).catch(() => undefined);
      }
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
    dto: RegenerateDto = {},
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
        timeZone: resolveTaliTimeZone(dto.timeZone),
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

  /**
   * Runs the tool calls of a round, one after the other, and returns what goes
   * back to the model, one `tool` message per call. A known tool is shown
   * (`tool.start`, then `tool.end`) and stored; its label comes from the
   * database, so `tool.start` is sent once the read is done. Calls past the
   * cap of a round, tools that do not exist and invalid arguments are only
   * answered with an error. Stops at an abort: the reply is over.
   */
  private async runTools(
    run: TaliRun,
    calls: TaliLlmToolCall[],
    sse: TaliSseWriter,
    abort: AbortController,
    writes?: TaliWriteRun,
  ): Promise<TaliLlmMessage[]> {
    const results: TaliLlmMessage[] = [];
    for (const [index, call] of calls.entries()) {
      if (index >= TALI_MAX_TOOL_CALLS_PER_ROUND) {
        results.push({
          role: "tool",
          tool_call_id: call.id,
          content: taliToolError("too_many_calls"),
        });
        continue;
      }
      // The reads take no signal: an abort stops waiting for them. A write
      // that already started still ends, and its receipt is stored: only the
      // event is lost, and the conversation shows it when read again.
      const outcome = await unlessAborted(abort.signal, () =>
        this.tools.execute(
          run.userId,
          call,
          run.timeZone,
          run.conversationId,
          writes,
        ),
      );
      if (!outcome) break;

      if (outcome.action) {
        sse.event("action", { callId: call.id, action: outcome.action });
      }

      if (outcome.part) {
        const { tool, labelKey, labelParams } = outcome.part;
        sse.event("tool.start", {
          callId: call.id,
          tool,
          labelKey,
          labelParams: labelParams ?? {},
        });
        await this.messages.recordToolCall(
          run.conversationId,
          outcome.part,
          outcome.ok,
        );
        sse.event("tool.end", { callId: call.id, ok: outcome.ok });
      }
      results.push({
        role: "tool",
        tool_call_id: call.id,
        content: outcome.output,
      });
    }
    return results;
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

    // The write tools, when on: the reply the actions belong to, and their
    // count against the cap of a reply.
    const writes: TaliWriteRun | undefined = isTaliWriteToolsEnabled()
      ? { messageId: run.assistantMessageId, count: 0 }
      : undefined;
    const offered = writes ? [...TALI_TOOLS, ...TALI_WRITE_TOOLS] : TALI_TOOLS;

    let text = "";
    // Tokens of the rounds already over, and the round under way: every round
    // is billed, tool rounds included.
    const spent = { in: 0, out: 0, real: false };
    let round: {
      promptChars: number;
      outChars: number;
      usage: { in: number; out: number } | null;
    } | null = null;
    // The provider's usage when it sent one, an estimate of what was sent and
    // produced otherwise.
    const settleRound = () => {
      if (!round) return;
      spent.in += round.usage?.in ?? estimateTokens(round.promptChars);
      spent.out += round.usage?.out ?? estimateTokens(round.outChars);
      if (round.usage) spent.real = true;
      round = null;
    };
    let toolRounds = 0;
    // Whether the last round stopped at the output cap.
    let truncated = false;
    let llmStarted = false;
    let skipped = 0;
    let filesSent = 0;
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
          this.context.resolve(run.userId, run.context, run.timeZone),
        );
        skipped = resolved?.skipped.length ?? 0;
        for (const ref of resolved?.skipped ?? []) {
          sse.event("context.skipped", ref);
        }

        // The files of the message answered, in full; those of earlier
        // messages, an entry each. Unreadable here, the message goes on
        // without them: the model is not told of files it cannot read.
        const files = await unlessAborted(abort.signal, () =>
          this.attachments
            .forPrompt(run.conversationId, run.userMessageId)
            .catch((error: unknown) => {
              this.logger.warn(
                `Tali attachments unavailable: ${(error as Error).name}`,
              );
              return { current: [], earlier: [] };
            }),
        );
        filesSent = files?.current.length ?? 0;
        // An offer or a file in the prompt, this message's or an earlier
        // one's (whose text is sent too): text written by others, so every
        // write of the reply waits for Confirm.
        if (
          writes &&
          (filesSent > 0 ||
            (files?.earlier.length ?? 0) > 0 ||
            resolved?.blocks.some((block) => EXTERNAL_CONTEXT.has(block.kind)))
        ) {
          writes.external = true;
        }

        const history = await unlessAborted(abort.signal, () =>
          this.messages.loadHistory(run.conversationId, [
            run.userMessageId,
            run.assistantMessageId,
          ]),
        );

        if (resolved && history && !abort.signal.aborted) {
          const messages: TaliLlmMessage[] = buildTaliMessages({
            blocks: resolved.blocks,
            files: files ? formatTaliAttachments(files) : [],
            history,
            message: run.message,
            now: new Date(),
            timeZone: run.timeZone,
            writes: Boolean(writes),
          });

          llmStarted = true;
          // Rounds of tool calls, at most TALI_MAX_TOOL_ROUNDS; then one more
          // call without tools, which can only answer.
          // Set when the model botched a tool call: the next call, the last,
          // goes without tools and can only answer.
          let forceAnswer = false;
          // The text the botched round streamed, which the last call
          // continues. Its calls are dropped; its text stays: it goes back to
          // the model as the start of its answer, so the last call carries on
          // from it instead of starting the answer again.
          let continuation = "";
          const answerWithoutTools = (partial: string) => {
            continuation = partial;
            forceAnswer = true;
          };
          for (;;) {
            const offerTools =
              !forceAnswer && toolRounds < TALI_MAX_TOOL_ROUNDS;
            const continuing = Boolean(continuation);
            // A copy: the conversation grows after the round. The call
            // without tools is told to answer in text: without that,
            // gpt-oss still writes a tool call, which Groq refuses. The
            // continued text comes after the instruction, last.
            const request: TaliLlmMessage[] = offerTools
              ? [...messages]
              : [
                  ...messages,
                  { role: "system", content: TALI_ANSWER_NOW },
                  ...(continuing
                    ? [{ role: "assistant" as const, content: continuation }]
                    : []),
                ];
            round = {
              promptChars: countPromptChars(request),
              outChars: 0,
              usage: null,
            };
            let roundText = "";
            let calls: TaliLlmToolCall[] = [];
            truncated = false;
            try {
              for await (const event of this.llm.stream(
                request,
                abort.signal,
                offerTools ? offered : undefined,
              )) {
                if (event.usage) round.usage = event.usage;
                if (event.truncated) truncated = true;
                if (event.text) {
                  // Text of an earlier round stays; a new round starts a new
                  // paragraph, unless it continues the botched round's text.
                  const piece =
                    !roundText && text && !continuing
                      ? `\n\n${event.text}`
                      : event.text;
                  roundText += event.text;
                  text += piece;
                  round.outChars += event.text.length;
                  sse.event("text.delta", { text: piece });
                }
                if (event.toolCalls) {
                  calls = event.toolCalls;
                  round.outChars += countPromptChars([
                    { role: "assistant", content: null, tool_calls: calls },
                  ]);
                }
              }
            } catch (error) {
              if (
                !offerTools ||
                abort.signal.aborted ||
                !isMalformedToolCall(error)
              ) {
                throw error;
              }
              // Groq refused the tool call the model wrote. The round is
              // played again once, without tools. It is charged only if Groq
              // sent its usage.
              if (round.usage) settleRound();
              else round = null;
              // The provider's reason, without the call it refused.
              this.logger.warn(
                "Tali tool call refused by the provider; answering without tools: " +
                  describeProviderError(error),
              );
              answerWithoutTools(roundText);
              continue;
            }
            settleRound();
            if (!calls.length || !offerTools || abort.signal.aborted) break;

            // Arguments that are not JSON: the same retry, without running
            // any of the round's calls.
            if (
              calls.some(
                (call) => parseToolArguments(call.function.arguments) === null,
              )
            ) {
              this.logger.warn(
                "Tali tool call with malformed arguments; answering without tools",
              );
              answerWithoutTools(roundText);
              continue;
            }

            toolRounds++;
            messages.push({
              role: "assistant",
              content: roundText || null,
              tool_calls: calls,
            });
            for (const result of await this.runTools(
              run,
              calls,
              sse,
              abort,
              writes,
            )) {
              messages.push(result);
            }
            if (abort.signal.aborted) break;
          }
          // The answer reached the output cap: its text is kept, but it is
          // not complete. A cap reached before any text leaves nothing to
          // continue, so it is told like a reply that never came.
          if (!abort.signal.aborted && truncated && text) {
            failure = TALI_ERROR.TRUNCATED;
          } else if (!abort.signal.aborted && !text) {
            failure = TALI_ERROR.UPSTREAM_ERROR;
          }
        }
      } catch (error) {
        // An abort surfaces here too; the flags below tell why it happened.
        if (!abort.signal.aborted) {
          // A 429 here is Groq's own limit (tokens per minute of the
          // account, shared by every user), not the user's throttler, which
          // refuses before the stream: it has a code of its own. The SDK has
          // already waited its `retry-after` once (`maxRetries: 1`). Text
          // streamed by an earlier round is kept, as for any failure.
          const upstreamStatus = (error as { status?: number }).status;
          failure =
            upstreamStatus === HttpStatus.TOO_MANY_REQUESTS
              ? TALI_ERROR.PROVIDER_BUSY
              : TALI_ERROR.UPSTREAM_ERROR;
          this.logger.warn(
            `Tali stream failed: ${describeProviderError(error)}`,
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
      // produced. A round cut by an error or an abort counts too. A real
      // usage is always charged; an estimate is not when the reply failed
      // without producing any text. What is stored on the reply is what is
      // debited, by the same rule: zero when nothing is.
      settleRound();
      const charged =
        llmStarted &&
        (spent.real || status !== TaliMessageStatus.ERROR || Boolean(text));
      if (charged) {
        tokensIn = spent.in;
        tokensOut = spent.out;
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

      if (charged) {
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
          ` toolRounds=${toolRounds} tokensIn=${tokensIn} tokensOut=${tokensOut}` +
          ` contextRead=${run.context.length - skipped} contextSkipped=${skipped}` +
          ` files=${filesSent} actions=${writes?.count ?? 0}`,
      );
    }
  }
}
