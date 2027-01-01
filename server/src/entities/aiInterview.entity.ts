import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
  BeforeInsert,
  ManyToOne,
} from "typeorm";
import { uuidv7 } from "uuidv7";

import { AiInterviewStatus } from "@common/enums/AiInterviewStatus";
import { user } from "./user.entity";

@Entity()
export class ai_interview {
  @PrimaryGeneratedColumn("uuid")
  interview_id: string;

  @Column({ type: "varchar", length: 50 })
  type: string;

  // The FK is a plain @Column next to its relation: a relation-only property
  // stays undefined on a find() without `relations`, and a simulation leaving
  // the queue then signed its WebSocket token without a user (#242). Nullable,
  // as the relation made it, so synchronize plans no schema change.
  @Column({ type: "uuid", nullable: true })
  user_id: string;

  @ManyToOne(() => user, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user?: user;

  @Column({ type: "varchar", length: 30, default: "French" })
  language: string;

  @Column({
    type: "enum",
    enum: AiInterviewStatus,
    default: AiInterviewStatus.ASKED,
  })
  status: AiInterviewStatus;

  @Column({ type: "int", nullable: true })
  score: number;

  @Column({ type: "text", nullable: true })
  feedback: string;

  @Column({ type: "varchar", length: 2048, nullable: true, name: "video_link" })
  video_link: string;

  @Column({ type: "text", nullable: true, name: "job_context" })
  job_context: string | null;

  /** Application the candidate is training for (optional). */
  @Column({ type: "uuid", nullable: true, name: "application_id" })
  application_id: string | null;

  /**
   * Recruiter persona chosen before the simulation. Nullable for rows created
   * before F18; a missing id resolves to Sophie Martin. Applied by TypeORM
   * synchronize — no migration.
   */
  @Column({ type: "varchar", length: 64, nullable: true, name: "persona_id" })
  persona_id: string | null;

  @CreateDateColumn({
    type: "timestamp with time zone",
    default: () => "CURRENT_TIMESTAMP",
  })
  created_at: Date;

  @UpdateDateColumn({
    type: "timestamp with time zone",
    default: () => "CURRENT_TIMESTAMP",
  })
  updated_at: Date;

  @Column({ type: "timestamp with time zone", nullable: true })
  ended_at?: Date;

  /**
   * When its answers were matched to the steps of the preparation path; null
   * until then. Applied by TypeORM synchronize — no migration.
   */
  @Column({ type: "timestamp with time zone", nullable: true })
  path_reviewed_at: Date | null;

  // ------ UUID manual generation to ensure V7 format ------ //

  @BeforeInsert()
  generateUUIDv7() {
    if (!this.interview_id) this.interview_id = uuidv7();
  }
}
