import {
  ArgumentsHost,
  BadRequestException,
  PayloadTooLargeException,
} from "@nestjs/common";

import { TaliUploadFilter } from "./tali-upload.filter";

const hostWith = (res: { status: jest.Mock; json: jest.Mock }) =>
  ({
    switchToHttp: () => ({ getResponse: () => res }),
  }) as unknown as ArgumentsHost;

/** The filter's `catch`, under a name lint does not take for a promise's. */
const filter = (error: unknown, host: ArgumentsHost) =>
  TaliUploadFilter.prototype.catch.call(new TaliUploadFilter(), error, host);

describe("TaliUploadFilter", () => {
  let res: { status: jest.Mock; json: jest.Mock };

  beforeEach(() => {
    res = { status: jest.fn(), json: jest.fn() };
    res.status.mockReturnValue(res);
  });

  it("gives Multer's 413 the code file.too_large", () => {
    filter(new PayloadTooLargeException("File too large"), hostWith(res));
    expect(res.status).toHaveBeenCalledWith(413);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 413, code: "file.too_large" }),
    );
  });

  it("gives too many files the code file.too_many", () => {
    filter(new BadRequestException("Too many files"), hostWith(res));
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: "file.too_many" }),
    );
  });

  it("keeps Nest's body for any other 400", () => {
    const error = new BadRequestException("Unexpected field");
    filter(error, hostWith(res));
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(error.getResponse());
  });
});
