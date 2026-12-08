import { ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  ValidateBy,
  ValidateIf,
  ValidationOptions,
} from "class-validator";
import { ApplicationStatus } from "@common/enums/ApplicationStatus";

/** Longest custom name an application accepts (the entity column length). */
export const CUSTOM_NAME_MAX_LENGTH = 120;

/**
 * At most `max` characters, counted in code points as Postgres counts a
 * varchar. `@MaxLength` would not do: it counts an emoji with a variation
 * selector as one character, so a name that passes it could overflow the
 * column and fail as a 500 instead of a 400.
 */
const MaxCodePoints = (max: number, options?: ValidationOptions) =>
  ValidateBy(
    {
      name: "maxCodePoints",
      constraints: [max],
      validator: {
        validate: (value: unknown) =>
          typeof value !== "string" || [...value].length <= max,
        defaultMessage: () =>
          `$property must be at most ${max} characters long`,
      },
    },
    options,
  );

@ApiSchema({
  name: "UpdateApplicationRequest",
  description:
    "Partial update of an application: a new tracking status, interview date and/or custom name",
})
export class UpdateApplicationStatusDto {
  @IsOptional()
  @IsEnum(ApplicationStatus)
  @ApiPropertyOptional({
    enum: ApplicationStatus,
    example: ApplicationStatus.INTERVIEW,
  })
  status?: ApplicationStatus;

  // Accepts an ISO date to set/clear the interview; null explicitly clears it.
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsISO8601()
  @ApiPropertyOptional({
    description: "Interview date/time (ISO 8601), or null to clear it",
    example: "2026-07-15T14:00:00.000Z",
    nullable: true,
  })
  interviewAt?: string | null;

  // Validated once trimmed, so surrounding spaces do not count toward the
  // limit. An empty name or null clears it: the application shows its offer
  // title again.
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxCodePoints(CUSTOM_NAME_MAX_LENGTH)
  @ApiPropertyOptional({
    description:
      "Name the user gives the application (120 characters at most); an empty string or null clears it",
    example: "Qonto · Backend Go",
    maxLength: CUSTOM_NAME_MAX_LENGTH,
    nullable: true,
  })
  customName?: string | null;
}
