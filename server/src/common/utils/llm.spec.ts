import { APIConnectionTimeoutError } from "openai";

import {
  briefReasoning,
  describeProviderError,
  getLlmClient,
  getLlmModel,
  getLlmProvider,
  isLlmConfigured,
  outputCap,
  replyText,
} from "./llm";

const KEYS = [
  "MISTRAL_API_KEY",
  "MISTRAL_MODEL",
  "GROQ_API_KEY",
  "GROQ_MODEL",
  "OPENAI_API_KEY",
];

describe("llm", () => {
  const env = { ...process.env };
  beforeEach(() => KEYS.forEach((key) => delete process.env[key]));
  afterEach(() => {
    process.env = { ...env };
    jest.restoreAllMocks();
  });

  it("takes Mistral as soon as it has a key, Groq otherwise", () => {
    expect(isLlmConfigured()).toBe(false);

    process.env.GROQ_API_KEY = "groq-key";
    expect(isLlmConfigured()).toBe(true);
    expect(getLlmProvider()).toBe("groq");
    expect(getLlmModel()).toBe("openai/gpt-oss-120b");

    process.env.MISTRAL_API_KEY = "mistral-key";
    expect(getLlmProvider()).toBe("mistral");
    expect(getLlmModel()).toBe("mistral-large-4-0");
  });

  it("reads each provider's own model setting", () => {
    process.env.GROQ_MODEL = "some/groq-model";
    process.env.MISTRAL_MODEL = "some-mistral-model";
    expect(getLlmModel()).toBe("some/groq-model");
    process.env.MISTRAL_API_KEY = "mistral-key";
    expect(getLlmModel()).toBe("some-mistral-model");
  });

  it("takes a blank setting as not set", () => {
    process.env.GROQ_API_KEY = "groq-key";
    process.env.MISTRAL_API_KEY = "  ";
    process.env.GROQ_MODEL = " ";
    expect(getLlmProvider()).toBe("groq");
    expect(getLlmModel()).toBe("openai/gpt-oss-120b");
  });

  it("asks only the models that take it for a short reasoning", () => {
    expect(briefReasoning("openai/gpt-oss-120b")).toEqual({
      reasoning_effort: "low",
    });
    expect(briefReasoning("mistral-large-4-0")).toEqual({
      reasoning_effort: "low",
    });
    expect(briefReasoning("mistral-large-2512")).toEqual({});
    expect(briefReasoning("llama-3.3-70b-versatile")).toEqual({});
  });

  it("keeps only the text of a reply", () => {
    expect(replyText("Hello")).toBe("Hello");
    expect(
      replyText([
        { type: "thinking", thinking: [{ type: "text", text: "hmm" }] },
        { type: "text", text: "Hel" },
        { type: "text", text: "lo" },
        null,
      ]),
    ).toBe("Hello");
    expect(replyText(null)).toBe("");
    expect(replyText(undefined)).toBe("");
  });

  /** The shared client, its network replaced by one prepared answer. */
  const answering = (status: number, body: unknown) =>
    getLlmClient().withOptions({
      maxRetries: 0,
      fetch: fetchMock.mockResolvedValue(
        new Response(JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      ),
    });
  const fetchMock = jest.fn();
  const ask = (client: ReturnType<typeof getLlmClient>) =>
    client.chat.completions.create({ model: "m", messages: [] });

  beforeEach(() => fetchMock.mockReset());

  it("caps a reply under the name each provider documents", () => {
    process.env.GROQ_API_KEY = "groq-key";
    expect(outputCap(20)).toEqual({ max_completion_tokens: 20 });

    process.env.MISTRAL_API_KEY = "mistral-key";
    expect(outputCap(20)).toEqual({ max_tokens: 20 });
  });

  describe("getLlmClient", () => {
    it("builds one client per provider, with a 90 s timeout and one more try", () => {
      process.env.GROQ_API_KEY = "groq-key";
      const groq = getLlmClient();
      expect(getLlmClient()).toBe(groq);
      expect(groq.timeout).toBe(90_000);
      expect(groq.maxRetries).toBe(1);
      expect(groq.baseURL).toBe("https://api.groq.com/openai/v1");

      process.env.MISTRAL_API_KEY = "mistral-key";
      expect(getLlmClient()).not.toBe(groq);
      expect(getLlmClient().baseURL).toBe("https://api.eu.mistral.ai/v1");
    });

    it("keeps the reason Mistral gives at the root of an error", async () => {
      process.env.MISTRAL_API_KEY = "mistral-key";
      const body = {
        object: "error",
        message: "Bad order",
        type: "invalid_request_message_order",
        code: "3230",
      };

      await expect(ask(answering(400, body))).rejects.toMatchObject({
        status: 400,
        error: body,
      });
    });

    it("leaves the reason Groq gives in `error` where it is", async () => {
      process.env.GROQ_API_KEY = "groq-key";

      await expect(
        ask(answering(400, { error: { code: "tool_use_failed" } })),
      ).rejects.toMatchObject({ error: { code: "tool_use_failed" } });
    });

    it("never sends an OpenAI key when the provider has none", async () => {
      await jest.isolateModulesAsync(async () => {
        process.env.OPENAI_API_KEY = "openai-key";
        const fresh = await import("./llm");

        expect(() => fresh.getLlmClient()).toThrow("Missing credentials");
      });
    });
  });

  describe("describeProviderError", () => {
    it("gives the status, type, code and message of a 400, never the refused call", () => {
      const error = Object.assign(new Error("400"), {
        name: "BadRequestError",
        status: 400,
        error: {
          message:
            'Tool call validation failed: parameters for tool list_applications did not match schema: errors: [`/status`: value must be one of "sent", got "en cours"]',
          type: "invalid_request_error",
          code: "tool_use_failed",
          failed_generation:
            '{"name":"list_applications","arguments":{"status":"en cours"}}',
        },
      });

      const out = describeProviderError(error);

      expect(out).toBe(
        'BadRequestError status=400 type=invalid_request_error code=tool_use_failed message="Tool call validation failed: parameters for tool list_applications did not match schema: errors: [`/status`: value must be one of …"',
      );
      expect(out).not.toContain("en cours");
      expect(out).not.toContain("arguments");
    });

    it("reads an error event of the stream, and a chunk's reason", () => {
      expect(
        describeProviderError(
          Object.assign(new Error(), {
            name: "Error",
            error: { type: "invalid_request_error", code: "tool_use_failed" },
          }),
        ),
      ).toBe("Error type=invalid_request_error code=tool_use_failed");
      expect(
        describeProviderError(
          Object.assign(new Error("The provider stopped the stream early."), {
            providerError: "tool_use_failed",
          }),
        ),
      ).toBe("Error code=tool_use_failed");
    });

    it("says nothing of a body that copies the request (Mistral, 422)", async () => {
      process.env.MISTRAL_API_KEY = "mistral-key";
      const body = {
        detail: [{ msg: "Field required", input: { contents: "my whole CV" } }],
      };
      const error = await ask(answering(422, body)).catch((e: unknown) => e);

      expect((error as Error).message).toContain("my whole CV");
      expect(describeProviderError(error)).not.toContain("my whole CV");
      expect(describeProviderError(error)).toContain("status=422");
    });

    it.each([
      ["an apostrophe", `got 'Camille, l'équipe "Numa" à Lyon'`],
      ["a quote never closed", `got "Camille à Lyon`],
      ["French quotes", "got « Camille à Lyon »"],
    ])("keeps no text of the user after %s", (_label, message) => {
      const out = describeProviderError({ status: 400, error: { message } });

      expect(out).toBe('status=400 message="got …"');
    });

    it("leaves out the message of a 422, which may copy the CV unquoted", () => {
      const out = describeProviderError({
        status: 422,
        error: { message: "Invalid input: Camille à Lyon", code: "3051" },
      });

      expect(out).toBe("status=422 code=3051");
    });

    it("names a timeout, which has neither status nor body", () => {
      expect(describeProviderError(new APIConnectionTimeoutError())).toBe(
        "APIConnectionTimeoutError",
      );
    });

    it("cuts a long message", () => {
      const out = describeProviderError({
        status: 500,
        error: { message: "x".repeat(500) },
      });

      expect(out).toBe(`status=500 message="${"x".repeat(200)}"`);
    });

    it.each([
      ["nothing", null],
      ["a string", "boom"],
      ["an empty object", {}],
    ])("says unknown for %s", (_label, error) => {
      expect(describeProviderError(error)).toBe("unknown");
    });
  });
});
