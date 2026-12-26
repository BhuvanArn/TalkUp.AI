import { INestApplication, NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ThrottlerModule, ThrottlerStorage } from "@nestjs/throttler";
import * as request from "supertest";

import { throttlerTracker } from "@common/throttler/throttler-tracker";

import { NoteShareService } from "./note-share.service";
import { SharedNotesController } from "./shared-notes.controller";

describe("GET /shared-notes/:token", () => {
  const service = { read: jest.fn() };
  const storage = { increment: jest.fn() };
  let app: INestApplication;

  beforeEach(async () => {
    jest.resetAllMocks();
    service.read.mockResolvedValue({ title: "Questions", content: "<p>a</p>" });
    storage.increment.mockResolvedValue({ isBlocked: false });
    const module = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 60000, limit: 10, getTracker: throttlerTracker }],
        }),
      ],
      controllers: [SharedNotesController],
      providers: [{ provide: NoteShareService, useValue: service }],
    })
      .overrideProvider(ThrottlerStorage)
      .useValue(storage)
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterEach(() => app.close());

  it("serves the note without an account, for no index and no cache", async () => {
    const response = await request(app.getHttpServer())
      .get("/shared-notes/abc-_1")
      .expect(200, { title: "Questions", content: "<p>a</p>" });

    expect(service.read).toHaveBeenCalledWith("abc-_1");
    expect(response.headers).toMatchObject({
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    });
  });

  it("answers a 404 that does not repeat the token", async () => {
    service.read.mockRejectedValue(new NotFoundException("Not found."));

    const response = await request(app.getHttpServer())
      .get("/shared-notes/s3cret")
      .expect(404);

    expect(response.text).not.toContain("s3cret");
  });

  it("counts the reads per address: a made-up token does not escape", async () => {
    await request(app.getHttpServer()).get("/shared-notes/one").expect(200);
    storage.increment.mockResolvedValue({ isBlocked: true });
    await request(app.getHttpServer()).get("/shared-notes/two").expect(429);

    const [first, second] = storage.increment.mock.calls;
    expect(first[0]).toBe(second[0]);
    expect(first.slice(1, 3)).toEqual([60000, 60]);
  });
});
