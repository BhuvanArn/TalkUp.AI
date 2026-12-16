import { requestLanguageParamFactory } from "./requestLanguage.decorator";

const ctxWith = (headers: Record<string, unknown>) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  }) as any;

describe("RequestLanguage decorator", () => {
  it("reads the Accept-Language header", () => {
    expect(
      requestLanguageParamFactory(
        undefined,
        ctxWith({ "accept-language": "fr" }),
      ),
    ).toBe("fr");
  });

  it("falls back to English without the header", () => {
    expect(requestLanguageParamFactory(undefined, ctxWith({}))).toBe("en");
  });
});
