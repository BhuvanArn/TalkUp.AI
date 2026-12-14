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

import { ApplicationSimulationsService } from "./application-simulations.service";
import { ApplicationSimulationDto } from "./dto/applicationSimulations.dto";

/**
 * Lives in the AI module, under the applications path: the data is the
 * simulations', and the AI module already depends on the applications one.
 */
@ApiTags("Applications")
@UseGuards(AccessTokenGuard)
@Controller("applications")
export class ApplicationSimulationsController {
  constructor(private readonly simulations: ApplicationSimulationsService) {}

  @ApiOperation({
    summary:
      "List an application's simulations, newest first, with their verbal analysis",
  })
  @ApiOkResponse({ type: [ApplicationSimulationDto] })
  @ApiNotFoundResponse({ description: "Application not found" })
  @ApiUnauthorizedResponse()
  @Get(":applicationId/simulations")
  async list(
    @Param("applicationId", new ParseUUIDPipe()) applicationId: string,
    @UserId() userId: string,
  ): Promise<ApplicationSimulationDto[]> {
    return this.simulations.list(applicationId, userId);
  }
}
