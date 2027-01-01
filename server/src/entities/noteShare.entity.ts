import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
} from "typeorm";

import { note } from "./note.entity";

/**
 * The read-only link of a note, one per note at most. The token is the whole
 * access control of the public page: once the row is gone, the link is dead,
 * and a new one gets another token. Kept readable, not hashed, because the note
 * page shows the link again; what it opens sits in the same database.
 * Created by TypeORM synchronize (POSTGRES_SYNC=true): no migration.
 */
@Entity()
export class note_share {
  @PrimaryColumn("uuid")
  note_id: string;

  @OneToOne(() => note, { onDelete: "CASCADE" })
  @JoinColumn({ name: "note_id" })
  note: note;

  @Index({ unique: true })
  @Column({ type: "varchar", length: 43 })
  token: string;

  @CreateDateColumn({ type: "timestamptz" })
  created_at: Date;
}
