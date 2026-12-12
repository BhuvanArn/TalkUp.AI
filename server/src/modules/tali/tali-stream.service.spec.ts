import { Logger } from "@nestjs/common";

import {
  TaliMessageRole,
  TaliMessageStatus,
} from "@entities/taliMessage.entity";
import { FakeSseResponse } from "@src/test/utils/fake-sse-response";

import { TaliContextKind } from "./dto/postMessage.dto";
import type { TaliLlmEvent } from "./tali-llm.service";
import { TaliRun, TaliStreamService } from "./tali-stream.service";
import { TALI_ERROR, TaliException } from "./tali.errors";

const USER = "user-1";
const CONVERSATION = "019ac5a6-ada7-7a96-9a38-0000000000c1";
const APP = "019ac5a6-ada7-7a96-9a38-0000000000a1";

const run = (patch: Partial<TaliRun> = {}): TaliRun => ({
  userId: USER,
  conversationId: CONVERSATION,
  userMessageId: "m-user",
  announceUserMessage: true,
  assistantMessageId: "m-assistant",
  message: "What is missing from my CV?",
  context: [],
  lockedAt: Date.now(),
  ...patch,
});

/** A Groq stream that sends everything at once. */
const streamOf = (...events: TaliLlmEvent[]) =>
  async function* () {
    for (const event of events) yield event;
  };

/**
 * A Groq stream that sends its first events, then waits. Like the SDK, it
 * ends without an error when the request is aborted.
 */
const hangingStream = (...first: TaliLlmEvent[]) =>
  async function* (_messages: unknown, signal: AbortSignal) {
    for (const event of first) yield event;
    await new Promise<void>((resolve) => {
      signal.addEventListener("abort", () => resolve());
    });
  };

const failingStream = (error: unknown, ...first: TaliLlmEvent[]) =>
  async function* () {
    for (const event of first) yield event;
    throw error;
  };

