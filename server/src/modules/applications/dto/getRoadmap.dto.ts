import { ApiProperty, ApiSchema } from "@nestjs/swagger";
import { RoadmapExtraction } from "@common/utils/groqExtraction";

@ApiSchema({ name: "RoadmapTopic" })
export class RoadmapTopicDto {
  @ApiProperty() title: string;
  @ApiProperty({ enum: ["HIGH", "MED", "LOW"] })
  priority: "HIGH" | "MED" | "LOW";
  @ApiProperty() rationale: string;
  @ApiProperty() gap: boolean;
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
  @ApiProperty({ type: [RoadmapTopicDto] }) topics: RoadmapTopicDto[];
  @ApiProperty({ type: [RoadmapTalkingPointDto] })
  talking_points: RoadmapTalkingPointDto[];

  static fromExtraction(roadmap: RoadmapExtraction): GetRoadmapDto {
    const dto = new GetRoadmapDto();
    dto.match_score = roadmap.match_score;
    dto.summary = roadmap.summary;
    dto.topics = roadmap.topics;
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
