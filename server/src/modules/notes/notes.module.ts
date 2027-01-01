import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { note } from "@entities/note.entity";
import { note_share } from "@entities/noteShare.entity";
import { ai_interview } from "@entities/aiInterview.entity";
import { application } from "@entities/application.entity";
import { user } from "@entities/user.entity";
import { AccessTokenGuard } from "@common/guards/accessToken.guard";

import { NotesService } from "./notes.service";
import { NotesController } from "./notes.controller";
import { NoteShareService } from "./note-share.service";
import { SharedNotesController } from "./shared-notes.controller";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      note,
      note_share,
      ai_interview,
      application,
      user,
    ]),
  ],
  controllers: [NotesController, SharedNotesController],
  providers: [NotesService, NoteShareService, AccessTokenGuard],
  exports: [NotesService],
})
export class NotesModule {}
