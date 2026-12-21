import { INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { Test, TestingModule } from "@nestjs/testing";
import { ThrottlerGuard } from "@nestjs/throttler";
import * as request from "supertest";

import { AccessTokenGuard } from "@common/guards/accessToken.guard";

import { FakeSseResponse } from "@src/test/utils/fake-sse-response";
import { applyMockAccessTokenGuard } from "@src/test/utils/mock-guards";

import { TaliActionsService } from "./actions/tali-actions.service";
import { TaliAttachmentsService } from "./attachments/tali-attachments.service";
import { TaliContextSourcesService } from "./context/tali-context-sources.service";
import { TaliConversationsService } from "./tali-conversations.service";
import { TaliRun, TaliStreamService } from "./tali-stream.service";
import { TaliSseWriter } from "./tali-sse";
import { TaliController } from "./tali.controller";
import { TALI_ERROR, TaliException } from "./tali.errors";

const USER = "user-1";
const CONVERSATION = "019ac5a6-ada7-7a96-9a38-23819f37ab90";

// Keys written by `@Throttle({ default: … })` on a handler.
const THROTTLE_LIMIT = "THROTTLER:LIMITdefault";
const THROTTLE_TTL = "THROTTLER:TTLdefault";

describe("TaliController", () => {
  let module: TestingModule;
  let controller: TaliController;
  let conversations: jest.Mocked<TaliConversationsService>;
  let stream: jest.Mocked<TaliStreamService>;
  let contextSources: jest.Mocked<TaliContextSourcesService>;
  let attachments: jest.Mocked<TaliAttachmentsService>;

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
        {
          provide: TaliContextSourcesService,
          useValue: {
            list: jest.fn().mockResolvedValue({ items: [], nextCursor: null }),
          },
        },
        {
          provide: TaliAttachmentsService,
          useValue: {
            upload: jest.fn().mockResolvedValue({ items: [] }),
            remove: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: TaliActionsService,
          useValue: {
            confirm: jest.fn(),
            cancel: jest.fn(),
            undo: jest.fn(),
          },
        },
      ],
    });

    module = await applyMockAccessTokenGuard(moduleBuilder).compile();

    controller = module.get(TaliController);
    conversations = module.get(TaliConversationsService);
    stream = module.get(TaliStreamService);
    contextSources = module.get(TaliContextSourcesService);
    attachments = module.get(TaliAttachmentsService);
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

      await controller.regenerate(
        USER,
        CONVERSATION,
        { timeZone: "Europe/Paris" },
        res.asResponse(),
      );

      expect(stream.prepareRegenerate).toHaveBeenCalledWith(
        USER,
        CONVERSATION,
        { timeZone: "Europe/Paris" },
      );
      expect(stream.stream).toHaveBeenCalledWith(run, res);
      expect(res.writableEnded).toBe(true);
    });

    it("lets tali.nothing_to_regenerate out as plain HTTP", async () => {
      stream.prepareRegenerate.mockRejectedValue(
        new TaliException(409, TALI_ERROR.NOTHING_TO_REGENERATE, "Nothing."),
      );
      const res = new FakeSseResponse();

      await expect(
        controller.regenerate(USER, CONVERSATION, {}, res.asResponse()),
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

  it("listContextSources lists what the caller can add", async () => {
    const sources = {
      nextCursor: null,
      items: [{ kind: "cv", labelKey: "tali.source.cv", updatedAt: "now" }],
    } as any;
    contextSources.list.mockResolvedValue(sources);

    await expect(
      controller.listContextSources(USER, { cursor: "bzoz" }),
    ).resolves.toBe(sources);
    expect(contextSources.list).toHaveBeenCalledWith(USER, "bzoz");
  });

  it("deleteAllConversations deletes the caller's history", async () => {
    await expect(
      controller.deleteAllConversations(USER),
    ).resolves.toBeUndefined();
    expect(conversations.removeAll).toHaveBeenCalledWith(USER);
  });

  it("uploadAttachments reads the caller's files", async () => {
    const files = [
      { buffer: Buffer.from("x"), originalname: "a.pdf", size: 1 },
    ];
    await expect(controller.uploadAttachments(USER, files)).resolves.toEqual({
      items: [],
    });
    expect(attachments.upload).toHaveBeenCalledWith(USER, files);
  });

  it("deleteAttachment removes a file of the caller", async () => {
    await expect(
      controller.deleteAttachment(USER, CONVERSATION),
    ).resolves.toBeUndefined();
    expect(attachments.remove).toHaveBeenCalledWith(USER, CONVERSATION);
  });

  it.each([
    ["confirmAction", "confirm"],
    ["cancelAction", "cancel"],
    ["undoAction", "undo"],
  ] as const)("%s %ss an action of the caller", async (handler, method) => {
    const actions = module.get(TaliActionsService) as unknown as Record<
      string,
      jest.Mock
    >;
    actions[method].mockResolvedValue({ actionId: CONVERSATION });

    await expect(controller[handler](USER, CONVERSATION)).resolves.toEqual({
      actionId: CONVERSATION,
    });
    expect(actions[method]).toHaveBeenCalledWith(USER, CONVERSATION);
  });

  describe("guards and limits", () => {
    it("authenticates before it throttles, so the limit counts per user", () => {
      expect(Reflect.getMetadata(GUARDS_METADATA, TaliController)).toEqual([
        AccessTokenGuard,
        ThrottlerGuard,
      ]);
    });

    // `undefined` is the module default: 10 per minute.
    it.each([
      ["createConversation", undefined],
      ["listConversations", 30],
      ["getConversation", 30],
      ["deleteAllConversations", 5],
      ["deleteConversation", undefined],
      ["postMessage", 20],
      ["regenerate", undefined],
      ["listContextSources", 30],
      ["uploadAttachments", undefined],
      ["deleteAttachment", undefined],
      ["confirmAction", 20],
      ["cancelAction", 20],
      ["undoAction", 20],
    ] as const)("%s is limited to %s per minute", (handler, limit) => {
      const method = TaliController.prototype[handler];

      expect(Reflect.getMetadata(THROTTLE_LIMIT, method)).toBe(limit);
      expect(Reflect.getMetadata(THROTTLE_TTL, method)).toBe(
        limit === undefined ? undefined : 60_000,
      );
    });
  });

  describe("over HTTP", () => {
    let app: INestApplication;

    beforeEach(async () => {
      app = module.createNestApplication();
      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it.each([
      ["a trailing slash", "/tali/conversations/"],
      ["no id", "/tali/conversations"],
    ])(
      "DELETE on the conversations with %s deletes nothing",
      async (_label, path) => {
        await request(app.getHttpServer()).delete(path).expect(404);

        expect(conversations.removeAll).not.toHaveBeenCalled();
        expect(conversations.remove).not.toHaveBeenCalled();
      },
    );

    describe("POST /tali/attachments", () => {
      const pdf = Buffer.from("%PDF-1.4 test");

      it("hands the files over, read in memory", async () => {
        attachments.upload.mockResolvedValue({ items: [] });

        await request(app.getHttpServer())
          .post("/tali/attachments")
          .attach("files", pdf, "Grille.pdf")
          .attach("files", pdf, "Lettre.pdf")
          .expect(201);

        const [, files] = attachments.upload.mock.calls[0];
        expect(files?.map((f) => f.originalname)).toEqual([
          "Grille.pdf",
          "Lettre.pdf",
        ]);
        expect(files?.[0].buffer.equals(pdf)).toBe(true);
      });

      it("refuses more than 3 files with file.too_many", async () => {
        const res = await request(app.getHttpServer())
          .post("/tali/attachments")
          .attach("files", pdf, "1.pdf")
          .attach("files", pdf, "2.pdf")
          .attach("files", pdf, "3.pdf")
          .attach("files", pdf, "4.pdf")
          .expect(400);

        expect(res.body).toMatchObject({ code: "file.too_many" });
        expect(attachments.upload).not.toHaveBeenCalled();
      });

      it("refuses a file over 10 MB with file.too_large", async () => {
        const res = await request(app.getHttpServer())
          .post("/tali/attachments")
          .attach("files", Buffer.alloc(10 * 1024 * 1024 + 1), "big.pdf")
          .expect(413);

        expect(res.body).toMatchObject({ code: "file.too_large" });
        expect(attachments.upload).not.toHaveBeenCalled();
      });

      it("refuses any other field", async () => {
        await request(app.getHttpServer())
          .post("/tali/attachments")
          .field("note", "x")
          .attach("files", pdf, "Grille.pdf")
          .expect(400);

        expect(attachments.upload).not.toHaveBeenCalled();
      });
    });

    it("DELETE /tali/attachments/:id removes the file", async () => {
      await request(app.getHttpServer())
        .delete(`/tali/attachments/${CONVERSATION}`)
        .expect(204);
      expect(attachments.remove).toHaveBeenCalledWith(undefined, CONVERSATION);
    });

    it("DELETE /tali/attachments/:id refuses an id that is not a UUID", async () => {
      await request(app.getHttpServer())
        .delete("/tali/attachments/42")
        .expect(400);
      expect(attachments.remove).not.toHaveBeenCalled();
    });

    it.each(["confirm", "cancel", "undo"] as const)(
      "POST /tali/actions/:id/%s answers 200 with the action, and 400 for an id that is not a UUID",
      async (verb) => {
        const actions = module.get(TaliActionsService) as unknown as Record<
          string,
          jest.Mock
        >;
        actions[verb].mockResolvedValue({ actionId: CONVERSATION });

        await request(app.getHttpServer())
          .post(`/tali/actions/${CONVERSATION}/${verb}`)
          .expect(200, { actionId: CONVERSATION });
        await request(app.getHttpServer())
          .post(`/tali/actions/42/${verb}`)
          .expect(400);
        expect(actions[verb]).toHaveBeenCalledTimes(1);
      },
    );

    it("DELETE /tali/history deletes the whole history", async () => {
      await request(app.getHttpServer()).delete("/tali/history").expect(204);

      expect(conversations.removeAll).toHaveBeenCalledTimes(1);
      expect(conversations.remove).not.toHaveBeenCalled();
    });

    it("DELETE /tali/conversations/:id deletes that conversation only", async () => {
      await request(app.getHttpServer())
        .delete(`/tali/conversations/${CONVERSATION}`)
        .expect(204);

      expect(conversations.remove).toHaveBeenCalledWith(
        undefined,
        CONVERSATION,
      );
      expect(conversations.removeAll).not.toHaveBeenCalled();
    });

    it("GET /tali/context-sources answers the list", async () => {
      const body = {
        items: [{ kind: "cv", labelKey: "tali.source.cv", updatedAt: "now" }],
        nextCursor: "bzoy",
      };
      contextSources.list.mockResolvedValue(body as any);

      const response = await request(app.getHttpServer())
        .get("/tali/context-sources")
        .expect(200);

      expect(response.body).toEqual(body);
      expect(contextSources.list).toHaveBeenCalledWith(undefined, undefined);

      await request(app.getHttpServer())
        .get("/tali/context-sources?cursor=bzoy")
        .expect(200);
      expect(contextSources.list).toHaveBeenLastCalledWith(undefined, "bzoy");
    });

    it.each([
      ["an unknown parameter", "cursor=x&limit=5"],
      ["a cursor too long", `cursor=${"x".repeat(101)}`],
    ])("answers 400 to a sources query with %s", async (_label, query) => {
      await request(app.getHttpServer())
        .get(`/tali/context-sources?${query}`)
        .expect(400);

      expect(contextSources.list).not.toHaveBeenCalled();
    });

    it.each([
      ["messages", { message: "Hi", timeZone: "America/New_York" }],
      ["regenerate", { timeZone: "Asia/Kolkata" }],
      ["regenerate", {}],
    ])("POST %s accepts a time zone, or none", async (action, body) => {
      await request(app.getHttpServer())
        .post(`/tali/conversations/${CONVERSATION}/${action}`)
        .send(body)
        .expect(200);

      const prepare =
        action === "messages"
          ? stream.prepareMessage
          : stream.prepareRegenerate;
      expect(prepare).toHaveBeenCalledWith(
        undefined,
        CONVERSATION,
        expect.objectContaining(body),
      );
    });

    it.each([
      ["messages", { message: "Hi", timeZone: "Europe/Paris; drop" }],
      ["messages", { message: "Hi", timeZone: 42 }],
      ["regenerate", { timeZone: `Europe/${"x".repeat(64)}` }],
      ["regenerate", { other: 1 }],
    ])("POST %s answers 400 to a malformed body", async (action, body) => {
      await request(app.getHttpServer())
        .post(`/tali/conversations/${CONVERSATION}/${action}`)
        .send(body)
        .expect(400);

      expect(stream.prepareMessage).not.toHaveBeenCalled();
      expect(stream.prepareRegenerate).not.toHaveBeenCalled();
    });

    it("lists with a valid limit, turned into a number", async () => {
      conversations.list.mockResolvedValue({ items: [], nextCursor: null });

      await request(app.getHttpServer())
        .get("/tali/conversations?limit=50&cursor=abc")
        .expect(200);

      expect(conversations.list).toHaveBeenCalledWith(undefined, {
        limit: 50,
        cursor: "abc",
      });
    });

    it.each([
      ["limit=0", "limit=0"],
      ["limit=51", "limit=51"],
      ["a limit that is not a number", "limit=abc"],
      ["an unknown parameter", "limit=5&order=asc"],
    ])("answers 400 to a list query with %s", async (_label, query) => {
      await request(app.getHttpServer())
        .get(`/tali/conversations?${query}`)
        .expect(400);

      expect(conversations.list).not.toHaveBeenCalled();
    });
  });
});
