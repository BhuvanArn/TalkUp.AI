import { Test, TestingModule } from "@nestjs/testing";

import { FakeSseResponse } from "@src/test/utils/fake-sse-response";
import { applyMockAccessTokenGuard } from "@src/test/utils/mock-guards";

import { TaliConversationsService } from "./tali-conversations.service";
import { TaliRun, TaliStreamService } from "./tali-stream.service";
import { TaliSseWriter } from "./tali-sse";
import { TaliController } from "./tali.controller";
import { TALI_ERROR, TaliException } from "./tali.errors";

const USER = "user-1";
const CONVERSATION = "019ac5a6-ada7-7a96-9a38-23819f37ab90";

describe("TaliController", () => {
  let controller: TaliController;
  let conversations: jest.Mocked<TaliConversationsService>;
  let stream: jest.Mocked<TaliStreamService>;

  const run = { assistantMessageId: "m-assistant" } as TaliRun;
  /** A stream that behaves like the real one: opens, writes, ends. */
  const fakeStream = async (_run: TaliRun, res: any) => {
    const sse = new TaliSseWriter(res);
    sse.open();
    sse.event("message.start", { assistantMessageId: "m-assistant" });
    sse.event("text.delta", { text: "Hello" });
    sse.event("message.end", {
      status: "complete",
      usage: { in: 1, out: 1 },
    });
    sse.end();
  };

  beforeEach(async () => {
    const moduleBuilder = Test.createTestingModule({
      controllers: [TaliController],
      providers: [
        {
          provide: TaliConversationsService,
          useValue: {
            create: jest.fn(),
            list: jest.fn(),
            getOne: jest.fn(),
            remove: jest.fn(),
            removeAll: jest.fn(),
          },
        },
        {
          provide: TaliStreamService,
          useValue: {
            prepareMessage: jest.fn().mockResolvedValue(run),
            prepareRegenerate: jest.fn().mockResolvedValue(run),
            stream: jest.fn(fakeStream),
          },
        },
      ],
    });

    const module: TestingModule =
      await applyMockAccessTokenGuard(moduleBuilder).compile();

    controller = module.get(TaliController);
    conversations = module.get(TaliConversationsService);
    stream = module.get(TaliStreamService);
  });

  describe("postMessage", () => {
    const body = { message: "What is missing from my CV?" };

    it("prepares, then hands the response to the stream", async () => {
      const res = new FakeSseResponse();

      await controller.postMessage(USER, CONVERSATION, body, res.asResponse());

      expect(stream.prepareMessage).toHaveBeenCalledWith(
        USER,
        CONVERSATION,
        body,
      );
      expect(stream.stream).toHaveBeenCalledWith(run, res);
      expect(res.statusCode).toBe(200);
      expect(res.headers["Content-Type"]).toBe("text/event-stream");
      expect(res.headersFlushed).toBe(true);
      expect(res.events().map((event) => event.event)).toEqual([
        "message.start",
        "text.delta",
        "message.end",
      ]);
      expect(res.writableEnded).toBe(true);
    });

    it("lets an error found before the stream out as plain HTTP, response untouched", async () => {
      const busy = new TaliException(409, TALI_ERROR.BUSY, "Busy.");
      stream.prepareMessage.mockRejectedValue(busy);
      const res = new FakeSseResponse();

      await expect(
        controller.postMessage(USER, CONVERSATION, body, res.asResponse()),
      ).rejects.toBe(busy);

      expect(stream.stream).not.toHaveBeenCalled();
      expect(res.statusCode).toBeNull();
      expect(res.headersFlushed).toBe(false);
      expect(res.chunks).toEqual([]);
      expect(busy.getResponse()).toEqual({
        statusCode: 409,
        code: "tali.busy",
        message: "Busy.",
      });
    });
  });

  describe("regenerate", () => {
    it("prepares the retry, then hands the response to the stream", async () => {
      const res = new FakeSseResponse();

      await controller.regenerate(USER, CONVERSATION, res.asResponse());

      expect(stream.prepareRegenerate).toHaveBeenCalledWith(USER, CONVERSATION);
      expect(stream.stream).toHaveBeenCalledWith(run, res);
      expect(res.writableEnded).toBe(true);
    });

    it("lets tali.nothing_to_regenerate out as plain HTTP", async () => {
      stream.prepareRegenerate.mockRejectedValue(
        new TaliException(409, TALI_ERROR.NOTHING_TO_REGENERATE, "Nothing."),
      );
      const res = new FakeSseResponse();

      await expect(
        controller.regenerate(USER, CONVERSATION, res.asResponse()),
      ).rejects.toMatchObject({
        status: 409,
        code: TALI_ERROR.NOTHING_TO_REGENERATE,
      });
      expect(res.headersFlushed).toBe(false);
    });
  });

  it("createConversation creates for the caller", async () => {
    const created = { conversationId: CONVERSATION, createdAt: "now" };
    conversations.create.mockResolvedValue(created);

    await expect(controller.createConversation(USER)).resolves.toBe(created);
    expect(conversations.create).toHaveBeenCalledWith(USER);
  });

  it("listConversations passes the paging query", async () => {
    const page = { items: [], nextCursor: null };
    conversations.list.mockResolvedValue(page);
    const query = { limit: 5, cursor: "abc" };

    await expect(controller.listConversations(USER, query)).resolves.toBe(page);
    expect(conversations.list).toHaveBeenCalledWith(USER, query);
  });

  it("getConversation reads one conversation of the caller", async () => {
    const found = { conversationId: CONVERSATION } as any;
    conversations.getOne.mockResolvedValue(found);

    await expect(controller.getConversation(USER, CONVERSATION)).resolves.toBe(
      found,
    );
    expect(conversations.getOne).toHaveBeenCalledWith(USER, CONVERSATION);
  });

  it("deleteConversation deletes one conversation and returns nothing", async () => {
    await expect(
      controller.deleteConversation(USER, CONVERSATION),
    ).resolves.toBeUndefined();
    expect(conversations.remove).toHaveBeenCalledWith(USER, CONVERSATION);
  });

  it("deleteAllConversations deletes the caller's history", async () => {
    await expect(
      controller.deleteAllConversations(USER),
    ).resolves.toBeUndefined();
    expect(conversations.removeAll).toHaveBeenCalledWith(USER);
  });
});
