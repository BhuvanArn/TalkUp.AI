import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { ArgumentMetadata, BadRequestException } from "@nestjs/common";

import { PostValidationPipe } from "@common/pipes/PostValidationPipe";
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

describe("CreateApplicationDto offerText line breaks", () => {
  // Multipart turns each line break into CRLF: 7,000 lines are 21,000
  // characters on the wire, 14,000 in the textarea.
  const multipartText = "a\r\n".repeat(7000);

  it("counts a CRLF as one character", async () => {
    expect(await invalidFields({ offerText: multipartText })).toEqual([]);
    expect(await invalidFields({ offerText: "a\r\n".repeat(8000) })).toEqual([
      "offerText",
    ]);
  });

  describe("through the route's validation pipe", () => {
    const pipe = new PostValidationPipe();
    const metadata: ArgumentMetadata = {
      type: "body",
      metatype: CreateApplicationDto,
    };

    it("lets a multipart text under the limit through, with LF breaks", async () => {
      await expect(
        pipe.transform({ offerText: multipartText }, metadata),
      ).resolves.toEqual({ offerText: "a\n".repeat(7000) });
    });

    it("refuses a text over the limit with a 400 on offerText", async () => {
      const error = await pipe
        .transform(
          { offerText: "a".repeat(MAX_OFFER_TEXT_CHARS + 1) },
          metadata,
        )
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        errors: [{ field: "offerText" }],
      });
    });
  });
});
