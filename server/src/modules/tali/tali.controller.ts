import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseFilters,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";

import { ParamId } from "@common/decorators/paramId.decorator";
import { UserId } from "@common/decorators/userId.decorator";
import { AccessTokenGuard } from "@common/guards/accessToken.guard";

import {
  ConversationCreatedDto,
  ConversationDto,
  ConversationListDto,
} from "./dto/conversationResponse.dto";
import { ListConversationsQueryDto } from "./dto/listConversationsQuery.dto";
import { TaliConversationsService } from "./tali-conversations.service";
import { TaliThrottlerFilter } from "./tali-throttler.filter";

const MINUTE_MS = 60_000;

/**
 * Tali, the interview-coaching assistant. Errors raised by the module carry
 * `{statusCode, code, message}`; `code` is one of the `tali.*` codes.
 *
 * Validation errors (400: a malformed id, limit or cursor) and a missing
 * session (401) keep Nest's own body, without `code`: the web treats them as a
 * generic error.
 *
 * Guard order matters: AccessTokenGuard sets `req.userId`, which the
 * ThrottlerGuard then uses to count per user. Every route is limited to the
 * module default (10/min, per user and per route) unless it overrides it.
 */
@ApiTags("Tali")
@ApiUnauthorizedResponse({ description: "Missing or invalid session cookie." })
@ApiTooManyRequestsResponse({
  description: "Rate limit reached (`tali.rate_limited`).",
})
@Controller("tali")
@UseGuards(AccessTokenGuard, ThrottlerGuard)
@UseFilters(TaliThrottlerFilter)
export class TaliController {
  constructor(private readonly conversations: TaliConversationsService) {}

  @ApiOperation({
    summary: "Create an empty conversation with Tali.",
    description:
      "Until its first message the conversation is left out of the list, but can be read by its id. Still empty 24 hours after its creation, it is deleted by the daily retention job.",
  })
  @ApiCreatedResponse({
    description: "Conversation created.",
    type: ConversationCreatedDto,
  })
  @Post("conversations")
  createConversation(
    @UserId() userId: string,
  ): Promise<ConversationCreatedDto> {
    return this.conversations.create(userId);
  }

  @ApiOperation({
    summary:
      "List the caller's conversations, most recent activity first. Page with the opaque `nextCursor`.",
    description:
      "Conversations without a message are not listed. They can still be read by their id.",
  })
  @ApiOkResponse({
    description: "A page of conversations, each with at least one message.",
    type: ConversationListDto,
  })
  @ApiBadRequestResponse({ description: "Badly formatted cursor or limit." })
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  @UsePipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  )
  @Get("conversations")
  listConversations(
    @UserId() userId: string,
    @Query() query: ListConversationsQueryDto,
  ): Promise<ConversationListDto> {
    return this.conversations.list(userId, query);
  }

  @ApiOperation({
    summary:
      "Retrieve one conversation with its 100 most recent messages, oldest first.",
  })
  @ApiOkResponse({ description: "The conversation.", type: ConversationDto })
  @ApiBadRequestResponse({ description: "Badly formatted conversation id." })
  @ApiNotFoundResponse({
    description:
      "Conversation missing or owned by someone else (`tali.not_found`).",
  })
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  @Get("conversations/:id")
  getConversation(
    @UserId() userId: string,
    @ParamId() id: string,
  ): Promise<ConversationDto> {
    return this.conversations.getOne(userId, id);
  }

  // On its own path: Express ignores a trailing slash, so a `DELETE
  // conversations` route would also answer `DELETE conversations/` and a
  // client that lost its conversation id would wipe the whole history.
  @ApiOperation({
    summary: "Delete the caller's whole history of conversations with Tali.",
  })
  @ApiNoContentResponse({ description: "History deleted." })
  @Throttle({ default: { limit: 5, ttl: MINUTE_MS } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete("history")
  async deleteAllConversations(@UserId() userId: string): Promise<void> {
    await this.conversations.removeAll(userId);
  }

  @ApiOperation({ summary: "Delete one conversation and its messages." })
  @ApiNoContentResponse({ description: "Conversation deleted." })
  @ApiBadRequestResponse({ description: "Badly formatted conversation id." })
  @ApiNotFoundResponse({
    description:
      "Conversation missing or owned by someone else (`tali.not_found`).",
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete("conversations/:id")
  async deleteConversation(
    @UserId() userId: string,
    @ParamId() id: string,
  ): Promise<void> {
    await this.conversations.remove(userId, id);
  }
}
