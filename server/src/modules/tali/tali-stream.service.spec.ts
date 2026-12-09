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
  let conversations: { findOwned: jest.Mock; touch: jest.Mock };
  let conversationRepo: { update: jest.Mock };
  let messageRepo: {
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    delete: jest.Mock;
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
      touch: jest.fn().mockResolvedValue(undefined),
    };
    conversationRepo = { update: jest.fn().mockResolvedValue({ affected: 1 }) };
    messageRepo = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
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
      conversationRepo as any,
      messageRepo as any,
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

  /** The final state stored on the reply's row. */
  const stored = () => {
    const call = messageRepo.update.mock.calls.find(
      ([where]) => where.message_id === "m-assistant",
    );
    return call?.[1];
  };

  describe("prepareMessage", () => {
    it("stores the message and the reply in streaming, under the lock", async () => {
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

      const [userRow, replyRow] = messageRepo.save.mock.calls.map(
        ([row]) => row,
      );
      expect(userRow).toEqual({
        message_id: result.userMessageId,
        conversation_id: CONVERSATION,
        role: TaliMessageRole.USER,
        content: "What is missing from my CV?",
        context: [{ kind: "application", id: APP }],
        status: TaliMessageStatus.COMPLETE,
      });
      expect(replyRow).toEqual({
        message_id: result.assistantMessageId,
        conversation_id: CONVERSATION,
        role: TaliMessageRole.ASSISTANT,
        content: "",
        status: TaliMessageStatus.STREAMING,
        model: "openai/gpt-oss-120b",
      });
      // uuidv7 ids: the reply sorts after the message on a timestamp tie.
      expect(result.assistantMessageId > result.userMessageId).toBe(true);
      expect(conversations.touch).toHaveBeenCalledWith(CONVERSATION);
      expect(result).toMatchObject({
        userId: USER,
        conversationId: CONVERSATION,
        announceUserMessage: true,
        message: "What is missing from my CV?",
        context: [{ kind: "application", id: APP }],
      });
      expect(lock.release).not.toHaveBeenCalled();
    });

    it("titles an untitled conversation with the start of the message", async () => {
      await service.prepareMessage(USER, CONVERSATION, {
        message: `  ${"long question ".repeat(10)}`,
      });

      const [where, patch] = conversationRepo.update.mock.calls[0];
      expect(where).toEqual({ conversation_id: CONVERSATION });
      expect(patch.title).toHaveLength(80);
      expect(patch.title.startsWith("long question")).toBe(true);
    });

    it("keeps an existing title and stores no context when none was sent", async () => {
      conversations.findOwned.mockResolvedValue({
        conversation_id: CONVERSATION,
        title: "Earlier title",
      });

      await service.prepareMessage(USER, CONVERSATION, { message: "Next" });

      expect(conversationRepo.update).not.toHaveBeenCalled();
      expect(messageRepo.save.mock.calls[0][0].context).toBeNull();
    });

    it("fails a reply left streaming by a dead server", async () => {
      await service.prepareMessage(USER, CONVERSATION, { message: "Hi" });

      expect(messageRepo.update).toHaveBeenCalledWith(
        {
          conversation_id: CONVERSATION,
          status: TaliMessageStatus.STREAMING,
        },
        { status: TaliMessageStatus.ERROR },
      );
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
      expect(messageRepo.save).not.toHaveBeenCalled();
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
      expect(messageRepo.save).not.toHaveBeenCalled();
    });

    it("answers 503 without a Groq key and gives the lock back", async () => {
      llm.isAvailable.mockReturnValue(false);

      await expect(
        service.prepareMessage(USER, CONVERSATION, { message: "Hi" }),
      ).rejects.toMatchObject({ status: 503, code: TALI_ERROR.UNAVAILABLE });
      expect(lock.release).toHaveBeenCalledTimes(1);
      expect(messageRepo.save).not.toHaveBeenCalled();
    });

    it("gives the lock back when storing fails", async () => {
      const boom = new Error("db down");
      messageRepo.save.mockRejectedValue(boom);

      await expect(
        service.prepareMessage(USER, CONVERSATION, { message: "Hi" }),
      ).rejects.toBe(boom);
      expect(lock.release).toHaveBeenCalledTimes(1);
    });
  });

  describe("prepareRegenerate", () => {
    const at = new Date("2026-12-09T10:00:00.000Z");
    const lastUser = {
      message_id: "m5",
      role: TaliMessageRole.USER,
      content: "Second question",
      context: [{ kind: "cv" }, { kind: "cv" }],
      created_at: at,
    };

    it("answers 409 when the conversation has no user message", async () => {
      await expect(
        service.prepareRegenerate(USER, CONVERSATION),
      ).rejects.toMatchObject({
        status: 409,
        code: TALI_ERROR.NOTHING_TO_REGENERATE,
      });
      expect(messageRepo.findOne).toHaveBeenCalledWith({
        where: { conversation_id: CONVERSATION, role: TaliMessageRole.USER },
        order: { created_at: "DESC", message_id: "DESC" },
      });
      expect(lock.release).toHaveBeenCalledTimes(1);
      expect(messageRepo.save).not.toHaveBeenCalled();
    });

    it("drops what follows the last user message and answers it again", async () => {
      messageRepo.findOne.mockResolvedValue(lastUser);
      messageRepo.find.mockResolvedValue([
        // Same millisecond, sorted before the message: an earlier reply.
        { message_id: "m4", created_at: at },
        { message_id: "m5", created_at: at },
        // Same millisecond, sorted after: belongs to the old answer.
        { message_id: "m6", created_at: at },
        { message_id: "m7", created_at: new Date(at.getTime() + 2000) },
      ]);

      const result = await service.prepareRegenerate(USER, CONVERSATION);

      const deleted = messageRepo.delete.mock.calls[0][0];
      expect(deleted.message_id.value).toEqual(["m6", "m7"]);
      expect(messageRepo.save).toHaveBeenCalledTimes(1);
      expect(messageRepo.save.mock.calls[0][0]).toMatchObject({
        message_id: result.assistantMessageId,
        role: TaliMessageRole.ASSISTANT,
        status: TaliMessageStatus.STREAMING,
      });
      expect(conversations.touch).toHaveBeenCalledWith(CONVERSATION);
      expect(result).toEqual({
        userId: USER,
        conversationId: CONVERSATION,
        userMessageId: "m5",
        announceUserMessage: false,
        assistantMessageId: lock.acquire.mock.calls[0][1],
        message: "Second question",
        // The context stored on the message, cleaned again.
        context: [{ kind: "cv" }],
      });
    });

    it("deletes nothing when the last message had no reply", async () => {
      messageRepo.findOne.mockResolvedValue({ ...lastUser, context: null });
      messageRepo.find.mockResolvedValue([
        { message_id: "m5", created_at: at },
      ]);

      const result = await service.prepareRegenerate(USER, CONVERSATION);

      expect(messageRepo.delete).not.toHaveBeenCalled();
      expect(result.context).toEqual([]);
    });

    it("answers 409 when a reply is already streaming", async () => {
      lock.acquire.mockResolvedValue(false);

      await expect(
        service.prepareRegenerate(USER, CONVERSATION),
      ).rejects.toMatchObject({ status: 409, code: TALI_ERROR.BUSY });
      expect(messageRepo.findOne).not.toHaveBeenCalled();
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
      // Newest first, as the repository returns them.
      messageRepo.find.mockResolvedValue([
        { message_id: "m-assistant", role: "assistant", content: "" },
        { message_id: "m-user", role: "user", content: "What is missing?" },
        { message_id: "m2", role: "assistant", content: "Earlier answer" },
        { message_id: "m1", role: "user", content: "Earlier question" },
      ]);

      await service.stream(run(), res.asResponse());

      const where = messageRepo.find.mock.calls[0][0].where;
      expect(where.conversation_id).toBe(CONVERSATION);
      expect(where.role.value).toEqual(["user", "assistant"]);
      // Replies in error never come back to the model.
      expect(where.status.value).toEqual(["complete", "stopped"]);

      const [messages, signal] = llm.stream.mock.calls[0];
      expect(messages.map((m: { role: string }) => m.role)).toEqual([
        "system",
        "user",
        "user",
        "assistant",
        "user",
      ]);
      expect(messages[0].content).not.toContain("Five years in product");
      expect(messages[1].content).toContain(
        '<data source="cv">\nFive years in product\n</data>',
      );
      expect(messages[2].content).toBe("Earlier question");
      expect(messages[3].content).toBe("Earlier answer");
      expect(messages[4].content).toBe("What is missing from my CV?");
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
        llm.stream.mockImplementation(
          hangingStream({ text: "Your CV " }, { usage: { in: 999, out: 999 } }),
        );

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
        // Estimates, even though a usage figure had come through.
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

      it("treats an empty reply as an upstream error", async () => {
        llm.stream.mockImplementation(streamOf({ usage: { in: 50, out: 0 } }));

        await service.stream(run(), res.asResponse());

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.UPSTREAM_ERROR },
        });
        expect(stored()).toMatchObject({
          content: "",
          status: TaliMessageStatus.ERROR,
        });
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
        messageRepo.update.mockResolvedValue({ affected: 0 });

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

      it("emits it too when the write fails on the foreign key", async () => {
        messageRepo.update.mockRejectedValue(
          Object.assign(new Error("fk"), { code: "23503" }),
        );

        await service.stream(run(), res.asResponse());

        expect(res.events().pop()).toEqual({
          event: "error",
          data: { code: TALI_ERROR.CONVERSATION_DELETED },
        });
      });

      it("emits tali.unavailable when the database fails for another reason", async () => {
        messageRepo.update.mockRejectedValue(new Error("db down"));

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

      it("has nothing to wait for when no stream is open", async () => {
        await expect(
          service.beforeApplicationShutdown(),
        ).resolves.toBeUndefined();
      });
    });

    it("still ends the response and frees the lock if something unexpected throws", async () => {
      budget.add.mockRejectedValue(new Error("should never happen"));

      await expect(
        service.stream(run(), res.asResponse()),
      ).resolves.toBeUndefined();

      expect(res.writableEnded).toBe(true);
      expect(lock.release).toHaveBeenCalledWith(CONVERSATION, "m-assistant");
      expect(Logger.prototype.error).toHaveBeenCalled();
    });
  });
});
