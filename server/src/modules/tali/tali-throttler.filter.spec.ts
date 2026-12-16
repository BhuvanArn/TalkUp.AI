import { ArgumentsHost } from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";

import { TaliThrottlerFilter } from "./tali-throttler.filter";

describe("TaliThrottlerFilter", () => {
  it("answers 429 with the Tali error body", () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({ getResponse: () => ({ status }) }),
    } as unknown as ArgumentsHost;

    const filter = new TaliThrottlerFilter();
    const handle = filter.catch.bind(filter);
    handle(new ThrottlerException(), host);

    expect(status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledWith({
      statusCode: 429,
      code: "tali.rate_limited",
      message: "Too many requests.",
    });
  });
});
