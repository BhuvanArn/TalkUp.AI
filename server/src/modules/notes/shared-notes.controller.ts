import { Controller, Get, Header, Param, UseGuards } from "@nestjs/common";
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from "@nestjs/swagger";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";

import { SharedNoteDto } from "./dto/noteShare.dto";
import { NoteShareService } from "./note-share.service";

/**
 * The public side of a shared note: read without an account, the token is the
 * access control.
 */
@ApiTags("Notes")
@Controller("shared-notes")
export class SharedNotesController {
  constructor(private readonly service: NoteShareService) {}

  @ApiOperation({ summary: "The note behind a read-only link" })
  @ApiOkResponse({ type: SharedNoteDto })
  @ApiNotFoundResponse({ description: "No such link, or it was stopped." })
  @ApiTooManyRequestsResponse({ description: "Too many requests." })
  @UseGuards(ThrottlerGuard)
  // Per address, never per token: the caller picks the token.
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Header("Cache-Control", "private, no-store")
  @Header("X-Robots-Tag", "noindex")
  @Get(":token")
  read(@Param("token") token: string): Promise<SharedNoteDto> {
    return this.service.read(token);
  }
}
