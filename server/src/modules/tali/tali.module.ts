import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { AccessTokenGuard } from "@common/guards/accessToken.guard";

import { tali_conversation } from "@entities/taliConversation.entity";
import { tali_message } from "@entities/taliMessage.entity";
import { user } from "@entities/user.entity";

import { TaliConversationsService } from "./tali-conversations.service";
import { TaliController } from "./tali.controller";
import { TaliRetentionCron } from "./tali.cron";

@Module({
  imports: [TypeOrmModule.forFeature([tali_conversation, tali_message, user])],
  controllers: [TaliController],
  providers: [TaliConversationsService, TaliRetentionCron, AccessTokenGuard],
})
export class TaliModule {}
