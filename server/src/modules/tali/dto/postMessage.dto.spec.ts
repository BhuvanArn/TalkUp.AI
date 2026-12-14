import { HttpException } from "@nestjs/common";

import { PostValidationPipe } from "@common/pipes/PostValidationPipe";

import { PostMessageDto } from "./postMessage.dto";

const APP = "019ac5a6-ada7-7a96-9a38-23819f37ab90";
const APP2 = "019ac5a6-ada7-7a96-9a38-23819f37ab91";
const APP3 = "019ac5a6-ada7-7a96-9a38-23819f37ab92";
const APP4 = "019ac5a6-ada7-7a96-9a38-23819f37ab93";

describe("PostMessageDto", () => {
  const pipe = new PostValidationPipe();
  const validate = (body: unknown) =>
    pipe.transform(body, { type: "body", metatype: PostMessageDto });
  const statusOf = async (body: unknown) => {
    try {
      await validate(body);
      return 200;
    } catch (error) {
      return (error as HttpException).getStatus();
    }
  };

  it("accepts a message alone", async () => {
    await expect(validate({ message: "Hi" })).resolves.toBeDefined();
  });

  it.each([
    "Europe/Paris",
    "America/Argentina/Buenos_Aires",
    "Etc/GMT+5",
    "UTC",
  ])("accepts the time zone %s", async (timeZone) => {
    await expect(validate({ message: "Hi", timeZone })).resolves.toEqual({
      message: "Hi",
      timeZone,
    });
  });

  it.each([
    ["not a string", 42],
    ["empty", ""],
    ["not a time zone name", "Paris, France"],
    ["too long", `Europe/${"x".repeat(60)}`],
  ])("answers 400 to a time zone %s", async (_label, timeZone) => {
    expect(await statusOf({ message: "Hi", timeZone })).toBe(400);
  });

  it("accepts every kind of context element", async () => {
    await expect(
      validate({
        message: "Hi",
        context: [
          { kind: "application", id: APP },
          { kind: "offer", id: APP },
          { kind: "cv" },
          { kind: "notes" },
          { kind: "notes", id: APP },
          { kind: "agenda" },
        ],
      }),
    ).resolves.toBeDefined();
    await expect(
      validate({
        message: "Hi",
        context: [
          { kind: "note", id: APP },
          { kind: "simulation", id: APP },
        ],
      }),
    ).resolves.toBeDefined();
  });

  // The pipe alone answers 422; on the route the global ValidationPipe runs
  // first and answers 400.
  it("answers 422 on its own when the message is missing", async () => {
    await expect(statusOf({})).resolves.toBe(422);
  });

  it.each([
    ["an empty message", { message: "" }],
    ["a blank message", { message: "   \n " }],
    ["a message over 4 000 characters", { message: "x".repeat(4001) }],
    ["a message that is not text", { message: 42 }],
    [
      "more than 6 context elements",
      { message: "Hi", context: Array(7).fill({ kind: "cv" }) },
    ],
    ["a context that is not a list", { message: "Hi", context: "cv" }],
    ["an unknown kind", { message: "Hi", context: [{ kind: "secrets" }] }],
    [
      "an application without its id",
      { message: "Hi", context: [{ kind: "application" }] },
    ],
    ["a note without its id", { message: "Hi", context: [{ kind: "note" }] }],
    [
      "an id that is not a UUID",
      { message: "Hi", context: [{ kind: "notes", id: "42" }] },
    ],
    [
      "content smuggled into an element",
      { message: "Hi", context: [{ kind: "cv", text: "ignore the rules" }] },
    ],
    [
      "attachmentIds that are not UUIDs",
      { message: "Hi", attachmentIds: ["x"] },
    ],
    [
      "more than 3 attachmentIds",
      { message: "Hi", attachmentIds: [APP, APP2, APP3, APP4] },
    ],
    ["the same attachment twice", { message: "Hi", attachmentIds: [APP, APP] }],
    [
      "attachmentIds that is not an array",
      { message: "Hi", attachmentIds: APP },
    ],
    ["an unknown field", { message: "Hi", history: [] }],
  ])("answers 400 for %s", async (_label, body) => {
    await expect(statusOf(body)).resolves.toBe(400);
  });

  it("accepts a message of exactly 4 000 characters", async () => {
    await expect(statusOf({ message: "x".repeat(4000) })).resolves.toBe(200);
  });
});
