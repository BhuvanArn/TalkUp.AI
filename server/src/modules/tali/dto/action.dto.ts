import { ApiProperty, ApiSchema } from "@nestjs/swagger";

import { TaliActionStatus, TaliActionType } from "@entities/taliAction.entity";

const UUID_EXAMPLE = "019ac5a6-ada7-7a96-9a38-23819f37ab90";

@ApiSchema({
  name: "TaliActionTargetDto",
  description: "The object an action changed or created.",
})
export class ActionTargetDto {
  @ApiProperty({ enum: ["application", "note", "agenda_event"] })
  kind: "application" | "note" | "agenda_event";

  @ApiProperty({ example: UUID_EXAMPLE })
  id: string;
}

@ApiSchema({
  name: "TaliActionDto",
  description:
    "A change Tali made or proposed to the user's data: the receipt the web shows under the reply.",
})
export class ActionDto {
  @ApiProperty({ example: UUID_EXAMPLE })
  actionId: string;

  @ApiProperty({
    example: UUID_EXAMPLE,
    description: "The reply that made or proposed it.",
  })
  messageId: string;

  @ApiProperty({ enum: TaliActionType })
  type: TaliActionType;

  @ApiProperty({
    enum: TaliActionStatus,
    description:
      "`pending` waits for Confirm or Cancel; `done` can be undone until `expiresAt`. A pending action past `expiresAt` is `expired`.",
  })
  status: TaliActionStatus;

  @ApiProperty({
    type: ActionTargetDto,
    nullable: true,
    description:
      "The object changed or created; null for a creation not done. The web borders it in accent.",
  })
  target: ActionTargetDto | null;

  @ApiProperty({
    description:
      "What the receipt shows, read from the database: names (`name`, `from`, `to`, `title`), statuses, ISO dates (`start`, `end`, `fromStart`…), `allDay`.",
    example: { from: "Qonto", to: "Qonto · Backend Go" },
  })
  labelParams: Record<string, string | number | boolean>;

  @ApiProperty({ example: "2026-12-19T10:15:00.000Z" })
  createdAt: string;

  @ApiProperty({
    nullable: true,
    example: "2026-12-20T10:15:00.000Z",
    description:
      "Pending: when it expires. Done: until when it can be undone. Null otherwise.",
  })
  expiresAt: string | null;
}
