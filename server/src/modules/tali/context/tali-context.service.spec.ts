import { ForbiddenException, Logger, NotFoundException } from "@nestjs/common";

import { TaliContextKind } from "../dto/postMessage.dto";
import {
  normalizeTaliContext,
  TaliContextService,
} from "./tali-context.service";

const USER = "user-1";
const APP = "019ac5a6-ada7-7a96-9a38-0000000000a1";
const NOTE = "019ac5a6-ada7-7a96-9a38-0000000000b1";
const INTERVIEW = "019ac5a6-ada7-7a96-9a38-0000000000c1";

const application = {
  application_id: APP,
  company_name: "Qonto",
  job_title: "Product Manager",
  offer_details: { missions: ["Ship the roadmap"] },
  cv_details: { resume: "Five years in product" },
  roadmap: null,
};

describe("normalizeTaliContext", () => {
  it("keeps known kinds, each element once, in order", () => {
    expect(
      normalizeTaliContext([
        { kind: "application", id: APP },
        { kind: "cv" },
        { kind: "application", id: APP },
        { kind: "cv" },
        { kind: "notes" },
        { kind: "notes", id: APP },
      ]),
    ).toEqual([
      { kind: "application", id: APP },
      { kind: "cv" },
      { kind: "notes" },
      { kind: "notes", id: APP },
    ]);
  });

  it("drops unknown kinds, empty entries and elements missing their id", () => {
    expect(
      normalizeTaliContext([
        { kind: "secrets", id: APP },
        null as any,
        { kind: "application" },
        { kind: "note" },
        { kind: "simulation" },
        { kind: "offer" },
      ]),
    ).toEqual([]);
  });

  it("ignores an id on kinds that take none", () => {
    expect(
      normalizeTaliContext([
        { kind: "cv", id: APP },
        { kind: "agenda", id: APP },
      ]),
    ).toEqual([{ kind: "cv" }, { kind: "agenda" }]);
  });

  it("stops at six elements and tolerates no list at all", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      kind: "note",
      id: `id-${i}`,
    }));
    expect(normalizeTaliContext(many)).toHaveLength(6);
    expect(normalizeTaliContext(undefined)).toEqual([]);
    expect(normalizeTaliContext(null)).toEqual([]);
  });
});

