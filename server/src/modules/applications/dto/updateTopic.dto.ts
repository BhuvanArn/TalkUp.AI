import { ApiProperty, ApiSchema } from "@nestjs/swagger";
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from "class-validator";

@ApiSchema({
  name: "UpdateRoadmapTopicRequest",
  description:
    "Marks one step of the roadmap ready, or not ready any more. The step is named by its title.",
})
export class UpdateTopicDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  @ApiProperty({
    description: "The title of the step, as the roadmap gives it",
    example: "Optimiser des requêtes PostgreSQL",
  })
  title: string;

  @IsBoolean()
  @ApiProperty({ description: "The candidate is ready on this step" })
  ready: boolean;
}
