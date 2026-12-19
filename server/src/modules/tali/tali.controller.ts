import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
  UploadedFiles,
  UseFilters,
  UseGuards,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiProduces,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import type { Response } from "express";

import { ParamId } from "@common/decorators/paramId.decorator";
import { UserId } from "@common/decorators/userId.decorator";
import { AccessTokenGuard } from "@common/guards/accessToken.guard";
import { PostValidationPipe } from "@common/pipes/PostValidationPipe";

import { TaliActionsService } from "./actions/tali-actions.service";
import {
  TaliAttachmentsService,
  UploadedTaliFile,
} from "./attachments/tali-attachments.service";
import { TaliUploadFilter } from "./attachments/tali-upload.filter";
import { TaliContextSourcesService } from "./context/tali-context-sources.service";
import { ActionDto } from "./dto/action.dto";
import { AttachmentUploadDto } from "./dto/attachment.dto";
import {
  ContextSourcesDto,
  ContextSourcesQueryDto,
} from "./dto/contextSource.dto";
import {
  ConversationCreatedDto,
  ConversationDto,
  ConversationListDto,
} from "./dto/conversationResponse.dto";
import { ListConversationsQueryDto } from "./dto/listConversationsQuery.dto";
import { PostMessageDto } from "./dto/postMessage.dto";
import { RegenerateDto } from "./dto/regenerate.dto";
import { TaliConversationsService } from "./tali-conversations.service";
import { TaliStreamService } from "./tali-stream.service";
import { TaliThrottlerFilter } from "./tali-throttler.filter";
import {
  TALI_ATTACHMENT_MAX_BYTES,
  TALI_ATTACHMENTS_PER_MESSAGE,
} from "./tali.config";

const MINUTE_MS = 60_000;

