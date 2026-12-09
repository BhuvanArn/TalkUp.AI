import { Test, TestingModule } from "@nestjs/testing";

import { applyMockAccessTokenGuard } from "@src/test/utils/mock-guards";

import { TaliConversationsService } from "./tali-conversations.service";
import { TaliController } from "./tali.controller";

const USER = "user-1";
const CONVERSATION = "019ac5a6-ada7-7a96-9a38-23819f37ab90";

describe("TaliController", () => {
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

    const module: TestingModule =
      await applyMockAccessTokenGuard(moduleBuilder).compile();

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
});
