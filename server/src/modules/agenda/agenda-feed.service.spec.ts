import {
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { MoreThanOrEqual, Not, QueryFailedError } from "typeorm";

import { ApplicationStatus } from "@common/enums/ApplicationStatus";

import { agenda_event } from "@entities/agenda.entity";
import { agenda_feed } from "@entities/agendaFeed.entity";
import { application } from "@entities/application.entity";

import { AgendaFeedService } from "./agenda-feed.service";

const NOW = new Date("2027-01-04T12:00:00.000Z");
const TOKEN = "a".repeat(43);

const feedRow = (over = {}) => ({
  user_id: "user-1",
  token: TOKEN,
  time_zone: "Europe/Paris",
  language: "fr",
  last_read_at: null,
  ...over,
});

const event = (over = {}) => ({
  event_id: "e1",
  title: "Appel RH",
  description: "Demander 48 k",
  location: "Visio",
  start_at: new Date("2027-01-05T09:00:00.000Z"),
  end_at: new Date("2027-01-05T09:30:00.000Z"),
  all_day: false,
  timezone: null,
  updated_at: NOW,
  ...over,
});

const interview = (over = {}) => ({
  application_id: "a1",
  company_name: "Qonto",
  job_title: "Développeuse backend",
  custom_name: null,
  // Noon of the 7th in Paris, as the web saves a day.
  interview_at: new Date("2027-01-07T11:00:00.000Z"),
  updated_at: NOW,
  ...over,
});

describe("AgendaFeedService", () => {
  const feeds = {
    findOne: jest.fn(),
    upsert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const events = { find: jest.fn() };
  const applications = { find: jest.fn() };
  let service: AgendaFeedService;
  const frontendUrl = process.env.FRONTEND_URL;

  beforeEach(async () => {
    jest.resetAllMocks();
    process.env.FRONTEND_URL = "https://app.example/";
    events.find.mockResolvedValue([]);
    applications.find.mockResolvedValue([]);
    feeds.findOne.mockResolvedValue(feedRow());
    const module = await Test.createTestingModule({
      providers: [
        AgendaFeedService,
        { provide: getRepositoryToken(agenda_feed), useValue: feeds },
        { provide: getRepositoryToken(agenda_event), useValue: events },
        { provide: getRepositoryToken(application), useValue: applications },
      ],
    }).compile();
    service = module.get(AgendaFeedService);
  });

  afterAll(() => {
    process.env.FRONTEND_URL = frontendUrl;
  });

  describe("the owner's side", () => {
    it("gives the link and its last read, nothing else", async () => {
      feeds.findOne.mockResolvedValue(feedRow({ last_read_at: NOW }));

      expect(await service.get("user-1")).toEqual({
        token: TOKEN,
        last_read_at: NOW,
      });
      expect(feeds.findOne).toHaveBeenCalledWith({
        where: { user_id: "user-1" },
      });
    });

    it("says there is no link", async () => {
      feeds.findOne.mockResolvedValue(null);

      expect(await service.get("user-1")).toBeNull();
    });

    it("gives the existing link back instead of cutting it off", async () => {
      expect(await service.create("user-1", "fr")).toEqual({
        token: TOKEN,
        last_read_at: null,
      });
      expect(feeds.upsert).not.toHaveBeenCalled();
    });

    it("creates the link when there is none", async () => {
      feeds.findOne.mockResolvedValue(null);

      const { token } = await service.create("user-1", "fr");

      expect(feeds.upsert.mock.calls[0][0]).toMatchObject({ token });
    });

    it("replaces the link with an unguessable one, never read", async () => {
      const body = { timeZone: "Europe/Paris", replace: true };
      const first = await service.create("user-1", "fr", body);
      const second = await service.create("user-1", "fr", body);

      expect(first.token).toMatch(/^[\w-]{43}$/);
      expect(second.token).not.toBe(first.token);
      expect(feeds.upsert).toHaveBeenLastCalledWith(
        {
          user_id: "user-1",
          token: second.token,
          time_zone: "Europe/Paris",
          language: "fr",
          last_read_at: null,
        },
        ["user_id"],
      );
    });

    it("falls back to Paris for a time zone it does not know", async () => {
      await service.create("user-1", "en", {
        timeZone: "Mars/Olympus",
        replace: true,
      });

      expect(feeds.upsert.mock.calls[0][0]).toMatchObject({
        time_zone: "Europe/Paris",
      });
    });

    it("removes the link of this user only", async () => {
      await service.remove("user-1");

      expect(feeds.delete).toHaveBeenCalledWith({ user_id: "user-1" });
    });
  });

  it("keeps the token out of the log and the answer when a query fails", async () => {
    const log = jest.spyOn(Logger.prototype, "error").mockReturnValue();
    const down = new QueryFailedError(
      "SELECT",
      [TOKEN],
      new Error("connection lost"),
    );
    feeds.findOne.mockRejectedValue(down);
    feeds.upsert.mockRejectedValue(down);

    for (const query of [
      () => service.read(TOKEN, NOW),
      () => service.get("user-1"),
      () => service.create("user-1", "fr", { replace: true }),
    ]) {
      await expect(query()).rejects.toThrow(InternalServerErrorException);
    }

    expect(log).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("connection lost"),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN);
    log.mockRestore();
  });

  describe("the feed", () => {
    it("refuses an unknown link", async () => {
      feeds.findOne.mockResolvedValue(null);

      await expect(service.read(TOKEN, NOW)).rejects.toThrow(NotFoundException);
      expect(events.find).not.toHaveBeenCalled();
    });

    it("does not ask the database for something that is not a token", async () => {
      await expect(service.read("x", NOW)).rejects.toThrow(NotFoundException);
      expect(feeds.findOne).not.toHaveBeenCalled();
    });

    it("reads the events and interviews of the owner of the link only", async () => {
      await service.read(TOKEN, NOW);

      for (const repo of [events, applications]) {
        expect(repo.find.mock.calls[0][0].where).toMatchObject({
          user_id: "user-1",
        });
      }
      expect(applications.find.mock.calls[0][0].select).not.toContain(
        "cv_details",
      );
    });

    it("goes back 90 days, and leaves the rejected applications out", async () => {
      await service.read(TOKEN, NOW);

      const since = MoreThanOrEqual(new Date("2026-10-06T12:00:00.000Z"));
      expect(events.find.mock.calls[0][0].where.start_at).toEqual(since);
      expect(applications.find.mock.calls[0][0].where).toMatchObject({
        interview_at: since,
        status: Not(ApplicationStatus.REJECTED),
      });
    });

    it("holds the title, time and place of an event, not its description", async () => {
      events.find.mockResolvedValue([event()]);

      const ics = await service.read(TOKEN, NOW);

      expect(ics).toContain("SUMMARY:Appel RH");
      expect(ics).toContain("DTSTART:20270105T090000Z");
      expect(ics).toContain("LOCATION:Visio");
      expect(ics).not.toContain("48 k");
    });

    it("dates an all-day event in its own time zone", async () => {
      events.find.mockResolvedValue([
        event({
          all_day: true,
          timezone: "America/New_York",
          // The 10th and the 11th in New York.
          start_at: new Date("2027-01-10T05:00:00.000Z"),
          end_at: new Date("2027-01-12T05:00:00.000Z"),
        }),
      ]);

      const ics = await service.read(TOKEN, NOW);

      expect(ics).toContain("DTSTART;VALUE=DATE:20270110");
      expect(ics).toContain("DTEND;VALUE=DATE:20270112");
    });

    it("keeps the hours of an event still marked all day", async () => {
      events.find.mockResolvedValue([event({ all_day: true })]);

      const ics = await service.read(TOKEN, NOW);

      expect(ics).toContain("DTSTART:20270105T090000Z");
      expect(ics).not.toContain("VALUE=DATE:");
    });

    it.each([
      // 23 hours in Paris, then 25.
      ["2027-03-27T23:00:00Z", "2027-03-28T22:00:00Z", "20270328", "20270329"],
      ["2027-10-30T22:00:00Z", "2027-10-31T23:00:00Z", "20271031", "20271101"],
    ])("keeps a whole day when the clocks change (%s)", async (...row) => {
      const [start, end, first, next] = row;
      events.find.mockResolvedValue([
        event({
          all_day: true,
          start_at: new Date(start),
          end_at: new Date(end),
        }),
      ]);

      const ics = await service.read(TOKEN, NOW);

      expect(ics).toContain(`DTSTART;VALUE=DATE:${first}`);
      expect(ics).toContain(`DTEND;VALUE=DATE:${next}`);
    });

    it("keeps an all-day event without an end on its day", async () => {
      events.find.mockResolvedValue([
        event({
          all_day: true,
          start_at: new Date("2027-01-09T23:00:00.000Z"),
          end_at: null,
        }),
      ]);

      const ics = await service.read(TOKEN, NOW);

      expect(ics).toContain("DTSTART;VALUE=DATE:20270110");
      expect(ics).toContain("DTEND;VALUE=DATE:20270111");
    });

    it("adds the interviews on their day, with the way back to TalkUp", async () => {
      applications.find.mockResolvedValue([interview()]);

      const ics = (await service.read(TOKEN, NOW)).replace(/\r\n /g, "");

      expect(ics).toContain("SUMMARY:Entretien · Qonto");
      expect(ics).toContain("DTSTART;VALUE=DATE:20270107");
      expect(ics).toContain("https://app.example/applications/a1");
    });

    it("keeps the day of an interview saved at midnight, as it was before", async () => {
      applications.find.mockResolvedValue([
        interview({ interview_at: new Date("2027-01-06T23:00:00.000Z") }),
      ]);

      expect(await service.read(TOKEN, NOW)).toContain(
        "DTSTART;VALUE=DATE:20270107",
      );
    });

    it("names an interview as its owner did, in their language", async () => {
      feeds.findOne.mockResolvedValue(feedRow({ language: "en" }));
      applications.find.mockResolvedValue([
        interview({ custom_name: "Qonto · Go" }),
        interview({
          application_id: "a2",
          company_name: null,
          job_title: null,
        }),
      ]);

      const ics = await service.read(TOKEN, NOW);

      expect(ics).toContain("SUMMARY:Interview · Qonto · Go");
      expect(ics).toContain("SUMMARY:Interview\r\n");
    });

    it("notes the read, on the link that was read", async () => {
      await service.read(TOKEN, NOW);

      expect(feeds.update).toHaveBeenCalledWith(
        { user_id: "user-1", token: TOKEN },
        { last_read_at: NOW },
      );
    });

    it("still answers when the read cannot be noted", async () => {
      feeds.update.mockRejectedValue(new Error("down"));

      expect(await service.read(TOKEN, NOW)).toContain("END:VCALENDAR");
    });
  });
});
