import { ApiProperty, ApiSchema } from "@nestjs/swagger";
import {
  byRoadmapPriority,
  RoadmapExtraction,
} from "@common/utils/groqExtraction";

@ApiSchema({ name: "RoadmapPractice" })
export class RoadmapPracticeDto {
  @ApiProperty({ format: "uuid", description: "The simulation it comes from" })
  interview_id: string;
  @ApiProperty({ format: "date-time" }) date: string;
  @ApiProperty({ enum: ["solid", "to_improve"] })
  verdict: "solid" | "to_improve";
  @ApiProperty({ description: "The candidate's words the verdict rests on" })
  quote: string;
  @ApiProperty({ description: "What worked, or what to change" })
  feedback: string;
  @ApiProperty({ description: "The candidate has marked the step since" })
  answered: boolean;
}

@ApiSchema({ name: "RoadmapTopic" })
export class RoadmapTopicDto {
  @ApiProperty() title: string;
  @ApiProperty({ enum: ["HIGH", "MED", "LOW"] })
  priority: "HIGH" | "MED" | "LOW";
  @ApiProperty() rationale: string;
  @ApiProperty() gap: boolean;
  @ApiProperty({
    type: [String],
    description:
      "How to work on the step; empty on roadmaps written before the field existed",
  })
  actions: string[];
  @ApiProperty({
    description:
      "A question the recruiter could ask; empty on roadmaps written before the field existed",
  })
  question: string;
  @ApiProperty({ description: "The candidate marked the step ready" })
  ready: boolean;
  @ApiProperty({
    type: RoadmapPracticeDto,
    nullable: true,
    description: "What the last simulation showed; null when none touched it",
  })
  practice: RoadmapPracticeDto | null;
}

@ApiSchema({ name: "RoadmapStrength" })
export class RoadmapStrengthDto {
  @ApiProperty() title: string;
  @ApiProperty({ description: "The fact in the CV that proves it" })
  evidence: string;
}

@ApiSchema({ name: "RoadmapTalkingPoint" })
export class RoadmapTalkingPointDto {
  @ApiProperty() mission: string;
  @ApiProperty() angle: string;
  @ApiProperty({ description: 'The candidate marked the point "Got it"' })
  understood: boolean;
  @ApiProperty({ description: "The candidate hid the point" })
  hidden: boolean;
}

@ApiSchema({ name: "Roadmap" })
export class GetRoadmapDto {
  @ApiProperty({ minimum: 0, maximum: 100 }) match_score: number;
  @ApiProperty() summary: string;
  @ApiProperty({
    type: [RoadmapStrengthDto],
    description: "What the CV already brings to this job, 3 at most",
  })
  strengths: RoadmapStrengthDto[];
  @ApiProperty({ type: [RoadmapTopicDto] }) topics: RoadmapTopicDto[];
  @ApiProperty({ type: [RoadmapTalkingPointDto] })
  talking_points: RoadmapTalkingPointDto[];

  static fromExtraction(roadmap: RoadmapExtraction): GetRoadmapDto {
    const dto = new GetRoadmapDto();
    dto.match_score = roadmap.match_score;
    dto.summary = roadmap.summary;
    dto.strengths = roadmap.strengths ?? [];
    // As generation does now, for older roadmaps: one step per title (it names
    // the step), none without one, the most pressing first.
    dto.topics = (roadmap.topics ?? [])
      .filter(
        (t, i, all) =>
          t.title !== "" && all.findIndex((o) => o.title === t.title) === i,
      )
      .sort(byRoadmapPriority)
      .map((t) => ({
        title: t.title,
        priority: t.priority,
        rationale: t.rationale,
        gap: t.gap,
        actions: t.actions ?? [],
        question: t.question ?? "",
        ready: t.ready ?? false,
        practice: t.practice
          ? { ...t.practice, answered: t.practice.answered ?? false }
          : null,
      }));
    // Default for roadmaps cached before this field existed (no migration).
    // One point per mission (it names the point): roadmaps cached before
    // generation dropped repeats may still hold two.
    dto.talking_points = (roadmap.talking_points ?? [])
      .filter(
        (p, i, all) => all.findIndex((o) => o.mission === p.mission) === i,
      )
      .map((p) => ({
        mission: p.mission,
        angle: p.angle,
        understood: p.understood ?? false,
        hidden: p.hidden ?? false,
      }));
    return dto;
  }
}
