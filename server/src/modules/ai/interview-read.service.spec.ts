import {
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { ai_interview } from "@entities/aiInterview.entity";
import { ai_transcript } from "@entities/aiTranscript.entity";

import { SimulationVerbalAnalysisService } from "../simulation/simulation-verbal-analysis.service";
import { InterviewReadService } from "./interview-read.service";

describe("InterviewReadService", () => {
  let service: InterviewReadService;
  let interviewRepo: { findOne: jest.Mock; find: jest.Mock; save: jest.Mock };
  let transcriptRepo: { find: jest.Mock };
  let verbalAnalysis: { getForInterview: jest.Mock };

  const interview = { interview_id: "i1", user_id: "user-1" };

  beforeEach(async () => {
    interviewRepo = { findOne: jest.fn(), find: jest.fn(), save: jest.fn() };
    transcriptRepo = { find: jest.fn() };
    verbalAnalysis = { getForInterview: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InterviewReadService,
        { provide: getRepositoryToken(ai_interview), useValue: interviewRepo },
        {
          provide: getRepositoryToken(ai_transcript),
          useValue: transcriptRepo,
        },
        { provide: SimulationVerbalAnalysisService, useValue: verbalAnalysis },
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

    it("loads the transcripts in order when asked", async () => {
      interviewRepo.findOne.mockResolvedValue(interview);
      transcriptRepo.find.mockResolvedValue([{ content: "hi" }]);

      const result = await service.getInterviewById("i1", "user-1", true);

      expect(transcriptRepo.find).toHaveBeenCalledWith({
        where: { interview_id: "i1" },
        order: { inserted_at: "ASC" },
      });
      expect(result.transcripts).toEqual([{ content: "hi" }]);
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
});
