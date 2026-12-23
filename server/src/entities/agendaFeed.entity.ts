import {
  Column,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
} from "typeorm";

import { user } from "./user.entity";

/**
 * The private address of a user's calendar, one per user at most. The token is
 * the whole access control of the public feed: a new one replaces it, and the
 * old address stops at once. It is kept readable, not hashed, because the page
 * shows the link again; what it opens sits in the same database.
 * Created by TypeORM synchronize (POSTGRES_SYNC=true): no migration.
 */
@Entity()
export class agenda_feed {
  @PrimaryColumn("uuid")
  user_id: string;

  @OneToOne(() => user, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: user;

  @Index({ unique: true })
  @Column({ type: "varchar", length: 43 })
  token: string;

  // The feed is read by a calendar service, which says nothing of the user:
  // both are kept from the request that created the link.
  @Column({ type: "varchar", length: 64 })
  time_zone: string;

  @Column({ type: "varchar", length: 2 })
  language: string;

  // The proof that a calendar follows the link; null until the first read.
  @Column({ type: "timestamptz", nullable: true, default: null })
  last_read_at: Date | null;
}
