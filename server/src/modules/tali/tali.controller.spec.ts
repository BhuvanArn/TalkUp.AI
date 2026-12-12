import { INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { Test, TestingModule } from "@nestjs/testing";
import { ThrottlerGuard } from "@nestjs/throttler";
import * as request from "supertest";

import { AccessTokenGuard } from "@common/guards/accessToken.guard";

import { applyMockAccessTokenGuard } from "@src/test/utils/mock-guards";

import { TaliConversationsService } from "./tali-conversations.service";
import { TaliController } from "./tali.controller";

const USER = "user-1";
const CONVERSATION = "019ac5a6-ada7-7a96-9a38-23819f37ab90";

// Keys written by `@Throttle({ default: … })` on a handler.
const THROTTLE_LIMIT = "THROTTLER:LIMITdefault";
const THROTTLE_TTL = "THROTTLER:TTLdefault";

describe("TaliController", () => {
  let module: TestingModule;
  let controller: TaliController;
  let conversations: jest.Mocked<TaliConversationsService>;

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
      ],
    });

    module = await applyMockAccessTokenGuard(moduleBuilder).compile();

    controller = module.get(TaliController);
    conversations = module.get(TaliConversationsService);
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
