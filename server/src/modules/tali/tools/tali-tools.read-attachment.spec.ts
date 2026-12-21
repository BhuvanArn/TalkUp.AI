import { Logger } from "@nestjs/common";

import { TALI_TOOLS, TaliToolName, validateToolArgs } from "./tali-tools";
import { TaliToolsService } from "./tali-tools.service";

const USER = "user-1";
const CONVERSATION = "019ac5a6-ada7-7a96-9a38-0000000000c1";
const FILE = "019AC5A6-ADA7-7A96-9A38-0000000000F1";
const file = FILE.toLowerCase();

const call = (args: unknown) => ({
  id: "call-1",
  type: "function" as const,
  function: {
    name: TaliToolName.READ_ATTACHMENT,
    arguments: JSON.stringify(args),
  },
});

describe("read_attachment", () => {
  it("offers its offset as a nullable integer, bounds left to the server", () => {
    const tool = TALI_TOOLS.find(
      (t) => t.function.name === TaliToolName.READ_ATTACHMENT,
    );
    expect(tool?.function.parameters).toMatchObject({
      properties: { offset: { type: ["integer", "null"] } },
    });
  });

  describe("validateToolArgs", () => {
    it.each([
      [{ attachmentId: FILE }, { attachmentId: file }],
      [
        { attachmentId: FILE, offset: 12000 },
        { attachmentId: file, offset: 12000 },
      ],
      [
        { attachmentId: FILE, offset: "24000" },
        { attachmentId: file, offset: 24000 },
      ],
      [{ attachmentId: FILE, offset: null }, { attachmentId: file }],
      [
        { attachmentId: FILE, offset: 0 },
        { attachmentId: file, offset: 0 },
      ],
      [
        { attachmentId: FILE, offset: 40000 },
        { attachmentId: file, offset: 40000 },
      ],
    ])("accepts %o", (args, expected) => {
      expect(validateToolArgs(TaliToolName.READ_ATTACHMENT, args)).toEqual(
        expected,
      );
    });

    it.each([
      [{}],
      [{ attachmentId: "42" }],
      [{ attachmentId: FILE, offset: -1 }],
      [{ attachmentId: FILE, offset: 1.5 }],
      [{ attachmentId: FILE, offset: 40001 }],
      [{ attachmentId: FILE, offset: "12k" }],
      [{ attachmentId: FILE, offset: true }],
    ])("refuses %o", (args) => {
      expect(validateToolArgs(TaliToolName.READ_ATTACHMENT, args)).toBeNull();
    });
  });

  describe("TaliToolsService", () => {
    let attachments: { findInConversation: jest.Mock };
    let service: TaliToolsService;
    const stored = (text: string) => ({
      attachment_id: file,
      file_name: "Grille d'entretien.pdf",
      extracted_text: text,
    });

    beforeEach(() => {
      attachments = { findInConversation: jest.fn() };
      service = new TaliToolsService(
        {} as never,
        {} as never,
        attachments as never,
        {} as never,
      );
      jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    });

    afterEach(() => jest.restoreAllMocks());

    it("reads a short file whole, labelled by its name", async () => {
      attachments.findInConversation.mockResolvedValue(stored("Question 1"));

      const outcome = await service.execute(
        USER,
        call({ attachmentId: FILE }),
        "Europe/Paris",
        CONVERSATION,
      );

      expect(attachments.findInConversation).toHaveBeenCalledWith(
        USER,
        CONVERSATION,
        file,
      );
      expect(outcome.ok).toBe(true);
      expect(outcome.part).toMatchObject({
        labelKey: "tali.tool.readAttachment",
        labelParams: { name: "Grille d'entretien.pdf" },
        target: { kind: "attachment", id: file },
      });
      expect(outcome.output).toContain('source="tool:read_attachment"');
      expect(outcome.output).toContain("The whole file.\n\nQuestion 1");
    });

    it("reads 12 000 characters from the offset, and says where to read on", async () => {
      const text = "a".repeat(12000) + "b".repeat(12000) + "c".repeat(100);
      attachments.findInConversation.mockResolvedValue(stored(text));

      const first = await service.execute(
        USER,
        call({ attachmentId: FILE }),
        undefined,
        CONVERSATION,
      );
      expect(first.output).toContain(
        "Characters 0 to 12000 of 24100. Call read_attachment again with offset 12000 to read on.",
      );

      const last = await service.execute(
        USER,
        call({ attachmentId: FILE, offset: 24000 }),
        undefined,
        CONVERSATION,
      );
      expect(last.output).toContain("Characters 24000 to 24100 of 24100.\n");
      expect(last.output).toContain("c".repeat(100));
      expect(last.output).not.toContain("bbb");
    });

    it("reads nothing past the end", async () => {
      attachments.findInConversation.mockResolvedValue(stored("short"));
      const outcome = await service.execute(
        USER,
        call({ attachmentId: FILE, offset: 500 }),
        undefined,
        CONVERSATION,
      );
      expect(outcome.output).toContain("Characters 5 to 5 of 5.");
    });

    it("answers not_found for a file of another conversation or user", async () => {
      attachments.findInConversation.mockResolvedValue(null);
      const outcome = await service.execute(
        USER,
        call({ attachmentId: FILE }),
        undefined,
        CONVERSATION,
      );
      expect(outcome).toMatchObject({ ok: false });
      expect(outcome.output).toContain("not_found");
    });

    it("reads nothing outside a conversation", async () => {
      const outcome = await service.execute(USER, call({ attachmentId: FILE }));
      expect(attachments.findInConversation).not.toHaveBeenCalled();
      expect(outcome.output).toContain("not_found");
    });

    it("answers unavailable when the database fails", async () => {
      attachments.findInConversation.mockRejectedValue(new Error("down"));
      const outcome = await service.execute(
        USER,
        call({ attachmentId: FILE }),
        undefined,
        CONVERSATION,
      );
      expect(outcome).toMatchObject({ ok: false });
      expect(outcome.output).toContain("unavailable");
    });
  });
});
