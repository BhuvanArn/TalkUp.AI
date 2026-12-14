import { Logger } from "@nestjs/common";

import { TaliBudgetService, taliBudgetKey } from "./tali-budget.service";
import { TALI_ERROR } from "./tali.errors";

describe("TaliBudgetService", () => {
  const origBudget = process.env.TALI_DAILY_TOKEN_BUDGET;
  let service: TaliBudgetService;
  let redis: { get: jest.Mock; multi: jest.Mock };
  let pipeline: { incrby: jest.Mock; expire: jest.Mock; exec: jest.Mock };

  beforeEach(() => {
    delete process.env.TALI_DAILY_TOKEN_BUDGET;
    pipeline = {
      incrby: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        [null, 1],
        [null, 1],
      ]),
    };
    redis = {
      get: jest.fn().mockResolvedValue(null),
      multi: jest.fn(() => pipeline),
    };
    service = new TaliBudgetService(redis as any);
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    if (origBudget === undefined) delete process.env.TALI_DAILY_TOKEN_BUDGET;
    else process.env.TALI_DAILY_TOKEN_BUDGET = origBudget;
    jest.restoreAllMocks();
  });

  it("keys the counter by user and UTC day", () => {
    expect(taliBudgetKey("u1", new Date("2026-12-09T23:59:59.000Z"))).toBe(
      "tali:tokens:u1:2026-12-09",
    );
    expect(taliBudgetKey("u1")).toMatch(/^tali:tokens:u1:\d{4}-\d{2}-\d{2}$/);
  });

  it("lets a user through under the budget", async () => {
    redis.get.mockResolvedValue("199999");

    await expect(service.assertAvailable("u1")).resolves.toBeUndefined();
    expect(redis.get).toHaveBeenCalledWith(taliBudgetKey("u1"));
  });

  it("lets a user through when nothing was counted today", async () => {
    await expect(service.assertAvailable("u1")).resolves.toBeUndefined();
  });

  it("answers 429 once the default budget of 200 000 is spent", async () => {
    redis.get.mockResolvedValue("200000");

    await expect(service.assertAvailable("u1")).rejects.toMatchObject({
      status: 429,
      code: TALI_ERROR.QUOTA_EXCEEDED,
    });
  });

  it("follows TALI_DAILY_TOKEN_BUDGET", async () => {
    process.env.TALI_DAILY_TOKEN_BUDGET = "1000";
    redis.get.mockResolvedValue("1000");

    await expect(service.assertAvailable("u1")).rejects.toMatchObject({
      code: TALI_ERROR.QUOTA_EXCEEDED,
    });
  });

  it("answers 503 when Redis is down", async () => {
    redis.get.mockRejectedValue(new Error("down"));

    await expect(service.assertAvailable("u1")).rejects.toMatchObject({
      status: 503,
      code: TALI_ERROR.UNAVAILABLE,
    });
  });

  it("adds the tokens and lets the counter expire after 48 hours", async () => {
    await service.add("u1", 365.2);

    // Both commands leave in the same transaction.
    expect(redis.multi).toHaveBeenCalledTimes(1);
    expect(pipeline.incrby).toHaveBeenCalledWith(taliBudgetKey("u1"), 366);
    expect(pipeline.expire).toHaveBeenCalledWith(taliBudgetKey("u1"), 172800);
    expect(pipeline.exec).toHaveBeenCalledTimes(1);
  });

  it.each([0, -5, Number.NaN])("adds nothing for %p tokens", async (tokens) => {
    await service.add("u1", tokens);

    expect(redis.multi).not.toHaveBeenCalled();
  });

  it("never throws when the increment fails", async () => {
    pipeline.exec.mockRejectedValue(new Error("down"));

    await expect(service.add("u1", 10)).resolves.toBeUndefined();
    expect(Logger.prototype.warn).toHaveBeenCalled();
  });
});
