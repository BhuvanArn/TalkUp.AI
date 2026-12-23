import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";

import { createShareToken, isShareToken } from "@common/utils/shareToken";

import { note } from "@entities/note.entity";
import { note_share } from "@entities/noteShare.entity";

import { NoteShareDto, SharedNoteDto } from "./dto/noteShare.dto";

/** The link that lets anyone read one note, without an account. */
@Injectable()
export class NoteShareService {
  private readonly logger = new Logger(NoteShareService.name);

  constructor(
    @InjectRepository(note_share)
    private readonly shares: Repository<note_share>,
    @InjectRepository(note)
    private readonly notes: Repository<note>,
  ) {}

  async get(userId: string, noteId: string): Promise<NoteShareDto | null> {
    await this.assertOwned(userId, noteId);
    const share = await this.find(noteId);
    return share && { token: share.token };
  }

  /**
   * Creates the link, or gives the one that exists: a second tab must not cut
   * off whoever already has it.
   */
  async create(userId: string, noteId: string): Promise<NoteShareDto> {
    await this.assertOwned(userId, noteId);
    // Two requests at once: the first one's token stays, both answer it.
    await this.guarded(() =>
      this.shares
        .createQueryBuilder()
        .insert()
        .values({ note_id: noteId, token: createShareToken() })
        .orIgnore()
        .execute(),
    );
    const share = await this.find(noteId);
    // Stopped from elsewhere right after.
    if (!share) throw new NotFoundException("Shared note not found.");
    return { token: share.token };
  }

  async remove(userId: string, noteId: string): Promise<void> {
    await this.assertOwned(userId, noteId);
    await this.guarded(() => this.shares.delete({ note_id: noteId }));
  }

  /** The note behind a link. An unknown or stopped link is a 404. */
  async read(token: string): Promise<SharedNoteDto> {
    const share = isShareToken(token)
      ? await this.guarded(() =>
          this.shares.findOne({ where: { token }, relations: { note: true } }),
        )
      : null;
    if (!share) throw new NotFoundException("Shared note not found.");

    const { title, content, updated_at } = share.note;
    return { title, content: content ?? "", updated_at };
  }

  private find(noteId: string): Promise<note_share | null> {
    return this.guarded(() =>
      this.shares.findOne({ where: { note_id: noteId } }),
    );
  }

  private async assertOwned(userId: string, noteId: string): Promise<void> {
    const owned = await this.guarded(() =>
      this.notes.existsBy({ note_id: noteId, user_id: userId }),
    );
    if (!owned) throw new NotFoundException("Note not found.");
  }

  /**
   * A failed query carries its parameters, the token among them, and Nest logs
   * an unhandled error whole: only its message goes to the log.
   */
  private async guarded<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (error) {
      this.logger.error(
        `Note sharing query failed: ${(error as Error).message}`,
      );
      throw new InternalServerErrorException(
        "Internal server error while reading or changing the link of a note.",
      );
    }
  }
}
