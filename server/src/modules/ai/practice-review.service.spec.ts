import { Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { In, IsNull, LessThan, Not } from "typeorm";

import {
  ACTIVE_SIMULATION_STATUSES,
  AiInterviewStatus,
} from "@common/enums/AiInterviewStatus";
import { AiTranscriptStated } from "@common/enums/AiTranscriptStated";
import * as groq from "@common/utils/groqExtraction";
import { ai_interview } from "@entities/aiInterview.entity";

import { ApplicationsService } from "../applications/applications.service";
import { SimulationTurnService } from "../simulation/simulation-turn.service";
import {
  FAILED_REVIEW_RETRY_MS,
  MAX_REVIEW_TRANSCRIPT_CHARS,
  PracticeReviewService,
} from "./practice-review.service";

const extract = jest.spyOn(groq, "extractWithGroq");

const interview = (over: Partial<ai_interview> = {}) =>
  ({
    interview_id: "i1",
    application_id: "a1",
    status: AiInterviewStatus.COMPLETED,
    created_at: new Date("2026-06-14T10:00:00Z"),
    ended_at: new Date("2026-06-14T10:12:00Z"),
    path_reviewed_at: null,
    ...over,
  }) as ai_interview;

const recruiter = (content: string) => ({
  role: AiTranscriptStated.AI,
  content,
});
const candidate = (content: string) => ({
  role: AiTranscriptStated.User,
  content,
});

/** Lets the background review run to its end. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe("PracticeReviewService", () => {
  let service: PracticeReviewService;
  const repo = { find: jest.fn(), update: jest.fn() };
  const applications = { findOwnedRaw: jest.fn(), savePractice: jest.fn() };
  const turns = { list: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    applications.findOwnedRaw.mockResolvedValue({
      roadmap: {
        topics: [
          { title: "SQL", question: "Une requête lente ?" },
          { title: "Kafka" },
          { title: "Incident" },
        ],
      },
    });
    turns.list.mockResolvedValue([
      recruiter("Parlez-moi d'une requête lente."),
      candidate("J'ai ajouté un index, on est passé de 4 secondes à 80 ms."),
      recruiter("Et Kafka ?"),
      candidate("Euh, je connais un peu."),
    ]);
    const module = await Test.createTestingModule({
      providers: [
        PracticeReviewService,
        { provide: getRepositoryToken(ai_interview), useValue: repo },
        { provide: ApplicationsService, useValue: applications },
        { provide: SimulationTurnService, useValue: turns },
      ],
    }).compile();
    service = module.get(PracticeReviewService);
  });

  const run = async (over: Partial<ai_interview> = {}) => {
    service.reviewInBackground(interview(over), "u1", "fr");
    await settle();
  };
  const saved = () => applications.savePractice.mock.calls[0]?.[2];

  it("writes one verdict per step touched, with what was said and the date", async () => {
    extract.mockResolvedValue({
      steps: [
        {
          step: 1,
          verdict: "solid",
          quote: "« on est passé de 4 secondes à 80 ms »",
          feedback: "Vous chiffrez le résultat.",
        },
        {
          step: "2",
          verdict: "to_improve",
          quote: "je connais un peu",
          feedback: "Donnez un exemple.",
        },
      ],
    });

    await run();

    const simulation = {
      interview_id: "i1",
      date: "2026-06-14T10:12:00.000Z",
    };
    expect(applications.savePractice).toHaveBeenCalledWith("u1", "a1", [
      {
        title: "SQL",
        practice: {
          ...simulation,
          verdict: "solid",
          quote: "on est passé de 4 secondes à 80 ms",
          feedback: "Vous chiffrez le résultat.",
        },
      },
      {
        title: "Kafka",
        practice: {
          ...simulation,
          verdict: "to_improve",
          quote: "je connais un peu",
          feedback: "Donnez un exemple.",
        },
      },
    ]);
    // Itself by its id, then the ones before it.
    const marked = { path_reviewed_at: expect.any(Date) };
    expect(repo.update).toHaveBeenNthCalledWith(
      1,
      { interview_id: In(["i1"]) },
      marked,
    );
    expect(repo.update).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        user_id: "u1",
        application_id: "a1",
        created_at: LessThan(interview().created_at),
      }),
      marked,
    );
  });

  it("asks for the interface's language and shows the steps and both voices", async () => {
    extract.mockResolvedValue({ steps: [] });
    await run();
    const prompt = extract.mock.calls[0][0];
    expect(prompt).toContain('"feedback" in French');
    expect(prompt).toContain('1. {"title":"SQL","question":"Une requête lente');
    expect(prompt).toContain('Recruiter: "Et Kafka ?"');
    expect(prompt).toContain('Candidate: "Euh, je connais un peu."');
  });

  it.each([
    ["words the candidate did not say", { quote: "je maîtrise Kafka" }],
    ["the recruiter's words", { quote: "Et Kafka ?" }],
    ["pieces of two answers", { quote: "j'ai ajouté … un peu" }],
    ["pieces in another order", { quote: "un peu … je connais" }],
    ["half a word", { quote: "connais un pe" }],
    ["no quote", { quote: "…" }],
    ["an unknown step", { step: 9 }],
    ["an unknown verdict", { verdict: "great" }],
    ["no feedback", { feedback: "  " }],
  ])("drops a verdict with %s", async (_name, wrong) => {
    extract.mockResolvedValue({
      steps: [
        {
          step: 2,
          verdict: "to_improve",
          quote: "je connais un peu",
          feedback: "Donnez un exemple.",
          ...wrong,
        },
        null,
      ],
    });
    await run();
    expect(applications.savePractice).not.toHaveBeenCalled();
    // Reviewed all the same: the same transcript would give the same answer.
    expect(repo.update).toHaveBeenCalled();
  });

  it("accepts a shortened quote, whatever its case and punctuation, and a step once", async () => {
    extract.mockResolvedValue({
      steps: [
        {
          step: 1,
          verdict: "solid",
          quote: "j’ai ajoute un Index … à 80 ms",
          feedback: "Bien.",
        },
        {
          step: 1,
          verdict: "to_improve",
          quote: "je connais un peu",
          feedback: "Non.",
        },
      ],
    });
    await run();
    expect(saved()).toHaveLength(1);
    expect(saved()[0].practice.verdict).toBe("solid");
  });

  it("leaves the simulations before one that touched no step", async () => {
    extract.mockResolvedValue({ steps: [] });
    await run();
    expect(repo.update).toHaveBeenCalledTimes(1);
    expect(repo.update.mock.calls[0][0]).toEqual({
      interview_id: In(["i1"]),
    });
  });

  it("never logs what was said, even when the review fails", async () => {
    const logs = (["log", "warn", "error"] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation(),
    );
    extract.mockRejectedValue(new TypeError("je connais un peu"));
    await run();
    const written = JSON.stringify(logs.flatMap((log) => log.mock.calls));
    expect(written).toContain("TypeError");
    expect(written).not.toContain("je connais");
    logs.forEach((log) => log.mockRestore());
  });

  it.each([[{ steps: "none" }], [{}], [null]])(
    "survives an answer of another shape (%j)",
    async (reply) => {
      extract.mockResolvedValue(reply as never);
      await run();
      expect(applications.savePractice).not.toHaveBeenCalled();
      expect(repo.update).toHaveBeenCalled();
    },
  );

  it("changes nothing when the candidate never answered, and leaves the earlier simulations", async () => {
    turns.list.mockResolvedValue([recruiter("Bonjour"), candidate("  ")]);
    await run();
    expect(extract).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalledTimes(1);
    expect(repo.update).toHaveBeenCalledWith(
      { interview_id: In(["i1"]) },
      { path_reviewed_at: expect.any(Date) },
    );
  });

  it("waits for a path that is not written yet", async () => {
    applications.findOwnedRaw.mockResolvedValue({ roadmap: null });
    await run();
    expect(extract).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("does nothing outside an application, or twice for one simulation", async () => {
    await run({ application_id: null });
    await run({ path_reviewed_at: new Date() });
    expect(applications.findOwnedRaw).not.toHaveBeenCalled();

    extract.mockResolvedValue({ steps: [] });
    service.reviewInBackground(interview(), "u1", "fr");
    service.reviewInBackground(interview(), "u1", "fr");
    expect(service.isRunning("i1")).toBe(true);
    await settle();
    expect(service.isRunning("i1")).toBe(false);
    expect(extract).toHaveBeenCalledTimes(1);
  });

  it("keeps the end of an interview too long for the prompt", async () => {
    extract.mockResolvedValue({ steps: [] });
    turns.list.mockResolvedValue([
      candidate("the very first words"),
      candidate("x".repeat(MAX_REVIEW_TRANSCRIPT_CHARS - 50)),
      candidate("the very last words"),
    ]);
    await run();
    const prompt = extract.mock.calls[0][0];
    expect(prompt).toContain("the very last words");
    expect(prompt).not.toContain("the very first words");
  });

  describe("catchUp", () => {
    it("reviews the last ended simulation left behind", async () => {
      extract.mockResolvedValue({ steps: [] });
      repo.find.mockResolvedValue([interview()]);
      await service.catchUp("u1", "a1", "en");
      expect(service.isRunning("i1")).toBe(true);
      await settle();
      expect(extract.mock.calls[0][0]).toContain('"feedback" in English');
    });

    it("looks only at the user's ended simulations of the application left unread", async () => {
      repo.find.mockResolvedValue([]);
      await service.catchUp("u1", "a1", "en");
      expect(repo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            user_id: "u1",
            application_id: "a1",
            status: Not(In(ACTIVE_SIMULATION_STATUSES)),
            path_reviewed_at: IsNull(),
          },
          order: { created_at: "DESC" },
        }),
      );
    });

    it("settles at once those without an answer, and reviews the first that has one", async () => {
      extract.mockResolvedValue({ steps: [] });
      repo.find.mockResolvedValue(
        ["i4", "i3", "i2", "i1"].map((id) => interview({ interview_id: id })),
      );
      turns.list.mockImplementation((id: string) =>
        Promise.resolve(id === "i2" ? [candidate("Oui.")] : []),
      );
      await service.catchUp("u1", "a1", "en");
      expect(repo.update).toHaveBeenCalledWith(
        { interview_id: In(["i4", "i3"]) },
        { path_reviewed_at: expect.any(Date) },
      );
      expect(
        ["i4", "i3", "i2", "i1"].filter((id) => service.isRunning(id)),
      ).toEqual(["i2"]);
      await settle();
    });

    it("starts no other review while one of them runs", async () => {
      extract.mockResolvedValue({ steps: [] });
      service.reviewInBackground(interview(), "u1", "en");
      repo.find.mockResolvedValue([
        interview({ interview_id: "i2" }),
        interview(),
      ]);
      await service.catchUp("u1", "a1", "en");
      expect(service.isRunning("i2")).toBe(false);
      await settle();
    });

    it("does nothing when none is left", async () => {
      repo.find.mockResolvedValue([]);
      await service.catchUp("u1", "a1", "en");
      expect(turns.list).not.toHaveBeenCalled();
    });

    it.each([
      ["no path", null],
      ["a path without steps", { topics: [] }],
    ])(
      "starts nothing with %s: the page would wait forever",
      async (_n, roadmap) => {
        applications.findOwnedRaw.mockResolvedValue({ roadmap });
        repo.find.mockResolvedValue([interview()]);
        await service.catchUp("u1", "a1", "en");
        expect(service.isRunning("i1")).toBe(false);
        await settle();
        expect(repo.update).not.toHaveBeenCalled();
      },
    );

    it("tries a failed review again, but not at once", async () => {
      extract.mockRejectedValue(new Error("429"));
      repo.find.mockResolvedValue([interview()]);
      const now = jest.spyOn(Date, "now").mockReturnValue(1_000_000);

      await service.catchUp("u1", "a1", "en");
      await settle();
      await service.catchUp("u1", "a1", "en");
      expect(extract).toHaveBeenCalledTimes(1);
      expect(repo.update).not.toHaveBeenCalled();

      now.mockReturnValue(1_000_000 + FAILED_REVIEW_RETRY_MS);
      await service.catchUp("u1", "a1", "en");
      await settle();
      expect(extract).toHaveBeenCalledTimes(2);
      now.mockRestore();
    });
  });
});
