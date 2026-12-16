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

import { user } from "./user.entity";
import { ai_interview } from "./aiInterview.entity";
import { application } from "./application.entity";

@Entity()
export class note {
  @PrimaryGeneratedColumn("uuid")
  note_id: string;

  // Each FK is a plain @Column next to its relation: a relation-only property
  // stays undefined on a find() without `relations`, so the API dropped it
  // from the JSON (#240). They stay nullable, as the relations made them, so
  // synchronize plans no schema change. TypeORM types a join column after the
  // primary key it references; `type: "uuid"` only states that type.
  @Column({ type: "uuid", nullable: true })
  user_id: string;

  @ManyToOne(() => user, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user?: user;

  @Column({ type: "uuid", nullable: true })
  interview_id: string | null;

  @ManyToOne(() => ai_interview, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "interview_id" })
  interview?: ai_interview | null;

  // Application this note belongs to. Set directly for application-scoped notes
  // (roadmap "My notes"), and denormalized from the interview's application for
  // in-simulation notes — so filtering by application catches both without a
  // join. Null for general notes. SET NULL so deleting the application keeps the
  // note (it just becomes a general note).
  @Column({ type: "uuid", nullable: true })
  application_id: string | null;

  @ManyToOne(() => application, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "application_id" })
  application?: application | null;

  @Column({ type: "varchar", length: 255 })
  title: string;

  @Column({ type: "text", nullable: true })
  content: string | null;

  @Column({ type: "varchar", length: 30, default: "blue" })
  color: string;

  @Column({ type: "boolean", default: false })
  is_favorite: boolean;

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

  // ------ UUID manual generation to ensure V7 format ------ //

  @BeforeInsert()
  generateUUIDv7() {
    if (!this.note_id) this.note_id = uuidv7();
  }
}
