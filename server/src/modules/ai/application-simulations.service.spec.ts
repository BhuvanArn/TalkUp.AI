import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { AiInterviewStatus } from "@common/enums/AiInterviewStatus";
import { ai_interview } from "@entities/aiInterview.entity";
import { ai_verbal_analysis } from "@entities/aiVerbalAnalysis.entity";

import { ApplicationsService } from "../applications/applications.service";
import { ApplicationSimulationsService } from "./application-simulations.service";

const interview = (over: Partial<ai_interview>): ai_interview =>
  ({
    interview_id: "i1",
    persona_id: "marc-bernard",
    status: AiInterviewStatus.COMPLETED,
    created_at: new Date("2026-12-13T10:00:00Z"),
    ended_at: new Date("2026-12-13T10:12:30Z"),
    ...over,
  }) as ai_interview;

const analysis = (over: Partial<ai_verbal_analysis>): ai_verbal_analysis =>
  ({
    interview_id: "i1",
    overall_score: 71,
    aggregate: {
      avg_clarity_score: 74.4,
      avg_politeness_score: 88,
      avg_vocabulary_score: 63,
      summary_advice: ["Ralentissez.", 3],
    },
    turns: [
      {
        transcription: "  Euh, du coup le taux a monté. ",
        analysis: {
          overall_score: 70,
          clarity_score: 74,
          politeness_score: 88,
          vocabulary_score: 63,
          detected_fillers: ["euh", "du coup"],
          detected_tics: ["du coup"],
          advice: ["Marquez une pause."],
        },
      },
    ],
    ...over,
  }) as ai_verbal_analysis;

describe("ApplicationSimulationsService", () => {
  let service: ApplicationSimulationsService;
  const interviews = { find: jest.fn() };
  const analyses = { find: jest.fn() };
  const applications = { findOwnedRaw: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ApplicationSimulationsService,
        { provide: getRepositoryToken(ai_interview), useValue: interviews },
        {
          provide: getRepositoryToken(ai_verbal_analysis),
          useValue: analyses,
        },
        { provide: ApplicationsService, useValue: applications },
      ],
    }).compile();
    service = module.get(ApplicationSimulationsService);
    analyses.find.mockResolvedValue([]);
  });

  it("answers 404 for another user's application and reads nothing", async () => {
    applications.findOwnedRaw.mockRejectedValue(new NotFoundException());

    await expect(service.list("a1", "intruder")).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(applications.findOwnedRaw).toHaveBeenCalledWith("intruder", "a1");
    expect(interviews.find).not.toHaveBeenCalled();
  });

  it("returns nothing without reading analyses when there is no simulation", async () => {
    interviews.find.mockResolvedValue([]);

    await expect(service.list("a1", "u1")).resolves.toEqual([]);
    expect(analyses.find).not.toHaveBeenCalled();
  });

  it("reads the owner's simulations newest first and maps their analysis", async () => {
    interviews.find.mockResolvedValue([interview({})]);
    analyses.find.mockResolvedValue([analysis({})]);

    const [result] = await service.list("a1", "u1");

    expect(interviews.find).toHaveBeenCalledWith({
      where: { user_id: "u1", application_id: "a1" },
      order: { created_at: "DESC" },
    });
    expect(analyses.find).toHaveBeenCalledWith(
      expect.objectContaining({ loadRelationIds: true }),
    );
    expect(result).toEqual({
      interviewId: "i1",
      createdAt: new Date("2026-12-13T10:00:00Z"),
      personaId: "marc-bernard",
      status: AiInterviewStatus.COMPLETED,
      durationSeconds: 750,
      analysis: {
        overallScore: 71,
        clarityScore: 74,
        politenessScore: 88,
        vocabularyScore: 63,
        summaryAdvice: ["Ralentissez."],
        answers: [
          {
            transcription: "Euh, du coup le taux a monté.",
            overallScore: 70,
            clarityScore: 74,
            politenessScore: 88,
            vocabularyScore: 63,
            fillers: ["euh", "du coup"],
            tics: ["du coup"],
            advice: ["Marquez une pause."],
          },
        ],
      },
    });
  });

  it("keeps a completed simulation without analysis, and drops requests that never took place", async () => {
    interviews.find.mockResolvedValue([
      interview({
        interview_id: "done",
        persona_id: null,
        ended_at: undefined,
      }),
      interview({
        interview_id: "queued",
        status: AiInterviewStatus.QUEUED,
      }),
      interview({
        interview_id: "left",
        status: AiInterviewStatus.CANCELLED,
      }),
      interview({
        interview_id: "cut",
        status: AiInterviewStatus.EXPIRED,
      }),
    ]);
    analyses.find.mockResolvedValue([analysis({ interview_id: "cut" })]);

    const result = await service.list("a1", "u1");

    expect(result.map((item) => item.interviewId)).toEqual(["done", "cut"]);
    expect(result[0]).toMatchObject({
      personaId: "sophie-martin",
      durationSeconds: null,
      analysis: null,
    });
  });

  it("survives a malformed analysis", async () => {
    interviews.find.mockResolvedValue([
      interview({}),
      interview({ interview_id: "i2" }),
    ]);
    analyses.find.mockResolvedValue([
      analysis({
        turns: null as unknown as Record<string, unknown>[],
      }),
      analysis({
        interview_id: "i2",
        overall_score: null,
        aggregate: null as unknown as Record<string, unknown>,
        turns: [
          { transcription: "" },
          { transcription: "Oui.", analysis: { clarity_score: 250 } },
        ],
      }),
    ]);

    const [empty, partial] = await service.list("a1", "u1");

    expect(empty.analysis).toBeNull();
    expect(partial.analysis).toEqual({
      overallScore: 0,
      clarityScore: 0,
      politenessScore: 0,
      vocabularyScore: 0,
      summaryAdvice: [],
      answers: [
        {
          transcription: "Oui.",
          overallScore: 0,
          clarityScore: 100,
          politenessScore: 0,
          vocabularyScore: 0,
          fillers: [],
          tics: [],
          advice: [],
        },
      ],
    });
  });
});
