import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import {
  CUSTOM_NAME_MAX_LENGTH,
  UpdateApplicationStatusDto,
} from "./updateApplicationStatus.dto";

const invalidFields = async (body: Record<string, unknown>) =>
  (await validate(plainToInstance(UpdateApplicationStatusDto, body))).map(
    (error) => error.property,
  );

describe("UpdateApplicationStatusDto customName", () => {
  it("accepts a name, an empty string and null", async () => {
    expect(await invalidFields({ customName: "Qonto · Backend Go" })).toEqual(
      [],
    );
    expect(await invalidFields({ customName: "" })).toEqual([]);
    expect(await invalidFields({ customName: null })).toEqual([]);
  });

  it("counts the length once trimmed", async () => {
    const name = "a".repeat(CUSTOM_NAME_MAX_LENGTH);
    expect(await invalidFields({ customName: `  ${name}  ` })).toEqual([]);
    expect(await invalidFields({ customName: `${name}b` })).toEqual([
      "customName",
    ]);
  });

  it("counts characters as the database does, emoji included", async () => {
    // "❤️" is two code points (heart + variation selector), like Postgres counts.
    expect(await invalidFields({ customName: "❤️".repeat(60) })).toEqual([]);
    expect(await invalidFields({ customName: "❤️".repeat(61) })).toEqual([
      "customName",
    ]);
  });

  it("rejects a value that is not a string", async () => {
    expect(await invalidFields({ customName: 42 })).toEqual(["customName"]);
  });
});
