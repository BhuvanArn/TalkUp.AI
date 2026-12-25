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

  it("fills the fields a roadmap cached before them does not have", () => {
    const step = {
      title: "SQL",
      priority: "HIGH" as const,
      rationale: "r",
      gap: true,
    };
    const dto = GetRoadmapDto.fromExtraction({
      match_score: 60,
      summary: "s",
      topics: [step, { ...step, rationale: "again" }],
      talking_points: [],
    });
    expect(dto.strengths).toEqual([]);
    expect(dto.topics).toEqual([
      { ...step, actions: [], question: "", ready: false, practice: null },
    ]);
  });

  it("puts the steps of an older roadmap in order, without the blank ones", () => {
    const step = { rationale: "r", gap: false };
    const dto = GetRoadmapDto.fromExtraction({
      match_score: 60,
      summary: "s",
      topics: [
        { ...step, title: "Company", priority: "LOW" },
        { ...step, title: "", priority: "HIGH" },
        { ...step, title: "SQL", priority: "HIGH" },
      ],
      talking_points: [],
    });
    expect(dto.topics.map((t) => t.title)).toEqual(["SQL", "Company"]);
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
