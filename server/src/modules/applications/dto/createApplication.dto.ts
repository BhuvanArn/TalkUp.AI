import { ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

@ApiSchema({
  name: "CreateApplicationRequest",
  description:
    "A job offer (public URL, or a PDF in the `offer` file field) and optionally a new CV (PDF in the `cv` file field). Sent as JSON or multipart/form-data; files need multipart. Omit empty fields rather than sending empty strings.",
})
export class CreateApplicationDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  @ApiPropertyOptional({
    description:
      "URL of the job offer to scrape and analyze. Required unless an `offer` PDF is sent.",
    example: "https://www.linkedin.com/jobs/view/1234567890",
  })
  url?: string;

  @IsOptional()
  @IsISO8601()
  @ApiPropertyOptional({
    description: "Optional interview date/time (ISO 8601)",
    example: "2026-07-15T14:00:00.000Z",
  })
  interviewAt?: string;

  // Multipart fields arrive as strings, JSON bodies as booleans: accept both.
  @IsOptional()
  @IsIn([true, false, "true", "false"])
  @ApiPropertyOptional({
    description:
      "Also save the uploaded `cv` to the profile for later analyses. Ignored without a `cv` file.",
    type: Boolean,
    example: true,
  })
  saveCv?: boolean | "true" | "false";
}
