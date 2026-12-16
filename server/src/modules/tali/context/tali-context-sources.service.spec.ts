import { BadRequestException } from "@nestjs/common";

import {
  decodeSourcesCursor,
  encodeSourcesCursor,
  orderForSources,
  TaliContextSourcesService,
} from "./tali-context-sources.service";

const USER = "user-1";
const NOW = new Date("2026-12-14T12:00:00.000Z");
const day = (n: number) => new Date(NOW.getTime() + n * 24 * 60 * 60 * 1000);
const UPDATED = new Date("2026-12-10T08:00:00.000Z");

const app = (id: string, patch: Record<string, unknown> = {}) => ({
  application_id: id,
  company_name: "Qonto",
  job_title: "Product Manager",
  offer_details: { job_title: "PM", company_name: "Qonto SA" },
  interview_at: null,
  updated_at: UPDATED,
  ...patch,
});

describe("orderForSources", () => {
  it("puts the coming interviews first, soonest first, then the most recently updated, ties by id", () => {
    const apps = [
      { application_id: "past", interview_at: day(-2), updated_at: day(-1) },
      { application_id: "b-old", interview_at: null, updated_at: day(-5) },
      { application_id: "later", interview_at: day(5), updated_at: day(-9) },
      { application_id: "soon-b", interview_at: day(1), updated_at: day(-9) },
      { application_id: "soon-a", interview_at: day(1), updated_at: day(-9) },
      { application_id: "a-old", interview_at: null, updated_at: day(-5) },
      {
        application_id: "bad",
        interview_at: "not a date" as any,
        updated_at: null as any,
      },
    ];

    expect(
      orderForSources(apps, NOW.getTime()).map((a) => a.application_id),
    ).toEqual(["soon-a", "soon-b", "later", "past", "a-old", "b-old", "bad"]);
  });
});

describe("orderForSources, interview days", () => {
  it("keeps today's interview first all day, in the given time zone", () => {
    // 14 Dec, picked in Paris: its midnight, already behind NOW (12:00 UTC).
    const apps = [
      {
        application_id: "updated",
        interview_at: null,
        updated_at: day(0),
      },
      {
        application_id: "today",
        interview_at: new Date("2026-12-13T23:00:00.000Z"),
        updated_at: day(-9),
      },
    ];

    expect(
      orderForSources(apps, NOW.getTime()).map((a) => a.application_id),
    ).toEqual(["today", "updated"]);
    // The same instant read in Tokyo: still the 14th there, and NOW too.
    // (A day picked in Tokyo and read in Paris is not covered: see the
    // function's doc.)
    expect(
      orderForSources(apps, NOW.getTime(), "Asia/Tokyo").map(
        (a) => a.application_id,
      ),
    ).toEqual(["today", "updated"]);
    // The next day, it has passed.
    expect(
      orderForSources(apps, day(1).getTime()).map((a) => a.application_id),
    ).toEqual(["updated", "today"]);
  });
});

describe("sources cursor", () => {
  it("is opaque and reads back as the offset it holds", () => {
    const cursor = encodeSourcesCursor(9);

    expect(cursor).not.toContain("9");
    expect(decodeSourcesCursor(cursor)).toBe(9);
    expect(decodeSourcesCursor(undefined)).toBe(0);
  });

  it.each([
    ["junk", "%%%"],
    ["another format", Buffer.from("x:3").toString("base64url")],
    ["a negative offset", Buffer.from("o:-3").toString("base64url")],
    ["padding", `${encodeSourcesCursor(9)}==`],
    ["an empty string", ""],
  ])("refuses %s with a 400", (_label, cursor) => {
    expect(() => decodeSourcesCursor(cursor)).toThrow(BadRequestException);
  });
});

