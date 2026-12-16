import { ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

import {
  MAX_OFFER_TEXT_CHARS,
  MIN_OFFER_TEXT_CHARS,
} from "@common/utils/pastedText";

@ApiSchema({
  name: "CreateApplicationRequest",
  description:
    "A job offer (public URL, its pasted text, or a PDF in the `offer` file field) and optionally a new CV (PDF in the `cv` file field). Sent as JSON or multipart/form-data; files need multipart. Omit empty fields rather than sending empty strings.",
})
export class CreateApplicationDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  @ApiPropertyOptional({
    description:
      "URL of the job offer to scrape and analyze. Exactly one of `url`, `offerText` or an `offer` PDF.",
    example: "https://www.linkedin.com/jobs/view/1234567890",
  })
  url?: string;

  // Multipart sends line breaks as CRLF: count each as one character, as the
  // textarea and the JSON body do, before the length check.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.replace(/\r\n?/g, "\n") : value,
  )
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_OFFER_TEXT_CHARS)
  @ApiPropertyOptional({
    description: `Text of the job offer, pasted by the user (from a mail, or a page that cannot be read automatically). Exactly one of \`url\`, \`offerText\` or an \`offer\` PDF. At most ${MAX_OFFER_TEXT_CHARS} characters; cleaned (control and invisible characters removed, spaces and line breaks normalized) and then at least ${MIN_OFFER_TEXT_CHARS} characters. Only the LLM reads it; it is not stored.`,
    maxLength: MAX_OFFER_TEXT_CHARS,
    example:
      "Backend engineer (Go, PostgreSQL) at Qonto, Paris. Permanent contract. You will design and run the payment APIs used by 500,000 businesses, with a team of six engineers.",
  })
  offerText?: string;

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
