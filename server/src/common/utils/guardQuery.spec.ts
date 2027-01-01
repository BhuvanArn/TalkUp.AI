import { InternalServerErrorException, Logger } from "@nestjs/common";

import { guardQuery } from "./guardQuery";

describe("guardQuery", () => {
  const logger = { error: jest.fn() };
  const guarded = guardQuery(logger as unknown as Logger, "Feed", "Sorry.");

  it("gives the answer of the query", async () => {
    await expect(guarded(async () => 1)).resolves.toBe(1);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("logs the message of a failure, never its parameters", async () => {
    const failure = Object.assign(new Error("connection lost"), {
      parameters: ["secret-token"],
    });

    await expect(guarded(() => Promise.reject(failure))).rejects.toThrow(
      new InternalServerErrorException("Sorry."),
    );
    expect(logger.error.mock.calls).toEqual([
      ["Feed query failed: connection lost"],
    ]);
  });
});
