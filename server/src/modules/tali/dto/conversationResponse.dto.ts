import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";

import {
  TaliMessageRole,
  TaliMessageStatus,
} from "@entities/taliMessage.entity";

import { ActionDto } from "./action.dto";
import { AttachmentDto } from "./attachment.dto";

const UUID_EXAMPLE = "019ac5a6-ada7-7a96-9a38-23819f37ab90";
const DATE_EXAMPLE = "2026-12-09T10:15:00.000Z";

@ApiSchema({
  name: "TaliConversationCreatedDto",
  description: "A newly created, empty conversation with Tali.",
})
export class ConversationCreatedDto {
  @ApiProperty({ example: UUID_EXAMPLE })
  conversationId: string;

  @ApiProperty({ example: DATE_EXAMPLE })
  createdAt: string;
}

@ApiSchema({
  name: "TaliConversationSummaryDto",
  description: "One line of the conversation history.",
})
export class ConversationSummaryDto {
  @ApiProperty({ example: UUID_EXAMPLE })
  conversationId: string;

  @ApiProperty({
    nullable: true,
    description:
      "Start of the first message; null while the conversation is empty.",
    example: "What is missing from my CV for this offer?",
  })
  title: string | null;

  @ApiProperty({ example: DATE_EXAMPLE })
  lastActivityAt: string;
}

@ApiSchema({
  name: "TaliConversationListDto",
  description: "A page of conversations, most recent activity first.",
})
export class ConversationListDto {
  @ApiProperty({ type: [ConversationSummaryDto] })
  items: ConversationSummaryDto[];

  @ApiProperty({
    nullable: true,
    description: "Cursor of the next page, or null on the last one.",
    example: null,
  })
  nextCursor: string | null;
}

@ApiSchema({
  name: "TaliContextRefDto",
  description: "A “Tali reads” element sent with a message: identifiers only.",
})
export class ContextRefDto {
  @ApiProperty({ example: "application" })
  kind: string;

  @ApiPropertyOptional({ example: UUID_EXAMPLE })
  id?: string;
}

@ApiSchema({
  name: "TaliMessageDto",
  description: "A message of a conversation with Tali.",
})
export class MessageDto {
  @ApiProperty({ example: UUID_EXAMPLE })
  messageId: string;

  @ApiProperty({ enum: TaliMessageRole })
  role: TaliMessageRole;

  @ApiProperty({
    description: "Message text; empty for a `tool` message.",
    example: "Your CV covers most of the required skills.",
  })
  content: string;

  @ApiProperty({ enum: TaliMessageStatus })
  status: TaliMessageStatus;

  @ApiProperty({ example: DATE_EXAMPLE })
  createdAt: string;

  @ApiPropertyOptional({
    type: [ContextRefDto],
    description: "`user` messages: what “Tali reads” held when it was sent.",
  })
  context?: ContextRefDto[];

  @ApiPropertyOptional({
    description: "`tool` messages: name of the tool Tali called.",
    example: "get_application",
  })
  tool?: string;

  @ApiPropertyOptional({
    description:
      "`tool` messages: i18n key of the label, translated by the web.",
    example: "tali.tool.readApplication",
  })
  labelKey?: string;

  @ApiPropertyOptional({
    description:
      "`tool` messages: parameters of the label, read from the database.",
    example: { company: "Qonto" },
  })
  labelParams?: Record<string, string | number>;

  @ApiPropertyOptional({
    description:
      "`tool` messages: whether the tool read something (false: missing, someone else's, or an invalid call).",
    example: true,
  })
  ok?: boolean;

  @ApiPropertyOptional({
    type: ContextRefDto,
    description:
      "`tool` messages that read something: the element read, as a `context` element (`kind`, and `id` when it has one). Absent for `list_applications`.",
  })
  target?: ContextRefDto;

  @ApiPropertyOptional({
    type: [AttachmentDto],
    description:
      "`user` messages: the files joined to it, in the order they were uploaded.",
  })
  attachments?: AttachmentDto[];

  @ApiPropertyOptional({
    type: [ActionDto],
    description:
      "`assistant` messages: the changes the reply made or proposed, as they stand now (their receipts), oldest first.",
  })
  actions?: ActionDto[];
}

@ApiSchema({
  name: "TaliConversationDto",
  description: "A conversation with its most recent messages, oldest first.",
})
export class ConversationDto extends ConversationSummaryDto {
  @ApiProperty({ type: [MessageDto] })
  messages: MessageDto[];
}
