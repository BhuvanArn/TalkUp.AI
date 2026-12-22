import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  JoinColumn,
  BeforeInsert,
  ManyToOne,
  Index,
} from "typeorm";
import { uuidv7 } from "uuidv7";

import { AiTranscriptStated } from "@common/enums/AiTranscriptStated";

import { ai_interview } from "./aiInterview.entity";

/**
 * One line said during a simulation, by the candidate or the recruiter, in the
 * order the server received it: the simulation's only transcript, read by the
 * analytics page and by Tali. `role` reuses the `who_stated` enum; the read
 * maps each turn to a `{ transcript_id, content, who_stated, inserted_at }`
 * line.
 *
 * Created by TypeORM synchronize — no migration.
 */
@Entity()
// Unique: two writes racing for one position fail (logged by the service)
// instead of leaving an order that cannot be told apart.
@Index(["interview_id", "position"], { unique: true })
export class ai_simulation_turn {
  @PrimaryGeneratedColumn("uuid")
  turn_id: string;

  // A plain @Column next to its relation, see ai_interview.user_id (#242).
  @Column({ type: "uuid", nullable: true })
  interview_id: string;

  @ManyToOne(() => ai_interview, { onDelete: "CASCADE" })
  @JoinColumn({ name: "interview_id" })
  interview?: ai_interview;

  @Column({ type: "enum", enum: AiTranscriptStated })
  role: AiTranscriptStated;

  @Column({ type: "text" })
  content: string;

  /** Order within the interview, from 0. */
  @Column({ type: "int" })
  position: number;

  @CreateDateColumn({
    type: "timestamp with time zone",
    default: () => "CURRENT_TIMESTAMP",
  })
  created_at: Date;

  // ------ UUID manual generation to ensure V7 format ------ //

  @BeforeInsert()
  generateUUIDv7() {
    if (!this.turn_id) this.turn_id = uuidv7();
  }
}