describe("TaliContextSourcesService", () => {
  let service: TaliContextSourcesService;
  let applications: { listSummariesForUser: jest.Mock };
  let users: { getProfileCv: jest.Mock };
  let notes: { countByApplication: jest.Mock };
  let interviews: { latestCompletedInterviewsByApplication: jest.Mock };

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    applications = {
      listSummariesForUser: jest.fn().mockResolvedValue([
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
      countByApplication: jest
        .fn()
        .mockResolvedValue(
          new Map([
            [
              "a-soon",
              { count: 2, updatedAt: new Date("2026-12-06T08:00:00.000Z") },
            ],
          ]),
        ),
    };
    interviews = {
      latestCompletedInterviewsByApplication: jest.fn().mockResolvedValue(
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

    expect(applications.listSummariesForUser).toHaveBeenCalledWith(USER);
    expect(notes.countByApplication).toHaveBeenCalledWith(USER);
    expect(
      interviews.latestCompletedInterviewsByApplication,
    ).toHaveBeenCalledWith(USER);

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
      nextCursor: null,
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
          updatedAt: UPDATED.toISOString(),
          ...soon,
        },
        {
          kind: "offer",
          id: "a-soon",
          labelKey: "tali.source.offer",
          labelParams: { job: "PM", company: "Qonto SA" },
          updatedAt: UPDATED.toISOString(),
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
          updatedAt: UPDATED.toISOString(),
          ...later,
        },
        {
          kind: "offer",
          id: "a-later",
          labelKey: "tali.source.offer",
          labelParams: { job: "Product Manager", company: "Qonto" },
          updatedAt: UPDATED.toISOString(),
          ...later,
        },
      ],
    });
  });

  it("names an application by its job in labels when its company is not known", async () => {
    applications.listSummariesForUser.mockResolvedValue([
      app("a1", { company_name: null, offer_details: { job_title: "PM" } }),
    ]);
    interviews.latestCompletedInterviewsByApplication.mockResolvedValue(
      new Map([
        [
          "a1",
          { interview_id: "i-1", created_at: UPDATED, updated_at: UPDATED },
        ],
      ]),
    );
    notes.countByApplication.mockResolvedValue(
      new Map([["a1", { count: 1, updatedAt: UPDATED }]]),
    );

    const { items } = await service.list(USER);

    expect(items.slice(1).map((s) => s.labelParams)).toEqual([
      { job: "Product Manager", company: "Product Manager" },
      { job: "Product Manager", company: "Product Manager" },
      { company: "Product Manager", count: 1 },
      { company: "Product Manager", date: UPDATED.toISOString() },
    ]);
    // The group keeps the truth: no company.
    expect(items[1].group?.company).toBeNull();
  });

  it("offers no CV when there is none or it is empty, and no offer without details", async () => {
    users.getProfileCv.mockResolvedValue({ resume: "" });
    applications.listSummariesForUser.mockResolvedValue([
      app("a1", { offer_details: null, company_name: null, job_title: null }),
    ]);
    notes.countByApplication.mockResolvedValue(new Map());
    interviews.latestCompletedInterviewsByApplication.mockResolvedValue(
      new Map(),
    );

    const result = await service.list(USER);

    expect(result.items).toEqual([
      {
        kind: "application",
        id: "a1",
        labelKey: "tali.source.application",
        labelParams: {},
        updatedAt: UPDATED.toISOString(),
        applicationId: "a1",
        group: { company: null, jobTitle: null, interviewAt: null },
      },
    ]);

    users.getProfileCv.mockResolvedValue(null);
    expect((await service.list(USER)).items.map((s) => s.kind)).toEqual([
      "application",
    ]);
  });

  describe("pages", () => {
    beforeEach(() => {
      notes.countByApplication.mockResolvedValue(new Map());
      interviews.latestCompletedInterviewsByApplication.mockResolvedValue(
        new Map(),
      );
      // Two rows each: the application and its offer.
      applications.listSummariesForUser.mockResolvedValue(
        Array.from({ length: 12 }, (_, i) =>
          app(`a${String(i).padStart(2, "0")}`),
        ),
      );
    });

    it("stops short of 20 rather than split an application, and gives the next cursor", async () => {
      const first = await service.list(USER);

      // The CV and 9 applications: a 10th would make 21 rows.
      expect(first.items).toHaveLength(19);
      expect(first.items[0].kind).toBe("cv");
      expect(first.items.at(-1)).toMatchObject({ kind: "offer", id: "a08" });
      expect(first.nextCursor).toBe(encodeSourcesCursor(9));

      users.getProfileCv.mockClear();
      const second = await service.list(USER, first.nextCursor as string);

      // The CV is on the first page only: it is not even read.
      expect(users.getProfileCv).not.toHaveBeenCalled();
      expect(second.items.map((s) => s.id)).toEqual([
        "a09",
        "a09",
        "a10",
        "a10",
        "a11",
        "a11",
      ]);
      expect(second.nextCursor).toBeNull();
    });

    it("ends on a full page when exactly 20 rows fit", async () => {
      users.getProfileCv.mockResolvedValue(null);
      applications.listSummariesForUser.mockResolvedValue(
        Array.from({ length: 10 }, (_, i) => app(`a${i}`)),
      );

      const page = await service.list(USER);

      expect(page.items).toHaveLength(20);
      expect(page.nextCursor).toBeNull();
    });

    it("answers an empty last page past the end", async () => {
      const page = await service.list(USER, encodeSourcesCursor(50));

      expect(page).toEqual({ items: [], nextCursor: null });
    });

    it("refuses a cursor it did not make, before reading anything", async () => {
      await expect(service.list(USER, "nope")).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(applications.listSummariesForUser).not.toHaveBeenCalled();
    });
  });
});
