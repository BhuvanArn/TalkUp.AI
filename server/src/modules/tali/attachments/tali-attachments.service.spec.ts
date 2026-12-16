import { BadRequestException, Logger } from "@nestjs/common";
import { FindOperator } from "typeorm";

const mockReadTaliFile = jest.fn();
jest.mock("./tali-attachment-reader", () => {
  const actual = jest.requireActual("./tali-attachment-reader");
  return {
    ...actual,
    readTaliFile: (...args: unknown[]) => mockReadTaliFile(...args),
  };
});

import {
  tali_attachment,
  TaliAttachmentKind,
  TaliAttachmentReadBy,
} from "@entities/taliAttachment.entity";

import { TALI_ERROR } from "../tali.errors";
import { TALI_FILE_ERROR, TaliFileError } from "./tali-attachment-reader";
import {
  cleanFileName,
  TaliAttachmentsService,
  toAttachmentDto,
} from "./tali-attachments.service";

const USER = "019ac5a6-ada7-7a96-9a38-0000000000u1";
const CONVERSATION = "019ac5a6-ada7-7a96-9a38-0000000000c1";
const MESSAGE = "019ac5a6-ada7-7a96-9a38-0000000000m1";
const FILE_A = "019ac5a6-ada7-7a96-9a38-0000000000f1";
const FILE_B = "019ac5a6-ada7-7a96-9a38-0000000000f2";

const row = (overrides: Partial<tali_attachment> = {}): tali_attachment =>
  ({
    attachment_id: FILE_A,
    user_id: USER,
    conversation_id: CONVERSATION,
    message_id: MESSAGE,
    kind: TaliAttachmentKind.PDF,
    file_name: "Grille.pdf",
    size_bytes: 1000,
    pages: 4,
    pages_read: null,
    read_by: TaliAttachmentReadBy.TEXT,
    truncated: false,
    extracted_text: "Text",
    created_at: new Date(),
    ...overrides,
  }) as tali_attachment;

const file = (name: string, size = 1000) => ({
  buffer: Buffer.from("%PDF-"),
  originalname: name,
  size,
});

const sqlOf = (operator: unknown): string => {
  const found = operator as FindOperator<unknown>;
  if (found.type === "isNull") return "col IS NULL";
  if (found.type === "not") return `col != ${String(found.value)}`;
  return found.getSql?.("col") ?? "";
};

