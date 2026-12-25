import { ApiProperty, ApiSchema } from "@nestjs/swagger";
import { IsEnum } from "class-validator";
import { ApplicationStatus } from "@common/enums/ApplicationStatus";
import { MatchScoreStatus } from "@common/enums/MatchScoreStatus";
import { application } from "@entities/application.entity";

@ApiSchema({ name: "OfferDetails" })
export class OfferDetailsDto {
  @ApiProperty({ nullable: true, type: String }) job_title: string | null;
  @ApiProperty({ nullable: true, type: String }) company_name: string | null;
  @ApiProperty({ nullable: true, type: String })
  company_description: string | null;
  @ApiProperty({ nullable: true, type: String }) sector: string | null;
  @ApiProperty({ nullable: true, type: String }) contract_type: string | null;
  @ApiProperty({ nullable: true, type: String }) location: string | null;
  @ApiProperty({ type: [String] }) required_skills: string[];
  @ApiProperty({ type: [String] }) preferred_skills: string[];
  @ApiProperty({ nullable: true, type: String })
  required_experience: string | null;
  @ApiProperty({ nullable: true, type: String })
  required_education: string | null;
  @ApiProperty({ type: [String] }) missions: string[];
  @ApiProperty({ type: [String] }) soft_skills: string[];
  @ApiProperty({ type: [String] }) languages_required: string[];
  @ApiProperty({ nullable: true, type: String }) salary_range: string | null;
  @ApiProperty({ type: [String] }) company_values: string[];
  @ApiProperty({ nullable: true, type: String })
  team_description: string | null;
}

@ApiSchema({ name: "CvExperience" })
export class CvExperienceDto {
  @ApiProperty({ nullable: true, type: String }) company: string | null;
  @ApiProperty({ nullable: true, type: String }) title: string | null;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ nullable: true, type: String }) duration: string | null;
}

@ApiSchema({ name: "CvEducation" })
export class CvEducationDto {
  @ApiProperty({ nullable: true, type: String }) degree: string | null;
  @ApiProperty({ nullable: true, type: String }) school_name: string | null;
  @ApiProperty({ nullable: true, type: String }) duration: string | null;
}

@ApiSchema({ name: "CvLanguage" })
export class CvLanguageDto {
  @ApiProperty({ nullable: true, type: String }) language: string | null;
  @ApiProperty({ nullable: true, type: String }) level: string | null;
}

@ApiSchema({ name: "CvDetails" })
export class CvDetailsDto {
  @ApiProperty({ nullable: true, type: String }) desired_job: string | null;
  @ApiProperty({ nullable: true, type: String }) resume: string | null;
  @ApiProperty({ type: [CvExperienceDto] }) experiences: CvExperienceDto[];
  @ApiProperty({ type: [CvEducationDto] }) education: CvEducationDto[];
  @ApiProperty({ type: [String] }) technical_skills: string[];
  @ApiProperty({ type: [CvLanguageDto] }) languages: CvLanguageDto[];
}

@ApiSchema({ name: "Application" })
export class GetApplicationDto {
  @ApiProperty() applicationId: string;
  @ApiProperty({ nullable: true, type: String }) companyName: string | null;
  @ApiProperty({ nullable: true, type: String }) jobTitle: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      "Name the user gave the application; null when none (show jobTitle and companyName).",
  })
  customName: string | null;
  @ApiProperty({ enum: ApplicationStatus }) status: ApplicationStatus;
  @ApiProperty({ nullable: true, type: String }) offerUrl: string | null;
  @ApiProperty({ nullable: true, type: OfferDetailsDto })
  offerDetails: OfferDetailsDto | null;
  @ApiProperty({ nullable: true, type: CvDetailsDto })
  cvDetails: CvDetailsDto | null;
  @ApiProperty() appliedAt: Date;
  @ApiProperty({ nullable: true, type: Date }) interviewAt: Date | null;
  @ApiProperty() updatedAt: Date;
  @ApiProperty({
    nullable: true,
    type: Number,
    minimum: 0,
    maximum: 100,
    description:
      "Match score of the roadmap (0-100), null until the roadmap is generated (see matchScoreStatus).",
  })
  matchScore: number | null;
  @IsEnum(MatchScoreStatus)
  @ApiProperty({
    enum: MatchScoreStatus,
    enumName: "MatchScoreStatus",
    example: MatchScoreStatus.PENDING,
    description:
      "ready: matchScore is set. pending: the roadmap is being generated (started at creation, or by this list read for older applications); poll the list until it changes. failed: no score on its way (generation failed, or nothing to compare); a list read retries a failed one once, 10 minutes after the failure, and opening the roadmap always retries it.",
  })
  matchScoreStatus: MatchScoreStatus;
  @ApiProperty({
    nullable: true,
    type: Date,
    description:
      "When the roadmap now being generated was started, null when none is.",
  })
  roadmapStartedAt: Date | null;

  static fromEntity(
    row: application,
    matchScoreStatus: MatchScoreStatus,
    roadmapStartedAt: Date | null,
  ): GetApplicationDto {
    const dto = new GetApplicationDto();
    dto.applicationId = row.application_id;
    dto.companyName = row.company_name ?? null;
    dto.jobTitle = row.job_title ?? null;
    dto.customName = row.custom_name ?? null;
    dto.status = row.status;
    dto.offerUrl = row.offer_url ?? null;
    dto.offerDetails = (row.offer_details as OfferDetailsDto) ?? null;
    dto.cvDetails = (row.cv_details as CvDetailsDto) ?? null;
    dto.appliedAt = row.applied_at;
    dto.interviewAt = row.interview_at ?? null;
    dto.updatedAt = row.updated_at;
    // Read from the cached roadmap, generated in the background after creation:
    // until it lands, the score is null and the status says why.
    dto.matchScore = row.roadmap?.match_score ?? null;
    dto.matchScoreStatus = matchScoreStatus;
    dto.roadmapStartedAt = roadmapStartedAt;
    return dto;
  }
}
