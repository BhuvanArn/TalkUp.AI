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

import { UserId } from "@common/decorators/userId.decorator";
import { AccessTokenGuard } from "@common/guards/accessToken.guard";

import { SimulationSummaryDto } from "./dto/simulationSummary.dto";
import { InterviewReadService } from "./interview-read.service";

/**
 * Lives in the AI module, under the applications path: the data is the
 * simulations', and the AI module already depends on the applications one.
 */
@ApiTags("Applications")
@UseGuards(AccessTokenGuard)
@Controller("applications")
export class ApplicationSimulationsController {
  constructor(private readonly interviewRead: InterviewReadService) {}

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
  ): Promise<SimulationSummaryDto[]> {
    return this.interviewRead.listSimulations(userId, { applicationId });
  }
}
