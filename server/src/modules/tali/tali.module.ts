import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { AccessTokenGuard } from "@common/guards/accessToken.guard";
import { RedisModule } from "@common/redis/redis.module";

import { tali_action } from "@entities/taliAction.entity";
import { tali_attachment } from "@entities/taliAttachment.entity";
import { tali_conversation } from "@entities/taliConversation.entity";
import { tali_message } from "@entities/taliMessage.entity";
import { user } from "@entities/user.entity";

import { AgendaModule } from "../agenda/agenda.module";
import { AiModule } from "../ai/ai.module";
import { ApplicationsModule } from "../applications/applications.module";
import { NotesModule } from "../notes/notes.module";
import { UsersModule } from "../users/users.module";
import { TaliActionsService } from "./actions/tali-actions.service";
import { TaliAttachmentsService } from "./attachments/tali-attachments.service";
import { TaliVisionService } from "./attachments/tali-vision.service";
import { TaliContextSourcesService } from "./context/tali-context-sources.service";
import { TaliContextService } from "./context/tali-context.service";
import { TaliBudgetService } from "./tali-budget.service";
import { TaliConversationsService } from "./tali-conversations.service";
import { TaliLlmService } from "./tali-llm.service";
import { TaliLockService } from "./tali-lock.service";
import { TaliMessagesService } from "./tali-messages.service";
import { TaliStreamService } from "./tali-stream.service";
import { TaliController } from "./tali.controller";
import { TaliRetentionCron } from "./tali.cron";
import { TaliToolsService } from "./tools/tali-tools.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      tali_conversation,
      tali_message,
      tali_attachment,
      tali_action,
      user,
    ]),
    RedisModule,
    // InterviewReadService, for simulation debriefs.
    AiModule,
    ApplicationsModule,
    UsersModule,
    NotesModule,
    AgendaModule,
  ],
  controllers: [TaliController],
  providers: [
    TaliConversationsService,
    TaliContextService,
    TaliContextSourcesService,
    TaliLockService,
    TaliBudgetService,
    TaliLlmService,
    TaliMessagesService,
    TaliStreamService,
    TaliToolsService,
    TaliRetentionCron,
    TaliAttachmentsService,
    TaliVisionService,
    TaliActionsService,
    AccessTokenGuard,
  ],
})
export class TaliModule {}
