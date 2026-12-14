import {
  BadRequestException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { PostValidationPipe } from "../../../common/pipes/PostValidationPipe";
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

  // The route runs PostValidationPipe: these pin the HTTP codes Bruno and
  // Swagger document (missing → 422, malformed or unknown field → 400).
  describe("through PostValidationPipe", () => {
    const pipe = new PostValidationPipe();
    const run = (payload: Record<string, unknown>) =>
      pipe.transform(payload, {
        type: "body",
        metatype: CreateAiInterviewDto,
      });
    const applicationId = "01890000-0000-7000-8000-000000000001";

    it("answers 422 when applicationId is missing", async () => {
      await expect(run(base)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
    });

    it("answers 400 when applicationId is malformed", async () => {
      await expect(
        run({ ...base, applicationId: "app-1" }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("answers 400 when the client still sends jobContext", async () => {
      await expect(
        run({ ...base, applicationId, jobContext: "Poste chez Qonto" }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
