import {
  BadRequestException,
  HttpStatus,
  Injectable,
  Logger,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, IsNull, Not, Raw, Repository } from "typeorm";

import { tali_attachment } from "@entities/taliAttachment.entity";

import {
  AttachmentDto,
  AttachmentUploadDto,
  AttachmentUploadItemDto,
} from "../dto/attachment.dto";
import {
  TALI_ATTACHMENT_CATALOGUE_MAX,
  TALI_ATTACHMENT_MAX_BYTES,
  TALI_ATTACHMENT_ORPHAN_TTL_HOURS,
  TALI_ATTACHMENTS_PER_MESSAGE,
  TALI_PURGE_BATCH_SIZE,
} from "../tali.config";
import { TALI_ERROR, TaliException } from "../tali.errors";
import {
  readTaliFile,
  TALI_FILE_ERROR,
  TaliFileError,
  TaliFileErrorCode,
} from "./tali-attachment-reader";
import { TaliVisionService } from "./tali-vision.service";

/** What the upload route hands over: Multer's file, in memory. */
export interface UploadedTaliFile {
  buffer: Buffer;
  originalname?: string;
  size: number;
}

const FILE_NAME_MAX_CHARS = 255;

/** Control characters, direction marks and isolates, zero-width marks. */
const HIDDEN_CHARACTERS =
  // eslint-disable-next-line no-control-regex -- control characters are what this removes.
  /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/**
 * The name to show: without a path, control characters or invisible
 * direction and zero-width marks (which can disguise an extension), at most 255
 * characters. Multer reads a multipart name as Latin-1; a UTF-8 name
 * ("Lettre_motivation_Qonto_été.pdf") is decoded back when it is one.
 */
export const cleanFileName = (raw: string | undefined): string => {
  let name = raw ?? "";
  const asUtf8 = Buffer.from(name, "latin1").toString("utf8");
  if (asUtf8 !== name && !asUtf8.includes("�")) name = asUtf8;
  name = name.replace(HIDDEN_CHARACTERS, "").trim();
  name = name.split(/[\\/]/).pop() ?? "";
  return name.slice(0, FILE_NAME_MAX_CHARS) || "file";
};

export const toAttachmentDto = (row: tali_attachment): AttachmentDto => ({
  attachmentId: row.attachment_id,
  kind: row.kind,
  fileName: row.file_name,
  pages: row.pages ?? null,
  pagesRead: row.pages_read ?? null,
  readBy: row.read_by,
  truncated: row.truncated,
});

const attachmentNotFound = (): TaliException =>
  new TaliException(
    HttpStatus.NOT_FOUND,
    TALI_ERROR.ATTACHMENT_NOT_FOUND,
    "Attachment not found.",
  );

/** The files of a conversation as the prompt uses them. */
export interface TaliPromptAttachments {
  /** Joined to the message being answered: sent in full. */
  current: tali_attachment[];
  /** Joined to earlier messages, the most recent first: an entry each. */
  earlier: tali_attachment[];
}

/**
 * The files joined to messages to Tali (§8). A file is read once, at upload:
 * only its text is kept, never its bytes. Until a message sends it, it belongs
 * to no conversation and can be removed; once sent, it lives and dies with
 * its conversation. Nothing here logs content: names and text never reach
 * the logs, only sizes, lengths and codes.
 */
@Injectable()
export class TaliAttachmentsService {
  private readonly logger = new Logger(TaliAttachmentsService.name);

  constructor(
    @InjectRepository(tali_attachment)
    private readonly repo: Repository<tali_attachment>,
    private readonly vision: TaliVisionService,
  ) {}

  /**
   * Reads and keeps the files, in parallel, one row per file in the order
   * sent. A file that cannot be read gives a `failed` row with its code and is
   * not kept; it never blocks the others.
   */
  async upload(
    userId: string,
    files: UploadedTaliFile[] | undefined,
  ): Promise<AttachmentUploadDto> {
    if (!files?.length) {
      throw new BadRequestException("Send 1 to 3 files in the `files` field.");
    }
    const items = await Promise.all(
      files
        .slice(0, TALI_ATTACHMENTS_PER_MESSAGE)
        .map((file) => this.uploadOne(userId, file)),
    );
    return { items };
  }

  private async uploadOne(
    userId: string,
    file: UploadedTaliFile,
  ): Promise<AttachmentUploadItemDto> {
    const fileName = cleanFileName(file.originalname);
    const started = Date.now();
    const failed = (errorCode: TaliFileErrorCode): AttachmentUploadItemDto => {
      this.logger.log(
        `Tali attachment refused: code=${errorCode} bytes=${file.size} durationMs=${Date.now() - started}`,
      );
      return { fileName, status: "failed", errorCode };
    };

    if (file.size > TALI_ATTACHMENT_MAX_BYTES) {
      return failed(TALI_FILE_ERROR.TOO_LARGE);
    }

    try {
      const read = await readTaliFile(file.buffer, (jpeg, signal) =>
        this.vision.describe(userId, jpeg, signal),
      );
      const row = await this.repo.save(
        this.repo.create({
          user_id: userId,
          conversation_id: null,
          message_id: null,
          kind: read.kind,
          file_name: fileName,
          size_bytes: file.size,
          pages: read.pages,
          pages_read: read.pagesRead,
          read_by: read.readBy,
          truncated: read.truncated,
          extracted_text: read.text,
        }),
      );
      this.logger.log(
        `Tali attachment read: kind=${read.kind} readBy=${read.readBy} bytes=${file.size} pages=${read.pages ?? "-"} chars=${read.text.length} truncated=${read.truncated} durationMs=${Date.now() - started}`,
      );
      return {
        fileName,
        status: "ready",
        attachment: toAttachmentDto(row),
      };
    } catch (error) {
      if (error instanceof TaliFileError) return failed(error.code);
      this.logger.warn(
        `Tali attachment failed: ${(error as Error).name} bytes=${file.size}`,
      );
      return failed(TALI_FILE_ERROR.UNREADABLE);
    }
  }

