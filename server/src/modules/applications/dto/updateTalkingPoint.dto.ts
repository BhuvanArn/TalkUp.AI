import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

@ApiSchema({
  name: "UpdateTalkingPointRequest",
  description:
    'Marks one talking point of the roadmap "Got it" and/or hidden. The point is named by its mission.',
})
export class UpdateTalkingPointDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  @ApiProperty({
    description: "The mission of the talking point, as the roadmap gives it",
    example: "Faire évoluer le schéma PostgreSQL des paiements",
  })
  mission: string;

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({ description: 'The point is ready ("Got it")' })
  understood?: boolean;

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({ description: "The point is hidden" })
  hidden?: boolean;
}
