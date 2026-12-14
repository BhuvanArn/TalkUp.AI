import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { HttpModule } from "@nestjs/axios";

import { AccessTokenGuard } from "@common/guards/accessToken.guard";

import { ai_interview } from "@entities/aiInterview.entity";
import { user } from "@entities/user.entity";
import { ai_transcript } from "@entities/aiTranscript.entity";
import { ai_verbal_analysis } from "@entities/aiVerbalAnalysis.entity";

import { AiController } from "./ai.controller";
import { ApplicationSimulationsController } from "./application-simulations.controller";
import { ApplicationSimulationsService } from "./application-simulations.service";
import { AiService } from "./ai.service";
import { InterviewReadService } from "./interview-read.service";
import { SimulationModule } from "../simulation/simulation.module";
import { ApplicationsModule } from "../applications/applications.module";

@Module({
  imports: [
    SimulationModule,
    ApplicationsModule,
    TypeOrmModule.forFeature([
      ai_interview,
      ai_transcript,
      ai_verbal_analysis,
      user,
    ]),
    HttpModule.register({
      timeout: 5000,
    }),
  ],
  providers: [
    AiService,
    InterviewReadService,
    ApplicationSimulationsService,
    AccessTokenGuard,
  ],
  controllers: [AiController, ApplicationSimulationsController],
  exports: [InterviewReadService],
})
export class AiModule {}
