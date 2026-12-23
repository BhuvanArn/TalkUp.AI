import { MODULE_METADATA } from "@nestjs/common/constants";
import { Test } from "@nestjs/testing";

import { applyMockAccessTokenGuard } from "@src/test/utils/mock-guards";

import { AgendaController } from "./agenda.controller";
import { AgendaFeedController } from "./agenda-feed.controller";
import { AgendaFeedService } from "./agenda-feed.service";
import { AgendaModule } from "./agenda.module";
import { CalendarController } from "./calendar.controller";

describe("the private calendar link", () => {
  const feed = { token: "t", last_read_at: null };
  const service = {
    get: jest.fn(),
    create: jest.fn().mockResolvedValue(feed),
    remove: jest.fn(),
    read: jest.fn().mockResolvedValue("BEGIN:VCALENDAR"),
  };
  let owner: AgendaFeedController;
  let reader: CalendarController;

  beforeEach(async () => {
    const module = await applyMockAccessTokenGuard(
      Test.createTestingModule({
        controllers: [AgendaFeedController, CalendarController],
        providers: [{ provide: AgendaFeedService, useValue: service }],
      }),
    ).compile();
    owner = module.get(AgendaFeedController);
    reader = module.get(CalendarController);
  });

  it("answers null when there is no link", async () => {
    service.get.mockResolvedValue(null);

    expect(await owner.get("user-1")).toEqual({ feed: null });
  });

  it("creates the link in the user's language and time zone", async () => {
    const body = { timeZone: "Europe/Paris" };

    expect(await owner.create("user-1", body, "fr")).toBe(feed);
    expect(service.create).toHaveBeenCalledWith("user-1", "fr", "Europe/Paris");
  });

  it("removes the link", async () => {
    await owner.remove("user-1");

    expect(service.remove).toHaveBeenCalledWith("user-1");
  });

  it("serves the calendar of a token", async () => {
    expect(await reader.read("t")).toBe("BEGIN:VCALENDAR");
    expect(service.read).toHaveBeenCalledWith("t");
  });

  it("limits the reads per address, not per token the caller can make up", () => {
    const route = CalendarController.prototype.read;

    expect(Reflect.getMetadata("THROTTLER:LIMITdefault", route)).toBe(600);
    expect(
      Reflect.getMetadata("THROTTLER:TRACKERdefault", route),
    ).toBeUndefined();
  });

  it("is routed before agenda/:id, which would take agenda/feed", () => {
    const controllers = Reflect.getMetadata(
      MODULE_METADATA.CONTROLLERS,
      AgendaModule,
    ) as unknown[];

    expect(controllers.indexOf(AgendaFeedController)).toBeLessThan(
      controllers.indexOf(AgendaController),
    );
  });
});
