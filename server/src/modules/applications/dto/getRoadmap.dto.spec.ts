import { GetRoadmapDto } from "./getRoadmap.dto";
import type { RoadmapExtraction } from "@common/utils/groqExtraction";

describe("GetRoadmapDto.fromExtraction", () => {
  it("defaults the marks of points cached before they existed", () => {
    const dto = GetRoadmapDto.fromExtraction({
      match_score: 60,
      summary: "s",
      topics: [],
      talking_points: [{ mission: "Pipeline", angle: "a" }],
    });
    expect(dto.talking_points).toEqual([
      { mission: "Pipeline", angle: "a", understood: false, hidden: false },
    ]);
  });

  it("keeps one point per mission for roadmaps cached with repeats", () => {
    const dto = GetRoadmapDto.fromExtraction({
      match_score: 60,
      summary: "s",
      topics: [],
      talking_points: [
        { mission: "Pipeline", angle: "first", hidden: true },
        { mission: "Pipeline", angle: "second" },
      ],
    });
    expect(dto.talking_points).toEqual([
      { mission: "Pipeline", angle: "first", understood: false, hidden: true },
    ]);
  });

  it("tolerates a roadmap without talking points", () => {
    const dto = GetRoadmapDto.fromExtraction({
      match_score: 0,
      summary: "",
      topics: [],
    } as unknown as RoadmapExtraction);
    expect(dto.talking_points).toEqual([]);
  });
});
