import {
  orderForSources,
  TaliContextSourcesService,
} from "./tali-context-sources.service";

const USER = "user-1";
const NOW = new Date("2026-12-14T12:00:00.000Z");
const day = (n: number) => new Date(NOW.getTime() + n * 24 * 60 * 60 * 1000);

const app = (id: string, patch: Record<string, unknown> = {}) => ({
  application_id: id,
  company_name: "Qonto",
  job_title: "Product Manager",
  offer_details: { job_title: "PM", company_name: "Qonto SA" },
  interview_at: null,
  updated_at: new Date("2026-12-10T08:00:00.000Z"),
  ...patch,
});

describe("orderForSources", () => {
  it("puts the coming interviews first, soonest first, then the rest as they came", () => {
    const apps = [
      { id: "past", interview_at: day(-2) },
      { id: "none", interview_at: null },
      { id: "later", interview_at: day(5) },
      { id: "soon", interview_at: day(1) },
      { id: "bad", interview_at: "not a date" as any },
    ];

    expect(orderForSources(apps, NOW.getTime()).map((a) => a.id)).toEqual([
      "soon",
      "later",
      "past",
      "none",
      "bad",
    ]);
  });
});

describe("TaliContextSourcesService", () => {
  let service: TaliContextSourcesService;
  let applications: { listForUser: jest.Mock };
  let users: { getProfileCv: jest.Mock };
  let notes: { findAll: jest.Mock };
  let interviews: { latestInterviewsByApplication: jest.Mock };

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    applications = {
      listForUser: jest.fn().mockResolvedValue([
        app("a-later"),
        app("a-soon", {
          company_name: null,
          job_title: null,
          interview_at: day(2),
        }),
      ]),
    };
    users = {
      getProfileCv: jest.fn().mockResolvedValue({
        resume: "Five years in product",
        updated_at: new Date("2026-12-01T08:00:00.000Z"),
      }),
    };
    notes = {
      findAll: jest.fn().mockResolvedValue([
        {
          application_id: "a-soon",
          updated_at: new Date("2026-12-05T08:00:00.000Z"),
        },
        {
          application_id: "a-soon",
          updated_at: new Date("2026-12-06T08:00:00.000Z"),
        },
        { application_id: null, updated_at: new Date() },
      ]),
    };
    interviews = {
      latestInterviewsByApplication: jest.fn().mockResolvedValue(
        new Map([
          [
            "a-soon",
            {
              interview_id: "i-1",
              created_at: new Date("2026-12-07T08:00:00.000Z"),
              updated_at: new Date("2026-12-07T09:00:00.000Z"),
            },
          ],
        ]),
      ),
    };
    service = new TaliContextSourcesService(
      applications as any,
      users as any,
      notes as any,
      interviews as any,
    );
  });

  afterEach(() => jest.useRealTimers());

  it("lists the CV, then each application with its documents, the next interview first", async () => {
    const result = await service.list(USER);

    expect(applications.listForUser).toHaveBeenCalledWith(USER);
    expect(notes.findAll).toHaveBeenCalledWith(USER, {});
    expect(interviews.latestInterviewsByApplication).toHaveBeenCalledWith(USER);

    const soon = {
      applicationId: "a-soon",
      group: {
        company: "Qonto SA",
        jobTitle: "PM",
        interviewAt: day(2).toISOString(),
      },
    };
    const later = {
      applicationId: "a-later",
      group: {
        company: "Qonto",
        jobTitle: "Product Manager",
        interviewAt: null,
      },
    };
    expect(result).toEqual({
      truncated: false,
      items: [
        {
          kind: "cv",
          labelKey: "tali.source.cv",
          updatedAt: "2026-12-01T08:00:00.000Z",
        },
        {
          kind: "application",
          id: "a-soon",
          labelKey: "tali.source.application",
          labelParams: { job: "PM", company: "Qonto SA" },
          updatedAt: "2026-12-10T08:00:00.000Z",
          ...soon,
        },
        {
          kind: "offer",
          id: "a-soon",
          labelKey: "tali.source.offer",
          labelParams: { job: "PM", company: "Qonto SA" },
          updatedAt: "2026-12-10T08:00:00.000Z",
          ...soon,
        },
        {
          kind: "notes",
          id: "a-soon",
          labelKey: "tali.source.notes",
          labelParams: { company: "Qonto SA", count: 2 },
          updatedAt: "2026-12-06T08:00:00.000Z",
          ...soon,
        },
        {
          kind: "simulation",
          id: "i-1",
          labelKey: "tali.source.simulation",
          labelParams: {
            company: "Qonto SA",
            date: "2026-12-07T08:00:00.000Z",
          },
          updatedAt: "2026-12-07T09:00:00.000Z",
          ...soon,
        },
        {
          kind: "application",
          id: "a-later",
          labelKey: "tali.source.application",
          labelParams: { job: "Product Manager", company: "Qonto" },
          updatedAt: "2026-12-10T08:00:00.000Z",
          ...later,
        },
        {
          kind: "offer",
          id: "a-later",
          labelKey: "tali.source.offer",
          labelParams: { job: "Product Manager", company: "Qonto" },
          updatedAt: "2026-12-10T08:00:00.000Z",
          ...later,
        },
      ],
    });
  });

  it("offers no CV when there is none or it is empty, and no offer without details", async () => {
    users.getProfileCv.mockResolvedValue({ resume: "" });
    applications.listForUser.mockResolvedValue([
      app("a1", { offer_details: null, company_name: null, job_title: null }),
    ]);
    notes.findAll.mockResolvedValue([]);
    interviews.latestInterviewsByApplication.mockResolvedValue(new Map());

    const result = await service.list(USER);

    expect(result.items).toEqual([
      {
        kind: "application",
        id: "a1",
        labelKey: "tali.source.application",
        labelParams: {},
        updatedAt: "2026-12-10T08:00:00.000Z",
        applicationId: "a1",
        group: { company: null, jobTitle: null, interviewAt: null },
      },
    ]);

    users.getProfileCv.mockResolvedValue(null);
    expect((await service.list(USER)).items.map((s) => s.kind)).toEqual([
      "application",
    ]);
  });

  it("stops at 20 rows and says the list was cut", async () => {
    applications.listForUser.mockResolvedValue(
      Array.from({ length: 12 }, (_, i) => app(`a${i}`)),
    );

    const result = await service.list(USER);

    expect(result.items).toHaveLength(20);
    expect(result.truncated).toBe(true);
    expect(result.items[0].kind).toBe("cv");
  });

  it("says nothing was cut when exactly 20 rows fit", async () => {
    users.getProfileCv.mockResolvedValue(null);
    notes.findAll.mockResolvedValue([]);
    interviews.latestInterviewsByApplication.mockResolvedValue(new Map());
    applications.listForUser.mockResolvedValue(
      Array.from({ length: 10 }, (_, i) => app(`a${i}`)),
    );

    const result = await service.list(USER);

    expect(result.items).toHaveLength(20);
    expect(result.truncated).toBe(false);
  });
});
