import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, Matches, MaxLength } from "class-validator";

import { TALI_TIME_ZONE_PATTERN } from "../tali-time";

/**
 * The user's time zone, sent with each message and each regenerate: Tali is
 * told today's date and time in it, and writes every date it reads in it.
 */
export class TaliTimeZoneDto {
  @ApiPropertyOptional({
    description:
      "IANA time zone of the user, as the browser reports it (`Intl.DateTimeFormat().resolvedOptions().timeZone`). A name the server's `Intl` does not know, or none, falls back to `Europe/Paris`.",
    maxLength: 64,
    example: "Europe/Paris",
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(TALI_TIME_ZONE_PATTERN, {
    message: "timeZone must be an IANA time zone name",
  })
  timeZone?: string;
}
