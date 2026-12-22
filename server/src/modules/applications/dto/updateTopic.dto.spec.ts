import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { UpdateTopicDto } from "./updateTopic.dto";

const invalidFields = async (body: Record<string, unknown>) =>
  (await validate(plainToInstance(UpdateTopicDto, body))).map(
    (error) => error.property,
  );

describe("UpdateTopicDto", () => {
  it("accepts a title with its mark", async () => {
    expect(await invalidFields({ title: "SQL", ready: false })).toEqual([]);
  });

  it("needs both, and a mark that is a boolean", async () => {
    expect(await invalidFields({ title: "", ready: true })).toEqual(["title"]);
    expect(
      await invalidFields({ title: "x".repeat(2001), ready: true }),
    ).toEqual(["title"]);
    expect(await invalidFields({ title: "SQL" })).toEqual(["ready"]);
    expect(await invalidFields({ title: "SQL", ready: "yes" })).toEqual([
      "ready",
    ]);
  });
});
