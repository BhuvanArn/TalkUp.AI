import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from "@nestjs/common";
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";

import { RequestLanguage } from "@common/decorators/requestLanguage.decorator";
import { UserId } from "@common/decorators/userId.decorator";
import { AccessTokenGuard } from "@common/guards/accessToken.guard";
import { Language } from "@common/i18n/language";

import { SimulationSummaryDto } from "./dto/simulationSummary.dto";
import { InterviewReadService } from "./interview-read.service";
import { PracticeReviewService } from "./practice-review.service";

/**
 * Lives in the AI module, under the applications path: the data is the
 * simulations', and the AI module already depends on the applications one.
 */
@ApiTags("Applications")
@UseGuards(AccessTokenGuard)
@Controller("applications")
export class ApplicationSimulationsController {
  constructor(
    private readonly interviewRead: InterviewReadService,
    private readonly practiceReview: PracticeReviewService,
  ) {}

  @ApiOperation({
    summary:
      "List an application's simulations, newest first, with their verbal analysis",
  })
  @ApiOkResponse({ type: [SimulationSummaryDto] })
  @ApiNotFoundResponse({ description: "Application not found" })
  @ApiUnauthorizedResponse()
  @Get(":applicationId/simulations")
  async list(
    @Param("applicationId", new ParseUUIDPipe()) applicationId: string,
    @UserId() userId: string,
    @RequestLanguage() language: Language,
  ): Promise<SimulationSummaryDto[]> {
    // First: the simulation it starts on may be one cut short without an
    // analysis, listed only while it runs so that the page can say so.
    await this.practiceReview.catchUp(userId, applicationId, language);
    const simulations = await this.interviewRead.listSimulations(userId, {
      applicationId,
      keep: (id) => this.practiceReview.isRunning(id),
    });
    return simulations.map((simulation) => ({
      ...simulation,
      pathReviewPending: this.practiceReview.isRunning(simulation.interviewId),
    }));
  }
}
