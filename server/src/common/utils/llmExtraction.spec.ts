import { InternalServerErrorException, Logger } from "@nestjs/common";

jest.mock("openai", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    chat: {
      completions: { create: (...args: unknown[]) => mockCreate(...args) },
    },
  })),
}));

const mockCreate = jest.fn();

import { extractWithLlm, isCvExtractionEmpty } from "./llmExtraction";

describe("extractWithLlm", () => {
  const env = { ...process.env };
  beforeEach(() => {
    mockCreate.mockReset();
    for (const name of ["MISTRAL_API_KEY", "MISTRAL_MODEL", "GROQ_API_KEY"]) {
      delete process.env[name];
    }
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it("parses a plain JSON response", async () => {
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: '{"a": 1}' } }],
    });
    await expect(extractWithLlm<{ a: number }>("prompt")).resolves.toEqual({
      a: 1,
    });
  });

  it("strips markdown fences before parsing", async () => {
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: '```json\n{"a": 1}\n```' } }],
    });
    await expect(extractWithLlm<{ a: number }>("prompt")).resolves.toEqual({
      a: 1,
    });
  });

  it("preserves backticks inside string values (only outer fence stripped)", async () => {
    mockCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: '```json\n{"desc": "run ```npm test``` first"}\n```',
          },
        },
      ],
    });
    await expect(extractWithLlm<{ desc: string }>("prompt")).resolves.toEqual({
      desc: "run ```npm test``` first",
    });
  });

  it("strips a <think> block a reasoning model leaked into content", async () => {
    mockCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: '<think>The CV lists two jobs.</think>\n{"a": 1}',
          },
        },
      ],
    });
    await expect(extractWithLlm<{ a: number }>("prompt")).resolves.toEqual({
      a: 1,
    });
  });

  it("recovers the JSON object from surrounding prose", async () => {
    mockCreate.mockResolvedValue({
      choices: [
        { message: { content: 'Here is the JSON: {"a": 1} Hope it helps!' } },
      ],
    });
    await expect(extractWithLlm<{ a: number }>("prompt")).resolves.toEqual({
      a: 1,
    });
  });

  it("reads the answer of a reply sent in parts, without its reasoning", async () => {
    mockCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: [
              {
                type: "thinking",
                thinking: [{ type: "text", text: '{"a": 2}' }],
              },
              { type: "text", text: '{"a": 1}' },
            ],
          },
        },
      ],
    });
    await expect(extractWithLlm("prompt")).resolves.toEqual({ a: 1 });
  });

  it("asks Mistral for a short reasoning, and leaves Groq as it was", async () => {
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: "{}" } }],
    });
    process.env.MISTRAL_API_KEY = "test-key";
    await extractWithLlm("prompt");
    delete process.env.MISTRAL_API_KEY;
    await extractWithLlm("prompt");

    expect(mockCreate.mock.calls[0][0]).toMatchObject({
      model: "mistral-large-4-0",
      reasoning_effort: "low",
      max_tokens: 12000,
    });
    expect(mockCreate.mock.calls[1][0].model).toBe("openai/gpt-oss-120b");
    expect(mockCreate.mock.calls[1][0]).not.toHaveProperty("reasoning_effort");
  });

  it("leaves the model room to answer in full", async () => {
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
    });
    await extractWithLlm("prompt");
    expect(mockCreate.mock.calls[0][0]).toMatchObject({
      max_completion_tokens: 12000,
    });
  });

  it("refuses a reply cut by the token limit, even one that parses", async () => {
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: '{"a": 1}' }, finish_reason: "length" }],
    });
    await expect(extractWithLlm("prompt")).rejects.toThrow(
      "The AI answer was cut short.",
    );
  });

  it("never lets a provider's error out: its message can quote the CV", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const logged = jest.spyOn(Logger.prototype, "error").mockReturnValue();
    mockCreate.mockRejectedValue(
      Object.assign(new Error("422 my whole CV"), {
        status: 422,
        error: { detail: [{ input: "my whole CV" }] },
      }),
    );

    await expect(extractWithLlm("prompt")).rejects.toThrow(
      "The AI could not answer.",
    );
    expect(JSON.stringify(logged.mock.calls)).toContain("status=422");
    expect(JSON.stringify(logged.mock.calls)).not.toContain("my whole CV");
    logged.mockRestore();
  });

  it.each(["model_length", "error"])(
    "refuses a reply Mistral did not finish (%s)",
    async (finish_reason) => {
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: '{"a": 1}' }, finish_reason }],
      });
      await expect(extractWithLlm("prompt")).rejects.toThrow(
        "The AI answer was cut short.",
      );
    },
  );

  it("keeps an unreadable reply out of the logs", async () => {
    const logged = jest.spyOn(Logger.prototype, "error").mockReturnValue();
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: "Jean Dupont, baker" } }],
    });

    await expect(extractWithLlm("prompt")).rejects.toThrow(
      "Failed to parse extracted data.",
    );
    expect(logged).toHaveBeenCalledWith("JSON parse error (SyntaxError)");
    logged.mockRestore();
  });

  it("says in the logs that no key is set", async () => {
    const logged = jest.spyOn(Logger.prototype, "error").mockReturnValue();
    mockCreate.mockRejectedValue(new Error("Missing credentials"));

    await expect(extractWithLlm("prompt")).rejects.toThrow(
      "The AI could not answer.",
    );
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("neither MISTRAL_API_KEY nor GROQ_API_KEY"),
    );
    logged.mockRestore();
  });

  it("throws InternalServerErrorException on empty response", async () => {
    mockCreate.mockResolvedValue({ choices: [] });
    await expect(extractWithLlm("prompt")).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });

  it("throws InternalServerErrorException on unparsable JSON", async () => {
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: "not json" } }],
    });
    await expect(extractWithLlm("prompt")).rejects.toBeInstanceOf(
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
