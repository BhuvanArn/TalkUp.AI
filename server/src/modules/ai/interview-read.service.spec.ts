import {
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { AiInterviewStatus } from "@common/enums/AiInterviewStatus";
import { ai_interview } from "@entities/aiInterview.entity";
import { ai_transcript } from "@entities/aiTranscript.entity";
import { ai_verbal_analysis } from "@entities/aiVerbalAnalysis.entity";

import { ApplicationsService } from "../applications/applications.service";
import { SimulationTurnService } from "../simulation/simulation-turn.service";
import { SimulationVerbalAnalysisService } from "../simulation/simulation-verbal-analysis.service";
import { InterviewReadService } from "./interview-read.service";

const simulation = (over: Partial<ai_interview>): ai_interview =>
  ({
    interview_id: "i1",
    persona_id: "marc-bernard",
    status: AiInterviewStatus.COMPLETED,
    created_at: new Date("2026-12-13T10:00:00Z"),
    ended_at: new Date("2026-12-13T10:12:30Z"),
    ...over,
  }) as ai_interview;

const analysisRecord = (
  over: Partial<ai_verbal_analysis>,
): ai_verbal_analysis =>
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

describe("InterviewReadService", () => {
  let service: InterviewReadService;
  let interviewRepo: { findOne: jest.Mock; find: jest.Mock; save: jest.Mock };
  let transcriptRepo: { find: jest.Mock };
  let verbalAnalysis: { getForInterview: jest.Mock };
  let analysisRepo: { find: jest.Mock };
  let applications: { findOwnedRaw: jest.Mock };
  let turns: { list: jest.Mock };

  const interview = { interview_id: "i1", user_id: "user-1" };

  beforeEach(async () => {
    interviewRepo = { findOne: jest.fn(), find: jest.fn(), save: jest.fn() };
    transcriptRepo = { find: jest.fn() };
    verbalAnalysis = { getForInterview: jest.fn() };
    analysisRepo = { find: jest.fn().mockResolvedValue([]) };
    applications = { findOwnedRaw: jest.fn() };
    turns = { list: jest.fn().mockResolvedValue([]) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InterviewReadService,
        { provide: SimulationTurnService, useValue: turns },
        { provide: getRepositoryToken(ai_interview), useValue: interviewRepo },
        {
          provide: getRepositoryToken(ai_transcript),
          useValue: transcriptRepo,
        },
        { provide: SimulationVerbalAnalysisService, useValue: verbalAnalysis },
        {
          provide: getRepositoryToken(ai_verbal_analysis),
          useValue: analysisRepo,
        },
        { provide: ApplicationsService, useValue: applications },
      ],
    }).compile();

    service = module.get(InterviewReadService);
  });

  describe("getInterviewById", () => {
    it("looks the interview up under its owner", async () => {
      interviewRepo.findOne.mockResolvedValue(interview);

      const result = await service.getInterviewById("i1", "user-1");

      expect(interviewRepo.findOne).toHaveBeenCalledWith({
        where: { user_id: "user-1", interview_id: "i1" },
      });
      expect(result).toEqual({ ...interview, transcripts: [] });
      expect(transcriptRepo.find).not.toHaveBeenCalled();
    });

    it("loads the candidate lines when no exchange was stored", async () => {
      interviewRepo.findOne.mockResolvedValue(interview);
      transcriptRepo.find.mockResolvedValue([{ content: "hi" }]);

      const result = await service.getInterviewById("i1", "user-1", true);

      expect(transcriptRepo.find).toHaveBeenCalledWith({
        where: { interview_id: "i1" },
        order: { inserted_at: "ASC" },
      });
      expect(result.transcripts).toEqual([{ content: "hi" }]);
    });

    it("returns both voices from the stored exchanges, in their order", async () => {
      const at = new Date("2026-12-13T10:00:00Z");
      interviewRepo.findOne.mockResolvedValue(interview);
      turns.list.mockResolvedValue([
        { turn_id: "t1", role: "ai", content: "Bonjour.", created_at: at },
        { turn_id: "t2", role: "user", content: "Camille.", created_at: at },
      ]);
      transcriptRepo.find.mockResolvedValue([{ content: "Camille." }]);

      const result = await service.getInterviewById("i1", "user-1", true);

      expect(turns.list).toHaveBeenCalledWith("i1");
      expect(result.transcripts).toEqual([
        {
          transcript_id: "t1",
          content: "Bonjour.",
          who_stated: "ai",
          inserted_at: at,
        },
        {
          transcript_id: "t2",
          content: "Camille.",
          who_stated: "user",
          inserted_at: at,
        },
      ]);
    });

    it.each([
      ["only the greeting was stored", [{ role: "ai", content: "Bonjour." }]],
      [
        "fewer answers were stored than the core kept",
        [
          { role: "ai", content: "Bonjour." },
          { role: "user", content: "Camille." },
        ],
      ],
    ])("falls back to the candidate lines when %s", async (_case, stored) => {
      interviewRepo.findOne.mockResolvedValue(interview);
      turns.list.mockResolvedValue(
        stored.map((turn, index) => ({ ...turn, turn_id: `t${index}` })),
      );
      const lines = [{ content: "Camille." }, { content: "Paris." }];
      transcriptRepo.find.mockResolvedValue(lines);

      const result = await service.getInterviewById("i1", "user-1", true);

      expect(result.transcripts).toEqual(lines);
    });

    it("answers 404 when the interview is missing or someone else's", async () => {
      interviewRepo.findOne.mockResolvedValue(null);

      await expect(service.getInterviewById("i1", "user-1")).rejects.toThrow(
        NotFoundException,
      );
    });

    it("wraps a repository failure", async () => {
      interviewRepo.findOne.mockRejectedValue(new Error("db down"));

      await expect(service.getInterviewById("i1", "user-1")).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe("findInterviewWithTranscripts", () => {
    it("returns the interview with its transcripts in order", async () => {
      interviewRepo.findOne.mockResolvedValue(interview);
      transcriptRepo.find.mockResolvedValue([{ content: "hi" }]);

      const result = await service.findInterviewWithTranscripts("i1", "user-1");

      expect(interviewRepo.findOne).toHaveBeenCalledWith({
        where: { user_id: "user-1", interview_id: "i1" },
      });
      expect(transcriptRepo.find).toHaveBeenCalledWith({
        where: { interview_id: "i1" },
        order: { inserted_at: "ASC" },
      });
      expect(result).toEqual({
        ...interview,
        transcripts: [{ content: "hi" }],
      });
    });

    it("returns null, without a log, when the interview is missing or someone else's", async () => {
      const warn = jest
        .spyOn(Logger.prototype, "warn")
        .mockImplementation(() => undefined);
      interviewRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findInterviewWithTranscripts("i1", "user-1"),
      ).resolves.toBeNull();

      expect(transcriptRepo.find).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });
  });

  describe("latestCompletedInterviewsByApplication", () => {
    it("keeps the latest interview of each application, ids and dates only", async () => {
      const at = (day: number) => new Date(`2026-12-0${day}T08:00:00.000Z`);
      // Newest first, as asked.
      interviewRepo.find.mockResolvedValue([
        {
          interview_id: "i3",
          application_id: "a1",
          created_at: at(3),
          updated_at: at(4),
        },
        {
          interview_id: "i2",
          application_id: "a2",
          created_at: at(2),
          updated_at: at(2),
        },
        {
          interview_id: "i1",
          application_id: "a1",
          created_at: at(1),
          updated_at: at(1),
        },
      ]);

      const latest =
        await service.latestCompletedInterviewsByApplication("user-1");

      expect(interviewRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            user_id: "user-1",
            status: "completed",
          }),
          select: {
            interview_id: true,
            application_id: true,
            created_at: true,
            updated_at: true,
          },
          order: { created_at: "DESC" },
        }),
      );
      expect([...latest.entries()]).toEqual([
        ["a1", { interview_id: "i3", created_at: at(3), updated_at: at(4) }],
        ["a2", { interview_id: "i2", created_at: at(2), updated_at: at(2) }],
      ]);
      expect(interviewRepo.save).not.toHaveBeenCalled();
    });
  });

  describe("latestInterviewIdForApplication", () => {
    it("returns the caller's most recent interview for the application", async () => {
      interviewRepo.findOne.mockResolvedValue(interview);

      await expect(
        service.latestInterviewIdForApplication("user-1", "app-1"),
      ).resolves.toBe("i1");
      expect(interviewRepo.findOne).toHaveBeenCalledWith({
        where: { user_id: "user-1", application_id: "app-1" },
        order: { created_at: "DESC" },
      });
    });

    it("returns null when there is none", async () => {
      interviewRepo.findOne.mockResolvedValue(null);

      await expect(
        service.latestInterviewIdForApplication("user-1", "app-1"),
      ).resolves.toBeNull();
    });
  });

  it("findVerbalAnalysis reads the analysis under the owner", async () => {
    const analysis = { overall_score: 70 };
    verbalAnalysis.getForInterview.mockResolvedValue(analysis);

    await expect(service.findVerbalAnalysis("i1", "user-1")).resolves.toBe(
      analysis,
    );
    expect(verbalAnalysis.getForInterview).toHaveBeenCalledWith("i1", "user-1");
  });

  it("never writes", async () => {
    interviewRepo.findOne.mockResolvedValue(interview);
    transcriptRepo.find.mockResolvedValue([]);

    await service.getInterviewById("i1", "user-1", true);
    await service.latestInterviewIdForApplication("user-1", "app-1");

    expect(interviewRepo.save).not.toHaveBeenCalled();
  });

  describe("listSimulations", () => {
    it("answers 404 for another user's application and reads nothing", async () => {
      applications.findOwnedRaw.mockRejectedValue(new NotFoundException());

      await expect(
        service.listSimulations("intruder", { applicationId: "a1" }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(applications.findOwnedRaw).toHaveBeenCalledWith("intruder", "a1");
      expect(interviewRepo.find).not.toHaveBeenCalled();
    });

    it("returns nothing without reading analyses when there is no simulation", async () => {
      interviewRepo.find.mockResolvedValue([]);

      await expect(
        service.listSimulations("u1", { applicationId: "a1" }),
      ).resolves.toEqual([]);
      expect(analysisRepo.find).not.toHaveBeenCalled();
    });

    it("reads the owner's simulations newest first and maps their analysis", async () => {
      interviewRepo.find.mockResolvedValue([simulation({})]);
      analysisRepo.find.mockResolvedValue([analysisRecord({})]);

      const [result] = await service.listSimulations("u1", {
        applicationId: "a1",
      });

      expect(interviewRepo.find).toHaveBeenCalledWith({
        where: { user_id: "u1", application_id: "a1" },
        order: { created_at: "DESC" },
      });
      expect(analysisRepo.find).toHaveBeenCalledWith(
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
              strengths: [],
            },
          ],
        },
      });
    });

    it("merges the positive words of each answer, once each", async () => {
      interviewRepo.find.mockResolvedValue([simulation({})]);
      analysisRepo.find.mockResolvedValue([
        analysisRecord({
          turns: [
            {
              transcription: "Bonjour.",
              analysis: {
                detected_politeness: ["bonjour", 4, "Merci", "s’il vous plaît"],
                detected_professional_words: [
                  "merci",
                  "s'il vous plait",
                  " activation ",
                  "",
                ],
                detected_job_keywords: ["React"],
              },
            },
            {
              transcription: "Oui.",
              analysis: {
                detected_politeness: "bonjour",
                detected_job_keywords: { a: 1 },
              },
            },
          ],
        }),
      ]);

      const [result] = await service.listSimulations("u1");

      expect(
        result.analysis?.answers.map((answer) => answer.strengths),
      ).toEqual([
        ["bonjour", "Merci", "s’il vous plaît", "activation", "React"],
        [],
      ]);
    });

    it("keeps a completed simulation without analysis, and drops requests that never took place", async () => {
      interviewRepo.find.mockResolvedValue([
        simulation({
          interview_id: "done",
          persona_id: null,
          ended_at: undefined,
        }),
        simulation({
          interview_id: "queued",
          status: AiInterviewStatus.QUEUED,
        }),
        simulation({
          interview_id: "left",
          status: AiInterviewStatus.CANCELLED,
        }),
        simulation({
          interview_id: "cut",
          status: AiInterviewStatus.EXPIRED,
        }),
      ]);
      analysisRepo.find.mockResolvedValue([
        analysisRecord({ interview_id: "cut" }),
      ]);

      const result = await service.listSimulations("u1", {
        applicationId: "a1",
      });

      expect(result.map((item) => item.interviewId)).toEqual(["done", "cut"]);
      expect(result[0]).toMatchObject({
        personaId: "sophie-martin",
        durationSeconds: null,
        analysis: null,
      });
    });

    it("survives a malformed analysis", async () => {
      interviewRepo.find.mockResolvedValue([
        simulation({}),
        simulation({ interview_id: "i2" }),
      ]);
      analysisRepo.find.mockResolvedValue([
        analysisRecord({
          turns: null as unknown as Record<string, unknown>[],
        }),
        analysisRecord({
          interview_id: "i2",
          overall_score: null,
          aggregate: null as unknown as Record<string, unknown>,
          turns: [
            { transcription: "" },
            { transcription: "Oui.", analysis: { clarity_score: 250 } },
          ],
        }),
      ]);

      const [empty, partial] = await service.listSimulations("u1", {
        applicationId: "a1",
      });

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
            strengths: [],
          },
        ],
      });
    });

    it("lists all the owner's simulations when no application is given", async () => {
      interviewRepo.find.mockResolvedValue([]);

      await service.listSimulations("u1");

      expect(applications.findOwnedRaw).not.toHaveBeenCalled();
      expect(interviewRepo.find).toHaveBeenCalledWith({
        where: { user_id: "u1" },
        order: { created_at: "DESC" },
      });
    });
  });
});