const SSE_EVENTS = [
  "The reply is a stream of server-sent events (`text/event-stream`):",
  "",
  '- `message.start` — `{"userMessageId","assistantMessageId"}` (a regenerate only sends `assistantMessageId`);',
  '- `context.skipped` — `{"kind","id"}`: an element Tali could not read (missing, deleted, someone else\'s); the message goes on without it;',
  '- `tool.start` — `{"callId","tool","labelKey","labelParams"}`: Tali read something with a tool (at most 4 rounds of tools per reply); the label is an i18n key, its parameters come from the database (`read_attachment`: `{"name"}`, the file\'s name). A call the model got wrong (invalid arguments, unknown tool) is not sent: only the model is told;',
  '- `tool.end` — `{"callId","ok"}`: `ok` is false when the read failed (not found, unavailable);',
  '- `action` — `{"callId","action"}`: a change Tali made (`status: "done"`, undoable for 24 h) or proposed (`"pending"`, to confirm or cancel), or one that failed; `action` is a `TaliActionDto`, also returned with the reply in the conversation. Only when the write tools are on (`TALI_WRITE_TOOLS_ENABLED`);',
  '- `text.delta` — `{"text"}`: the next piece of the reply;',
  '- `message.end` — `{"status":"complete","usage":{"in","out"}}`;',
  '- `error` — `{"code"}`: `tali.upstream_error`, `tali.truncated` (the answer reached its length cap; the text received is kept), `tali.provider_busy` (the model provider\'s own rate limit, shared by all users: try again in a moment), `tali.timeout` (cut after 90 s), `tali.conversation_deleted`, `tali.shutdown` or `tali.unavailable`. No `message.end` follows.',
  "",
  "A `: ping` comment is sent every 15 s. To stop the reply, abort the request: what was received is kept with the status `stopped`.",
  "Errors found before the stream starts are plain HTTP errors, `{statusCode, code, message}`.",
].join("\n");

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
  constructor(
    private readonly conversations: TaliConversationsService,
    private readonly stream: TaliStreamService,
    private readonly contextSources: TaliContextSourcesService,
    private readonly attachments: TaliAttachmentsService,
    private readonly actions: TaliActionsService,
  ) {}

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

  @ApiOperation({
    summary: "List the documents Tali can read, as offered by “Add”.",
    description:
      "By pages of 20 rows at most, without content: the profile CV (first page only), then for each application (those with an upcoming interview first, the soonest first; then the others, most recently updated first; ties by application id) the application, its offer, its notes and its latest completed simulation, each only when Tali can read it. An application's rows are never split across pages, so a page may hold fewer than 20. Page with the opaque `nextCursor`. The cursor is a position in that order: if the applications change between two requests, a page can repeat or skip rows of the previous one, so drop a row already received (same `kind` and `id`). Every row of an application carries `applicationId` and a `group` (company, job title, interview date). A `simulation` row's `id` is the interview id. Send a row back as a `context` element (`kind`, `id`) of a message.",
  })
  @ApiOkResponse({
    description: "A page of documents, in the order to show them.",
    type: ContextSourcesDto,
  })
  @ApiBadRequestResponse({ description: "Badly formatted cursor." })
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  @UsePipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  )
  @Get("context-sources")
  listContextSources(
    @UserId() userId: string,
    @Query() query: ContextSourcesQueryDto,
  ): Promise<ContextSourcesDto> {
    return this.contextSources.list(userId, query.cursor);
  }

  // On its own path: Express ignores a trailing slash, so a `DELETE
  // conversations` route would also answer `DELETE conversations/` and a
  // client that lost its conversation id would wipe the whole history.
  @ApiOperation({
    summary: "Delete the caller's whole history of conversations with Tali.",
    description:
      "The files of the conversations go with them, and so do the files uploaded but never sent.",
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
  @ApiConflictResponse({
    description: "A reply is streaming in this conversation (`tali.busy`).",
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete("conversations/:id")
  async deleteConversation(
    @UserId() userId: string,
    @ParamId() id: string,
  ): Promise<void> {
    await this.conversations.remove(userId, id);
  }

  @ApiOperation({
    summary: "Send a message to Tali; the reply is streamed.",
    description: SSE_EVENTS,
  })
  @ApiProduces("text/event-stream")
  @ApiOkResponse({ description: "The stream of events." })
  @ApiBadRequestResponse({
    description:
      "Badly formatted conversation id, or a body field that is missing, badly formatted or unknown.",
  })
  @ApiNotFoundResponse({
    description:
      "Conversation missing or owned by someone else (`tali.not_found`), or a file of `attachmentIds` missing, someone else's or already sent (`tali.attachment_not_found`; none is joined).",
  })
  @ApiConflictResponse({
    description:
      "A reply is already streaming in this conversation (`tali.busy`).",
  })
  @ApiTooManyRequestsResponse({
    description:
      "Rate limit reached (`tali.rate_limited`) or daily token budget spent (`tali.quota_exceeded`).",
  })
  @ApiServiceUnavailableResponse({
    description: "Redis or the model is unavailable (`tali.unavailable`).",
  })
  @Throttle({ default: { limit: 20, ttl: MINUTE_MS } })
  @UsePipes(new PostValidationPipe())
  @HttpCode(HttpStatus.OK)
  @Post("conversations/:id/messages")
  async postMessage(
    @UserId() userId: string,
    @ParamId() id: string,
    @Body() body: PostMessageDto,
    @Res() res: Response,
  ): Promise<void> {
    // Everything that can fail with an HTTP error happens in `prepare`. Once
    // `stream` has flushed the headers, errors travel as SSE events.
    const run = await this.stream.prepareMessage(userId, id, body);
    await this.stream.stream(run, res);
  }

  @ApiOperation({
    summary:
      "Answer the last message again; the reply is streamed. The previous reply is deleted, not kept as a version.",
    description: SSE_EVENTS,
  })
  @ApiProduces("text/event-stream")
  @ApiOkResponse({ description: "The stream of events." })
  @ApiBadRequestResponse({
    description:
      "Badly formatted conversation id, or a body field that is badly formatted or unknown.",
  })
  @ApiNotFoundResponse({
    description:
      "Conversation missing or owned by someone else (`tali.not_found`).",
  })
  @ApiConflictResponse({
    description:
      "A reply is already streaming (`tali.busy`), the conversation has no message to answer (`tali.nothing_to_regenerate`), or the reply to replace made a change that is still in effect (`tali.has_actions`: undo it first).",
  })
  @ApiTooManyRequestsResponse({
    description:
      "Rate limit reached (`tali.rate_limited`) or daily token budget spent (`tali.quota_exceeded`).",
  })
  @ApiServiceUnavailableResponse({
    description: "Redis or the model is unavailable (`tali.unavailable`).",
  })
  @UsePipes(new PostValidationPipe())
  @HttpCode(HttpStatus.OK)
  @Post("conversations/:id/regenerate")
  async regenerate(
    @UserId() userId: string,
    @ParamId() id: string,
    @Body() body: RegenerateDto,
    @Res() res: Response,
  ): Promise<void> {
    const run = await this.stream.prepareRegenerate(userId, id, body);
    await this.stream.stream(run, res);
  }

  @ApiOperation({
    summary:
      "Upload files for Tali to read: 1 to 3, sent with a later message.",
    description:
      "Multipart, field `files`, no other field. PDF (20 pages at most), PNG, JPEG or WEBP, 10 MB each at most; the type is read from the file's first bytes, not from its name. Each file is read now, in up to 30 s: a PDF's text (a scan: its first 3 pages, by OCR), an image's description by the vision model (or its text, by OCR, when the model is missing or fails). Only the text is kept, never the file; an image's metadata is dropped before it is sent to the vision model, whose usage counts in the daily token budget. Send the ids with a message (`attachmentIds`). A file never sent is deleted 24 hours after its upload.",
  })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["files"],
      properties: {
        files: {
          type: "array",
          maxItems: TALI_ATTACHMENTS_PER_MESSAGE,
          items: { type: "string", format: "binary" },
        },
      },
    },
  })
  @ApiCreatedResponse({
    description:
      "One row per file, `ready` with the attachment or `failed` with its code; a refused file does not block the others.",
    type: AttachmentUploadDto,
  })
  @ApiBadRequestResponse({
    description:
      "No file, another field, or more than 3 files (`file.too_many`).",
  })
  @ApiPayloadTooLargeResponse({
    description: "A file is over 10 MB (`file.too_large`).",
  })
  @UseFilters(TaliUploadFilter)
  @UseInterceptors(
    FilesInterceptor("files", TALI_ATTACHMENTS_PER_MESSAGE, {
      limits: {
        fileSize: TALI_ATTACHMENT_MAX_BYTES,
        files: TALI_ATTACHMENTS_PER_MESSAGE,
        fields: 0,
      },
    }),
  )
  @Post("attachments")
  uploadAttachments(
    @UserId() userId: string,
    @UploadedFiles() files?: UploadedTaliFile[],
  ): Promise<AttachmentUploadDto> {
    return this.attachments.upload(userId, files);
  }

  @ApiOperation({
    summary: "Remove a file not sent yet.",
    description:
      "A file already sent with a message stays with its conversation, and is deleted with it.",
  })
  @ApiNoContentResponse({ description: "File removed." })
  @ApiBadRequestResponse({ description: "Badly formatted attachment id." })
  @ApiNotFoundResponse({
    description:
      "File missing, someone else's, or already sent (`tali.attachment_not_found`).",
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete("attachments/:id")
  async deleteAttachment(
    @UserId() userId: string,
    @ParamId() id: string,
  ): Promise<void> {
    await this.attachments.remove(userId, id);
  }

  @ApiOperation({
    summary: "Confirm a change Tali proposed, and make it.",
    description:
      "Only a `pending` action: an agenda event to add or move, or any change proposed in a reply that read a job offer or a file. The change goes through the app's own services, as the caller. Answers the action as it stands: `done`, or `failed` when the change could not be made (its object went, or the user changed the event, meanwhile).",
  })
  @ApiOkResponse({ description: "The action after it ran.", type: ActionDto })
  @ApiBadRequestResponse({ description: "Badly formatted action id." })
  @ApiNotFoundResponse({
    description: "Action missing or someone else's (`tali.action_not_found`).",
  })
  @ApiConflictResponse({
    description:
      "The action is no longer pending: already confirmed or cancelled (`tali.action_conflict`).",
  })
  @ApiGoneResponse({
    description:
      "The action waited more than 24 hours (`tali.action_expired`).",
  })
  @ApiServiceUnavailableResponse({
    description:
      "Tali's changes are turned off (`TALI_WRITE_TOOLS_ENABLED`, `tali.unavailable`): Cancel still works.",
  })
  @Throttle({ default: { limit: 20, ttl: MINUTE_MS } })
  @HttpCode(HttpStatus.OK)
  @Post("actions/:id/confirm")
  confirmAction(
    @UserId() userId: string,
    @ParamId() id: string,
  ): Promise<ActionDto> {
    return this.actions.confirm(userId, id);
  }

  @ApiOperation({
    summary: "Cancel a change Tali proposed: it will not be made.",
  })
  @ApiOkResponse({ description: "The action, `cancelled`.", type: ActionDto })
  @ApiBadRequestResponse({ description: "Badly formatted action id." })
  @ApiNotFoundResponse({
    description: "Action missing or someone else's (`tali.action_not_found`).",
  })
  @ApiConflictResponse({
    description: "The action is no longer pending (`tali.action_conflict`).",
  })
  @ApiGoneResponse({
    description: "The action had already expired (`tali.action_expired`).",
  })
  @Throttle({ default: { limit: 20, ttl: MINUTE_MS } })
  @HttpCode(HttpStatus.OK)
  @Post("actions/:id/cancel")
  cancelAction(
    @UserId() userId: string,
    @ParamId() id: string,
  ): Promise<ActionDto> {
    return this.actions.cancel(userId, id);
  }

  @ApiOperation({
    summary: "Undo a change Tali made: put the object back as it was.",
    description:
      "Only a `done` action, within 24 hours, and only while its object is as Tali left it: a later edit by the user is not overwritten. Undoing a created note or event deletes it.",
  })
  @ApiOkResponse({ description: "The action, `undone`.", type: ActionDto })
  @ApiBadRequestResponse({ description: "Badly formatted action id." })
  @ApiNotFoundResponse({
    description: "Action missing or someone else's (`tali.action_not_found`).",
  })
  @ApiConflictResponse({
    description:
      "The action is not done (`tali.action_conflict`), or its object changed or went since (`tali.action_stale`).",
  })
  @ApiGoneResponse({
    description: "The 24 hours to undo it are over (`tali.action_expired`).",
  })
  @ApiServiceUnavailableResponse({
    description:
      "The change could not be put back (`tali.unavailable`): the action stays done.",
  })
  @Throttle({ default: { limit: 20, ttl: MINUTE_MS } })
  @HttpCode(HttpStatus.OK)
  @Post("actions/:id/undo")
  undoAction(
    @UserId() userId: string,
    @ParamId() id: string,
  ): Promise<ActionDto> {
    return this.actions.undo(userId, id);
  }
}
