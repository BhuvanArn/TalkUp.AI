import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateIf,
  ValidateNested,
} from "class-validator";

import { TaliTimeZoneDto } from "./timeZone.dto";

export const TALI_MESSAGE_MAX_CHARS = 4000;
export const TALI_CONTEXT_MAX_ITEMS = 6;
/** Files joined to one message (D2). */
export const TALI_MESSAGE_MAX_ATTACHMENTS = 3;

/** What Tali can read with a message. */
export enum TaliContextKind {
  APPLICATION = "application",
  OFFER = "offer",
  CV = "cv",
  NOTES = "notes",
  NOTE = "note",
  AGENDA = "agenda",
  SIMULATION = "simulation",
}

/** Kinds that cannot be resolved without an id. */
export const TALI_KINDS_REQUIRING_ID: readonly TaliContextKind[] = [
  TaliContextKind.APPLICATION,
  TaliContextKind.OFFER,
  TaliContextKind.NOTE,
  TaliContextKind.SIMULATION,
];

/**
 * One “Tali reads” element — **identifiers only**. The server reloads the data
 * under the caller's ownership; a client never sends content.
 */
@ApiSchema({
  name: "TaliContextItemDto",
  description: "An element Tali reads to answer: a kind and, for most, an id.",
})
export class TaliContextItemDto {
  @ApiProperty({ enum: TaliContextKind })
  @IsEnum(TaliContextKind)
  kind: TaliContextKind;

  @ApiPropertyOptional({
    description:
      "`application`, `offer`: application id (required). `note`: note id (required). `simulation`: interview id, or an application id for its latest simulation (required). `notes`: optional application id. Ignored for `cv` and `agenda`.",
    example: "019ac5a6-ada7-7a96-9a38-23819f37ab90",
  })
  @ValidateIf(
    (item: TaliContextItemDto) =>
      TALI_KINDS_REQUIRING_ID.includes(item.kind) || item.id !== undefined,
  )
  @IsUUID()
  id?: string;
}

@ApiSchema({
  name: "PostTaliMessageDto",
  description: "A message to Tali, with what it reads to answer.",
})
export class PostMessageDto extends TaliTimeZoneDto {
  @ApiProperty({
    description: "The message.",
    minLength: 1,
    maxLength: TALI_MESSAGE_MAX_CHARS,
    example: "What is missing from my CV for this offer?",
  })
  @IsString()
  @Length(1, TALI_MESSAGE_MAX_CHARS)
  @Matches(/\S/, { message: "message must not be blank" })
  message: string;

  @ApiPropertyOptional({
    description:
      "The “Tali reads” row when the message is sent. Sent again with every message: the server keeps no context between messages.",
    type: [TaliContextItemDto],
    maxItems: TALI_CONTEXT_MAX_ITEMS,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TALI_CONTEXT_MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => TaliContextItemDto)
  context?: TaliContextItemDto[];

  @ApiPropertyOptional({
    description:
      "Files joined to this message: ids from `POST /tali/attachments`, not sent with another message yet. Tali reads them in full to answer this message; with the next messages of the conversation, it only sees their start and reads them again when the question needs it.",
    type: [String],
    maxItems: TALI_MESSAGE_MAX_ATTACHMENTS,
    example: ["019ac5a6-ada7-7a96-9a38-23819f37ab90"],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TALI_MESSAGE_MAX_ATTACHMENTS)
  @ArrayUnique()
  @IsUUID("all", { each: true })
  attachmentIds?: string[];
}
