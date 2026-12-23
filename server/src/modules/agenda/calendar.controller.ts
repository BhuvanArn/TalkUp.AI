import { Controller, Get, Header, Param, Res, UseGuards } from "@nestjs/common";
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiTooManyRequestsResponse,
} from "@nestjs/swagger";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import type { Response } from "express";

import { AgendaFeedService } from "./agenda-feed.service";

/**
 * The public side of the private calendar link: Google, Apple and Outlook read
 * it without an account, the token is the access control.
 */
@ApiTags("Agenda")
@Controller("calendar")
export class CalendarController {
  constructor(private readonly service: AgendaFeedService) {}

  @ApiOperation({ summary: "The calendar behind a private link (iCalendar)" })
  @ApiProduces("text/calendar")
  @ApiOkResponse({ description: "An iCalendar file (RFC 5545)." })
  @ApiNotFoundResponse({ description: "No such link, or it was removed." })
  @ApiTooManyRequestsResponse({ description: "Too many requests." })
  @UseGuards(ThrottlerGuard)
  // Per address, never per token: the caller picks the token, and a new one on
  // each request would escape the limit. High, as one Google server reads for
  // many users.
  @Throttle({ default: { limit: 600, ttl: 60000 } })
  @Header("Cache-Control", "private, no-cache")
  @Header("X-Robots-Tag", "noindex")
  @Get(":token.ics")
  async read(
    @Param("token") token: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const calendar = await this.service.read(token);
    // Once there is one: the 404 of a removed link is not a calendar.
    response.setHeader("Content-Type", "text/calendar; charset=utf-8");
    return calendar;
  }
}
