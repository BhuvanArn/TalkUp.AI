import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { MAX_OFFER_TEXT_CHARS } from "@common/utils/pastedText";
import { CreateApplicationDto } from "./createApplication.dto";

const invalidFields = async (body: Record<string, unknown>) =>
  (await validate(plainToInstance(CreateApplicationDto, body))).map(
    (error) => error.property,
  );

describe("CreateApplicationDto offerText", () => {
  it("accepts pasted text up to the limit", async () => {
    expect(
      await invalidFields({ offerText: "a".repeat(MAX_OFFER_TEXT_CHARS) }),
    ).toEqual([]);
  });

  it("rejects text over the limit, empty text and a non-string", async () => {
    expect(
      await invalidFields({ offerText: "a".repeat(MAX_OFFER_TEXT_CHARS + 1) }),
    ).toEqual(["offerText"]);
    expect(await invalidFields({ offerText: "" })).toEqual(["offerText"]);
    expect(await invalidFields({ offerText: 42 })).toEqual(["offerText"]);
  });
});