const waitFor = async (condition: () => boolean) => {
  for (let i = 0; i < 200 && !condition(); i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  expect(condition()).toBe(true);
};

describe("TaliStreamService", () => {
  let service: TaliStreamService;
  let conversations: { findOwned: jest.Mock };
  let messages: {
    recordUserMessage: jest.Mock;
    createReply: jest.Mock;
    rewindToLastUserMessage: jest.Mock;
    loadHistory: jest.Mock;
    persistReply: jest.Mock;
  };
  let lock: { acquire: jest.Mock; release: jest.Mock };
  let budget: { assertAvailable: jest.Mock; add: jest.Mock };
  let llm: { isAvailable: jest.Mock; model: jest.Mock; stream: jest.Mock };
  let context: { resolve: jest.Mock };
  let res: FakeSseResponse;
  let logSpy: jest.SpyInstance;

  beforeEach(() => {
    conversations = {
      findOwned: jest
        .fn()
        .mockResolvedValue({ conversation_id: CONVERSATION, title: null }),
    };
    messages = {
      recordUserMessage: jest.fn().mockResolvedValue(undefined),
      createReply: jest.fn().mockResolvedValue(undefined),
      rewindToLastUserMessage: jest.fn().mockResolvedValue(null),
      loadHistory: jest.fn().mockResolvedValue([]),
      persistReply: jest.fn().mockResolvedValue(null),
    };
    lock = {
      acquire: jest.fn().mockResolvedValue(true),
      release: jest.fn().mockResolvedValue(undefined),
    };
    budget = {
      assertAvailable: jest.fn().mockResolvedValue(undefined),
      add: jest.fn().mockResolvedValue(undefined),
    };
    llm = {
      isAvailable: jest.fn().mockReturnValue(true),
      model: jest.fn().mockReturnValue("openai/gpt-oss-120b"),
      stream: jest.fn(
        streamOf(
          { text: "Your CV " },
          { text: "lacks SQL." },
          { usage: { in: 120, out: 7 } },
        ),
      ),
    };
    context = {
      resolve: jest.fn().mockResolvedValue({ blocks: [], skipped: [] }),
    };
    service = new TaliStreamService(
      conversations as any,
      messages as any,
      lock as any,
      budget as any,
      llm as any,
      context as any,
    );
    res = new FakeSseResponse();
    logSpy = jest
      .spyOn(Logger.prototype, "log")
      .mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  /** The final state handed over for the reply's row. */
  const stored = () => {
    const call = messages.persistReply.mock.calls.find(
      ([messageId]) => messageId === "m-assistant",
    );
    if (!call) return undefined;
    const reply = call[1];
    return {
      content: reply.text,
      status: reply.status,
      tokens_in: reply.tokensIn,
      tokens_out: reply.tokensOut,
    };
  };

  describe("prepareMessage", () => {
    it("admits the message, then stores it and the reply, under the lock", async () => {
      const result = await service.prepareMessage(USER, CONVERSATION, {
        message: "What is missing from my CV?",
        context: [
          { kind: TaliContextKind.APPLICATION, id: APP },
          { kind: TaliContextKind.APPLICATION, id: APP },
        ],
      });

      expect(conversations.findOwned).toHaveBeenCalledWith(USER, CONVERSATION);
      expect(lock.acquire).toHaveBeenCalledWith(
        CONVERSATION,
        result.assistantMessageId,
      );
      expect(budget.assertAvailable).toHaveBeenCalledWith(USER);

      expect(messages.recordUserMessage).toHaveBeenCalledWith(
        { conversation_id: CONVERSATION, title: null },
        {
          messageId: result.userMessageId,
          content: "What is missing from my CV?",
          // Cleaned: the same element once.
          context: [{ kind: "application", id: APP }],
        },
      );
      expect(messages.createReply).toHaveBeenCalledWith(
        CONVERSATION,
        result.assistantMessageId,
        "openai/gpt-oss-120b",
      );
      expect(
        messages.recordUserMessage.mock.invocationCallOrder[0],
      ).toBeLessThan(messages.createReply.mock.invocationCallOrder[0]);
      // uuidv7 ids: the reply sorts after the message on a timestamp tie.
      expect(result.assistantMessageId > result.userMessageId).toBe(true);
      expect(result).toMatchObject({
        userId: USER,
        conversationId: CONVERSATION,
        announceUserMessage: true,
        message: "What is missing from my CV?",
        context: [{ kind: "application", id: APP }],
      });
      expect(lock.release).not.toHaveBeenCalled();
    });

    it("dates the run from the moment the lock is taken", async () => {
      jest.useFakeTimers({ now: 1_000_000 });
      // The rows take 4 seconds to write: that time is not given back.
      messages.createReply.mockImplementation(async () => {
        jest.advanceTimersByTime(4000);
      });

      const result = await service.prepareMessage(USER, CONVERSATION, {
        message: "Hi",
      });

      expect(result.lockedAt).toBe(1_000_000);
    });

    it("stores an empty context when none was sent", async () => {
      await service.prepareMessage(USER, CONVERSATION, { message: "Next" });

      expect(messages.recordUserMessage.mock.calls[0][1].context).toEqual([]);
    });

    it("answers 404 without taking the lock when the conversation is not the caller's", async () => {
      conversations.findOwned.mockRejectedValue(
        new TaliException(404, TALI_ERROR.NOT_FOUND, "Conversation not found."),
      );

      await expect(
        service.prepareMessage(USER, CONVERSATION, { message: "Hi" }),
      ).rejects.toMatchObject({ status: 404, code: TALI_ERROR.NOT_FOUND });
      expect(lock.acquire).not.toHaveBeenCalled();
    });

    it("answers 409 when a reply is already streaming, and stores nothing", async () => {
      lock.acquire.mockResolvedValue(false);

      await expect(
        service.prepareMessage(USER, CONVERSATION, { message: "Hi" }),
      ).rejects.toMatchObject({ status: 409, code: TALI_ERROR.BUSY });
      expect(budget.assertAvailable).not.toHaveBeenCalled();
      expect(messages.recordUserMessage).not.toHaveBeenCalled();
      // Not ours to release.
      expect(lock.release).not.toHaveBeenCalled();
    });

    it("answers 429 over budget and gives the lock back", async () => {
      budget.assertAvailable.mockRejectedValue(
        new TaliException(429, TALI_ERROR.QUOTA_EXCEEDED, "Daily budget."),
      );

      await expect(
        service.prepareMessage(USER, CONVERSATION, { message: "Hi" }),
      ).rejects.toMatchObject({ status: 429, code: TALI_ERROR.QUOTA_EXCEEDED });
      expect(lock.release).toHaveBeenCalledWith(
        CONVERSATION,
        lock.acquire.mock.calls[0][1],
      );
      expect(messages.recordUserMessage).not.toHaveBeenCalled();
    });

    it("answers 503 without a Groq key and gives the lock back", async () => {
      llm.isAvailable.mockReturnValue(false);

      await expect(
        service.prepareMessage(USER, CONVERSATION, { message: "Hi" }),
      ).rejects.toMatchObject({ status: 503, code: TALI_ERROR.UNAVAILABLE });
      expect(lock.release).toHaveBeenCalledTimes(1);
      expect(messages.recordUserMessage).not.toHaveBeenCalled();
    });

    it.each(["recordUserMessage", "createReply"] as const)(
      "gives the lock back when %s fails",
      async (step) => {
        const boom = new Error("db down");
        messages[step].mockRejectedValue(boom);

        await expect(
          service.prepareMessage(USER, CONVERSATION, { message: "Hi" }),
        ).rejects.toBe(boom);
        expect(lock.release).toHaveBeenCalledTimes(1);
      },
    );

    it.each(["recordUserMessage", "createReply"] as const)(
      "answers 404 when the conversation is deleted before %s",
      async (step) => {
        // What TypeORM throws when the row's conversation is gone.
        messages[step].mockRejectedValue(
          Object.assign(new Error("violates foreign key constraint"), {
            name: "QueryFailedError",
            code: "23503",
          }),
        );

        await expect(
          service.prepareMessage(USER, CONVERSATION, { message: "Hi" }),
        ).rejects.toMatchObject({ status: 404, code: TALI_ERROR.NOT_FOUND });
        expect(lock.release).toHaveBeenCalledTimes(1);
      },
    );
  });

  describe("prepareRegenerate", () => {
    const lastUser = {
      message_id: "m5",
      role: TaliMessageRole.USER,
      content: "Second question",
      context: [{ kind: "cv" }, { kind: "cv" }],
      created_at: new Date("2026-12-09T10:00:00.000Z"),
    };

    it("answers 409 when the conversation has no user message", async () => {
      await expect(
        service.prepareRegenerate(USER, CONVERSATION),
      ).rejects.toMatchObject({
        status: 409,
        code: TALI_ERROR.NOTHING_TO_REGENERATE,
      });
      expect(messages.rewindToLastUserMessage).toHaveBeenCalledWith(
        CONVERSATION,
      );
      expect(lock.release).toHaveBeenCalledTimes(1);
      expect(messages.createReply).not.toHaveBeenCalled();
    });

    it("rewinds to the last user message and answers it again", async () => {
      messages.rewindToLastUserMessage.mockResolvedValue(lastUser);

      const result = await service.prepareRegenerate(USER, CONVERSATION);

      expect(messages.recordUserMessage).not.toHaveBeenCalled();
      expect(messages.createReply).toHaveBeenCalledWith(
        CONVERSATION,
        result.assistantMessageId,
        "openai/gpt-oss-120b",
      );
      expect(result).toEqual({
        userId: USER,
        conversationId: CONVERSATION,
        userMessageId: "m5",
        announceUserMessage: false,
        assistantMessageId: lock.acquire.mock.calls[0][1],
        message: "Second question",
        // The context stored on the message, cleaned again.
        context: [{ kind: "cv" }],
        lockedAt: expect.any(Number),
      });
      expect(lock.release).not.toHaveBeenCalled();
    });

    it("answers without context when the message stored none", async () => {
      messages.rewindToLastUserMessage.mockResolvedValue({
        ...lastUser,
        context: null,
      });

      const result = await service.prepareRegenerate(USER, CONVERSATION);

      expect(result.context).toEqual([]);
    });

    it("answers 409 when a reply is already streaming, and deletes nothing", async () => {
      lock.acquire.mockResolvedValue(false);

      await expect(
        service.prepareRegenerate(USER, CONVERSATION),
      ).rejects.toMatchObject({ status: 409, code: TALI_ERROR.BUSY });
      expect(messages.rewindToLastUserMessage).not.toHaveBeenCalled();
    });

    it("gives the lock back when creating the reply fails", async () => {
      messages.rewindToLastUserMessage.mockResolvedValue(lastUser);
      const boom = new Error("db down");
      messages.createReply.mockRejectedValue(boom);

      await expect(service.prepareRegenerate(USER, CONVERSATION)).rejects.toBe(
        boom,
      );
      expect(lock.release).toHaveBeenCalledTimes(1);
    });

    it("answers 404 when the conversation is deleted before the reply is created", async () => {
      messages.rewindToLastUserMessage.mockResolvedValue(lastUser);
      // Only the driver's error carries the code here.
      messages.createReply.mockRejectedValue(
        Object.assign(new Error("violates foreign key constraint"), {
          driverError: { code: "23503" },
        }),
      );

      await expect(
        service.prepareRegenerate(USER, CONVERSATION),
      ).rejects.toMatchObject({ status: 404, code: TALI_ERROR.NOT_FOUND });
      expect(lock.release).toHaveBeenCalledTimes(1);
    });
  });

  describe("stream", () => {
    it("sends the events in order and stores the complete reply", async () => {
      context.resolve.mockResolvedValue({
        blocks: [
          {
            kind: "application",
            id: APP,
            label: "Product Manager — Qonto",
            text: "Missions: ship the roadmap",
          },
        ],
        skipped: [{ kind: "note", id: "n1" }, { kind: "cv" }],
      });
      const refs = [
        { kind: "application", id: APP },
        { kind: "note", id: "n1" },
        { kind: "cv" },
      ];

      await service.stream(run({ context: refs }), res.asResponse());

      expect(res.statusCode).toBe(200);
      expect(res.headers["Content-Type"]).toBe("text/event-stream");
      expect(res.headersFlushed).toBe(true);
      expect(context.resolve).toHaveBeenCalledWith(USER, refs);
      expect(res.events()).toEqual([
        {
          event: "message.start",
          data: {
            userMessageId: "m-user",
            assistantMessageId: "m-assistant",
          },
        },
        { event: "context.skipped", data: { kind: "note", id: "n1" } },
        { event: "context.skipped", data: { kind: "cv" } },
        { event: "text.delta", data: { text: "Your CV " } },
        { event: "text.delta", data: { text: "lacks SQL." } },
        {
          event: "message.end",
          data: { status: "complete", usage: { in: 120, out: 7 } },
        },
      ]);
      expect(stored()).toEqual({
        content: "Your CV lacks SQL.",
        status: TaliMessageStatus.COMPLETE,
        tokens_in: 120,
        tokens_out: 7,
      });
      expect(budget.add).toHaveBeenCalledWith(USER, 127);
      expect(lock.release).toHaveBeenCalledWith(CONVERSATION, "m-assistant");
      expect(res.writableEnded).toBe(true);
    });

    it("sends the data apart from the instructions, then the history, then the message", async () => {
      context.resolve.mockResolvedValue({
        blocks: [{ kind: "cv", label: "", text: "Five years in product" }],
        skipped: [],
      });
      messages.loadHistory.mockResolvedValue([
        { role: "user", content: "Earlier question" },
        { role: "assistant", content: "Earlier answer" },
      ]);

      await service.stream(run(), res.asResponse());

      // The rows of the turn being answered stay out of the history.
      expect(messages.loadHistory).toHaveBeenCalledWith(CONVERSATION, [
        "m-user",
        "m-assistant",
      ]);

      const [prompt, signal] = llm.stream.mock.calls[0];
      expect(prompt.map((m: { role: string }) => m.role)).toEqual([
        "system",
        "user",
        "user",
        "assistant",
        "user",
      ]);
      expect(prompt[0].content).not.toContain("Five years in product");
      expect(prompt[1].content).toContain(
        '<data source="cv">\nFive years in product\n</data>',
      );
      expect(prompt[2].content).toBe("Earlier question");
      expect(prompt[3].content).toBe("Earlier answer");
      expect(prompt[4].content).toBe("What is missing from my CV?");
      expect(signal).toBeInstanceOf(AbortSignal);
    });

    it("names only the reply at the start of a regenerate", async () => {
      await service.stream(
        run({ announceUserMessage: false }),
        res.asResponse(),
      );

      expect(res.events()[0]).toEqual({
        event: "message.start",
        data: { assistantMessageId: "m-assistant" },
      });
    });

    it("estimates the tokens when the provider sent no usage", async () => {
      llm.stream.mockImplementation(streamOf({ text: "12345678" }));

      await service.stream(run(), res.asResponse());

      const promptChars = llm.stream.mock.calls[0][0].reduce(
        (total: number, m: { content: string }) => total + m.content.length,
        0,
      );
      expect(stored()).toMatchObject({
        status: TaliMessageStatus.COMPLETE,
        tokens_in: Math.ceil(promptChars / 4),
        tokens_out: 2,
      });
    });

    it("logs one line per message, without any content", async () => {
      await service.stream(run(), res.asResponse());

      expect(logSpy).toHaveBeenCalledTimes(1);
      const line: string = logSpy.mock.calls[0][0];
      expect(line).toContain(`conversation=${CONVERSATION}`);
      expect(line).toContain("status=complete");
      expect(line).toContain("toolRounds=0");
      expect(line).toContain("tokensIn=120 tokensOut=7");
      expect(line).not.toContain("CV");
      expect(line).not.toContain("SQL");
    });

    describe("stop", () => {
      it("aborts the model and keeps the partial reply as stopped, with estimated tokens", async () => {
        llm.stream.mockImplementation(hangingStream({ text: "Your CV " }));

        const done = service.stream(run(), res.asResponse());
        await waitFor(() =>
          res.events().some((event) => event.event === "text.delta"),
        );
        res.clientCloses();
        await done;

        const signal: AbortSignal = llm.stream.mock.calls[0][1];
        expect(signal.aborted).toBe(true);
        const promptChars = llm.stream.mock.calls[0][0].reduce(
          (total: number, m: { content: string }) => total + m.content.length,
          0,
        );
        // No usage came through: estimates.
        expect(stored()).toEqual({
          content: "Your CV ",
          status: TaliMessageStatus.STOPPED,
          tokens_in: Math.ceil(promptChars / 4),
          tokens_out: 2,
        });
        expect(budget.add).toHaveBeenCalledWith(
          USER,
          Math.ceil(promptChars / 4) + 2,
        );
        expect(lock.release).toHaveBeenCalledWith(CONVERSATION, "m-assistant");
        // Nothing is written to a client that has gone.
        expect(res.events().map((event) => event.event)).toEqual([
          "message.start",
          "text.delta",
        ]);
      });

      it("charges and stores the real usage of a stopped reply when it came through", async () => {
        llm.stream.mockImplementation(
          hangingStream({ text: "Your CV " }, { usage: { in: 300, out: 40 } }),
        );

        const done = service.stream(run(), res.asResponse());
        await waitFor(() =>
          res.events().some((event) => event.event === "text.delta"),
        );
        res.clientCloses();
        await done;

        expect(stored()).toEqual({
          content: "Your CV ",
          status: TaliMessageStatus.STOPPED,
          tokens_in: 300,
          tokens_out: 40,
        });
        expect(budget.add).toHaveBeenCalledWith(USER, 340);
      });

      it("does not call the model when the client left before the stream began", async () => {
        // The connection closed while the message was being prepared: the
        // "close" event is long gone when the stream starts listening.
        res.clientCloses();

        await service.stream(run(), res.asResponse());

        expect(context.resolve).not.toHaveBeenCalled();
        expect(llm.stream).not.toHaveBeenCalled();
        expect(stored()).toEqual({
          content: "",
          status: TaliMessageStatus.STOPPED,
          tokens_in: null,
          tokens_out: null,
        });
        expect(budget.add).not.toHaveBeenCalled();
        expect(lock.release).toHaveBeenCalledTimes(1);
        expect(logSpy.mock.calls[0][0]).toContain("status=stopped code=-");
      });

      it("does not call the model when the client left while Tali was reading", async () => {
        context.resolve.mockImplementation(async () => {
          res.clientCloses();
          return { blocks: [], skipped: [] };
        });

        await service.stream(run(), res.asResponse());

        expect(llm.stream).not.toHaveBeenCalled();
        expect(stored()).toEqual({
          content: "",
          status: TaliMessageStatus.STOPPED,
          tokens_in: null,
          tokens_out: null,
        });
        expect(budget.add).not.toHaveBeenCalled();
        expect(lock.release).toHaveBeenCalledTimes(1);
      });
    });

    describe("errors during the stream", () => {
      it("turns a failure in the middle into an error event, with no message.end", async () => {
        llm.stream.mockImplementation(
          failingStream(new Error("socket hang up"), { text: "Your CV " }),
        );

        await service.stream(run(), res.asResponse());

        expect(res.events().map((event) => event.event)).toEqual([
          "message.start",
          "text.delta",
          "error",
        ]);
        expect(res.events()[2].data).toEqual({
          code: TALI_ERROR.UPSTREAM_ERROR,
        });
        expect(stored()).toMatchObject({
          content: "Your CV ",
          status: TaliMessageStatus.ERROR,
        });
        // Text came out, so the tokens are counted.
        expect(budget.add).toHaveBeenCalledTimes(1);
        expect(lock.release).toHaveBeenCalledTimes(1);
        expect(res.writableEnded).toBe(true);
      });

      it("reports a 429 from Groq as tali.rate_limited and charges nothing", async () => {
        llm.stream.mockImplementation(
          failingStream(Object.assign(new Error("429"), { status: 429 })),
        );

        await service.stream(run(), res.asResponse());

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.RATE_LIMITED },
        });
        expect(stored()).toMatchObject({ status: TaliMessageStatus.ERROR });
        expect(budget.add).not.toHaveBeenCalled();
      });

      it("treats an empty reply as an upstream error, and charges the usage it was billed", async () => {
        // The model spent its output on reasoning: nothing to show, but billed.
        llm.stream.mockImplementation(streamOf({ usage: { in: 50, out: 9 } }));

        await service.stream(run(), res.asResponse());

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.UPSTREAM_ERROR },
        });
        expect(stored()).toEqual({
          content: "",
          status: TaliMessageStatus.ERROR,
          tokens_in: 50,
          tokens_out: 9,
        });
        expect(budget.add).toHaveBeenCalledWith(USER, 59);
      });

      it("charges nothing for an empty reply that came without usage", async () => {
        llm.stream.mockImplementation(streamOf());

        await service.stream(run(), res.asResponse());

        expect(stored()).toMatchObject({ status: TaliMessageStatus.ERROR });
        expect(budget.add).not.toHaveBeenCalled();
      });

      it("charges the real usage of a reply that failed after it", async () => {
        llm.stream.mockImplementation(
          failingStream(
            new Error("socket hang up"),
            { text: "Your CV " },
            { usage: { in: 210, out: 12 } },
          ),
        );

        await service.stream(run(), res.asResponse());

        expect(stored()).toEqual({
          content: "Your CV ",
          status: TaliMessageStatus.ERROR,
          tokens_in: 210,
          tokens_out: 12,
        });
        expect(budget.add).toHaveBeenCalledWith(USER, 222);
      });

      it("reports a failure while reading the context the same way", async () => {
        context.resolve.mockRejectedValue(new Error("unexpected"));

        await service.stream(run(), res.asResponse());

        expect(llm.stream).not.toHaveBeenCalled();
        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.UPSTREAM_ERROR },
        });
        expect(stored()).toMatchObject({
          status: TaliMessageStatus.ERROR,
          tokens_in: null,
          tokens_out: null,
        });
        expect(lock.release).toHaveBeenCalledTimes(1);
      });
    });

    describe("conversation deleted during the stream", () => {
      it("emits tali.conversation_deleted when the reply's row is gone", async () => {
        messages.persistReply.mockResolvedValue(
          TALI_ERROR.CONVERSATION_DELETED,
        );

        await service.stream(run(), res.asResponse());

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.CONVERSATION_DELETED },
        });
        expect(
          res.events().some((event) => event.event === "message.end"),
        ).toBe(false);
        expect(lock.release).toHaveBeenCalledTimes(1);
        expect(res.writableEnded).toBe(true);
      });

      it("still charges the usage of a reply whose conversation was deleted", async () => {
        messages.persistReply.mockResolvedValue(
          TALI_ERROR.CONVERSATION_DELETED,
        );

        await service.stream(run(), res.asResponse());

        expect(budget.add).toHaveBeenCalledWith(USER, 127);
        expect(logSpy.mock.calls[0][0]).toContain(
          "status=error code=tali.conversation_deleted",
        );
      });

      it("emits tali.unavailable when the reply could not be stored", async () => {
        messages.persistReply.mockResolvedValue(TALI_ERROR.UNAVAILABLE);

        await service.stream(run(), res.asResponse());

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.UNAVAILABLE },
        });
        expect(res.writableEnded).toBe(true);
      });
    });

    describe("timers", () => {
      beforeEach(() => {
        jest.useFakeTimers();
      });

      it("pings every 15 seconds and cuts the stream at 90 seconds", async () => {
        llm.stream.mockImplementation(hangingStream({ text: "Your " }));

        const done = service.stream(run(), res.asResponse());
        await jest.advanceTimersByTimeAsync(31_000);

        expect(
          res.chunks.filter((chunk) => chunk === ": ping\n\n"),
        ).toHaveLength(2);
        expect(res.writableEnded).toBe(false);

        await jest.advanceTimersByTimeAsync(60_000);
        await done;

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.TIMEOUT },
        });
        expect(stored()).toMatchObject({
          content: "Your ",
          status: TaliMessageStatus.ERROR,
        });
        expect(lock.release).toHaveBeenCalledTimes(1);

        // Timers are cleared: nothing more is written afterwards.
        const written = res.chunks.length;
        await jest.advanceTimersByTimeAsync(60_000);
        expect(res.chunks).toHaveLength(written);
      });

      it("counts the 90 seconds from the lock, not from the start of the stream", async () => {
        llm.stream.mockImplementation(hangingStream({ text: "Your " }));

        // The message took 30 seconds to prepare.
        const done = service.stream(
          run({ lockedAt: Date.now() - 30_000 }),
          res.asResponse(),
        );
        await jest.advanceTimersByTimeAsync(59_000);
        expect(res.writableEnded).toBe(false);

        await jest.advanceTimersByTimeAsync(1_000);
        await done;

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.TIMEOUT },
        });
        expect(logSpy.mock.calls[0][0]).toContain("durationMs=90000");
      });

      it("does not call the model when the preparation already took 90 seconds", async () => {
        await service.stream(
          run({ lockedAt: Date.now() - 90_000 }),
          res.asResponse(),
        );

        expect(context.resolve).not.toHaveBeenCalled();
        expect(llm.stream).not.toHaveBeenCalled();
        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.TIMEOUT },
        });
        expect(stored()).toMatchObject({
          status: TaliMessageStatus.ERROR,
          tokens_in: null,
        });
        expect(budget.add).not.toHaveBeenCalled();
        expect(lock.release).toHaveBeenCalledTimes(1);
      });

      it.each([
        ["the context", () => context.resolve],
        ["the history", () => messages.loadHistory],
      ])(
        "cuts the stream at 90 seconds even when %s never comes back",
        async (_label, step) => {
          step().mockReturnValue(new Promise(() => undefined));

          const done = service.stream(run(), res.asResponse());
          await jest.advanceTimersByTimeAsync(89_000);
          expect(res.writableEnded).toBe(false);

          await jest.advanceTimersByTimeAsync(1_000);
          await done;

          expect(llm.stream).not.toHaveBeenCalled();
          expect(res.events().pop()).toEqual({
            event: "error",
            data: { code: TALI_ERROR.TIMEOUT },
          });
          expect(lock.release).toHaveBeenCalledTimes(1);
        },
      );

      it("ignores a read that fails after the cut-off", async () => {
        let fail: (error: Error) => void = () => undefined;
        context.resolve.mockReturnValue(
          new Promise((_resolve, reject) => {
            fail = reject;
          }),
        );

        const done = service.stream(run(), res.asResponse());
        await jest.advanceTimersByTimeAsync(90_000);
        await done;
        fail(new Error("too late"));
        await jest.advanceTimersByTimeAsync(0);

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.TIMEOUT },
        });
      });
    });

    describe("server shutdown", () => {
      it("ends the open streams with tali.shutdown and refuses new ones", async () => {
        llm.stream.mockImplementation(hangingStream({ text: "Your " }));

        const done = service.stream(run(), res.asResponse());
        await waitFor(() =>
          res.events().some((event) => event.event === "text.delta"),
        );
        await service.beforeApplicationShutdown();
        await done;

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.SHUTDOWN },
        });
        expect(stored()).toMatchObject({ status: TaliMessageStatus.ERROR });
        expect(res.writableEnded).toBe(true);
        expect(lock.release).toHaveBeenCalledTimes(1);

        await expect(
          service.prepareMessage(USER, CONVERSATION, { message: "Hi" }),
        ).rejects.toMatchObject({ status: 503, code: TALI_ERROR.UNAVAILABLE });
        expect(conversations.findOwned).not.toHaveBeenCalled();
      });

      it("ends a stream admitted before the shutdown without calling the model", async () => {
        // Past the admission, but not streaming yet when the server stops.
        const admitted = await service.prepareMessage(USER, CONVERSATION, {
          message: "Hi",
        });
        await service.beforeApplicationShutdown();

        await service.stream(
          { ...admitted, assistantMessageId: "m-assistant" },
          res.asResponse(),
        );

        expect(context.resolve).not.toHaveBeenCalled();
        expect(llm.stream).not.toHaveBeenCalled();
        expect(res.events().map((event) => event.event)).toEqual([
          "message.start",
          "error",
        ]);
        expect(res.events().pop()?.data).toEqual({ code: TALI_ERROR.SHUTDOWN });
        expect(stored()).toMatchObject({
          status: TaliMessageStatus.ERROR,
          tokens_in: null,
        });
        expect(budget.add).not.toHaveBeenCalled();
        expect(lock.release).toHaveBeenCalledWith(CONVERSATION, "m-assistant");
        expect(res.writableEnded).toBe(true);
      });

      it("has nothing to wait for when no stream is open", async () => {
        await expect(
          service.beforeApplicationShutdown(),
        ).resolves.toBeUndefined();
      });
    });

    describe("when something unexpected throws", () => {
      it("ends a stored reply normally when its tokens cannot be charged", async () => {
        budget.add.mockRejectedValue(new Error("should never happen"));

        await expect(
          service.stream(run(), res.asResponse()),
        ).resolves.toBeUndefined();

        // The client gets its last event, and it says what was stored.
        expect(res.events().pop()).toEqual({
          event: "message.end",
          data: { status: "complete", usage: { in: 120, out: 7 } },
        });
        expect(messages.persistReply).toHaveBeenCalledTimes(1);
        expect(stored()).toMatchObject({ status: TaliMessageStatus.COMPLETE });
        expect(logSpy.mock.calls[0][0]).toContain("status=complete code=-");
        expect(res.writableEnded).toBe(true);
        expect(lock.release).toHaveBeenCalledWith(CONVERSATION, "m-assistant");
        expect(Logger.prototype.error).toHaveBeenCalled();
      });

      it("sends an error event and keeps the stored status when the last event cannot be written", async () => {
        const write = res.write.bind(res);
        jest.spyOn(res, "write").mockImplementation((chunk: string) => {
          if (chunk.startsWith("event: message.end")) {
            throw new Error("should never happen");
          }
          return write(chunk);
        });

        await expect(
          service.stream(run(), res.asResponse()),
        ).resolves.toBeUndefined();

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.UPSTREAM_ERROR },
        });
        // Stored once, as complete: the fallback does not write over it.
        expect(messages.persistReply).toHaveBeenCalledTimes(1);
        expect(stored()).toMatchObject({ status: TaliMessageStatus.COMPLETE });
        expect(logSpy.mock.calls[0][0]).toContain(
          "status=complete code=tali.upstream_error",
        );
        expect(res.writableEnded).toBe(true);
        expect(lock.release).toHaveBeenCalledWith(CONVERSATION, "m-assistant");
      });

      it("closes the reply as an error and tells the client when storing it throws", async () => {
        messages.persistReply
          .mockRejectedValueOnce(new Error("should never happen"))
          .mockResolvedValueOnce(null);

        await expect(
          service.stream(run(), res.asResponse()),
        ).resolves.toBeUndefined();

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.UPSTREAM_ERROR },
        });
        expect(messages.persistReply).toHaveBeenCalledTimes(2);
        expect(messages.persistReply.mock.calls[1][1]).toMatchObject({
          status: TaliMessageStatus.ERROR,
        });
        expect(budget.add).not.toHaveBeenCalled();
        expect(logSpy.mock.calls[0][0]).toContain(
          "status=error code=tali.upstream_error",
        );
        expect(res.writableEnded).toBe(true);
        expect(lock.release).toHaveBeenCalledWith(CONVERSATION, "m-assistant");
      });

      it("still ends the response when nothing at all can be written or stored", async () => {
        messages.persistReply.mockRejectedValue(new Error("db down"));
        jest.spyOn(res, "write").mockImplementation(() => {
          throw new Error("socket");
        });

        await expect(
          service.stream(run(), res.asResponse()),
        ).resolves.toBeUndefined();

        expect(res.writableEnded).toBe(true);
        expect(lock.release).toHaveBeenCalledWith(CONVERSATION, "m-assistant");
      });
    });
  });
});
