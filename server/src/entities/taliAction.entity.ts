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

import type { ApplicationStatus } from "@common/enums/ApplicationStatus";

import { tali_conversation } from "./taliConversation.entity";
import { tali_message } from "./taliMessage.entity";
import { user } from "./user.entity";

/** What Tali changes. One write tool each. */
export enum TaliActionType {
  APPLICATION_RENAME = "application.rename",
  APPLICATION_SET_STATUS = "application.set_status",
  APPLICATION_SET_INTERVIEW_DAY = "application.set_interview_day",
  NOTE_CREATE = "note.create",
  NOTE_APPEND = "note.append",
  AGENDA_CREATE_EVENT = "agenda.create_event",
  AGENDA_MOVE_EVENT = "agenda.move_event",
}

/**
 * `pending` waits for the user (Confirm or Cancel) and expires after 24 h.
 * `done` can be undone for 24 h, while the object has not changed since.
 * `cancelled`, `expired`, `failed` and `undone` are final.
 */
export enum TaliActionStatus {
  PENDING = "pending",
  DONE = "done",
  CANCELLED = "cancelled",
  EXPIRED = "expired",
  FAILED = "failed",
  UNDONE = "undone",
}

/** The object an action changes or created: what the web borders in accent. */
export interface TaliActionTarget {
  kind: "application" | "note" | "agenda_event";
  id: string;
}

/** What each action writes, validated by the server. Instants are ISO. */
export interface TaliActionParamsByType {
  [TaliActionType.APPLICATION_RENAME]: {
    /** Null gives the offer's title back. */
    name: string | null;
  };
  [TaliActionType.APPLICATION_SET_STATUS]: { status: ApplicationStatus };
  [TaliActionType.APPLICATION_SET_INTERVIEW_DAY]: {
    interviewAt: string | null;
  };
  [TaliActionType.NOTE_CREATE]: {
    title: string;
    /** TipTap HTML, every character of the model's text escaped. */
    content: string;
    applicationId: string | null;
  };
  [TaliActionType.NOTE_APPEND]: { content: string };
  [TaliActionType.AGENDA_CREATE_EVENT]: {
    title: string;
    startAt: string;
    endAt: string | null;
    allDay: boolean;
    location: string | null;
    timeZone: string;
  };
  [TaliActionType.AGENDA_MOVE_EVENT]: {
    startAt: string;
    endAt: string | null;
    allDay: boolean;
    /** The event as proposed on: Confirm fails once the user changed it. */
    eventUpdatedAt: string | null;
  };
}

export type TaliActionParams = TaliActionParamsByType[TaliActionType];

/** An event's times, as a move changes them. */
export interface TaliEventTimes {
  startAt: string;
  endAt: string | null;
  allDay: boolean;
}

/**
 * What undoing each action needs: the value before, and the state written,
 * to tell whether the object changed since (`updatedAt` null: it could not be
 * read back, and Undo finds it changed).
 */
export interface TaliActionUndoByType {
  [TaliActionType.APPLICATION_RENAME]: TaliApplicationUndo;
  [TaliActionType.APPLICATION_SET_STATUS]: TaliApplicationUndo;
  [TaliActionType.APPLICATION_SET_INTERVIEW_DAY]: TaliApplicationUndo;
  [TaliActionType.NOTE_CREATE]: { updatedAt: string | null };
  [TaliActionType.NOTE_APPEND]: { updatedAt: string | null; before: string };
  [TaliActionType.AGENDA_CREATE_EVENT]: { updatedAt: string | null };
  [TaliActionType.AGENDA_MOVE_EVENT]: {
    updatedAt: string | null;
    before: TaliEventTimes;
  };
}

/** The one field an application action changes, before and after. */
export interface TaliApplicationUndo {
  before: string | null;
  after: string | null;
}

export type TaliActionUndo = TaliActionUndoByType[TaliActionType];

/**
 * A change Tali made, or proposed, to the user's data, and its receipt. Tied
 * to the reply that proposed it: deleted with it (a retry) and with its
 * conversation (purge, deletion), so the journal lives as long as the
 * conversation. The write itself stays.
 * Created by TypeORM synchronize (POSTGRES_SYNC=true): no migration.
 */
// The actions of a conversation, in order, for its replies.
@Index(["conversation_id", "created_at"])
// The sweep of pending actions past their expiry.
@Index("IDX_tali_action_pending", ["expires_at"], {
  where: `"status" = 'pending'`,
})
@Entity()
export class tali_action {
  @PrimaryGeneratedColumn("uuid")
  action_id: string;

  @Column({ type: "uuid", nullable: false })
  user_id: string;

  @ManyToOne(() => user, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: user;

  @Column({ type: "uuid", nullable: false })
  conversation_id: string;

  @ManyToOne(() => tali_conversation, { onDelete: "CASCADE" })
  @JoinColumn({ name: "conversation_id" })
  conversation: tali_conversation;

  // The reply that proposed it.
  @Column({ type: "uuid", nullable: false })
  message_id: string;

  @ManyToOne(() => tali_message, { onDelete: "CASCADE" })
  @JoinColumn({ name: "message_id" })
  message: tali_message;

  @Column({ type: "varchar", length: 40 })
  type: TaliActionType;

  @Column({ type: "varchar", length: 16 })
  status: TaliActionStatus;

  // The object changed, or created once done; null for a creation not done.
  @Column({ type: "json", nullable: true })
  target: TaliActionTarget | null;

  // The new values, validated by the server.
  @Column({ type: "json" })
  params: TaliActionParams;

  // What undoing needs: the values before, and the state written (to tell
  // whether the object changed since). Null until done.
  @Column({ type: "json", nullable: true })
  undo: TaliActionUndo | null;

  // What the receipt shows, read from the database (names, dates).
  @Column({ type: "json" })
  label_params: Record<string, string | number | boolean>;

  @CreateDateColumn({
    type: "timestamp with time zone",
    precision: 3,
    default: () => "CURRENT_TIMESTAMP",
  })
  created_at: Date;

  // Pending: when it expires. Done: until when it can be undone.
  @Column({ type: "timestamp with time zone", nullable: true })
  expires_at: Date | null;

  @Column({ type: "timestamp with time zone", nullable: true })
  decided_at: Date | null;

  @BeforeInsert()
  generateUUIDv7() {
    if (!this.action_id) this.action_id = uuidv7();
  }
}
