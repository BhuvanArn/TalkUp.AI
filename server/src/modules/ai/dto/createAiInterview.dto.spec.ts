import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { CreateAiInterviewDto } from "./createAiInterview.dto";

const errorFields = async (payload: Record<string, unknown>) => {
  const dto = plainToInstance(CreateAiInterviewDto, payload);
  return (await validate(dto)).map((error) => error.property);
};

describe("CreateAiInterviewDto", () => {
  const base = { type: "technical", language: "French" };

  it("accepts a request with an application", async () => {
    await expect(
      errorFields({
        ...base,
        applicationId: "01890000-0000-7000-8000-000000000001",
      }),
    ).resolves.toEqual([]);
  });

  it.each([undefined, null, "", "app-1"])(
    "rejects applicationId %p",
    async (applicationId) => {
      await expect(errorFields({ ...base, applicationId })).resolves.toEqual([
        "applicationId",
      ]);
    },
  );
});
