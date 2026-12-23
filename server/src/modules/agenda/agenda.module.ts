import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { agenda_event } from "@entities/agenda.entity";
import { agenda_feed } from "@entities/agendaFeed.entity";
import { application } from "@entities/application.entity";
import { AccessTokenGuard } from "@common/guards/accessToken.guard";

import { AgendaService } from "./agenda.service";
import { AgendaController } from "./agenda.controller";
import { AgendaFeedController } from "./agenda-feed.controller";
import { AgendaFeedService } from "./agenda-feed.service";
import { CalendarController } from "./calendar.controller";
import { user } from "@entities/user.entity";

@Module({
  imports: [
    TypeOrmModule.forFeature([agenda_event, agenda_feed, application, user]),
  ],
  // AgendaFeedController first: `agenda/:id` would take `agenda/feed`.
  controllers: [AgendaFeedController, AgendaController, CalendarController],
  providers: [AgendaService, AgendaFeedService, AccessTokenGuard],
  exports: [AgendaService],
})
export class AgendaModule {}
