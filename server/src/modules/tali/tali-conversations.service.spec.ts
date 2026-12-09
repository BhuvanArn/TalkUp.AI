import { BadRequestException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { LessThan } from "typeorm";

import { tali_conversation } from "@entities/taliConversation.entity";
import {
  tali_message,
  TaliMessageRole,
  TaliMessageStatus,
} from "@entities/taliMessage.entity";

import {
  decodeConversationCursor,
  encodeConversationCursor,
  TaliConversationsService,
} from "./tali-conversations.service";
import { TaliLockService } from "./tali-lock.service";
import { TALI_ERROR } from "./tali.errors";

const USER = "019ac5a6-ada7-7a96-9a38-23819f37ab90";
const id = (n: number) => `019ac5a6-ada7-7a96-9a38-0000000000${n + 10}`;

const conversation = (n: number, title: string | null = `Title ${n}`) =>
  ({
    conversation_id: id(n),
    user_id: USER,
    title,
    created_at: new Date("2026-12-01T10:00:00.000Z"),
    last_activity_at: new Date(`2026-12-0${n}T10:00:00.000Z`),
  }) as tali_conversation;

describe("TaliConversationsService", () => {
  let service: TaliConversationsService;
  let conversationRepo: any;
  let messageRepo: any;
  let lock: { isLocked: jest.Mock };

  beforeEach(async () => {
    conversationRepo = {
      create: jest.fn((v) => v),
      save: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    messageRepo = { find: jest.fn().mockResolvedValue([]) };
    lock = { isLocked: jest.fn().mockResolvedValue(false) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaliConversationsService,
        {
          provide: getRepositoryToken(tali_conversation),
          useValue: conversationRepo,
        },
        { provide: getRepositoryToken(tali_message), useValue: messageRepo },
        { provide: TaliLockService, useValue: lock },
      ],
    }).compile();

    service = module.get(TaliConversationsService);
  });

  describe("create", () => {
    it("creates an empty conversation for the caller", async () => {
      conversationRepo.save.mockResolvedValue(conversation(1, null));

      const result = await service.create(USER);

      expect(conversationRepo.create).toHaveBeenCalledWith({ user_id: USER });
      expect(result).toEqual({
        conversationId: id(1),
        createdAt: "2026-12-01T10:00:00.000Z",
      });
    });
  });

  describe("list", () => {
    it("returns the first page, most recent first, without a cursor", async () => {
      conversationRepo.find.mockResolvedValue([
        conversation(3),
        conversation(2, null),
      ]);

      const result = await service.list(USER, {});

      expect(conversationRepo.find).toHaveBeenCalledWith({
        where: { user_id: USER },
        order: { last_activity_at: "DESC", conversation_id: "DESC" },
        take: 21,
      });
      expect(result).toEqual({
        items: [
          {
            conversationId: id(3),
            title: "Title 3",
            lastActivityAt: "2026-12-03T10:00:00.000Z",
          },
          {
            conversationId: id(2),
            title: null,
            lastActivityAt: "2026-12-02T10:00:00.000Z",
          },
        ],
        nextCursor: null,
      });
    });

    it("gives a cursor on the last row when another page follows", async () => {
      conversationRepo.find.mockResolvedValue([
        conversation(3),
        conversation(2),
        conversation(1),
      ]);

      const result = await service.list(USER, { limit: 2 });

      expect(result.items.map((item) => item.conversationId)).toEqual([
        id(3),
        id(2),
      ]);
      expect(result.nextCursor).toBe(
        encodeConversationCursor(conversation(2).last_activity_at, id(2)),
      );
    });

    it("resumes after the cursor, scoped to the caller", async () => {
      const cursor = encodeConversationCursor(
        conversation(2).last_activity_at,
        id(2),
      );
      conversationRepo.find.mockResolvedValue([conversation(1)]);

      const result = await service.list(USER, { cursor, limit: 2 });

      const at = conversation(2).last_activity_at;
      expect(conversationRepo.find).toHaveBeenCalledWith({
        where: [
          { user_id: USER, last_activity_at: LessThan(at) },
          {
            user_id: USER,
            last_activity_at: at,
            conversation_id: LessThan(id(2)),
          },
        ],
        order: { last_activity_at: "DESC", conversation_id: "DESC" },
        take: 3,
      });
      expect(result.nextCursor).toBeNull();
    });

    it.each([
      ["not base64 of a cursor", "%%%"],
      ["a bad date", Buffer.from(`nope|${id(1)}`).toString("base64url")],
      ...[
        ["a year out of bounds", "+275760-09-13T00:00:00.000Z"],
        ["a year of 5 digits", "20261-12-01T10:00:00.000Z"],
        ["a bare year", "2026"],
        ["a date without milliseconds", "2026-12-01T10:00:00Z"],
        ["a date with an offset", "2026-12-01T10:00:00.000+01:00"],
        ["a date that does not exist", "2026-02-30T10:00:00.000Z"],
        ["a month that does not exist", "2026-13-01T10:00:00.000Z"],
      ].map(([label, date]) => [
        label,
        Buffer.from(`${date}|${id(1)}`).toString("base64url"),
      ]),
      [
        "a bad id",
        Buffer.from("2026-12-01T10:00:00.000Z|42").toString("base64url"),
      ],
      [
        "a missing id",
        Buffer.from("2026-12-01T10:00:00.000Z").toString("base64url"),
      ],
      [
        "extra parts",
        Buffer.from(`2026-12-01T10:00:00.000Z|${id(1)}|x`).toString(
          "base64url",
        ),
      ],
    ])("rejects a cursor that is %s", async (_label, cursor) => {
      await expect(service.list(USER, { cursor })).rejects.toThrow(
        BadRequestException,
      );
      expect(conversationRepo.find).not.toHaveBeenCalled();
    });

    it("round-trips a cursor", () => {
      const at = new Date("2026-12-05T08:30:00.123Z");
      expect(
        decodeConversationCursor(encodeConversationCursor(at, id(4))),
      ).toEqual({ lastActivityAt: at, conversationId: id(4) });
    });
  });

  describe("getOne", () => {
    it("returns the latest messages oldest first, with tool labels and context", async () => {
      conversationRepo.findOne.mockResolvedValue(conversation(1));
      const at = new Date("2026-12-01T10:00:01.000Z");
      // The repository returns newest first.
      messageRepo.find.mockResolvedValue([
        {
          message_id: "m3",
          role: TaliMessageRole.ASSISTANT,
          content: "Answer",
          status: TaliMessageStatus.COMPLETE,
          parts: null,
          context: null,
          created_at: at,
        },
        {
          message_id: "m2",
          role: TaliMessageRole.TOOL,
          content: null,
          status: TaliMessageStatus.COMPLETE,
          parts: {
            tool: "get_application",
            labelKey: "tali.tool.readApplication",
          },
          context: null,
          created_at: at,
        },
        {
          message_id: "m1",
          role: TaliMessageRole.USER,
          content: "Question",
          status: TaliMessageStatus.COMPLETE,
          parts: null,
          context: [{ kind: "cv" }],
          created_at: at,
        },
      ]);

      const result = await service.getOne(USER, id(1));

      expect(conversationRepo.findOne).toHaveBeenCalledWith({
        where: { conversation_id: id(1), user_id: USER },
      });
      expect(messageRepo.find).toHaveBeenCalledWith({
        where: { conversation_id: id(1) },
        order: { created_at: "DESC", message_id: "DESC" },
        take: 100,
      });
      expect(result.conversationId).toBe(id(1));
      expect(result.messages).toEqual([
        {
          messageId: "m1",
          role: "user",
          content: "Question",
          status: "complete",
          createdAt: at.toISOString(),
          context: [{ kind: "cv" }],
        },
        {
          messageId: "m2",
          role: "tool",
          content: "",
          status: "complete",
          createdAt: at.toISOString(),
          tool: "get_application",
          labelKey: "tali.tool.readApplication",
          labelParams: {},
        },
        {
          messageId: "m3",
          role: "assistant",
          content: "Answer",
          status: "complete",
          createdAt: at.toISOString(),
        },
      ]);
    });

    it("answers 404 for a conversation that is missing or someone else's", async () => {
      conversationRepo.findOne.mockResolvedValue(null);

      await expect(service.getOne(USER, id(1))).rejects.toMatchObject({
        status: 404,
        code: TALI_ERROR.NOT_FOUND,
      });
      expect(messageRepo.find).not.toHaveBeenCalled();
    });
  });

  describe("remove", () => {
    beforeEach(() => {
      conversationRepo.findOne.mockResolvedValue(conversation(1));
    });

    it("deletes the caller's conversation", async () => {
      await service.remove(USER, id(1));

      expect(lock.isLocked).toHaveBeenCalledWith(id(1));

      expect(conversationRepo.delete).toHaveBeenCalledWith({
        conversation_id: id(1),
        user_id: USER,
      });
    });

    it("answers 404, before looking at the lock, when it is not the caller's", async () => {
      conversationRepo.findOne.mockResolvedValue(null);

      await expect(service.remove(USER, id(1))).rejects.toMatchObject({
        status: 404,
        code: TALI_ERROR.NOT_FOUND,
      });
      expect(lock.isLocked).not.toHaveBeenCalled();
      expect(conversationRepo.delete).not.toHaveBeenCalled();
    });

    it("answers 409 while a reply is streaming, and deletes nothing", async () => {
      lock.isLocked.mockResolvedValue(true);

      await expect(service.remove(USER, id(1))).rejects.toMatchObject({
        status: 409,
        code: TALI_ERROR.BUSY,
      });
      expect(conversationRepo.delete).not.toHaveBeenCalled();
    });

    it("answers 404 when it was deleted in the meantime", async () => {
      conversationRepo.delete.mockResolvedValue({ affected: 0 });

      await expect(service.remove(USER, id(1))).rejects.toMatchObject({
        status: 404,
        code: TALI_ERROR.NOT_FOUND,
      });
    });
  });

  it("removeAll deletes only the caller's conversations, streaming or not", async () => {
    await service.removeAll(USER);

    expect(lock.isLocked).not.toHaveBeenCalled();

    expect(conversationRepo.delete).toHaveBeenCalledWith({ user_id: USER });
  });

  it("touch bumps last_activity_at explicitly", async () => {
    await service.touch(id(1));

    const [where, patch] = conversationRepo.update.mock.calls[0];
    expect(where).toEqual({ conversation_id: id(1) });
    expect(patch.last_activity_at()).toBe("now()");
  });

  it("setTitle titles the conversation", async () => {
    await service.setTitle(id(1), "What is missing from my CV?");

    expect(conversationRepo.update).toHaveBeenCalledWith(
      { conversation_id: id(1) },
      { title: "What is missing from my CV?" },
    );
  });
});
