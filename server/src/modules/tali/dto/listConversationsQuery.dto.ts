import { ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export const TALI_LIST_DEFAULT_LIMIT = 20;
export const TALI_LIST_MAX_LIMIT = 50;

@ApiSchema({
  name: "ListTaliConversationsQueryDto",
  description: "Paging parameters for the list of conversations with Tali.",
})
export class ListConversationsQueryDto {
  @ApiPropertyOptional({
    description:
      "Opaque cursor: the `nextCursor` of the previous page. Omit for the first page.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @ApiPropertyOptional({
    description: "Page size.",
    minimum: 1,
    maximum: TALI_LIST_MAX_LIMIT,
    default: TALI_LIST_DEFAULT_LIMIT,
  })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(TALI_LIST_MAX_LIMIT)
  limit?: number;
}
