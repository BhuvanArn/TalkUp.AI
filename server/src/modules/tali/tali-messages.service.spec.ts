import { Logger } from "@nestjs/common";

import {
  TaliMessageRole,
  TaliMessageStatus,
} from "@entities/taliMessage.entity";

import { TaliMessagesService } from "./tali-messages.service";
import { TALI_ERROR } from "./tali.errors";

const CONVERSATION = "019ac5a6-ada7-7a96-9a38-0000000000c1";
const APP = "019ac5a6-ada7-7a96-9a38-0000000000a1";

describe("TaliMessagesService", () => {
  let service: TaliMessagesService;
  let messageRepo: {
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let deletion: {
    delete: jest.Mock;
    select: jest.Mock;
    where: jest.Mock;
    execute: jest.Mock;
    getRawMany: jest.Mock;
  };
  let conversations: { setTitle: jest.Mock; touch: jest.Mock };
  let actions: {
    hasDone: jest.Mock;
    cancelPending: jest.Mock;
    historyNotes: jest.Mock;
  };

  beforeEach(() => {
    deletion = {
      delete: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 2 }),
      getRawMany: jest
        .fn()
        .mockResolvedValue([{ message_id: "m6" }, { message_id: "m7" }]),
    };
    messageRepo = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      createQueryBuilder: jest.fn(() => deletion),
    };
    conversations = {
      setTitle: jest.fn().mockResolvedValue(undefined),
      touch: jest.fn().mockResolvedValue(undefined),
    };
    actions = {
      hasDone: jest.fn().mockResolvedValue(false),
      cancelPending: jest.fn().mockResolvedValue(undefined),
      historyNotes: jest.fn().mockResolvedValue(new Map()),
    };
    service = new TaliMessagesService(
      messageRepo as any,
      conversations as any,
      actions as any,
    );
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("recordUserMessage", () => {
    it("stores the message with its context", async () => {
      await service.recordUserMessage(
        { conversation_id: CONVERSATION, title: "Earlier title" },
        {
          messageId: "m1",
          content: "What is missing from my CV?",
          context: [{ kind: "application", id: APP }],
        },
      );

      expect(messageRepo.save).toHaveBeenCalledWith({
        message_id: "m1",
        conversation_id: CONVERSATION,
        role: TaliMessageRole.USER,
        content: "What is missing from my CV?",
        context: [{ kind: "application", id: APP }],
        status: TaliMessageStatus.COMPLETE,
      });
      // An existing title is kept.
      expect(conversations.setTitle).not.toHaveBeenCalled();
    });

    it("stores no context when none was sent", async () => {
      await service.recordUserMessage(
        { conversation_id: CONVERSATION, title: "Earlier title" },
        { messageId: "m1", content: "Next", context: [] },
      );

      expect(messageRepo.save.mock.calls[0][0].context).toBeNull();
    });

    it("titles an untitled conversation with the start of the message", async () => {
      await service.recordUserMessage(
        { conversation_id: CONVERSATION, title: null },
        {
          messageId: "m1",
          content: `  ${"long question ".repeat(10)}`,
          context: [],
        },
      );

      const [conversationId, title] = conversations.setTitle.mock.calls[0];
      expect(conversationId).toBe(CONVERSATION);
      expect(title).toHaveLength(80);
      expect(title.startsWith("long question")).toBe(true);
    });
  });

  describe("createReply", () => {
    it("creates the reply in streaming and bumps the conversation", async () => {
      await service.createReply(CONVERSATION, "m2", "openai/gpt-oss-120b");

      expect(messageRepo.save).toHaveBeenCalledWith({
        message_id: "m2",
        conversation_id: CONVERSATION,
        role: TaliMessageRole.ASSISTANT,
        content: "",
        status: TaliMessageStatus.STREAMING,
        model: "openai/gpt-oss-120b",
      });
      expect(conversations.touch).toHaveBeenCalledWith(CONVERSATION);
    });

    it("first fails a reply left streaming by a dead server", async () => {
      await service.createReply(CONVERSATION, "m2", "openai/gpt-oss-120b");

      expect(messageRepo.update).toHaveBeenCalledWith(
        {
          conversation_id: CONVERSATION,
          status: TaliMessageStatus.STREAMING,
        },
        { status: TaliMessageStatus.ERROR },
      );
      expect(messageRepo.update.mock.invocationCallOrder[0]).toBeLessThan(
        messageRepo.save.mock.invocationCallOrder[0],
      );
    });
  });

  describe("recordToolCall", () => {
    const part = {
      tool: "get_application",
      labelKey: "tali.tool.readApplication",
      labelParams: { company: "Qonto" },
    };

    it("stores the tool and its label, never a result", async () => {
      await service.recordToolCall(CONVERSATION, part, true);

      expect(messageRepo.save).toHaveBeenCalledWith({
        conversation_id: CONVERSATION,
        role: TaliMessageRole.TOOL,
        content: "",
        parts: { ...part, ok: true },
        status: TaliMessageStatus.COMPLETE,
      });
    });

    it("stores a call that read nothing as an error", async () => {
      await service.recordToolCall(CONVERSATION, part, false);

      expect(messageRepo.save.mock.calls[0][0]).toMatchObject({
        parts: { ok: false },
        status: TaliMessageStatus.ERROR,
      });
    });

    it("never throws: a lost row must not break the stream", async () => {
      const warn = jest
        .spyOn(Logger.prototype, "warn")
        .mockImplementation(() => undefined);
      messageRepo.save.mockRejectedValue(
        Object.assign(new Error("fk"), { code: "23503" }),
      );

      await expect(
        service.recordToolCall(CONVERSATION, part, true),
      ).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        "Could not store a Tali tool call: Error",
      );
    });
  });

  describe("rewindToLastUserMessage", () => {
    const at = new Date("2026-12-09T10:00:00.000Z");
    const lastUser = {
      message_id: "m5",
      role: TaliMessageRole.USER,
      content: "Second question",
      context: null,
      created_at: at,
    };

    it("returns null and deletes nothing without a user message", async () => {
      await expect(
        service.rewindToLastUserMessage(CONVERSATION),
      ).resolves.toBeNull();

      expect(messageRepo.findOne).toHaveBeenCalledWith({
        where: { conversation_id: CONVERSATION, role: TaliMessageRole.USER },
        order: { created_at: "DESC", message_id: "DESC" },
      });
      expect(messageRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it("deletes what follows the last user message, in one query", async () => {
      messageRepo.findOne.mockResolvedValue(lastUser);

      await expect(service.rewindToLastUserMessage(CONVERSATION)).resolves.toBe(
        lastUser,
      );

      // The replies to delete are checked for changes still in effect, their
      // pending actions cancelled, then checked again.
      expect(actions.hasDone).toHaveBeenCalledTimes(2);
      expect(actions.hasDone).toHaveBeenCalledWith(["m6", "m7"]);
      expect(actions.cancelPending).toHaveBeenCalledWith(["m6", "m7"]);
      expect(deletion.delete).toHaveBeenCalledTimes(1);
      // A row comparison on the conversation's order: a message of the same
      // millisecond is dropped only when its id sorts after.
      expect(deletion.where).toHaveBeenCalledWith(
        "conversation_id = :id AND (created_at, message_id) > (:at, :mid)",
        { id: CONVERSATION, at, mid: "m5" },
      );
      expect(deletion.execute).toHaveBeenCalledTimes(1);
      expect(messageRepo.find).not.toHaveBeenCalled();
    });

    it("refuses with tali.has_actions, deleting nothing, when a reply made a change still in effect", async () => {
      messageRepo.findOne.mockResolvedValue(lastUser);
      actions.hasDone.mockResolvedValue(true);

      await expect(
        service.rewindToLastUserMessage(CONVERSATION),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: TALI_ERROR.HAS_ACTIONS },
      });
      expect(deletion.delete).not.toHaveBeenCalled();
      expect(actions.cancelPending).not.toHaveBeenCalled();
    });

    it("refuses with tali.has_actions when a Confirm from another tab won the race", async () => {
      messageRepo.findOne.mockResolvedValue(lastUser);
      // Confirmed between the first check and the cancel.
      actions.hasDone.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

      await expect(
        service.rewindToLastUserMessage(CONVERSATION),
      ).rejects.toMatchObject({
        response: { code: TALI_ERROR.HAS_ACTIONS },
      });
      expect(actions.cancelPending).toHaveBeenCalledWith(["m6", "m7"]);
      expect(deletion.delete).not.toHaveBeenCalled();
    });
  });

  describe("loadHistory", () => {
    it("follows a reply that made changes with where they stand now", async () => {
      messageRepo.find.mockResolvedValue([
        { message_id: "m2", role: "assistant", content: "Done." },
        { message_id: "m1", role: "user", content: "Rename it" },
      ]);
      actions.historyNotes.mockResolvedValue(
        new Map([
          ["m2", "1. application.rename: done, then undone by the user"],
        ]),
      );

      await expect(service.loadHistory(CONVERSATION, [])).resolves.toEqual([
        { role: "user", content: "Rename it" },
        { role: "assistant", content: "Done." },
        {
          role: "system",
          content: "1. application.rename: done, then undone by the user",
        },
      ]);
      expect(actions.historyNotes).toHaveBeenCalledWith(CONVERSATION);
    });

    it("keeps the changes of a reply that ended in error, without its text", async () => {
      messageRepo.find.mockResolvedValue([
        {
          message_id: "m3",
          role: "assistant",
          status: "error",
          content: "Half an answer",
        },
        { message_id: "m2", role: "assistant", status: "error", content: "" },
        { message_id: "m1", role: "user", content: "Add a note" },
      ]);
      actions.historyNotes.mockResolvedValue(
        new Map([["m3", "1. note.create: done"]]),
      );

      await expect(service.loadHistory(CONVERSATION, [])).resolves.toEqual([
        { role: "user", content: "Add a note" },
        { role: "system", content: "1. note.create: done" },
      ]);
    });

    it("returns the earlier messages oldest first, without the turn being answered", async () => {
      // Newest first, as the repository returns them.
      messageRepo.find.mockResolvedValue([
        { message_id: "m-assistant", role: "assistant", content: "" },
        { message_id: "m-user", role: "user", content: "What is missing?" },
        { message_id: "m2", role: "assistant", content: "Earlier answer" },
        { message_id: "m1", role: "user", content: "Earlier question" },
      ]);

      const history = await service.loadHistory(CONVERSATION, [
        "m-user",
        "m-assistant",
      ]);

      const { where, order, take } = messageRepo.find.mock.calls[0][0];
      expect(where.conversation_id).toBe(CONVERSATION);
      expect(where.role.value).toEqual(["user", "assistant"]);
      // Replies in error never come back to the model.
      // Replies in error are read for their changes only.
      expect(where.status.value).toEqual(["complete", "stopped", "error"]);
      expect(order).toEqual({ created_at: "DESC", message_id: "DESC" });
      expect(take).toBe(80);
      expect(history).toEqual([
        { role: "user", content: "Earlier question" },
        { role: "assistant", content: "Earlier answer" },
      ]);
    });
  });

  describe("persistReply", () => {
    const reply = {
      text: "Your CV lacks SQL.",
      status: TaliMessageStatus.COMPLETE,
      tokensIn: 120,
      tokensOut: 7,
    };

    it("stores the reply's final state", async () => {
      await expect(service.persistReply("m2", reply)).resolves.toBeNull();

      expect(messageRepo.update).toHaveBeenCalledWith(
        { message_id: "m2" },
        {
          content: "Your CV lacks SQL.",
          status: TaliMessageStatus.COMPLETE,
          tokens_in: 120,
          tokens_out: 7,
        },
      );
    });

    it("reports a deleted conversation when the reply's row is gone", async () => {
      messageRepo.update.mockResolvedValue({ affected: 0 });

      await expect(service.persistReply("m2", reply)).resolves.toBe(
        TALI_ERROR.CONVERSATION_DELETED,
      );
    });

    it("reports it too when the write fails on the foreign key", async () => {
      messageRepo.update.mockRejectedValue(
        Object.assign(new Error("fk"), { code: "23503" }),
      );

      await expect(service.persistReply("m2", reply)).resolves.toBe(
        TALI_ERROR.CONVERSATION_DELETED,
      );
    });

    it("reports tali.unavailable when the database fails for another reason", async () => {
      messageRepo.update.mockRejectedValue(new Error("db down"));

      await expect(service.persistReply("m2", reply)).resolves.toBe(
        TALI_ERROR.UNAVAILABLE,
      );
      expect(Logger.prototype.error).toHaveBeenCalled();
    });
  });
});
