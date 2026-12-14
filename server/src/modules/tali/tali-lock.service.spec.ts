import { Logger } from "@nestjs/common";

import { TaliLockService, taliLockKey } from "./tali-lock.service";
import { TALI_ERROR } from "./tali.errors";

describe("TaliLockService", () => {
  let service: TaliLockService;
  let redis: { set: jest.Mock; eval: jest.Mock; exists: jest.Mock };

  beforeEach(() => {
    redis = {
      set: jest.fn().mockResolvedValue("OK"),
      eval: jest.fn().mockResolvedValue(1),
      exists: jest.fn().mockResolvedValue(0),
    };
    service = new TaliLockService(redis as any);
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it("acquires with SET NX EX 120 and the reply's id as value", async () => {
    await expect(service.acquire("c1", "m1")).resolves.toBe(true);

    expect(redis.set).toHaveBeenCalledWith(
      "tali:lock:c1",
      "m1",
      "EX",
      120,
      "NX",
    );
  });

  it("reports a conversation already held", async () => {
    redis.set.mockResolvedValue(null);

    await expect(service.acquire("c1", "m1")).resolves.toBe(false);
  });

  it("answers 503 when Redis is down", async () => {
    redis.set.mockRejectedValue(new Error("Connection is closed."));

    await expect(service.acquire("c1", "m1")).rejects.toMatchObject({
      status: 503,
      code: TALI_ERROR.UNAVAILABLE,
    });
  });

  it("releases only a lock that still holds its own value", async () => {
    await service.release("c1", "m1");

    const [lua, keyCount, key, owner] = redis.eval.mock.calls[0];
    expect(lua).toContain('redis.call("GET", KEYS[1]) == ARGV[1]');
    expect(lua).toContain('redis.call("DEL", KEYS[1])');
    expect([keyCount, key, owner]).toEqual([1, taliLockKey("c1"), "m1"]);
  });

  it("never throws on release", async () => {
    redis.eval.mockRejectedValue(new Error("down"));

    await expect(service.release("c1", "m1")).resolves.toBeUndefined();
    expect(Logger.prototype.warn).toHaveBeenCalled();
  });

  it("tells whether a reply is streaming", async () => {
    await expect(service.isLocked("c1")).resolves.toBe(false);
    redis.exists.mockResolvedValue(1);
    await expect(service.isLocked("c1")).resolves.toBe(true);
    expect(redis.exists).toHaveBeenCalledWith("tali:lock:c1");
  });

  it("answers not locked when Redis cannot tell", async () => {
    redis.exists.mockRejectedValue(new Error("down"));

    await expect(service.isLocked("c1")).resolves.toBe(false);
  });
});
