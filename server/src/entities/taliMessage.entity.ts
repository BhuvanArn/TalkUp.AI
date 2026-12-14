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

export enum TaliMessageRole {
  USER = "user",
  ASSISTANT = "assistant",
  TOOL = "tool",
}

export enum TaliMessageStatus {
  STREAMING = "streaming",
  COMPLETE = "complete",
  STOPPED = "stopped",
  ERROR = "error",
}

/**
 * What a `tool` message keeps: the tool's name, a label the web translates,
 * whether it read something, and what it read (a context element). Never the
 * result.
 */
export interface TaliToolPart {
  tool: string;
  labelKey: string;
  labelParams?: Record<string, string | number>;
  /** Absent on rows stored before lot 4 shipped this field. */
  ok?: boolean;
  /** The element read, when the read succeeded and names one. */
  target?: TaliContextRef;
}

/** One "Tali reads" element sent with a `user` message: identifiers only. */
export interface TaliContextRef {
  kind: string;
  id?: string;
}

// Messages are always read in (created_at, message_id) order.
@Index(["conversation_id", "created_at", "message_id"])
// Partial: the sweep of orphaned replies only ever looks at `streaming` rows,
// a handful at any time.
@Index("IDX_tali_message_streaming", ["created_at"], {
  where: `"status" = 'streaming'`,
})
@Entity()
export class tali_message {
  @PrimaryGeneratedColumn("uuid")
  message_id: string;

  @Column({ type: "uuid", nullable: false })
  conversation_id: string;

  @ManyToOne(() => tali_conversation, { onDelete: "CASCADE" })
  @JoinColumn({ name: "conversation_id" })
  conversation: tali_conversation;

  @Column({ type: "varchar", length: 16 })
  role: TaliMessageRole;

  // Message text; empty for `tool`.
  @Column({ type: "text", default: "" })
  content: string;

  // `tool`: the tool's name and label. `assistant`: cards, in a later batch.
  // Tool results are never stored.
  @Column({ type: "json", nullable: true })
  parts: TaliToolPart | Record<string, unknown>[] | null;

  @Column({ type: "json", nullable: true })
  context: TaliContextRef[] | null;

  @Column({
    type: "varchar",
    length: 16,
    default: TaliMessageStatus.COMPLETE,
  })
  status: TaliMessageStatus;

  @Column({ type: "varchar", length: 120, nullable: true })
  model: string | null;

  // Real usage whenever the provider sent it, whatever the status; an
  // estimate (ceil(chars / 4)) otherwise.
  @Column({ type: "int", nullable: true })
  tokens_in: number | null;

  @Column({ type: "int", nullable: true })
  tokens_out: number | null;

  @CreateDateColumn({
    type: "timestamp with time zone",
    precision: 3,
    default: () => "CURRENT_TIMESTAMP",
  })
  created_at: Date;

  @BeforeInsert()
  generateUUIDv7() {
    if (!this.message_id) this.message_id = uuidv7();
  }
}
