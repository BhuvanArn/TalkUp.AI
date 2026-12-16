import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { IsOptional, IsString, MaxLength } from "class-validator";

/** What “Add” offers. A subset of the context kinds, each with a label. */
export enum TaliContextSourceKind {
  CV = "cv",
  APPLICATION = "application",
  OFFER = "offer",
  NOTES = "notes",
  SIMULATION = "simulation",
}

const UUID_EXAMPLE = "019ac5a6-ada7-7a96-9a38-23819f37ab90";

@ApiSchema({
  name: "TaliContextSourceGroupDto",
  description:
    "The application a row belongs to, the same on all its rows: what the web needs to show them under one heading.",
})
export class ContextSourceGroupDto {
  @ApiProperty({ nullable: true, example: "Qonto" })
  company: string | null;

  @ApiProperty({ nullable: true, example: "Product Manager" })
  jobTitle: string | null;

  @ApiProperty({
    nullable: true,
    description: "Interview date of the application (ISO), or null.",
    example: "2026-12-20T09:00:00.000Z",
  })
  interviewAt: string | null;
}

@ApiSchema({
  name: "TaliContextSourceDto",
  description:
    "A document Tali can read, offered by “Add”. No content: an element to send back in a message's `context` (`kind`, `id`), and a label.",
})
export class ContextSourceDto {
  @ApiProperty({ enum: TaliContextSourceKind, example: "offer" })
  kind: TaliContextSourceKind;

  @ApiPropertyOptional({
    description:
      "Id to send with the element. `application`, `offer` and `notes`: the application id. `simulation`: the **interview id** of the application's latest simulation. Absent for `cv`.",
    example: UUID_EXAMPLE,
  })
  id?: string;

  @ApiProperty({
    description: "i18n key of the label, translated by the web.",
    example: "tali.source.offer",
  })
  labelKey: string;

  @ApiPropertyOptional({
    description:
      "Parameters of the label, read from the database. `application` and `offer`: `job`, `company`; `notes`: `company`, `count` (a number, for plurals); `simulation`: `company`, `date` (ISO). A parameter that is not known is left out.",
    example: { job: "Product Manager", company: "Qonto" },
  })
  labelParams?: Record<string, string | number>;

  @ApiProperty({
    description: "Last change of the document (ISO).",
    example: "2026-12-09T10:15:00.000Z",
  })
  updatedAt: string;

  @ApiPropertyOptional({
    description:
      "The application the row belongs to. Absent for `cv`, present on every other row.",
    example: UUID_EXAMPLE,
  })
  applicationId?: string;

  @ApiPropertyOptional({
    type: ContextSourceGroupDto,
    description: "The application the row belongs to. Absent for `cv`.",
  })
  group?: ContextSourceGroupDto;
}

@ApiSchema({
  name: "TaliContextSourcesQueryDto",
  description: "Paging parameter of the documents offered by “Add”.",
})
export class ContextSourcesQueryDto {
  @ApiPropertyOptional({
    description:
      "Opaque cursor: the `nextCursor` of the previous page. Omit for the first page. A cursor the server did not make answers 400.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cursor?: string;
}

@ApiSchema({
  name: "TaliContextSourcesDto",
  description: "A page of what “Add” offers, in the order to show it.",
})
export class ContextSourcesDto {
  @ApiProperty({
    type: [ContextSourceDto],
    maxItems: 20,
    description:
      "20 rows at most. An application's rows are never split across pages, so a page may hold fewer. The `cv` row is only on the first page.",
  })
  items: ContextSourceDto[];

  @ApiProperty({
    nullable: true,
    description: "Cursor of the next page, or null on the last one.",
    example: null,
  })
  nextCursor: string | null;
}
