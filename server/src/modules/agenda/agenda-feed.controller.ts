import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
  UsePipes,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";

import { RequestLanguage } from "@common/decorators/requestLanguage.decorator";
import { UserId } from "@common/decorators/userId.decorator";
import { AccessTokenGuard } from "@common/guards/accessToken.guard";
import type { Language } from "@common/i18n/language";
import { PostValidationPipe } from "@common/pipes/PostValidationPipe";

import { AgendaFeedService } from "./agenda-feed.service";
import {
  AgendaFeedDto,
  AgendaFeedStateDto,
  CreateAgendaFeedDto,
} from "./dto/agendaFeed.dto";

/** The owner's side of the private calendar link. */
@ApiTags("Agenda")
@Controller("agenda/feed")
@UseGuards(AccessTokenGuard)
export class AgendaFeedController {
  constructor(private readonly service: AgendaFeedService) {}

  @ApiOperation({ summary: "The user's private calendar link, if any" })
  @ApiOkResponse({ type: AgendaFeedStateDto })
  @Get()
  async get(@UserId() userId: string): Promise<AgendaFeedStateDto> {
    return { feed: await this.service.get(userId) };
  }

  @ApiOperation({
    summary:
      "Create the link, or give the existing one; `replace` makes a new one",
  })
  @ApiCreatedResponse({ type: AgendaFeedDto })
  @ApiBadRequestResponse({ description: "Badly formatted body." })
  @UsePipes(new PostValidationPipe())
  @Post()
  create(
    @UserId() userId: string,
    // Undefined without a body. Not in the type: a union has no class at run
    // time, and nothing would be validated.
    @Body() body: CreateAgendaFeedDto,
    @RequestLanguage() language: Language,
  ): Promise<AgendaFeedDto> {
    return this.service.create(userId, language, body);
  }

  @ApiOperation({ summary: "Remove the link: nobody can read the feed" })
  @ApiNoContentResponse({ description: "Removed, or there was none." })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete()
  remove(@UserId() userId: string): Promise<void> {
    return this.service.remove(userId);
  }
}
