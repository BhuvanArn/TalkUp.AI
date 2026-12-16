import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { UpdateTalkingPointDto } from "./updateTalkingPoint.dto";

const invalidFields = async (body: Record<string, unknown>) =>
  (await validate(plainToInstance(UpdateTalkingPointDto, body))).map(
    (error) => error.property,
  );

describe("UpdateTalkingPointDto", () => {
  it("accepts a mission with either mark", async () => {
    expect(
      await invalidFields({ mission: "Pipeline", understood: true }),
    ).toEqual([]);
    expect(await invalidFields({ mission: "Pipeline", hidden: false })).toEqual(
      [],
    );
  });

  it("needs a mission", async () => {
    expect(await invalidFields({ hidden: true })).toEqual(["mission"]);
    expect(await invalidFields({ mission: "", hidden: true })).toEqual([
      "mission",
    ]);
  });

  it("refuses marks that are not booleans", async () => {
    expect(
      await invalidFields({
        mission: "Pipeline",
        understood: "yes",
        hidden: 1,
      }),
    ).toEqual(["understood", "hidden"]);
  });
});