  /**
   * Removes a file not sent yet. 404 when it is missing, someone else's, or
   * already sent: a sent file goes with its conversation.
   */
  async remove(userId: string, attachmentId: string): Promise<void> {
    const result = await this.repo.delete({
      attachment_id: attachmentId,
      user_id: userId,
      conversation_id: IsNull(),
    });
    if (!result.affected) throw attachmentNotFound();
  }

  /**
   * Joins files to a message. Each must be the user's and not sent yet; the
   * check is the update itself, so two messages cannot take the same file.
   * When one is missing, none is joined and the message is refused (404).
   */
  async link(
    userId: string,
    attachmentIds: string[],
    conversationId: string,
    messageId: string,
  ): Promise<void> {
    if (!attachmentIds.length) return;
    const result = await this.repo.update(
      {
        attachment_id: In(attachmentIds),
        user_id: userId,
        conversation_id: IsNull(),
      },
      { conversation_id: conversationId, message_id: messageId },
    );
    if ((result.affected ?? 0) !== attachmentIds.length) {
      await this.unlink(messageId);
      throw attachmentNotFound();
    }
  }

  /** Gives back to the user the files of a message that was not stored. */
  async unlink(messageId: string): Promise<void> {
    await this.repo.update(
      { message_id: messageId },
      { conversation_id: null, message_id: null },
    );
  }

  /**
   * The files the prompt of a message uses: those joined to it in full, and
   * an entry for each of the 10 most recent joined to earlier messages.
   */
  async forPrompt(
    conversationId: string,
    messageId: string,
  ): Promise<TaliPromptAttachments> {
    const current = await this.repo.find({
      where: { conversation_id: conversationId, message_id: messageId },
      order: { created_at: "ASC", attachment_id: "ASC" },
    });
    const earlier = await this.repo.find({
      where: {
        conversation_id: conversationId,
        message_id: Not(messageId),
      },
      order: { created_at: "DESC", attachment_id: "DESC" },
      take: TALI_ATTACHMENT_CATALOGUE_MAX,
    });
    return { current, earlier };
  }

  /** A file of this conversation, for `read_attachment`; null otherwise. */
  async findInConversation(
    userId: string,
    conversationId: string,
    attachmentId: string,
  ): Promise<tali_attachment | null> {
    return this.repo.findOne({
      where: {
        attachment_id: attachmentId,
        user_id: userId,
        conversation_id: conversationId,
      },
    });
  }

  /** The files of a conversation by the message that joined them, oldest first. */
  async byMessage(
    conversationId: string,
  ): Promise<Map<string, AttachmentDto[]>> {
    const rows = await this.repo.find({
      select: {
        attachment_id: true,
        message_id: true,
        kind: true,
        file_name: true,
        pages: true,
        pages_read: true,
        read_by: true,
        truncated: true,
      },
      where: { conversation_id: conversationId },
      order: { created_at: "ASC", attachment_id: "ASC" },
    });
    const byMessage = new Map<string, AttachmentDto[]>();
    for (const row of rows) {
      if (!row.message_id) continue;
      const list = byMessage.get(row.message_id) ?? [];
      list.push(toAttachmentDto(row));
      byMessage.set(row.message_id, list);
    }
    return byMessage;
  }

  /** With the whole history: the files never sent. Sent ones follow their conversation. */
  async removeUnsent(userId: string): Promise<void> {
    await this.repo.delete({ user_id: userId, conversation_id: IsNull() });
  }

  /**
   * Deletes by batches the files uploaded over 24 hours ago and never sent.
   * The age is computed by the database; both conditions are checked again
   * by the DELETE, so a file sent since the select is kept.
   */
  async purgeUnsent(): Promise<number> {
    const uploadedBeforeTheTtl = () =>
      Raw(
        (column) => `${column} < now() - make_interval(hours => :orphanHours)`,
        { orphanHours: TALI_ATTACHMENT_ORPHAN_TTL_HOURS },
      );
    let deleted = 0;
    for (;;) {
      const batch = await this.repo.find({
        select: { attachment_id: true },
        where: {
          conversation_id: IsNull(),
          created_at: uploadedBeforeTheTtl(),
        },
        take: TALI_PURGE_BATCH_SIZE,
      });
      if (batch.length === 0) break;
      const result = await this.repo.delete({
        attachment_id: In(batch.map((row) => row.attachment_id)),
        conversation_id: IsNull(),
        created_at: uploadedBeforeTheTtl(),
      });
      deleted += result.affected ?? 0;
      if (batch.length < TALI_PURGE_BATCH_SIZE) break;
    }
    return deleted;
  }
}
