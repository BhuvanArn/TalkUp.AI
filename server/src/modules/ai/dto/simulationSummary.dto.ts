import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";

import { AiInterviewStatus } from "@common/enums/AiInterviewStatus";

import {
  PERSONA_IDS,
  RecruiterPersonaId,
} from "../../simulation/recruiter-personas";

/** One answer of the candidate, as the verbal analyzer scored it. */
@ApiSchema({ name: "SimulationAnswer" })
export class SimulationAnswerDto {
  @ApiProperty({ description: "What the candidate said." })
  @IsString()
  transcription: string;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  overallScore: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  clarityScore: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  politenessScore: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  vocabularyScore: number;

  @ApiProperty({ type: [String], description: "Filler words found." })
  @IsArray()
  @IsString({ each: true })
  fillers: string[];

  @ApiProperty({ type: [String], description: "Verbal tics found." })
  @IsArray()
  @IsString({ each: true })
  tics: string[];

  @ApiProperty({ type: [String], description: "Advice on this answer." })
  @IsArray()
  @IsString({ each: true })
  advice: string[];

  @ApiProperty({
    type: [String],
    description:
      "Words that count for the candidate (politeness, professional vocabulary, job keywords); empty when the analyzer reports none.",
  })
  @IsArray()
  @IsString({ each: true })
  strengths: string[];
}

@ApiSchema({ name: "SimulationAnalysis" })
export class SimulationAnalysisDto {
  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  overallScore: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  clarityScore: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  politenessScore: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  vocabularyScore: number;

  @ApiProperty({
    type: [String],
    description: "Advice on the whole simulation.",
  })
  @IsArray()
  @IsString({ each: true })
  summaryAdvice: string[];

  @ApiProperty({ type: [SimulationAnswerDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SimulationAnswerDto)
  answers: SimulationAnswerDto[];
}

@ApiSchema({ name: "SimulationSummary" })
export class SimulationSummaryDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  interviewId: string;

  @ApiProperty()
  @IsDate()
  createdAt: Date;

  @ApiProperty({ enum: PERSONA_IDS })
  @IsIn(PERSONA_IDS)
  personaId: RecruiterPersonaId;

  @ApiProperty({ enum: AiInterviewStatus })
  @IsEnum(AiInterviewStatus)
  status: AiInterviewStatus;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      "Seconds between the creation and the end of the simulation; null while it has no end date.",
  })
  @ValidateIf((o: SimulationSummaryDto) => o.durationSeconds !== null)
  @IsInt()
  durationSeconds: number | null;

  @ApiProperty({
    nullable: true,
    type: SimulationAnalysisDto,
    description: "Verbal analysis; null when no answer was analyzed.",
  })
  @ValidateIf((o: SimulationSummaryDto) => o.analysis !== null)
  @ValidateNested()
  @Type(() => SimulationAnalysisDto)
  analysis: SimulationAnalysisDto | null;

  @ApiPropertyOptional({
    description:
      "Its answers are being matched to the steps of the preparation path: read the roadmap again once this is false. Only on an application's list, where a simulation cut short without an analysis shows up only while this is true.",
  })
  @IsOptional()
  @IsBoolean()
  pathReviewPending?: boolean;
}
