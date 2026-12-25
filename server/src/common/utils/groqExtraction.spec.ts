import { InternalServerErrorException, Logger } from "@nestjs/common";

jest.mock("groq-sdk", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    chat: {
      completions: { create: (...args: unknown[]) => mockGroqCreate(...args) },
    },
  })),
}));

const mockGroqCreate = jest.fn();

import Groq from "groq-sdk";

import {
  extractWithGroq,
  getGroqClient,
  isCvExtractionEmpty,
} from "./groqExtraction";

describe("getGroqClient", () => {
  it("builds the shared client once, with a 30 s timeout", () => {
    const first = getGroqClient();

    expect(getGroqClient()).toBe(first);
    expect(Groq).toHaveBeenCalledTimes(1);
    expect(Groq).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: 30000 }),
    );
  });
});

describe("extractWithGroq", () => {
  beforeEach(() => mockGroqCreate.mockReset());

  it("parses a plain JSON response", async () => {
    mockGroqCreate.mockResolvedValue({
      choices: [{ message: { content: '{"a": 1}' } }],
    });
    await expect(extractWithGroq<{ a: number }>("prompt")).resolves.toEqual({
      a: 1,
    });
  });

  it("strips markdown fences before parsing", async () => {
    mockGroqCreate.mockResolvedValue({
      choices: [{ message: { content: '```json\n{"a": 1}\n```' } }],
    });
    await expect(extractWithGroq<{ a: number }>("prompt")).resolves.toEqual({
      a: 1,
    });
  });

  it("preserves backticks inside string values (only outer fence stripped)", async () => {
    mockGroqCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: '```json\n{"desc": "run ```npm test``` first"}\n```',
          },
        },
      ],
    });
    await expect(extractWithGroq<{ desc: string }>("prompt")).resolves.toEqual({
      desc: "run ```npm test``` first",
    });
  });

  it("strips a <think> block a reasoning model leaked into content", async () => {
    mockGroqCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: '<think>The CV lists two jobs.</think>\n{"a": 1}',
          },
        },
      ],
    });
    await expect(extractWithGroq<{ a: number }>("prompt")).resolves.toEqual({
      a: 1,
    });
  });

  it("recovers the JSON object from surrounding prose", async () => {
    mockGroqCreate.mockResolvedValue({
      choices: [
        { message: { content: 'Here is the JSON: {"a": 1} Hope it helps!' } },
      ],
    });
    await expect(extractWithGroq<{ a: number }>("prompt")).resolves.toEqual({
      a: 1,
    });
  });

  it("sends the default model, overridable via GROQ_MODEL", async () => {
    mockGroqCreate.mockResolvedValue({
      choices: [{ message: { content: "{}" } }],
    });
    await extractWithGroq("prompt");
    expect(mockGroqCreate.mock.calls[0][0]).toMatchObject({
      model: "openai/gpt-oss-120b",
    });

    process.env.GROQ_MODEL = "some/other-model";
    try {
      await extractWithGroq("prompt");
      expect(mockGroqCreate.mock.calls[1][0]).toMatchObject({
        model: "some/other-model",
      });
    } finally {
      delete process.env.GROQ_MODEL;
    }
  });

  it("leaves the model room to answer in full", async () => {
    mockGroqCreate.mockResolvedValue({
      choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
    });
    await extractWithGroq("prompt");
    expect(mockGroqCreate.mock.calls[0][0]).toMatchObject({
      max_completion_tokens: 6000,
    });
  });

  it("refuses a reply cut by the token limit, even one that parses", async () => {
    mockGroqCreate.mockResolvedValue({
      choices: [{ message: { content: '{"a": 1}' }, finish_reason: "length" }],
    });
    await expect(extractWithGroq("prompt")).rejects.toThrow(
      "The AI answer was cut short.",
    );
  });

  it("throws InternalServerErrorException on empty response", async () => {
    mockGroqCreate.mockResolvedValue({ choices: [] });
    await expect(extractWithGroq("prompt")).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });

  it("keeps an unparsable reply out of the logs", async () => {
    const error = jest.spyOn(Logger.prototype, "error").mockImplementation();
    mockGroqCreate.mockResolvedValue({
      choices: [{ message: { content: "Voici mes mots" } }],
    });
    await expect(extractWithGroq("prompt")).rejects.toThrow("Failed to parse");
    expect(error.mock.calls.flat().join(" ")).toMatch(/SyntaxError/);
    expect(error.mock.calls.flat().join(" ")).not.toContain("Voici");
    error.mockRestore();
  });

  it("throws InternalServerErrorException on unparsable JSON", async () => {
    mockGroqCreate.mockResolvedValue({
      choices: [{ message: { content: "not json" } }],
    });
    await expect(extractWithGroq("prompt")).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });
});

describe("isCvExtractionEmpty", () => {
  it("returns true for an all-empty extraction", () => {
    expect(isCvExtractionEmpty({})).toBe(true);
    expect(
      isCvExtractionEmpty({
        desired_job: null,
        resume: "   ",
        experiences: [],
        education: [],
        technical_skills: [],
        languages: [],
      }),
    ).toBe(true);
  });

  it("returns false when any meaningful field is present", () => {
    expect(isCvExtractionEmpty({ resume: "Développeur web" })).toBe(false);
    expect(
      isCvExtractionEmpty({
        experiences: [{ company: "Acme", title: "Dev" }],
      }),
    ).toBe(false);
    expect(isCvExtractionEmpty({ technical_skills: ["React"] })).toBe(false);
  });
});
