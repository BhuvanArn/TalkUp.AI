import {
  Controller,
  Body,
  Post,
  Put,
  UseGuards,
  Get,
  Param,
  Query,
} from "@nestjs/common";

import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiUnprocessableEntityResponse,
  ApiTags,
  ApiOkResponse,
  ApiExtraModels,
  ApiNotFoundResponse,
} from "@nestjs/swagger";

import { UsePipes } from "@nestjs/common/decorators/core/use-pipes.decorator";

import { PostValidationPipe } from "@common/pipes/PostValidationPipe";
import { AccessTokenGuard } from "@common/guards/accessToken.guard";
import { RequestLanguage } from "@common/decorators/requestLanguage.decorator";
import { UserId } from "@common/decorators/userId.decorator";
import { Language } from "@common/i18n/language";

import { AiService } from "./ai.service";

import { CreateAiInterviewDto } from "./dto/createAiInterview.dto";
import { PutAiInterviewDto } from "./dto/putAiInterview.dto";
import { GetInterviewsQueryDto } from "./dto/getInterviewsQuery.dto";
import { CreateAiInterviewResponseDto } from "./dto/createAiInterviewResponse.dto";
import { InterviewSessionDto } from "./dto/interviewSession.dto";

@ApiTags("AI")
@Controller("ai")
@UseGuards(AccessTokenGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @ApiOkResponse({ description: "Current simulation capacity snapshot." })
  @Get("capacity")
  async getCapacity() {
    return this.aiService.getCapacity();
  }

  @ApiCreatedResponse({
    description: "The AI interview has been successfully created or queued.",
    type: CreateAiInterviewResponseDto,
  })
  @ApiBadRequestResponse({
    description: "Badly formatted parameter.",
  })
  @ApiConflictResponse({
    description: "AI interview already asked.",
  })
  @ApiNotFoundResponse({
    description: "Application not found or not owned by the user.",
  })
  @ApiUnprocessableEntityResponse({
    description: "Missing parameter in request.",
  })
  @UsePipes(new PostValidationPipe())
  @Post("interviews")
  async createAiInterview(
    @Body() createAiInterviewDto: CreateAiInterviewDto,
    @UserId() userId: string,
  ) {
    return this.aiService.createInterview(createAiInterviewDto, userId);
  }

  @ApiExtraModels(GetInterviewsQueryDto)
  @ApiOkResponse({
    description: "List of AI interviews for the user.",
  })
  @ApiBadRequestResponse({
    description: "Badly formatted parameter.",
  })
  @Get("interviews")
  async getUserInterviews(
    @Query() query: GetInterviewsQueryDto,
    @UserId() userId: string,
  ) {
    return this.aiService.getUserInterviews(query, userId);
  }

  @ApiOkResponse({
    description:
      "A single AI interview with its transcripts: the stored turns, both voices in order.",
  })
  @ApiBadRequestResponse({
    description: "Badly formatted parameter.",
  })
  @ApiNotFoundResponse({
    description: "AI interview not found.",
  })
  @Get("interviews/:id")
  async getOneInterview(@Param("id") id: string, @UserId() userId: string) {
    return await this.aiService.getInterviewById(id, userId, true);
  }

  @ApiOkResponse({
    description: "Live simulation session state (queue position, entrypoint).",
    type: InterviewSessionDto,
  })
  @Get("interviews/:id/session")
  async getInterviewSession(@Param("id") id: string, @UserId() userId: string) {
    return this.aiService.getInterviewSession(id, userId);
  }

  @ApiOkResponse({
    description:
      "Interview cancelled and slot released. Its answers, if any, are matched to the steps of the preparation path in the background, as when it is completed.",
  })
  @Post("interviews/:id/cancel")
  async cancelInterview(
    @Param("id") id: string,
    @UserId() userId: string,
    @RequestLanguage() language: Language,
  ) {
    return this.aiService.cancelInterview(id, userId, language);
  }

  @ApiOkResponse({
    description: "Refresh Redis slot heartbeat for an active simulation.",
  })
  @ApiConflictResponse({
    description: "Interview is not in an active simulation state.",
  })
  @Post("interviews/:id/heartbeat")
  async heartbeatSimulation(@Param("id") id: string, @UserId() userId: string) {
    return this.aiService.heartbeatSimulation(id, userId);
  }

  @ApiOkResponse({
    description:
      "The AI interview has been successfully edited. Ending a simulation also starts, in the background, matching its answers to the steps of the application's preparation path; the feedback is written in the request's Accept-Language.",
    type: PutAiInterviewDto,
  })
  @ApiBadRequestResponse({
    description: "Badly formatted parameter.",
  })
  @ApiConflictResponse({
    description:
      'The simulation is over: its status can only become "completed".',
  })
  @ApiUnprocessableEntityResponse({
    description: "Missing parameter in request.",
  })
  @ApiNotFoundResponse({
    description: "AI interview not found.",
  })
  @UsePipes(new PostValidationPipe())
  @Put("interviews/:id")
  async editAiInterview(
    @Param("id") id: string,
    @Body() editAiInterviewDto: PutAiInterviewDto,
    @UserId() userId: string,
    @RequestLanguage() language: Language,
  ) {
    return this.aiService.editAiInterview(
      id,
      editAiInterviewDto,
      userId,
      language,
    );
  }

  @ApiOkResponse({
    description: "Verbal analysis report for the interview.",
  })
  @ApiNotFoundResponse({
    description: "Verbal analysis not found.",
  })
  @Get("interviews/:id/verbal-analysis")
  async getVerbalAnalysis(@Param("id") id: string, @UserId() userId: string) {
    return this.aiService.getVerbalAnalysis(id, userId);
  }
}
