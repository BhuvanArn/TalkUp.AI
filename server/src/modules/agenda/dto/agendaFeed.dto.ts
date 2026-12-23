import { ApiProperty } from "@nestjs/swagger";

import { TaliTimeZoneDto } from "@src/modules/tali/dto/timeZone.dto";

/** Body of the request that creates the link, or replaces it. */
export class CreateAgendaFeedDto extends TaliTimeZoneDto {}

export class AgendaFeedDto {
  @ApiProperty({
    description:
      "Secret part of the address: the feed is at `/calendar/<token>.ics`.",
    example: "q3Zk0m1cJ8b2nYw7rT5vXhL9sPdE4aUgKfQoRi6MtNw",
  })
  token: string;

  @ApiProperty({
    description:
      "Last time the feed was read, by a calendar or a person; null if never.",
    type: Date,
    nullable: true,
  })
  last_read_at: Date | null;
}

export class AgendaFeedStateDto {
  @ApiProperty({
    description: "The user's link, null when there is none.",
    type: AgendaFeedDto,
    nullable: true,
  })
  feed: AgendaFeedDto | null;
}
