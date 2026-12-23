import { INestApplication, Logger, NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ThrottlerModule, ThrottlerStorage } from "@nestjs/throttler";
import * as request from "supertest";

import { throttlerTracker } from "@common/throttler/throttler-tracker";

import { AgendaFeedService } from "./agenda-feed.service";
import { CalendarController } from "./calendar.controller";

describe("GET /calendar/:token.ics", () => {
  const service = { read: jest.fn() };
  const storage = { increment: jest.fn() };
  let app: INestApplication;

  beforeEach(async () => {
    jest.resetAllMocks();
    service.read.mockResolvedValue("BEGIN:VCALENDAR\r\n");
    storage.increment.mockResolvedValue({ isBlocked: false });
    const module = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 60000, limit: 10, getTracker: throttlerTracker }],
        }),
      ],
      controllers: [CalendarController],
      providers: [{ provide: AgendaFeedService, useValue: service }],
    })
      .overrideProvider(ThrottlerStorage)
      .useValue(storage)
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterEach(() => app.close());

  it("serves the calendar of the token, for no index and no shared cache", async () => {
    const response = await request(app.getHttpServer())
      .get("/calendar/abc-_1.ics")
      .expect(200);

    expect(service.read).toHaveBeenCalledWith("abc-_1");
    expect(response.text).toBe("BEGIN:VCALENDAR\r\n");
    expect(response.headers).toMatchObject({
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "private, no-cache",
      "x-robots-tag": "noindex",
    });
  });

  it("answers a plain 404 without the token when the link is gone", async () => {
    const warn = jest.spyOn(Logger.prototype, "warn").mockReturnValue();
    service.read.mockRejectedValue(
      new NotFoundException("Calendar not found."),
    );

    const response = await request(app.getHttpServer())
      .get("/calendar/s3cret.ics")
      .expect(404);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.text).not.toContain("s3cret");
    expect(warn).not.toHaveBeenCalled();
  });

  it("counts the reads per address: a made-up token does not escape", async () => {
    await request(app.getHttpServer()).get("/calendar/one.ics").expect(200);
    storage.increment.mockResolvedValue({ isBlocked: true });
    await request(app.getHttpServer()).get("/calendar/two.ics").expect(429);

    const [first, second] = storage.increment.mock.calls;
    expect(first[0]).toBe(second[0]);
    expect(first.slice(1, 3)).toEqual([60000, 600]);
    expect(service.read).toHaveBeenCalledTimes(1);
  });
});