describe("TaliAttachmentsService", () => {
  let repo: {
    save: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
    update: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
  };
  let vision: { describe: jest.Mock };
  let service: TaliAttachmentsService;

  beforeEach(() => {
    repo = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, attachment_id: FILE_A })),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
    };
    vision = { describe: jest.fn().mockResolvedValue("An image.") };
    service = new TaliAttachmentsService(repo as any, vision as any);
    mockReadTaliFile.mockReset().mockResolvedValue({
      kind: TaliAttachmentKind.PDF,
      pages: 4,
      pagesRead: null,
      readBy: TaliAttachmentReadBy.TEXT,
      truncated: false,
      text: "Grille d'entretien",
    });
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });

  describe("upload", () => {
    it("reads each file and keeps its text, without a conversation", async () => {
      const result = await service.upload(USER, [file("Grille.pdf")]);

      expect(result.items).toEqual([
        {
          fileName: "Grille.pdf",
          status: "ready",
          attachment: {
            attachmentId: FILE_A,
            kind: "pdf",
            fileName: "Grille.pdf",
            pages: 4,
            pagesRead: null,
            readBy: "text",
            truncated: false,
          },
        },
      ]);
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: USER,
          conversation_id: null,
          message_id: null,
          extracted_text: "Grille d'entretien",
          size_bytes: 1000,
        }),
      );
    });

    it("gives a refused file its code without blocking the others, and keeps nothing of it", async () => {
      mockReadTaliFile
        .mockRejectedValueOnce(
          new TaliFileError(TALI_FILE_ERROR.TOO_MANY_PAGES),
        )
        .mockResolvedValueOnce({
          kind: TaliAttachmentKind.IMAGE,
          pages: null,
          pagesRead: null,
          readBy: TaliAttachmentReadBy.VISION,
          truncated: false,
          text: "A post.",
        });

      const { items } = await service.upload(USER, [
        file("Portfolio.pdf"),
        file("capture.png"),
      ]);

      expect(items[0]).toEqual({
        fileName: "Portfolio.pdf",
        status: "failed",
        errorCode: "pdf.too_many_pages",
      });
      expect(items[1].status).toBe("ready");
      expect(repo.save).toHaveBeenCalledTimes(1);
    });

    it("refuses a file over 10 MB without reading it", async () => {
      const { items } = await service.upload(USER, [
        file("Dossier.pdf", 10 * 1024 * 1024 + 1),
      ]);
      expect(items[0].errorCode).toBe(TALI_FILE_ERROR.TOO_LARGE);
      expect(mockReadTaliFile).not.toHaveBeenCalled();
    });

    it("calls an unexpected failure unreadable", async () => {
      mockReadTaliFile.mockRejectedValue(new Error("boom"));
      const { items } = await service.upload(USER, [file("x.pdf")]);
      expect(items[0].errorCode).toBe(TALI_FILE_ERROR.UNREADABLE);
    });

    it("describes images for the uploading user", async () => {
      await service.upload(USER, [file("capture.png")]);
      const describe = mockReadTaliFile.mock.calls[0][1];
      const signal = new AbortController().signal;
      await describe(Buffer.from("jpeg"), signal);
      expect(vision.describe).toHaveBeenCalledWith(
        USER,
        Buffer.from("jpeg"),
        signal,
      );
    });

    it("refuses a request without a file", async () => {
      await expect(service.upload(USER, [])).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.upload(USER, undefined)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("never reads more than 3 files", async () => {
      const { items } = await service.upload(
        USER,
        ["a", "b", "c", "d"].map((name) => file(`${name}.pdf`)),
      );
      expect(items).toHaveLength(3);
    });
  });

  describe("remove", () => {
    it("deletes a file of the user not sent yet", async () => {
      await service.remove(USER, FILE_A);
      const where = repo.delete.mock.calls[0][0];
      expect(where).toMatchObject({ attachment_id: FILE_A, user_id: USER });
      expect(sqlOf(where.conversation_id)).toBe("col IS NULL");
    });

    it("answers 404 for a file missing, someone else's or sent", async () => {
      repo.delete.mockResolvedValue({ affected: 0 });
      await expect(service.remove(USER, FILE_A)).rejects.toMatchObject({
        response: { code: TALI_ERROR.ATTACHMENT_NOT_FOUND },
      });
    });
  });

  describe("link", () => {
    it("joins the user's unsent files to the message", async () => {
      repo.update.mockResolvedValue({ affected: 2 });
      await service.link(USER, [FILE_A, FILE_B], CONVERSATION, MESSAGE);
      const [where, values] = repo.update.mock.calls[0];
      expect(where.user_id).toBe(USER);
      expect(sqlOf(where.conversation_id)).toBe("col IS NULL");
      expect(values).toEqual({
        conversation_id: CONVERSATION,
        message_id: MESSAGE,
      });
    });

    it("does nothing without files", async () => {
      await service.link(USER, [], CONVERSATION, MESSAGE);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("joins none and answers 404 when one is missing or taken", async () => {
      repo.update.mockResolvedValueOnce({ affected: 1 });
      await expect(
        service.link(USER, [FILE_A, FILE_B], CONVERSATION, MESSAGE),
      ).rejects.toMatchObject({
        response: { code: TALI_ERROR.ATTACHMENT_NOT_FOUND },
      });
      expect(repo.update).toHaveBeenLastCalledWith(
        { message_id: MESSAGE },
        { conversation_id: null, message_id: null },
      );
    });
  });

  describe("forPrompt", () => {
    it("loads the message's files, then the 10 latest of earlier messages", async () => {
      const current = [row()];
      const earlier = [row({ attachment_id: FILE_B, message_id: "other" })];
      repo.find.mockResolvedValueOnce(current).mockResolvedValueOnce(earlier);

      await expect(service.forPrompt(CONVERSATION, MESSAGE)).resolves.toEqual({
        current,
        earlier,
      });
      expect(repo.find.mock.calls[0][0].where).toEqual({
        conversation_id: CONVERSATION,
        message_id: MESSAGE,
      });
      const second = repo.find.mock.calls[1][0];
      expect(second.take).toBe(10);
      expect(second.order).toEqual({
        created_at: "DESC",
        attachment_id: "DESC",
      });
      expect(sqlOf(second.where.message_id)).toContain("!=");
    });
  });

  it("finds a file only in the user's conversation", async () => {
    await service.findInConversation(USER, CONVERSATION, FILE_A);
    expect(repo.findOne).toHaveBeenCalledWith({
      where: {
        attachment_id: FILE_A,
        user_id: USER,
        conversation_id: CONVERSATION,
      },
    });
  });

  it("groups a conversation's files by message", async () => {
    repo.find.mockResolvedValue([
      row(),
      row({ attachment_id: FILE_B }),
      row({ attachment_id: "x", message_id: null }),
    ]);
    const byMessage = await service.byMessage(CONVERSATION);
    expect(byMessage.get(MESSAGE)?.map((file) => file.attachmentId)).toEqual([
      FILE_A,
      FILE_B,
    ]);
    expect(byMessage.size).toBe(1);
  });

  it("removes the files never sent, with the history", async () => {
    await service.removeUnsent(USER);
    const where = repo.delete.mock.calls[0][0];
    expect(where.user_id).toBe(USER);
    expect(sqlOf(where.conversation_id)).toBe("col IS NULL");
  });

  describe("purgeUnsent", () => {
    it("deletes by batches the unsent files older than 24 hours, checked again", async () => {
      repo.find.mockResolvedValueOnce([
        { attachment_id: FILE_A },
        { attachment_id: FILE_B },
      ]);
      repo.delete.mockResolvedValue({ affected: 2 });

      await expect(service.purgeUnsent()).resolves.toBe(2);
      const where = repo.delete.mock.calls[0][0];
      expect(sqlOf(where.conversation_id)).toBe("col IS NULL");
      expect(sqlOf(where.created_at)).toBe(
        "col < now() - make_interval(hours => :orphanHours)",
      );
    });

    it("goes on while batches are full", async () => {
      const full = Array.from({ length: 500 }, (_, i) => ({
        attachment_id: `id-${i}`,
      }));
      repo.find.mockResolvedValueOnce(full).mockResolvedValueOnce([]);
      repo.delete.mockResolvedValue({ affected: 500 });
      await expect(service.purgeUnsent()).resolves.toBe(500);
      expect(repo.find).toHaveBeenCalledTimes(2);
    });
  });
});

