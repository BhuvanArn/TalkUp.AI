import {
  BeforeInsert,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { uuidv7 } from "uuidv7";

import { tali_conversation } from "./taliConversation.entity";
import { user } from "./user.entity";

/** What the file was. Word files come later (issue 254). */
export enum TaliAttachmentKind {
  PDF = "pdf",
  IMAGE = "image",
}

/** How its text was obtained. */
export enum TaliAttachmentReadBy {
  /** The PDF's own text layer. */
  TEXT = "text",
  /** Local OCR (Tesseract): a scan, or an image the vision model did not read. */
  OCR = "ocr",
  /** The vision model described the image. */
  VISION = "vision",
}

/**
 * A file joined to a message to Tali: only the text read from it is kept,
 * never the file. Uploaded first, without a conversation; linked to the
 * conversation and the message that sends it; purged 24 hours after its
 * upload if it was never sent, and with its conversation otherwise.
 * Created by TypeORM synchronize (POSTGRES_SYNC=true): no migration.
 */
// The files of a conversation, in order; the purge of those never sent reads
// them by age (conversation_id null). A user's unsent files, for "delete my
// history".
@Index(["conversation_id", "created_at"])
@Index(["user_id", "created_at"])
@Entity()
export class tali_attachment {
  @PrimaryGeneratedColumn("uuid")
  attachment_id: string;

  @Column({ type: "uuid", nullable: false })
  user_id: string;

  @ManyToOne(() => user, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: user;

  // Null until the message that joins it is sent.
  @Column({ type: "uuid", nullable: true })
  conversation_id: string | null;

  @ManyToOne(() => tali_conversation, { onDelete: "CASCADE" })
  @JoinColumn({ name: "conversation_id" })
  conversation: tali_conversation | null;

  // The `user` message that joined it.
  @Column({ type: "uuid", nullable: true })
  message_id: string | null;

  @Column({ type: "varchar", length: 16 })
  kind: TaliAttachmentKind;

  // The name shown, cleaned of paths and control characters.
  @Column({ type: "varchar", length: 255 })
  file_name: string;

  @Column({ type: "int" })
  size_bytes: number;

  // Pages of a PDF; null for an image.
  @Column({ type: "int", nullable: true })
  pages: number | null;

  // Pages read, when fewer than `pages` (a scan read by OCR); null otherwise.
  @Column({ type: "int", nullable: true })
  pages_read: number | null;

  @Column({ type: "varchar", length: 16 })
  read_by: TaliAttachmentReadBy;

  // True when the text was cut at its cap (TALI_ATTACHMENT_MAX_CHARS).
  @Column({ type: "boolean", default: false })
  truncated: boolean;

  // The text read, or the image's description.
  @Column({ type: "text" })
  extracted_text: string;

  @CreateDateColumn({
    type: "timestamp with time zone",
    precision: 3,
    default: () => "CURRENT_TIMESTAMP",
  })
  created_at: Date;

  @BeforeInsert()
  generateUUIDv7() {
    if (!this.attachment_id) this.attachment_id = uuidv7();
  }
}