describe("TaliContextService", () => {
  let service: TaliContextService;
  let applications: Record<string, jest.Mock>;
  let users: Record<string, jest.Mock>;
  let notes: Record<string, jest.Mock>;
  let agenda: Record<string, jest.Mock>;
  let interviews: Record<string, jest.Mock>;

  beforeEach(() => {
    applications = {
      findOwnedForRead: jest.fn().mockResolvedValue(application),
      findOwnedRaw: jest.fn().mockResolvedValue(application),
      listSummariesForUser: jest.fn().mockResolvedValue([]),
      // Reads with side effects, and writes: Tali must never call them.
      ensureCvSnapshot: jest.fn(),
      getRoadmap: jest.fn(),
      regenerateRoadmap: jest.fn(),
      updateApplication: jest.fn(),
    };
    users = {
      getProfileCv: jest.fn().mockResolvedValue({ resume: "Profile CV text" }),
      uploadCV: jest.fn(),
    };
    notes = {
      findAll: jest
        .fn()
        .mockResolvedValue([
          { title: "Prep", content: "<p>Ask about SQL</p>" },
        ]),
      findOne: jest.fn().mockResolvedValue({
        title: "Qonto prep",
        content: "<p>Ask about the team</p>",
      }),
      create: jest.fn(),
      update: jest.fn(),
    };
    agenda = {
      listForRange: jest.fn().mockResolvedValue([
        {
          title: "Qonto interview",
          start_at: new Date("2026-12-20T09:00:00.000Z"),
        },
      ]),
      create: jest.fn(),
    };
    interviews = {
      latestInterviewIdForApplication: jest.fn().mockResolvedValue(null),
      getInterviewById: jest.fn(),
      findInterviewWithTranscripts: jest.fn().mockResolvedValue({
        interview_id: INTERVIEW,
        application_id: APP,
        status: "completed",
        score: 80,
        transcripts: [{ who_stated: "ai", content: "Tell me about a launch." }],
      }),
      findVerbalAnalysis: jest.fn().mockResolvedValue({ overall_score: 75 }),
    };
    service = new TaliContextService(
      applications as any,
      users as any,
      notes as any,
      agenda as any,
      interviews as any,
    );
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  const one = async (ref: { kind: string; id?: string }) => {
    const result = await service.resolve(USER, [ref]);
    return result.blocks[0];
  };

  it("application: job, offer and CV, labelled from the database", async () => {
    const block = await one({ kind: "application", id: APP });

    expect(applications.findOwnedForRead).toHaveBeenCalledWith(USER, APP);
    expect(block).toMatchObject({
      kind: TaliContextKind.APPLICATION,
      id: APP,
      label: "Product Manager — Qonto",
    });
    expect(block.text).toContain("Ship the roadmap");
    expect(block.text).toContain("Five years in product");
  });

  it("offer: the offer alone", async () => {
    const block = await one({ kind: "offer", id: APP });

    // No CV is read for the offer: the profile CV fallback is not needed.
    expect(applications.findOwnedRaw).toHaveBeenCalledWith(USER, APP);
    expect(applications.findOwnedForRead).not.toHaveBeenCalled();
    expect(block.kind).toBe(TaliContextKind.OFFER);
    expect(block.text).toContain("Ship the roadmap");
    expect(block.text).not.toContain("Five years in product");
  });

  it("cv: the profile CV", async () => {
    const block = await one({ kind: "cv" });

    expect(users.getProfileCv).toHaveBeenCalledWith(USER);
    expect(block).toMatchObject({ kind: TaliContextKind.CV, label: "" });
    expect(block).not.toHaveProperty("id");
    expect(block.text).toContain("Profile CV text");
  });

  it.each([
    ["no CV", null],
    ["an empty CV", { resume: "" }],
  ])("cv: skipped when the profile has %s", async (_label, cv) => {
    users.getProfileCv.mockResolvedValue(cv);

    const result = await service.resolve(USER, [{ kind: "cv" }]);

    expect(result).toEqual({ blocks: [], skipped: [{ kind: "cv" }] });
  });

  it("notes: every note when no application is given", async () => {
    const block = await one({ kind: "notes" });

    expect(notes.findAll).toHaveBeenCalledWith(USER, {});
    expect(applications.findOwnedRaw).not.toHaveBeenCalled();
    expect(block.text).toContain("Ask about SQL");
  });

  it("notes: those of an application the caller owns", async () => {
    const block = await one({ kind: "notes", id: APP });

    expect(applications.findOwnedRaw).toHaveBeenCalledWith(USER, APP);
    expect(applications.findOwnedForRead).not.toHaveBeenCalled();
    expect(notes.findAll).toHaveBeenCalledWith(USER, { applicationId: APP });
    expect(block.label).toBe("Product Manager — Qonto");
    expect(block.text).toContain("Notes for this application");
  });

  it("notes: skipped for an application that is someone else's", async () => {
    applications.findOwnedRaw.mockRejectedValue(new NotFoundException());

    const result = await service.resolve(USER, [{ kind: "notes", id: APP }]);

    expect(result.skipped).toEqual([{ kind: "notes", id: APP }]);
    expect(notes.findAll).not.toHaveBeenCalled();
  });

  it("note: one note in full, labelled by its title", async () => {
    const block = await one({ kind: "note", id: NOTE });

    expect(notes.findOne).toHaveBeenCalledWith(USER, NOTE);
    expect(block.label).toBe("Qonto prep");
    expect(block.text).toContain("Ask about the team");
  });

  it("note: a 403 from the notes service is a skip like a 404", async () => {
    notes.findOne.mockRejectedValue(new ForbiddenException());

    const result = await service.resolve(USER, [{ kind: "note", id: NOTE }]);

    expect(result).toEqual({
      blocks: [],
      skipped: [{ kind: "note", id: NOTE }],
    });
  });

  it("agenda: the next 30 days", async () => {
    const before = Date.now();
    const block = await one({ kind: "agenda" });

    const [userId, from, to] = agenda.listForRange.mock.calls[0];
    expect(userId).toBe(USER);
    expect(from.getTime()).toBeGreaterThanOrEqual(before);
    expect(to.getTime() - from.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
    expect(block.text).toContain("Qonto interview");
    // In Paris time when no time zone is given.
    expect(block.text).toContain(
      "Sun 20 Dec 2026, 10:00 (Europe/Paris, GMT+1)",
    );
  });

  it("agenda: still reads the events when the applications cannot be read", async () => {
    applications.listSummariesForUser.mockRejectedValue(new Error("db down"));

    const block = await one({ kind: "agenda" });

    expect(block.text).toContain("Qonto interview");
  });

  it("agenda: the interviews alone when there is no event", async () => {
    agenda.listForRange.mockResolvedValue([]);
    applications.listSummariesForUser.mockResolvedValue([
      {
        application_id: APP,
        company_name: "Qiplim",
        job_title: "Designer",
        status: "interview",
        interview_at: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        offer_details: null,
      },
    ]);

    const block = await one({ kind: "agenda" });

    expect(block.text).not.toContain("no upcoming events");
    expect(block.text).toContain("Qiplim");
  });

  it("agenda: adds the interview days set on applications", async () => {
    // Two days ahead: a day after could still be today on a 25-hour day.
    const soon = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    applications.listSummariesForUser.mockResolvedValue([
      {
        application_id: APP,
        company_name: "Qiplim",
        job_title: "Designer",
        status: "interview",
        interview_at: soon,
        offer_details: null,
      },
    ]);

    const block = await one({ kind: "agenda" });

    expect(applications.listSummariesForUser).toHaveBeenCalledWith(USER);
    expect(block.text).toContain("Qonto interview");
    expect(block.text).toContain(
      "Interviews set on the user's applications (a day, no time):",
    );
    expect(block.text).toMatch(
      /\(upcoming\): Designer — Qiplim \(application id: /,
    );
  });

  it("agenda: times in the user's time zone", async () => {
    const result = await service.resolve(
      USER,
      [{ kind: "agenda" }],
      "America/New_York",
    );

    expect(result.blocks[0].text).toContain(
      "Sun 20 Dec 2026, 04:00 (America/New_York, GMT-5): Qonto interview",
    );
  });

  it("read: an agenda of another length, for a tool", async () => {
    await service.read(USER, { kind: "agenda" }, { agendaDays: 7 });

    const [, from, to] = agenda.listForRange.mock.calls[0];
    expect(to.getTime() - from.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("read: throws a 404 for what it cannot read, where resolve skips", async () => {
    applications.findOwnedForRead.mockRejectedValue(
      new NotFoundException("Application not found."),
    );

    await expect(
      service.read(USER, { kind: "application", id: APP }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([
    ["application", APP, { company: "Qonto" }],
    ["offer", APP, { company: "Qonto" }],
    ["notes", APP, { company: "Qonto" }],
    ["notes", undefined, {}],
    ["note", NOTE, { title: "Qonto prep" }],
  ])("%s: labelled for the tools from the database", async (kind, id, meta) => {
    const block = await service.read(USER, id ? { kind, id } : { kind });

    expect(block.meta).toEqual(meta);
  });

  it("labels by the company of the offer when the application has none", async () => {
    applications.findOwnedRaw.mockResolvedValue({
      ...application,
      company_name: null,
      offer_details: { company_name: "Alan" },
    });

    const block = await service.read(USER, { kind: "offer", id: APP });

    expect(block.meta).toEqual({ company: "Alan" });
  });

  it("labels by the job when the company is not known at all", async () => {
    applications.findOwnedForRead.mockResolvedValue({
      ...application,
      company_name: null,
      job_title: null,
      offer_details: { job_title: "Data Analyst" },
    });

    const block = await service.read(USER, { kind: "application", id: APP });

    expect(block.meta).toEqual({ company: "Data Analyst" });
  });

  it("labels with nothing when neither the company nor the job is known", async () => {
    applications.findOwnedRaw.mockResolvedValue({
      ...application,
      company_name: null,
      job_title: null,
      offer_details: null,
    });

    const block = await service.read(USER, { kind: "notes", id: APP });

    expect(block.meta).toEqual({});
  });

  it("labels a note without a title with nothing", async () => {
    notes.findOne.mockResolvedValue({ title: "", content: "" });

    const block = await service.read(USER, { kind: "note", id: NOTE });

    expect(block.meta).toEqual({});
  });

  it("simulation: the latest interview of an application", async () => {
    interviews.latestInterviewIdForApplication.mockResolvedValue(INTERVIEW);

    const block = await one({ kind: "simulation", id: APP });

    expect(interviews.latestInterviewIdForApplication).toHaveBeenCalledWith(
      USER,
      APP,
    );
    expect(interviews.findInterviewWithTranscripts).toHaveBeenCalledWith(
      INTERVIEW,
      USER,
    );
    expect(interviews.findVerbalAnalysis).toHaveBeenCalledWith(INTERVIEW, USER);
    expect(block).toMatchObject({
      kind: TaliContextKind.SIMULATION,
      id: APP,
      label: "Product Manager — Qonto",
    });
    expect(block.text).toContain("Interviewer: Tell me about a launch.");
    expect(block.text).toContain("80/100");
    expect(block.text).toContain("75/100");
  });

  it("simulation: an interview id works too", async () => {
    await one({ kind: "simulation", id: INTERVIEW });

    expect(interviews.findInterviewWithTranscripts).toHaveBeenCalledWith(
      INTERVIEW,
      USER,
    );
  });

  it("simulation: goes on without the analysis or the application", async () => {
    interviews.findVerbalAnalysis.mockRejectedValue(new Error("db"));
    applications.findOwnedForRead.mockRejectedValue(new NotFoundException());

    const block = await one({ kind: "simulation", id: INTERVIEW });

    expect(block.label).toBe("");
    expect(block.text).toContain("Interview simulation.");
    expect(block.text).not.toContain("Verbal analysis");
  });

  it("simulation: an interview with no application reads none", async () => {
    interviews.findInterviewWithTranscripts.mockResolvedValue({
      interview_id: INTERVIEW,
      application_id: null,
      transcripts: [],
    });
    interviews.findVerbalAnalysis.mockResolvedValue(null);

    const block = await one({ kind: "simulation", id: INTERVIEW });

    expect(applications.findOwnedForRead).not.toHaveBeenCalled();
    expect(block.label).toBe("");
  });

  it("simulation: skipped when the interview is missing", async () => {
    interviews.findInterviewWithTranscripts.mockResolvedValue(null);

    const result = await service.resolve(USER, [
      { kind: "simulation", id: INTERVIEW },
    ]);

    expect(result.skipped).toEqual([{ kind: "simulation", id: INTERVIEW }]);
  });

  it("simulation: an application without a simulation is skipped without the read that logs", async () => {
    interviews.latestInterviewIdForApplication.mockResolvedValue(null);
    interviews.findInterviewWithTranscripts.mockResolvedValue(null);

    const result = await service.resolve(USER, [
      { kind: "simulation", id: APP },
    ]);

    expect(result.skipped).toEqual([{ kind: "simulation", id: APP }]);
    // The application id is tried as an interview id by the silent read;
    // `getInterviewById` warns, with both ids, every time it finds nothing.
    expect(interviews.findInterviewWithTranscripts).toHaveBeenCalledWith(
      APP,
      USER,
    );
    expect(interviews.getInterviewById).not.toHaveBeenCalled();
    // One line, from Tali, with the kind and no id.
    expect(Logger.prototype.warn).toHaveBeenCalledTimes(1);
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      "Tali context element skipped (kind simulation): NotFoundException",
    );
  });

  it("skips what it cannot read and keeps the rest, in order", async () => {
    applications.findOwnedForRead.mockRejectedValue(new NotFoundException());
    applications.findOwnedRaw.mockRejectedValue(new NotFoundException());

    const result = await service.resolve(USER, [
      { kind: "application", id: APP },
      { kind: "cv" },
      { kind: "offer", id: APP },
      { kind: "agenda" },
    ]);

    expect(result.blocks.map((block) => block.kind)).toEqual(["cv", "agenda"]);
    expect(result.skipped).toEqual([
      { kind: "application", id: APP },
      { kind: "offer", id: APP },
    ]);
    // The log names the kind and the error type, nothing else.
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      "Tali context element skipped (kind application): NotFoundException",
    );
  });

  it.each([
    [{ kind: "application" }],
    [{ kind: "offer" }],
    [{ kind: "note" }],
    [{ kind: "simulation" }],
    [{ kind: "something-else", id: APP }],
  ])("skips a malformed element %j", async (ref) => {
    const result = await service.resolve(USER, [ref]);

    expect(result).toEqual({ blocks: [], skipped: [ref] });
  });

  it("resolves nothing for an empty list", async () => {
    await expect(service.resolve(USER, [])).resolves.toEqual({
      blocks: [],
      skipped: [],
    });
  });

  it("reads without any side effect: no backfill, no generation, no write", async () => {
    interviews.latestInterviewIdForApplication.mockResolvedValue(INTERVIEW);

    await service.resolve(USER, [
      { kind: "application", id: APP },
      { kind: "offer", id: APP },
      { kind: "cv" },
      { kind: "notes" },
      { kind: "notes", id: APP },
      { kind: "note", id: NOTE },
      { kind: "agenda" },
      { kind: "simulation", id: APP },
    ]);

    for (const forbidden of [
      applications.ensureCvSnapshot,
      applications.getRoadmap,
      applications.regenerateRoadmap,
      applications.updateApplication,
      users.uploadCV,
      notes.create,
      notes.update,
      agenda.create,
    ]) {
      expect(forbidden).not.toHaveBeenCalled();
    }
  });
});
