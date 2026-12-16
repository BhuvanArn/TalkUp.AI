import { parseAcceptLanguage } from "./language";

describe("parseAcceptLanguage", () => {
  it.each([
    [undefined, "en"],
    ["", "en"],
    ["fr", "fr"],
    ["en", "en"],
    ["fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7", "fr"],
    ["de-DE,de;q=0.9,fr;q=0.5,en;q=0.4", "fr"],
    ["en;q=0.5,fr;q=0.8", "fr"],
    ["FR-ca", "fr"],
    ["de,es", "en"],
    ["fr;q=0,en;q=0.1", "en"],
    ["*", "en"],
    ["fr;Q=0,en", "en"],
    ["fr;q=abc,en", "en"],
  ])("reads %p as %p", (header, expected) => {
    expect(parseAcceptLanguage(header)).toBe(expected);
  });
});
