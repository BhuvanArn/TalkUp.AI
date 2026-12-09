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

import { user } from "./user.entity";

// One conversation with Tali. Listed newest activity first, per user, hence the
// first index; the retention purge filters on last_activity_at alone, hence the
// second. The daily purge of conversations left without a message reads the
// table by created_at, without an index: once a day, on a small table.
// Created by TypeORM synchronize (POSTGRES_SYNC=true) — no migration.
@Index(["user_id", "last_activity_at"])
@Index(["last_activity_at"])
@Entity()
export class tali_conversation {
  @PrimaryGeneratedColumn("uuid")
  conversation_id: string;

  @Column({ type: "uuid", nullable: false })
  user_id: string;

  @ManyToOne(() => user, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: user;

  // Start of the first message (no LLM call). Null until that message.
  @Column({ type: "varchar", length: 120, nullable: true })
  title: string | null;

  @CreateDateColumn({
    type: "timestamp with time zone",
    precision: 3,
    default: () => "CURRENT_TIMESTAMP",
  })
  created_at: Date;

  // Bumped explicitly on every message and regenerate: it drives the list
  // order and the 30-day purge. Not an @UpdateDateColumn, which would not move
  // when a message row is added. Millisecond precision so the value survives a
  // round trip through a JS Date, which the list cursor relies on.
  @Column({
    type: "timestamp with time zone",
    precision: 3,
    default: () => "CURRENT_TIMESTAMP",
  })
  last_activity_at: Date;

  @BeforeInsert()
  generateUUIDv7() {
    if (!this.conversation_id) this.conversation_id = uuidv7();
  }
}
