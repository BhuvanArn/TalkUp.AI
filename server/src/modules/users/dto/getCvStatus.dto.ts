import { ApiProperty, ApiSchema } from "@nestjs/swagger";

@ApiSchema({
  name: "CvStatusView",
  description:
    "Whether the user has a CV saved on their profile, and when it last changed",
})
export class GetCvStatusDto {
  @ApiProperty({ description: "True when a CV is saved on the profile" })
  hasCv: boolean;

  @ApiProperty({
    description: "Last change of the saved CV (ISO 8601), null without a CV",
    nullable: true,
    type: String,
    example: "2026-12-03T10:15:00.000Z",
  })
  updatedAt: string | null;
}