describe("cleanFileName", () => {
  it.each([
    ["a plain name", "Grille.pdf", "Grille.pdf"],
    ["a path", "C:\\Users\\lea\\Grille.pdf", "Grille.pdf"],
    ["a Unix path", "../../etc/passwd", "passwd"],
    ["control characters", "Gri\u0000lle\n.pdf", "Grille.pdf"],
    [
      "direction and zero-width marks",
      "cv\u202efdp.exe\u200b\u2066\ufeff",
      "cvfdp.exe",
    ],
    ["nothing", undefined, "file"],
    ["only blanks", "   ", "file"],
    [
      "a UTF-8 name Multer read as Latin-1",
      Buffer.from("Lettre_été.pdf", "utf8").toString("latin1"),
      "Lettre_été.pdf",
    ],
    ["a real Latin-1 name", "café\u00ff.pdf", "café\u00ff.pdf"],
  ])("cleans %s", (_label, raw, expected) => {
    expect(cleanFileName(raw)).toBe(expected);
  });

  it("cuts at 255 characters", () => {
    expect(cleanFileName("a".repeat(300))).toHaveLength(255);
  });
});

describe("toAttachmentDto", () => {
  it("defaults missing page counts to null", () => {
    expect(
      toAttachmentDto(
        row({ pages: undefined, pages_read: undefined } as never),
      ),
    ).toMatchObject({ pages: null, pagesRead: null });
  });
});
