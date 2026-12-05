import { BadRequestException } from "@nestjs/common";

jest.mock("./pdfText", () => ({ readPdfText: jest.fn() }));

import { pdfFileFilter } from "./pdfExtraction";

describe("pdfFileFilter", () => {
  const run = (mimetype: string, originalname?: string) => {
    const cb = jest.fn();
    pdfFileFilter({}, { mimetype, originalname }, cb);
    return cb;
  };

  it.each([
    "application/pdf",
    "application/octet-stream",
    "application/x-pdf",
    "",
  ])("accepts the %p mimetype", (mimetype) => {
    expect(run(mimetype, "cv")).toHaveBeenCalledWith(null, true);
  });

  it("accepts any mimetype when the name ends in .pdf", () => {
    expect(run("text/plain", "Offer.PDF")).toHaveBeenCalledWith(null, true);
  });

  it("rejects another file type with a 400", () => {
    const cb = run("image/png", "photo.png");
    expect(cb).toHaveBeenCalledWith(expect.any(BadRequestException), false);
  });
});
